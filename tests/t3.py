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

STUB = """window.Peer = class { constructor(id){ this.h={}; setTimeout(()=>this.f('open'),50);} on(e,f){this.h[e]=f;} f(e,...a){this.h[e]&&this.h[e](...a);} destroy(){} reconnect(){} connect(){return {on(){},send(){},open:false};} };"""
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1000,'height':700}); await pg.add_init_script(AUTO)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1.2)
        await pg.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1,talked:true,weapons:[],chests:[],hearts:0}))")
        await pg.evaluate("document.querySelector('#pick-4').click()"); await asyncio.sleep(.3)
        await pg.evaluate("document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        await pg.evaluate("goTo('k0','castle2')"); await asyncio.sleep(1.5)
        print('k0 peaceful', await pg.evaluate("[areaOf('k0').phase, enemiesIn('k0'), $('mode-chip').textContent]"))
        await pg.evaluate("dlgQueue=[]; if(dlgOpen) nextLine(); if(dlgOpen) nextLine();")
        await pg.evaluate("const ex=EXITS.find(e=>e.to==='wv'); me.x=ex.ent.x; me.y=ex.ent.y+6"); await pg.keyboard.down('ArrowUp'); await asyncio.sleep(1); await pg.keyboard.up('ArrowUp')
        print('north', await pg.evaluate("[curScene, NPCS.map(n=>n.n).join()]")); await asyncio.sleep(1.2)
        await pg.evaluate("const n=NPCS[0]; me.x=n.x+14; me.y=n.y+4"); await asyncio.sleep(.3); await pg.keyboard.press('Space'); await asyncio.sleep(1.5)
        await pg.screenshot(path=OUT+'/n_town_wv.png')
        for sc in ['tv','fv','av']:
            await pg.evaluate(f"goTo('{sc}','k0')"); await asyncio.sleep(.5)
            await pg.screenshot(path=f'{OUT}/n_town_{sc}.png')
        await pg.evaluate("goTo('k0','wv'); me.x=40*TILE; me.y=10*TILE; for(let i=0;i<60&&!canStand(me.x,me.y);i++){me.x-=8;}"); await asyncio.sleep(1)
        await pg.evaluate("dlgQueue=[]; if(dlgOpen) nextLine(); if(dlgOpen) nextLine();"); await asyncio.sleep(.3)
        await pg.screenshot(path=OUT+'/n_bay2.png')
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
