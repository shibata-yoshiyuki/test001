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
        await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); await pg.evaluate("localStorage.clear()")
        await pg.evaluate("document.querySelector('#pick-1').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        await pg.evaluate("dlgQueue=[]; for(let i=0;i<12&&dlgOpen;i++) nextLine(); save.talked=true; goTo('k0','castle2')"); await asyncio.sleep(8)
        print('story k0', await pg.evaluate("[curScene, areaOf('k0').phase, enemiesIn('k0')]"))
        await pg.evaluate("save.cleared=1; goTo('fd','fv')"); await asyncio.sleep(3)
        print('story fd', await pg.evaluate("[curScene, areaOf('fd').phase, enemiesIn('fd')]"))
        await pg.evaluate("goTo('fv','fd')"); await asyncio.sleep(1.5)
        print('story fv', await pg.evaluate("[curScene, NPCS.length, HOUSES.length, safePlace()]"))
        await pg.screenshot(path=OUT+'/t10_fv.png')
        await pg.keyboard.press('Space'); await asyncio.sleep(.5)
        await pg.evaluate("endRoom('')"); await asyncio.sleep(.3)
        await pg.evaluate("document.querySelector('#create-coop').click()"); await asyncio.sleep(6)
        print('coop', await pg.evaluate("[curScene, game.phase, enemies.size]"))
        await pg.keyboard.press('Space'); await asyncio.sleep(.5)
        await pg.evaluate("endRoom('')"); await asyncio.sleep(.3)
        await pg.evaluate("document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        print('pvp', await pg.evaluate("[curScene, mode, pickups.size]"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
