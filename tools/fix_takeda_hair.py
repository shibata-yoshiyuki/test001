# 武田さんの横向き・後ろ向きの頭に、髪の色を足す（正面の短い黒髪に合わせる）
# 使い方: python3 tools/fix_takeda_hair.py assets/sprites/takeda_walk.png
import sys
from PIL import Image
P = sys.argv[1]
im = Image.open(P).convert('RGBA'); px = im.load()
FW, FH = 20, 32
HAIR, EDGE, LIGHT = (50, 50, 50, 255), (32, 32, 32, 255), (76, 76, 76, 255)
SKIN2 = (255, 192, 177, 255)
SKINS = {(255, 206, 191), (255, 192, 177)}
def head_rows(fx, fy):
    rows = {}
    for y in range(3, 15):
        xs = [x for x in range(FW) if px[fx + x, fy + y][3] > 128 and px[fx + x, fy + y][:3] != (255, 255, 255) and px[fx + x, fy + y][:3] != (237, 237, 237)]
        if xs: rows[y] = (min(xs), max(xs))
    return rows
for col in range(4):
    for row in (1, 2, 3):                      # 1 left, 2 right, 3 up
        fx, fy = col * FW, row * FH
        rows = head_rows(fx, fy)
        for y, (x0, x1) in rows.items():
            w = x1 - x0 + 1
            for x in range(x0, x1 + 1):
                p = px[fx + x, fy + y]
                if p[3] < 128: continue
                if row == 3:                   # back: hair down to y 12, ears at the sides, the nape is skin
                    hair = y <= 12 and not (9 <= y <= 10 and (x == x0 or x == x1))
                else:                          # side: hair on top and on the back half of the head
                    rel = (x - x0) / max(1, w - 1)
                    back = rel if row == 1 else 1 - rel     # 0 = face side, 1 = back of the head (left-facing: the back is on the right)
                    ear = 9 <= y <= 10 and .42 <= back <= .55
                    hair = (y <= 5) or (y <= 12 and back >= .5 and not ear) or (y == 13 and back >= .7)
                    if ear: px[fx + x, fy + y] = SKIN2
                if not hair: continue
                edge = x in (x0, x1) or y == min(rows) or (row != 3 and y == 13)
                px[fx + x, fy + y] = EDGE if edge else (LIGHT if (x + y) % 5 == 0 and y <= 7 else HAIR)
im.save(P)
