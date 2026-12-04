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
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|2,talked:true,gear:{book:true}}))")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        print('btn', await A.evaluate("$('cbook').hidden"))
        print('king', await A.evaluate("kingLines(prog()).map(l=>l.t).join(' / ')"))
        # second treasure -> hint
        await A.evaluate("onStoryClear({ch:3})"); await asyncio.sleep(8)
        print('hint', await A.evaluate("$('banner').textContent"))
        print('king2', await A.evaluate("kingLines(prog()).map(l=>l.t).slice(-1)[0]"))
        await A.evaluate("goTo('k0','castle2')"); await asyncio.sleep(1)
        await A.evaluate("withMap(curScene, () => doCombo('fire+wind', me.x, me.y, me.slot, performance.now()))"); await asyncio.sleep(2.6)
        print('found', await A.evaluate("[save.combos, $('play-msg').textContent, JSON.parse(localStorage.getItem('dotwalk_story_new_v1')).combos]"))
        await A.keyboard.press('KeyC'); await asyncio.sleep(.4)
        print('panel', await A.evaluate("[$('cbook-panel').hidden, $('cbook-count').textContent]"))
        await A.screenshot(path=OUT+'/cbook.png')
        await A.keyboard.press('Escape'); await asyncio.sleep(.2); print('closed', await A.evaluate("$('cbook-panel').hidden"))
        await A.set_viewport_size({'width':390,'height':760}); await A.click('#cbook'); await asyncio.sleep(.4); await A.screenshot(path=OUT+'/cbook_m.png')
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
