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
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); await pg.add_init_script(AUTO); pg.on('pageerror', lambda e: errs.append(tag+':'+str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:'+PORT+'/index.html'); await asyncio.sleep(.8); return pg
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':760,'height':560})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate(f"document.querySelector('#pick-0').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        await A.evaluate("window.__n=0; const _pa=performAttack; performAttack=function(a,f){ const st=stats.get(a.slot), before=st&&st.lastAtk; const r=_pa(a,f); if (a.slot===2 && st && st.lastAtk!==before) window.__n++; return r; }; 0")
        await A.evaluate("setInterval(()=>{ for (const st of stats.values()) st.invUntil = performance.now()+5000; }, 200); 0")
        async def hold(sec):
            await A.evaluate("window.__n=0")
            await B.bring_to_front(); await B.keyboard.down('Space'); await asyncio.sleep(sec); await B.keyboard.up('Space'); await asyncio.sleep(.4)
            return await A.evaluate("window.__n")
        n1 = await hold(3)
        # B drinks a melon soda (put next to it)
        await A.evaluate("(()=>{ const o=[...others.values()][0]; spawnPickup('drink', o.x, o.y); })()"); await asyncio.sleep(1)
        print('B fast left', await B.evaluate("Math.round((me.fastUntil-performance.now())/1000)"), 'host', await A.evaluate("Math.round((stats.get(2).fastUntil-performance.now())/1000)"))
        print('button', await B.evaluate("[$('atk-ammo').textContent, $('atk').classList.contains('fast')]"))
        await B.screenshot(path=OUT+'/t62_btn.png', clip={'x':560,'y':380,'width':200,'height':180})
        n2 = await hold(3)
        print('attacks in 3s (knife): normal', n1, ' soda', n2, ' ratio', round(n2/max(1,n1),2))
        await asyncio.sleep(8)
        print('after', await B.evaluate("[$('atk-ammo').textContent, $('atk').classList.contains('fast')]"), await B.evaluate("ITEMS.drink.text"))
        print('errors', errs[:6], len(errs)); await b.close()
    srv.kill()
asyncio.run(main())
