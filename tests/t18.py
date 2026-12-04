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

STUB="""window.Peer = class { constructor(id){ this.h={}; setTimeout(()=>this.f('open'),50);} on(e,f){this.h[e]=f;} f(e,...a){this.h[e]&&this.h[e](...a);} destroy(){} reconnect(){} connect(){return {on(){},send(){},open:false};} };"""
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1000,'height':700}); await pg.add_init_script(AUTO); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:0,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
        await pg.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        # castle defense
        await pg.evaluate("goTo('k0','castle2'); stats.get(1).invUntil=performance.now()+1e9"); 
        for t in [1.5, 3.0, 3.6, 5.0]:
            await asyncio.sleep(t - (0 if t==1.5 else prev)); prev = t
            r = await pg.evaluate("[areaOf('k0').phase, [...enemies.values()].filter(e=>e.sc==='k0').map(e=>{const g=EXITS.filter(x=>x.ent).map(x=>Math.hypot(x.ent.x-e.x,x.ent.y-e.y)); return Math.round(Math.min(...g))})]")
            print('castle t=%.1fs' % t, r[0], 'enemies', len(r[1]), 'distance to nearest gate', r[1][:8])
        await pg.screenshot(path=OUT+'/sp_castle.png')
        # dungeon
        for sc, frm in [('fd','fv'), ('td','tv'), ('dc','k0')]:
            await pg.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:31,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
            await pg.evaluate(f"goTo('{sc}','{frm}'); stats.get(1).invUntil=performance.now()+1e9"); await asyncio.sleep(.4)
            r = await pg.evaluate(f"[[...enemies.values()].filter(e=>e.sc==='{sc}').length, Math.round(Math.max(...[...enemies.values()].filter(e=>e.sc==='{sc}').map(e=>Math.hypot(e.x-WORLD_W/2,e.y-WORLD_H/2)/TILE))), Math.round(Math.hypot(me.x-WORLD_W/2, me.y-WORLD_H/2)/TILE)]")
            print(sc, 'right after entering: enemies', r[0], '/ farthest from the middle', r[1], 'tiles / you are', r[2], 'tiles from the middle')
            await asyncio.sleep(4)
            print(sc, 'after 4s:', await pg.evaluate(f"[...enemies.values()].filter(e=>e.sc==='{sc}').length"))
            await pg.evaluate("goTo('k0','castle2')"); await asyncio.sleep(6)
        print('errors', errs)
        await b.close()
    srv.kill()
prev = 0
asyncio.run(main())
