"""Trains the doodle guesser and writes src/guess/model.bin.

    python -I tools/guess/train.py <data.npz> <out-dir> [--epochs 14]

out-dir receives the float checkpoint, report.json, and check.json (held-out strokes plus
PyTorch's answers, for check_model.ts).
"""

import argparse
import json
import struct
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from prep import TEST, TRAIN, VAL, labels  # noqa: E402
from raster import MARGIN, N, RADIUS, MetalRaster  # noqa: E402

DEV = "mps"
STEM = 16
BLOCKS = [(32, 2), (48, 1), (80, 2), (80, 1), (128, 1), (128, 1), (128, 1),
          (192, 2), (192, 1), (192, 1), (192, 1), (256, 1)]  # fmt: skip
PER_CLASS, STICKS = 10000, 16000


def head(x, w, b):
    """F.linear with the bias added apart: fused, torch 2.16 on MPS returns wrong sums."""
    return F.linear(x, w) + b


class Net(nn.Module):
    """A small depthwise-separable CNN. A block adds its input back when the shape allows."""

    def __init__(self, classes):
        super().__init__()
        self.stem = nn.Sequential(nn.Conv2d(1, STEM, 3, 1, 1, bias=False), nn.BatchNorm2d(STEM))
        self.blocks = nn.ModuleList()
        c = STEM
        for out, stride in BLOCKS:
            self.blocks.append(
                nn.ModuleList(
                    [
                        nn.Sequential(nn.Conv2d(c, c, 3, stride, 1, groups=c, bias=False), nn.BatchNorm2d(c)),
                        nn.Sequential(nn.Conv2d(c, out, 1, bias=False), nn.BatchNorm2d(out)),
                    ]
                )
            )
            c = out
        self.drop = nn.Dropout(0.1)
        self.fc = nn.Linear(c, classes)

    def forward(self, x):
        x = F.relu(self.stem(x))
        for dw, pw in self.blocks:
            y = pw(F.relu(dw(x)))
            x = F.relu(y + x if y.shape == x.shape else y)
        return head(self.drop(x.mean((2, 3))), self.fc.weight, self.fc.bias)


class Data:
    def __init__(self, path):
        z = np.load(path)
        self.pts, self.sid, self.off = z["pts"].astype(np.float32), z["sid"].astype(np.int32), z["off"]
        self.label, self.split, self.synth = z["label"].astype(np.int64), z["split"], z["synth"]
        self.raster = MetalRaster()

    def strokes(self, i):
        a, b = self.off[i], self.off[i + 1]
        p, s = self.pts[a:b], self.sid[a:b]
        return np.split(p, np.flatnonzero(np.diff(s)) + 1)

    def batch(self, idx, rng=None):
        """Images and labels on the GPU. With rng, augments the strokes first."""
        b = len(idx)
        lo, n = self.off[idx], self.off[idx + 1] - self.off[idx]
        first = np.r_[0, np.cumsum(n)[:-1]]
        take = np.arange(n.sum()) + np.repeat(lo - first, n)
        p, sid = self.pts[take].copy(), self.sid[take]
        img = np.repeat(np.arange(b), n)

        keep = np.ones(len(p), bool)
        if rng is not None:
            count = sid[first + n - 1] + 1  # strokes per drawing
            for chance in (0.18, 0.04):  # players stop early: lose a stroke or two
                gone = np.where((count >= 3) & (rng.random(b) < chance), rng.integers(0, 255, b) % count, -1)
                keep &= sid != gone[img]
            p = augment(p, img, first, n, rng)

        # Segments: neighbouring points of one stroke, or a lone point as a dot.
        same = np.r_[(img[1:] == img[:-1]) & (sid[1:] == sid[:-1]), False]
        lone = ~same & ~np.r_[False, same[:-1]]
        i0 = np.flatnonzero((same | lone) & keep)
        a, z = p[i0], p[i0 + same[i0]]
        owner = img[i0]
        start = np.searchsorted(owner, np.arange(b + 1))

        # Fit each drawing to the image, as raster() does (every drawing keeps some segments).
        mins = np.minimum.reduceat(np.minimum(a, z), start[:-1])
        maxs = np.maximum.reduceat(np.maximum(a, z), start[:-1])
        size = (maxs - mins).max(1)
        k = np.where(size > 0, (N - 2 * MARGIN) / np.maximum(size, 1e-6), 0)
        half = np.full(b, RADIUS)
        shift = np.zeros((b, 2))
        if rng is not None:
            k = k * rng.uniform(0.92, 1.05, b)
            half = rng.uniform(0.65, 1.45, b)
            shift = rng.uniform(-0.8, 0.8, (b, 2))
        off = N / 2 - (mins + maxs) / 2 * k[:, None] + shift
        segs = np.concatenate([a * k[owner, None] + off[owner], z * k[owner, None] + off[owner]], 1)
        x = self.raster(segs, start, half + 0.5)
        return x, torch.from_numpy(self.label[idx]).to(DEV)


def augment(p, img, first, n, rng):
    """Slant, stretch, mirror, bend and shake each drawing's points."""
    b = len(first)
    mins = np.minimum.reduceat(p, first)
    maxs = np.maximum.reduceat(p, first)
    size = np.maximum((maxs - mins).max(1), 1.0).astype(np.float32)
    p = (p - ((mins + maxs) / 2)[img]) / size[img, None]  # now about -0.5 .. 0.5
    x, y = p[:, 0], p[:, 1]

    def per(scale, sd=True):
        v = rng.normal(0, scale, b) if sd else rng.uniform(-scale, scale, b)
        return v.astype(np.float32)[img]

    # A slow bend, as from a wobbly hand.
    for u, v in ((x, y), (y, x)):
        u += per(0.028) * np.sin(per(6.0, False) * v + per(np.pi, False))
    x += per(0.14, False) * y  # shear
    x *= np.exp(per(0.13))
    y *= np.exp(per(0.07))
    x *= np.where(rng.random(b) < 0.5, -1, 1).astype(np.float32)[img]
    th = per(0.13)
    c, s = np.cos(th), np.sin(th)
    q = np.stack([c * x - s * y, s * x + c * y], 1)
    q += rng.standard_normal(q.shape, np.float32) * rng.uniform(0, 0.016, b).astype(np.float32)[img, None]
    return q


@torch.no_grad()
def logits_for(net, data, idx, bs=1000):
    net.eval()
    return torch.cat([net(data.batch(idx[i : i + bs])[0]) for i in range(0, len(idx), bs)]).cpu()


def topk(logits, y, k):
    return (logits.topk(k, 1).indices == y[:, None]).any(1).float()


def fold(conv_bn):
    """Conv weights and bias with the batch norm folded in."""
    conv, bn = conv_bn[0], conv_bn[1]
    s = bn.weight / torch.sqrt(bn.running_var + bn.eps)
    w = conv.weight * s[:, None, None, None]
    return w.detach().cpu().numpy(), (bn.bias - bn.running_mean * s).detach().cpu().numpy()


def quantise(w):
    """Symmetric int8 per output channel."""
    scale = np.abs(w.reshape(len(w), -1)).max(1) / 127
    scale[scale == 0] = 1
    q = np.clip(np.rint(w / scale.reshape((-1,) + (1,) * (w.ndim - 1))), -127, 127).astype(np.int8)
    return scale.astype(np.float32), q


def tensors(net):
    """(weights, bias) in file order: stem, each block's depthwise then pointwise, the head."""
    yield fold(net.stem)
    for dw, pw in net.blocks:
        yield fold(dw)
        yield fold(pw)
    yield net.fc.weight.detach().cpu().numpy(), net.fc.bias.detach().cpu().numpy()


class Folded(nn.Module):
    """What the phone runs: the same net from the dequantised file weights."""

    def __init__(self, parts):
        super().__init__()
        self.parts = [(torch.from_numpy(w).to(DEV), torch.from_numpy(b).to(DEV)) for w, b in parts]

    def forward(self, x):
        it = iter(self.parts)
        w, b = next(it)
        x = F.relu(F.conv2d(x, w, b, 1, 1))
        for out, stride in BLOCKS:
            w, b = next(it)
            y = F.relu(F.conv2d(x, w, b, stride, 1, groups=x.shape[1]))
            w, b = next(it)
            y = F.conv2d(y, w, b)
            x = F.relu(y + x if y.shape == x.shape else y)
        w, b = next(it)
        return head(x.mean((2, 3)), w, b)


def export(path, net, temperature, classes):
    head = json.dumps({"n": N, "classes": classes, "t": temperature, "stem": STEM, "blocks": BLOCKS}).encode()
    head += b" " * (-len(head) % 4)
    out = bytearray(b"DGS1" + struct.pack("<I", len(head)) + head)
    for w, b in tensors(net):
        scale, q = quantise(w)
        out += scale.tobytes() + b.astype(np.float32).tobytes() + q.tobytes()
        out += b"\0" * (-len(out) % 4)
    path.write_bytes(out)
    return len(out)


def dequantised(net):
    return Folded([((q * s.reshape((-1,) + (1,) * (q.ndim - 1))).astype(np.float32), b) for (w, b) in tensors(net) for s, q in [quantise(w)]])


def fit_temperature(logits, y):
    """One number to divide the logits by so that stated confidence matches hit rate."""
    t = torch.zeros(1, requires_grad=True)
    opt = torch.optim.LBFGS([t], lr=0.1, max_iter=60)

    def step():
        opt.zero_grad()
        loss = F.cross_entropy(logits / t.exp(), y)
        loss.backward()
        return loss

    opt.step(step)
    return round(float(t.detach().exp()), 4)


def calibration(logits, y, t):
    """Stated confidence against how often it was right, in bands."""
    p, pred = (logits / t).softmax(1).max(1)
    right = (pred == y).float()
    bands, ece = [], 0.0
    for lo in np.arange(0, 1, 0.1):
        m = (p > lo) & (p <= lo + 0.1)
        if m.any():
            bands.append([round(float(lo), 1), int(m.sum()), round(float(p[m].mean()), 3), round(float(right[m].mean()), 3)])
            ece += float(m.float().mean() * abs(p[m].mean() - right[m].mean()))
    return round(ece, 4), bands


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--epochs", type=int, default=14)
    ap.add_argument("--batch", type=int, default=768)
    ap.add_argument("--lr", type=float, default=0.01)
    ap.add_argument("--init", help="start from this float checkpoint (fine-tuning)")
    ap.add_argument("--resume", action="store_true", help="skip training, re-export the checkpoint")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(1)
    torch.set_num_threads(4)
    rng = np.random.default_rng(1)

    names = labels()
    data = Data(args.data)
    net = Net(len(names)).to(DEV)
    print("parameters", sum(p.numel() for p in net.parameters()), flush=True)

    pools = []
    for c, name in enumerate(names):
        pool = np.flatnonzero((data.label == c) & (data.split == TRAIN))
        pools.append((pool, STICKS if name == "stick figure" else PER_CLASS))
    per_epoch = sum(min(len(p), cap) for p, cap in pools)
    steps = per_epoch // args.batch
    ckpt = out / "float.pt"

    if args.init:
        net.load_state_dict(torch.load(args.init, weights_only=True))
    if args.resume:
        net.load_state_dict(torch.load(ckpt, weights_only=True))
    else:
        opt = torch.optim.AdamW(net.parameters(), lr=args.lr, weight_decay=0.03, fused=True)
        sched = torch.optim.lr_scheduler.OneCycleLR(opt, args.lr, total_steps=steps * args.epochs, pct_start=0.15)
        val = np.flatnonzero(data.split == VAL)
        for epoch in range(args.epochs):
            t0 = time.time()
            net.train()
            order = rng.permutation(
                np.concatenate([p if len(p) <= cap else rng.choice(p, cap, False) for p, cap in pools])
            )
            total = torch.zeros((), device=DEV)
            for i in range(steps):
                x, y = data.batch(order[i * args.batch : (i + 1) * args.batch], rng)
                loss = F.cross_entropy(net(x), y, label_smoothing=0.04)
                opt.zero_grad(set_to_none=True)
                loss.backward()
                opt.step()
                sched.step()
                total += loss.detach()
                if i % 250 == 249:
                    print(f"  step {i + 1}/{steps} {(i + 1) * args.batch / (time.time() - t0):.0f}/s", flush=True)
            torch.save(net.state_dict(), ckpt)
            lv, yv = logits_for(net, data, val), torch.from_numpy(data.label[val])
            print(
                f"epoch {epoch + 1}: loss {float(total) / steps:.3f} val top1 {topk(lv, yv, 1).mean():.4f}"
                f" top3 {topk(lv, yv, 3).mean():.4f} ({time.time() - t0:.0f}s)",
                flush=True,
            )

    # Ship, calibrate and measure the quantised net.
    ship = dequantised(net)
    val = np.flatnonzero(data.split == VAL)
    test = np.flatnonzero(data.split == TEST)
    lv = logits_for(ship, data, val)
    temperature = fit_temperature(lv, torch.from_numpy(data.label[val]))
    size = export(HERE / "../../src/guess/model.bin", net, temperature, len(names))

    lf, lq = logits_for(net, data, test), logits_for(ship, data, test)
    y = torch.from_numpy(data.label[test])
    real = torch.from_numpy(data.label[test] != names.index("stick figure"))
    ece, bands = calibration(lq[real], y[real], temperature)
    per_class = []
    for c, name in enumerate(names):
        m = y == c
        wrong = lq[m].argmax(1)
        wrong = wrong[wrong != c]
        mix = names[int(wrong.mode().values)] if len(wrong) else ""
        per_class.append((float(topk(lq[m], y[m], 1).mean()), float(topk(lq[m], y[m], 3).mean()), name, mix))
    stick_test = test[data.label[test] == names.index("stick figure")]
    ls = logits_for(ship, data, stick_test)
    ys = torch.from_numpy(data.label[stick_test])
    synth = torch.from_numpy(data.synth[stick_test])
    report = {
        "model_bytes": size,
        "temperature": temperature,
        "test_drawings": int(real.sum()),
        "float": {"top1": float(topk(lf[real], y[real], 1).mean()), "top3": float(topk(lf[real], y[real], 3).mean())},
        "int8": {"top1": float(topk(lq[real], y[real], 1).mean()), "top3": float(topk(lq[real], y[real], 3).mean())},
        "int8_agrees_with_float": float((lf.argmax(1) == lq.argmax(1)).float().mean()),
        "stick_figure": {
            kind: {"n": int(m.sum()), "top1": float(topk(ls[m], ys[m], 1).mean()), "top3": float(topk(ls[m], ys[m], 3).mean())}
            for kind, m in (("generated", synth), ("yoga", ~synth))
        },
        "expected_calibration_error": ece,
        "confidence_bands [from, n, stated, right]": bands,
        "worst": sorted(per_class)[:15],
    }
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))

    # 30 held-out drawings a class for the TypeScript side to answer too.
    pick = np.concatenate([rng.choice(np.flatnonzero(data.label[test] == c), 30, False) for c in range(len(names))])
    check = [
        {
            "label": int(data.label[test[i]]),
            "strokes": [s.astype(int).tolist() for s in data.strokes(test[i])],
            "float": int(lf[i].argmax()),
            "p": (lq[i] / temperature).softmax(0).topk(3).values.tolist(),
            "top": lq[i].topk(3).indices.tolist(),
        }
        for i in pick
    ]
    (out / "check.json").write_text(json.dumps(check))


if __name__ == "__main__":
    main()
