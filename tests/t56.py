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
CLOSE = "dlgQueue=[]; for(let i=0;i<20&&dlgOpen;i++) nextLine();"
KILL = "for (const e of [...enemies.values()]) if (e.sc===curScene) hitEnemy(e, 1, 99999, '', true, '')"
ST = "(()=>{ const A=areaOf(curScene); return [A.floor, A.phase, A.left|0, A.need|0, A.bossName, [...new Set([...enemies.values()].filter(e=>e.sc===curScene).map(e=>ENEMY_TYPES[e.type].name))].join('・'), $('mode-chip').textContent]; })()"
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':900,'height':640})
        A = await ctx.new_page(); await A.add_init_script(AUTO); A.on('pageerror', lambda e: errs.append(str(e)))
        await A.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await A.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await A.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:63,talked:true}))")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        await A.evaluate("DEBUG.god=true; goTo('skyT','sky')"); await asyncio.sleep(5); await A.evaluate(CLOSE)
        async def play_floor(label):
            st = await A.evaluate(ST); print(label, 'start', st, 'bossHP', await A.evaluate("[...enemies.values()].filter(e=>e.boss&&e.sc===curScene).map(e=>e.maxHp)"))
            seen = set(); t = 0
            while t < 60:
                ph = await A.evaluate("areaOf(curScene).phase")
                if ph in ('clear', 'top'): break
                names = await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene).map(e=>ENEMY_TYPES[e.type].name)")
                seen.update(names)
                await A.evaluate(KILL); await asyncio.sleep(.5); t += 1
            print('   met:', '・'.join(sorted(seen)), '->', await A.evaluate("[areaOf(curScene).phase, save.tower.sky]"))
            await asyncio.sleep(3.6 + 2)   # to the next floor (clear 3s + intro)
        for f in range(1, 5): await play_floor(f'floor {f}')
        # deep floors: a floor with big monsters (13F), the last mob floor (29F) and the top (30F)
        for f in [13, 29]:
            await A.evaluate(f"(()=>{{ const A=areaOf(curScene); for (const e of [...enemies.values()]) if (e.sc===curScene) enemies.delete(e.id); A.floor={f}; A.phase='intro'; A.until=0; }})()"); await asyncio.sleep(1.5)
            if f == 13:
                await asyncio.sleep(6)   # let the big ones walk / attack for a while
                await A.screenshot(path=OUT+'/tower_mobs13.png')
            await play_floor(f'floor {f}')
        st = await A.evaluate(ST); print('floor 30', st)
        print('boss HP 30F', await A.evaluate("[...enemies.values()].filter(e=>e.boss&&e.sc===curScene).map(e=>e.maxHp)"))
        print('boss check', await A.evaluate("[TOWERS.skyT.bosses.map((t,i)=>((i+1)*3)+'F:'+(BOSS_NAMES[t]||ENEMY_TYPES[t].name)).join(' ')]"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
