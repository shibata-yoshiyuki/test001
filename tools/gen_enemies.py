# 新ストーリーの敵の絵を作る（色変え・大怪鳥のドット絵）
from PIL import Image, ImageDraw
import colorsys, sys
A = sys.argv[1]
def recolor(src, dst, fn):
    im = Image.open(src).convert('RGBA'); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a == 0: continue
            h, s, v = colorsys.rgb_to_hsv(r/255, g/255, b/255)
            h, s, v = fn(h, s, v)
            rr, gg, bb = colorsys.hsv_to_rgb(h % 1, max(0, min(1, s)), max(0, min(1, v)))
            px[x, y] = (int(rr*255), int(gg*255), int(bb*255), a)
    im.save(dst)
# からくり巨兵：オーガを青みがかった鉄色に（色のうすい鉄、目は黄色く光る）
recolor(f'{A}/ogre.png', f'{A}/golem.png', lambda h, s, v: (0.14, .9, 1) if (v > .85 and s < .5) else (0.58, s * .35, v * .95))
# 雷のスライム：黄色、水のスライム：青
recolor(f'{A}/swampy.png', f'{A}/spark_slime.png', lambda h, s, v: (0.13 + 0.03 * v, min(1, s * 1.1 + .15), min(1, v * 1.1 + .05)) if s > .15 else (h, s, v))
recolor(f'{A}/swampy.png', f'{A}/aqua_slime.png', lambda h, s, v: (0.55 + 0.05 * v, min(1, s * 1.05 + .1), min(1, v * 1.05 + .05)) if s > .15 else (h, s, v))
# 大怪鳥：32x32 を4コマ（羽ばたき）、右向き
OUT, BODY, DARK, LIGHT, BEAK, EYE, CLAW = (34, 28, 40), (84, 120, 150), (52, 80, 108), (150, 190, 210), (240, 190, 60), (255, 240, 120), (230, 170, 60)
sheet = Image.new('RGBA', (128, 32), (0, 0, 0, 0))
for f, wing in enumerate([-9, -3, 5, -3]):           # 羽の先の高さ
    im = Image.new('RGBA', (32, 32), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    ox = f * 0
    # 後ろの羽
    d.polygon([(12, 15), (3, 15 + wing), (1, 16 + wing), (8, 20), (14, 20)], fill=DARK, outline=OUT)
    # 尾
    d.polygon([(6, 20), (1, 24), (3, 26), (10, 23)], fill=DARK, outline=OUT)
    # 体
    d.ellipse([7, 13, 23, 25], fill=BODY, outline=OUT)
    d.ellipse([11, 17, 21, 24], fill=LIGHT)
    # 頭
    d.ellipse([18, 7, 27, 16], fill=BODY, outline=OUT)
    d.polygon([(19, 7), (21, 3), (23, 7)], fill=DARK, outline=OUT)     # とさか
    d.polygon([(26, 10), (31, 12), (26, 14)], fill=BEAK, outline=OUT)  # くちばし
    d.point((24, 10), fill=EYE); d.point((24, 11), fill=OUT)
    # 前の羽
    d.polygon([(13, 16), (22, 14 + wing // 2), (26, 15 + wing), (20, 21), (13, 21)], fill=BODY, outline=OUT)
    d.line([(15, 19), (22, 16 + wing // 2)], fill=LIGHT)
    # 足
    for x in (13, 17): d.line([(x, 25), (x, 29)], fill=CLAW); d.line([(x - 1, 29), (x + 2, 29)], fill=CLAW)
    sheet.paste(im, (f * 32, 0), im)
sheet.save(f'{A}/roc.png')
# 魔王（新ストーリー）：大きな悪魔を、黒と紫に。明るい所（目・牙）は赤く光らせる
recolor(f'{A}/big_demon.png', f'{A}/maou.png', lambda h, s, v: (0.0, .9, 1) if v > .9 and s < .3 else (0.78 + 0.04 * v, min(1, s * .8 + .2), v * .7))
# 光の守護者（空の島の神殿）：からくり巨兵を白と金に。目は水色に光る
recolor(f'{A}/ogre.png', f'{A}/guard_light.png', lambda h, s, v: (0.52, .8, 1) if (v > .85 and s < .5) else (0.13, s * .45 + .1, min(1, v * 1.15 + .25)))
# 闇の守護者（地下都市の神殿）：大きな悪魔を、深い青と黒に。目は水色
recolor(f'{A}/big_demon.png', f'{A}/guard_dark.png', lambda h, s, v: (0.5, .9, 1) if v > .9 and s < .3 else (0.66 + 0.03 * v, min(1, s * .7 + .3), v * .6))
