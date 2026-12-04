# 入り直し：通信が切れて外された人（15秒）・すぐ入り直した人が、前の番号・撃破数・拾った秘宝・ライフ・場所にもどる
# ほかの人は、入り直しを待っている番号をなるべく使わない。外された子のロビーには部屋コードが入っている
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
async def join(pg, code, c):
    await pg.evaluate(f"document.querySelector('#pick-{c}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
STATE = "(()=>{ const st = stats.get(2) || {}; return [st.ko, [...(st.prel||[])].join(','), st.life, st.relic, Math.round((others.get([...conns.keys()].find(k => conns.get(k).slot === 2)) || {}).x || 0)] })()"
async def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'coop'
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 640})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await join(B, code, 2)       # ヤミさん (2 lives)
        await A.evaluate("DEBUG.god = true")
        # B has been playing: 7 knock-outs, two treasures, one life left, standing somewhere
        await A.evaluate("(()=>{ const st = stats.get(2); st.ko = 7; st.prel = new Set(['fire','dark']); st.life = 1; st.invUntil = performance.now() + 1e9; const m = { t: 'prel', slot: 2, rs: ['fire','dark'] }; sendTo(2, m); })()")
        await asyncio.sleep(.5); await B.evaluate("setRelic('dark'); me.x += 40")
        await asyncio.sleep(1)
        before = await A.evaluate(STATE)
        print('before', before, '| B pid', await B.evaluate("myPid()"))
        # 1) B's line goes dead (no goodbye): the host drops B after 15 s
        await B.evaluate("peer.destroy(); hostConn.send = () => {}")
        await asyncio.sleep(17)
        print('host after timeout', await A.evaluate("[conns.size, gone.size, [...gone.values()].map(g => g.slot)]"), '| toast', (await A.evaluate("$('toast') ? $('toast').textContent : ''"))[:60])
        # someone else joins meanwhile: must not take P2 (kept for B)
        C = await mk(ctx, errs, 'C'); await join(C, code, 5)
        print('C got slot', await C.evaluate("me.slot"))
        # B's own page notices too (no news from the host) and goes back to the lobby with the room code filled in
        await asyncio.sleep(1)
        print('B lobby', await B.evaluate("[screen, $('code-in').value, $('lobby-msg').textContent.slice(-40)]"))
        await B.evaluate("document.querySelector('#join').click()"); await asyncio.sleep(3)
        after = await A.evaluate(STATE)
        print('B back', await B.evaluate("[screen, me.slot, [...me.prel].join(','), me.relic, me.life]"), '| host', after, '| same as before', after[:4] == before[:4])
        print('note on B', (await B.evaluate("[...document.querySelectorAll('.toast, #toast')].map(t => t.textContent).join(' / ')"))[:120])
        # 2) B reloads the page (same tab) and joins again right away, before any timeout
        await B.reload(); await asyncio.sleep(1)
        await join(B, code, 2)
        print('after reload', await A.evaluate(STATE), '| conns', await A.evaluate("[...conns.values()].map(r => r.slot).sort().join(',')"), '| B slot', await B.evaluate("me.slot"))
        # 3) a different character: knock-outs and treasures come back, lives are the new character's
        await B.evaluate("endRoom('')"); await asyncio.sleep(.5)
        await join(B, code, 3)                                      # 北村さん (4 lives)
        await asyncio.sleep(.5)
        print('other character', await A.evaluate(STATE), '| lm', await A.evaluate("stats.get(2) && stats.get(2).lm"))
        print('errors', errs[:4], len(errs))
        await b.close()
    srv.kill()
asyncio.run(main())
