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
        await pg.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        await pg.evaluate("goTo('wd','wv'); dlgQueue=[]; while(dlgOpen) nextLine(); me.x=MAP_W*TILE/2; me.y=MAP_H*TILE/2; stats.get(1).invUntil=performance.now()+1e9")
        moved = []
        for i in range(10):
            a = await pg.evaluate("[me.x, me.y, JSON.stringify(windNow())]"); await asyncio.sleep(.7); bpos = await pg.evaluate("[me.x,me.y]")
            moved.append((a[2], round(bpos[0]-a[0]), round(bpos[1]-a[1])))
        print('wind', moved)
        await pg.screenshot(path=OUT+'/r_wd2.png')
        await pg.evaluate("goTo('td','tv'); dlgQueue=[]; while(dlgOpen) nextLine(); stats.get(1).invUntil=performance.now()+1e9")
        seen = set()
        for i in range(12):
            seen |= set(await pg.evaluate("bossFx.map(b=>b.k)")); await asyncio.sleep(.4)
            if 'tmark' in seen and i > 3: break
        print('td fx', seen)
        await pg.screenshot(path=OUT+'/r_td2.png')
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
