import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t76: the battle island's kind (random each game) — 草原の島 / 溶岩の島 / 嵐の高原 / 雷の遺跡 / 水の島
#  - each kind (forced with the debug option pvpIsle): host and guest build the same island (same kind, same shape), the name shows
#  - the traps work in battle: lava fire and floor lightning hurt 1 and nobody gets a knock-out; the wind and the streams push you
#  - the waiting room does not tell the map; without the debug option the kind and the shape change from game to game
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5); return pg
async def join(pg, code, c):
    await pg.evaluate(f"pickChar({c}); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(1.8)
LANDSUM = "(() => { let h = 0; for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) h = (h * 31 + (land[y][x] ? 1 : 0) + (obst[y][x] | 0) * 2) % 1000000007; return h; })()"
async def room(A, B, kind, shape='big'):
    await A.evaluate(f"sessionStorage.setItem('dotwalk_debug', JSON.stringify({{ pvpIsle: '{kind}', pvpShape: '{shape}' }}))" if kind else "sessionStorage.removeItem('dotwalk_debug')")
    await A.evaluate("$('create').click()"); await asyncio.sleep(1.4)
    code = await A.evaluate("roomCode"); await join(B, code, 3)
    wm = await B.evaluate("$('wait-mode').textContent")
    await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2.2)
    return wm
async def leave(A, B):
    for pg in (A, B): await pg.evaluate("endRoom('')")
    await asyncio.sleep(.5)
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 600})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        B = await mk(ctx, errs, 'B')
        await A.evaluate("pickChar(0)")
        NAMES = {'grass': '草原の島', 'lava': '溶岩の島', 'wind': '嵐の高原', 'ruin': '雷の遺跡', 'water': '水の島'}
        for kind, name in NAMES.items():
            wm = await room(A, B, kind)
            ka, kb = await A.evaluate("isleKind"), await B.evaluate("isleKind")
            chip = await B.evaluate("$('mode-chip').textContent")
            print(kind, ka, kb, '|', chip, '| wait:', wm[-22:])
            check(ka == kind and kb == kind, f'{kind}: host and guest on the same kind')
            check(await A.evaluate(LANDSUM) == await B.evaluate(LANDSUM), f'{kind}: the same island')
            check(name in chip and name in await B.evaluate("$('banner').textContent || ''") or name in chip, f'{kind}: the name shows ({name})')
            check(name not in wm and '？？？' in wm, f'{kind}: the waiting room keeps it a surprise')
            bn = await B.evaluate("$('banner').textContent")
            check('先に5回' in bn and name in bn, f'{kind}: the guest\'s start banner has the map and the right number (5)')
            check(await A.evaluate("canStand(me.x, me.y)") and await B.evaluate("canStand(me.x, me.y)"), f'{kind}: both start on ground')
            await asyncio.sleep(.8)
            await B.screenshot(path=f'{OUT}/t76_{kind}.png')
            if kind in ('lava', 'ruin'):
                # wait for a trap to hit someone: nobody's knock-out goes up, life goes down by 1 per hit
                await A.evaluate("window._hits = []; const o = damagePlayer; window.damagePlayer = (s, kx, ky, by, ...r) => { _hits.push([s, by]); return o(s, kx, ky, by, ...r); }; 0")
                await A.evaluate("me.x = WORLD_W / 2; me.y = WORLD_H / 2; 0")
                await asyncio.sleep(9)
                hits = await A.evaluate("_hits"); kos = await A.evaluate("[...stats.values()].map(s => s.ko)")
                print(kind, 'trap hits', hits[:6], 'ko', kos)
                check(len(hits) > 0 and all(h[1] == 0 for h in hits), f'{kind}: the trap hurts (from nobody)')
                check(all(k == 0 for k in kos), f'{kind}: no knock-outs from traps')
                await A.evaluate("window.damagePlayer = damagePlayer; 0")
            if kind == 'wind':
                await asyncio.sleep(1.6)
                w = await B.evaluate("windNow()"); print('wind', w)
                check(w is not None, 'wind: blowing in battle')
                x0 = await B.evaluate("[me.x, me.y]"); await asyncio.sleep(2.5); x1 = await B.evaluate("[me.x, me.y]")
                print('wind moved', x0, x1)
                check(x0 != x1 or not (await B.evaluate("windNow().on")), 'wind: pushes you')
            if kind == 'water':
                fl = await B.evaluate("FLOW.filter(Boolean).length")
                check(fl > 0, 'water: streams exist (%d rows)' % fl)
                moved = await B.evaluate("""(async () => { for (let y = 0; y < MAP_H; y++) if (FLOW[y]) for (let x = 2; x < MAP_W - 2; x++) { const px = x * TILE + 8, py = y * TILE + 10; if (canStand(px, py) && canStand(px + 40, py) && canStand(px - 40, py)) { me.x = px; me.y = py; const x0 = me.x; await new Promise(r => setTimeout(r, 1600)); return [x0, me.x]; } } return null; })()""")
                print('stream moved', moved)
                check(moved and abs(moved[1] - moved[0]) > 5, 'water: a stream pushes you')
            if kind == 'ruin':
                check(await B.evaluate("SCENES[curScene].dark === true"), 'ruin: dark')
            await leave(A, B)
        # the shapes (on 草原の島): same island for both, everyone on ground, the parts joined by bridges
        REACH = "(() => { let n = 0, t = 0; for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (land[y][x] && !obst[y][x]) { t++; if (reach[y][x]) n++; } return n / t; })()"
        SHAPES = {'twin': 'ふたつ島', 'lake': '湖の島', 'arch': '群島'}
        for shape, sname in SHAPES.items():
            await room(A, B, 'grass', shape)
            chip = await B.evaluate("$('mode-chip').textContent"); bn = await B.evaluate("$('banner').textContent")
            print(shape, await A.evaluate("[isleKind, isleShape]"), await B.evaluate("[isleKind, isleShape]"), '|', chip)
            check(await A.evaluate("isleShape") == shape and await B.evaluate("isleShape") == shape, f'{shape}: host and guest on the same shape')
            check(await A.evaluate(LANDSUM) == await B.evaluate(LANDSUM), f'{shape}: the same island')
            check(sname in chip and sname in bn, f'{shape}: the name shows ({sname})')
            check(await A.evaluate("canStand(me.x, me.y)") and await B.evaluate("canStand(me.x, me.y)"), f'{shape}: both start on ground')
            rc = await A.evaluate(REACH); print(shape, 'reachable', round(rc, 3))
            check(rc > .97, f'{shape}: (almost) all the ground can be reached on foot (bridges)')
            nb = await A.evaluate("(() => { let n = 0; for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (land[y][x] && beach[y][x] === false && !reach[y][x] && !obst[y][x]) n++; return n; })()")
            if shape == 'lake': check(await A.evaluate("!land[MAP_H / 2 | 0][MAP_W / 2 | 0]"), 'lake: water in the middle')
            if shape == 'twin': check(await A.evaluate("!land[2 + (MAP_H * .5 | 0)][MAP_W / 2 | 0]"), 'twin: sea between the islands')
            await asyncio.sleep(.6); await B.screenshot(path=f'{OUT}/t76_shape_{shape}.png')
            await leave(A, B)
        # random: kind and shape change
        seen, shapes = set(), set()
        for i in range(6):
            await room(A, B, None)
            seen.add(await A.evaluate("isleKind") + '/' + await A.evaluate("isleShape")); shapes.add(await A.evaluate(LANDSUM))
            check(await A.evaluate("isleKind") == await B.evaluate("isleKind") and await A.evaluate(LANDSUM) == await B.evaluate(LANDSUM), f'random game {i + 1}: the same island for both')
            await leave(A, B)
        print('kinds seen', seen, 'shapes', len(shapes))
        check(len(seen) >= 2 and len(shapes) >= 5, 'random: the kind and the shape change')
        print('errors', errs[:6], len(errs)); print('ferr', ferr); await b.close()
    srv.kill()
asyncio.run(main())
