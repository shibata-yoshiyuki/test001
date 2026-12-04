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
KILL = "(()=>{ for (const e of [...enemies.values()]) if (e.sc===coopSc && !e.under) hitEnemy(e, 1, 999, '', true); return enemies.size; })()"
async def main():
    srv = subprocess.Popen([sys.executable,'-m','http.server',PORT],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs=[]; ctx = await b.new_context(viewport={'width':760,'height':560})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await A.evaluate("document.querySelector('#pick-0').click(); document.querySelector('#create-coop').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B')
        await B.evaluate(f"document.querySelector('#pick-5').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        print('scenes', await A.evaluate("[mode, coopSc, curScene]"), await B.evaluate("[mode, coopSc, curScene]"))
        await asyncio.sleep(4)
        print('floor1', await A.evaluate("[areaOf(coopSc).phase, areaOf(coopSc).floor, enemies.size]"), '| B chip', await B.evaluate("$('mode-chip').textContent"))
        await A.evaluate("DEBUG.god=true")
        for i in range(40):
            await A.evaluate(KILL); await asyncio.sleep(.4)
            if await A.evaluate("areaOf(coopSc).floor") >= 2: break
        print('after floor1', await A.evaluate("[areaOf(coopSc).phase, areaOf(coopSc).floor]"), 'best A/B', await A.evaluate("coopBest()"), await B.evaluate("coopBest()"), 'story tower untouched', await A.evaluate("JSON.stringify(save.tower||{})"))
        # floor 3: the first boss
        await A.evaluate("(()=>{ const A=areaOf(coopSc); clearPlace(coopSc); A.floor=3; A.phase='intro'; A.until=0; })()"); await asyncio.sleep(1.5)
        print('floor3 boss', await A.evaluate("(()=>{ const e=[...enemies.values()].find(e=>e.boss); return e ? [ENEMY_TYPES[e.type].key, e.maxHp, e.haste] : null })()"), '| B chip', await B.evaluate("$('mode-chip').textContent"))
        await A.evaluate("(()=>{ const e=[...enemies.values()].find(e=>e.boss); hitEnemy(e, 1, 999, '', true); })()"); await asyncio.sleep(1)
        rel = await A.evaluate("[...pickups.values()].filter(p=>String(p.w).startsWith('relic_')).map(p=>[p.w, Math.round(p.x), Math.round(p.y), canStand(p.x,p.y)])")
        print('relics dropped', rel)
        print('B sees pickups', await B.evaluate("[...pickups.values()].map(p=>p.w)"))
        # B walks onto the first relic, A onto the second
        await B.evaluate(f"me.x={rel[0][1]}; me.y={rel[0][2]}"); await A.evaluate(f"me.x={rel[1][1]}; me.y={rel[1][2]}"); await asyncio.sleep(1.2)
        print('A prel', await A.evaluate("[...(stats.get(1).prel||[])]"), 'B prel host', await A.evaluate("[...(stats.get(2).prel||[])]"), 'B me', await B.evaluate("[ownedRelics(), me.relic, $('swap').hidden]"))
        # B can't pick a second copy of what it has
        k0 = rel[0][0]
        await A.evaluate(f"(()=>{{ const p=alivePlayers().find(q=>q.slot===2); dropAt('{k0}', p.x+30, p.y); }})()"); await asyncio.sleep(.4)
        await B.evaluate(f"(()=>{{ const pk=[...pickups.values()].find(p=>p.w==='{k0}'); if (pk) {{ me.x=pk.x; me.y=pk.y; }} }})()"); await asyncio.sleep(1)
        print('duplicate left on ground', await A.evaluate(f"[...pickups.values()].filter(p=>p.w==='{k0}').length"))
        # combo: both charge next to each other
        r1, r2 = (await A.evaluate("[...stats.get(1).prel][0]")), (await A.evaluate("[...stats.get(2).prel][0]"))
        await A.evaluate("window.__combo=[]; const _dc=doCombo; doCombo=(k,...a)=>{ window.__combo.push(k); return _dc(k,...a); }")
        await A.evaluate(f"(()=>{{ const s1=stats.get(1), s2=stats.get(2); s1.relic='{r1}'; s2.relic='{r2}'; const p=alivePlayers().find(q=>q.slot===1); const o=[...others.values()][0]; o.x=p.x+20; o.y=p.y; s1.lastAtk=0; s2.lastAtk=0; s1.lastCh=0; s2.lastCh=0;\n performAttack({{id:'c1', slot:1, w:'', x:p.x, y:p.y, ax:1, ay:0, ch:'{r1}'}}); performAttack({{id:'c2', slot:2, w:'', x:p.x+20, y:p.y, ax:1, ay:0, ch:'{r2}'}}); }})()")
        await asyncio.sleep(.3)
        print('combo', await A.evaluate("window.__combo"))
        await B.bring_to_front(); await asyncio.sleep(.5); await B.screenshot(path=OUT+'/t61_relic.png')
        # wipe-out: everyone down -> over -> back to 1F with no treasures
        await A.evaluate("DEBUG.god=false; for (const st of stats.values()) { st.down=true; st.life=0; st.downUntil=Infinity; }"); await asyncio.sleep(1)
        print('wipe', await A.evaluate("areaOf(coopSc).phase"), '| B chip', await B.evaluate("$('mode-chip').textContent"))
        await asyncio.sleep(7.5)
        print('restart', await A.evaluate("[areaOf(coopSc).phase, areaOf(coopSc).floor, [...stats.values()].map(s=>[s.down, s.prel ? s.prel.size : 0, s.ko])]"), 'B prel', await B.evaluate("[...me.prel]"), 'ground relics', await A.evaluate("[...pickups.values()].filter(p=>String(p.w).startsWith('relic_')).length"))
        # 15F: the last boss
        await A.evaluate("DEBUG.god=true; (()=>{ const A=areaOf(coopSc); clearPlace(coopSc); A.floor=15; A.phase='intro'; A.until=0; })()"); await asyncio.sleep(1.5)
        print('15F boss', await A.evaluate("(()=>{ const e=[...enemies.values()].find(e=>e.boss); return e ? [ENEMY_TYPES[e.type].key, e.maxHp, Math.round(e.haste*100)/100] : null })()"), '| B chip', await B.evaluate("$('mode-chip').textContent"))
        await B.bring_to_front(); await asyncio.sleep(2); await B.screenshot(path=OUT+'/t61_15f.png')
        await A.evaluate("(()=>{ const e=[...enemies.values()].find(e=>e.boss); e.shield=0; e.shields=2; hitEnemy(e, 1, 9999, '', true); })()"); await asyncio.sleep(1.5)
        print('win', await A.evaluate("[areaOf(coopSc).phase, areaOf(coopSc).result]"), 'no relic drop', await A.evaluate("[...pickups.values()].filter(p=>String(p.w).startsWith('relic_')).length"), 'best', await A.evaluate("coopBest()"), await B.evaluate("coopBest()"))
        print('B chip', await B.evaluate("$('mode-chip').textContent"), '| bgm', await B.evaluate("pickBgm()"))
        await B.screenshot(path=OUT+'/t61_win.png')
        await A.evaluate("endRoom('')"); await asyncio.sleep(.5)
        print('lobby', await A.evaluate("$('story-save').innerText"))
        print('errors', errs[:6], len(errs)); await b.close()
    srv.kill()
asyncio.run(main())
