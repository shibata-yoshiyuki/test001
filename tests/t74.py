import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t74: who came in / who left, in the player list during the game
#  - someone joins mid-game: their line glows with 「入った！」 for 5 s (on the host and on the others), not on the newcomer's own list
#  - someone leaves: a grey 「抜けました」 line for 5 s, then gone
#  - the same person back (same character and name, same tab): 「もどった！」
#  - the people already there when the game starts are not marked
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.6); return pg
async def join(pg, code, c, nm):
    await pg.evaluate(f"pickChar({c}); setName('{nm}'); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.2)
TAGS = "[...document.querySelectorAll('#plist li')].map(l => l.className + ':' + l.textContent).join(' | ')"
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 640})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("pickChar(0); setName('おや'); $('create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await join(B, code, 3, 'びー')
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(3)
        t = await A.evaluate(TAGS); print('start A:', t)
        check('joined' not in t and 'left' not in t, 'no marks for the people there at the start')
        # C joins mid-game
        C = await mk(ctx, errs, 'C'); await join(C, code, 5, 'しー'); await asyncio.sleep(.8)
        ta, tb, tc = await A.evaluate(TAGS), await B.evaluate(TAGS), await C.evaluate(TAGS)
        print('C in  A:', ta); print('C in  B:', tb); print('C in  C:', tc)
        check('joined:P3' in ta and '入った！' in ta, 'host: P3 glows with 入った！')
        check('joined:P3' in tb and '入った！' in tb, 'other guest: P3 glows with 入った！')
        check('joined' not in tc, 'the newcomer\'s own list has no marks')
        await A.screenshot(path=f'{OUT}/t74_joined.png')
        await asyncio.sleep(5.5)
        check('joined' not in await A.evaluate(TAGS), 'after 5 s the glow is gone')
        # C leaves
        await C.evaluate("$('leave').click()"); await asyncio.sleep(1.2)
        ta, tb = await A.evaluate(TAGS), await B.evaluate(TAGS); print('C out A:', ta); print('C out B:', tb)
        check('left:P3' in ta and '抜けました' in ta and 'left:P3' in tb, 'P3 shows 抜けました (host and guest)')
        await A.screenshot(path=f'{OUT}/t74_left.png')
        # C comes back (same tab, same character and name) within 5 s
        await join(C, code, 5, 'しー'); await asyncio.sleep(.6)
        ta = await A.evaluate(TAGS); print('C back A:', ta)
        check('joined:P3' in ta and 'もどった！' in ta and 'left' not in ta, 'back: もどった！ and no grey line')
        # someone leaves and nobody comes back: the grey line goes after 5 s
        await asyncio.sleep(5.5)
        await B.evaluate("$('leave').click()"); await asyncio.sleep(1)
        check('left:P2' in await A.evaluate(TAGS), 'P2 left: grey line')
        await asyncio.sleep(5.3)
        ta = await A.evaluate(TAGS); print('later A:', ta)
        check('P2' not in ta, 'after 5 s the grey line is gone')
        # folded list keeps the tag
        D = await mk(ctx, errs, 'D'); await join(D, code, 7, 'でぃー'); await asyncio.sleep(.6)
        await A.evaluate("$('plist').classList.add('fold')"); await asyncio.sleep(.2)
        check(await A.evaluate("[...document.querySelectorAll('#plist li.joined .ptag')].some(t => t.offsetParent)"), 'folded list: the tag still shows')
        await A.screenshot(path=f'{OUT}/t74_folded.png')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
