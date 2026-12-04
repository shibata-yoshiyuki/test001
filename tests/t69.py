# 協力の記録を消すボタン（ロビー）と、デバッグページの協力（記録の書きかえ・場所・始める階・秘宝ぜんぶ）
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
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 700})
        A = await ctx.new_page(); await setup(A, errs, 'A')
        # 1) debug.html: write the co-op record, then see it in the lobby and erase it there
        await A.goto(URL + 'debug.html'); await asyncio.sleep(.5)
        await A.evaluate("localStorage.clear(); sessionStorage.clear()")
        await A.fill('#c-best', '7'); await A.click('#c-save'); await asyncio.sleep(.2)
        print('debug saved', await A.evaluate("[localStorage.getItem('dotwalk_coop_best'), $('c-msg').textContent]"))
        await A.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await A.evaluate("document.querySelector('#pick-0').click()"); await asyncio.sleep(.3)
        print('lobby', await A.evaluate("$('story-save').innerText.replace(/\\n/g, ' | ')"))
        btn = A.locator('#story-save span:nth-child(2) button')
        await btn.click(); print('after 1st press', await btn.text_content())
        await btn.click(); await asyncio.sleep(.2)
        print('after 2nd press', await A.evaluate("[$('story-save').innerText.replace(/\\n/g, ' | '), localStorage.getItem('dotwalk_coop_best')]"))
        # 2) debug.html: the labyrinth, from the 9th floor, with every treasure
        await A.goto(URL + 'debug.html'); await asyncio.sleep(.5)
        await A.select_option('#c-tower', 'underT'); await A.fill('#c-floor', '9'); await A.check('#c-relics')
        await A.click('#c-go'); await asyncio.sleep(1)
        print('debug opts', await A.evaluate("sessionStorage.getItem('dotwalk_debug')"))
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await ctx.new_page(); await setup(B, errs, 'B'); await B.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await B.evaluate(f"document.querySelector('#pick-3').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        await asyncio.sleep(4)
        print('start', await A.evaluate("[coopSc, areaOf(coopSc).floor, areaOf(coopSc).phase, (([...enemies.values()].find(e => e.boss) || {}).type ? ENEMY_TYPES[[...enemies.values()].find(e => e.boss).type].key : '-')]"))
        print('relics A', await A.evaluate("[...me.prel].join(',')"), '| B', await B.evaluate("[...me.prel].join(',') + ' / ' + me.relic"), '| B chip', await B.evaluate("$('mode-chip').textContent"))
        C = await ctx.new_page(); await setup(C, errs, 'C'); await C.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await C.evaluate(f"document.querySelector('#pick-5').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        print('late C relics', await C.evaluate("[...me.prel].length"))
        # beat the boss: not recorded
        await A.evaluate("DEBUG.god = true; (()=>{ const e = [...enemies.values()].find(e => e.boss); if (e) { e.shield = 0; hitEnemy(e, 1, 9999, '', true); } })()"); await asyncio.sleep(1.2)
        print('after the boss', await A.evaluate("[areaOf(coopSc).floor, coopBest()]"), '| B best', await B.evaluate("coopBest()"))
        # wipe-out: back to the 9th floor, treasures again
        await A.evaluate("DEBUG.god = false; for (const st of stats.values()) { st.down = true; st.life = 0; st.downUntil = Infinity; }"); await asyncio.sleep(8)
        print('after wipe-out', await A.evaluate("[areaOf(coopSc).floor, [...stats.values()].map(s => s.prel ? s.prel.size : 'none').join(',')]"))
        # a plain co-op room in another tab (no debug): random place, 1st floor, no treasures
        D = await ctx.new_page(); await setup(D, errs, 'D'); await D.goto(URL + 'index.html'); await asyncio.sleep(.8)
        await D.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(5)
        print('plain room', await D.evaluate("[coopSc, areaOf(coopSc).floor, me.prel ? me.prel.size : 0, !!areaOf(coopSc).debug]"))
        print('errors', errs[:4], len(errs))
        await b.close()
    srv.kill()
asyncio.run(main())
