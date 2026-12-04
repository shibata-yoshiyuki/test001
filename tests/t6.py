import asyncio, subprocess, sys, base64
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
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO)
    pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
    return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1000,'height':700}); errs=[]
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1,talked:true,weapons:[],chests:[],hearts:0,info:['fire']}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-2').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        await A.evaluate("goTo('fv','k0')"); await asyncio.sleep(.5); await A.evaluate("dlgQueue=[]; while(dlgOpen) nextLine();")
        await A.evaluate("const e=EXITS.find(e=>e.hid); me.x=e.ent.x; me.y=e.ent.y-30"); await A.keyboard.down('ArrowDown'); await asyncio.sleep(3); await A.keyboard.up('ArrowDown')
        print('A walked into', await A.evaluate("curScene"))
        data = await A.evaluate("world.toDataURL()"); open(OUT+'/fd_map.png','wb').write(base64.b64decode(data.split(',')[1]))
        await A.evaluate("stats.get(1).invUntil=performance.now()+1e9"); await asyncio.sleep(6)
        print('fd', await A.evaluate("[areaOf('fd').phase, enemiesIn('fd'), [...enemies.values()].filter(e=>e.sc==='fd').map(e=>ENEMY_TYPES[e.type].key).join(), (areaOf('fd').vents||[]).length]"))
        await A.screenshot(path=OUT+'/f_cave.png')
        # cheat: B has no relic; send a charged attack straight to the host
        await Bp.evaluate("goTo('fd','fv')"); await asyncio.sleep(1.5)
        await A.evaluate("for (const id of [...shots.keys()]) shots.delete(id)")
        await Bp.evaluate("hostConn.send({t:'atk', id:'x-1', slot:me.slot, w:me.w, x:me.x, y:me.y, ax:1, ay:0, ch:'fire'})"); await asyncio.sleep(.2)
        print('cheat charged on host', await A.evaluate("[...shots.values()].filter(s=>s.slot===2).map(s=>(s.ch||'none')+':'+s.dmg).join()"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
