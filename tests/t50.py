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
REC = "window.__s=[]; const _sfx=sfx; sfx=n=>{ window.__s.push(n); _sfx(n); };"
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    pg.on('console', lambda m: errs.append(tag+' console:'+m.text) if m.type=='error' and 'favicon' not in m.text else None)
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox','--autoplay-policy=user-gesture-required'])
        errs=[]; ctx = await b.new_context(viewport={'width':1000,'height':700})
        A = await mk(ctx, errs, 'A')
        print('songs', await A.evaluate("Object.entries(SONG_DATA).map(([k,D])=>[k, D.m.length, D.b.length, D.m.filter(x=>x&&x.n===null).length + D.b.filter(x=>x&&x.n===null).length])"))
        print('before tap', await A.evaluate("[!!actx, bgmWant]"))
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|2|4|8,talked:true}))")
        await A.evaluate('pickChar(0)'); await A.click('#create-story'); await asyncio.sleep(2)
        await A.evaluate(REC); await A.evaluate("DEBUG.god=true")
        print('after tap', await A.evaluate("[actx && actx.state, bgmWant, bgmNow, $('snd').textContent]"))
        s0 = await A.evaluate("bgmStep"); await asyncio.sleep(1.5); print('music runs', s0, '->', await A.evaluate("bgmStep"))
        await A.evaluate(CLOSE)
        for sc, frm in [('k0','castle2'),('fv','k0'),('fd','fv'),('wv','k0')]:
            await A.evaluate(f"goTo('{sc}','{frm}')"); await asyncio.sleep(2.5); await A.evaluate(CLOSE)
            print(sc, await A.evaluate("[bgmWant, storyPh, enemies.size]"))
        # fight in the lava cave: attack, hit, get hit, pick up
        await A.evaluate("goTo('fd','fv')"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        await A.evaluate("__s.length=0; const e=spawnEnemy(0,1,false); e.x=me.x+20; e.y=me.y; e.hp=e.maxHp=50; me.aimX=1; me.aimY=0; me.lastShot=0; fire(1,0)"); await asyncio.sleep(.8)
        await A.evaluate("DEBUG.god=false; stats.get(1).invUntil=0; damagePlayer(1, 1, 0, 0, '', performance.now()); DEBUG.god=true"); await asyncio.sleep(.5)
        await A.evaluate("dropItem('food', me.x, me.y); me.x+=1"); await asyncio.sleep(1)
        await A.evaluate("say([{n:'a',t:'b'}])"); await asyncio.sleep(.3); await A.evaluate(CLOSE)
        await A.evaluate("me.chargeAt = performance.now() - 2000; atkHeld = true"); await asyncio.sleep(.3); await A.evaluate("atkHeld=false; me.chargeAt=0")
        await A.evaluate("onBossFx({k:'combo', x:me.x, y:me.y, c:'fire+wind', m:1})"); await asyncio.sleep(.2)
        await A.evaluate("onBossFx({k:'swon', x:me.x, y:me.y, c:'torch'}); onBossFx({k:'sealopen', x:me.x, y:me.y, c:'fdx'})"); await asyncio.sleep(.2)
        print('sfx', await A.evaluate("__s"))
        # the boss room
        await A.evaluate("localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|4|8,talked:true}))")
        await A.evaluate("save=loadSave(); stats.get(1).cleared=stats.get(1).own=save.cleared; goTo('fdb','fd')"); await asyncio.sleep(6); await A.evaluate(CLOSE)
        print('boss room', await A.evaluate("[bgmWant, $('bossbar').hidden, __s.includes('boss')]"))
        # sound button: あり -> 効果音だけ -> なし -> あり
        for i in range(3):
            await A.click('#snd'); await asyncio.sleep(.2)
            print(' snd', await A.evaluate("[$('snd').textContent, soundMode, +sfxBus.gain.value.toFixed(2), +bgmBus.gain.value.toFixed(2), localStorage.getItem('dotwalk_sound')]"))
        await asyncio.sleep(.3)
        print('gains after settle', await A.evaluate("[+sfxBus.gain.value.toFixed(2), +bgmBus.gain.value.toFixed(2)]"))
        # coop: battle music
        await A.evaluate("endRoom('')"); await asyncio.sleep(1)
        print('lobby', await A.evaluate("bgmWant"))
        await A.click('#create-coop'); await asyncio.sleep(2)
        print('coop', await A.evaluate("bgmWant"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
