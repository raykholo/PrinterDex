#!/usr/bin/env python3
"""Make a catalog-style copy of a photo: the machine cut out onto white.

    python3 tools/cutout-photo.py <machine or brand dir> <photo file name> [--model birefnet-general]

Reads <dir>/photos/<file>, removes the background with rembg, and writes <name>-cutout.jpg next to it. The new
entry goes first in photos.yaml with background: plain (so it becomes the card picture), the same licence, credit
and origin as the original, and `edit` saying what was changed (CC BY and CC BY-SA require saying so). The
original stays and still shows on the machine page.

Needs: pip install "rembg[cpu]" pillow pyyaml  (the model downloads once, ~1 GB for birefnet-general).
Always look at the result: a cutout that loses parts of the machine is worse than no picture.
"""
import argparse
import os
import sys

import yaml
from PIL import Image


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('file')
    ap.add_argument('--model', default='birefnet-general')
    ap.add_argument('--pad', type=float, default=0.04, help='white margin around the machine, as a fraction')
    a = ap.parse_args()

    from rembg import new_session, remove

    pdir = os.path.join(a.dir, 'photos')
    yfile = os.path.join(pdir, 'photos.yaml')
    doc = yaml.safe_load(open(yfile))
    src = next((p for p in doc['photos'] if p['file'] == a.file), None)
    if not src:
        sys.exit(f'{a.file} is not in {yfile}')

    im = Image.open(os.path.join(pdir, a.file)).convert('RGB')
    cut = remove(im, session=new_session(a.model))
    box = cut.split()[3].point(lambda v: 255 if v > 24 else 0).getbbox()
    if not box:
        sys.exit('nothing left after removing the background')
    cut = cut.crop(box)
    w, h = cut.size
    pad = int(max(w, h) * a.pad)
    out = Image.new('RGB', (w + 2 * pad, h + 2 * pad), (255, 255, 255))
    out.paste(cut, (pad, pad), mask=cut.split()[3])
    out.thumbnail((1200, 1200))
    name = os.path.splitext(a.file)[0] + '-cutout.jpg'
    out.save(os.path.join(pdir, name), quality=85, optimize=True)

    entry = {k: v for k, v in src.items() if k not in ('file', 'background', 'edit')}
    entry = {'file': name, 'background': 'plain', **entry,
             'edit': f'Background removed and cropped by PrinterDex from {a.file} (rembg {a.model}).'}
    doc['photos'] = [entry] + [p for p in doc['photos'] if p['file'] != name]
    with open(yfile, 'w') as f:
        yaml.safe_dump(doc, f, sort_keys=False, allow_unicode=True, width=120)
    print(os.path.join(pdir, name), os.path.getsize(os.path.join(pdir, name)), 'bytes')


if __name__ == '__main__':
    main()
