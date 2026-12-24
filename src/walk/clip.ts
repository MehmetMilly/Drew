// Clips (design.md §12): while a walk or a dare runs, the last seconds of it are kept as
// already-compressed video and sound. When it ends, the best bits are cut together with a name
// card into one upright MP4. Nothing is rendered twice, and nothing leaves the phone by itself.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { audioCtx, lastNode } from '../audio/mixer';
import { CLIP } from '../tuning';
import type { Screen } from './screen';

interface Chunk {
  t: number; // s, on the recorder's own clock
  key: boolean;
  data: Uint8Array;
}
interface Sound {
  t: number;
  l: Float32Array;
  r: Float32Array;
}
/** a stretch of the recording, and how much faster than life it is shown */
export type Segment = [from: number, to: number, speed?: number];

const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.n = 0; this.l = new Float32Array(4096); this.r = new Float32Array(4096); this.f = 0; }
  process(inp) {
    const i = inp[0];
    if (!this.n) this.f = currentFrame;
    if (i.length) { this.l.set(i[0], this.n); this.r.set(i[1] || i[0], this.n); } else { this.l.fill(0, this.n, this.n + 128); this.r.fill(0, this.n, this.n + 128); }
    this.n += 128;
    if (this.n === 4096) { this.port.postMessage([this.f, this.l, this.r], [this.l.buffer, this.r.buffer]); this.l = new Float32Array(4096); this.r = new Float32Array(4096); this.n = 0; }
    return true;
  }
});`;

export class Recorder {
  private enc: VideoEncoder | null = null;
  private config: VideoEncoderConfig | null = null;
  private meta: EncodedVideoChunkMetadata | undefined;
  private c = document.createElement('canvas');
  private g = this.c.getContext('2d', { alpha: false })!;
  private chunks: Chunk[] = [];
  private pcm: Sound[] = [];
  private keep: Segment[] = [];
  private n = 0;
  private t0 = performance.now() / 1000;
  private cutting = false;
  private due = 0;
  private tap: AudioWorkletNode | null = null;
  private tapping = false;
  private lag = 0; // capture clock minus audio clock
  private asked = 0;
  private pen = false;
  running = false;
  /** drawn over every frame, in 720 × 1280 units */
  over: (g: CanvasRenderingContext2D) => void = () => {};

  constructor(private s: Screen) {
    this.finding = this.find().then(() => this.open());
  }
  private finding: Promise<void>;

  /** Can this phone compress video at all, and how? Some say yes and then never answer, so each
   *  way is tried on a few empty frames first. */
  private async find() {
    if (typeof VideoEncoder === 'undefined') return;
    const small = Math.min(screen.width, screen.height) * devicePixelRatio < 700;
    for (const [width, height] of small ? [[540, 960]] : [[720, 1280], [540, 960]])
      for (const hardwareAcceleration of ['no-preference', 'prefer-software'] as const)
        for (const codec of ['avc1.42e028', 'avc1.42001f', 'avc1.4d0028']) {
          const config: VideoEncoderConfig = { codec, width, height, bitrate: CLIP.bitrate, framerate: CLIP.fps, latencyMode: 'realtime', hardwareAcceleration, avc: { format: 'avc' } };
          try {
            if (!(await VideoEncoder.isConfigSupported(config)).supported) continue;
          } catch {
            continue;
          }
          if (await answers(config)) return void (this.config = config);
          break;
        }
  }

  get ok() {
    return !!this.config;
  }
  /** s on the recorder's clock */
  get now() {
    return performance.now() / 1000 - this.t0;
  }

  /** Open the encoder and wake it with one empty frame: the first one can take seconds. */
  private open() {
    if (!this.config || (this.enc && this.enc.state === 'configured')) return;
    this.c.width = this.config.width;
    this.c.height = this.config.height;
    try {
      this.enc = new VideoEncoder({
        output: (k, meta) => {
          if (meta?.decoderConfig) this.meta = meta;
          if (!this.running && !this.cutting) return;
          const data = new Uint8Array(k.byteLength);
          k.copyTo(data);
          this.chunks.push({ t: k.timestamp / 1e6, key: k.type === 'key', data });
        },
        error: () => ((this.enc = null), (this.running = false)),
      });
      this.enc.configure(this.config);
      this.n = 0;
      this.encode(this.now);
    } catch {
      this.enc = null;
    }
  }

  start() {
    this.stop();
    if (!this.config) {
      // the first page of the first visit: still asking the phone what it can do
      const wanted = ++this.asked;
      void this.finding.then(() => this.config && wanted === this.asked && this.start());
      return;
    }
    this.asked++;
    this.open();
    this.n = 0;
    this.due = 0;
    this.running = !!this.enc;
    void this.listen();
  }

  stop() {
    this.running = false;
    this.chunks = [];
    this.pcm = [];
    this.keep = [];
  }

  private async listen() {
    const c = audioCtx(),
      out = lastNode();
    if (!c || !out || this.tapping || !c.audioWorklet) return;
    this.tapping = true;
    try {
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
      await c.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      this.tap = new AudioWorkletNode(c, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' });
      out.connect(this.tap);
      const mute = c.createGain();
      mute.gain.value = 0;
      this.tap.connect(mute).connect(c.destination); // or it is never pulled
      this.tap.port.onmessage = (e: MessageEvent<[number, Float32Array, Float32Array]>) => {
        if (!this.running) return;
        this.pcm.push({ t: e.data[0] / c.sampleRate + this.lag, l: e.data[1], r: e.data[2] });
      };
    } catch {
      this.tap = null;
    }
  }

  /** Hold on to this stretch, however long the walk goes on. */
  hold(from: number, to: number) {
    this.keep.push([Math.max(0, from), to]);
  }

  /** Called after each painted frame. */
  frame(drawing = false) {
    if (!this.running || !this.enc || this.enc.state !== 'configured') return;
    const t = this.now;
    if (t < this.due || this.enc.encodeQueueSize > CLIP.queue) return;
    // the pen is shown sped up later: a few frames of it are plenty, and it starts on a whole one
    if (drawing !== this.pen) (this.pen = drawing), (this.n = 0);
    const every = 1 / (drawing ? CLIP.penFps : CLIP.fps);
    this.due = Math.max(this.due + every, t - 0.5 * every);
    const c = audioCtx();
    if (c && c.state === 'running') {
      const lag = t - c.currentTime;
      this.lag = Math.abs(lag - this.lag) > 0.08 ? lag : this.lag + (lag - this.lag) * 0.05;
    }
    this.shoot();
    this.encode(t);
    if (this.n % 30 === 0) this.forget(t);
    if (!this.tapping && c?.state === 'running') void this.listen(); // sound came after the first touch
  }

  private encode(t: number) {
    const f = new VideoFrame(this.c, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / CLIP.fps) });
    this.enc!.encode(f, { keyFrame: this.n++ % CLIP.keyEvery === 0 });
    f.close();
  }

  /** An upright slice of the screen, mostly what is near the ground. */
  private shoot() {
    const { g, c, s } = this;
    const k = Math.max(c.width / s.w, c.height / s.h);
    const w = s.w * k,
      h = s.h * k;
    const x = (c.width - w) / 2,
      y = (c.height - h) * CLIP.low;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(s.back, x, y, w, h);
    g.drawImage(s.canvas, x, y, w, h);
    g.setTransform(c.width / 720, 0, 0, c.height / 1280, 0, 0);
    this.over(g);
  }

  private forget(t: number) {
    const old = t - CLIP.memory;
    const wanted = (a: number, b: number) => b > old || this.keep.some(([x, y]) => b > x && a < y);
    // whole runs from key frame to key frame, or they cannot be shown
    const out: Chunk[] = [];
    for (let i = 0; i < this.chunks.length; ) {
      let j = i + 1;
      while (j < this.chunks.length && !this.chunks[j].key) j++;
      if (wanted(this.chunks[i].t, this.chunks[j]?.t ?? Infinity)) out.push(...this.chunks.slice(i, j));
      i = j;
    }
    this.chunks = out;
    this.pcm = this.pcm.filter((p) => wanted(p.t, p.t + 0.1));
  }

  /** Cut the pieces together, `card` at the end. The recording is over after this. */
  async cut(parts: Segment[], card: (g: CanvasRenderingContext2D, u: number) => void): Promise<Blob | null> {
    if (!this.enc || !this.config || this.enc.state !== 'configured') return null;
    this.running = false;
    this.cutting = true;
    try {
      const enc = this.enc,
        g = this.g,
        W = this.c.width,
        H = this.c.height;
      const from = Math.max(this.now, (this.chunks[this.chunks.length - 1]?.t ?? 0) + 0.2);
      const frames = Math.round(CLIP.card * CLIP.fps);
      this.n = 0;
      for (let k = 0; k < frames; k++) {
        g.setTransform(W / 720, 0, 0, H / 1280, 0, 0);
        card(g, k / CLIP.fps);
        this.encode(from + k / CLIP.fps);
        if (k % 8 === 7) await new Promise((r) => setTimeout(r));
      }
      await enc.flush();
      const all = this.chunks;
      const rate = audioCtx()?.sampleRate ?? 48000;
      const audio = this.pcm.length ? await soundConfig(rate) : null;
      const target = new ArrayBufferTarget();
      const mux = new Muxer({
        target,
        video: { codec: 'avc', width: W, height: H, frameRate: CLIP.fps },
        audio: audio ? { codec: audio.codec.startsWith('mp4a') ? 'aac' : 'opus', numberOfChannels: 2, sampleRate: rate } : undefined,
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
      });
      let at = 0;
      const heard: { from: number; to: number; at: number; speed: number }[] = [];
      const put = (list: Chunk[], speed = 1, pad = 1 / CLIP.fps) => {
        list.forEach((c, i) => {
          const dur = (list[i + 1] ? list[i + 1].t - c.t : pad * speed) / speed;
          mux.addVideoChunkRaw(c.data, c.key ? 'key' : 'delta', Math.round(at * 1e6), Math.round(dur * 1e6), at ? undefined : this.meta);
          at += dur;
        });
      };
      const cardAt = all.findIndex((c) => c.t >= from - 1e-3);
      const real = all.slice(0, cardAt);
      let end = 0;
      for (const [a, b, speed = 1] of join(parts)) {
        let i = real.findIndex((c) => c.t > a);
        if (i < 0) continue;
        while (i > 0 && !real[i].key) i--;
        while (i < real.length && !real[i].key) i++;
        let j = i;
        while (j < real.length && real[j].t <= b && (j === i || real[j].t - real[j - 1].t < 0.6)) j++;
        if (j - i < 3) continue;
        const start = at;
        put(real.slice(i, j), speed);
        heard.push({ from: real[i].t, to: real[i].t + (at - start) * speed, at: start, speed });
        end = real[i].t + (at - start) * speed;
      }
      if (!heard.length) return null;
      const start = at;
      put(all.slice(cardAt));
      heard.push({ from: end, to: end + (at - start), at: start, speed: 1 }); // the sound carries on under the card
      if (audio) await this.mixdown(mux, audio, rate, heard, at);
      mux.finalize();
      return new Blob([target.buffer], { type: 'video/mp4' });
    } catch (e) {
      console.warn('no clip', e);
      return null;
    } finally {
      this.cutting = false;
      if (!this.running) this.stop();
    }
  }

  private async mixdown(mux: Muxer<ArrayBufferTarget>, config: AudioEncoderConfig, rate: number, heard: { from: number; to: number; at: number; speed: number }[], total: number) {
    const N = Math.ceil(total * rate);
    const L = new Float32Array(N),
      R = new Float32Array(N);
    const fade = Math.round(0.03 * rate);
    heard.forEach((h, q) => {
      const n = Math.round(((h.to - h.from) / h.speed) * rate),
        o = Math.round(h.at * rate);
      for (const p of this.pcm) {
        const s = Math.round(((p.t - h.from) / h.speed) * rate);
        const m = Math.floor(p.l.length / h.speed);
        for (let q0 = Math.max(0, -s); q0 < m && s + q0 < n; q0++) {
          const k = s + q0,
            i = Math.floor(q0 * h.speed);
          if (o + k >= N) break;
          // the last two pieces run on into each other; every other join is faded
          const v = Math.min(1, q && q < heard.length - 1 ? k / fade : q ? 1 : k / fade, q < heard.length - 2 ? (n - k) / fade : 1);
          L[o + k] = p.l[i] * v;
          R[o + k] = p.r[i] * v;
        }
      }
    });
    const tail = Math.round(0.5 * rate);
    for (let i = Math.max(0, N - tail); i < N; i++) (L[i] *= (N - i) / tail), (R[i] *= (N - i) / tail);
    const enc = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: () => {} });
    enc.configure(config);
    const B = 4096;
    for (let i = 0; i < N; i += B) {
      const n = Math.min(B, N - i);
      const data = new Float32Array(n * 2);
      data.set(L.subarray(i, i + n), 0);
      data.set(R.subarray(i, i + n), n);
      const d = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / rate) * 1e6), data });
      enc.encode(d);
      d.close();
    }
    await enc.flush();
    enc.close();
  }
}

/** Does it hand back what it is given, soon enough? */
function answers(config: VideoEncoderConfig): Promise<boolean> {
  return new Promise((done) => {
    const c = document.createElement('canvas');
    c.width = config.width;
    c.height = config.height;
    c.getContext('2d')!.fillRect(0, 0, 9, 9);
    let enc: VideoEncoder | null = null;
    const end = (ok: boolean) => {
      clearTimeout(late);
      if (enc && enc.state !== 'closed') enc.close();
      enc = null;
      done(ok);
    };
    const late = setTimeout(() => end(false), CLIP.patience);
    try {
      let n = 0;
      enc = new VideoEncoder({ output: () => ++n === 2 && end(true), error: () => end(false) });
      enc.configure(config);
      for (let k = 0; k < 6; k++) {
        const f = new VideoFrame(c, { timestamp: k * 33333 });
        enc.encode(f);
        f.close();
      }
    } catch {
      end(false);
    }
  });
}

async function soundConfig(rate: number): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const codec of ['mp4a.40.2', 'opus']) {
    const c: AudioEncoderConfig = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 128000 };
    try {
      if ((await AudioEncoder.isConfigSupported(c)).supported) return c;
    } catch {
      /* the next one */
    }
  }
  return null;
}

/** Pieces in order; those that touch become one. */
function join(parts: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const [a, b, s = 1] of parts.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0])) {
    const l = out[out.length - 1];
    if (l && a < l[1] + 0.8 && (l[2] ?? 1) === s) l[1] = Math.max(l[1], b);
    else out.push([Math.max(0, a, l ? l[1] : 0), b, s]);
  }
  return out;
}
