import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t82: the battle without monsters, and the islands' traps in co-op (2026-12-07b)
#  - battle: no small fry and no bigger monster, even after a while; items still fall by themselves
#  - battle: a treasure falls on the island every 25 s (at most 2 lying; only ones nobody holds); a beaten player drops theirs
#  - co-op: the wind of 嵐の高原 pushes, 深淵の地 is dark, 魔王's island has fire from the ground
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.8); return pg
RELICS = "[...pickups.values()].filter(p => String(p.w).startsWith('relic_')).map(p => p.w.slice(6))"
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 800, 'height': 560})
        A = await mk(ctx, errs, 'A')
        await A.evaluate("pickChar(0); $('create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate(f"pickChar(2); $('code-in').value='{code}'; $('join').click()"); await asyncio.sleep(2.5)
        await A.evaluate("DEBUG.god = true; stepIsleTraps = () => {}; pvp.nextRelic = 1e15; nextItemSpawn = 0; 0")
        await asyncio.sleep(3)
        check(await A.evaluate("enemies.size") == 0 and await B.evaluate("enemies.size") == 0, 'battle: no monsters')
        check(await A.evaluate("[...pickups.values()].filter(p => ITEMS[p.w]).length") >= 1, 'items still fall by themselves')
        await B.evaluate("lastUI = ''; updateGameUI(gameOut()); 0"); await asyncio.sleep(.1)
        check('アイテムと秘宝が時々島に落ちる' in await B.evaluate("$('banner').innerHTML"), 'the start banner tells about items and treasures (no monsters)')
        # treasures fall by themselves
        await A.evaluate("pvp.nextRelic = 0; 0"); await asyncio.sleep(.4)
        r1 = await A.evaluate(RELICS); print('fell', r1, await B.evaluate("$('play-msg').textContent"))
        check(len(r1) == 1 and 'が島のどこかに落ちた' in await B.evaluate("$('play-msg').textContent"), 'a treasure fell on the island, and everyone is told')
        check(abs(await A.evaluate("pvp.nextRelic - performance.now()") - 25000) < 1000, 'the next one in 25 s')
        await A.evaluate("pvp.nextRelic = 0; 0"); await asyncio.sleep(.3)
        await A.evaluate("pvp.nextRelic = 0; 0"); await asyncio.sleep(.3)
        r2 = await A.evaluate(RELICS); print('lying', r2)
        check(len(r2) == 2 and len(set(r2)) == 2, 'at most 2 lying, all different')
        # all 4 taken (2 held + 2 lying): none more
        await A.evaluate("stats.get(2).prel = new Set(PVP_RELICS.filter(k => !(" + RELICS + ").includes(k))); pvp.nextRelic = 0; 0"); await asyncio.sleep(.3)
        await A.evaluate("for (const pk of [...pickups.values()]) if (String(pk.w).startsWith('relic_')) pickups.delete(pk.id); pvp.nextRelic = 0; 0"); await asyncio.sleep(.3)
        r3 = await A.evaluate(RELICS); print('with 2 held', r3)
        check(len(r3) == 1 and r3[0] not in await A.evaluate("[...stats.get(2).prel]"), 'only a treasure nobody holds falls')
        # a beaten player drops theirs where they fell
        await A.evaluate("DEBUG.god = false; withMap('island', () => { const st = stats.get(2); st.invUntil = 0; st.life = 1; damagePlayer(2, 1, 0, 1, '', performance.now(), true); }); 0"); await asyncio.sleep(.4)
        check(len(await A.evaluate(RELICS)) == 3 and await A.evaluate("stats.get(2).prel.size") == 0, 'a beaten player drops every treasure on the spot')
        await ctx.close()
        # --- co-op: the traps of the islands ---
        ctx = await b.new_context(viewport={'width': 800, 'height': 560})
        C = await mk(ctx, errs, 'C')
        await C.evaluate("sessionStorage.setItem('dotwalk_debug', JSON.stringify({ coopMap: 'wind', coopStage: 1 })); pickChar(0); $('create-coop').click()"); await asyncio.sleep(2.5)
        check(await C.evaluate("[isleKind, !!windNow()]") == ['wind', True], 'co-op 嵐の高原: the wind blows (it did not in the old co-op)')
        await C.evaluate("(() => { const A = areaOf('island'); A.maps[A.stage - 1] = 'abyss'; coopBuildMap(A, performance.now()); })(); 0"); await asyncio.sleep(.5)
        check(await C.evaluate("[isleKind, !!SCENES.island.dark]") == ['abyss', True], 'co-op 深淵の地: dark')
        await C.evaluate("(() => { const A = areaOf('island'); A.stage = 5; coopBuildMap(A, performance.now()); A.phase = 'hold'; A.nextVent = 0; })(); 0"); await asyncio.sleep(.2)
        await C.evaluate("DEBUG.god = true; areaOf('island').phase = 'boss'; withMap('island', () => spawnEnemy(16, 50, true)); 0"); await asyncio.sleep(.3)
        n = 0
        for _ in range(8):
            await C.evaluate("areaOf('island').nextVent = 0; 0"); await asyncio.sleep(.25)
            n = max(n, await C.evaluate("(areaOf('island').vents || []).length"))
        check(await C.evaluate("isleKind") == 'maou' and n > 0, "co-op 魔王's island: fire comes from the ground (the host runs the traps)")
        print('errors', errs)
        check(not errs, 'the pages ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
