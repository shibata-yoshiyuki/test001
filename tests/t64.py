# 通信の中継（TURN）：Worker から合言葉をもらって Peer に渡す／もらえないときは中継なしで続ける
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out'); _os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
# remember what each Peer was made with
SPY = "window.__peerOpts = []; const _P = window.Peer; window.Peer = class extends _P { constructor(id, o) { super(id, o); window.__peerOpts.push(o || null); } };"
ICE = {'iceServers': [{'urls': ['stun:stun.cloudflare.com:3478']}, {'urls': ['turn:turn.cloudflare.com:3478?transport=udp'], 'username': 'u1', 'credential': 'p1'}]}
async def mk(ctx, errs, tag, ice):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO)
    await pg.add_init_script("window.ICE_TEST_URL = 'http://localhost:" + PORT + "/ice-test';")
    pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB + SPY, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    if ice == 'ok': await pg.route('**/ice-test', lambda r: r.fulfill(body=json.dumps(ICE), content_type='application/json'))
    elif ice == 'fail': await pg.route('**/ice-test', lambda r: r.fulfill(status=502, body='{"error":"x"}'))
    else: await pg.route('**/ice-test', lambda r: None)    # no answer at all (the request hangs)
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.8); return pg
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for ice in ['ok', 'fail', 'hang']:
            errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 640})
            A = await mk(ctx, errs, 'A', ice)
            await A.evaluate("document.querySelector('#pick-0').click()"); await asyncio.sleep(.3)
            relay = await A.evaluate("$('relay').textContent")
            t0 = await A.evaluate("performance.now()")
            await A.evaluate("document.querySelector('#create-coop').click()")
            for i in range(60):
                await asyncio.sleep(.25)
                if await A.evaluate("screen === 'play'"): break
            took = round((await A.evaluate("performance.now()") - t0) / 1000, 1)
            code = await A.evaluate("roomCode")
            B = await mk(ctx, errs, 'B', ice)
            await B.evaluate(f"document.querySelector('#pick-3').click(); $('code-in').value='{code}'; document.querySelector('#join').click()")
            await asyncio.sleep(5 if ice == 'hang' else 2.5)
            optsA = await A.evaluate("JSON.stringify(window.__peerOpts.map(o => o && o.config && o.config.iceServers.map(s => s.credential || 'stun')))")
            optsB = await B.evaluate("JSON.stringify(window.__peerOpts.map(o => o && o.config && o.config.iceServers.map(s => s.credential || 'stun')))")
            print(ice.ljust(4), '| lobby:', relay[:26].ljust(26), '| play after', took, 's | A peer', optsA, '| B peer', optsB, '| B', await B.evaluate("[screen, others.size]"))
            print('errors', errs[:4], len(errs))
            await ctx.close()
        await b.close()
    srv.kill()
asyncio.run(main())
