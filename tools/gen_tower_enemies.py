# 塔（天空）と迷宮（深淵）の新しい魔物のドット絵を作る（4コマ・右向き）
#   python3 tools/gen_tower_enemies.py assets/enemies
from PIL import Image, ImageDraw
import sys
A = sys.argv[1]
OUT = (24, 18, 30)                      # outline

def sheet(w, h, draw):
    s = Image.new('RGBA', (w * 4, h), (0, 0, 0, 0))
    for f in range(4):
        im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        draw(d, f)
        s.paste(im, (f * w, 0), im)
    return s

def px(d, pts, c):
    for p in pts: d.point(p, fill=c)

# ---------------- 天空の塔 ----------------
# 天使兵 16x23：光の輪・金の髪・白いローブ・羽ばたく羽。ふわふわ上下する
def angel(d, f):
    b = [0, -1, 0, 1][f]                 # bob
    wing = [0, 2, 3, 1][f]
    W1, W2 = (235, 244, 255), (176, 200, 232)
    # wings (behind)
    d.polygon([(6, 10 + b), (0, 5 + b + wing), (0, 9 + b + wing), (2, 14 + b), (6, 15 + b)], fill=W1, outline=W2)
    d.polygon([(10, 10 + b), (15, 6 + b + wing), (15, 10 + b + wing), (13, 14 + b), (10, 15 + b)], fill=W1, outline=W2)
    # halo
    d.ellipse([5, 0 + b, 10, 2 + b], outline=(255, 222, 90))
    # head
    d.rectangle([5, 3 + b, 10, 8 + b], fill=(255, 224, 196), outline=(196, 140, 110))
    d.rectangle([5, 3 + b, 10, 4 + b], fill=(240, 200, 80))
    px(d, [(8, 6 + b), (10, 6 + b)], OUT)
    # robe
    d.polygon([(5, 9 + b), (10, 9 + b), (12, 20 + b), (3, 20 + b)], fill=(250, 250, 255), outline=(150, 160, 190))
    d.line([(5, 13 + b), (10, 13 + b)], fill=(240, 200, 80))                # gold belt
    # bow of light (front hand)
    d.line([(12, 9 + b), (13, 12 + b), (12, 15 + b)], fill=(255, 230, 120))
    px(d, [(11, 12 + b)], (255, 220, 190))

# 風の小鳥 16x16：白と水色の小鳥、羽ばたき
def skybird(d, f):
    wing = [-4, -1, 3, -1][f]; b = [0, 1, 0, -1][f]
    BODY, LIGHT, DARK = (120, 190, 235), (235, 248, 255), (70, 130, 190)
    d.polygon([(2, 9 + b), (0, 7 + b), (0, 11 + b), (4, 11 + b)], fill=DARK, outline=OUT)            # tail
    d.ellipse([3, 6 + b, 12, 13 + b], fill=BODY, outline=OUT)
    d.ellipse([5, 9 + b, 11, 13 + b], fill=LIGHT)
    d.ellipse([9, 4 + b, 14, 9 + b], fill=BODY, outline=OUT)
    d.polygon([(14, 6 + b), (16, 7 + b), (14, 8 + b)], fill=(250, 200, 70))                       # beak
    px(d, [(12, 6 + b)], OUT)
    d.polygon([(5, 9 + b), (9, 9 + b), (11, 9 + b + wing), (6, 9 + b + wing)], fill=LIGHT, outline=DARK)   # wing

# 雲の精 16x16：ふわふわの雲に顔、下に雨つぶ
def cloudling(d, f):
    w = [0, 1, 0, -1][f]
    C, S = (248, 250, 255), (190, 204, 226)
    d.ellipse([1, 5, 8 + w, 12], fill=C, outline=S); d.ellipse([5, 2, 12, 10], fill=C, outline=S); d.ellipse([8 - w, 5, 15, 12], fill=C, outline=S)
    d.rectangle([3, 8, 13, 11], fill=C)
    d.line([(3, 12), (13, 12)], fill=S)
    px(d, [(6, 8), (10, 8)], (60, 70, 100)); px(d, [(7, 10), (8, 10), (9, 10)], (120, 130, 160))   # eyes, mouth
    if f in (1, 2):
        px(d, [(4, 13 + f), (8, 14 + (f % 2)), (12, 13 + (3 - f))], (110, 170, 240))                 # rain drops

# 雷の妖精 16x16：光る黄色の小さな妖精と透ける羽
def pixie(d, f):
    b = [0, -1, 0, 1][f]; wing = f % 2
    G = (255, 236, 110)
    d.ellipse([3 - wing, 3 + b, 8, 9 + b], fill=(200, 255, 255, 150), outline=(140, 220, 240))
    d.ellipse([8, 3 + b, 13 + wing, 9 + b], fill=(200, 255, 255, 150), outline=(140, 220, 240))
    d.ellipse([5, 3 + b, 11, 9 + b], fill=(255, 232, 204), outline=(200, 150, 120))               # head
    d.polygon([(6, 9 + b), (10, 9 + b), (11, 13 + b), (5, 13 + b)], fill=G, outline=(200, 160, 30))  # dress
    px(d, [(9, 6 + b)], (60, 40, 30))
    px(d, [(2 + f * 3, 1), (13 - f * 2, 14)], (255, 255, 200))                                      # sparkles
    d.line([(11, 9 + b), (13, 7 + b)], fill=(255, 250, 160))                                         # wand

# 大天使 32x36：4枚の羽・金のよろい・光の輪・光の剣
def archangel(d, f):
    b = [0, -1, -2, -1][f]; wing = [0, 3, 5, 2][f]
    W1, W2 = (240, 246, 255), (170, 190, 230)
    for side in (-1, 1):
        cx = 16
        d.polygon([(cx + side * 5, 12 + b), (cx + side * 16, 2 + b + wing), (cx + side * 16, 10 + b + wing), (cx + side * 8, 18 + b)], fill=W1, outline=W2)
        d.polygon([(cx + side * 5, 16 + b), (cx + side * 15, 14 + b + wing // 2), (cx + side * 14, 21 + b + wing // 2), (cx + side * 7, 22 + b)], fill=W1, outline=W2)
    d.ellipse([11, 0 + b, 20, 3 + b], outline=(255, 222, 90))
    d.rectangle([12, 4 + b, 19, 11 + b], fill=(255, 224, 196), outline=(196, 140, 110))
    d.rectangle([12, 4 + b, 19, 6 + b], fill=(250, 210, 90))
    px(d, [(17, 8 + b)], OUT)
    d.polygon([(11, 12 + b), (20, 12 + b), (22, 33 + b), (9, 33 + b)], fill=(255, 255, 255), outline=(150, 160, 190))
    d.rectangle([11, 12 + b, 20, 20 + b], fill=(240, 196, 70), outline=(170, 120, 30))              # golden armor
    d.line([(15, 13 + b), (15, 19 + b)], fill=(255, 240, 160))
    d.line([(23, 6 + b), (23, 26 + b)], fill=(255, 250, 200)); d.line([(22, 22 + b), (24, 22 + b)], fill=(240, 196, 70))   # sword of light

# 熾天使（ボス）32x36：6枚の羽、まん中に光る目、白金のよろい
def seraph(d, f):
    b = [0, -1, -2, -1][f]; w = [0, 2, 4, 2][f]
    W1, W2, GOLD = (255, 250, 235), (220, 190, 120), (250, 214, 100)
    for side in (-1, 1):
        d.polygon([(16, 10 + b), (16 + side * 15, 0 + b + w), (16 + side * 16, 6 + b + w), (16 + side * 6, 13 + b)], fill=W1, outline=W2)        # top wings
        d.polygon([(16, 15 + b), (16 + side * 16, 12 + b), (16 + side * 15, 19 + b), (16 + side * 6, 19 + b)], fill=W1, outline=W2)              # middle
        d.polygon([(16, 20 + b), (16 + side * 13, 25 + b - w), (16 + side * 11, 30 + b - w), (16 + side * 5, 25 + b)], fill=W1, outline=W2)      # bottom
    d.ellipse([9, 7 + b, 22, 20 + b], fill=(255, 246, 210), outline=GOLD)
    d.ellipse([12, 10 + b, 19, 17 + b], fill=(255, 255, 255), outline=(200, 160, 60))
    d.ellipse([14, 12 + b, 17, 15 + b], fill=(90, 150, 255))                                         # the eye
    d.polygon([(12, 20 + b), (19, 20 + b), (21, 34 + b), (10, 34 + b)], fill=(250, 250, 255), outline=GOLD)
    d.ellipse([10, 2 + b, 21, 5 + b], outline=(255, 230, 120))

# ---------------- 深淵の迷宮 ----------------
# ゾンビ 16x23：緑の肌・ぼろぼろの服・前に出した腕・よろよろ歩き
def zombie(d, f):
    step = [0, 1, 0, -1][f]
    SK, SKD = (130, 176, 110), (86, 128, 74)
    d.rectangle([5, 2, 10, 8], fill=SK, outline=OUT)                         # head
    px(d, [(8, 4), (9, 4)], (220, 40, 40)); d.line([(7, 7), (9, 7)], fill=(60, 80, 50))
    d.rectangle([5, 1, 9, 2], fill=(70, 60, 50))                             # hair
    d.rectangle([4, 9, 11, 16], fill=(96, 84, 120), outline=OUT)             # torn shirt
    px(d, [(6, 12), (9, 14), (5, 15)], (70, 60, 90))
    d.rectangle([10, 9, 15, 11], fill=SK, outline=SKD)                       # arms forward
    d.rectangle([9, 12, 14, 14], fill=SK, outline=SKD)
    px(d, [(15, 9), (14, 14)], (230, 230, 220))
    d.rectangle([5, 17, 7, 21 + step], fill=(80, 70, 60), outline=OUT)       # legs
    d.rectangle([8, 17, 10, 21 - step], fill=(80, 70, 60), outline=OUT)

# 泥のスライム 16x16：茶色の泥、ぶくぶくの泡
def mudslime(d, f):
    sq = [0, 1, 0, -1][f]
    M, MD, ML = (120, 86, 52), (84, 58, 34), (160, 120, 80)
    d.ellipse([1, 5 + sq, 15, 15], fill=M, outline=OUT)
    d.ellipse([3, 7 + sq, 9, 10 + sq], fill=ML)
    px(d, [(5, 10 + sq), (10, 10 + sq)], (240, 220, 120)); px(d, [(5, 11 + sq), (10, 11 + sq)], OUT)
    d.line([(2, 14), (14, 14)], fill=MD)
    bub = [(12, 4 + sq), (4, 3 + sq), (13, 6), (8, 2 + sq)][f]
    d.ellipse([bub[0] - 1, bub[1] - 1, bub[0] + 1, bub[1] + 1], outline=ML)

# 地中の亡者 16x16：土から体を出した、青白い亡者（地中では土の山だけ描く）
def burrower(d, f):
    up = [0, 1, 2, 1][f]
    SK = (150, 168, 196)
    d.ellipse([0, 11, 15, 15], fill=(96, 70, 48), outline=(60, 42, 28))     # dirt
    d.rectangle([4, 4 - up, 11, 12], fill=SK, outline=OUT)
    px(d, [(6, 7 - up), (9, 7 - up)], (255, 80, 200)); d.line([(6, 10 - up), (9, 10 - up)], fill=OUT)
    d.line([(2, 8 - up), (4, 10 - up)], fill=SK); d.line([(13, 8 - up), (11, 10 - up)], fill=SK)   # claws
    px(d, [(1, 7 - up), (2, 7 - up), (14, 7 - up), (13, 7 - up)], (230, 230, 240))
    px(d, [(3 + f, 12), (11 - f, 13)], (140, 104, 70))                       # dirt crumbs

# コウモリ 16x16：紫の羽・赤い目
def bat(d, f):
    w = [-3, 0, 3, 0][f]
    B, BL = (74, 52, 104), (110, 84, 146)
    d.polygon([(7, 8), (1, 5 + w), (0, 9 + w), (3, 10), (5, 9), (7, 11)], fill=B, outline=OUT)
    d.polygon([(9, 8), (15, 5 + w), (16, 9 + w), (13, 10), (11, 9), (9, 11)], fill=B, outline=OUT)
    d.ellipse([5, 6, 11, 12], fill=BL, outline=OUT)
    px(d, [(6, 5), (10, 5)], BL)                                              # ears
    px(d, [(7, 8), (9, 8)], (255, 60, 60))
    px(d, [(7, 10), (9, 10)], (240, 240, 240))                                # fangs

# 泥の巨人 32x36：大きな泥のかたまり、たれる泥、光る目
def mudgolem(d, f):
    b = [0, 1, 0, -1][f]
    M, MD, ML = (110, 80, 50), (76, 54, 32), (150, 112, 74)
    d.ellipse([4, 6 + b, 28, 34], fill=M, outline=OUT)
    d.ellipse([9, 0 + b, 23, 14 + b], fill=M, outline=OUT)                    # head
    d.ellipse([11, 3 + b, 16, 7 + b], fill=ML)
    px(d, [(13, 8 + b), (14, 8 + b), (19, 8 + b), (20, 8 + b)], (255, 200, 60))
    d.ellipse([0, 14 + b, 8, 26 + b], fill=M, outline=OUT); d.ellipse([24, 14 - b, 32, 26 - b], fill=M, outline=OUT)   # fists
    for i, x in enumerate((7, 14, 21, 26)):                                   # dripping mud
        y = 22 + (i * 3 + f * 2) % 10
        d.line([(x, 20), (x, y)], fill=MD)
    d.line([(6, 33), (26, 33)], fill=MD)

# 屍の大王（ボス）32x36：大きなゾンビ、王冠、紫のマント
def zombie_king(d, f):
    step = [0, 1, 0, -1][f]
    SK, CAPE, CAPED = (120, 168, 104), (96, 44, 120), (64, 26, 84)
    d.polygon([(6, 12), (26, 12), (30, 34), (2, 34)], fill=CAPE, outline=OUT)                         # cape
    d.line([(16, 14), (16, 33)], fill=CAPED)
    d.rectangle([10, 3, 21, 12], fill=SK, outline=OUT)                                                 # head
    d.polygon([(10, 3), (12, 0), (14, 3), (16, 0), (18, 3), (20, 0), (21, 3)], fill=(240, 196, 70), outline=(150, 110, 30))   # crown
    px(d, [(13, 7), (14, 7), (18, 7), (19, 7)], (255, 60, 60)); d.line([(13, 10), (18, 10)], fill=(50, 70, 40))
    d.rectangle([10, 13, 21, 26], fill=(70, 60, 80), outline=OUT)                                      # body
    d.rectangle([21, 15, 29, 18], fill=SK, outline=OUT); d.rectangle([2, 15 + step, 10, 18 + step], fill=SK, outline=OUT)   # arms
    px(d, [(29, 15), (29, 18), (2, 15 + step), (2, 18 + step)], (230, 230, 230))
    d.rectangle([11, 27, 15, 34 + step], fill=(60, 50, 50), outline=OUT); d.rectangle([17, 27, 21, 34 - step], fill=(60, 50, 50), outline=OUT)

SPR = {'angel': (16, 23, angel), 'skybird': (16, 16, skybird), 'cloudling': (16, 16, cloudling), 'pixie': (16, 16, pixie),
       'archangel': (32, 36, archangel), 'seraph': (32, 36, seraph),
       'zombie': (16, 23, zombie), 'mudslime': (16, 16, mudslime), 'mudlet': (16, 16, mudslime), 'burrower': (16, 16, burrower), 'bat': (16, 16, bat),
       'mudgolem': (32, 36, mudgolem), 'zombie_king': (32, 36, zombie_king)}
for k, (w, h, fn) in SPR.items():
    sheet(w, h, fn).save(f'{A}/{k}.png')
print('ok', len(SPR))
