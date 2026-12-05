# 対戦のアイテムの絵（16×16 のドット絵）を作る：assets/items/pvp_*.png
#   python3 tools/gen_pvp_items.py
# 守りのお守り・力の実・透明マント・鉄の靴・ハートのかけら・光るランタン
from PIL import Image
import os

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'items')

PAL = {
    '.': None,
    'k': (34, 26, 38),      # outline
    'w': (255, 255, 255),
    'y': (255, 214, 74),    # gold
    'Y': (196, 140, 32),    # dark gold
    'r': (222, 58, 70),     # red
    'R': (150, 30, 44),     # dark red
    'p': (255, 150, 176),   # pink
    'o': (255, 132, 60),    # orange
    'g': (92, 196, 96),     # green
    'G': (44, 120, 60),     # dark green
    'v': (150, 96, 220),    # violet
    'V': (90, 52, 150),     # dark violet
    'l': (210, 190, 255),   # light violet
    's': (176, 184, 196),   # steel
    'S': (104, 112, 128),   # dark steel
    'h': (232, 236, 244),   # steel highlight
    'b': (120, 78, 44),     # brown
    'L': (255, 246, 176),   # lamp light
}

ICONS = {
    # 守りのお守り：赤い袋に金のひも
    'amulet': [
        '......kkkk......',
        '.....kyYYyk.....',
        '......kyyk......',
        '....kkkyykkk....',
        '...krrryyrrrk...',
        '...krwrrrrrrk...',
        '...krwyyyyrrk...',
        '...krryRRyrrk...',
        '...krryRRyrrk...',
        '...krryyyyrrk...',
        '...krrrrrrrrk...',
        '...krrrrrrrRk...',
        '...kRrrrrrrRk...',
        '...kRRRRRRRRk...',
        '....kkkkkkkk....',
        '................',
    ],
    # 力の実：赤く光る実に葉っぱ
    'power': [
        '........kk......',
        '.......kbk.kk...',
        '......kbkkkgGk..',
        '....kkkbkggGk...',
        '...koorrkkkk....',
        '..korwrrrrrk....',
        '..korwrrrrrrk...',
        '.korrrrrrrrrRk..',
        '.korrrrrrrrrRk..',
        '.korrrrrrrrRRk..',
        '.krrrrrrrrrRRk..',
        '..krrrrrrrRRk...',
        '..kRrrrrrRRRk...',
        '...kRRRRRRRk....',
        '....kkkkkkk.....',
        '................',
    ],
    # 透明マント：むらさきのマント（すそが透ける）
    'cloak': [
        '.....kkkkk......',
        '....kvlvvvk.....',
        '...kvlvvvvvk....',
        '...kkyvvvykk....',
        '..kvvkyyykvvk...',
        '..kvlvkkkvvVk...',
        '.kvlvvvvvvvVVk..',
        '.kvlvvvvvvvVVk..',
        '.kvlvvvvvvvVVk..',
        'kvlvvvvvvvvVVVk.',
        'kvlvvvvvvvvVVVk.',
        'kllvvlvvlvvlVVk.',
        'k.l.v.l.v.l.V.k.',
        '.l...v...l...V..',
        '................',
        '................',
    ],
    # 鉄の靴：はがねのブーツ
    'iron': [
        '................',
        '....kkkkkk......',
        '...khhsssSk.....',
        '...khsssSSk.....',
        '...kkkkkkkk.....',
        '...khsssSSk.....',
        '...khsssSSk.....',
        '...khsssSSk.....',
        '...khsssSSkkk...',
        '...khssssSSSSk..',
        '..khhsssssSSSSk.',
        '..khsssssssSSSk.',
        '..kSSSSSSSSSSSk.',
        '..kkkkkkkkkkkkk.',
        '................',
        '................',
    ],
    # ハートのかけら：ピンクのハートにきらり
    'hpiece': [
        '................',
        '..kkkk...kkkk...',
        '.kppppk.kppppk..',
        'kpwwpppkpppppRk.',
        'kpwpppppppppRRk.',
        'kppppppppppppRk.',
        'kpppppppppppRRk.',
        '.kpppppppppRRk..',
        '..kpppppppRRk...',
        '...kpppppRRk....',
        '....kppRRRk.....',
        '.....kpRRk......',
        '......kRk.......',
        '.......k........',
        '................',
        '................',
    ],
    # 光るランタン：金のわくに明るい火
    'lantern': [
        '......kkkk......',
        '.....kk..kk.....',
        '......kkkk......',
        '....kkYYYYkk....',
        '...kYyyyyyyYk...',
        '...kLLLLLLLLk...',
        '...kLLwLLLLLk...',
        '...kLwyoyLLLk...',
        '...kLLyooyLLk...',
        '...kLLLyyLLLk...',
        '...kLLLLLLLLk...',
        '...kYyyyyyyYk...',
        '....kkYYYYkk....',
        '......kkkk......',
        '................',
        '................',
    ],
}

for name, rows in ICONS.items():
    assert len(rows) == 16 and all(len(r) == 16 for r in rows), name
    im = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            c = PAL[ch]
            if c: im.putpixel((x, y), c + (255,))
    im.save(os.path.join(OUT, 'pvp_' + name + '.png'))
    print('pvp_' + name + '.png')
