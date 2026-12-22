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
SRC_H = {}  # sprite name -> (sheet, figure height in sheet pixels), for one shared scale


def cut_background(img: Image.Image, holes=()) -> Image.Image:
    """Flood-fill the white surround from the edges (and any enclosed white `holes` seeds) and make it transparent."""
    rgb = img.convert("RGB").copy()
    w, h = rgb.size
    seeds = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)] + list(holes)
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


def drop_edge_slivers(part: Image.Image, share=0.04) -> Image.Image:
    """Remove small bits of a neighbour that a straight column cut left at the left or right edge."""
    alpha = part.split()[-1]
    mask = alpha.point(lambda v: 255 if v > 20 else 0)
    total = sum(1 for v in mask.getdata() if v)
    w, h = mask.size
    for x in (0, w - 1):
        for y in range(h):
            if mask.getpixel((x, y)) != 255:
                continue
            ImageDraw.floodfill(mask, (x, y), 100, thresh=0)
            n = sum(1 for v in mask.getdata() if v == 100)
            fill = 0 if n < total * share else 254  # small: erase; big: it's the figure, keep
            mask = mask.point(lambda v, f=fill: f if v == 100 else v)
    keep = mask.point(lambda v: 0 if v == 0 else 255)
    a = Image.fromarray(np.minimum(np.array(alpha), np.array(keep)))
    part.putalpha(a)
    return part


def slice_columns(name, cuts, names, max_h=320, holes=()):
    """Cut a sheet whose figures touch at fixed x boundaries, then trim each."""
    img = cut_background(Image.open(SRC / name), holes)
    for (x0, x1), n in zip(zip(cuts[:-1], cuts[1:]), names):
        part = drop_edge_slivers(img.crop((x0, 0, x1, img.height)))
        bbox = part.split()[-1].point(lambda v: 255 if v > 20 else 0).getbbox()
        part = part.crop((max(bbox[0] - 4, 0), max(bbox[1] - 4, 0), bbox[2] + 4, bbox[3] + 4))
        SRC_H[n] = (name, bbox[3] - bbox[1])
        if part.height > max_h:
            part = part.resize((round(part.width * max_h / part.height), max_h), Image.LANCZOS)
        part.save(OUT / f"{n}.webp", quality=88, method=6)
        print(f"  {n}.webp {part.size}")


def seam(alpha, guess, win=60):
    """A wiggly top-to-bottom cut near x=guess that crosses as little of the figures as it can (seam carving)."""
    h, w = alpha.shape
    x0, x1 = max(0, guess - win), min(w, guess + win)
    cost = (alpha[:, x0:x1] > 20).astype(float) * 100 + np.abs(np.arange(x0, x1) - guess)[None, :] * 0.02
    acc = cost.copy()
    back = np.zeros(cost.shape, dtype=int)
    for y in range(1, h):
        prev = acc[y - 1]
        cand = np.stack([np.r_[np.inf, prev[:-1]], prev, np.r_[prev[1:], np.inf]])
        k = cand.argmin(axis=0)
        acc[y] += cand[k, np.arange(cand.shape[1])]
        back[y] = k - 1
    xs = np.zeros(h, dtype=int)
    xs[-1] = int(acc[-1].argmin())
    for y in range(h - 1, 0, -1):
        xs[y - 1] = xs[y] + back[y, xs[y]]
    return xs + x0


def slice_seams(name, guesses, names, max_h=320, holes=(), band=None):
    """Cut a sheet of touching figures along wiggly seams between them, then trim each.
    `band` (y0, y1) limits it to one row of the sheet; a None name skips that figure."""
    src = Image.open(SRC / name)
    if band:
        src = src.crop((0, band[0], src.width, band[1]))
    img = cut_background(src, holes)
    alpha = np.array(img.split()[-1])
    h, w = alpha.shape
    cuts = [np.zeros(h, dtype=int)] + [seam(alpha, g) for g in guesses] + [np.full(h, w)]
    cols = np.arange(w)[None, :]
    for i, n in enumerate(names):
        if n is None:
            continue
        keep = (cols >= cuts[i][:, None]) & (cols < cuts[i + 1][:, None])
        a = np.where(keep, alpha, 0).astype("uint8")
        part = img.copy()
        part.putalpha(Image.fromarray(a))
        bbox = Image.fromarray(np.where(a > 20, 255, 0).astype("uint8")).getbbox()
        part = part.crop((max(bbox[0] - 4, 0), max(bbox[1] - 4, 0), bbox[2] + 4, bbox[3] + 4))
        SRC_H[n] = (name, bbox[3] - bbox[1])
        if part.height > max_h:
            part = part.resize((round(part.width * max_h / part.height), max_h), Image.LANCZOS)
        part.save(OUT / f"{n}.webp", quality=88, method=6)
        print(f"  {n}.webp {part.size}")


def keep_main(part: Image.Image, share=0.03) -> Image.Image:
    """Erase loose specks (bits of a neighbour) smaller than `share` of the biggest piece."""
    alpha = np.array(part.split()[-1])
    mask = Image.fromarray(np.where(alpha > 20, 255, 0).astype("uint8"))
    w, h = mask.size
    m = np.array(mask)
    labels = np.zeros(m.shape, dtype=int)
    sizes = {}
    lab = 0
    for y, x in zip(*np.nonzero(m == 255)):
        if labels[y, x]:
            continue
        lab += 1
        tmp = mask.copy()
        ImageDraw.floodfill(tmp, (int(x), int(y)), 100, thresh=0)
        region = np.array(tmp) == 100
        labels[region] = lab
        sizes[lab] = int(region.sum())
        m[region] = 0
        mask = Image.fromarray(np.where(labels > 0, 0, np.array(mask)).astype("uint8"))
    if not sizes:
        return part
    big = max(sizes.values())
    keep = np.isin(labels, [k for k, v in sizes.items() if v >= big * share])
    # keep the soft edge around kept pieces
    keep = np.array(Image.fromarray((keep * 255).astype("uint8")).filter(ImageFilter.MaxFilter(5))) > 0
    part.putalpha(Image.fromarray(np.where(keep, alpha, 0).astype("uint8")))
    return part


AVATAR_BOX = (240, 320)
# One shared scale: the canvas height the tallest figure of each sheet gets. Everyone else on that
# sheet keeps their height relative to it, so a gorilla stays bigger than a fox, a chibi stays small.
SHEET_TOP = {
    "sheet_characters.png": 270,
    "sheet_characters2.png": 265,
    "sheet_characters3.png": 300,
    "sheet_characters4.png": 300,
    "sheet_characters5.png": 305,
    "sheet_characters6.png": 280,
    "sheet_characters7.png": 290,
    "sheet_characters8.png": 300,
    "sheet_characters9.png": 300,
}


def normalize_avatars(pad=6):
    """Every character sprite on the same canvas, on one shared scale, centred, feet on the same line."""
    W, H = AVATAR_BOX
    tallest = {}
    for sheet, h in SRC_H.values():
        tallest[sheet] = max(tallest.get(sheet, 0), h)
    for n, (sheet, h) in sorted(SRC_H.items()):
        f = OUT / f"{n}.webp"
        if not f.exists():
            continue
        target = min(H - 2 * pad, SHEET_TOP.get(sheet, H - 2 * pad) * h / tallest[sheet])
        print(f"    {n:24s} {sheet:24s} src {h:4d} -> {target:5.0f}")
        part = keep_main(Image.open(f).convert("RGBA"))
        part = part.crop(part.split()[-1].point(lambda v: 255 if v > 20 else 0).getbbox())
        k = min(target / part.height, (W - 2 * pad) / part.width)
        part = part.resize((max(1, round(part.width * k)), max(1, round(part.height * k))), Image.LANCZOS)
        canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        canvas.paste(part, ((W - part.width) // 2, H - pad - part.height), part)
        canvas.save(f, quality=88, method=6)
    print(f"  normalized {len(SRC_H)} avatars to {W}x{H}")


def save_bg(name, out, width=1792):
    img = Image.open(SRC / name).convert("RGB")
    if img.width > width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    img.save(OUT / f"{out}.webp", quality=84, method=6)
    print(f"  {out}.webp {img.size}")


def new_avatars():
    """Sheets 8 and 9 (otters, kangaroo, witches, holiday goblin): one row each, well apart. The holes are white gaps inside a figure."""
    slice_seams(
        "sheet_characters8.png",
        [390, 734, 1026, 1336],
        ["char_cozy_otter", "char_sailor_otter", "char_glam_otter", "char_tux_otter", "char_kangaroo"],
        holes=[(846, 487), (1141, 497)],
    )
    slice_seams(
        "sheet_characters9.png",
        [492, 893, 1302],
        ["char_autumn_witch", "char_moon_witch", "char_swamp_witch", "char_holiday_goblin"],
        holes=[(203, 496)],
    )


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
    slice_columns(
        "sheet_characters3.png",
        [0, 184, 361, 601, 832, 1014, 1198, 1395, 1559, 1792],
        ["char_monkey", "char_dapper_monkey", "char_gorilla", "char_boss_gorilla", "char_diva_cat",
         "char_party_cat", "char_gent_raccoon", "char_cozy_bunny", "char_pig"],
        holes=[(886, 459)],  # the gap between the diva cat's arm and waist
    )
    slice_seams(
        "sheet_characters4.png",
        [228, 364, 586, 796, 1004, 1206, 1379, 1558],
        ["char_glam_cat", "char_glam_bunny", "char_glam_fox", "char_glam_witch", None,
         "char_glam_owl", "char_glam_raccoon", None, "char_glam_pig"],
    )
    # Sheets 5-7: unique characters only. Skipped on purpose: the cat, bunny, mouse and lop bunny in
    # lingerie on sheet 5 and the small masked figures (they don't read clearly as adults), and
    # repeats / near-copies of characters already in the picker.
    slice_seams(
        "sheet_characters5.png",
        [204, 375, 559, 835, 1005, 1210, 1355, 1595],
        [None, None, "char_leather_fox", "char_harness_gorilla", None,
         "char_leather_raccoon", None, "char_leather_pig", "char_suit_man"],
    )
    slice_seams(
        "sheet_characters6.png",
        [286, 508, 745, 971, 1207, 1470],
        [None, None, None, None, None, "char_masked_wolf", "char_masked_pig"],
    )
    slice_seams(
        "sheet_characters7.png",
        [194, 316, 461, 623, 737, 912, 1059, 1212, 1336, 1487, 1624],
        ["char_fedora_gorilla", None, "char_denim_cat", "char_pink_pig", "char_sunny_bunny",
         None, None, None, None, None, None, "char_latex_wolf"],
        band=(560, 1000),
    )
    new_avatars()
    # punk_girl: near-copy of punk. lace_bunny, red_fox, masked_fox: read too young for the outfit.
    for gone in ("char_punk_girl", "char_lace_bunny", "char_red_fox", "char_masked_fox"):
        (OUT / f"{gone}.webp").unlink(missing_ok=True)
    normalize_avatars()
    slice_sheet("sheet_thieves.png", ["thief_purple", "thief_green"], max_h=360)
    slice_sheet("sheet_gags.png", ["gag_clown", "gag_cat", "gag_chicken"], max_h=360)
    slice_sheet("sheet_panels.png", ["panel_scroll", "panel_note", "panel_banner", "panel_cork"], max_h=900)
