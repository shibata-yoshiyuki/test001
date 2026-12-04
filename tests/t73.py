import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t73: the host leaving — with others in the room, 部屋を出る / 退出 asks again (4 s), because the room ends for everyone
#  - waiting room: the first press warns (button + message), goes back after 4 s; two presses end the room, the guest goes back to the lobby
#  - in the game: the same with 退出 (a toast explains)
#  - alone, or as a guest: one press leaves at once
#  - closing / reloading the host's page with others in the room asks the browser to confirm (beforeunload)
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.6); return pg
async def join(pg, code, c):
    await pg.evaluate(f"pickChar({c}); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.2)
UNLOAD = "(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; })()"
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 700})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        # alone in the waiting room: one press
        await A.evaluate("pickChar(0); $('create-coop').click()"); await asyncio.sleep(1.5)
        check(not await A.evaluate(UNLOAD), 'alone: no browser confirm')
        await A.evaluate("$('wait-leave').click()"); await asyncio.sleep(.5)
        check(await A.evaluate("screen") == 'lobby', 'host alone: one press leaves')
        # with a guest
        await A.evaluate("$('create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await join(B, code, 3)
        check(await A.evaluate(UNLOAD), 'with a guest: closing the page asks the browser to confirm')
        check(not await B.evaluate(UNLOAD), 'the guest\'s page does not ask')
        await A.evaluate("$('wait-leave').click()"); await asyncio.sleep(.4)
        t = await A.evaluate("[screen, $('wait-leave').textContent, $('wait-msg').textContent]"); print('armed', t)
        check(t[0] == 'wait' and 'もう一度' in t[1] and '全員ロビー' in t[2], 'waiting room: the first press warns')
        await A.screenshot(path=f'{OUT}/t73_wait_armed.png')
        await asyncio.sleep(4.3)
        check(await A.evaluate("[screen, $('wait-leave').textContent]") == ['wait', '部屋を出る'], 'after 4 s the button is back')
        # start, then 退出 in the game
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1.8)
        check(await B.evaluate("screen") == 'play', 'started')
        await A.evaluate("$('leave').click()"); await asyncio.sleep(.4)
        t = await A.evaluate("[screen, $('leave').textContent, $('play-msg').textContent]"); print('armed in game', t)
        check(t[0] == 'play' and 'もう一度' in t[1] and '全員ロビー' in t[2], 'in the game: the first 退出 warns')
        await A.screenshot(path=f'{OUT}/t73_play_armed.png')
        await asyncio.sleep(.5)
        check(await B.evaluate("screen") == 'play', 'the guest is still playing')
        await A.evaluate("$('leave').click()"); await asyncio.sleep(1.5)
        check(await A.evaluate("screen") == 'lobby', 'second press: the host leaves')
        await asyncio.sleep(1.5)
        print('B', await B.evaluate("[screen, $('lobby-msg').textContent]"))
        check(await B.evaluate("screen") == 'lobby' and '親' in await B.evaluate("$('lobby-msg').textContent"), 'the guest is back in the lobby with a message')
        # a guest leaves with one press
        await A.evaluate("$('create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode"); await join(B, code, 3)
        await B.evaluate("$('wait-leave').click()"); await asyncio.sleep(.5)
        check(await B.evaluate("screen") == 'lobby', 'a guest leaves with one press')
        # the button text is back to normal next time (armed, then the room started)
        await A.evaluate("$('wait-leave').click()"); await asyncio.sleep(.2)
        await A.evaluate("endRoom('')"); await asyncio.sleep(.3)
        await A.evaluate("$('create').click()"); await asyncio.sleep(1.5)
        check(await A.evaluate("$('wait-leave').textContent") == '部屋を出る', 'a new room: the button starts as 部屋を出る')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
