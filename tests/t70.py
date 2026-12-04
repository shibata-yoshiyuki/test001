import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t70: the waiting room on a phone held sideways (landscape), with 10 players.
# Everything must be reachable: the start button and 部屋を出る must be on screen or reachable by scrolling,
# and nothing may stick out sideways.
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
SIZES = [(844, 390), (740, 360), (667, 375), (568, 320), (932, 430)]
MEASURE = """() => {
  const r = id => { const b = $(id).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; };
  const sc = document.scrollingElement;
  const box = $('wait');
  return { vw: innerWidth, vh: innerHeight, docW: sc.scrollWidth, docH: sc.scrollHeight, boxScrollH: box.scrollHeight, boxClientH: box.clientHeight,
           start: r('wait-start'), leave: r('wait-leave'), list: r('wait-list'), box: r('wait'),
           cols: getComputedStyle($('wait-list')).gridTemplateColumns.split(' ').length };
}"""
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.6); return pg
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("$('name-in') && ($('name-in').value='おやだよ'); document.querySelector('#pick-0').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        pages = [A]
        for i in range(1, 10):
            P = await mk(ctx, errs, 'P%d' % (i + 1))
            await P.evaluate(f"document.querySelector('#pick-{i % 9}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()")
            pages.append(P); await asyncio.sleep(.4)
        await asyncio.sleep(3)
        print('count', await A.evaluate("$('wait-count').textContent"))
        B = pages[1]
        for (w, h) in SIZES:
            for who, pg in (('host', A), ('guest', B)):
                await pg.set_viewport_size({'width': w, 'height': h}); await pg.bring_to_front(); await asyncio.sleep(.4)
                m = await pg.evaluate(MEASURE)
                await pg.screenshot(path=f'{OUT}/t70_{who}_{w}x{h}.png')
                btn = m['start'] if who == 'host' else m['leave']
                side = m['docW'] > m['vw'] + 1
                # the button must be reachable: either on screen or by scrolling the page / the box
                reach = btn[1] <= max(m['docH'], m['vh']) + 1 and (m['docH'] > m['vh'] or btn[1] <= m['vh'] or m['boxScrollH'] > m['boxClientH'])
                onscreen = btn[1] <= m['vh']
                print(who, f'{w}x{h}', 'cols', m['cols'], 'docH', m['docH'], 'vh', m['vh'], 'btn', btn, 'onscreen', onscreen, 'side-overflow', side)
                if side: ferr.append(f'{who} {w}x{h} sideways overflow {m["docW"]}>{m["vw"]}')
                if not reach: ferr.append(f'{who} {w}x{h} button unreachable')
        # the start still works after all the resizing
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.3)   # nobody pressed 準備OK: the first press only warns
        await A.set_viewport_size({'width': 568, 'height': 320}); await asyncio.sleep(.2); await A.screenshot(path=f'{OUT}/t70_host_armed_568x320.png')
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1.5)
        print('started', await A.evaluate("screen"), await B.evaluate("screen"))
        if await B.evaluate("screen") != 'play': ferr.append('guest did not start')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
