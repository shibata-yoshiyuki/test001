# 対戦の復活：3秒無敵（自分が攻撃すると解ける）・ほかの人から遠い場所に出る・本人にお知らせ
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
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.8); return pg
DOWN_B = "(()=>{ const st = stats.get(2); st.life = 1; st.invUntil = 0; st.shieldUntil = 0; return damagePlayer(2, 0, 0, 3, '', performance.now()); })()"
HIT_B = "(()=>{ const st = stats.get(2); const l = st.life; damagePlayer(2, 0, 0, 3, '', performance.now()); return [l, st.life]; })()"
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 640})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        G = []
        for i in range(1, 5):
            pg = await mk(ctx, errs, 'G%d' % i)
            await pg.evaluate(f"document.querySelector('#pick-{i}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.2)
            G.append(pg)
        B = G[0]
        await B.evaluate("window.__notes = []; const _t = toast; toast = t => { window.__notes.push(String(t)); _t(t); }; 0")
        # put everyone except B in one corner, so "far away" is easy to see
        for pg in [A] + G[1:]:
            await pg.evaluate("(()=>{ for (let i = 0; i < 400; i++) { const x = 60 + Math.random() * 160, y = 60 + Math.random() * 120; if (canStand(x, y)) { me.x = x; me.y = y; return; } } })()")
        await asyncio.sleep(.8)
        dists = []
        for k in range(3):
            await A.evaluate(DOWN_B); await asyncio.sleep(3.6)    # down -> respawn after 3 s
            d = await A.evaluate("(()=>{ const o = [...others.values()].find(q => q.slot === 2); const ps = alivePlayers().filter(q => q.slot !== 2); return Math.round(Math.min(...ps.map(q => Math.hypot(q.x - o.x, q.y - o.y)))); })()")
            dists.append(d)
            if k == 0:
                left = await A.evaluate("Math.round(stats.get(2).invUntil - performance.now())")
                print('after respawn: safe for', left, 'ms more | B sees blink', await B.evaluate("me.inv"), '| note', await B.evaluate("window.__notes.slice(-1)[0]"))
                print('hit while safe', await A.evaluate(HIT_B))
                await B.evaluate("me.lastShot = 0; fire(1, 0, false)"); await asyncio.sleep(.5)
                print('B attacked -> safety gone', await A.evaluate("[stats.get(2).spawnProt, stats.get(2).invUntil <= performance.now()]"), '| hit now', await A.evaluate(HIT_B))
                await A.evaluate("stats.get(2).invUntil = 0")
        base = await A.evaluate("(()=>{ const ps = alivePlayers().filter(q => q.slot !== 2); let s = 0; for (let i = 0; i < 200; i++) { const p = withMap('island', () => randomLandSpot()); s += Math.min(...ps.map(q => Math.hypot(q.x - p.x, q.y - p.y))); } return Math.round(s / 200); })()")
        print('respawn distance from the nearest player:', dists, '| a random spot would be about', base)
        print('errors', errs[:4], len(errs))
        await b.close()
    srv.kill()
asyncio.run(main())
