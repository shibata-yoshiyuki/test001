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
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|2|16,talked:true,info:['fire','water']}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        await Bp.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1,talked:true}))")
        await Bp.evaluate(f"document.querySelector('#pick-3').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(2)
        await A.evaluate("goTo('fd','fv')"); await Bp.evaluate("goTo('fd','fv')"); await asyncio.sleep(1.5)
        await A.evaluate("for (const e of [...enemies.values()]) enemies.delete(e.id)")
        sw = await A.evaluate("SWITCHES.map(s=>[s.kind,s.relic,Math.round(s.x),Math.round(s.y)])"); print('switches', sw)
        ex = await A.evaluate("(()=>{const e=EXITS.find(e=>e.seal); return [e.x0,e.y0,e.x1,e.y1,e.ent]})()"); print('door', ex)
        # try walking through while closed
        await Bp.evaluate(f"me.x={ex[0]+8}; me.y={(ex[1]+ex[3])//2}"); await asyncio.sleep(.5)
        print('closed: guest scene', await Bp.evaluate("[curScene, $('play-msg').textContent]"))
        # stand next to the torch and use fire charge
        await A.evaluate(f"me.x={sw[0][2]}; me.y={ex[4]['y']}; setRelic('fire'); me.lastShot=0"); await asyncio.sleep(.3)
        print('dbg', await A.evaluate("[dlgOpen, me.relic, SC, curScene, stats.get(1).relic, hasRelic(stats.get(1),'fire'), performance.now()-stats.get(1).lastAtk, performance.now()-(stats.get(1).lastCh||0)]"))
        await A.evaluate("fireCharged()"); await asyncio.sleep(.5)
        print('dbg2', await A.evaluate("[SC, areaOf('fd').sw ? [...areaOf('fd').sw] : null, stats.get(1).lastCh]"))
        print('after fire', await A.evaluate("[...sealSw]"), await Bp.evaluate("[...sealSw, $('play-msg').textContent]"))
        await Bp.screenshot(path=OUT+'/seal1.png')
        await asyncio.sleep(1.2)
        await A.evaluate(f"me.x={sw[1][2]}; me.y={ex[4]['y']}; setRelic('water'); me.lastShot=0; stats.get(1).lastCh=0; stats.get(1).lastAtk=0"); await asyncio.sleep(.3)
        await A.evaluate("fireCharged()"); await asyncio.sleep(.6)
        print('after water', await A.evaluate("[[...sealSw], sealOpen(), $('banner').textContent]"))
        await Bp.evaluate(f"me.x={ex[0]-30}; me.y={(ex[1]+ex[3])//2}"); await asyncio.sleep(.4); await Bp.screenshot(path=OUT+'/seal2.png')
        await Bp.evaluate(f"me.x={ex[0]+8}; me.y={(ex[1]+ex[3])//2}"); await asyncio.sleep(1.5)
        print('guest scene', await Bp.evaluate("[curScene, REWARD && [REWARD.k, Math.round(REWARD.x), Math.round(REWARD.y)]]"))
        await asyncio.sleep(.5); await Bp.screenshot(path=OUT+'/seal3.png')
        lm0 = await A.evaluate("stats.get(2).lm")
        await Bp.evaluate("me.x=REWARD.x; me.y=REWARD.y"); await asyncio.sleep(1)
        print('claimed', await Bp.evaluate("[save.gear, $('banner').textContent, JSON.parse(localStorage.getItem('dotwalk_story_new_v1')).gear]"), 'lm', lm0, '->', await A.evaluate("stats.get(2).lm"), await Bp.evaluate("me.lm"))
        await Bp.screenshot(path=OUT+'/seal4.png')
        # shoes speed check
        await Bp.evaluate("save.gear.shoes = true")
        x0 = await Bp.evaluate("me.x"); await Bp.keyboard.down('ArrowLeft'); await asyncio.sleep(1); await Bp.keyboard.up('ArrowLeft'); x1 = await Bp.evaluate("me.x")
        print('moved with shoes', round(x0-x1))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
