# The doodle guesser

Names what the player drew ("Gerald, a horse. 94% sure."), on the device, with no server.
It only names: it never touches the simulation.

| File | What it is |
|---|---|
| `src/guess/model.ts` | `loadGuesser()`, `guess(strokes, k)`, `createGuesser(bytes)` |
| `src/guess/raster.ts` | strokes to a 40×40 image (`raster.py` does the same for training) |
| `src/guess/model.bin` | 300k-parameter depthwise-separable CNN, int8 weights, temperature included |
| `src/guess/labels.ts` | the 160 classes, in model order |

## Retrain

About an hour on an M4 Pro (6-core VM, Apple GPU) and 3 GB of disk, all outside the repo.

```sh
export W=/tmp/guess
uv venv -p 3.12 $W/venv && VIRTUAL_ENV=$W/venv uv pip install torch==2.16.0 numpy==2.5.5
tools/guess/download.sh $W/raw
PY="$W/venv/bin/python -I -B"                      # -I: never import from the data folder
$PY tools/guess/prep.py $W/raw $W/data.npz          # 2.17M drawings, stick figures included
$PY tools/guess/train.py $W/data.npz $W/out         # 14 epochs, ~3.5 min each; writes model.bin
$PY tools/guess/check_raster.py                     # TypeScript = numpy = Metal pixels
npx tsx tools/guess/check_model.ts $W/out/check.json
```

The shipped weights had 14 epochs and then 2 of fine-tuning
(`--init first.pt --epochs 2 --lr 0.0015`, `first.pt` being a copy of the first `float.pt`).

**torch 2.16 MPS trap:** `F.linear(x, w, b)` with the bias fused returned wrong sums (logits off
by about 1) for batches. `train.py` adds the bias separately. The first 14 epochs ran before
that was found; the fine-tune and every number below use the corrected code.

## Data and licence

[Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) simplified strokes by
Google Creative Lab, **CC BY 4.0**: the game's credits must say so. The first 6.5 MB of each of
159 classes, mostly `recognized` drawings. The 160th class, "stick figure", is not in the
dataset: it is 16,000 procedural figures (`stick.py`) plus 4,000 of the `yoga` class.

## Measured (2026-12-24)

47,700 held-out drawings (300 per Quick, Draw! class, stick figure apart). Held-out drawings are
all ones Google's own recogniser accepted, so real players will score lower.

| | top-1 | top-3 |
|---|---|---|
| float, PyTorch | 87.92% | 96.49% |
| int8 (shipped) | 87.88% | 96.49% |

- TypeScript against PyTorch on 4,800 of them: same top answer as int8 on 100% (probabilities
  within 4e-6), same as float on 99.4%; top-1 88.44% against float's 88.60%.
- Calibration (temperature 0.77): expected error 0.8%. Answers given at 90% or more were stated
  at 98.3% on average and right 98.0% of the time (71% of all drawings).
- Stick figures: held-out generated ones 100% (same generator as training, so this says little);
  `yoga` drawings 59% top-1, 81% top-3. Shaky hand-made ones in the test: 95% and up.
- Speed in Node on the M4 Pro: median 4.2 ms a guess.
- Size: 319 KB.

Fifteen worst classes (top-1 / top-3, and what they are most taken for):

| class | top-1 | top-3 | taken for |
|---|---|---|---|
| bear | 44% | 87% | teddy-bear |
| raccoon | 54% | 82% | cat |
| dog | 56% | 84% | horse |
| tiger | 56% | 88% | zebra |
| bird | 58% | 89% | duck |
| mouse | 63% | 83% | bear |
| frog | 63% | 82% | bear |
| mosquito | 64% | 84% | airplane |
| dragon | 65% | 86% | squirrel |
| squiggle | 66% | 89% | zigzag |
| potato | 66% | 93% | circle |
| parrot | 70% | 92% | bird |
| lobster | 71% | 89% | crab |
| duck | 71% | 97% | bird |
| broccoli | 73% | 94% | tree |
