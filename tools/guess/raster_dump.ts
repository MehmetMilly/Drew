// For check_raster.py: rasterises a JSON list of drawings and writes the float32 images.
import { readFileSync, writeFileSync } from 'node:fs';
import { raster } from '../../src/guess/raster';

const [src, dst] = process.argv.slice(2);
const drawings = JSON.parse(readFileSync(src, 'utf8')) as [number, number][][][];
const images = drawings.map((d) => raster(d.map((s) => s.map(([x, y]) => ({ x, y })))));
writeFileSync(dst, Buffer.concat(images.map((i) => Buffer.from(i.buffer))));
