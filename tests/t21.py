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
async def talk_all(pg, label):
    print(label)
    for i in range(4):
        await pg.evaluate(f"dlgQueue=[]; while(dlgOpen) nextLine(); const n=NPCS[{i}]; me.x=n.x+14; me.y=n.y+4"); await asyncio.sleep(.3)
        await pg.keyboard.press('Space'); await asyncio.sleep(.3)
        print('   ', await pg.evaluate("$('dlg-name').textContent + '：' + dlgFull"))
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
        await talk_all(pg, '[城が攻められている間]')
        await pg.evaluate("save.cleared=1")
        await talk_all(pg, '[防衛戦のあと]')
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
