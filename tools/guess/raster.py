"""The guesser's rasteriser, matching src/guess/raster.ts.

`raster` is the plain numpy reference; `MetalRaster` is the same per-pixel maths as a Metal
kernel, so training can draw (and augment) every batch on the GPU.
"""

import numpy as np

N = 40
MARGIN = 2.5
RADIUS = 1.0


def raster(strokes):
    """strokes: list of (n, 2) arrays -> (N, N) float32, 0 = paper, 1 = ink."""
    img = np.zeros((N, N))
    pts = [np.asarray(s, np.float64) for s in strokes if len(s)]
    if not pts:
        return img.astype(np.float32)
    every = np.concatenate(pts)
    lo, hi = every.min(0), every.max(0)
    size = (hi - lo).max()
    k = (N - 2 * MARGIN) / size if size > 0 else 0.0
    off = N / 2 - (lo + hi) / 2 * k
    c = np.arange(N) + 0.5
    px, py = np.meshgrid(c, c)
    for s in pts:
        q = s * k + off
        a, b = (q[:-1], q[1:]) if len(q) > 1 else (q, q)
        for (ax, ay), (bx, by) in zip(a, b):
            dx, dy = bx - ax, by - ay
            len2 = dx * dx + dy * dy
            qx, qy = px - ax, py - ay
            t = np.clip((qx * dx + qy * dy) / len2, 0, 1) if len2 > 0 else 0.0
            d = np.hypot(qx - t * dx, qy - t * dy)
            img = np.maximum(img, np.minimum(1.0, RADIUS + 0.5 - d))
    return img.astype(np.float32)


KERNEL = """
#include <metal_stdlib>
using namespace metal;
// segs: (ax, ay, bx, by) in pixels, grouped by image; image i owns segs[start[i] .. start[i+1]).
kernel void draw(device float* out [[buffer(0)]],
                 const device float4* segs [[buffer(1)]],
                 const device int* start [[buffer(2)]],
                 const device float* reach [[buffer(3)]],
                 constant int& side [[buffer(4)]],
                 uint id [[thread_position_in_grid]]) {
  int n2 = side * side;
  int img = id / n2, px = id % n2;
  float2 p = float2(px % side, px / side) + 0.5;
  float r = reach[img], best = 0.0;
  for (int i = start[img]; i < start[img + 1]; i++) {
    float2 a = segs[i].xy, ab = segs[i].zw - a, ap = p - a;
    float len2 = dot(ab, ab);
    float t = len2 > 0 ? clamp(dot(ap, ab) / len2, 0.0, 1.0) : 0.0;
    best = max(best, min(1.0, r - length(ap - t * ab)));
  }
  out[id] = best;
}
"""


class MetalRaster:
    def __init__(self):
        import torch

        self.torch = torch
        self.lib = torch.mps.compile_shader(KERNEL)

    def __call__(self, segs, start, reach):
        """segs (S, 4) float32 pixels, start (B+1,) int32, reach (B,) float32 = half width + 0.5."""
        torch = self.torch
        b = len(start) - 1
        out = torch.empty((b, 1, N, N), device="mps")
        self.lib.draw(
            out,
            torch.from_numpy(np.ascontiguousarray(segs, np.float32)).to("mps"),
            torch.from_numpy(np.ascontiguousarray(start, np.int32)).to("mps"),
            torch.from_numpy(np.ascontiguousarray(reach, np.float32)).to("mps"),
            N,
            threads=b * N * N,
        )
        return out
