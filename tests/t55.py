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
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':900,'height':640})
        A = await ctx.new_page(); await A.add_init_script(AUTO); A.on('pageerror', lambda e: errs.append(str(e)))
        await A.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await A.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await A.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:63,talked:true,tower:{sky:0,under:0}}))")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        print('TOWER_TOP', await A.evaluate("TOWER_TOP"))
        for key, frm in [('sky', 'k0'), ('under', 'k0')]:
            await A.evaluate(f"goTo('{key}','{frm}')"); await asyncio.sleep(1.5); await A.evaluate(CLOSE)
            bd = await A.evaluate("BOARDS.map(b=>({key:b.key,x:b.x,y:b.y}))")
            npc = await A.evaluate("NPCS.filter(n=>n.dyn).map(n=>({n:n.n,x:n.x,y:n.y}))")
            print(key, 'board', bd, 'challenger', npc)
            # stand in front of the sign: read it
            await A.evaluate(CLOSE); await A.evaluate(f"me.x={bd[0]['x']}-6; me.y={bd[0]['y']}+16"); await asyncio.sleep(.5)
            print(' at sign:', await A.evaluate("[$('atk-name').textContent, canStand(me.x, me.y)]"))
            await A.evaluate("doInteract()"); await asyncio.sleep(1.5); print(' sign says:', await A.evaluate("$('dlg-text').textContent")); await A.evaluate(CLOSE)
            for f in [0, 3, 8, 13, 15, 17, 25, 30]:
                await A.evaluate(f"save.tower.{key} = {f}; (()=>{{ const n={{x:{npc[0]['x']},y:{npc[0]['y']}}}, b={{x:{bd[0]['x']},y:{bd[0]['y']}}}; for (let r=14;r<26;r+=2) for (let a=0;a<6.28;a+=.3) {{ const x=n.x+Math.cos(a)*r, y=n.y+Math.sin(a)*r; if (canStand(x,y) && Math.hypot(x-b.x,y-b.y) > Math.hypot(x-n.x,y-n.y)+6) {{ me.x=x; me.y=y; return; }} }} }})()"); await asyncio.sleep(.3)
                if f == 0: print('   pos', await A.evaluate("[Math.round(me.x), Math.round(me.y), canStand(me.x,me.y), interact, talkTo && (talkTo.n || (talkTo.board && 'board'))]"))
                await A.evaluate("doInteract()"); await asyncio.sleep(.1)
                lines = await A.evaluate("[dlgFull, ...dlgQueue.map(l=>l.t||l)]")
                print(f'  {f:2d}F:', ' / '.join(lines)); await A.evaluate(CLOSE)
            await A.evaluate(f"save.tower.{key} = 17; me.x={bd[0]['x']}+40; me.y={bd[0]['y']}+30"); await asyncio.sleep(.6)
            await A.screenshot(path=f'{OUT}/board_{key}.png')
            await A.evaluate(f"save.tower.{key} = 30"); await asyncio.sleep(.4)
            await A.screenshot(path=f'{OUT}/board_{key}_top.png')
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
