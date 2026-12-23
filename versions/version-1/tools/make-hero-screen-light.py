"""Make app/assets/landing/hero-screen-light.svg from the dark hero-screen.svg.
Only the screen chrome (background, panels, text, chips) is recoloured; the machine drawings in <defs> are kept.
Run: python tools/make-hero-screen-light.py   (from versions/version-1)"""
import base64, io, re
from pathlib import Path
from PIL import Image

APP = Path(__file__).resolve().parent.parent / 'app'
SRC = APP / 'assets/landing/hero-screen.svg'
OUT = APP / 'assets/landing/hero-screen-light.svg'
WORD = APP / 'assets/myorbix-word-light.png'          # dark lettering, made for light backgrounds

# dark -> light, screen chrome only
CHROME = {
    '#1E2129': '#F3F5EF', '#15181E': '#FFFFFF', '#2B303A': '#DDE2D6',
    '#191C23': '#FFFFFF', '#1B1E25': '#F4F6F1', '#12151B': '#F1F4EC', '#14171D': '#F1F4EC',
    '#171A20': '#FFFFFF', '#1A1416': '#FDF1F1', '#24321A': '#EEF5DC', '#1E2A17': '#EAF2D6',
    '#3A4050': '#CFD5C7', '#343A47': '#D6DBCF', '#3A404C': '#D9DED2', '#5B6372': '#9AA190',
    '#F2F4F7': '#1B2016', '#FEFEFE': '#161A12', '#E9ECF1': '#2A3024', '#D5D9E0': '#394033',
    '#AEB4C0': '#596052', '#9AA3B2': '#7A8272', '#C9CED8': '#4A5143', '#C9D0DA': '#6B7362',
    '#B4BAC6': '#5F6656', '#7E8796': '#A4AB9B', '#B9C2CF': '#7C8597',
    '#A9CC3F': '#7FA020', '#8BAE2C': '#6E8F1E', '#CFE7A5': '#4F6B17', '#8BCF45': '#6E9E2A',
    '#F0A43A': '#D7861A', '#E6A23C': '#C9861F',
}


def word_png():
    im = Image.open(WORD).convert('RGBA')
    im = im.crop(im.getchannel('A').getbbox())         # drop the transparent padding
    im = im.resize((420, round(420 * im.height / im.width)), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, 'WEBP', quality=90)
    return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()


def main():
    s = SRC.read_text(encoding='utf-8')
    cut = s.find('</defs>', s.rfind('</symbol>')) + 7
    head, ui = s[:cut], s[cut:]
    # style block lives in head, before <defs>: recolour its fills too
    st0, st1 = head.find('<style>'), head.find('</style>')
    style = head[st0:st1]
    for d, l in CHROME.items():
        style = re.sub(re.escape(d), l, style, flags=re.I)
    style = style.replace('.sec{fill:#FFFFFF;fill-opacity:.92;stroke:#4E7A24;stroke-opacity:.55',
                          '.sec{fill:#FFFFFF;fill-opacity:1;stroke:#8BAB2A;stroke-opacity:.6')
    head = head[:st0] + style + head[st1:]
    head = head.replace('stroke="#FFFFFF" stroke-opacity=".035"', 'stroke="#1E2A10" stroke-opacity=".05"')
    for d, l in CHROME.items():
        ui = re.sub(re.escape(d) + r'(?![0-9A-Fa-f])', l, ui, flags=re.I)
    imgs = list(re.finditer(r'<image href="data:image/webp;base64,[^"]+"( x="72" y="18.5"[^>]*/>)', ui))
    assert len(imgs) == 1, 'logo word image not found'
    m = imgs[0]
    ui = ui[:m.start()] + f'<image href="{word_png()}"{m.group(1)}' + ui[m.end():]
    out = head + ui
    out = out.replace('Hero previews only. Built by _tools/build-loop-screen-studio.py',
                      'Light version, made by tools/make-hero-screen-light.py from hero-screen.svg')
    OUT.write_text(out, encoding='utf-8')
    print('built', OUT, len(out), 'bytes')


if __name__ == '__main__':
    main()
