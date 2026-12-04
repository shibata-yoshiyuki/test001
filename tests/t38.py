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
        A = await mk(ctx, errs, 'A'); Bp = await mk(ctx, errs, 'B')
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        await Bp.evaluate(f"document.querySelector('#pick-4').click(); $('code-in').value='{code}'; joinRoom()"); await asyncio.sleep(2)
        print('chip', await Bp.evaluate("$('mode-chip').textContent"), '| banner', await Bp.evaluate("$('banner').textContent"))
        await asyncio.sleep(6)
        print('mobs host', await A.evaluate("[...enemies.values()].map(e=>e.type)"), 'guest', await Bp.evaluate("[...enemies.values()].map(e=>e.type)"))
        # big monster now
        await A.evaluate("pvp.nextBig = 0"); await asyncio.sleep(.5)
        print('big', await A.evaluate("[...enemies.values()].filter(e=>ENEMY_TYPES[e.type].mid).map(e=>[e.type,e.hp,e.aggro])"), '| toastB', await Bp.evaluate("$('play-msg').textContent"))
        # host kills it
        await A.evaluate("withMap('island', () => { const e=[...enemies.values()].find(e=>ENEMY_TYPES[e.type].mid); hitEnemy(e, 1, 999, '', true, ''); })"); await asyncio.sleep(.5)
        rel = await A.evaluate("[...pickups.values()].filter(p=>String(p.w).startsWith('relic_')).map(p=>[p.w, Math.round(p.x), Math.round(p.y)])")
        print('relic on ground', rel, 'guest sees', await Bp.evaluate("[...pickups.values()].filter(p=>String(p.w).startsWith('relic_')).length"), 'hostKo', await A.evaluate("stats.get(1).ko"))
        await Bp.screenshot(path=OUT+'/pvp1.png')
        # guest walks onto relic
        await Bp.evaluate(f"me.x={rel[0][1]}; me.y={rel[0][2]}"); await asyncio.sleep(.8)
        print('guest relics', await Bp.evaluate("[ownedRelics(), me.relic, $('swap').hidden]"), 'host st', await A.evaluate("[[...(stats.get(2).prel||[])], stats.get(2).relic]"))
        await asyncio.sleep(.3); await Bp.screenshot(path=OUT+'/pvp2.png')
        # guest charged attack accepted?
        await Bp.evaluate("fireCharged()"); await asyncio.sleep(.4)
        print('charged ok', await A.evaluate("stats.get(2).lastCh > 0"))
        # host kills guest -> relic drops
        await A.evaluate("withMap('island', () => { const st=stats.get(2); st.invUntil=0; st.life=1; const t=playerTargets().find(q=>q.slot===2); damagePlayer(2, 1, 0, 1, '', performance.now(), true, 2); })"); await asyncio.sleep(.6)
        print('after KO: guest', await Bp.evaluate("[ownedRelics(), me.relic, me.down]"), 'ground', await A.evaluate("[...pickups.values()].filter(p=>String(p.w).startsWith('relic_')).length"), 'hostKo', await A.evaluate("stats.get(1).ko"), 'list', await Bp.evaluate("$('plist').textContent"))
        # win
        await asyncio.sleep(3.5)
        await A.evaluate("stats.get(1).ko = 4; withMap('island', () => { const st=stats.get(2); st.invUntil=0; st.life=1; damagePlayer(2, 1, 0, 1, '', performance.now(), true); })"); await asyncio.sleep(1)
        print('end A', await A.evaluate("[$('theend').hidden, $('te-title').textContent, $('te-roll').textContent]"), 'B', await Bp.evaluate("[$('theend').hidden, $('te-title').textContent]"))
        await Bp.screenshot(path=OUT+'/pvp_end.png')
        await asyncio.sleep(15.5)
        print('B screen', await Bp.evaluate("[screen, $('lobby-msg') ? $('lobby-msg').textContent : '']"), 'A', await A.evaluate("screen"))
        await asyncio.sleep(1)
        print('A screen', await A.evaluate("screen"))
        print('errors', errs); await b.close()
    srv.kill()
asyncio.run(main())
