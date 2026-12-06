import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t81: iPad (2026-12-07a)
#  - Safari ignores user-scalable=no: in play a pinch (2 fingers moving / gesturestart) is stopped, so the page is not zoomed
#  - one finger still works (the stick)
#  - if the page got zoomed anyway, it is put back to 1 (unzoom)
#  - no full screen by itself any more (on iPad and Android it went in and out again at the start): only the 全画面 button
IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
PROBE = """(() => {
  const mk = n => new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: Array.from({length: n}, (_, i) => new Touch({ identifier: i, target: cv, clientX: 100 + i * 50, clientY: 100 })) });
  const one = mk(1), two = mk(2); cv.dispatchEvent(one); cv.dispatchEvent(two);
  const g = new Event('gesturestart', { bubbles: true, cancelable: true }); cv.dispatchEvent(g);
  return [one.defaultPrevented, two.defaultPrevented, g.defaultPrevented];
})()"""
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1133, 'height': 744}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPAD)
        errs = []
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5)
        await pg.evaluate("localStorage.clear(); pickChar(0); $('create-story').click()"); await asyncio.sleep(1.2)
        await pg.evaluate("$('wait-start').click()"); await asyncio.sleep(1.5)
        r = await pg.evaluate(PROBE); print('play', r)
        check(r == [False, True, True], 'in play: a 2-finger move and a pinch gesture are stopped, one finger is not')
        await pg.evaluate("window.fsAsked = 0; document.documentElement.requestFullscreen = () => { fsAsked++; return Promise.resolve(); }; 0")
        await pg.tap('#game', position={'x': 600, 'y': 300}); await asyncio.sleep(.3)
        check(await pg.evaluate("fsAsked") == 0, 'the first tap does not go full screen by itself')
        await pg.evaluate("$('fs').click()"); await asyncio.sleep(.2)
        check(await pg.evaluate("fsAsked") == 1, '...only the 全画面 button does')
        n = await pg.evaluate("window.vz = 0; unzoom = () => vz++; unzoomAt = -1e9; Object.defineProperty(visualViewport, 'scale', { get: () => 1.6, configurable: true }); fitPlay(); fitPlay(); vz")
        check(n == 1, 'zoomed anyway: put back (once, not over and over)')
        await pg.evaluate("$('leave').click()"); await asyncio.sleep(.6)
        check(not errs, 'ran cleanly ' + ' | '.join(errs[:3]))
        await b.close()
    srv.terminate()
    if ferr: print('FAILED', len(ferr)); sys.exit(1)
    print('ALL OK')
asyncio.run(main())
