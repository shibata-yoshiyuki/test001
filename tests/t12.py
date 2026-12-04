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
        await pg.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:31,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
        await pg.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        await pg.evaluate("goTo('k0','castle2'); dlgQueue=[]; while(dlgOpen) nextLine();"); await asyncio.sleep(.5)
        # from the shore: walk right along the bridge, then up into the gate
        await pg.evaluate("const by=Math.round(MAP_H*.16+2); let x=Math.round(MAP_W*.72); while(x>0 && !canStand(x*TILE+8, by*TILE+12)) x--; me.x=x*TILE+8; me.y=by*TILE+12; $('run').checked=false;")
        print('start', await pg.evaluate("[Math.round(me.x/TILE), Math.round(me.y/TILE)]"))
        await pg.screenshot(path=OUT+'/m_bridge0.png')
        await pg.keyboard.down('ArrowRight'); await asyncio.sleep(3.2); await pg.keyboard.up('ArrowRight')
        print('end of bridge', await pg.evaluate("[curScene, Math.round(me.x/TILE*10)/10, Math.round(me.y/TILE*10)/10]"))
        await pg.screenshot(path=OUT+'/m_bridge.png')
        await pg.keyboard.down('ArrowUp'); await asyncio.sleep(1.2); await pg.keyboard.up('ArrowUp')
        print('entered', await pg.evaluate("curScene"))
        await pg.evaluate("stats.get(1).invUntil=performance.now()+1e9"); await asyncio.sleep(5)
        print('dc', await pg.evaluate("[areaOf('dc').phase, [...enemies.values()].filter(e=>e.sc==='dc').map(e=>ENEMY_TYPES[e.type].key).join()]"))
        await pg.screenshot(path=OUT+'/m_dc.png')
        await pg.evaluate("goTo('k0','dc')"); await asyncio.sleep(.5)
        print('back', await pg.evaluate("[curScene, canStand(me.x,me.y)]"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
