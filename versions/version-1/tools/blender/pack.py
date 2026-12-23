"""Pack Blender frame folders into looping animated WebP files for the landing page.

Run (from ORBIX):  python versions/version-1/tools/blender/pack.py [frames_dir]
Reads tools/render/<key>/0001.png ... and writes app/assets/landing/m3d/<key>.webp plus m3d/list.js,
which tells factory-3d.js which machines have a render (the rest keep their code drawing).
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[4]                      # ORBIX
FRAMES = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'tools' / 'render'
OUT = ROOT / 'versions' / 'version-1' / 'app' / 'assets' / 'landing' / 'm3d'
FPS = 12


def pack(folder: Path) -> int:
    frames = [Image.open(p).convert('RGBA') for p in sorted(folder.glob('*.png'))]
    if not frames:
        return 0
    dest = OUT / f'{folder.name}.webp'
    frames[0].save(dest, save_all=True, append_images=frames[1:], duration=round(1000 / FPS), loop=0,
                   quality=72, method=4, lossless=False)
    return dest.stat().st_size


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    keys, total = [], 0
    from concurrent.futures import ProcessPoolExecutor
    folders = sorted(p for p in FRAMES.iterdir() if p.is_dir())
    with ProcessPoolExecutor() as ex:
        sizes = list(ex.map(pack, folders))
    for folder, size in zip(folders, sizes):
        if size:
            keys.append(folder.name); total += size
            print(f'{folder.name:12s} {size // 1024:5d} KB')
    (OUT / 'list.js').write_text('/* machines rendered in Blender (tools/blender); written by pack.py */\n'
                                 'window.ORBIX_M3D = ' + str(keys).replace("'", '"') + ';\n', encoding='utf-8')
    print(f'{len(keys)} machines, {total // 1024} KB in all')


if __name__ == '__main__':
    main()
