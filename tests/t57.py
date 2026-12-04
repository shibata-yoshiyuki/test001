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
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
SETUP = """(()=>{ window.__dmg=0; window.__fx={}; window.__shots=0;
  const dp=damagePlayer; damagePlayer=function(){ const r=dp.apply(this, arguments); if (r!==false) __dmg++; stats.get(1).life = lifeMaxOf(stats.get(1)); stats.get(1).down=false; return r; };
  const sf=sendBossFx; sendBossFx=function(k){ __fx[k]=(__fx[k]|0)+1; return sf.apply(this, arguments); };
  const es=enemyShot; enemyShot=function(){ __shots++; return es.apply(this, arguments); };
})()"""
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':900,'height':640})
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:63,talked:true}))")
        await A.evaluate("document.querySelector('#pick-3').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        await A.evaluate(SETUP)
        for tw, types in [('skyT', [19, 20, 21, 22, 23, 24]), ('underT', [25, 26, 28, 29, 30, 31])]:
            await A.evaluate(f"goTo('{tw}', '{tw[:-1] if tw=='skyT' else 'under'}')"); await asyncio.sleep(1.2); await A.evaluate(CLOSE)
            for t in types:
                await A.evaluate(f"(()=>{{ const A=areaOf('{tw}'); A.phase='hold'; for (const e of [...enemies.values()]) if (e.sc==='{tw}') enemies.delete(e.id); for (const id of [...shots.keys()]) if (shots.get(id).slot===0) shots.delete(id); __dmg=0; __fx={{}}; __shots=0; }})()")
                boss = 'true' if t in (24, 31) else 'false'
                await A.evaluate(f"(()=>{{ const at = standableNear(me.x+70, me.y, 6) || {{x:me.x+70,y:me.y}}; window.__e = spawnEnemy({t}, 1, {boss}, 6, at); window.__x0=__e.x; window.__y0=__e.y; }})()")
                await asyncio.sleep(8 if boss == 'true' else 5)
                r = await A.evaluate("(()=>{ const e=__e; const alive=enemies.has(e.id); return [ENEMY_TYPES[e.type].name, alive, Math.round(Math.hypot(e.x-__x0, e.y-__y0)), __dmg, __shots, JSON.stringify(__fx), [...enemies.values()].filter(o=>o.sc===curScene).length]; })()")
                print(f' {tw} {t}', r)
            # special checks
        # underground: can't be hit
        await A.evaluate("(()=>{ for (const e of [...enemies.values()]) if (e.sc===curScene) enemies.delete(e.id); const at=standableNear(me.x+120, me.y, 6); window.__b = spawnEnemy(28, 1, false, 1, at); })()"); await asyncio.sleep(.3)
        print('burrower under?', await A.evaluate("[__b.under, (hitEnemy(__b,1,99,'',true,''), enemies.has(__b.id))]"))
        # mud slime splits / zombie may rise again
        await A.evaluate("(()=>{ for (const e of [...enemies.values()]) if (e.sc===curScene) enemies.delete(e.id); const at=standableNear(me.x+60, me.y, 6); const m = spawnEnemy(26, 1, false, 1, at); hitEnemy(m,1,99,'',true,''); })()"); await asyncio.sleep(.3)
        print('after mud slime down:', await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene).map(e=>ENEMY_TYPES[e.type].name)"))
        rises = 0
        for i in range(12):
            await A.evaluate("(()=>{ for (const e of [...enemies.values()]) if (e.sc===curScene) enemies.delete(e.id); const at=standableNear(me.x+60, me.y, 6); const z = spawnEnemy(25, 1, false, 1, at); hitEnemy(z,1,99,'',true,''); })()")
            await asyncio.sleep(2.6)
            rises += await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene && e.type===25 && e.revived).length")
        print('zombies that got up again: %d / 12' % rises)
        # flying over water: a bird placed over the sea keeps moving
        await A.evaluate("goTo('skyT','sky')"); await asyncio.sleep(1.2); await A.evaluate(CLOSE)
        print('fly over non-walkable:', await A.evaluate("(()=>{ const A=areaOf('skyT'); A.phase='hold'; for (const e of [...enemies.values()]) if (e.sc==='skyT') enemies.delete(e.id); let spot=null; for (let y=40;y<WORLD_H&&!spot;y+=8) for (let x=40;x<WORLD_W;x+=8) if (!walkable(x,y)) { spot={x,y}; break; } const e = spawnEnemy(20,1,false,1,spot); e.x=spot.x; e.y=spot.y; return [spot.x, spot.y, walkable(spot.x,spot.y)]; })()"))
        await asyncio.sleep(2)
        print('   bird moved to', await A.evaluate("[...enemies.values()].filter(e=>e.sc==='skyT').map(e=>[Math.round(e.x),Math.round(e.y)])"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
