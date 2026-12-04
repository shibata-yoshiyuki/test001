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
SETUP = """(()=>{ window.__dmg=0; window.__fx={}; window.__shots=0;
  const dp=damagePlayer; damagePlayer=function(){ const r=dp.apply(this, arguments); if (r!==false) __dmg++; const st=stats.get(1); st.life = lifeMaxOf(st); st.down=false; return r; };
  const sf=sendBossFx; sendBossFx=function(k){ __fx[k]=(__fx[k]|0)+1; return sf.apply(this, arguments); };
  const es=enemyShot; enemyShot=function(){ __shots++; return es.apply(this, arguments); };
})()"""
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
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true}))")
        await A.evaluate("document.querySelector('#pick-3').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        await A.evaluate(SETUP)
        print('order sky', await A.evaluate("TOWERS.skyT.bosses.map((t,i)=>((i+1)*3)+':'+BOSS_NAMES[t]).join(' ')"))
        print('order under', await A.evaluate("TOWERS.underT.bosses.map((t,i)=>((i+1)*3)+':'+BOSS_NAMES[t]).join(' ')"))
        for tw, back, types in [('skyT', 'sky', [32, 33, 34, 35]), ('underT', 'under', [36, 37, 38, 39])]:
            await A.evaluate(f"goTo('{tw}','{back}')"); await asyncio.sleep(1.2); await A.evaluate(CLOSE)
            for t in types:
                await A.evaluate(f"(()=>{{ const A=areaOf('{tw}'); A.phase='hold'; for (const e of [...enemies.values()]) if (e.sc==='{tw}') enemies.delete(e.id); for (const id of [...shots.keys()]) if (shots.get(id).slot===0) shots.delete(id); __dmg=0; __fx={{}}; __shots=0; window.__e = spawnEnemy({t}, 1, true, 6, bossSpot()); window.__x0=__e.x; window.__y0=__e.y; window.__path=0; window.__unders=0; window.__lift=0; }})()")
                await A.evaluate("(()=>{ const s=standableNear(__e.x, __e.y+110, 6) || standableNear(__e.x-110, __e.y, 6) || standableNear(__e.x+110, __e.y, 6); if (s) { me.x=s.x; me.y=s.y; } })()")
                for i in range(24):
                    await asyncio.sleep(.5)
                    await A.evaluate("(()=>{ const e=__e; if (e.under) __unders++; if (e.act===2 && e.jp>0) __lift++; __path += Math.hypot(e.x-(window.__lx||e.x), e.y-(window.__ly||e.y)); window.__lx=e.x; window.__ly=e.y; })()")
                    if i == 12 and t in (35, 39):   # the last bosses: their barrier at half
                        await A.evaluate("__e.hp = __e.maxHp * .45")
                r = await A.evaluate("(()=>{ const e=__e; return [BOSS_NAMES[e.type], enemies.has(e.id), Math.round(__path), __dmg, __shots, JSON.stringify(__fx), [...enemies.values()].filter(o=>o.sc===curScene && !o.boss).map(o=>ENEMY_TYPES[o.type].name).join('・'), 'under:'+__unders, 'jump:'+__lift, 'shield:'+e.shield]; })()")
                print(f' {t}', r)
                await A.evaluate("me.x=__e.x-40; me.y=__e.y+60"); await asyncio.sleep(.4)
                await A.screenshot(path=f'{OUT}/boss_{t}.png')
        # under the ground the worm can't be hit
        await A.evaluate("(()=>{ for (const e of [...enemies.values()]) if (e.sc===curScene) enemies.delete(e.id); window.__w = spawnEnemy(36, 1, true, 6, bossSpot()); __w.ph=0; __w.under=true; __w.stT=5; })()")
        print('worm under, hit:', await A.evaluate("(()=>{ const h=__w.hp; hitEnemy(__w,1,10,'',true,''); return [h, __w.hp]; })()"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
