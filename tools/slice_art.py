"""Slice the painted art sheets into transparent sprites for the client.

Run from the project root:  python tools/slice_art.py
Reads art-source/, writes client/public/art/.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art-source"
OUT = ROOT / "client" / "public" / "art"
OUT.mkdir(parents=True, exist_ok=True)
MAGIC = (255, 0, 255)


def cut_background(img: Image.Image) -> Image.Image:
    """Flood-fill the white surround from the edges and make it transparent."""
    rgb = img.convert("RGB").copy()
    w, h = rgb.size
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    seeds += [(x, 0) for x in range(0, w, 64)] + [(x, h - 1) for x in range(0, w, 64)]
    seeds += [(0, y) for y in range(0, h, 64)] + [(w - 1, y) for y in range(0, h, 64)]
    for s in seeds:
        r, g, b = rgb.getpixel(s)
        if r > 225 and g > 225 and b > 225:
            ImageDraw.floodfill(rgb, s, MAGIC, thresh=38)
    a = np.array(rgb)
    bg = (a[:, :, 0] == 255) & (a[:, :, 1] == 0) & (a[:, :, 2] == 255)
    alpha = Image.fromarray(np.where(bg, 0, 255).astype("uint8"))
    # shave the light fringe and soften the edge a touch
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = img.convert("RGBA")
    out.putalpha(alpha)
    return out


def runs(profile, gap):
    """Return (start, end) spans where profile>0, merging gaps smaller than `gap`."""
    spans, start, last = [], None, None
    for i, v in enumerate(profile):
        if v:
            if start is None:
                start = i
            elif i - last > gap:
                spans.append((start, last + 1))
                start = i
            last = i
    if start is not None:
        spans.append((start, last + 1))
    return spans


def xy_cut(alpha, x0, y0, depth=0, gap=12, min_size=40):
    """Recursive XY cut on an alpha array; returns boxes (x0,y0,x1,y1)."""
    mask = alpha > 20
    cols = runs(mask.any(axis=0), gap)
    rows = runs(mask.any(axis=1), gap)
    if len(cols) > 1:
        boxes = []
        for c0, c1 in cols:
            boxes += xy_cut(alpha[:, c0:c1], x0 + c0, y0, depth + 1, gap, min_size)
        return boxes
    if len(rows) > 1:
        boxes = []
        for r0, r1 in rows:
            boxes += xy_cut(alpha[r0:r1, :], x0, y0 + r0, depth + 1, gap, min_size)
        return boxes
    if not cols or not rows:
        return []
    c0, c1 = cols[0]
    r0, r1 = rows[0]
    if (c1 - c0) < min_size or (r1 - r0) < min_size:
        return []
    return [(x0 + c0, y0 + r0, x0 + c1, y0 + r1)]


def slice_sheet(name, names, max_h=420, gap=12):
    img = cut_background(Image.open(SRC / name))
    alpha = np.array(img.split()[-1])
    boxes = xy_cut(alpha, 0, 0, gap=gap)
    # reading order: top-to-bottom bands, then left-to-right
    boxes.sort(key=lambda b: (b[0]))
    if len(boxes) != len(names):
        print(f"!! {name}: found {len(boxes)} pieces, expected {len(names)}: {boxes}")
    for box, n in zip(boxes, names):
        piece = img.crop((box[0] - 4, box[1] - 4, box[2] + 4, box[3] + 4))
        if piece.height > max_h:
            piece = piece.resize((round(piece.width * max_h / piece.height), max_h), Image.LANCZOS)
        piece.save(OUT / f"{n}.webp", quality=88, method=6)
        print(f"  {n}.webp {piece.size}")


def slice_columns(name, cuts, names, max_h=320):
    """Cut a sheet whose figures touch at fixed x boundaries, then trim each."""
    img = cut_background(Image.open(SRC / name))
    for (x0, x1), n in zip(zip(cuts[:-1], cuts[1:]), names):
        part = img.crop((x0, 0, x1, img.height))
        bbox = part.split()[-1].point(lambda v: 255 if v > 20 else 0).getbbox()
        part = part.crop((max(bbox[0] - 4, 0), max(bbox[1] - 4, 0), bbox[2] + 4, bbox[3] + 4))
        if part.height > max_h:
            part = part.resize((round(part.width * max_h / part.height), max_h), Image.LANCZOS)
        part.save(OUT / f"{n}.webp", quality=88, method=6)
        print(f"  {n}.webp {part.size}")


def save_bg(name, out, width=1792):
    img = Image.open(SRC / name).convert("RGB")
    if img.width > width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    img.save(OUT / f"{out}.webp", quality=84, method=6)
    print(f"  {out}.webp {img.size}")


if __name__ == "__main__":
    print("backdrops")
    save_bg("bg_house.png", "bg_house")
    save_bg("bg_livingroom.png", "bg_livingroom")
    save_bg("bg_gallery.png", "bg_gallery")
    print("sprites")
    slice_sheet("sheet_door_closed.png", ["door_closed"], max_h=360)
    slice_sheet("sheet_door_open.png", ["door_open"], max_h=360)
    slice_sheet("sheet_door_double.png", ["door_double"], max_h=360)
    slice_sheet("sheet_keys.png", ["key_heart", "key_star", "key_moon", "key_flame"], max_h=240)
    slice_sheet("sheet_bowls.png", ["bowl_empty", "bowl_full"], max_h=300)
    slice_columns(
        "sheet_characters.png",
        [8, 203, 397, 626, 835, 1026, 1223, 1426, 1618, 1790],
        ["char_fox", "char_cat", "char_witch", "char_traveller", "char_bear",
         "char_ghost", "char_moss", "char_owl", "char_frog"],
    )
    slice_columns(
        "sheet_characters2.png",
        [0, 255, 423, 638, 847, 1008, 1186, 1400, 1571, 1791],
        ["char_raccoon", "char_bunny", "char_punk", "char_sloth", "char_tux",
         "char_dragon", "char_mushroom", "char_beanie", "char_sheep"],
    )
    slice_sheet("sheet_thieves.png", ["thief_purple", "thief_green"], max_h=360)
    slice_sheet("sheet_gags.png", ["gag_clown", "gag_cat", "gag_chicken"], max_h=360)
    slice_sheet("sheet_panels.png", ["panel_scroll", "panel_note", "panel_banner", "panel_cork"], max_h=900)
