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
OUT=OUT+'/shots'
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
        for (w,h) in [(375,667),(667,375)]:
            errs=[]; ctx = await b.new_context(viewport={'width':w,'height':h}, device_scale_factor=2, is_mobile=True, has_touch=True)
            A = await mk(ctx, errs, 'A')
            await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|8|16|32,talked:true,gear:{map:true,book:true}}))")
            await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(1.5)
            await A.evaluate("DEBUG.god=true; goTo('fdb','fd')"); await asyncio.sleep(6)
            await A.evaluate("dlgQueue=[]; for(let i=0;i<20&&dlgOpen;i++) nextLine(); toast('炎の魔人のまわりに火の玉が出た！ 離れて！')"); await asyncio.sleep(.4)
            r = await A.evaluate("(()=>{const b=$('bossbar').getBoundingClientRect(), t=$('play-msg').getBoundingClientRect(), top=document.querySelector('.hud-top').getBoundingClientRect(); return [$('bossbar').hidden, Math.round(top.bottom), Math.round(b.top), Math.round(b.bottom), Math.round(t.top)]})()")
            print(w, 'hud bottom / bossbar top,bottom / toast top', r)
            await A.screenshot(path=f'{OUT}/x{w}_boss.png')
            await A.evaluate("document.querySelector('#plist li').click()"); await asyncio.sleep(.3)
            print(w, 'folded', await A.evaluate("[ $('plist').classList.contains('fold'), $('plist').textContent ]"))
            await A.screenshot(path=f'{OUT}/x{w}_fold.png')
            await A.evaluate("document.querySelector('#plist li').click()")
            # pvp result
            await A.evaluate("endRoom('')"); await asyncio.sleep(1)
            await A.evaluate("document.querySelector('#create').click()"); await asyncio.sleep(1.5)
            await A.evaluate("stats.get(1).ko=5; pvpWin && pvpWin(1)"); await asyncio.sleep(1)
            await A.screenshot(path=f'{OUT}/x{w}_pvpend.png')
            print(w, 'errors', errs[:4])
            await ctx.close()
        await b.close()
    srv.terminate()
asyncio.run(main())
