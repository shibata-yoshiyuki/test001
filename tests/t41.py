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
    pg.on('console', lambda m: errs.append(tag+' console:'+m.text) if m.type == 'error' and 'favicon' not in m.text else None)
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
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:31,talked:true,info:['fire','wind','thunder','water','light','dark']}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-6').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(2)
        # demon lord clear -> ending
        await A.evaluate("save.cleared=31; roomBits=31; for (const st of stats.values()) { st.own = 31; st.cleared = 31; } goTo('dcb','dc')"); await asyncio.sleep(5.5)
        await A.evaluate("withMap('dcb', () => { for (const e of [...enemies.values()].filter(e=>e.sc==='dcb' && e.boss)) { e.shield=0; hitEnemy(e, 1, 9999, '', true, 'fire'); } })"); await asyncio.sleep(3)
        print('dcb', await A.evaluate("[storyPh, save.cleared, dlgOpen]"))
        await A.evaluate("dlgQueue=[]; for(let i=0;i<12&&dlgOpen;i++) nextLine(); goTo(START_SC, 'portal4')"); await asyncio.sleep(1)
        await A.evaluate("dlgQueue=[]; for(let i=0;i<12&&dlgOpen;i++) nextLine();"); await asyncio.sleep(1)
        print('end', await A.evaluate("[$('theend').hidden, $('te-title').textContent]"))
        print('errors', errs[:10], len(errs)); await b.close()
    srv.kill()
asyncio.run(main())
