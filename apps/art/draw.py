#!/usr/bin/env python3
"""The app icon and start picture at every size the phones and the home screen want, from one drawing.

    python apps/art/draw.py && npx @capacitor/assets generate --assetPath apps/art --android --ios --androidProject apps/android --iosProject apps/ios/App
"""
import cairosvg

INK, WHITE, BLUE = "#13202c", "#fcfbf8", "#60abda"
def mark(arrow, tail, k=1.0):
    return f'''<g transform="translate(512 512) scale({2 * k}) translate(-267 -242)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="44">
<path d="M96 196h250M286 122l78 74-78 74" stroke="{arrow}"/><path d="M150 340h196" stroke="{tail}"/><circle cx="416" cy="340" r="22" fill="{tail}" stroke="none"/></g>'''
def svg(body, w=1024): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="{w}" height="{w}">{body}</svg>'
def png(name, body, size): cairosvg.svg2png(bytestring=svg(body).encode(), write_to=name, output_width=size, output_height=size)

fill = lambda c: f'<rect width="1024" height="1024" fill="{c}"/>'
A = "apps/art/"
png(A + "icon-only.png", fill(INK) + mark(WHITE, BLUE), 1024)
png(A + "icon-background.png", fill(INK), 1024)
png(A + "icon-foreground.png", mark(WHITE, BLUE, .78), 1024)       # Android crops to the middle two thirds
for f in ("splash.png", "splash-dark.png"): png(A + f, fill(INK) + mark(WHITE, BLUE, .2), 2732)
png("public/icon-180.png", fill(INK) + mark(WHITE, BLUE), 180); png("public/icon-192.png", fill(INK) + mark(WHITE, BLUE), 192)
png("public/icon-512.png", fill(INK) + mark(WHITE, BLUE), 512); png("public/icon-maskable.png", fill(INK) + mark(WHITE, BLUE, .8), 512)
