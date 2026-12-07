import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t61: co-op「島めぐり」(2026-12-07b)
#  - 4 islands picked at random from 7 kinds (no two the same) + 魔王's island; host and guest are on the same island
#  - on an island: small fry → mid-boss → boss → stairs; someone on the stairs: the next island for everyone
#  - a downed player gets up when a stage (small fry / mid-boss / boss) is beaten
#  - the boss drops treasures; each browser keeps its record (islands cleared)
#  - 魔王 (the 5th island's boss) beaten: cleared, the time is kept; no treasure from 魔王
#  - everyone down: back to the 1st island, treasures gone
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.8); return pg
KILL = "withMap('island', () => { for (const e of [...enemies.values()]) if (e.sc === 'island') { e.under = false; e.shield = 0; hitEnemy(e, 1, 9999, '', true); } }); 0"
ST = "(() => { const A = areaOf('island'); return [A.stage, A.phase, isleKind] })()"
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async def until(pg, ph, n=40):
        for _ in range(n):
            if await pg.evaluate("areaOf('island').phase") == ph: return True
            await asyncio.sleep(.25)
        return False
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 760, 'height': 560})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear(); sessionStorage.clear(); 0")
        await A.evaluate("pickChar(0); $('create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await B.evaluate("localStorage.clear(); 0")
        await B.evaluate(f"pickChar(5); $('code-in').value='{code}'; $('join').click()"); await asyncio.sleep(2.5)
        maps = await A.evaluate("areaOf('island').maps")
        print('maps', maps)
        check(len(maps) == 5 and maps[4] == 'maou' and len(set(maps[:4])) == 4 and all(k in ['grass', 'lava', 'wind', 'ruin', 'water', 'sky', 'abyss'] for k in maps[:4]), '4 different islands from the 7 kinds, then 魔王\'s island')
        check(await A.evaluate("[curScene, isleKind, SCENES.island.w]") == await B.evaluate("[curScene, isleKind, SCENES.island.w]") == ['island', maps[0], 60], 'host and guest on the same 1st island (60×45 for 2 players)')
        check(await A.evaluate("ISLE_KEYS.join()") == 'grass,lava,wind,ruin,water', 'the battle still picks from its 5 kinds only')
        # 1st island: small fry
        check(await until(A, 'mobs'), 'small fry first')
        need = await A.evaluate("areaOf('island').mobQ.length + enemies.size"); print('small fry', need)
        check(need == 10 + 2 + 2, 'small fry: 10 + 2×island + 2×(players−1)')
        check('のこり' in await B.evaluate("$('mode-chip').textContent"), 'the guest sees how many are left')
        await A.evaluate("DEBUG.god = true; 0")
        await B.evaluate("0"); await A.evaluate("(() => { const st = stats.get(2); st.down = true; st.life = 0; st.downUntil = Infinity; })(); 0")
        for _ in range(30):
            await A.evaluate(KILL); await asyncio.sleep(.3)
            if await A.evaluate("areaOf('island').phase") != 'mobs': break
        check(await A.evaluate("areaOf('island').phase") == 'mid', 'then the mid-boss')
        mids = await A.evaluate("[...enemies.values()].filter(e => ENEMY_TYPES[e.type].mid).map(e => e.type)"); print('mid', mids)
        check(len(mids) == 1 and all(t in [5, 6, 7, 8, 23, 30] for t in mids), 'one mid-boss for 2 players, a bigger monster')
        await asyncio.sleep(.6)
        check(await A.evaluate("stats.get(2).down") is False, 'the downed guest got up when the small fry were beaten')
        check('中ボス' in await B.evaluate("$('mode-chip').textContent"), 'the guest sees 中ボス')
        await A.evaluate(KILL); await asyncio.sleep(.6)
        boss = await A.evaluate("(() => { const e = [...enemies.values()].find(e => e.boss); return e ? [e.type, e.maxHp] : null })()"); print('boss', boss)
        check(await A.evaluate("areaOf('island').phase") == 'boss' and boss is not None, 'then the boss')
        check(boss[0] in {'grass': [0, 1, 2, 3, 9], 'lava': [10], 'wind': [12, 34], 'ruin': [13, 32], 'water': [14, 37], 'sky': [33, 24], 'abyss': [36, 38, 31]}[maps[0]], "the island's own boss")
        check(boss[1] == 39, 'boss life: 26 × 1.5 for 2 players')
        check(not await B.evaluate("$('bossbar').hidden"), 'the guest sees the boss bar')
        await A.evaluate(KILL); await asyncio.sleep(.8)
        check(await A.evaluate("areaOf('island').phase") == 'stairs', 'the boss is down: stairs')
        rel = await A.evaluate("[...pickups.values()].filter(p => String(p.w).startsWith('relic_')).length"); print('treasures', rel)
        check(rel == 2, 'the boss dropped 2 treasures (2 players)')
        check(await B.evaluate("!!coopStairs") and await B.evaluate("JSON.parse(localStorage.getItem('dotwalk_coop_v2')).best") == 1, 'the guest sees the stairs and keeps 1 island in its record')
        await B.screenshot(path=OUT + '/coop_stairs.png')
        # the guest steps on the stairs: everyone to the 2nd island
        await B.evaluate("me.x = coopStairs.x; me.y = coopStairs.y; 0"); await asyncio.sleep(2.2)
        check(await A.evaluate(ST) == [2, 'intro', maps[1]], 'someone on the stairs: the 2nd island')
        await asyncio.sleep(.5)
        check(await B.evaluate("[isleKind, coopStairs]") == [maps[1], None], 'the guest is on the 2nd island too')
        check(await B.evaluate("canStand(me.x, me.y)") and await A.evaluate("canStand(me.x, me.y)"), 'both stand on land of the new island')
        check(await A.evaluate("[...pickups.values()].length") == 0, 'what lay on the old island is gone')
        # 魔王's island: the 5th
        await A.evaluate("(() => { const A = areaOf('island'); A.stage = 5; coopBuildMap(A, performance.now()); A.until = 0; })(); 0"); await asyncio.sleep(.6)
        check(await B.evaluate("isleKind") == 'maou' and await B.evaluate("SCENES.island.vents") is True, "the 5th island is 魔王's island (with fire from the ground)")
        for ph in ['mid', 'boss']:
            for _ in range(30):
                await A.evaluate(KILL); await asyncio.sleep(.25)
                if await A.evaluate("areaOf('island').phase") == ph: break
        check(await A.evaluate("(() => { const e = [...enemies.values()].find(e => e.boss); return e ? [e.type, e.maxHp] : null })()") == [16, 90], '魔王 comes (life 60 × 1.5)')
        await A.evaluate("areaOf('island').startAt = performance.now() - 754000; 0")
        await A.evaluate(KILL); await asyncio.sleep(.8)
        check(await A.evaluate("areaOf('island').phase") == 'win', '魔王 is down: cleared')
        check(await A.evaluate("[...pickups.values()].filter(p => String(p.w).startsWith('relic_')).length") == 0, 'no treasure from 魔王')
        check('12分34秒' in await B.evaluate("$('banner').textContent"), 'the clear time is shown')
        rec = await B.evaluate("JSON.parse(localStorage.getItem('dotwalk_coop_v2'))"); print('record', rec)
        check(rec == {'best': 5, 'time': 754}, 'the record: cleared, 12 min 34 s')
        await B.evaluate("renderSaveInfo(); 0")
        check('クリア！（最速 12分34秒）' in await B.evaluate("$('story-save').textContent"), 'the lobby shows the record')
        # everyone down: back to the 1st island, treasures gone
        await A.evaluate("(() => { const A = areaOf('island'); A.phase = 'boss'; A.stage = 3; debugGiveRelics(2); })(); 0"); await asyncio.sleep(.4)
        await A.evaluate("DEBUG.god = false; for (const st of stats.values()) { st.down = true; st.life = 0; st.downUntil = Infinity; } 0"); await asyncio.sleep(.6)
        check(await A.evaluate("areaOf('island').phase") == 'over' and '全滅' in await B.evaluate("$('mode-chip').textContent"), 'everyone down: wiped out')
        await A.evaluate("areaOf('island').until = 0; 0"); await asyncio.sleep(1)
        st = await A.evaluate(ST); print('after the wipe', st)
        check(st[0] == 1 and st[1] == 'intro', 'back to the 1st island')
        check(await B.evaluate("me.prel.size") == 0 and await A.evaluate("[...stats.values()].every(s => !s.down && s.ko === 0)"), 'treasures gone, everyone up, knock-outs back to 0')
        print('errors', errs)
        check(not errs, 'the pages ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
