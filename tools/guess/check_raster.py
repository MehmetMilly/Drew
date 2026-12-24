"""Checks that src/guess/raster.ts, the numpy reference and the Metal kernel draw the same pixels.

    python -I tools/guess/check_raster.py      (from the repo root)
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from raster import MARGIN, N, RADIUS, MetalRaster, raster  # noqa: E402


def cases(rng):
    yield [[[5, 5]]]  # a dot
    yield [[[0, 0], [300, 0]]]  # flat line
    yield [[[0, 0], [1e-3, 500]], [[50, 50]]]
    for _ in range(300):
        scale = 10 ** rng.uniform(0, 3)
        yield [(rng.random((rng.integers(1, 30), 2)) * scale - scale / 3).tolist() for _ in range(rng.integers(1, 6))]


def fitted(strokes):
    """The kernel takes pixel-space segments, so fit them as raster() does."""
    pts = [np.array(s, float) for s in strokes]
    every = np.concatenate(pts)
    lo, hi = every.min(0), every.max(0)
    size = (hi - lo).max()
    k = (N - 2 * MARGIN) / size if size > 0 else 0
    off = N / 2 - (lo + hi) / 2 * k
    segs = []
    for s in pts:
        q = s * k + off
        a, b = (q[:-1], q[1:]) if len(q) > 1 else (q, q)
        segs += np.concatenate([a, b], 1).tolist()
    return np.array(segs)


def main():
    drawings = list(cases(np.random.default_rng(7)))
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp, "in.json"), Path(tmp, "out.f32")
        src.write_text(json.dumps(drawings))
        subprocess.run(["npx", "tsx", str(HERE / "raster_dump.ts"), str(src), str(dst)], check=True, cwd=HERE.parent.parent)
        ts = np.fromfile(dst, np.float32).reshape(-1, N, N)
    ref = np.stack([raster(d) for d in drawings])
    segs = [fitted(d) for d in drawings]
    start = np.r_[0, np.cumsum([len(s) for s in segs])]
    gpu = MetalRaster()(np.concatenate(segs), start, np.full(len(drawings), RADIUS + 0.5))[:, 0].cpu().numpy()
    for name, other in (("numpy", ref), ("metal", gpu)):
        diff = np.abs(other - ts)
        print(f"{name} vs TypeScript over {len(drawings)} drawings: max {diff.max():.2e}, mean {diff.mean():.2e}")
        assert diff.max() < 2e-3, name


if __name__ == "__main__":
    main()
