"""Packs the downloaded ndjson into one compact data.npz, adds the stick figures, splits.

    python -I tools/guess/prep.py <raw-dir> <data.npz>

The raw files are untrusted: they are only ever parsed with json.loads and range-checked.
"""

import json
import re
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from stick import stick  # noqa: E402

PER_TEST, PER_VAL = 300, 100
STICK_SYNTH, STICK_YOGA = 16000, 4000
MAX_POINTS = 240
TRAIN, VAL, TEST = 0, 1, 2


def labels():
    text = (HERE / "../../src/guess/labels.ts").read_text()
    return re.findall(r"'([^']+)'", text[text.index("= [") :])


def pack(strokes):
    """List of (n, 2) arrays -> (points uint8, stroke id uint8), thinned if very long."""
    strokes = strokes[:255]
    step = 1 + sum(len(s) for s in strokes) // MAX_POINTS
    if step > 1:
        strokes = [s[np.unique(np.r_[0 : len(s) : step, len(s) - 1])] for s in strokes]
    pts = np.clip(np.rint(np.concatenate(strokes)), 0, 255).astype(np.uint8)
    return pts, np.repeat(np.arange(len(strokes), dtype=np.uint8), [len(s) for s in strokes])


def read(path):
    """(strokes, recognized) for every complete line."""
    for line in path.read_bytes().split(b"\n")[:-1]:  # the last piece is cut off
        try:
            d = json.loads(line)
            strokes = [np.array([xs, ys], np.float64).T for xs, ys in (s[:2] for s in d["drawing"])]
        except (ValueError, KeyError, TypeError):
            continue
        strokes = [s for s in strokes if s.ndim == 2 and len(s) and np.isfinite(s).all()]
        if strokes:
            yield strokes, bool(d.get("recognized"))


def main(raw, out):
    raw = Path(raw)
    names = labels()
    rng = np.random.default_rng(2026)
    pts, sid, label, split, rec, synth = [], [], [], [], [], []

    def add(strokes, c, s, r, fake=False):
        p, i = pack(strokes)
        pts.append(p)
        sid.append(i)
        label.append(c)
        split.append(s)
        rec.append(r)
        synth.append(fake)

    for c, name in enumerate(names):
        if name == "stick figure":
            yoga = [s for s, r in read(raw / "yoga.ndjson") if r]
            yoga = [yoga[i] for i in rng.permutation(len(yoga))[:STICK_YOGA]]
            for half, fake, items in ((0, True, [stick(rng) for _ in range(STICK_SYNTH)]), (1, False, yoga)):
                for i, s in enumerate(items):
                    t, v = PER_TEST // 2, PER_VAL // 2
                    add(s, c, TEST if i < t else VAL if i < t + v else TRAIN, True, fake)
            continue
        items = list(read(raw / f"{name.replace(' ', '_')}.ndjson"))
        items = [items[i] for i in rng.permutation(len(items))]
        t = v = 0
        for strokes, r in items:
            if r and t < PER_TEST:
                add(strokes, c, TEST, r)
                t += 1
            elif r and v < PER_VAL:
                add(strokes, c, VAL, r)
                v += 1
            elif r or rng.random() < 0.3:  # a few of the unrecognised ones: players are messy
                add(strokes, c, TRAIN, r)
        print(f"{name}: {len(items)}", flush=True)

    np.savez(
        out,
        pts=np.concatenate(pts),
        sid=np.concatenate(sid),
        off=np.r_[0, np.cumsum([len(p) for p in pts])].astype(np.int64),
        label=np.array(label, np.int16),
        split=np.array(split, np.int8),
        rec=np.array(rec),
        synth=np.array(synth),
    )
    print(f"{len(label)} drawings, {len(names)} classes")


if __name__ == "__main__":
    main(*sys.argv[1:3])
