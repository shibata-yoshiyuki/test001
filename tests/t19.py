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
async def lines(pg, label, shot=None):
    got=[]
    for i in range(12):
        if not await pg.evaluate("dlgOpen"): break
        t = await pg.evaluate("$('dlg-name').textContent + '：' + dlgFull")
        if not got or got[-1]!=t: got.append(t)
        if shot and i==2: await pg.screenshot(path=shot)
        await pg.evaluate("nextLine(); nextLine();"); await asyncio.sleep(.25)
    print(label); [print('   ', t) for t in got]
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1000,'height':700}); await pg.add_init_script(AUTO); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
        await pg.evaluate("localStorage.clear()")
        await pg.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.2)
        await lines(pg, '[はじめてお城に入ったとき]', OUT+'/i_opening.png')
        await asyncio.sleep(.3)
        print('talked', await pg.evaluate("save.talked"), '/ chip:', await pg.evaluate("$('mode-chip').textContent"), '/ toast:', await pg.evaluate("$('play-msg').textContent"))
        await pg.evaluate("me.x=DOOR.x; me.y=DOOR.y-20"); await pg.keyboard.down('ArrowDown'); await asyncio.sleep(1); await pg.keyboard.up('ArrowDown')
        await asyncio.sleep(1); await pg.evaluate("dlgQueue=[]; while(dlgOpen) nextLine(); stats.get(1).invUntil=performance.now()+1e9")
        for i in range(80):
            if await pg.evaluate("areaOf('k0').phase")=='done': break
            await pg.evaluate("for (const e of [...enemies.values()]) withMap(e.sc,()=>hitEnemy(e,1,999,'',true)); if(areaOf('k0').queue) areaOf('k0').queue=[]"); await asyncio.sleep(.4)
        await asyncio.sleep(.8)
        await lines(pg, '[防衛戦のあと（広場）]')
        await asyncio.sleep(1.3)
        print('now in', await pg.evaluate("curScene"))
        await lines(pg, '[お城に戻ったとき]', OUT+'/i_after.png')
        await asyncio.sleep(.5)
        print('chip:', await pg.evaluate("$('mode-chip').textContent"), '/ toast:', await pg.evaluate("$('play-msg').textContent"), '/ cleared', await pg.evaluate("save.cleared"))
        # a second visit: no opening again
        await pg.evaluate("endRoom(''); show('select')"); await asyncio.sleep(.3)
        await pg.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.2)
        print('2回目 dialog?', await pg.evaluate("dlgOpen"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
