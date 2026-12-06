import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t80: the zoom stays put when the visible height changes a little (a phone's address bar, going full screen) (2026-12-06e)
#  - before: on a phone with 2.625 pixels per CSS px, 320 -> 336 tall flipped the zoom 2x <-> 3x (the map jumped in size)
#  - still chosen again for: the 見え方 button / turning the phone / a new game (not for a big change in size any more: 2026-12-06f)
#  - a change is followed once it has settled (0.2 s); meanwhile the picture is not stretched
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 780, 'height': 320}, device_scale_factor=2.625, is_mobile=True, has_touch=True)
        errs = []
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5)
        await pg.evaluate("localStorage.clear(); pickChar(0); $('create-story').click()"); await asyncio.sleep(1.2)
        await pg.evaluate("$('wait-start').click()"); await asyncio.sleep(1.5)
        Z = "zoomAt.scale"
        z0 = await pg.evaluate(Z); seen = set(); ws = set()
        for h in [320, 336, 352, 376, 392, 376, 340, 320, 392]:      # the address bar comes and goes, full screen
            await pg.set_viewport_size({'width': 780, 'height': h}); await asyncio.sleep(.45)
            seen.add(await pg.evaluate(Z)); ws.add(await pg.evaluate("VW"))
        print('zoom', z0, seen, 'widths', ws)
        check(seen == {z0} and len(ws) == 1, 'the zoom (and the width you see) stays while only the height changes a little')
        check(await pg.evaluate("VH") == await pg.evaluate("Math.ceil(cv.getBoundingClientRect().height * devicePixelRatio / zoomAt.scale)"), 'the height you see follows the window')
        await pg.evaluate("$('zoom').click()"); await asyncio.sleep(.3)
        z1 = await pg.evaluate(Z); print('見え方', z1)
        check(z1 != z0, 'the 見え方 button still changes the zoom')
        await pg.evaluate("$('zoom').click(); $('zoom').click()"); await asyncio.sleep(.3)
        check(await pg.evaluate(Z) == z0, '...and comes back round')
        # settling: right after a change the picture keeps its size (no stretching), then follows
        css0 = await pg.evaluate("cv.style.height")
        await pg.set_viewport_size({'width': 780, 'height': 330}); await asyncio.sleep(.05)
        check(await pg.evaluate("cv.style.height") == css0, 'right after a change: the picture is not stretched yet')
        await asyncio.sleep(.5)
        check(await pg.evaluate("cv.style.height") != css0 and abs(await pg.evaluate("parseFloat(cv.style.height) - innerHeight")) < 3, '...then it follows the new size')
        await pg.set_viewport_size({'width': 392, 'height': 780}); await asyncio.sleep(.6)
        check(await pg.evaluate("zoomAt.tall"), 'turning the phone: chosen again (tall)')
        await pg.set_viewport_size({'width': 780, 'height': 392}); await asyncio.sleep(.6)
        check(await pg.evaluate(Z) == z0, 'turned back: the same zoom as before (remembered for each way round)')
        await pg.set_viewport_size({'width': 1000, 'height': 500}); await asyncio.sleep(.6)
        check(await pg.evaluate(Z) == z0, 'a big change in size during the game: the zoom stays (only more to see)')
        await pg.evaluate("$('leave').click()"); await asyncio.sleep(.6)
        await pg.evaluate("$('create-story').click()"); await asyncio.sleep(1.2); await pg.evaluate("$('wait-start').click()"); await asyncio.sleep(1.2)
        print('new game zoom', await pg.evaluate(Z))
        check(await pg.evaluate(Z) != z0, 'a new game on the bigger window: chosen again')
        await pg.evaluate("$('leave').click()"); await asyncio.sleep(.6)
        check(await pg.evaluate("screen") == 'lobby', 'left the game')
        print('errors', errs)
        check(not errs, 'the page ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
