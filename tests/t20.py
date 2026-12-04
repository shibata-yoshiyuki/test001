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
        ctx = await b.new_context(viewport={'width':1000,'height':700}); errs=[]
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        print('A', await A.evaluate("[curScene, Math.round(me.x/TILE*10)/10, Math.round(me.y/TILE*10)/10, me.dir, Math.round(KING.y/TILE), canStand(me.x,me.y)]"))
        print('B', await Bp.evaluate("[curScene, Math.round(me.x/TILE*10)/10, Math.round(me.y/TILE*10)/10, me.dir, canStand(me.x,me.y)]"))
        await asyncio.sleep(.3); await A.screenshot(path=OUT+'/start.png')
        # coming back through the door still puts you by the door
        await A.evaluate("dlgQueue=[]; while(dlgOpen) nextLine(); goTo('k0','castle2'); goTo('castle2','k0')"); await asyncio.sleep(.3)
        print('back from the square', await A.evaluate("[Math.round(me.x/TILE*10)/10, Math.round(me.y/TILE*10)/10]"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
