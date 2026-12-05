import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t75: the battle island's size by the number of players when the game starts
#  - 2 players: 84x63, 5 players: 96x72, 8 players: 108x81 (before: always 72x54)
#  - host and guests build the very same island (same land); everyone starts on walkable ground near the middle
#  - someone who joins later gets the same island (it does not change any more)
#  - after the room, a new battle room starts small again; co-op is not touched
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5); return pg
async def join(pg, code, c):
    await pg.evaluate(f"pickChar({c}); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(1.8)
SIZE = "[MAP_W, MAP_H]"
LANDSUM = "(() => { let h = 0; for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) h = (h * 31 + (land[y][x] ? 1 : 0) + (obst[y][x] | 0) * 2) % 1000000007; return h; })()"
ONLAND = "canStand(me.x, me.y) && Math.hypot(me.x - (ENTS.start ? ENTS.start.x : WORLD_W / 2), me.y - (ENTS.start ? ENTS.start.y : WORLD_H / 2)) < 6 * TILE"   # (near the start: the middle, or the ground nearest it on ふたつ島 / 湖の島)
async def start(A):
    await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2)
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
        # 2 players
        await A.evaluate("pickChar(0); $('create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await join(B, code, 3)
        await start(A)
        sa, sb = await A.evaluate(SIZE), await B.evaluate(SIZE); print('2 players', sa, sb)
        check(sa == [84, 63] and sb == [84, 63], '2 players: 84x63 on host and guest')
        check(await A.evaluate(LANDSUM) == await B.evaluate(LANDSUM), 'the same island for both')
        check(await A.evaluate(ONLAND) and await B.evaluate(ONLAND), 'both start on ground near the middle')
        await asyncio.sleep(1.5)
        bo = await A.evaluate("(o => [o.x, o.y])([...others.values()][0])"); bm = await B.evaluate("[me.x, me.y]")
        check(abs(bo[0] - bm[0]) < 40 and abs(bo[1] - bm[1]) < 40, 'the host sees the guest where the guest is')
        # someone joins later: the same island
        C = await mk(ctx, errs, 'C'); await join(C, code, 5); await asyncio.sleep(.5)
        check(await C.evaluate(SIZE) == [84, 63] and await C.evaluate(LANDSUM) == await A.evaluate(LANDSUM) and await A.evaluate(SIZE) == [84, 63], 'a later player gets the same island (no change)')
        check(await C.evaluate("canStand(me.x, me.y)"), 'the later player stands on ground')
        await A.screenshot(path=f'{OUT}/t75_2p.png')
        for pg in (A, B, C): await pg.evaluate("endRoom('')")
        await asyncio.sleep(.6)
        # 5 players
        await A.evaluate("$('create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        G = [B, C]
        for i in range(2): G.append(await mk(ctx, errs, 'G%d' % i))
        for i, pg in enumerate(G): await join(pg, code, i + 1)
        await start(A)
        sizes = [await pg.evaluate(SIZE) for pg in [A] + G]; print('5 players', sizes)
        check(all(s == [96, 72] for s in sizes), '5 players: 96x72 for everyone')
        sums = {await pg.evaluate(LANDSUM) for pg in [A] + G}
        check(len(sums) == 1, 'the same island for all 5')
        check(all([await pg.evaluate(ONLAND) for pg in [A] + G]), 'all start on ground near the middle')
        await asyncio.sleep(2)
        check(await A.evaluate("[...others.values()].every(o => canStand(o.x, o.y))"), 'the host sees everyone on ground')
        for pg in [A] + G: await pg.evaluate("endRoom('')")
        await asyncio.sleep(.6)
        # 8 players
        await A.evaluate("$('create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        for i in range(3): G.append(await mk(ctx, errs, 'H%d' % i))
        for i, pg in enumerate(G): await join(pg, code, i % 9)
        await start(A)
        sizes = [await pg.evaluate(SIZE) for pg in [A] + G]; print('8 players', sizes[:3], len(sizes))
        check(len(sizes) == 8 and all(s == [108, 81] for s in sizes), '8 players: 108x81 for everyone')
        await asyncio.sleep(1)
        await A.screenshot(path=f'{OUT}/t75_8p.png')
        for pg in [A] + G: await pg.evaluate("endRoom('')")
        await asyncio.sleep(.6)
        # alone, then a new room: small again; co-op not touched
        await A.evaluate("$('create').click()"); await asyncio.sleep(1.5)
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1)
        check(await A.evaluate(SIZE) == [84, 63], 'a new battle room (alone): 84x63 again')
        await A.evaluate("endRoom('')"); await asyncio.sleep(.3)
        await A.evaluate("$('create-coop').click()"); await asyncio.sleep(1.5); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(1)
        print('coop', await A.evaluate("[curScene, MAP_W, MAP_H]"))
        check(await A.evaluate("curScene") in ('skyT', 'underT'), 'co-op still in the tower / labyrinth')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
