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
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|2|4|8,talked:true,combos:['fire+wind']}))")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        print('book btn before', await A.evaluate("$('cbook').hidden"), 'map btn', await A.evaluate("$('mapbtn').hidden"))
        for sc, gear, a, b2 in [('tv','map','fire','wind'),('av','book','fire','thunder')]:
            await A.evaluate(f"goTo('{sc}','k0')"); await asyncio.sleep(1.5)
            info = await A.evaluate("[SWITCHES.map(s=>[s.kind,s.relic,Math.round(s.x),Math.round(s.y)]), DOORS.filter(d=>d.shrine).map(d=>[d.gear,Math.round(d.x),Math.round(d.y)])]")
            print(sc, info)
            sw, dr = info
            # examine shrine while closed
            await A.evaluate(f"me.x={dr[0][1]}; me.y={dr[0][2]+14}"); await asyncio.sleep(.4)
            await A.evaluate("fire(false)"); await asyncio.sleep(.6)
            print(' closed look', await A.evaluate("$('dialog').hidden ? '' : $('dialog').textContent"))
            await A.evaluate("dlgQueue=[]; for(let i=0;i<12&&dlgOpen;i++) nextLine();")
            for i,rel in enumerate([a,b2]):
                await A.evaluate(f"me.x={sw[i][2]}; me.y={sw[i][3]+18}; setRelic('{rel}'); me.lastShot=0; stats.get(1).lastCh=0; stats.get(1).lastAtk=0"); await asyncio.sleep(.4)
                lab = await A.evaluate("[$('atk-name').textContent, $('atk-ammo').textContent, nearStand(), $('swap').hidden]")
                await A.evaluate("fireCharged()"); await asyncio.sleep(.6)
                print(' stand', i, rel, lab, '->', await A.evaluate("[...sealSw]"))
            await A.screenshot(path=f'{OUT}/shrine_{sc}.png')
            await A.evaluate(f"me.x={dr[0][1]}; me.y={dr[0][2]+14}"); await asyncio.sleep(.4)
            print(' label', await A.evaluate("$('atk-name').textContent"))
            await A.evaluate("fire(false)"); await asyncio.sleep(.5)
            await A.evaluate("for(let i=0;i<12&&dlgOpen;i++) nextLine();"); await asyncio.sleep(.6)
            print(' got', await A.evaluate("[save.gear, $('banner').textContent]"))
            await asyncio.sleep(1.5)
        print('book btn after', await A.evaluate("$('cbook').hidden"), 'map btn', await A.evaluate("$('mapbtn').hidden"), 'mini', await A.evaluate("$('mini').hidden"))
        await A.keyboard.press('KeyC'); await asyncio.sleep(.3); print('book count', await A.evaluate("$('cbook-count').textContent")); await A.keyboard.press('Escape')
        await A.evaluate("goTo('k0','av')"); await asyncio.sleep(2); await A.screenshot(path=OUT+'/minimap.png')
        await A.click('#mapbtn'); await asyncio.sleep(.3); print('mini after toggle', await A.evaluate("$('mini').hidden"))
        await A.click('#mapbtn')
        await A.set_viewport_size({'width':390,'height':760}); await asyncio.sleep(.5); await A.screenshot(path=OUT+'/minimap_m.png')
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
