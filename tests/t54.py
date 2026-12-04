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
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        A = await ctx.new_page(); await A.add_init_script(AUTO); A.on('pageerror', lambda e: errs.append(str(e)))
        await A.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        await A.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        await A.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(1)
        await A.evaluate("localStorage.clear(); localStorage.setItem('dotwalk_story_new_v1', JSON.stringify({v:2,cleared:1|2|4|16,talked:true}))")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-story').click()"); await asyncio.sleep(2)
        await A.evaluate(CLOSE); await A.evaluate("goTo('k0','castle2')"); await asyncio.sleep(2); await A.evaluate(CLOSE)
        lab = "[me.relic, $('swap').querySelector('.sw-v').textContent, $('swap').querySelector('.sw-k').textContent]"
        print('start', await A.evaluate(lab), 'hidden', await A.evaluate("$('swap').hidden"))
        # a single tap = the next one right away
        sw = await A.evaluate("(r=>({x:r.x+r.width/2, y:r.y+r.height/2}))($('swap').getBoundingClientRect())")
        await A.touchscreen.tap(sw['x'], sw['y']); await asyncio.sleep(.3)
        print('after 1 tap', await A.evaluate(lab), await A.evaluate("$('play-msg').textContent"))
        # two fingers: one holds the stick (dragging left) while the other taps the treasure button
        cdp = await ctx.new_cdp_session(A)
        x0, y0 = 120, 450
        async def touch(typ, pts): await cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': pts})
        await touch('touchStart', [{'x': x0, 'y': y0, 'id': 1}])
        for i in range(1, 8): await touch('touchMove', [{'x': x0 - i * 8, 'y': y0, 'id': 1}]); await asyncio.sleep(.03)
        await asyncio.sleep(.4)
        await A.evaluate("window.__pe=[]; for (const t of ['pointerdown','pointerup','pointercancel']) $('swap').addEventListener(t, e => __pe.push(t+':'+e.pointerId))")
        p0 = await A.evaluate("[Math.round(me.x), !!stick]")
        r0 = await A.evaluate(lab)
        for k in range(3):   # tap the button three times while still moving
            await touch('touchStart', [{'x': x0 - 56, 'y': y0, 'id': 1}, {'x': sw['x'], 'y': sw['y'], 'id': 2 + k}]); await asyncio.sleep(.08)
            await touch('touchMove', [{'x': x0 - 56, 'y': y0, 'id': 1}]); await asyncio.sleep(.25)   # finger 2 lifted, finger 1 stays
            print(' moving + tap', k + 1, await A.evaluate(lab), 'moving', await A.evaluate("!!stick"))
        await asyncio.sleep(.3)
        p1 = await A.evaluate("[Math.round(me.x), !!stick]")
        await touch('touchEnd', [])
        print('button events', await A.evaluate('__pe'))
        print('moved while swapping', p0, '->', p1, 'from', r0)
        await A.screenshot(path=OUT+'/swap_btn.png', clip={'x': 150, 'y': 600, 'width': 240, 'height': 244})
        # Q key on PC
        await A.keyboard.press('KeyQ'); await asyncio.sleep(.2); print('Q', await A.evaluate(lab))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
