import asyncio, subprocess, sys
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
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':760,'height':560})
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true}))")
        await A.evaluate("document.querySelector('#pick-3').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true}))")
        await B.evaluate(f"document.querySelector('#pick-6').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(3)
        await A.evaluate("DEBUG.god=true")
        for tw, back, floor, tag in [('skyT','sky',13,'sky13'), ('skyT','sky',27,'sky27'), ('underT','under',13,'under13'), ('underT','under',27,'under27')]:
            for pg in (A, B): await pg.evaluate(f"goTo('{tw}','{back}')")
            await asyncio.sleep(1.5)
            for pg in (A, B): await pg.evaluate(CLOSE)
            await A.evaluate(f"(()=>{{ const A=areaOf('{tw}'); for (const e of [...enemies.values()]) if (e.sc==='{tw}') enemies.delete(e.id); A.floor={floor}; A.phase='intro'; A.until=0; }})()")
            await asyncio.sleep(7)
            await B.evaluate("stats && 0"); await B.evaluate(CLOSE)
            await B.evaluate("me.down=false")
            print(tag, 'guest sees', await B.evaluate("[...new Set([...enemies.values()].map(e=>ENEMY_TYPES[e.type].name))].join('・')"), '| chip', await B.evaluate("$('mode-chip').textContent"))
            await B.bring_to_front(); await asyncio.sleep(.4)
            await B.screenshot(path=f'{OUT}/new_{tag}.png')
            await A.bring_to_front()
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
