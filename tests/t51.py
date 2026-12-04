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
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:63,talked:true,gear:{heart:true}}))")
        await A.evaluate('pickChar(3)'); await A.click('#create-story'); await asyncio.sleep(2); await A.evaluate(CLOSE)
        await A.evaluate("goTo('skyT','sky')"); await asyncio.sleep(5); await A.evaluate(CLOSE)
        print('floor 1', await A.evaluate("[areaOf('skyT').phase, areaOf('skyT').floor, stats.get(1).life, lifeMaxOf(stats.get(1))]"))
        await A.evaluate("stats.get(1).life = 1; for (const e of [...enemies.values()]) if (e.boss) enemies.delete(e.id)"); await asyncio.sleep(1.5)
        print('cleared', await A.evaluate("[areaOf('skyT').phase, stats.get(1).life, me.life, lifeMaxOf(stats.get(1)), $('banner').textContent]"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
