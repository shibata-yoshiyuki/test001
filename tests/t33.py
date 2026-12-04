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
        errs=[]
        cA = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(cA, errs, 'A'); await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:0,talked:false}))")
        Bp = await mk(cA, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        
        code = await A.evaluate("roomCode")
        await Bp.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:63,talked:true}))")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(2)
        print('A', await A.evaluate("[save.cleared, prog(), stats.get(1).own, stats.get(1).cleared, stats.get(2).own, stats.get(2).cleared, me.relic, bridgeOpen()]"))
        print('B', await Bp.evaluate("[save.cleared, prog(), me.relic, ownedRelics(), bridgeOpen(), JSON.parse(localStorage.getItem('dotwalk_story_new_v1')).cleared]"))
        await asyncio.sleep(1); print('during talk A:', await A.evaluate("[dlgOpen, $('banner').textContent]")); await A.evaluate("dlgQueue=[]; for(let i=0;i<12&&dlgOpen;i++) nextLine();"); await asyncio.sleep(1.5); print('banner A:', await A.evaluate("$('banner').textContent"), '/ B:', await Bp.evaluate("$('banner').textContent"), '/ toastB:', await Bp.evaluate("$('play-msg').textContent")); await Bp.screenshot(path=OUT+'/rshare_B.png')
        # B goes to fdb (fire, which B lacks in own record): the boss should come
        await Bp.evaluate("goTo('fdb','fd')"); await asyncio.sleep(5)
        print('fdb', await A.evaluate("[AREAS.fdb && AREAS.fdb.phase, AREAS.fdb && AREAS.fdb.peaceful]"))
        await Bp.evaluate("endRoom && endRoom()"); await asyncio.sleep(.5)
        print('B after leave', await Bp.evaluate("[save.cleared, prog(), roomBits]"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
