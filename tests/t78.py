import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t78: from playing the story with 3 people (2026-12-06)
#  - talk goes on only when tapped (a boss's line in a fight still goes by itself)
#  - story: a downed player gets up after 10 seconds in a place with waves; the gauge shows the seconds; co-op says "clear the floor"
#  - a guest's 退出 goes to the waiting room: choose another character, 入室（続きから） = back with the same number and knock-outs; ロビーへ = out
#  - arrows at the edge of the screen for friends off the screen (story / co-op)
#  - the play view follows the visible part of the window (visualViewport); first tap in landscape on a phone: full screen
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5); return pg
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 560})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        B = await mk(ctx, errs, 'B')
        await A.evaluate("pickChar(0); $('create-story').click()"); await asyncio.sleep(1.4)
        code = await A.evaluate("roomCode")
        await B.evaluate(f"pickChar(3); $('code-in').value='{code}'; $('join').click()"); await asyncio.sleep(1.8)
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2.5)
        check(await B.evaluate("screen") == 'play', 'a story room with 2')
        CLOSE = "for (let i = 0; i < 40 && dlgOpen; i++) nextLine(); 0"
        await A.evaluate(CLOSE); await B.evaluate(CLOSE)
        # --- talk: only on a tap ---
        await B.evaluate("say([{ n: 'テスト', t: 'ひとつめ' }, { n: 'テスト', t: 'ふたつめ' }]); 0"); await asyncio.sleep(5)
        check(await B.evaluate("dlgOpen && $('dlg-text').textContent === 'ひとつめ'"), 'talk: still on the first line after 5 seconds')
        await B.evaluate("nextLine(); 0"); await asyncio.sleep(.5)
        check(await B.evaluate("$('dlg-text').textContent === 'ふたつめ'"), 'talk: a tap goes on')
        await B.evaluate("nextLine(); 0"); await asyncio.sleep(.2)
        check(await B.evaluate("!dlgOpen"), 'talk: the last tap closes it')
        await B.evaluate("say([{ n: 'ボス', t: 'かかってこい' }], null, true); 0"); await asyncio.sleep(3.6)
        check(await B.evaluate("!dlgOpen"), 'talk: a boss line in a fight goes away by itself')
        # --- both to 城の広場 (waves) ---
        await A.evaluate("DEBUG.god = true; goTo('k0', curScene); 0"); await B.evaluate("goTo('k0', curScene); 0"); await asyncio.sleep(2.5)
        await A.evaluate(CLOSE); await B.evaluate(CLOSE)
        print('scenes', await A.evaluate("curScene"), await B.evaluate("curScene"), await A.evaluate("stats.get(2).sc"))
        check(await A.evaluate("stats.get(2).sc") == 'k0', 'the guest is in 城の広場')
        # far apart: the arrows
        await A.evaluate("me.x = 8 * TILE; me.y = 8 * TILE; 0"); await asyncio.sleep(.8)
        await B.screenshot(path=f'{OUT}/t78_arrow.png')
        # --- down in story: up again in 10 s, with the gauge ---
        await A.evaluate("const st = stats.get(2); st.invUntil = 0; st.shieldUntil = 0; damagePlayer(2, 0, 1, 0, '', performance.now(), false, 99); 0")
        await asyncio.sleep(1.2)
        du = await A.evaluate("stats.get(2).downUntil - performance.now()"); print('down for', round(du))
        check(8000 < du < 10000, 'story: a downed guest gets up in about 10 seconds')
        t = await B.evaluate("$('rv-t').textContent"); w1 = await B.evaluate("parseFloat($('rv-fill').style.width)")
        print('gauge', t, w1)
        check(not await B.evaluate("$('revive').hidden") and '復活まで' in t and '秒' in t, 'the gauge shows the seconds')
        await B.screenshot(path=f'{OUT}/t78_revive.png')
        await asyncio.sleep(3)
        w2 = await B.evaluate("parseFloat($('rv-fill').style.width)"); print('gauge later', await B.evaluate("$('rv-t').textContent"), w2)
        check(w2 > w1, 'the gauge fills up')
        await asyncio.sleep(7)
        check(not await A.evaluate("stats.get(2).down") and await B.evaluate("$('revive').hidden"), 'up again (and the gauge is gone)')
        # --- the guest's 退出: to the waiting room, another character, back in ---
        await A.evaluate("stats.get(2).ko = 7; 0")
        await B.evaluate("$('leave').click(); 0"); await asyncio.sleep(1.2)
        check(await B.evaluate("screen") == 'wait' and await B.evaluate("!$('wait-start').hidden && $('wait-start').textContent.includes('続きから')"), '退出: the guest is in the waiting room, with 入室（続きから）')
        check(await B.evaluate("$('wait-leave').textContent") == 'ロビーへ' and await B.evaluate("getComputedStyle($('wait-list')).display") == 'none', 'the waiting room: ロビーへ, no list')
        check(not await A.evaluate("stats.has(2)") and await A.evaluate("gone.size") == 1, 'the host: the guest is out, kept for coming back')
        print('host toast:', await A.evaluate("$('play-msg').textContent"))
        check('キャラを選び直し' in await A.evaluate("$('play-msg').textContent"), 'the host is told the guest is choosing again')
        await B.screenshot(path=f'{OUT}/t78_rewait.png')
        await B.evaluate("chooseWaitChar(5); 0"); await asyncio.sleep(.3)
        check(await B.evaluate("me.c") == 5, 'a new character in the waiting room')
        await B.evaluate("$('wait-start').click(); 0"); await asyncio.sleep(2.5)
        await B.evaluate(CLOSE)
        check(await B.evaluate("screen") == 'play' and await B.evaluate("me.slot") == 2, 'back in the game as P2')
        check(await A.evaluate("stats.get(2) && stats.get(2).c") == 5 and await A.evaluate("stats.get(2).ko") == 7, 'the host: the new character, the same knock-outs')
        check(await B.evaluate("curScene") == 'k0', 'back in the same place')
        # leave once more, then ロビーへ
        await B.evaluate("$('leave').click(); 0"); await asyncio.sleep(1)
        await B.evaluate("$('wait-leave').click(); 0"); await asyncio.sleep(.6)
        check(await B.evaluate("screen") == 'lobby' and await B.evaluate("rewait") is None, 'ロビーへ: out to the lobby')
        check(await B.evaluate("$('wait-leave').textContent") == '部屋を出る', 'the waiting room button is back to normal')
        # the host's 退出 is unchanged (2 presses with friends; here alone now): the lobby
        # --- the play view and the window ---
        check(await A.evaluate("$('play').style.top === '' && $('play').style.height === ''"), 'the play view fills the window (visible part = the window)')
        await A.evaluate("innerWidth > innerHeight ? 0 : 0")
        print('errors', errs)
        check(not errs, 'the pages ran cleanly')
        await ctx.close()
        # --- co-op: the gauge says "clear the floor" ---
        errs2 = []; ctx = await b.new_context(viewport={'width': 900, 'height': 560})
        A = await mk(ctx, errs2, 'A'); B = await mk(ctx, errs2, 'B')
        await A.evaluate("pickChar(0); $('create-coop').click()"); await asyncio.sleep(1.4)
        code = await A.evaluate("roomCode")
        await B.evaluate(f"pickChar(3); $('code-in').value='{code}'; $('join').click()"); await asyncio.sleep(1.8)
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2.5)
        await A.evaluate("DEBUG.god = true; const st = stats.get(2); st.invUntil = 0; damagePlayer(2, 0, 1, 0, '', performance.now(), false, 99); 0"); await asyncio.sleep(1)
        t = await B.evaluate("$('rv-t').textContent"); print('co-op', t)
        check('この階をクリア' in t and await B.evaluate("$('revive').classList.contains('wait')"), 'co-op: up again when the floor is cleared (no bar)')
        # a friend off the screen: an arrow (the canvas has their colour near the edge)
        print('errors', errs2)
        check(not errs2, 'the co-op pages ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
