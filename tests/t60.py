import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)                                  # the game (repository root)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')    # screenshots and other output
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

STUB=open(_os.path.join(HERE, 'stub_bc.js')).read()
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"
CLOSE = "dlgQueue=[]; for(let i=0;i<20&&dlgOpen;i++) nextLine();"
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(.8); return pg
async def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'story'
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':760,'height':560})
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear()")
        btn = {'story':'#create-story','coop':'#create-coop','pvp':'#create'}[mode]
        await A.evaluate(f"document.querySelector('#pick-0').click(); document.querySelector('{btn}').click()"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        code = await A.evaluate("roomCode")
        G = []
        for i in range(1, 11):
            pg = await mk(ctx, errs, 'G%d' % i)
            await pg.evaluate(f"document.querySelector('#pick-{i % 7}').click(); $('code-in').value='{code}'; document.querySelector('#join').click()")
            await asyncio.sleep(2.5)
            G.append(pg)
        print('host count', await A.evaluate("$('count').textContent"), 'slots', await A.evaluate("[...conns.values()].map(r=>r.slot).sort((a,b)=>a-b).join(',')"))
        print('11th', await G[9].evaluate("[screen, $('lobby-msg') ? $('lobby-msg').textContent : document.body.innerText.match(/満員[^\\n]*/)?.[0]]"))
        for pg in G[:9]: await pg.evaluate(CLOSE)
        # everyone stands near the host
        hp = await A.evaluate("[me.x, me.y]")
        for i, pg in enumerate(G[:9]):
            await pg.evaluate(f"(()=>{{ for (let k=0;k<40;k++){{ const x={hp[0]}+((({i}%5)-2)*24)+(Math.random()-.5)*6, y={hp[1]}+(({i}<5)?-26:26); if (canStand(x,y)) {{ me.x=x; me.y=y; break; }} }} }})()")
        await asyncio.sleep(2)
        print('guest9 sees', await G[8].evaluate("[me.slot, others.size, [...others.values()].map(o=>o.slot).sort((a,b)=>a-b).join(',')]"))
        print('partyN(10)', await A.evaluate("partyN(10)"), 'stats', await A.evaluate("stats.size"))
        # payload size for one guest
        print('payload bytes', await A.evaluate("(()=>{ let n=0; const r=[...conns.values()][0]; const o=r.conn.send; let sz=0; r.conn.send=d=>{ sz=JSON.stringify(d).length; o.call(r.conn,d); }; return new Promise(res=>setTimeout(()=>{ r.conn.send=o; res(sz); }, 300)); })()"))
        if mode == 'coop':
            await asyncio.sleep(6)
            print("coop", await A.evaluate("[coopSc, areaOf(coopSc).phase, areaOf(coopSc).floor, enemies.size]"))
        await A.bring_to_front(); await asyncio.sleep(.5)
        await A.screenshot(path=f'{OUT}/t60_{mode}_host.png')
        await G[4].bring_to_front(); await asyncio.sleep(.5)
        await G[4].screenshot(path=f'{OUT}/t60_{mode}_g5.png')
        await G[8].set_viewport_size({'width':390,'height':760}); await G[8].bring_to_front(); await G[8].evaluate("renderList()"); await asyncio.sleep(.6)
        print('phone fold', await G[8].evaluate("$('plist').className"))
        await G[8].screenshot(path=f'{OUT}/t60_{mode}_phone.png')
        # one leaves, a new one takes the free slot
        await G[3].close(); await asyncio.sleep(17)
        N = await mk(ctx, errs, 'N')
        await N.evaluate(f"document.querySelector('#pick-2').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        print('rejoin slot', await N.evaluate("me.slot"), 'host count', await A.evaluate("$('count').textContent"))
        print('errors', errs[:8], len(errs)); await b.close()
    srv.kill()
asyncio.run(main())
