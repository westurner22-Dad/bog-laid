#!/usr/bin/env python3
"""Chroma-key a painted gear sprite (flat #00FF00 or #FF00FF background) to a trimmed transparent PNG.
   python3 app/tools/key_sprite.py in.jpg out.png [--max 480]   (.webp keeps alpha and is ~10x smaller)"""
import sys, numpy as np
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]; mx = int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 480
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
# background colour = median of the border pixels
border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]); bg = np.median(border, axis=0)
green = bg[1] > bg[0] and bg[1] > bg[2]
key = (g - np.maximum(r, b)) if green else (np.minimum(r, b) - g)          # how "screen-coloured" a pixel is
alpha = np.clip(1.0 - (key - 16) / 30.0, 0, 1)                               # >46 = transparent, <16 = opaque (catches dark green spill inside collars)
# despill: pull the screen channel down to the others where it dominates
if green: a[..., 1] = np.minimum(g, np.maximum(r, b) + 8)
else: a[..., 0] = np.minimum(r, g + 30); a[..., 2] = np.minimum(b, g + 30)
A = Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); out.putalpha(A)
bb = out.getbbox(); out = out.crop(bb) if bb else out
out.thumbnail((mx, mx), Image.LANCZOS)
if dst.endswith('.webp'): out.save(dst, quality=86, method=6)
else: out.save(dst, optimize=True)
print(dst, out.size)
