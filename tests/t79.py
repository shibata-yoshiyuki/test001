import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')

# t79: the bugs found in the whole check of 2026-12-06
#  - battle: the heart piece stays when you leave to change character and come back (with another character: its lives + 1)
#  - co-op: a wipe while someone is away also empties what was kept for them (no old treasures / knock-outs when they come back)
#  - nothing talks after you left the room (a late timer); leaving resets the shield bubble and the revive gauge
#  - the small text under the attack button (atk-sub)
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.5); return pg
async def room(A, B, btn, bc=3):
    await A.evaluate(f"pickChar(0); $('{btn}').click()"); await asyncio.sleep(1.4)
    code = await A.evaluate("roomCode")
    await B.evaluate(f"pickChar({bc}); $('code-in').value='{code}'; $('join').click()"); await asyncio.sleep(1.8)
    await A.evaluate("$('wait-start').click()"); await asyncio.sleep(.2); await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2.5)
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    ferr = []
    def check(ok, what):
        print(('ok  ' if ok else 'BAD ') + what)
        if not ok: ferr.append(what)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        # --- battle: the heart piece across leaving and coming back ---
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 560})
        A = await mk(ctx, errs, 'A'); B = await mk(ctx, errs, 'B')
        await A.evaluate("localStorage.clear()")
        await A.evaluate("sessionStorage.setItem('dotwalk_debug', JSON.stringify({ pvpIsle: 'grass', pvpShape: 'big' }))")
        await room(A, B, 'create', 3)
        await A.evaluate("pvp.nextMob = pvp.nextBig = 1e15; nextItemSpawn = 1e15; enemies.clear(); 0")
        await A.evaluate("withMap('island', () => { const o = otherBySlot(2); spawnPickup('hpiece', o.x, o.y); }); 0"); await asyncio.sleep(.8)
        lm1 = await A.evaluate("stats.get(2).lm"); print('lives with the heart piece', lm1, '(北村さん', await A.evaluate("charLife(3)"), ')')
        check(lm1 == await A.evaluate("charLife(3)") + 1 and await A.evaluate("stats.get(2).heartP"), 'the guest has the heart piece')
        check(await B.evaluate("$('atk-sub') && !document.getElementById('atk-ammo')"), 'the attack button: atk-sub')
        await B.evaluate("$('leave').click(); 0"); await asyncio.sleep(1)
        await B.evaluate("chooseWaitChar(5); $('wait-start').click(); 0"); await asyncio.sleep(2.5)
        lm2 = await A.evaluate("stats.get(2) && stats.get(2).lm"); print('back as 新藤さん', lm2, '(', await A.evaluate("charLife(5)"), '+ 1 )')
        check(lm2 == await A.evaluate("charLife(5)") + 1 and await A.evaluate("stats.get(2).heartP"), 'battle: back with another character, still the heart piece (its lives + 1)')
        check(await B.evaluate("me.lm") == lm2, 'the guest sees the same')
        await A.evaluate("withMap('island', () => { const o = otherBySlot(2); spawnPickup('hpiece', o.x, o.y); }); 0"); await asyncio.sleep(.8)
        check(await A.evaluate("stats.get(2).lm") == lm2, 'a second heart piece is not picked up')
        # leaving resets: the shield and the gauge
        await B.evaluate("me.sd = 1; me.revAt = performance.now() + 5000; me.revTotal = 5000; $('leave').click(); 0"); await asyncio.sleep(.6)
        check(await B.evaluate("me.sd === 0 && me.revAt === 0 && me.revTotal === 0"), 'leaving the room: no shield bubble, no revive gauge left over')
        await B.evaluate("say([{ n: 'テスト', t: 'あとから' }]); 0")
        check(await B.evaluate("!dlgOpen && $('dialog').hidden"), 'no talk outside the game (a late timer)')
        await ctx.close()
        # --- co-op: a wipe while the guest is away ---
        ctx = await b.new_context(viewport={'width': 900, 'height': 560})
        A = await mk(ctx, errs, 'A2'); B = await mk(ctx, errs, 'B2')
        await room(A, B, 'create-coop', 3)
        await A.evaluate("DEBUG.god = true; debugGiveRelics(2); stats.get(2).ko = 6; 0"); await asyncio.sleep(.6)
        check(await B.evaluate("me.prel.size") == 6, 'co-op: the guest holds 6 treasures')
        await B.evaluate("$('leave').click(); 0"); await asyncio.sleep(1)
        check(await A.evaluate("[...gone.values()][0].st.prel.size") == 6, 'away: kept for coming back')
        await A.evaluate("withMap(coopSc, () => coopRestart(coopSc, areaOf(coopSc), performance.now())); 0")
        g = await A.evaluate("(() => { const g = [...gone.values()][0]; return [g.st.prel.size, g.st.ko, g.st.relic]; })()"); print('kept after the wipe', g)
        check(g == [0, 0, ''], 'the wipe empties what was kept')
        await B.evaluate("$('wait-start').click(); 0"); await asyncio.sleep(2.5)
        check(await A.evaluate("stats.get(2).prel.size") == 0 and await A.evaluate("stats.get(2).ko") == 0, 'back after the wipe: no old treasures, no old knock-outs')
        check(await B.evaluate("me.prel.size") == 0, 'the guest sees no treasures either')
        print('errors', errs)
        check(not errs, 'the pages ran cleanly')
        await b.close()
    srv.kill()
    print('RESULT', 'PASS' if not ferr else 'FAIL ' + str(ferr))
asyncio.run(main())
