import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t71: the waiting room — choosing another character there, and 準備OK
#  - a guest and the host change their character; everyone's list, the host's record (weapon, lives) and the game follow
#  - 準備OK shows in everyone's list; changing character takes it back
#  - the host's 入室 starts at once when everyone is ready; otherwise it names who is not and needs a second press within 4 s
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.6); return pg
async def join(pg, code, c):
    await pg.evaluate(f"document.querySelector('#pick-{c}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.2)
LIST = "[...document.querySelectorAll('#wait-list li')].map(l => l.textContent).join(' | ')"
async def pick(pg, i):
    await pg.evaluate("$('wait-char').click()"); await asyncio.sleep(.2)
    await pg.evaluate(f"document.querySelector('#wait-chars button[data-i=\"{i}\"]').click()"); await asyncio.sleep(.6)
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
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await join(B, code, 1)
        C = await mk(ctx, errs, 'C'); await join(C, code, 2)
        check(await A.evaluate("$('wait-ready').hidden && !$('wait-start').hidden") and await B.evaluate("!$('wait-ready').hidden && $('wait-start').hidden"), 'host has 入室, guests have 準備OK')
        print('A list', await A.evaluate(LIST)); print('A start', await A.evaluate("$('wait-start').textContent"))
        check('準備OK 0/2' in await A.evaluate("$('wait-start').textContent"), 'start button counts 0/2 ready')
        # 1) characters
        await pick(B, 4); await pick(A, 7)
        st2 = await A.evaluate("(s => [s.c, s.weapon, s.lm, s.life])(stats.get(2))")
        print('A stats P2', st2, 'B me', await B.evaluate("[me.c, me.w]"))
        check(st2[0] == 4 and st2[1] == await A.evaluate("charWeapon(4)") and st2[2] == await A.evaluate("charLife(4)"), 'host record follows the guest\'s new character')
        check(await C.evaluate("waitPs.map(p => p[1]).join()") == '7,4,2', 'everyone sees the new characters')
        check(await A.evaluate("stats.get(1).c") == 7 and await A.evaluate("localStorage.getItem('chara')") == '7', 'host\'s own change kept (and remembered)')
        await B.evaluate("$('wait-char').click()"); await asyncio.sleep(.3)
        await B.screenshot(path=f'{OUT}/t71_picker.png')
        await B.set_viewport_size({'width': 844, 'height': 390}); await asyncio.sleep(.3); await B.screenshot(path=f'{OUT}/t71_picker_land.png')
        check(await B.evaluate("document.querySelector('#wait-ready').getBoundingClientRect().bottom <= innerHeight"), 'landscape: buttons on screen with the picker open')
        await B.evaluate("$('wait-char').click()"); await B.set_viewport_size({'width': 900, 'height': 700})
        # 2) ready, and the start with someone not ready
        await B.evaluate("$('wait-ready').click()"); await asyncio.sleep(.6)
        print('A list', await A.evaluate(LIST))
        check(await C.evaluate("waitPs.find(p => p[0] === 2)[3]") == 1 and '準備OK 1/2' in await A.evaluate("$('wait-start').textContent"), 'B ready shows everywhere (1/2)')
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.4)
        t = await A.evaluate("$('wait-start').textContent"); print('armed', t)
        check(await A.evaluate("screen") == 'wait' and 'P3' in t, 'not everyone ready: first press only warns (names P3)')
        await A.screenshot(path=f'{OUT}/t71_armed.png')
        await asyncio.sleep(4.4)
        check(await A.evaluate("screen") == 'wait' and '準備OK 1/2' in await A.evaluate("$('wait-start').textContent"), 'after 4 s the warning goes away')
        # 3) changing character takes 準備OK back
        await pick(B, 6)
        check(await A.evaluate("waitPs.find(p => p[0] === 2)[3]") == 0 and await B.evaluate("$('wait-ready').getAttribute('aria-pressed')") == 'false', 'changing character un-readies')
        await pick(C, 2)   # the same character again: stays as it was (not ready anyway); now ready
        await C.evaluate("$('wait-ready').click()"); await asyncio.sleep(.3); await pick(C, 2)
        check(await A.evaluate("waitPs.find(p => p[0] === 3)[3]") == 1, 'picking the same character keeps 準備OK')
        await B.evaluate("$('wait-ready').click()"); await asyncio.sleep(.2); await B.evaluate("$('wait-ready').click()"); await asyncio.sleep(.5)
        check(await A.evaluate("waitPs.find(p => p[0] === 2)[3]") == 0, '準備OK can be taken back')
        await B.evaluate("$('wait-ready').click()"); await asyncio.sleep(.6)
        await A.screenshot(path=f'{OUT}/t71_allready.png')
        # 4) everyone ready: one press starts
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1.8)
        check(await A.evaluate("screen") == 'play' and await B.evaluate("screen") == 'play' and await C.evaluate("screen") == 'play', 'all ready: one press starts everyone')
        await asyncio.sleep(1)
        print('B me', await B.evaluate("[me.c, me.w, me.life, me.lm]"), 'A sees B', await A.evaluate("[...others.values()].find(o => o.slot === 2).c"), 'C sees A', await C.evaluate("[...others.values()].find(o => o.slot === 1).c"))
        check(await B.evaluate("me.c") == 6 and await B.evaluate("me.w") == await B.evaluate("charWeapon(6)") and await B.evaluate("me.lm") == await B.evaluate("charLife(6)"), 'in the game B is the new character')
        check(await A.evaluate("[...others.values()].find(o => o.slot === 2).c") == 6 and await C.evaluate("[...others.values()].find(o => o.slot === 1).c") == 7, 'others see the new characters in the game')
        # 5) a room where nobody pressed 準備OK: two presses start it
        for pg in (A, B, C): await pg.evaluate("endRoom('')")
        await asyncio.sleep(.5)
        await A.evaluate("show('select'); document.querySelector('#pick-0').click(); document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode"); await join(B, code, 3)
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.5)
        check(await A.evaluate("screen") == 'wait', 'pvp: first press waits')
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1.5)
        check(await A.evaluate("screen") == 'play' and await B.evaluate("screen") == 'play', 'second press within 4 s starts anyway')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
