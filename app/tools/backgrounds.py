#!/usr/bin/env python3
"""Phase 3 scene backgrounds in the Phase 0 style (flat layered silhouettes, Tavern Ledger palette, low detail
under the text band): temple (Waukeen's bank-cathedral) and tavern (Leaking Tankard II). Copies the Phase 0
forest/city/underground too. -> app/assets/bg/<id>.svg/.png (1080x440)"""
import os, sys, shutil, random, math, cairosvg
HERE = os.path.dirname(os.path.abspath(__file__)); P0 = os.path.join(HERE, '..', '..', 'phase0')
W, H = 1080, 440
def temple():
    r = random.Random(11)
    s = f'<defs><radialGradient id="g" cx=".5" cy=".38" r=".7"><stop offset="0" stop-color="#f7d48a"/><stop offset=".35" stop-color="#c9822e"/><stop offset=".75" stop-color="#5a3520"/><stop offset="1" stop-color="#24170f"/></radialGradient></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
    # dome ribs + rose window
    cx, cy = 540, 150
    s += ''.join(f'<line x1="{cx}" y1="{cy}" x2="{cx + 700*math.cos(a):.0f}" y2="{cy + 700*math.sin(a):.0f}" stroke="#7a4a2a" stroke-width="6" opacity=".55"/>' for a in [math.pi*(1+k/10) for k in range(11)])
    cols = ['#8e1b3a', '#2f4fa8', '#c9a227', '#2e4a26', '#4b2e6b']
    for k in range(12):
        a0, a1 = 2*math.pi*k/12, 2*math.pi*(k+1)/12
        s += f'<path d="M{cx},{cy} L{cx+92*math.cos(a0):.1f},{cy+92*math.sin(a0):.1f} A92,92 0 0 1 {cx+92*math.cos(a1):.1f},{cy+92*math.sin(a1):.1f}Z" fill="{cols[k%5]}" stroke="#2b1c12" stroke-width="4" opacity=".9"/>'
    s += f'<circle cx="{cx}" cy="{cy}" r="34" fill="#f7d48a" stroke="#2b1c12" stroke-width="5"/><circle cx="{cx}" cy="{cy}" r="16" fill="none" stroke="#8a5a1e" stroke-width="5"/><circle cx="{cx}" cy="{cy}" r="96" fill="none" stroke="#2b1c12" stroke-width="7"/>'
    # light shafts
    s += ''.join(f'<polygon points="{cx-30+d},{cy+60} {cx+30+d},{cy+60} {cx+170+d*2.4},{H} {cx-170+d*2.4},{H}" fill="#fff3c4" opacity=".09"/>' for d in (-60, 0, 60))
    # colonnade
    for x in list(range(40, 380, 84)) + list(range(700, 1060, 84)):
        s += f'<rect x="{x}" y="150" width="34" height="290" fill="#4a2f1e"/><rect x="{x-7}" y="140" width="48" height="14" fill="#4a2f1e"/><rect x="{x-7}" y="420" width="48" height="20" fill="#3a2414"/>'
    s += '<rect x="0" y="120" width="1080" height="24" fill="#3a2414"/>'
    # coin-stack offerings + the gold altar
    for x in (300, 360, 720, 780):
        h = r.randint(3, 7); s += ''.join(f'<ellipse cx="{x}" cy="{404-i*7}" rx="18" ry="5" fill="#e8b84a" stroke="#6d4c29" stroke-width="2"/>' for i in range(h))
    s += '<rect x="410" y="350" width="260" height="60" rx="6" fill="#c9a227" stroke="#5a3520" stroke-width="5"/><rect x="390" y="336" width="300" height="20" rx="4" fill="#e8c468" stroke="#5a3520" stroke-width="5"/>'
    s += '<circle cx="540" cy="380" r="16" fill="none" stroke="#7a4a1e" stroke-width="5"/><ellipse cx="540" cy="333" rx="120" ry="10" fill="#fff3c4" opacity=".35"/>'
    s += '<rect x="0" y="410" width="1080" height="30" fill="#24170f"/>'
    return s
def tavern():
    r = random.Random(23)
    s = f'<defs><radialGradient id="g" cx=".5" cy=".55" r=".75"><stop offset="0" stop-color="#b8743a"/><stop offset=".55" stop-color="#5a3520"/><stop offset="1" stop-color="#1e140e"/></radialGradient></defs><rect width="{W}" height="{H}" fill="url(#g)"/>'
    # back wall planks + ceiling beams
    s += ''.join(f'<line x1="{x}" y1="0" x2="{x}" y2="300" stroke="#3e2a1e" stroke-width="3" opacity=".6"/>' for x in range(0, W, 54))
    s += ''.join(f'<rect x="0" y="{y}" width="{W}" height="20" fill="#2b1c12"/>' for y in (18,)) + ''.join(f'<rect x="{x}" y="0" width="22" height="70" fill="#2b1c12"/>' for x in range(60, W, 240))
    # shelves with bottles; one conspicuous empty spot (Harold's)
    for y in (120, 190):
        s += f'<rect x="200" y="{y}" width="680" height="10" fill="#2b1c12"/>'
        x = 214
        while x < 860:
            if y == 120 and 500 < x < 600: x += 18; continue
            h = r.randint(26, 48); c = r.choice(['#2e4a26', '#5a1420', '#6d4c29', '#1e3a4a', '#8a6438'])
            s += f'<rect x="{x}" y="{y-h}" width="14" height="{h}" rx="3" fill="{c}"/><rect x="{x+4}" y="{y-h-9}" width="6" height="10" fill="{c}"/>'; x += r.randint(18, 30)
    s += '<rect x="520" y="74" width="62" height="46" rx="6" fill="none" stroke="#f0d58a" stroke-width="2" stroke-dasharray="6 5" opacity=".7"/>'
    # hanging lamps
    for x in (170, 410, 910): s += f'<line x1="{x}" y1="38" x2="{x}" y2="96" stroke="#1e140e" stroke-width="3"/><circle cx="{x}" cy="110" r="60" fill="#f7c46a" opacity=".16"/><path d="M{x-14},96 h28 l-6,24 h-16z" fill="#f7c46a" stroke="#1e140e" stroke-width="3"/>'
    # barrels left, door right
    for x, y in ((40, 300), (110, 300), (75, 236)): s += f'<ellipse cx="{x}" cy="{y+34}" rx="34" ry="44" fill="#6d4c29" stroke="#2b1c12" stroke-width="4"/><line x1="{x-34}" y1="{y+22}" x2="{x+34}" y2="{y+22}" stroke="#2b1c12" stroke-width="4"/><line x1="{x-34}" y1="{y+48}" x2="{x+34}" y2="{y+48}" stroke="#2b1c12" stroke-width="4"/>'
    s += '<path d="M960,300 V170 Q1010,120 1060,170 V300z" fill="#2b1c12"/><rect x="972" y="190" width="76" height="110" fill="#4a2f1e"/>'
    # the bar counter + tankards
    s += '<rect x="150" y="290" width="780" height="26" rx="5" fill="#8a6438" stroke="#2b1c12" stroke-width="5"/><rect x="170" y="314" width="740" height="96" fill="#5a3a22" stroke="#2b1c12" stroke-width="5"/>'
    s += ''.join(f'<rect x="{x}" y="320" width="5" height="90" fill="#3e2a1e"/>' for x in range(210, 900, 70))
    for x in (260, 330, 640, 760): s += f'<rect x="{x}" y="258" width="26" height="32" rx="4" fill="#c9a227" stroke="#2b1c12" stroke-width="3"/><path d="M{x+26},266 q12,0 12,10 q0,10 -12,10" fill="none" stroke="#2b1c12" stroke-width="3"/><ellipse cx="{x+13}" cy="258" rx="14" ry="5" fill="#fff3c4"/>'
    # leaks (it's tradition)
    s += ''.join(f'<path d="M{x},40 q5,9 0,15 q-5,-6 0,-15z" fill="#7fb3c8" opacity=".75"/>' for x in (380, 700))
    s += '<rect x="0" y="410" width="1080" height="30" fill="#1e140e"/>'
    return s
if __name__ == '__main__':
    out = os.path.join(HERE, '..', 'assets', 'bg'); os.makedirs(out, exist_ok=True)
    for n, f in [('temple', temple), ('tavern', tavern)]:
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{f()}</svg>'
        p = os.path.join(out, n + '.svg'); open(p, 'w').write(svg); cairosvg.svg2png(url=p, write_to=p[:-4] + '.png', output_width=720, output_height=293)
    for n in ('forest', 'city', 'underground'):
        cairosvg.svg2png(url=os.path.join(P0, 'assets', 'bg', n + '.svg'), write_to=os.path.join(out, n + '.png'), output_width=720, output_height=293)
    print('ok')
