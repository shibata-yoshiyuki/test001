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
async def nodlg(pg): await pg.evaluate("dlgQueue=[]; for(let i=0;i<6&&dlgOpen;i++) nextLine();")
async def talk_info(A, key):
    await A.evaluate(f"const n=NPCS.find(n=>n.info==='{key}'); me.x=n.x+14; me.y=n.y+4"); await asyncio.sleep(.3)
    await A.keyboard.press('Space'); await asyncio.sleep(.3)
    for i in range(5): await A.evaluate("nextLine(); nextLine();"); await asyncio.sleep(.15)
    await asyncio.sleep(.3)
async def boss(A, sc, name):
    await A.evaluate(f"goTo('{sc}','x')"); await asyncio.sleep(5); await nodlg(A)
    await A.evaluate("stats.get(1).invUntil=performance.now()+1e9; const e=[...enemies.values()].find(e=>e.boss); if(e){me.x=e.x; me.y=e.y+60}"); await asyncio.sleep(6)
    info = await A.evaluate("[...enemies.values()].filter(e=>e.sc===curScene).map(e=>ENEMY_TYPES[e.type].key+(e.boss?'(B)':'')+':'+Math.round(e.hp)+'/'+e.maxHp+':p'+(e.pat||0)).join(' ')")
    fx = await A.evaluate("[...new Set(bossFx.map(b=>b.k))].join()")
    await A.screenshot(path=f'{OUT}/r_{sc}.png')
    print(name, info, '| fx:', fx)
async def killall(A):
    for i in range(40):
        if await A.evaluate("areaOf(curScene).phase")=='done': break
        await A.evaluate("for (const e of [...enemies.values()]) withMap(e.sc,()=>hitEnemy(e,1,999,'',true))"); await asyncio.sleep(.4)
    await asyncio.sleep(1); await nodlg(A)
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1000,'height':700}); errs=[]
        A = await mk(ctx, errs, 'A')
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1,talked:true,weapons:[],chests:[],hearts:0,info:[]}))")
        Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(1.5)
        # ---- wind
        await A.evaluate("goTo('wv','k0')"); await asyncio.sleep(.6); await nodlg(A)
        await talk_info(A,'wind'); print('wind info A/B', await A.evaluate("infoKnown('wind')"), await Bp.evaluate("infoKnown('wind')"))
        await A.evaluate("const e=EXITS.find(e=>e.hid); me.x=e.ent.x; me.y=e.ent.y+40"); await A.keyboard.down('ArrowUp'); await asyncio.sleep(2.5); await A.keyboard.up('ArrowUp')
        print('in', await A.evaluate("curScene")); await nodlg(A)
        await A.evaluate("stats.get(1).invUntil=performance.now()+1e9")
        for i in range(8):
            w = await A.evaluate("windNow()")
            if w['on']: break
            await asyncio.sleep(.5)
        x0 = await A.evaluate("[me.x,me.y,JSON.stringify(windNow())]"); await asyncio.sleep(1); x1 = await A.evaluate("[me.x,me.y]")
        print('wind drift', x0, x1)
        await A.screenshot(path=OUT+'/r_wd.png')
        await boss(A,'wdb','roc'); await killall(A)
        print('after roc', await A.evaluate("[save.cleared, me.relic, ownedRelics().join()]"), 'B', await Bp.evaluate("[save.cleared, ownedRelics().join()]"))
        # charged katana with wind → blade
        await A.evaluate("goTo('wd','wv')"); await asyncio.sleep(1); await nodlg(A)
        await A.keyboard.down('Space'); await asyncio.sleep(1); await A.keyboard.up('Space'); await asyncio.sleep(.1)
        print('wind blade shots', await A.evaluate("[...shots.values()].filter(s=>s.w==='windblade').map(s=>s.ch+':'+s.dmg+':'+Math.round(s.rng)).join()"))
        # ---- thunder
        await A.evaluate("goTo('tv','k0')"); await asyncio.sleep(.6); await nodlg(A)
        print('tower', await A.evaluate("DOORS.map(d=>d.name+':'+d.to).join()"))
        await A.screenshot(path=OUT+'/r_tv_before.png')
        await talk_info(A,'thunder')
        await A.evaluate("const d=DOORS[0]; me.x=d.x; me.y=d.y+16"); await asyncio.sleep(.3)
        print('label', await A.evaluate("$('atk-name').textContent"))
        await A.screenshot(path=OUT+'/r_tv_after.png')
        await A.keyboard.press('Space'); await asyncio.sleep(.3)
        for i in range(4): await A.evaluate("nextLine(); nextLine();"); await asyncio.sleep(.2)
        await asyncio.sleep(.5); print('down the tower', await A.evaluate("curScene"))
        await A.evaluate("stats.get(1).invUntil=performance.now()+1e9"); await asyncio.sleep(5)
        print('td', await A.evaluate("[(areaOf('td').panels||[]).length, [...new Set(bossFx.map(b=>b.k))].join(), [...enemies.values()].filter(e=>e.sc==='td').map(e=>ENEMY_TYPES[e.type].key).join()]"))
        await A.screenshot(path=OUT+'/r_td.png')
        await boss(A,'tdb','golem'); await killall(A)
        # charged with thunder
        await A.evaluate("goTo('td','tv')"); await asyncio.sleep(4); await nodlg(A)
        await A.evaluate("setRelic('thunder'); stats.get(1).invUntil=performance.now()+1e9")
        e0 = await A.evaluate("[...enemies.values()].filter(e=>e.sc==='td').map(e=>{ me.x=e.x-30; me.y=e.y; return e.hp; }).slice(0,1)")
        await A.keyboard.down('Space'); await asyncio.sleep(1); await A.keyboard.up('Space'); await asyncio.sleep(.2)
        print('zap', await A.evaluate("bossFx.some(b=>b.k==='zapring')"), 'ko', await A.evaluate("stats.get(1).ko"))
        # ---- water
        await A.evaluate("goTo('av','k0')"); await asyncio.sleep(.6); await nodlg(A)
        await A.evaluate("const e=EXITS.find(e=>e.hid); me.x=e.ent.x; me.y=e.ent.y+60"); await asyncio.sleep(.4)
        await A.screenshot(path=OUT+'/r_av_before.png')
        await talk_info(A,'water')
        await A.evaluate("const e=EXITS.find(e=>e.hid); me.x=e.ent.x; me.y=e.ent.y+50"); await asyncio.sleep(.4)
        await A.screenshot(path=OUT+'/r_av_after.png')
        await A.keyboard.down('ArrowUp'); await asyncio.sleep(2.5); await A.keyboard.up('ArrowUp'); await nodlg(A)
        print('in', await A.evaluate("curScene"))
        await A.evaluate("stats.get(1).invUntil=performance.now()+1e9; const y=FLOW.findIndex(d=>d); me.y=y*TILE+10; for(let x=10;x<MAP_W-10;x++){ if(canStand(x*TILE,me.y)){ me.x=x*TILE+8; break; } }")
        f0 = await A.evaluate("[Math.round(me.x), FLOW[Math.floor(me.y/TILE)]]"); await asyncio.sleep(1); f1 = await A.evaluate("Math.round(me.x)")
        print('flow drift', f0, f1)
        await A.screenshot(path=OUT+'/r_ad.png')
        await boss(A,'adb','aqua')
        await A.evaluate("const e=[...enemies.values()].find(e=>e.boss); withMap(e.sc,()=>hitEnemy(e,1,e.maxHp*.5,'',true))"); await asyncio.sleep(3)
        print('aqua split/heal', await A.evaluate("[...enemies.values()].filter(e=>e.sc==='adb').map(e=>ENEMY_TYPES[e.type].key+(e.boss?'(B)':'')+':'+e.hp).join(' ')"))
        await A.screenshot(path=OUT+'/r_adb2.png')
        await killall(A)
        print('all', await A.evaluate("[save.cleared, relicCount(save.cleared), ownedRelics().join(), kingLines(save.cleared)[0].t]"), 'B', await Bp.evaluate("[save.cleared, ownedRelics().join()]"))
        # water heal
        await A.evaluate("goTo('ad','av')"); await asyncio.sleep(1); await nodlg(A)
        await A.evaluate("setRelic('water'); stats.get(1).life=1"); await asyncio.sleep(.3)
        await A.keyboard.down('Space'); await asyncio.sleep(1); await A.keyboard.up('Space'); await asyncio.sleep(.3)
        print('water heal life', await A.evaluate("stats.get(1).life"))
        print('lobby', await A.evaluate("endRoom(''); $('story-save').textContent"))
        print('errors', errs)
        await b.close()
    srv.kill()
asyncio.run(main())
