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
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-4').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-0').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        # both in the castle hall, both hurt; the healer's aura fires
        await Bp.evaluate("me.x = 13*TILE+20; me.y = 12*TILE"); await A.evaluate("me.x = 13*TILE-10; me.y = 12*TILE"); await asyncio.sleep(.5)
        await A.evaluate("stats.forEach(st=>st.life=1); stats.get(1).auraAt=performance.now()+300"); await asyncio.sleep(.75)
        await A.screenshot(path=OUT+'/h_aura_A.png'); await Bp.screenshot(path=OUT+'/h_aura_B.png')
        print('lives', await A.evaluate("[...stats.values()].map(s=>s.life)"), 'healFx B', await Bp.evaluate("healFx.length"))
        # slime boss with helpers
        await A.evaluate("goTo('adb','ad')"); await asyncio.sleep(5); await A.evaluate("dlgQueue=[]; while(dlgOpen) nextLine(); stats.get(1).invUntil=performance.now()+1e9")
        await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); me.x=e.x; me.y=e.y+80; withMap(e.sc,()=>hitEnemy(e,1,e.maxHp*.4,'',true))"); await asyncio.sleep(1.6)
        await A.screenshot(path=OUT+'/h_slime.png')
        print('slime', await A.evaluate("[...enemies.values()].filter(e=>e.sc==='adb').map(e=>(e.boss?'B':'s')+':'+e.hp).join(' ')"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
