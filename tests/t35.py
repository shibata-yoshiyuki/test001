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
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
SETUP = """(() => { for (const e of [...enemies.values()]) enemies.delete(e.id);
  const out=[]; for (let i=0;i<6;i++){ const at=standableNear(me.x+Math.cos(i)*60, me.y+Math.sin(i)*40, 30)||{x:me.x+40,y:me.y}; spawnEnemy(2, 3, false, 0, at); }
  return [...enemies.values()].filter(e=>e.sc===curScene).length; })()"""
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(2)
        await A.evaluate("goTo('fd','fv')"); await Bp.evaluate("goTo('fd','fv')"); await asyncio.sleep(2)
        await Bp.evaluate("me.x = (await0 = 0, 0) || me.x")
        for key in [] and ['fire+light','light+wind','light+thunder','light+water','dark+fire','dark+wind','dark+thunder','dark+water','dark+light']:
            n = await A.evaluate(SETUP)
            pre = await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene).map(e=>e.hp)")
            if key=='light+water': await A.evaluate("const st=stats.get(2); st.down=true; st.downUntil=performance.now()+60000; stats.get(1).life=1")
            await A.evaluate(f"withMap(curScene, () => doCombo('{key}', me.x, me.y, me.slot, performance.now()))"); await asyncio.sleep(.3)
            info = await A.evaluate("""[[...enemies.values()].filter(e=>e.sc===curScene).map(e=>[e.hp, e.burnUntil>performance.now()?'burn':'', e.pullUntil>performance.now()?'pull':'', e.weakUntil>performance.now()?'weak':'']), stats.get(1).buffUntil>performance.now(), stats.get(1).life, stats.get(2).down, [...shots.values()].filter(s=>s.w==='lightblade').length, $('banner').textContent]""")
            bshots = await Bp.evaluate("[...shots.values()].filter(s=>s.w==='lightblade').length")
            print(key, 'pre', pre[:3], '->', info, 'guestBlades', bshots)
            if key in ('light+thunder','dark+wind','dark+fire','light+wind'): await asyncio.sleep(.2 if key!='dark+fire' else 1.6); await Bp.screenshot(path=f'{OUT}/c_{key}.png')
            if key=='dark+fire': print('  after burn', await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene).map(e=>e.hp)"))
            if key=='dark+wind':
                await asyncio.sleep(1.8); print('  dist after pull', await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene).map(e=>Math.round(Math.hypot(e.x-me.x,e.y-me.y)))"))
            await asyncio.sleep(.5)
        # barrier test with 黄昏
        await A.evaluate("for (const e of [...enemies.values()]) enemies.delete(e.id); spawnEnemy(16, 1, true, 0, standableNear(me.x+50, me.y, 40)); const e=[...enemies.values()].find(e=>e.boss); e.x=me.x+40; e.y=me.y; e.shield=3; e.hp=200;")
        await A.evaluate("withMap(curScene, () => doCombo('dark+light', me.x, me.y, me.slot, performance.now()))")
        print('boss', await A.evaluate("(()=>{const e=[...enemies.values()].find(e=>e.boss); return [e.shield, e.hp, e.stunUntil>performance.now(), e.maxHp]})()"))
        await asyncio.sleep(.3); await Bp.screenshot(path=OUT+'/c_dusk.png')
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
