import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)                                  # the game (repository root)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')    # screenshots and other output
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"   # press 入室 right away (the waiting room has its own test, t63)

STUB=open(_os.path.join(HERE, 'stub_bc.js')).read()
CLOSE = "dlgQueue=[]; for(let i=0;i<20&&dlgOpen;i++) nextLine();"
DLG = "$('dialog').hidden ? '' : $('dlg-text').textContent"
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A')
        # A: 4 treasures, the demon lord not beaten yet
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:31,talked:true}))")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2)
        await A.evaluate(CLOSE)
        print('castle2', await A.evaluate("[curScene, SWITCHES.length, DOORS.map(d=>[d.look,d.x,d.y,d.lock])]"))
        rd = await A.evaluate("(({x,y})=>({x,y}))(DOORS.find(d=>d.look==='royal'))")
        await A.evaluate(f"me.x={rd['x']}; me.y={rd['y']+14}"); await asyncio.sleep(.4)
        print('stand ok', await A.evaluate("canStand(me.x, me.y)"), 'label', await A.evaluate("$('atk-name').textContent"))
        await A.evaluate("fire(false)"); await asyncio.sleep(.6)
        print('locked:', await A.evaluate(DLG))
        await A.evaluate(CLOSE); await asyncio.sleep(.8)
        print('still', await A.evaluate("curScene"))
        await A.screenshot(path=OUT+'/royal_locked.png')
        # B (all cleared) joins: the room shares 魔王 + light + dark
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true}))")
        await B.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(3.5)
        await A.bring_to_front(); await A.evaluate(CLOSE); await asyncio.sleep(.3)
        print('A relics', await A.evaluate("ownedRelics()"))
        await A.evaluate(f"me.x={rd['x']}; me.y={rd['y']+14}"); await asyncio.sleep(.4)
        await A.evaluate("fire(false)"); await asyncio.sleep(.5); print('open:', await A.evaluate(DLG))
        await A.evaluate("for(let i=0;i<12&&dlgOpen;i++) nextLine();"); await asyncio.sleep(1.2)
        info = await A.evaluate("[curScene, PLACE_NAME[curScene], SWITCHES.map(s=>[s.kind,s.relic,s.x,s.y]), DOORS.filter(d=>d.shrine).map(d=>[d.gear,d.x,d.y]), [Math.round(me.x),Math.round(me.y)], canStand(me.x,me.y)]")
        print('entered', info)
        sw, dr = info[2], info[3][0]
        await A.evaluate(f"me.x={dr[1]}; me.y={dr[2]+14}"); await asyncio.sleep(.4)
        await A.evaluate("fire(false)"); await asyncio.sleep(.6); print('shrine closed:', await A.evaluate(DLG)); await A.evaluate(CLOSE)
        for i, rel in enumerate(['light','dark']):
            await A.evaluate(f"me.x={sw[i][2]}; me.y={sw[i][3]+18}; setRelic('{rel}'); me.lastShot=0; stats.get(1).lastCh=0; stats.get(1).lastAtk=0"); await asyncio.sleep(.4)
            lab = await A.evaluate("[$('atk-ammo').textContent, nearStand(), $('swap').hidden]")
            await A.evaluate("fireCharged()"); await asyncio.sleep(.6)
            print(' stand', rel, lab, '->', await A.evaluate("[...sealSw]"))
        await A.evaluate(f"me.x={dr[1]}; me.y={dr[2]+14}"); await asyncio.sleep(.4)
        await A.evaluate("fire(false)"); await asyncio.sleep(.5); await A.evaluate("for(let i=0;i<12&&dlgOpen;i++) nextLine();"); await asyncio.sleep(.6)
        print('A got', await A.evaluate("[save.gear.might, $('banner').textContent, stats.get(1).might]"))
        await asyncio.sleep(4.5); await A.evaluate("me.x=128; me.y=150"); await asyncio.sleep(.6)
        await A.screenshot(path=OUT+'/royal_room.png')
        # walk out of the bottom door back to the throne room
        await A.evaluate("me.held.clear(); me.held.add('down')"); await asyncio.sleep(2.5); await A.evaluate("me.held.clear()")
        print('walked out', await A.evaluate("[curScene, Math.round(me.x), Math.round(me.y), canStand(me.x,me.y)]"))
        # castle2 no longer has the stands
        print('castle2 switches', await A.evaluate("SWITCHES.length"), 'swap hidden', await A.evaluate("$('swap').hidden"))
        # B (guest) goes in through the door too
        await B.bring_to_front(); await B.evaluate(CLOSE)
        await B.evaluate(f"me.x={rd['x']}; me.y={rd['y']+14}"); await asyncio.sleep(.5)
        await B.evaluate("fire(false)"); await asyncio.sleep(.5); await B.evaluate("for(let i=0;i<12&&dlgOpen;i++) nextLine();"); await asyncio.sleep(1.2)
        print('B in', await B.evaluate("[curScene, [...sealSw]]"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
