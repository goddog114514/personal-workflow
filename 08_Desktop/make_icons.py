# -*- coding: utf-8 -*-
import struct, zlib, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icons")

def blend(dst, src, a):
    return tuple(int(d * (1 - a) + s * a) for d, s in zip(dst, src))

def in_rrect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    dx, dy = x - cx, y - cy
    return dx * dx + dy * dy <= r * r

BG_TOP = (42, 40, 36)
BG_BOT = (24, 23, 22)
BAR = (240, 236, 226)
ACC = (217, 119, 87)

def render(S):
    ss = 3
    px = bytearray(S * S * 4)
    bars = [(0.60, 0.72), (0.60, 0.60), (0.60, 0.48)]
    for y in range(S):
        for x in range(S):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sy in range(ss):
                for sx in range(ss):
                    fx = (x + (sx + 0.5) / ss) / S
                    fy = (y + (sy + 0.5) / ss) / S
                    if not in_rrect(fx, fy, 0.035, 0.035, 0.965, 0.965, 0.215):
                        continue
                    t = (fy - 0.035) / 0.93
                    col = tuple(BG_TOP[i] * (1 - t) + BG_BOT[i] * t for i in range(3)) + (1.0,)
                    # bars
                    for bi, (by, bx1) in enumerate(bars):
                        if in_rrect(fx, fy, 0.37, by - 0.045, bx1, by + 0.045, 0.045):
                            col = tuple(BAR) + (1.0,)
                    # accent dots
                    for bi, (by, _) in enumerate(bars):
                        dx, dy = fx - 0.275, fy - by
                        if dx * dx + dy * dy <= 0.038 * 0.038:
                            col = tuple(ACC) + (1.0,)
                    for i in range(4):
                        acc[i] += col[i]
            n = ss * ss
            r, g, b, a = [v / n for v in acc]
            o = (y * S + x) * 4
            px[o] = int(round(r)); px[o + 1] = int(round(g)); px[o + 2] = int(round(b)); px[o + 3] = int(round(a * 255))
    return bytes(px)

def png_bytes(w, h, rgba):
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw.extend(rgba[y * w * 4:(y + 1) * w * 4])
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b''))

def write_ico(path, png):
    hdr = struct.pack('<HHH', 0, 1, 1)
    entry = struct.pack('<BBBBHHII', 0, 0, 0, 0, 1, 32, len(png), 6 + 16)
    open(path, 'wb').write(hdr + entry + png)

for S, name in [(32, '32x32.png'), (128, '128x128.png'), (256, '128x128@2x.png')]:
    data = png_bytes(S, S, render(S))
    open(os.path.join(OUT, name), 'wb').write(data)
big = png_bytes(256, 256, render(256))
open(os.path.join(OUT, 'icon.png'), 'wb').write(big)
write_ico(os.path.join(OUT, 'icon.ico'), big)
print('icons written')
