import asyncio, subprocess, sys, json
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
FUZZ = """
(() => {
  const dirs=['up','down','left','right'], rel=['fire','wind','thunder','water','light','dark'];
  window.__fz = setInterval(() => {
    if (screen!=='play') return;
    if (dlgOpen) { dlgQueue=[]; for(let i=0;i<20&&dlgOpen;i++) nextLine(); }
    me.held.clear(); if (Math.random()<.8) me.held.add(dirs[Math.random()*4|0]);
    const r=Math.random();
    if (r<.35) fire(Math.random()*2-1, Math.random()*2-1);
    else if (r<.45) { try { const own=ownedRelics(); if(own.length){ setRelic(own[Math.random()*own.length|0]); me.lastShot=0; fireCharged(); } } catch(e){ window.__ferr=(window.__ferr||[]).concat(String(e)); } }
  }, 120);
})();
"""
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
CHECK = """(() => { const bad=[]; if(!isFinite(me.x)||!isFinite(me.y)) bad.push('me '+me.x+','+me.y);
  for (const e of enemies.values()) if(!isFinite(e.x)||!isFinite(e.y)||!isFinite(e.hp)) bad.push('enemy '+e.type+' '+e.x+','+e.y+' hp'+e.hp);
  for (const o of others.values()) if(!isFinite(o.x)||!isFinite(o.y)) bad.push('other');
  return [curScene||'', bad, me.life, me.down, enemies.size]; })()"""
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:255,talked:true,info:['fire','wind','thunder','water'],tower:{sky:2,under:2},combos:[],gear:{heart:true,shoes:true,map:true,book:true}}))")
        await A.evaluate("document.querySelector('#pick-3').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:0}))")
        await B.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(3)
        print('joined', await B.evaluate("[screen, me.slot]"))
        helper = "window.hasRelicLocal = k => (prog() & (1<<({fire:2,wind:3,thunder:4,water:5,light:7,dark:8}[k]-1))) !== 0;"
        for pg in (A,B): await pg.evaluate(helper)
        scenes = await A.evaluate("Object.keys(SCENES).filter(s=>s!=='island')")
        print('scenes', len(scenes))
        for pg in (A,B): await pg.evaluate(FUZZ)
        for sc in scenes:
            for pg in (A,B): await pg.evaluate(f"try {{ goTo('{sc}','k0') }} catch(e) {{ window.__ferr=(window.__ferr||[]).concat('goTo '+e) }}")
            await asyncio.sleep(4)
            ra = await A.evaluate(CHECK); rb = await B.evaluate(CHECK)
            if ra[1] or rb[1] or ra[0]!=sc: print(' ', sc, 'A', ra, 'B', rb)
        print('story fuzz done; ferr', await A.evaluate("window.__ferr||[]"), await B.evaluate("window.__ferr||[]"))
        print('errors so far', errs[:8])
        # coop + pvp
        for m in ['coop','pvp']:
            await B.evaluate("try{leaveRoom()}catch(e){}"); await A.evaluate("try{leaveRoom()}catch(e){}"); await asyncio.sleep(1.5)
            await A.goto('http://localhost:'+PORT+'/index.html'); await B.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
            await A.evaluate(f"document.querySelector('#pick-6').click(); document.querySelector('#{'create-coop' if m=='coop' else 'create'}').click()"); await asyncio.sleep(1.5)
            code = await A.evaluate("roomCode")
            await B.evaluate(f"document.querySelector('#pick-8').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(3)
            for pg in (A,B): await pg.evaluate("window.hasRelicLocal = k => mode==='pvp' ? hasRelic(stats.get(me.slot)||{prel:me.prel}, k) : false;")
            if m == 'coop': await A.evaluate("for (const [sl, st] of stats) { st.prel = new Set(Object.keys(RELICS)); const msg = { t: 'prel', slot: sl, rs: [...st.prel] }; if (!sendTo(sl, msg)) onPvpRelics(msg); }"); await asyncio.sleep(.5)
            for pg in (A,B): await pg.evaluate(FUZZ)
            for i in range(6):
                await asyncio.sleep(5)
                ra = await A.evaluate(CHECK); rb = await B.evaluate(CHECK)
                if ra[1] or rb[1]: print(' ', m, ra, rb)
            print(m, await A.evaluate("[mode, mode==='coop' ? coopSc + ' ' + areaOf(coopSc).floor + 'F ' + areaOf(coopSc).phase : game.phase, enemies.size, mode==='coop' ? window.__cc || 0 : 0]"), await B.evaluate("[screen, me.ko]"), 'ferr', await A.evaluate("window.__ferr||[]"), await B.evaluate("window.__ferr||[]"))
        print('errors', errs[:10], len(errs))
        await b.close()
    srv.terminate()
asyncio.run(main())
