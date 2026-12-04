import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t72: the simple lobby (no character screen) — the character and the name are chosen in the waiting room
#  - the page opens on the lobby: 部屋を作る (ストーリー／協力／対戦モード) and 部屋に入る; no long texts, no character cards
#  - the first time, a random name (remembered); the last character is remembered
#  - in the waiting room: the name box (and 🎲) and the character picker (open at first); a guest's / the host's new name reaches everyone and the game
#  - an invite link fills in the room code
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag, q=''):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html' + q); await asyncio.sleep(.6); return pg
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []
        # a fresh browser: the lobby straight away, a random name
        ctxA = await b.new_context(viewport={'width': 900, 'height': 700})
        A = await mk(ctxA, errs, 'A')
        txt = await A.evaluate("document.querySelector('.wrap').innerText")
        print('lobby text:', txt.replace('\n', ' / '))
        check(await A.evaluate("screen") == 'lobby' and not await A.evaluate("$('lobby').hidden"), 'the page opens on the lobby')
        check(await A.evaluate("!document.getElementById('select') && !document.getElementById('back') && !document.querySelector('a[href=\"items.html\"]')"), 'no character screen, no キャラを選び直す, no アイテム素材一覧')
        check(await A.evaluate("[$('create-story').textContent, $('create-coop').textContent, $('create').textContent].join()") == 'ストーリー,協力,対戦モード', 'buttons: ストーリー／協力／対戦モード')
        check('最大10人' not in txt and '魔王の手下' not in txt, 'no long explanations')
        nm = await A.evaluate("me.nm"); print('random name', nm)
        check(len(nm) > 0 and await A.evaluate("localStorage.getItem(NAME_KEY)") == nm, 'a random name the first time (remembered)')
        await A.screenshot(path=f'{OUT}/t72_lobby.png')
        await A.set_viewport_size({'width': 390, 'height': 760}); await asyncio.sleep(.2); await A.screenshot(path=f'{OUT}/t72_lobby_phone.png')
        await A.set_viewport_size({'width': 900, 'height': 700})
        await A.reload(); await asyncio.sleep(.6)
        check(await A.evaluate("me.nm") == nm, 'the same name after a reload')
        c0 = await A.evaluate("me.c")
        # the host makes a room: waiting room with the name and the picker
        await A.evaluate("document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        check(await A.evaluate("screen") == 'wait' and await A.evaluate("$('nick').value") == nm and not await A.evaluate("$('wait-chars').hidden"), 'waiting room: name box filled, character list open')
        check(await A.evaluate("document.querySelector('#wait-chars button.on').dataset.i") == str(c0), 'the current character is marked')
        code = await A.evaluate("roomCode")
        # a guest (another browser) by the invite link
        B = await mk(ctxA, errs, 'B', '?room=' + code)   # (the same browser: the test stand-in for PeerJS only reaches tabs of one browser)
        check(await B.evaluate("$('code-in').value") == code and await B.evaluate("screen") == 'lobby', 'invite link: the code is filled in')
        await B.evaluate("$('join').click()"); await asyncio.sleep(2.2)
        bnm = await B.evaluate("me.nm"); print('B name', bnm)
        await B.screenshot(path=f'{OUT}/t72_wait_guest.png')
        # B types a name, then rolls the dice
        await B.fill('#nick', 'ゆうしゃB'); await asyncio.sleep(.6)
        check(await A.evaluate("stats.get(2).nm") == 'ゆうしゃB' and 'ゆうしゃB' in await A.evaluate("$('wait-list').textContent"), 'a guest\'s typed name reaches the host')
        await B.evaluate("$('nick-dice').click()"); await asyncio.sleep(.6)
        bnm2 = await B.evaluate("me.nm")
        check(bnm2 != 'ゆうしゃB' and await B.evaluate("$('nick').value") == bnm2 and await A.evaluate("stats.get(2).nm") == bnm2, '🎲 gives a new name, everyone sees it')
        await A.fill('#nick', 'おやぶん'); await asyncio.sleep(.6)
        check(await B.evaluate("waitPs.find(p => p[0] === 1)[2]") == 'おやぶん', 'the host\'s new name reaches the guest')
        await A.fill('#nick', '<b>ながいながいなまえです'); await asyncio.sleep(.3); await A.evaluate("$('nick').dispatchEvent(new Event('change'))")
        check(await A.evaluate("me.nm") == 'bながいながいな' and await A.evaluate("$('nick').value") == 'bながいながいな', 'the name is cleaned (8 characters, no < >)')
        await A.fill('#nick', 'おやぶん'); await asyncio.sleep(.4)
        await A.screenshot(path=f'{OUT}/t72_wait_host.png')
        # start: the names in the game
        await B.evaluate("$('wait-ready').click()"); await asyncio.sleep(.5)
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2)
        check(await B.evaluate("screen") == 'play', 'started')
        await asyncio.sleep(1)
        check(await B.evaluate("[...others.values()].find(o => o.slot === 1).nm") == 'おやぶん' and await A.evaluate("[...others.values()].find(o => o.slot === 2).nm") == bnm2, 'the names in the game')
        check(await B.evaluate("localStorage.getItem(NAME_KEY)") == bnm2 or await B.evaluate("localStorage.getItem(NAME_KEY)") == 'おやぶん', 'the name is remembered (one browser here: the last one typed)')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
