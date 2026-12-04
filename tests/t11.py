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
async def nodlg(pg): await pg.evaluate("dlgQueue=[]; for(let i=0;i<8&&dlgOpen;i++) nextLine();")
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1000,'height':700}); errs=[]
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:31,talked:true,weapons:[],chests:[],hearts:0,info:['fire','wind','thunder','water']}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        print('king', await A.evaluate("kingLines(save.cleared).map(l=>l.t).join(' / ')"))
        await A.evaluate("goTo('k0','castle2')"); await asyncio.sleep(2); await nodlg(A)
        print('goal', await A.evaluate("[storyGoal(), nextHop(storyGoal()), !!guideTarget(), EXITS.filter(e=>e.to==='dc').length]"))
        data = await A.evaluate("world.toDataURL()"); open(OUT+'/k0_bridge.png','wb').write(base64.b64decode(data.split(',')[1]))
        # walk along the bridge from the shore
        await A.evaluate("const bx=EXITS.find(e=>e.to==='dc'); const by=Math.round(MAP_H*.16+2); let x=Math.round(MAP_W*.72); while(x>0 && !(land[by][x] && !bridgeOpen)) { if (canStand(x*TILE+8, by*TILE+12)) break; x--; } me.x=x*TILE+8; me.y=by*TILE+12;")
        await A.evaluate("$('run').checked=true"); await A.keyboard.down('ArrowRight'); await asyncio.sleep(2.6); await A.keyboard.up('ArrowRight')
        print('on bridge', await A.evaluate("[curScene, Math.round(me.x/TILE), Math.round(me.y/TILE)]"))
        await A.screenshot(path=OUT+'/m_bridge.png')
        await A.keyboard.down('ArrowUp'); await asyncio.sleep(1); await A.keyboard.up('ArrowUp')
        print('entered', await A.evaluate("curScene"))
        await asyncio.sleep(4); await nodlg(A)
        print('dc', await A.evaluate("[areaOf('dc').phase, [...enemies.values()].filter(e=>e.sc==='dc').map(e=>ENEMY_TYPES[e.type].key).join()]"))
        await A.screenshot(path=OUT+'/m_dc.png')
        # throne
        await A.evaluate("goTo('dcb','dc')"); await Bp.evaluate("goTo('dcb','dc')"); await asyncio.sleep(5.5); await nodlg(A); await nodlg(Bp)
        await A.evaluate("for (const st of stats.values()) st.invUntil=performance.now()+1e9")
        await asyncio.sleep(4)
        print('maou', await A.evaluate("[...enemies.values()].filter(e=>e.boss).map(e=>ENEMY_TYPES[e.type].key+':'+e.hp+'/'+e.maxHp+' pat'+e.pat).join()"))
        await A.screenshot(path=OUT+'/m_maou.png')
        await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); withMap(e.sc,()=>hitEnemy(e,1,e.maxHp*.52,'',true))"); await asyncio.sleep(.6)
        print('shield', await A.evaluate("[...enemies.values()].find(e=>e.boss).shield"), await Bp.evaluate("[...enemies.values()].find(e=>e.boss)?.shield"))
        hp = await A.evaluate("[...enemies.values()].find(e=>e.boss).hp")
        await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); withMap(e.sc,()=>hitEnemy(e,1,5,'',true))")
        print('normal hit blocked', hp, '->', await A.evaluate("[...enemies.values()].find(e=>e.boss).hp"))
        await A.screenshot(path=OUT+'/m_shield.png')
        # combo: A fire, B water, stand together near the boss, charge both
        await A.evaluate("setRelic('fire'); const e=[...enemies.values()].find(e=>e.boss); me.x=e.x-30; me.y=e.y+40; me.aimX=1; me.aimY=-1")
        await Bp.evaluate("setRelic('water');"); await asyncio.sleep(.3)
        ax, ay = await A.evaluate("[me.x, me.y]")
        await Bp.evaluate(f"me.x={ax}+20; me.y={ay}; me.aimX=1; me.aimY=-1"); await asyncio.sleep(.4)
        s0 = await A.evaluate("[...enemies.values()].find(e=>e.boss).shield")
        await A.evaluate("me.chargeAt = performance.now()-1000"); await Bp.evaluate("me.chargeAt = performance.now()-1000")
        await A.evaluate("fireCharged(); me.chargeAt=0"); await Bp.evaluate("fireCharged(); me.chargeAt=0"); await asyncio.sleep(.4)
        print('combo fx', await A.evaluate("bossFx.filter(b=>b.k==='combo').map(b=>b.c).join()"), await Bp.evaluate("$('banner').textContent"), 'shield', s0, '->', await A.evaluate("[...enemies.values()].find(e=>e.boss).shield"))
        await A.screenshot(path=OUT+'/m_combo.png')
        # break the barrier with charged hits
        for i in range(12):
            sh = await A.evaluate("[...enemies.values()].find(e=>e.boss).shield")
            if not sh: break
            await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); withMap(e.sc,()=>hitEnemy(e,1,1,'',true,'fire'))"); await asyncio.sleep(.45)
        await asyncio.sleep(.3)
        print('stun', await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); [e.shield, e.stunUntil>performance.now()]"), await Bp.evaluate("[...enemies.values()].find(e=>e.boss)?.stun"))
        await A.screenshot(path=OUT+'/m_stun.png')
        hp1 = await A.evaluate("[...enemies.values()].find(e=>e.boss).hp")
        await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); withMap(e.sc,()=>hitEnemy(e,1,2,'',true))")
        print('stunned dmg x1.5', hp1, '->', await A.evaluate("[...enemies.values()].find(e=>e.boss).hp"))
        # finish: kill all (second barrier at 20% too)
        for i in range(60):
            if await A.evaluate("areaOf('dcb').phase")=='done': break
            await A.evaluate("for (const e of [...enemies.values()]) withMap(e.sc,()=>hitEnemy(e,1,999,'',true,'combo'))"); await asyncio.sleep(.45)
        await asyncio.sleep(2); await nodlg(A)
        print('cleared', await A.evaluate("[areaOf('dcb').phase, save.cleared, storyPh, !!PORTAL]"), 'B', await Bp.evaluate("save.cleared"))
        await A.evaluate("me.x=PORTAL.x; me.y=PORTAL.y"); await asyncio.sleep(1)
        print('ending', await A.evaluate("[curScene, dlgOpen, $('dlg-text').textContent || dlgFull]"))
        await asyncio.sleep(1.5); await A.screenshot(path=OUT+'/m_ending.png')
        print('lobby', await A.evaluate("endRoom(''); $('story-save').textContent"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
