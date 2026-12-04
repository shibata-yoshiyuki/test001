import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)                                  # the game (repository root)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')    # screenshots and other output
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

STUB=open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(.8); return pg
async def join(pg, code, c):
    await pg.evaluate(f"document.querySelector('#pick-{c}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
async def main():
    m = sys.argv[1] if len(sys.argv) > 1 else 'story'
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':900,'height':640})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        btn = {'story':'#create-story','coop':'#create-coop','pvp':'#create'}[m]
        await A.evaluate(f"document.querySelector('#pick-0').click(); document.querySelector('{btn}').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        print('host', await A.evaluate("[screen, $('wait-mode').textContent, $('wait-count').textContent, $('wait-start').hidden, enemies.size]"))
        B = await mk(ctx, errs, 'B'); await join(B, code, 3)
        C = await mk(ctx, errs, 'C'); await join(C, code, 5)
        print('B', await B.evaluate("[screen, $('wait-count').textContent, $('wait-start').hidden, [...document.querySelectorAll('#wait-list li')].map(l=>l.textContent).join(' | ')]"))
        print('A list', await A.evaluate("[...document.querySelectorAll('#wait-list li')].map(l=>l.textContent).join(' | ')"))
        await A.bring_to_front(); await asyncio.sleep(.5); await A.screenshot(path=f'{OUT}/t63_wait_{m}.png')
        await B.set_viewport_size({'width':390,'height':760}); await B.bring_to_front(); await asyncio.sleep(.5); await B.screenshot(path=f'{OUT}/t63_wait_phone.png')
        await B.evaluate("$('wait-leave').click()"); await asyncio.sleep(17)
        print('after B left: A', await A.evaluate("$('wait-count').textContent"), 'C', await C.evaluate("$('wait-count').textContent"), 'B', await B.evaluate("screen"))
        await asyncio.sleep(2)    # (with the 17 s above) longer than the 15 s timeout altogether: nobody may be dropped after the start
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1.5)
        print('started: A', await A.evaluate("[screen, $('mode-chip').textContent.slice(0,30)]"), 'C', await C.evaluate("[screen, $('mode-chip').textContent.slice(0,30)]"))
        await asyncio.sleep(4)
        print('still together', await A.evaluate("conns.size"), await C.evaluate("[screen, others.size]"))
        D = await mk(ctx, errs, 'D'); await join(D, code, 7)
        print('late D', await D.evaluate("[screen, others.size, $('wait').hidden]"), 'A count', await A.evaluate("$('count').textContent"))
        print('errors', errs[:6], len(errs)); await b.close()
    srv.kill()
asyncio.run(main())
