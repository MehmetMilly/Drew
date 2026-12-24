"""Procedural stick figures (Quick, Draw! has none). Coordinates like the dataset: y down.

`stick(rng)` -> list of (n, 2) float arrays, one per pen stroke. Deliberately sloppy and varied:
round, squashed, square or open heads; faces, hands, feet and hair or none; limbs drawn singly
or in pairs; arms in any pose or missing; line, triangle, box or oval bodies.
"""

import numpy as np


def stick(rng):
    u = rng.uniform
    chance = lambda p: rng.random() < p
    wobble = u(0.3, 2.6)
    strokes = []

    def line(*pts, keep=False):
        """A hand-drawn polyline through pts: a few extra points, each nudged."""
        out = []
        for a, b in zip(pts[:-1], pts[1:]):
            a, b = np.array(a, float), np.array(b, float)
            d = b - a
            normal = np.array([-d[1], d[0]]) / (np.linalg.norm(d) + 1e-6)
            bow = rng.normal(0, 0.05) * np.linalg.norm(d)
            for t in (0, 0.33, 0.67):
                out.append(a + d * t + normal * bow * np.sin(np.pi * t) + rng.normal(0, wobble, 2))
        out.append(np.array(pts[-1], float) + rng.normal(0, wobble, 2))
        out = np.array(out)
        if not keep:
            strokes.append(out)
        return out

    def oval(cx, cy, rx, ry, a0=None, sweep=None, n=18, square=1.0):
        a0 = u(0, 2 * np.pi) if a0 is None else a0
        sweep = 2 * np.pi * u(0.9, 1.15) if sweep is None else sweep
        a = a0 + np.linspace(0, sweep, n) * (1 if chance(0.5) else -1)
        c, s = np.cos(a), np.sin(a)
        c, s = np.sign(c) * np.abs(c) ** square, np.sign(s) * np.abs(s) ** square
        phase, lump = u(0, 6.3), u(0, 0.1)
        r = 1 + lump * np.sin(2 * a + phase) + np.linspace(0, rng.normal(0, 0.08), n)
        pts = np.stack([cx + rx * r * c, cy + ry * r * s], 1) + rng.normal(0, wobble * 0.6, (n, 2))
        strokes.append(pts)

    # Proportions.
    hr = u(10, 34)
    hx, hy = 0.0, 0.0
    squash = np.exp(rng.normal(0, 0.18))
    rx, ry = hr / np.sqrt(squash), hr * np.sqrt(squash)
    torso = hr * u(1.3, 4.2)
    arm = hr * u(1.0, 3.0)
    leg = hr * u(1.2, 4.0)
    lean = rng.normal(0, 0.1)

    # Head.
    kind = rng.random()
    if kind < 0.84:
        oval(hx, hy, rx, ry)
    elif kind < 0.89:
        oval(hx, hy, rx, ry, square=u(0.15, 0.45), n=26)  # boxy head
    elif kind < 0.94:
        oval(hx, hy, rx, ry, sweep=2 * np.pi * u(0.72, 0.9))  # left open
    elif kind < 0.97:
        oval(hx, hy, rx, ry, sweep=2 * np.pi * u(1.4, 2.2), n=34)  # gone round twice
    else:
        t = np.linspace(0, u(4, 7), 24)  # scribbled-in head
        strokes.append(np.stack([hx + rx * np.sin(t * 2.3), hy - ry + 2 * ry * t / t[-1]], 1) + rng.normal(0, wobble, (24, 2)))
        oval(hx, hy, rx, ry)

    neck = np.array([hx + rng.normal(0, wobble), hy + ry])
    if chance(0.12):
        neck = neck + [0, hr * u(-0.25, 0.25)]  # gap or overlap under the head
    down = np.array([np.sin(lean), np.cos(lean)])
    hip = neck + down * torso
    shoulder = neck + down * torso * u(0.08, 0.4)

    # Torso.
    body = rng.random()
    hips = [hip, hip]
    if body < 0.8:
        line(neck, hip)
    elif body < 0.87:  # triangle dress or shirt
        w = hr * u(0.7, 1.6)
        a, b = hip + [-w, 0], hip + [w, 0]
        line(neck, a, b, neck)
        shoulder = neck + down * torso * u(0.25, 0.5)
        hips = [hip + [-w * u(0.2, 0.6), 0], hip + [w * u(0.2, 0.6), 0]]
    elif body < 0.93:  # box
        w = hr * u(0.45, 1.1)
        line(neck + [-w, 0], neck + [w, 0], hip + [w, 0], hip + [-w, 0], neck + [-w, 0])
        hips = [hip + [-w * u(0.4, 1), 0], hip + [w * u(0.4, 1), 0]]
    else:
        w = hr * u(0.4, 1.0)
        oval(*(neck + down * torso / 2), w, torso / 2)
        hips = [hip + [-w * 0.5, -torso * 0.05], hip + [w * 0.5, -torso * 0.05]]

    # Arms: angle measured from straight down, outwards.
    pose = rng.integers(5)
    hands = []
    arms = []
    for side in (-1, 1):
        ang = [u(0.3, 1.1), u(1.3, 1.85), u(2.0, 2.8), u(0.15, 2.8), u(1.0, 2.0)][pose]
        ang += rng.normal(0, 0.15)
        d = np.array([side * np.sin(ang), np.cos(ang)])
        length = arm * u(0.85, 1.15)
        root = shoulder.copy()
        if body >= 0.87:
            root[0] += side * hr * 0.5
        if chance(0.22):  # bent elbow
            elbow = root + d * length * 0.5
            a2 = ang + u(-1.3, 1.3)
            end = elbow + np.array([side * np.sin(a2), np.cos(a2)]) * length * 0.5
            arms.append([root, elbow, end])
        else:
            arms.append([root, root + d * length])
        hands.append((arms[-1][-1], d))
    if chance(0.06):
        gone = rng.integers(2)
        del arms[gone], hands[gone]
    if len(arms) == 2 and chance(0.4):
        line(*arms[0][::-1], *arms[1])  # both arms in one go
    else:
        for a in arms:
            line(*a)

    # Legs.
    spread = u(0.12, 0.8)
    feet = []
    legs = []
    for side, root in zip((-1, 1), hips):
        ang = spread + rng.normal(0, 0.12)
        d = np.array([side * np.sin(ang), np.cos(ang)])
        length = leg * u(0.9, 1.1)
        if chance(0.2):  # bent knee
            knee = root + d * length * 0.5
            a2 = ang + u(-1.0, 1.0)
            end = knee + np.array([side * np.sin(a2), np.cos(a2)]) * length * 0.5
            legs.append([root, knee, end])
        else:
            legs.append([root, root + d * length])
        feet.append((legs[-1][-1], side))
    if chance(0.5):
        line(*legs[0][::-1], *legs[1])
    else:
        for a in legs:
            line(*a)

    if chance(0.28):
        for p, side in feet:
            if chance(0.75):
                line(p, p + [side * hr * u(0.3, 0.7), rng.normal(0, hr * 0.08)])
            else:
                oval(p[0] + side * hr * 0.2, p[1], hr * u(0.2, 0.4), hr * u(0.1, 0.25), n=10)
    if chance(0.18):
        for p, d in hands:
            if chance(0.5):
                r = hr * u(0.1, 0.28)
                oval(*(p + d * r), r, r, n=9)
            else:
                for a in (-0.6, 0, 0.6):
                    c, s = np.cos(a), np.sin(a)
                    line(p, p + hr * 0.3 * np.array([c * d[0] - s * d[1], s * d[0] + c * d[1]]))

    # Face.
    if chance(0.45):
        ey = hy - ry * u(0.05, 0.4)
        ex = rx * u(0.25, 0.5)
        er = hr * u(0.02, 0.14)
        for side in (-1, 1):
            oval(hx + side * ex, ey, er, er, n=6)
        if chance(0.82):
            my = hy + ry * u(0.25, 0.55)
            mw = rx * u(0.25, 0.65)
            m = rng.random()
            if m < 0.12:
                line((hx - mw, my), (hx + mw, my))
            elif m < 0.2:
                oval(hx, my, mw * 0.4, mw * 0.4, n=8)
            else:
                bend = hr * u(0.12, 0.35) * (1 if m < 0.9 else -1)
                line((hx - mw, my - bend / 2), (hx - mw / 2, my + bend / 3), (hx, my + bend / 2), (hx + mw / 2, my + bend / 3), (hx + mw, my - bend / 2))
        if chance(0.1):
            line((hx, ey), (hx + hr * 0.1, hy + ry * 0.15))
    if chance(0.18):  # hair
        for a in np.linspace(-u(0.4, 1.3), u(0.4, 1.3), rng.integers(3, 9)):
            d = np.array([np.sin(a), -np.cos(a)])
            root = np.array([hx, hy]) + d * [rx, ry]
            line(root, root + (d + rng.normal(0, 0.35, 2)) * hr * u(0.25, 0.8))
    elif chance(0.05):  # hat
        y = hy - ry
        w = rx * u(0.8, 1.3)
        line((hx - w * 1.4, y), (hx + w * 1.4, y))
        line((hx - w * 0.8, y), (hx - w * 0.6, y - hr * 0.9), (hx + w * 0.6, y - hr * 0.9), (hx + w * 0.8, y))

    # Fit into the dataset's 0..255 box, sometimes squat or lanky.
    every = np.concatenate(strokes)
    lo = every.min(0)
    aspect = np.exp(rng.normal(0, 0.16))
    scaled = [(s - lo) * [aspect, 1] for s in strokes]
    top = max(s.max() for s in scaled)
    return [s * (255 / top) for s in scaled]
