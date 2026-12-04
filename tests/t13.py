import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)                                  # the game (repository root)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')    # screenshots and other output
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"   # press 入室 right away (the waiting room has its own test, t63)

STUB=open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1000,'height':700}); errs=[]
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        Bp = await mk(ctx, errs, 'B')
        await A.screenshot(path=OUT+'/w_select.png', full_page=True)
        await A.evaluate("document.querySelector('#pick-6').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-8').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        print('weapons', await A.evaluate("[...stats.entries()].map(([s,st])=>s+':'+st.weapon).join()"))
        # place test dummies: 3 skeletons in a cluster, freeze them
        await A.evaluate("enemies.clear(); game.phase='wait'; stats.forEach(st=>st.invUntil=performance.now()+1e9)")
        await A.evaluate("""window.dummy=(x,y)=>{ const e=spawnEnemy(2,1,false,1,{x,y}); e.hp=e.maxHp=50; e.stunUntil=performance.now()+1e9; return e; }""")
        # whip: enemy 46px to the right of A
        await A.evaluate("const e=dummy(me.x+46, me.y); me.aimX=1; me.aimY=0; me.dir='right'; window.W1=e")
        await asyncio.sleep(.3); await A.evaluate("me.lastShot=0; fire(1,0)"); await asyncio.sleep(.3)
        print('whip at 46px: hp', await A.evaluate("W1.hp"))
        await A.screenshot(path=OUT+'/w_whip.png')
        await A.evaluate("me.lastShot=0; fire(1,0)"); await asyncio.sleep(.05); await A.screenshot(path=OUT+'/w_whip2.png')
        # rocket from B: cluster of 3 enemies about 80px to B's right
        bx, by = await Bp.evaluate("[me.x, me.y]")
        await A.evaluate(f"enemies.clear(); window.R=[dummy({bx}+80,{by}), dummy({bx}+92,{by}+10), dummy({bx}+84,{by}-12)]")
        await asyncio.sleep(.3)
        await Bp.evaluate("me.lastShot=0; fire(1,0)"); await asyncio.sleep(.15); await Bp.screenshot(path=OUT+'/w_rocket1.png')
        await asyncio.sleep(.35); await Bp.screenshot(path=OUT+'/w_rocket2.png')
        print('rocket cluster hp', await A.evaluate("R.map(e=>e.hp)"), 'shots left B', await Bp.evaluate("shots.size"), 'A', await A.evaluate("shots.size"))
        # rocket with nothing in the way: bursts at the end of its flight
        await A.evaluate("enemies.clear()"); await Bp.evaluate("me.lastShot=0; fire(-1,0)"); await asyncio.sleep(1)
        print('rocket at range end: fx on B', await Bp.evaluate("bossFx.length"), 'shots', await Bp.evaluate("shots.size"))
        # pvp
        await A.evaluate("endRoom('')"); await asyncio.sleep(.5)
        await A.evaluate("document.querySelector('#pick-8').click(); document.querySelector('#create').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"show('lobby'); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        await A.evaluate("const o=[...others.values()][0]; stats.get(o.slot).invUntil=0; me.x=o.x-80; me.y=o.y"); await asyncio.sleep(.4)
        l0 = await A.evaluate("stats.get([...others.values()][0].slot).life")
        await A.evaluate("me.lastShot=0; fire(1,0)"); await asyncio.sleep(1)
        print('pvp rocket life', l0, '->', await A.evaluate("stats.get([...others.values()][0].slot).life"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
