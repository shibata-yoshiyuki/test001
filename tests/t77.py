import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t77: the battle's items (picked up = works at once)
#  - 守りのお守り: one hit is blocked / 力の実: +1 damage / 透明マント: the others hardly see you, attacking ends it
#  - 鉄の靴: no wind / stream, no trap damage / ハートのかけら: life max +1 for the game, one each / 光るランタン: wider light (雷の遺跡 only)
#  - the effects (not the heart) end when you go down; the chips over the attack button show the seconds left
#  - which items can appear: 鉄の靴 not on 草原の島, ランタン only on 雷の遺跡, a heart piece only while someone has none
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5); return pg
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 600})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        B = await mk(ctx, errs, 'B')
        await A.evaluate("pickChar(0)")
        await A.evaluate("sessionStorage.setItem('dotwalk_debug', JSON.stringify({ pvpIsle: 'ruin', pvpShape: 'big' }))")
        await A.evaluate("$('create').click()"); await asyncio.sleep(1.4)
        code = await A.evaluate("roomCode")
        await B.evaluate(f"pickChar(3); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(1.8)
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2.5)
        check(await A.evaluate("isleKind") == 'ruin' and await B.evaluate("screen") == 'play', 'a battle on 雷の遺跡')
        # keep the mobs and the traps out of the way, and no invincibility from the start
        QUIET = "pvp.nextMob = pvp.nextBig = 1e15; enemies.clear(); stepIsleTraps = () => {}; for (const st of stats.values()) { st.invUntil = 0; st.spawnProt = false; } 0"
        await A.evaluate(QUIET)
        GIVE = "(w) => { withMap('island', () => { for (const pk of [...pickups.values()]) if (ITEMS[pk.w]) pickups.delete(pk.id); const o = otherBySlot(2); spawnPickup(w, o.x, o.y); }); return 0; }"
        async def give(w):
            await A.evaluate("for (const st of stats.values()) { st.invUntil = 0; } nextItemSpawn = 1e15; 0")
            await A.evaluate(GIVE, w); await asyncio.sleep(.7)
        # 守りのお守り
        await give('amulet')
        check(await B.evaluate("me.sd") == 1 and 'お守り' in await B.evaluate("$('play-msg').textContent + $('buffs').textContent"), 'amulet: a shield, and the chip shows')
        lf = await A.evaluate("stats.get(2).life")
        r = await A.evaluate("damagePlayer(2, 0, 1, 1, '', performance.now(), false, 1)")
        check(r is False and await A.evaluate("stats.get(2).life") == lf and await A.evaluate("stats.get(2).shieldUntil") == 0, 'amulet: one hit blocked, then gone')
        # 力の実
        await give('power')
        check(await B.evaluate("(me.bu.pw || 0) > performance.now()") and '力' in await B.evaluate("$('buffs').textContent"), 'power: works on the guest, chip with seconds')
        print('chips:', await B.evaluate("$('buffs').textContent"))
        check(await A.evaluate("pvpDmg('', 2)") == 2 and await A.evaluate("pvpDmg('fire', 2)") == 3 and await A.evaluate("pvpDmg('', 1)") == 1, 'power: +1 damage for its owner only')
        hl = await A.evaluate("stats.get(1).life")
        await A.evaluate("stats.get(1).invUntil = 0; damagePlayer(1, 0, 1, 2, '', performance.now(), false, pvpDmg('', 2)); 0")
        check(await A.evaluate("stats.get(1).life") == hl - 2, 'power: the host takes 2 from one hit')
        # 透明マント
        await give('cloak'); await asyncio.sleep(.3)
        check(await A.evaluate("(otherBySlot(2).ck | 0) > 0"), 'cloak: the host knows the guest is hidden')
        await A.evaluate("const o = otherBySlot(2); me.x = o.dx + 30; me.y = o.dy; 0"); await asyncio.sleep(.4)
        await A.screenshot(path=f'{OUT}/t77_cloak_host_view.png'); await B.screenshot(path=f'{OUT}/t77_cloak_guest_view.png')
        await B.evaluate("me.lastShot = -1e9; fire(1, 0, false); 0"); await asyncio.sleep(.6)
        check(await A.evaluate("stats.get(2).cloakUntil") == 0 and await B.evaluate("(me.bu.ck || 0) <= performance.now()"), 'cloak: attacking ends it')
        # 鉄の靴
        await give('iron')
        check(await A.evaluate("ironOn(2, performance.now())") and await B.evaluate("(me.bu.ir || 0) > performance.now()"), 'iron boots: on')
        lf = await A.evaluate("stats.get(2).life")
        await A.evaluate("withMap('island', () => { const o = otherBySlot(2), Q = { panels: [{ x: o.x, y: o.y - 4, t: performance.now() - 1 }], nextPanel: 1e15 }; stepPanels(Q, performance.now()); const V = { vents: [{ x: o.x, y: o.y, t: performance.now() - 1 }], nextVent: 1e15 }; stepVents(V, performance.now()); }); 0")
        check(await A.evaluate("stats.get(2).life") == lf, 'iron boots: the traps do not hurt')
        await A.evaluate("const s1 = stats.get(1); s1.down = false; s1.life = 3; s1.invUntil = 0; withMap('island', () => { const Q = { panels: [{ x: me.x, y: me.y - 4, t: performance.now() - 1 }], nextPanel: 1e15 }; stepPanels(Q, performance.now()); }); 0")
        check(await A.evaluate("stats.get(1).life") == 2, '(the same floor lightning does hurt the host, who has no boots)')
        # 光るランタン
        await give('lantern')
        check(await B.evaluate("(me.bu.lt || 0) > performance.now()"), 'lantern: on')
        await asyncio.sleep(.3); await B.screenshot(path=f'{OUT}/t77_lantern.png')
        # ハートのかけら
        lm0 = await A.evaluate("stats.get(2).lm")
        await give('hpiece')
        check(await A.evaluate("stats.get(2).lm") == lm0 + 1 and await B.evaluate("me.lm") == lm0 + 1, f'heart piece: life max {lm0} -> {lm0 + 1}')
        await A.evaluate(GIVE, 'hpiece'); await asyncio.sleep(.7)
        check(await A.evaluate("[...pickups.values()].some(p => p.w === 'hpiece')"), 'heart piece: a second one is left on the ground')
        # going down ends the effects (the heart stays)
        await give('power')
        await A.evaluate("const st = stats.get(2); st.life = 1; st.invUntil = 0; st.shieldUntil = 0; damagePlayer(2, 0, 1, 1, '', performance.now(), false, 1); 0")
        check(await A.evaluate("stats.get(2).down") and await A.evaluate("stats.get(2).powUntil") == 0 and await A.evaluate("stats.get(2).ironUntil") == 0, 'down: the effects end')
        await asyncio.sleep(3.6)
        check(not await A.evaluate("stats.get(2).down") and await A.evaluate("stats.get(2).life") == lm0 + 1, 'back again with the extra heart')
        check(await B.evaluate("$('buffs').hidden"), 'no chips after coming back')
        # which items can appear
        pool = await A.evaluate("pvpItemPool()"); print('ruin pool', pool)
        check('lantern' in pool and 'iron' in pool and 'hpiece' in pool, 'ruin: lantern and iron boots can appear (and a heart piece: the host has none)')
        await A.evaluate("withMap('island', () => { for (const pk of [...pickups.values()]) pickups.delete(pk.id); }); isleKind = 'grass'; for (const st of stats.values()) st.heartP = true; 0")
        pool = await A.evaluate("pvpItemPool()"); print('grass pool', pool)
        check('lantern' not in pool and 'iron' not in pool and 'hpiece' not in pool, 'grass: no lantern, no iron boots; everyone has a heart piece: no more')
        await A.evaluate("isleKind = 'lava'; 0")
        pool = await A.evaluate("pvpItemPool()")
        check('iron' in pool and 'lantern' not in pool, 'lava: iron boots yes, lantern no')
        ks = await A.evaluate("(() => { const s = new Set(); for (let i = 0; i < 400; i++) s.add(pickPvpItem()); return [...s].sort(); })()")
        print('picked', ks)
        check(set(ks) == set(pool), 'all of them do come up')
        await A.evaluate("isleKind = 'ruin'; 0")
        # the pictures load
        check(await A.evaluate("['amulet','power','cloak','iron','hpiece','lantern'].every(k => ITEM_IMGS[k].complete && ITEM_IMGS[k].naturalWidth === 16)"), 'the six pictures load')
        # the item spawning on the island (every 12s, up to 3)
        await A.evaluate("withMap('island', () => { for (const pk of [...pickups.values()]) pickups.delete(pk.id); }); for (let i = 0; i < 5; i++) { nextItemSpawn = 0; withMap('island', () => stepPickups(performance.now())); } 0")
        n = await A.evaluate("[...pickups.values()].filter(p => ITEMS[p.w]).length"); print('on the ground', n)
        check(n == 3, 'up to 3 items on the island')
        await asyncio.sleep(.5)
        check(await B.evaluate("[...pickups.values()].filter(p => ITEMS[p.w]).length") == 3, 'the guest sees them too')
        print('errors', errs)
        check(not errs, 'the pages ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
