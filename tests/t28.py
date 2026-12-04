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
async def mk(ctx, errs, tag, url='index.html'):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/'+url); await asyncio.sleep(1); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':900,'height':1100}); errs=[]
        D = await mk(ctx, errs, 'D', 'debug.html'); await D.evaluate("localStorage.clear()")
        await D.get_by_text('魔王クリア（クリア後）').click(); await D.fill('#n-sky','7'); await D.click('#n-save')
        await D.select_option('#s-start','dcb'); await D.check('#s-god')
        await D.screenshot(path=OUT+'/dbg.png', full_page=True)
        print('new', await D.evaluate("localStorage.getItem('dotwalk_story_new_v1')"))
        print('ss', await D.evaluate("sessionStorage.getItem('dotwalk_debug')"))
        await D.click('#s-go'); await asyncio.sleep(1.5)
        await D.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2.5)
        print('scene', await D.evaluate("[curScene, save.cleared, save.tower, DEBUG]"))
        await D.evaluate("const st=stats.get(me.slot); st.life=0; st.down=true"); await asyncio.sleep(.5)
        print('god', await D.evaluate("const st=stats.get(me.slot); [st.down, st.life]"))
        await D.screenshot(path=OUT+'/dbg_game.png')
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
