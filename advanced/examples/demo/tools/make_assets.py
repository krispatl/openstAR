"""Generate the demo assets: a feature-dense test-card poster (image target), a small GLB,
and a stacked-alpha video. Outputs are committed, so you only need this to regenerate.

    python examples/demo/tools/make_assets.py
"""
import json
import math
import random
import struct
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "assets"
OUT.mkdir(parents=True, exist_ok=True)
random.seed(7)

VOID = (5, 5, 8)
CYAN = (0, 240, 255)
MAGENTA = (255, 43, 214)
AMBER = (255, 176, 0)
INK = (232, 247, 255)


def font(size, mono=False):
    names = ["DejaVuSansMono-Bold.ttf" if mono else "DejaVuSans-Bold.ttf"]
    for n in names:
        try:
            return ImageFont.truetype(f"/usr/share/fonts/truetype/dejavu/{n}", size)
        except OSError:
            pass
    return ImageFont.load_default()


def poster(path, w=900, h=1200):
    """High-contrast, non-repeating detail everywhere: what feature trackers like."""
    im = Image.new("RGB", (w, h), VOID)
    d = ImageDraw.Draw(im)
    # fine grid
    for x in range(0, w, 30):
        d.line([(x, 0), (x, h)], fill=(22, 26, 34), width=1)
    for y in range(0, h, 30):
        d.line([(0, y), (w, y)], fill=(22, 26, 34), width=1)
    # scattered shapes, varied sizes / colours / rotations
    for i in range(140):
        cx, cy = random.randint(0, w), random.randint(0, h)
        r = random.choice([6, 9, 14, 20, 32, 48])
        col = random.choice([CYAN, MAGENTA, AMBER, INK, (90, 100, 120)])
        kind = random.random()
        if kind < 0.3:
            d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=random.choice([2, 3, 5]))
        elif kind < 0.55:
            d.rectangle([cx - r, cy - r * 0.6, cx + r, cy + r * 0.6], fill=col)
        elif kind < 0.8:
            a = random.random() * math.tau
            pts = [(cx + r * math.cos(a + k * math.tau / 3), cy + r * math.sin(a + k * math.tau / 3)) for k in range(3)]
            d.polygon(pts, fill=col)
        else:
            d.line([(cx - r, cy - r), (cx + r, cy + r)], fill=col, width=4)
            d.line([(cx - r, cy + r), (cx + r, cy - r)], fill=col, width=4)
    # big concentric target, off-centre
    for k, col in enumerate([CYAN, VOID, MAGENTA, VOID, AMBER, VOID, INK]):
        rr = 210 - k * 28
        d.ellipse([w * 0.62 - rr, h * 0.36 - rr, w * 0.62 + rr, h * 0.36 + rr], fill=col)
    # wordmark + telemetry text
    d.rectangle([40, 70, w - 40, 200], fill=INK)
    d.text((60, 82), "TETHER", font=font(118), fill=VOID)
    d.text((48, 214), "TEST CARD 01 // IMAGE TARGET // JD 2461334.5", font=font(22, True), fill=CYAN)
    for i in range(14):
        txt = "".join(random.choice("0123456789ABCDEF") for _ in range(24))
        d.text((48, 640 + i * 26), f"{i:02d} {txt}", font=font(19, True), fill=random.choice([INK, CYAN, AMBER]))
    # barcode
    x = 520
    while x < w - 50:
        bw = random.choice([3, 5, 8, 12])
        d.rectangle([x, 660, x + bw, 980], fill=INK)
        x += bw + random.choice([4, 6, 10])
    # colour bars
    bars = [CYAN, MAGENTA, AMBER, INK, (0, 120, 255), (255, 60, 60), (40, 220, 120)]
    for i, col in enumerate(bars):
        d.rectangle([40 + i * 117, 1020, 40 + (i + 1) * 117 - 6, 1110], fill=col)
    d.text((48, 1130), "SIGNAL // POINT CAMERA HERE", font=font(30, True), fill=INK)
    # frame
    d.rectangle([12, 12, w - 12, h - 12], outline=CYAN, width=6)
    im.save(path, quality=92)
    return im


def glb(path):
    """Small GLB: faceted icosahedron with vertex colours + a spin animation (rotation keyframes)."""
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
         (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
         (8, 6, 7), (9, 8, 1)]
    s = 0.1 / math.sqrt(1 + t * t)
    pos, nrm, col = [], [], []
    palette = [CYAN, MAGENTA, AMBER, INK]
    for i, (a, b, c) in enumerate(f):
        pa, pb, pc = [tuple(x * s for x in v[k]) for k in (a, b, c)]
        u = [pb[j] - pa[j] for j in range(3)]
        w_ = [pc[j] - pa[j] for j in range(3)]
        n = (u[1] * w_[2] - u[2] * w_[1], u[2] * w_[0] - u[0] * w_[2], u[0] * w_[1] - u[1] * w_[0])
        ln = math.sqrt(sum(x * x for x in n))
        n = tuple(x / ln for x in n)
        cc = tuple(x / 255 for x in palette[i % 4])
        for p in (pa, pb, pc):
            pos += p
            nrm += n
            col += cc
    nverts = len(pos) // 3
    times = [0.0, 1.0, 2.0, 3.0, 4.0]
    rots = []
    for tt in times:
        a = tt / 4 * math.tau / 2
        rots += [0.0, math.sin(a), 0.0, math.cos(a)]  # quaternion about Y
    blobs = [struct.pack(f"<{len(pos)}f", *pos), struct.pack(f"<{len(nrm)}f", *nrm), struct.pack(f"<{len(col)}f", *col),
             struct.pack(f"<{len(times)}f", *times), struct.pack(f"<{len(rots)}f", *rots)]
    offs, buf = [], b""
    for bl in blobs:
        offs.append(len(buf))
        buf += bl
        buf += b"\0" * ((4 - len(buf) % 4) % 4)
    mins = [min(pos[i::3]) for i in range(3)]
    maxs = [max(pos[i::3]) for i in range(3)]
    doc = {
        "asset": {"version": "2.0", "generator": "tether demo"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "crystal", "mesh": 0, "translation": [0, 0, 0.12]}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2}, "material": 0}]}],
        "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.3, "roughnessFactor": 0.35},
                       "emissiveFactor": [0.05, 0.05, 0.08]}],
        "buffers": [{"byteLength": len(buf)}],
        "bufferViews": [{"buffer": 0, "byteOffset": offs[i], "byteLength": len(blobs[i])} for i in range(5)],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": nverts, "type": "VEC3", "min": mins, "max": maxs},
            {"bufferView": 1, "componentType": 5126, "count": nverts, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": nverts, "type": "VEC3"},
            {"bufferView": 3, "componentType": 5126, "count": len(times), "type": "SCALAR", "min": [0], "max": [4]},
            {"bufferView": 4, "componentType": 5126, "count": len(times), "type": "VEC4"},
        ],
        "animations": [{"name": "spin", "samplers": [{"input": 3, "output": 4, "interpolation": "LINEAR"}],
                        "channels": [{"sampler": 0, "target": {"node": 0, "path": "rotation"}}]}],
    }
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(buf)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        fh.write(struct.pack("<II", len(buf), 0x004E4942) + buf)


def stacked_video(path):
    """4 s loop: colour on top half, alpha mask on bottom half (iOS-friendly transparency)."""
    flt = (
        "nullsrc=s=480x480:d=4:r=30,geq=r='140+115*sin(T*1.57+hypot(X-240,Y-240)/18)':"
        "g='30+30*sin(Y/40+T*3.14)':b='190+65*cos(T*1.57+atan2(Y-240,X-240)*3)'[src];"
        "color=c=black:s=480x480:d=4:r=30,geq=lum='255*lte(hypot(X-240,Y-240),150+40*sin(T*3.14))':cb=128:cr=128[mask];"
        "[src][mask]vstack=inputs=2,format=yuv420p[v]"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-filter_complex", flt, "-map", "[v]", "-c:v", "libx264", "-profile:v", "main",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-crf", "28", str(path)],
        check=True,
    )


if __name__ == "__main__":
    poster(OUT / "poster.jpg")
    glb(OUT / "crystal.glb")
    stacked_video(OUT / "orb-stacked.mp4")
    print("assets →", OUT)
