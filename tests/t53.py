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
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A')
        await A.click('#pick-0'); await A.click('#create'); await asyncio.sleep(2)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate(f"document.querySelector('#pick-5').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(3)
        await A.bring_to_front()
        # place them: B 200px left of A, facing A; no monsters
        await A.evaluate("for (const e of [...enemies.values()]) enemies.delete(e.id); pvp.nextBig = performance.now()+1e9; stats.get(1).prel = new Set(['wind']); me.prel = new Set(['wind']); setRelic('wind')")
        ax, ay = await A.evaluate("[me.x, me.y]")
        await B.evaluate(f"me.x={ax}-190; me.y={ay}; me.prel=new Set()")
        await asyncio.sleep(.5)
        l0 = await A.evaluate("stats.get(1).life")
        await B.evaluate("me.lastShot=0; fire(1,0)"); await asyncio.sleep(.25)
        near = "[...shots.values()].filter(s=>s.slot===2).length"
        print('B arrows on host before', await A.evaluate(near), 'on B', await B.evaluate(near))
        await A.evaluate("me.lastShot=0; stats.get(1).lastCh=0; stats.get(1).lastAtk=0; fireCharged()"); await asyncio.sleep(.3)
        print('after wind: host', await A.evaluate(near), 'B screen', await B.evaluate(near))
        await asyncio.sleep(1)
        print('A life', l0, '->', await A.evaluate("stats.get(1).life"))
        # without wind the arrow hits
        await A.evaluate("setRelic(null)"); 
        await B.evaluate("me.lastShot=0; fire(1,0)"); await asyncio.sleep(1.2)
        print('no wind: A life ->', await A.evaluate("stats.get(1).life"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
