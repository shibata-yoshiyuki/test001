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

STUB=open(_os.path.join(HERE, 'stub_bc.js')).read()
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1000,'height':700}); await pg.add_init_script(AUTO)
        await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
        await pg.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true}))")
        await pg.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        for sc, back in [('fdx','fd'),('wdx','wd')]:
            await pg.evaluate(f"goTo('{sc}','{back}')"); await asyncio.sleep(.2)
            print(sc, await pg.evaluate(f"[ENTS['{back}'], canStand(ENTS['{back}'].x, ENTS['{back}'].y), Math.round(me.x), Math.round(me.y), REWARD, save.gear]"))
            await pg.screenshot(path=f'{OUT}/{sc}.png')
        for sc in ['fd','wd']:
            await pg.evaluate(f"goTo('{sc}','{sc}x')"); await asyncio.sleep(.3)
            print(sc, await pg.evaluate(f"[Math.round(me.x), Math.round(me.y), canStand(me.x,me.y), SWITCHES.map(s=>[s.kind, canStand(s.x-14,s.y), canStand(s.x+14, s.y)])]"))
            await pg.evaluate("for (const e of [...enemies.values()]) enemies.delete(e.id)"); await asyncio.sleep(.3)
            await pg.screenshot(path=f'{OUT}/{sc}_door.png')
        await b.close()
    srv.kill()
asyncio.run(main())
