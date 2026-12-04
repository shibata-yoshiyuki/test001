import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)                                  # the game (repository root)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')    # screenshots and other output
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

STUB=open(_os.path.join(HERE, 'stub_bc.js')).read()
AUTO = "setInterval(()=>{ try { if (screen==='wait' && isHost) startGame(); } catch(e){} }, 200)"
CLOSE = "dlgQueue=[]; for(let i=0;i<20&&dlgOpen;i++) nextLine();"
BOSS = "[...enemies.values()].find(e=>e.boss && e.sc==='skyT')"
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true,gear:{heart:true}}))")
        await A.evaluate('pickChar(3)'); await A.click('#create-story'); await asyncio.sleep(2); await A.evaluate(CLOSE)
        await A.evaluate("goTo('skyT','sky')"); await asyncio.sleep(1.2); await A.evaluate("(()=>{ const A=areaOf('skyT'); for (const e of [...enemies.values()]) if (e.sc==='skyT') enemies.delete(e.id); A.floor=3; A.phase='intro'; A.until=0; })()"); await asyncio.sleep(1.5); await A.evaluate(CLOSE)
        print('floor1 boss', await A.evaluate(f"(()=>{{const e={BOSS}; return [e.type, e.maxHp, BOSS_HP[e.type], e.haste, areaOf('skyT').rage, $('boss-rage').textContent]}})()"))
        # anger grows
        await A.evaluate("areaOf('skyT').rageNext = performance.now()"); await asyncio.sleep(.6)
        print('rage up', await A.evaluate(f"[areaOf('skyT').rage, {BOSS}.haste, $('boss-rage').textContent, $('play-msg').textContent]"))
        # stage 3: hits hurt 2
        await A.evaluate(f"setRage('skyT', areaOf('skyT'), {BOSS}, 3, performance.now()); DEBUG.god=false; stats.get(1).invUntil=0"); await asyncio.sleep(.5)
        l0 = await A.evaluate("stats.get(1).life")
        await A.evaluate("damagePlayer(1, 1, 0, 0, '', performance.now())"); await asyncio.sleep(.2)
        print('stage3 hit', l0, '->', await A.evaluate("stats.get(1).life"), await A.evaluate("$('bossbar').className"))
        await A.evaluate("stats.get(1).life = lifeMaxOf(stats.get(1)); syncFromStats()")
        # light: shield + 1.3x
        await A.evaluate("for (const e of [...enemies.values()]) if (!e.boss) enemies.delete(e.id); setRelic('light'); me.lastShot=0; stats.get(1).lastCh=0; fireCharged()"); await asyncio.sleep(.6)
        await A.screenshot(path=OUT+'/tower_shield.png')
        print('light', await A.evaluate("[stats.get(1).shieldUntil > performance.now(), stats.get(1).buffMul, me.sd, $('play-msg').textContent]"))
        await A.evaluate("stats.get(1).invUntil=0"); l0 = await A.evaluate("stats.get(1).life")
        await A.evaluate("damagePlayer(1, 1, 0, 0, '', performance.now())"); await asyncio.sleep(.3)
        print('shield blocks', l0, '->', await A.evaluate("stats.get(1).life"), await A.evaluate("[stats.get(1).shieldUntil, me.sd, $('play-msg').textContent]"))
        
        # dark on the boss: anger -1, then not again within 10 s
        r0 = await A.evaluate("areaOf('skyT').rage")
        await A.evaluate(f"(()=>{{ const e={BOSS}; hitEnemy(e, 1, 1, '', true, 'dark'); hitEnemy(e, 1, 1, '', true, 'dark'); }})()"); await asyncio.sleep(.3)
        print('dark', r0, '->', await A.evaluate("areaOf('skyT').rage"), await A.evaluate("$('play-msg').textContent"))
        # thunder: time bought
        await A.evaluate(f"(()=>{{ const A2=areaOf('skyT'); A2.rageNext = performance.now()+5000; window.__rn=A2.rageNext; calmRage({BOSS}, 'thunder', performance.now()); }})()")
        print('thunder +ms', await A.evaluate("Math.round(areaOf('skyT').rageNext - __rn)"))
        # twilight: back to 0
        await A.evaluate(f"setRage('skyT', areaOf('skyT'), {BOSS}, 4, performance.now()); calmRage({BOSS}, 'twilight', performance.now())"); await asyncio.sleep(.3)
        print('twilight', await A.evaluate(f"[areaOf('skyT').rage, {BOSS}.haste]"))
        # wind: enemy bullets around you blown away
        await A.evaluate(f"(()=>{{ const e={BOSS}; for (let i=0;i<6;i++) enemyShot({{x: me.x+30, y: me.y+10, boss:false}}, -1, 0, 5, 300); }})()")
        n0 = await A.evaluate("[...shots.values()].filter(s=>s.slot===0 && Math.hypot(s.x-me.x,s.y-me.y)<120).length")
        await A.evaluate("setRelic('wind'); me.lastShot=0; stats.get(1).lastCh=0; fireCharged()"); await asyncio.sleep(.3)
        print('wind bullets', n0, '->', await A.evaluate("[...shots.values()].filter(s=>s.slot===0 && Math.hypot(s.x-me.x,s.y-me.y)<120).length"))
        # the 10th floor: conquered
        await A.evaluate(f"areaOf('skyT').floor = 30; enemies.delete({BOSS}.id)"); await asyncio.sleep(1)
        print('top', await A.evaluate("[areaOf('skyT').phase, $('banner').textContent, save.tower.sky]"))
        await asyncio.sleep(9)
        print('after', await A.evaluate("[curScene, save.tower.sky, save.info.includes('light') || roomInfo.has('light'), $('play-msg').textContent]"))
        print('lobby chip', await A.evaluate("renderSaveInfo(); $('story-save').textContent"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
