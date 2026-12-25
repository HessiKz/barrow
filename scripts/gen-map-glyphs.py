#!/usr/bin/env python3
"""
Generate offline MapLibre SDF glyph PBFs (24px, buffer 3, radius 8) from the
self-hosted Estedad variable fonts for "Estedad Medium" (wght 500) and
"Estedad Bold" (wght 700).

Repeatable: if required Python packages are not available in the active
interpreter, this script automatically bootstraps a throwaway virtualenv in
/var/tmp/barrow-glyph-venv (never inside the repo) and re-execs itself.
"""

from __future__ import annotations

import io
import math
import os
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

VENV_DIR = Path(os.environ.get("GLYPH_VENV_DIR", "/var/tmp/barrow-glyph-venv"))
REQUIRED_PACKAGES = ["fonttools", "brotli", "freetype-py", "uharfbuzz", "numpy"]


def ensure_venv() -> None:
    try:
        import brotli  # noqa: F401
        import fontTools  # noqa: F401
        import freetype  # noqa: F401
        import numpy  # noqa: F401
        import uharfbuzz  # noqa: F401
        return
    except ImportError:
        pass

    venv_py = VENV_DIR / "bin" / "python"
    if Path(sys.executable).resolve() == venv_py.resolve():
        raise RuntimeError(f"Dependencies missing even inside {VENV_DIR}")

    if not venv_py.exists():
        py_bin = shutil.which("python3.11") or shutil.which("python3") or sys.executable
        uv = shutil.which("uv")
        if uv:
            subprocess.run([uv, "venv", str(VENV_DIR), "--python", py_bin], check=True)
            subprocess.run(
                [uv, "pip", "install", "--python", str(venv_py), *REQUIRED_PACKAGES],
                check=True,
            )
        else:
            subprocess.run([py_bin, "-m", "venv", str(VENV_DIR)], check=True)
            subprocess.run([str(venv_py), "-m", "pip", "install", *REQUIRED_PACKAGES], check=True)
    else:
        uv = shutil.which("uv")
        if uv:
            subprocess.run(
                [uv, "pip", "install", "--python", str(venv_py), *REQUIRED_PACKAGES],
                check=True,
            )
        else:
            subprocess.run([str(venv_py), "-m", "pip", "install", *REQUIRED_PACKAGES], check=True)

    os.execv(str(venv_py), [str(venv_py), *sys.argv])


ensure_venv()

import freetype  # noqa: E402
import numpy as np  # noqa: E402
import uharfbuzz as hb  # noqa: E402
from fontTools.ttLib import TTFont  # noqa: E402
from fontTools.varLib.instancer import instantiateVariableFont  # noqa: E402

FONT_SIZE = 24
BUFFER = 3
RADIUS = 8
SUPERSAMPLE = 6
# Connector extension (in 24px units) along the flat baseline bar on joining
# sides so adjacent cursive letters stay seamlessly joined on curved roads
# without shifting or crowding letter bodies.
JOIN_OVERLAP_LEFT = 0.45
JOIN_OVERLAP_RIGHT = 0.45

REPO_ROOT = Path(__file__).resolve().parent.parent
ARABIC_FONT_PATH = REPO_ROOT / "apps/web/public/fonts/estedad.woff2"
LATIN_FONT_PATH = REPO_ROOT / "apps/web/public/fonts/estedad-latin.woff2"
OUT_ROOT = REPO_ROOT / "apps/web/public/map-glyphs"

FONTSTACKS = [
    ("Estedad Medium", 500),
    ("Estedad Bold", 700),
]

# Invisible / format / whitespace code points that must never render outlines
# (Estedad's uni200C contains a visible editor marker glyph).
ZERO_WIDTH_CHARS = {
    0x00AD,  # soft hyphen
    0x061C,  # Arabic letter mark
    0x200B,  # ZWSP
    0x200C,  # ZWNJ
    0x200D,  # ZWJ
    0x200E,  # LRM
    0x200F,  # RLM
    0x202A, 0x202B, 0x202C, 0x202D, 0x202E,
    0x2060, 0x2066, 0x2067, 0x2068, 0x2069,
    0xFEFF,  # BOM / ZWNBSP
}
SPACE_CHARS = {0x0020, 0x00A0}

DECOMP_TAG_TO_FEAT = {
    "<isolated>": "isol",
    "<initial>": "init",
    "<medial>": "medi",
    "<final>": "fina",
}


# ---------------------------------------------------------------------------
# Minimal protobuf encoder for MapLibre glyph PBF (glyphs.proto)
# ---------------------------------------------------------------------------
def _varint(n: int) -> bytes:
    if n < 0:
        n &= 0xFFFFFFFFFFFFFFFF
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def _zigzag(n: int) -> int:
    return (n << 1) ^ (n >> 31)


def _field_varint(field: int, value: int) -> bytes:
    return _varint((field << 3) | 0) + _varint(value)


def _field_svarint(field: int, value: int) -> bytes:
    return _varint((field << 3) | 0) + _varint(_zigzag(value))


def _field_bytes(field: int, payload: bytes) -> bytes:
    return _varint((field << 3) | 2) + _varint(len(payload)) + payload


def encode_glyph(
    gid: int,
    bitmap: bytes,
    width: int,
    height: int,
    left: int,
    top: int,
    advance: int,
) -> bytes:
    parts = [_field_varint(1, gid)]
    if bitmap:
        parts.append(_field_bytes(2, bitmap))
    parts.append(_field_varint(3, width))
    parts.append(_field_varint(4, height))
    parts.append(_field_svarint(5, left))
    parts.append(_field_svarint(6, top))
    parts.append(_field_varint(7, advance))
    return b"".join(parts)


def encode_fontstack(name: str, range_str: str, glyph_blobs: list[bytes]) -> bytes:
    stack_parts = [
        _field_bytes(1, name.encode("utf-8")),
        _field_bytes(2, range_str.encode("utf-8")),
        *(_field_bytes(3, g) for g in glyph_blobs),
    ]
    return _field_bytes(1, b"".join(stack_parts))


# ---------------------------------------------------------------------------
# Exact bounded 2D Euclidean Distance Transform (separable vectorized NumPy)
# Exact for all distances <= max_r subpixels; beyond RADIUS*SUPERSAMPLE the
# SDF saturates at 0 or 255 anyway.
# ---------------------------------------------------------------------------
INF = 1e12


def _edt_1d_axis1(f: np.ndarray, max_r: int) -> np.ndarray:
    m, n = f.shape
    padded = np.full((m, n + 2 * max_r), INF, dtype=np.float32)
    padded[:, max_r : max_r + n] = f
    best = f.copy()
    for d in range(1, max_r + 1):
        d2 = np.float32(d * d)
        np.minimum(best, padded[:, max_r - d : max_r - d + n] + d2, out=best)
        np.minimum(best, padded[:, max_r + d : max_r + d + n] + d2, out=best)
    return best


def edt2d(mask_zero_targets: np.ndarray, supersample: int) -> np.ndarray:
    """Exact Euclidean distance (up to RADIUS+1 px) to the nearest False pixel."""
    max_r = (RADIUS + 1) * supersample
    f = np.where(mask_zero_targets, np.float32(INF), np.float32(0.0))
    d1 = _edt_1d_axis1(f, max_r)
    d2 = _edt_1d_axis1(d1.T, max_r).T
    return np.sqrt(d2)


# ---------------------------------------------------------------------------
# Font loading, HarfBuzz shaping, and SDF rendering
# ---------------------------------------------------------------------------
class InstantiatedFace:
    def __init__(self, woff2_path: Path, weight: int):
        tt = instantiateVariableFont(TTFont(str(woff2_path)), {"wght": weight})
        tt.flavor = None
        buf = io.BytesIO()
        tt.save(buf)
        self.ttf_bytes = buf.getvalue()
        self.tt = tt
        self.cmap: dict[int, str] = tt.getBestCmap()
        self.upm: int = tt["head"].unitsPerEm
        self.ascent: int = tt["hhea"].ascent
        self.scale_24: float = FONT_SIZE / self.upm
        self.ascender_24: int = round(self.ascent * self.scale_24)
        self.hb_face = hb.Face(self.ttf_bytes)
        self.hb_font = hb.Font(self.hb_face)
        self.hb_font.scale = (self.upm, self.upm)
        self.ft_face = freetype.Face(io.BytesIO(self.ttf_bytes))
        self.ft_face.set_pixel_sizes(0, FONT_SIZE * SUPERSAMPLE)

    def measure_baseline_bar_top(self) -> float:
        """Height (in 24px units) of the cursive connecting bar on joining glyphs."""
        glyf = self.tt["glyf"]
        hmtx = self.tt["hmtx"]
        for candidate in ("uni0644.medi", "uni066E.medi", "uni0627.fina"):
            if candidate in glyf:
                g = glyf[candidate]
                adv, _ = hmtx[candidate]
                coords, _, _ = g.getCoordinates(glyf)
                ys = sorted(set(y for x, y in coords if x >= adv - 10 and y > 0))
                if ys:
                    return ys[0] * self.scale_24
        return 112.0 * self.scale_24

    def shape_text(
        self,
        text: str,
        *,
        arabic: bool,
        features: dict[str, bool] | None = None,
    ) -> tuple[list[tuple[int, int, int, int]], int]:
        """Returns ([(gid, x_off_fu, y_off_fu, x_adv_fu), ...], total_adv_fu)."""
        hbuf = hb.Buffer()
        hbuf.add_str(text)
        if arabic:
            hbuf.direction = "rtl"
            hbuf.script = "Arab"
            hbuf.language = "fa"
        else:
            hbuf.direction = "ltr"
            hbuf.script = "Latn"
            hbuf.language = "en"
        hb.shape(self.hb_font, hbuf, features or {})
        items: list[tuple[int, int, int, int]] = []
        total_adv = 0
        for info, pos in zip(hbuf.glyph_infos, hbuf.glyph_positions):
            items.append((info.codepoint, pos.x_offset, pos.y_offset, pos.x_advance))
            total_adv += pos.x_advance
        return items, total_adv


def joining_sides(cp: int) -> tuple[bool, bool]:
    """Returns (joins_left, joins_right) in visual LTR coordinates."""
    if cp == 0x0640:  # Arabic Tatweel
        return True, True
    if not (0xFB50 <= cp <= 0xFDFF or 0xFE70 <= cp <= 0xFEFF):
        return False, False
    decomp = unicodedata.decomposition(chr(cp))
    if decomp.startswith("<initial>"):
        return True, False
    if decomp.startswith("<medial>"):
        return True, True
    if decomp.startswith("<final>"):
        return False, True
    return False, False


def resolve_shaped_glyph(
    cp: int,
    ar: InstantiatedFace,
    la: InstantiatedFace,
) -> tuple[InstantiatedFace, list[tuple[int, int, int, int]], int] | None:
    """Resolve codepoint to (face, shaped_components, total_adv_fu) or None."""
    use_latin_first = cp < 0x0600 or (0x2010 <= cp <= 0x26FF)
    if use_latin_first and cp in la.cmap:
        items, adv = la.shape_text(chr(cp), arabic=False)
        if items and all(gid != 0 for gid, _, _, _ in items):
            return la, items, adv

    if cp in ar.cmap:
        is_ar = cp >= 0x0600
        items, adv = ar.shape_text(chr(cp), arabic=is_ar)
        if items and all(gid != 0 for gid, _, _, _ in items):
            return ar, items, adv

    if not use_latin_first and cp in la.cmap:
        items, adv = la.shape_text(chr(cp), arabic=False)
        if items and all(gid != 0 for gid, _, _, _ in items):
            return la, items, adv

    # Fallback: synthesize missing Arabic Presentation Forms from GSUB
    # isol/init/medi/fina/rlig features on the base codepoint(s).
    if 0xFB50 <= cp <= 0xFDFF or 0xFE70 <= cp <= 0xFEFF:
        decomp = unicodedata.decomposition(chr(cp))
        parts = decomp.split()
        if len(parts) >= 2 and parts[0] in DECOMP_TAG_TO_FEAT:
            feat = DECOMP_TAG_TO_FEAT[parts[0]]
            bases = [int(p, 16) for p in parts[1:]]
            if all(b in ar.cmap for b in bases):
                if len(bases) == 1:
                    feats = {"isol": False, "init": False, "medi": False, "fina": False, feat: True}
                    items, adv = ar.shape_text(chr(bases[0]), arabic=True, features=feats)
                    if items and all(gid != 0 for gid, _, _, _ in items):
                        return ar, items, adv
                elif len(bases) == 2 and bases[0] == 0x0644 and bases[1] in (0x0622, 0x0623, 0x0625, 0x0627):
                    # Lam-Alef required ligatures
                    feats = {"rlig": True, "isol": feat == "isol", "fina": feat == "fina"}
                    text = "".join(chr(b) for b in bases)
                    items, adv = ar.shape_text(text, arabic=True, features=feats)
                    if items and all(gid != 0 for gid, _, _, _ in items):
                        return ar, items, adv
    return None


def render_glyph_sdf(
    cp: int,
    face: InstantiatedFace,
    components: list[tuple[int, int, int, int]],
    total_adv_fu: int,
    ascender: int,
    bar_top_px: float,
    supersample: int = SUPERSAMPLE,
) -> bytes | None:
    """Rasterize HarfBuzz-shaped components at supersample x and build SDF PBF entry."""
    scale = face.scale_24
    adv_f = total_adv_fu * scale
    joins_left, joins_right = joining_sides(cp)

    if total_adv_fu == 0:
        adv_int = 0
        sx = 1.0
        dx_px = 0.0
    else:
        adv_int = max(1, round(adv_f))
        if joins_left and joins_right:
            # Align both left join (x=0) and right join (x=adv_int) cleanly.
            sx = adv_int / adv_f
            dx_px = 0.0
        elif joins_right:
            # Align right join edge exactly to x=adv_int.
            sx = 1.0
            dx_px = adv_int - adv_f
        else:
            sx = 1.0
            dx_px = 0.0

    # Render each HarfBuzz-positioned component via FreeType at supersample x.
    ft = face.ft_face
    ft.set_pixel_sizes(0, FONT_SIZE * supersample)
    matrix = freetype.Matrix(int(round(sx * 0x10000)), 0, 0, 0x10000)
    rendered: list[tuple[int, int, np.ndarray]] = []
    pen_fu = 0
    try:
        for gid, x_off_fu, y_off_fu, x_adv_fu in components:
            pos_x_sub = (dx_px + (pen_fu + x_off_fu) * scale * sx) * supersample
            pos_y_sub = (y_off_fu * scale) * supersample
            pen_fu += x_adv_fu

            ix = int(math.floor(pos_x_sub))
            iy = int(math.floor(pos_y_sub))
            fx_26_6 = int(round((pos_x_sub - ix) * 64.0))
            fy_26_6 = int(round((pos_y_sub - iy) * 64.0))

            ft.set_transform(matrix, freetype.Vector(fx_26_6, fy_26_6))
            ft.load_glyph(gid, freetype.FT_LOAD_NO_HINTING | freetype.FT_LOAD_RENDER)
            bmp = ft.glyph.bitmap
            if bmp.width == 0 or bmp.rows == 0:
                continue
            arr = np.frombuffer(bytes(bmp.buffer), dtype=np.uint8).reshape((bmp.rows, bmp.width))
            x0 = ix + ft.glyph.bitmap_left
            # FreeType bitmap_top is distance upward from baseline to top edge.
            y_top = iy + ft.glyph.bitmap_top
            rendered.append((x0, y_top, arr))
    except freetype.FT_Exception:
        if supersample > 2:
            return render_glyph_sdf(cp, face, components, total_adv_fu, ascender, bar_top_px, supersample=2)
        if supersample > 1:
            return render_glyph_sdf(cp, face, components, total_adv_fu, ascender, bar_top_px, supersample=1)
        return None

    if not rendered:
        # Empty glyph (e.g., invisible control or blank glyph with advance).
        return encode_glyph(cp, b"", 0, 0, 0, -ascender, adv_int)

    min_x_sub = min(x0 for x0, _, _ in rendered)
    max_x_sub = max(x0 + arr.shape[1] for x0, _, arr in rendered)
    max_y_sub = max(y_top for _, y_top, _ in rendered)
    min_y_sub = min(y_top - arr.shape[0] for _, y_top, arr in rendered)

    # Expand canvas slightly for optional baseline connector extensions.
    extra_l = int(math.ceil(JOIN_OVERLAP_LEFT * supersample)) + 2 if joins_left else 0
    extra_r = int(math.ceil(JOIN_OVERLAP_RIGHT * supersample)) + 2 if joins_right else 0
    if joins_left:
        min_x_sub = min(min_x_sub, -extra_l)
    if joins_right:
        max_x_sub = max(max_x_sub, adv_int * supersample + extra_r)

    # Compute 1x integer bounding box (tight around outlines + connector stubs).
    # First composite into a working supersampled grid to locate true ink and
    # apply baseline bar extensions cleanly.
    pad_sub = (BUFFER + RADIUS + 4) * supersample
    gx0 = min_x_sub - pad_sub
    gx1 = max_x_sub + pad_sub
    gy_top = max_y_sub + pad_sub
    gy_bot = min_y_sub - pad_sub

    canvas = np.zeros((gy_top - gy_bot, gx1 - gx0), dtype=np.uint8)
    for x0, y_top, arr in rendered:
        r0 = gy_top - y_top
        c0 = x0 - gx0
        h, w = arr.shape
        np.maximum(canvas[r0 : r0 + h, c0 : c0 + w], arr, out=canvas[r0 : r0 + h, c0 : c0 + w])

    binary = canvas >= 128

    # Extend the flat baseline connecting bar on joining sides ONLY across rows
    # that are already solid at the exact join plane (x=0 or x=adv_int).
    bar_row_top = gy_top - int(math.ceil((bar_top_px + 0.35) * supersample))
    bar_row_bot = gy_top - int(math.floor(-0.35 * supersample))
    bar_row_top = max(0, bar_row_top)
    bar_row_bot = min(binary.shape[0], bar_row_bot)

    if joins_right and bar_row_bot > bar_row_top:
        join_col = adv_int * supersample - gx0
        probe_l = max(0, join_col - int(0.35 * supersample))
        probe_r = min(binary.shape[1], join_col + 2)
        solid_rows = binary[bar_row_top:bar_row_bot, probe_l:probe_r].any(axis=1)
        if solid_rows.any():
            ext_end = min(binary.shape[1], join_col + int(round(JOIN_OVERLAP_RIGHT * supersample)))
            ext_start = max(0, join_col - 2)
            binary[bar_row_top:bar_row_bot, ext_start:ext_end] |= solid_rows[:, None]

    if joins_left and bar_row_bot > bar_row_top:
        join_col = 0 - gx0
        probe_l = max(0, join_col - 2)
        probe_r = min(binary.shape[1], join_col + int(0.35 * supersample))
        solid_rows = binary[bar_row_top:bar_row_bot, probe_l:probe_r].any(axis=1)
        if solid_rows.any():
            ext_start = max(0, join_col - int(round(JOIN_OVERLAP_LEFT * supersample)))
            ext_end = min(binary.shape[1], join_col + 2)
            binary[bar_row_top:bar_row_bot, ext_start:ext_end] |= solid_rows[:, None]

    ys, xs = np.nonzero(binary)
    if len(xs) == 0:
        return encode_glyph(cp, b"", 0, 0, 0, -ascender, adv_int)

    # Tight 1x integer glyph metrics box around the final binary silhouette.
    ink_min_x_sub = int(xs.min()) + gx0
    ink_max_x_sub = int(xs.max()) + 1 + gx0
    ink_max_y_sub = gy_top - int(ys.min())
    ink_min_y_sub = gy_top - (int(ys.max()) + 1)

    left = int(math.floor(ink_min_x_sub / supersample))
    right = int(math.ceil(ink_max_x_sub / supersample))
    top_bl = int(math.ceil(ink_max_y_sub / supersample))
    bot_bl = int(math.floor(ink_min_y_sub / supersample))

    width = right - left
    height = top_bl - bot_bl
    top = top_bl - ascender

    # Crop working mask around the SDF output window (+ RADIUS margin for exact EDT).
    out_w = width + 2 * BUFFER
    out_h = height + 2 * BUFFER
    margin = (RADIUS + 1) * supersample

    win_x0 = (left - BUFFER) * supersample - margin
    win_x1 = (right + BUFFER) * supersample + margin
    win_y_top = (top_bl + BUFFER) * supersample + margin
    win_y_bot = (bot_bl - BUFFER) * supersample - margin

    # Copy into cropped window (guaranteed in bounds because pad_sub >= BUFFER + RADIUS + 4).
    crop_r0 = gy_top - win_y_top
    crop_r1 = gy_top - win_y_bot
    crop_c0 = win_x0 - gx0
    crop_c1 = win_x1 - gx0
    sub_mask = binary[crop_r0:crop_r1, crop_c0:crop_c1]

    # Exact signed Euclidean distance in subpixels (0.0 on the exact boundary).
    dist_out = edt2d(~sub_mask, supersample)
    dist_in = edt2d(sub_mask, supersample)
    signed_sub = np.where(sub_mask, -(dist_in - 0.5), dist_out - 0.5)

    # Sample at the exact center of each 1x output pixel.
    if supersample >= 2:
        half = supersample // 2
        r_centers = margin + np.arange(out_h) * supersample + half
        c_centers = margin + np.arange(out_w) * supersample + half
        sampled_sub = 0.25 * (
            signed_sub[np.ix_(r_centers - 1, c_centers - 1)]
            + signed_sub[np.ix_(r_centers - 1, c_centers)]
            + signed_sub[np.ix_(r_centers, c_centers - 1)]
            + signed_sub[np.ix_(r_centers, c_centers)]
        )
    else:
        r_centers = margin + np.arange(out_h)
        c_centers = margin + np.arange(out_w)
        sampled_sub = signed_sub[np.ix_(r_centers, c_centers)]
    signed_px = sampled_sub / supersample

    # MapLibre SDF shader uses inner_edge = 192/256 = 0.75, SDF_PX = 8.0.
    sdf = np.clip(np.round(192.0 - (256.0 / RADIUS) * signed_px), 0, 255).astype(np.uint8)
    return encode_glyph(cp, sdf.tobytes(), width, height, left, top, adv_int)


def collect_codepoints(ar: InstantiatedFace, la: InstantiatedFace) -> list[int]:
    cps = set(ar.cmap.keys()) | set(la.cmap.keys()) | ZERO_WIDTH_CHARS | SPACE_CHARS
    # Also scan Arabic Presentation Forms A/B for any single-char or lam-alef
    # forms we can synthesize from GSUB features.
    for cp in list(range(0xFB50, 0xFE00)) + list(range(0xFE70, 0xFF00)):
        if cp in cps:
            continue
        decomp = unicodedata.decomposition(chr(cp))
        parts = decomp.split()
        if len(parts) >= 2 and parts[0] in DECOMP_TAG_TO_FEAT:
            bases = [int(p, 16) for p in parts[1:]]
            if len(bases) == 1 and bases[0] in ar.cmap:
                cps.add(cp)
            elif len(bases) == 2 and bases[0] == 0x0644 and bases[1] in (0x0622, 0x0623, 0x0625, 0x0627):
                cps.add(cp)
    return sorted(cp for cp in cps if 0 <= cp <= 0xFFFF)


def generate_fontstack(name: str, weight: int) -> None:
    ar = InstantiatedFace(ARABIC_FONT_PATH, weight)
    la = InstantiatedFace(LATIN_FONT_PATH, weight)
    ascender = ar.ascender_24
    bar_top_px = ar.measure_baseline_bar_top()

    # Measure space advance from Latin font.
    _, space_adv_fu = la.shape_text(" ", arabic=False)
    space_adv = max(1, round(space_adv_fu * la.scale_24))

    cps = collect_codepoints(ar, la)
    by_range: dict[int, list[bytes]] = {}
    total_glyphs = 0

    for cp in cps:
        range_start = (cp // 256) * 256
        if cp in ZERO_WIDTH_CHARS:
            blob = encode_glyph(cp, b"", 0, 0, 0, -ascender, 0)
        elif cp in SPACE_CHARS:
            blob = encode_glyph(cp, b"", 0, 0, 0, -ascender, space_adv)
        else:
            resolved = resolve_shaped_glyph(cp, ar, la)
            if resolved is None:
                continue
            face, items, total_adv_fu = resolved
            blob = render_glyph_sdf(cp, face, items, total_adv_fu, ascender, bar_top_px)
            if blob is None:
                continue
        by_range.setdefault(range_start, []).append(blob)
        total_glyphs += 1

    out_dir = OUT_ROOT / name
    out_dir.mkdir(parents=True, exist_ok=True)
    # Remove any stale range PBFs so regeneration is deterministic.
    for old in out_dir.glob("*.pbf"):
        old.unlink()

    total_bytes = 0
    for start, blobs in sorted(by_range.items()):
        range_str = f"{start}-{start + 255}"
        pbf = encode_fontstack(name, range_str, blobs)
        out_path = out_dir / f"{range_str}.pbf"
        out_path.write_bytes(pbf)
        total_bytes += len(pbf)

    print(
        f"{name} (wght={weight}): {total_glyphs} glyphs across "
        f"{len(by_range)} ranges ({total_bytes / 1024:.1f} KiB, ascender={ascender}, bar={bar_top_px:.2f}px)"
    )


def main() -> None:
    if not ARABIC_FONT_PATH.exists() or not LATIN_FONT_PATH.exists():
        raise SystemExit("Estedad woff2 fonts not found under apps/web/public/fonts/")
    for name, weight in FONTSTACKS:
        generate_fontstack(name, weight)


if __name__ == "__main__":
    main()
