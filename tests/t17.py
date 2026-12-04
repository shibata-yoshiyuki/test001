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
        await pg.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
        await pg.evaluate("document.querySelector('#pick-4').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        await pg.evaluate("goTo('adb','ad')"); await asyncio.sleep(9); await pg.evaluate("dlgQueue=[]; while(dlgOpen) nextLine(); stats.get(1).invUntil=performance.now()+1e9; banner('')")
        await pg.evaluate("const e=[...enemies.values()].find(e=>e.boss); withMap(e.sc,()=>hitEnemy(e,1,e.maxHp*.4,'',true))")
        for i in range(30):
            await pg.evaluate("const e=[...enemies.values()].find(e=>e.boss); me.x=e.x+10; me.y=e.y+70; for (const o of enemies.values()) if(!o.boss) o.stunUntil=performance.now()+1e9")
            if await pg.evaluate("bossFx.some(b=>b.k==='aheal' && performance.now()-b.t<250)"): break
            await asyncio.sleep(.1)
        await asyncio.sleep(.15); await pg.screenshot(path=OUT+'/h_slime2.png')
        print(errs)
        await b.close()
    srv.kill()
asyncio.run(main())
