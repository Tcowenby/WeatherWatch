"""Generate WeatherWatch app icons with Pillow. Run: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw, ImageFilter
import math, os

OUT = os.path.join(os.path.dirname(__file__), '..', 'app', 'icons')
S = 1024


def make(safe=1.0):
    img = Image.new('RGB', (S, S))
    px = img.load()
    top, bottom = (36, 104, 196), (14, 30, 66)
    for y in range(S):
        t = y / S
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(S):
            px[x, y] = c
    cx, cy = S / 2, S / 2
    k = safe
    # sun glow
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    sx, sy, sr = cx - 110 * k, cy - 120 * k, 170 * k
    gd.ellipse([sx - sr * 1.6, sy - sr * 1.6, sx + sr * 1.6, sy + sr * 1.6], fill=(255, 200, 80, 110))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    img.paste(glow, (0, 0), glow)
    d = ImageDraw.Draw(img, 'RGBA')
    for i in range(10):
        a = i * math.pi / 5
        d.line([sx + math.cos(a) * (sr + 30 * k), sy + math.sin(a) * (sr + 30 * k), sx + math.cos(a) * (sr + 90 * k), sy + math.sin(a) * (sr + 90 * k)], fill=(255, 205, 80, 255), width=int(34 * k))
    d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, 197, 61, 255))
    # cloud
    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    def cloud(dr, ox, oy, fill):
        dr.ellipse([cx - 300 * k + ox, cy + 20 * k + oy, cx - 60 * k + ox, cy + 260 * k + oy], fill=fill)
        dr.ellipse([cx - 160 * k + ox, cy - 110 * k + oy, cx + 160 * k + ox, cy + 210 * k + oy], fill=fill)
        dr.ellipse([cx + 40 * k + ox, cy - 10 * k + oy, cx + 310 * k + ox, cy + 260 * k + oy], fill=fill)
        dr.rounded_rectangle([cx - 180 * k + ox, cy + 110 * k + oy, cx + 200 * k + ox, cy + 260 * k + oy], radius=int(60 * k), fill=fill)
    cloud(sd, 0, 26 * k, (0, 0, 40, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(30))
    img.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(img, 'RGBA')
    cloud(d, 0, 0, (245, 248, 255, 255))
    # privacy shield on cloud
    bx, by, bw = cx + 30 * k, cy + 70 * k, 120 * k
    pts = [(bx, by - bw), (bx + bw * 0.85, by - bw * 0.7), (bx + bw * 0.75, by + bw * 0.25), (bx, by + bw * 0.9), (bx - bw * 0.75, by + bw * 0.25), (bx - bw * 0.85, by - bw * 0.7)]
    d.polygon(pts, fill=(40, 110, 220, 255))
    d.line([(bx - bw * 0.35, by - bw * 0.05), (bx - bw * 0.05, by + bw * 0.28), (bx + bw * 0.42, by - bw * 0.35)], fill=(255, 255, 255, 255), width=int(26 * k), joint='curve')
    return img


os.makedirs(OUT, exist_ok=True)
full = make(1.0)
for name, size in [('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)]:
    full.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)
make(0.76).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'icon-maskable-512.png'), optimize=True)
print('icons written to', os.path.normpath(OUT))
