"""絵のシート（白い線で区切った 列×行 の1枚）を1枚ずつに切り分けて images/cards/ に入れる。
使い方: python3 tools/split_sheet.py シート.png 列 行 id1 id2 …   （左上から右へ、いらないコマは - ）"""
import sys, os
import numpy as np
from PIL import Image
src, cols, rows, ids = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(int)
white = a.min(axis=2) > 232
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'images', 'cards')
os.makedirs(out, exist_ok=True)
def spans(frac, n):                       # 白い線で区切られた n 個の範囲
    line = frac > .97; res, s = [], None
    for i, w in enumerate(list(line) + [True]):
        if not w and s is None: s = i
        if w and s is not None:
            if i - s > len(line) / n / 3: res.append((s, i))
            s = None
    assert len(res) == n, (n, res)
    return res
ys = spans(white.mean(axis=1), rows); k = 0
for y0, y1 in ys:
    for x0, x1 in spans(white[y0:y1].mean(axis=0), cols):
        id_, k = ids[k], k + 1
        if id_ == '-': continue
        c = im.crop((x0 + 4, y0 + 4, x1 - 4, y1 - 4))
        if c.height < 400: c = c.resize((c.width * 2, c.height * 2), Image.LANCZOS)
        c.save(os.path.join(out, id_ + '.webp'), quality=84, method=6); print(id_, c.size)
