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
        await pg.evaluate("goTo('fv','k0'); dlgQueue=[]; while(dlgOpen) nextLine();"); await asyncio.sleep(.3)
        await pg.evaluate("goTo('fd','fv'); dlgQueue=[]; while(dlgOpen) nextLine(); stats.get(1).invUntil=performance.now()+1e9"); await asyncio.sleep(.4)
        box = await pg.evaluate("(()=>{const r=$('swap').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]})()")
        print('start', await pg.evaluate("me.relic"))
        # quick tap
        await pg.mouse.move(*box); await pg.mouse.down(); await asyncio.sleep(.15); await pg.mouse.up(); await asyncio.sleep(.2)
        print('tap 0.15s ->', await pg.evaluate("me.relic"), '/', await pg.evaluate("$('play-msg').textContent"))
        # hold
        await pg.mouse.down(); await asyncio.sleep(.5)
        print('holding 0.5s, gauge', await pg.evaluate("$('swap').style.getPropertyValue('--hold')"))
        await pg.screenshot(path=OUT+'/eq_hold.png', clip={'x':500,'y':400,'width':500,'height':300})
        await asyncio.sleep(.62)
        print('held 1.1s ->', await pg.evaluate("[me.relic, stats.get(1).relic, $('swap').classList.contains('flash')]"))
        await asyncio.sleep(.08); await pg.screenshot(path=OUT+'/eq_flash.png', clip={'x':300,'y':200,'width':700,'height':500})
        await asyncio.sleep(1.2); await pg.mouse.up()
        print('kept holding: changed only once ->', await pg.evaluate("me.relic"))
        # Q key
        await pg.keyboard.down('KeyQ'); await asyncio.sleep(.3); await pg.keyboard.up('KeyQ'); await asyncio.sleep(.1)
        print('Q 0.3s ->', await pg.evaluate("me.relic"))
        await pg.keyboard.down('KeyQ'); await asyncio.sleep(1.15); await pg.keyboard.up('KeyQ'); await asyncio.sleep(.1)
        print('Q 1.15s ->', await pg.evaluate("me.relic"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
