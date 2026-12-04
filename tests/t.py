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

STUB = """
window.Peer = class { constructor(id){ this.id=id; this.h={}; setTimeout(()=>this.f('open'),50);} on(e,f){this.h[e]=f;} f(e,...a){this.h[e]&&this.h[e](...a);} destroy(){} reconnect(){} connect(){return {on(){},send(){},open:false};} };
"""
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':900,'height':1300}); await pg.add_init_script(AUTO)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1.5)
        await pg.screenshot(path=OUT+'/select.png', full_page=True)
        for ci, mode in [(3,'coop'),(4,'story'),(8,'pvp')]:
            await pg.evaluate(f"document.querySelector('#pick-{ci}').click()")
            await pg.evaluate(f"document.querySelector('#{ {'coop':'create-coop','story':'create-story','pvp':'create'}[mode] }').click()")
            await asyncio.sleep(1.2)
            r = await pg.evaluate("""(()=>{ const st=stats.get(1); const x0=me.x; return {mode, c:me.c, w:st.weapon, lm:st.lm, life:st.life, mew:me.w, melm:me.lm, cd:cdOf(me.c, me.w)} })()""")
            # walk right 1s and measure
            x0 = await pg.evaluate("me.x"); await pg.keyboard.down('ArrowRight'); await asyncio.sleep(1); await pg.keyboard.up('ArrowRight'); x1=await pg.evaluate("me.x")
            # attack and check fx/shots
            if mode=='coop':
                await pg.evaluate("me.life=1; stats.get(1).life=1"); await asyncio.sleep(0.5)
            await pg.keyboard.press('Space'); await asyncio.sleep(0.3)
            r['dx']=round(x1-x0,1); r['shots']=await pg.evaluate("shots.size"); r['fx']=await pg.evaluate("fx.length")
            r['atk']=await pg.evaluate("$('atk-name').textContent")
            print(r)
            await pg.screenshot(path=f'{OUT}/play_{mode}.png')
            await pg.evaluate("endRoom('')"); await pg.evaluate("show('select')"); await asyncio.sleep(.3)
        # healer aura: life drop then wait
        await pg.evaluate("document.querySelector('#pick-4').click()"); await pg.evaluate("document.querySelector('#create-coop').click()"); await asyncio.sleep(1)
        await pg.evaluate("stats.get(1).life=1; stats.get(1).auraAt=performance.now()+500"); await asyncio.sleep(1.5)
        print('aura life', await pg.evaluate("stats.get(1).life"), await pg.evaluate("$('play-msg').textContent"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
