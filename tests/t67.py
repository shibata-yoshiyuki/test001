# 対戦の勝ちの回数：2〜4人5回・5〜6人6回・7〜8人7回・9〜10人8回。待機部屋でも人数に合わせて出る。
# ゲーム中に人が増えると上がる（お知らせ）、抜けても下がらない。その回数で勝ちが決まる
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out'); _os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.8); return pg
async def join(ctx, errs, code, i):
    pg = await mk(ctx, errs, 'G%d' % i)
    await pg.evaluate(f"document.querySelector('#pick-{i % 9}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.2)
    return pg
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 640})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        print('goal table', await A.evaluate("[1,2,3,4,5,6,7,8,9,10].map(pvpGoal).join(' ')"))
        G = []
        for i in range(1, 6):            # 6 players in the waiting room
            G.append(await join(ctx, errs, code, i))
        print('wait (6 players): host', await A.evaluate("$('wait-mode').textContent"), '| guest', await G[0].evaluate("$('wait-mode').textContent"))
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2)
        print('start: host', await A.evaluate("[PVP_WIN, $('mode-chip').textContent]"), '| guest', await G[2].evaluate("[PVP_WIN, $('mode-chip').textContent]"))
        print('guest list', (await G[2].evaluate("[...document.querySelectorAll('#plist .pk')].map(x => x.textContent).slice(0, 2).join(',')")))
        await G[0].evaluate("window.__notes = []; const _t = toast; toast = t => { window.__notes.push(String(t)); _t(t); }; 0")
        for i in range(6, 8):            # 8 players during the game
            G.append(await join(ctx, errs, code, i))
        await asyncio.sleep(1)
        print('8 players: host', await A.evaluate("PVP_WIN"), '| guest', await G[0].evaluate("PVP_WIN"), '| note', await G[0].evaluate("window.__notes.join(' / ')"))
        for pg in G[5:]: await pg.close()
        await asyncio.sleep(17)          # two leave (timed out): the number stays
        print('6 players again', await A.evaluate("[stats.size, PVP_WIN]"))
        # the winner needs exactly PVP_WIN knock-outs
        await A.evaluate("(()=>{ const st = stats.get(2); st.ko = PVP_WIN - 1; })()")
        await A.evaluate("(()=>{ const v = stats.get(3); v.life = 1; v.invUntil = 0; damagePlayer(3, 0, 0, 2, '', performance.now()); })()"); await asyncio.sleep(1.2)
        print('win', await A.evaluate("[pvp.over, stats.get(2).ko]"), '| guest result', await G[1].evaluate("$('te-title').textContent"))
        # a small room: 3 players -> 5
        ctx2 = await b.new_context(); H = await mk(ctx2, errs, 'H')
        await H.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        c2 = await H.evaluate("roomCode")
        for i in range(1, 3): await join(ctx2, errs, c2, i)
        await H.evaluate("$('wait-start').click()"); await asyncio.sleep(1.5)
        print('3 players', await H.evaluate("[stats.size, PVP_WIN, $('mode-chip').textContent]"))
        print('errors', errs[:4], len(errs))
        await b.close()
    srv.kill()
asyncio.run(main())
