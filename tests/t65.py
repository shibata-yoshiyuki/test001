# ニックネーム：入力・保存・8文字まで・あぶない記号を消す・待機部屋／一覧／お知らせ／足もと／結果に出る
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
ROOT = _os.path.dirname(HERE)
OUT = _os.environ.get('OUT') or _os.path.join(HERE, 'out'); _os.makedirs(OUT, exist_ok=True)
PORT = _os.environ.get('PORT', '8765')
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
STUB = open(_os.path.join(HERE, 'stub_bc.js')).read()
async def mk(ctx, errs, tag):
    pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(tag + ':' + str(e)))
    await pg.route('**/peerjs.min.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
    await pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    await pg.goto('http://localhost:' + PORT + '/index.html'); await asyncio.sleep(.8); return pg
async def nick(pg, text):
    await pg.evaluate("document.querySelector('#pick-0').click()")   # (to the lobby, where the name box is)
    await pg.evaluate("show('lobby')"); await pg.fill('#nick', text); await pg.evaluate("$('nick').dispatchEvent(new Event('change'))")
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        errs = []; ctx = await b.new_context(viewport={'width': 900, 'height': 640})
        A = await mk(ctx, errs, 'A'); await A.evaluate("localStorage.clear()")
        await nick(A, 'しばたゆうき太郎さん')            # 10 characters -> 8
        print('A name', await A.evaluate("[me.nm, localStorage.getItem(NAME_KEY), $('nick').value]"))
        await A.evaluate("document.querySelector('#create').click()"); await asyncio.sleep(1.5)
        code = await A.evaluate("roomCode")
        B = await mk(ctx, errs, 'B'); await nick(B, ' <b>ゆう&"\\n ')
        await B.evaluate(f"document.querySelector('#pick-3').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        C = await mk(ctx, errs, 'C'); await nick(C, '')
        await C.evaluate(f"document.querySelector('#pick-5').click(); $('code-in').value='{code}'; document.querySelector('#join').click()"); await asyncio.sleep(2.5)
        print('wait list (C)', await C.evaluate("[...document.querySelectorAll('#wait-list li')].map(l => l.textContent).join(' | ')"))
        await A.evaluate("$('wait-start').click()"); await asyncio.sleep(2)
        print('play list (A)', await A.evaluate("[...document.querySelectorAll('#plist li')].map(l => l.textContent.replace(/\\s+/g, ' ')).join(' | ')"))
        print('slotName on A', await A.evaluate("[slotName(2), slotName(3)]"))
        print('A after reload keeps the name', await A.evaluate("cleanName(localStorage.getItem(NAME_KEY))"))
        # stand B and C next to A and look at the names under their feet
        hp = await A.evaluate("[me.x, me.y]")
        await B.evaluate(f"me.x={hp[0]}+30; me.y={hp[1]}"); await C.evaluate(f"me.x={hp[0]}-30; me.y={hp[1]}"); await asyncio.sleep(1)
        await A.bring_to_front(); await asyncio.sleep(.4); await A.screenshot(path=OUT + '/t65_nick.png')
        # battle result uses the names
        await A.evaluate("stats.get(2).ko = 5; pvpWin(2)"); await asyncio.sleep(1)
        print('result (C)', await C.evaluate("[$('te-title').textContent, [...document.querySelectorAll('#te-roll p')].map(p => p.textContent).join(' / ')]"))
        print('errors', errs[:4], len(errs))
        await b.close()
    srv.kill()
asyncio.run(main())
