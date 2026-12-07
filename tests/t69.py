# 協力の記録を消すボタン（ロビー）と、デバッグページの協力（記録の書きかえ・始める島・その島の種類・秘宝ぜんぶ）。2026-12-07b に島めぐり用に書き直し
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out'); _os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
URL = 'http://localhost:' + PORT + '/'
async def setup(pg, errs, tag):
    await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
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
        A = await ctx.new_page(); await setup(A, errs, 'A')
        # 1) debug.html: write the co-op record, then see it in the lobby and erase it there
        await A.goto(URL + 'debug.html'); await asyncio.sleep(.5)
        await A.evaluate("localStorage.clear(); sessionStorage.clear()")
        await A.fill('#c-best', '3'); await A.click('#c-save'); await asyncio.sleep(.2)
        check(await A.evaluate("JSON.parse(localStorage.getItem('dotwalk_coop_v2')).best") == 3, 'debug.html writes the record (3 islands)')
        await A.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await A.evaluate("pickChar(0)"); await asyncio.sleep(.3)
        check('最高 3/5つ目の島' in await A.evaluate("$('story-save').innerText"), 'the lobby shows it')
        btn = A.locator('#story-save span:nth-child(2) button')
        await btn.click(); await btn.click(); await asyncio.sleep(.2)
        check(await A.evaluate("localStorage.getItem('dotwalk_coop_v2')") is None and '協力の記録：なし' in await A.evaluate("$('story-save').innerText"), 'erased with two presses')
        # 2) debug.html: from the 3rd island, a water island, with every treasure
        await A.goto(URL + 'debug.html'); await asyncio.sleep(.5)
        await A.fill('#c-stage', '3'); await A.select_option('#c-map', 'water'); await A.check('#c-relics')
        await A.click('#c-go'); await asyncio.sleep(1)
        D = await A.evaluate("JSON.parse(sessionStorage.getItem('dotwalk_debug'))"); print('debug opts', D)
        check(D['coopStage'] == 3 and D['coopMap'] == 'water' and D['coopRelics'] is True, 'the debug choices are kept for this tab')
        await A.evaluate("pickChar(0); $('create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await ctx.new_page(); await setup(B, errs, 'B'); await B.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await B.evaluate(f"pickChar(3); $('code-in').value='{code}'; $('join').click()"); await asyncio.sleep(3)
        st = await A.evaluate("(() => { const A = areaOf('island'); return [A.stage, A.maps[2], isleKind, A.debug, A.maps.length, A.maps[4]] })()"); print('start', st)
        check(st == [3, 'water', 'water', True, 5, 'maou'], 'starts on the 3rd island, a water island (still 5 islands, 魔王 last)')
        check(await A.evaluate("me.prel.size") == 6 and await B.evaluate("me.prel.size") == 6, 'everyone holds every treasure')
        check('3/5 水の島' in await B.evaluate("$('mode-chip').textContent"), 'the guest sees the 3rd island')
        # beat the island: not recorded
        await A.evaluate("DEBUG.god = true; areaOf('island').phase = 'boss'; 0")
        await A.evaluate("withMap('island', () => { const e = spawnEnemy(14, 1, true); })"); await asyncio.sleep(.3)
        await A.evaluate("withMap('island', () => { for (const e of [...enemies.values()]) hitEnemy(e, 1, 9999, '', true); }); 0"); await asyncio.sleep(.8)
        check(await A.evaluate("areaOf('island').phase") == 'stairs', 'the boss is down')
        check(await B.evaluate("localStorage.getItem('dotwalk_coop_v2')") is None, 'a debug run is not recorded')
        # wipe-out: back to the 3rd island, treasures again
        await A.evaluate("DEBUG.god = false; for (const st of stats.values()) { st.down = true; st.life = 0; st.downUntil = Infinity; } 0"); await asyncio.sleep(.6)
        await A.evaluate("areaOf('island').until = 0; 0"); await asyncio.sleep(1.2)
        check(await A.evaluate("[areaOf('island').stage, isleKind]") == [3, 'water'], 'after a wipe-out: the 3rd island again')
        check(await A.evaluate("[...stats.values()].every(s => s.prel && s.prel.size === 6)"), '...with every treasure again')
        # 3) a plain co-op room in another tab (no debug): the 1st island, no treasures, recorded
        E = await ctx.new_page(); await setup(E, errs, 'E'); await E.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await E.evaluate("pickChar(0); $('create-coop').click()"); await asyncio.sleep(2.5)
        check(await E.evaluate("[areaOf('island').stage, me.prel ? me.prel.size : 0, !!areaOf('island').debug]") == [1, 0, False], 'a plain room: the 1st island, no treasures, not a debug run')
        print('errors', errs[:4])
        check(not errs, 'the pages ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
