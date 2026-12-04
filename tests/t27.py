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
async def nod(pg): await pg.evaluate("dlgQueue=[]; for(let i=0;i<10&&dlgOpen;i++) nextLine();")
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1000,'height':700}); errs=[]
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:63,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        for pg in (A, Bp): await pg.evaluate("goTo('underT','under')"); 
        await asyncio.sleep(4.5)
        await A.evaluate("for (const [sl,st] of stats) { st.down=true; st.downUntil=performance.now()+1e9; }")
        await asyncio.sleep(1); await Bp.screenshot(path=OUT+'/pc_over.png')
        await asyncio.sleep(7.5)
        print('after wipe: A', await A.evaluate("[curScene, infoKnown('dark'), $('play-msg').textContent]"), 'B', await Bp.evaluate("[curScene, infoKnown('dark'), save.info]"))
        await nod(Bp)
        await Bp.evaluate("const n=NPCS[0]; me.x=n.x+14; me.y=n.y+4"); await asyncio.sleep(.3); await Bp.keyboard.press('Space'); await asyncio.sleep(.3)
        print('賢者:', await Bp.evaluate("$('dlg-name').textContent+'：'+dlgFull"))
        await nod(Bp)
        await Bp.evaluate("const e=EXITS.find(e=>e.hid); me.x=e.ent.x+40; me.y=e.ent.y"); await asyncio.sleep(.4); await Bp.screenshot(path=OUT+'/pc_under_open.png')
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
