"""Build one labelled review sheet per industry from still renders: python sheets.py RENDER_DIR OUT_DIR"""
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
data = os.path.join(os.path.dirname(__file__), '..', '..', 'app', 'assets', 'landing', 'factory-data.js')
js = "global.window={};require(process.argv[1]);console.log(JSON.stringify(window.ORBIX_FACTORY.models.map(m=>({slug:m.slug,name:m.name||m.slug,p:m.processes.map(p=>[p.name,p.glyph])}))))"
models = json.loads(subprocess.check_output(['node', '-e', js, os.path.abspath(data)], text=True))
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 22); big = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 30)
for m in models:
    tiles = [(i + 1, n, g, os.path.join(src, g, '0001.png')) for i, (n, g) in enumerate(m['p'])]
    w, h = Image.open(next(t[3] for t in tiles if os.path.exists(t[3]))).size
    cols = 3; rows = -(-len(tiles) // cols); lab = 40
    sh = Image.new('RGBA', (cols * w, 60 + rows * (h + lab)), (255, 255, 255, 255)); d = ImageDraw.Draw(sh)
    d.text((20, 14), m['name'], font=big, fill=(20, 30, 40))
    for k, (i, n, g, p) in enumerate(tiles):
        x, y = (k % cols) * w, 60 + (k // cols) * (h + lab)
        if os.path.exists(p):
            sh.alpha_composite(Image.open(p).convert('RGBA'), (x, y))
        d.text((x + 16, y + h + 4), f'{i}. {n}  ({g})', font=font, fill=(40, 50, 60))
    sh.convert('RGB').save(os.path.join(out, m['slug'] + '.png'))
    print('sheet', m['slug'])
