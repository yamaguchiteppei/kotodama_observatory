import { hash, type Star } from './star';

const SCALE: Record<Star['scale'], number[]> = {
  bright: [0, 2, 4, 7, 9], wistful: [0, 2, 3, 7, 10], japanese: [0, 1, 5, 7, 8],
  eerie: [0, 1, 4, 6, 8], dreamy: [0, 2, 4, 6, 7, 11],
};

/** 星の数値から、その星だけの環境音楽を合成し続ける（音声ファイルは使わない） */
export class Music {
  onNote: () => void = () => {};
  on = false;
  private ctx?: AudioContext;
  private out?: GainNode;
  private wet?: ConvolverNode;
  private pad: { g: GainNode; o: OscillatorNode[] } | null = null;
  private timer = 0;
  private star: Star | null = null;

  async toggle() {
    this.on = !this.on;
    if (!this.ctx) this.setup();
    if (this.on) { await this.ctx!.resume(); this.play(this.star); } else this.stop();
    return this.on;
  }

  play(s: Star | null) {
    this.star = s;
    if (!this.on || !s || !this.ctx) return;
    this.stop();
    const c = this.ctx, t = c.currentTime, seed = hash(s.name);
    const root = 110 * 2 ** ((seed % 12) / 12 - 0.5), scale = SCALE[s.scale];
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 4);
    const f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 500 + s.lights * 90 });
    g.connect(f).connect(this.wet!);
    const o = [1, 1.004, 2 ** (scale[2] / 12), 2 ** (scale[3] / 12) * 1.003].map((r) => {
      const osc = new OscillatorNode(c, { type: 'sawtooth', frequency: root * r });
      osc.connect(g); osc.start();
      return osc;
    });
    this.pad = { g, o };

    let step = seed % scale.length;
    const beat = 1100 - s.tempo * 85;
    const tick = () => {
      step += Math.floor(Math.random() * 5) - 2;
      step = Math.max(0, Math.min(scale.length * 2 - 1, step));
      if (Math.random() < 0.78) {
        const deg = scale[step % scale.length] + 12 * Math.floor(step / scale.length);
        this.bell(root * 4 * 2 ** (deg / 12));
        this.onNote();
      }
      this.timer = window.setTimeout(tick, beat * [0.5, 1, 1, 1.5][Math.floor(Math.random() * 4)]);
    };
    this.timer = window.setTimeout(tick, 600);
  }

  impact() {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = new OscillatorNode(c, { frequency: 130 }), g = c.createGain();
    o.frequency.exponentialRampToValueAtTime(24, t + 1.6);
    g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2);
    o.connect(g); g.connect(this.out!); g.connect(this.wet!); o.start(); o.stop(t + 2.1);
  }

  private bell(freq: number) {
    const c = this.ctx!, t = c.currentTime;
    const car = new OscillatorNode(c, { frequency: freq }), mod = new OscillatorNode(c, { frequency: freq * 2.76 });
    const mg = c.createGain(), g = c.createGain();
    mg.gain.setValueAtTime(freq * 0.9, t); mg.gain.exponentialRampToValueAtTime(1, t + 0.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    mod.connect(mg).connect(car.frequency);
    car.connect(g); g.connect(this.out!); g.connect(this.wet!);
    car.start(); mod.start(); car.stop(t + 2.7); mod.stop(t + 2.7);
  }

  private setup() {
    const c = (this.ctx = new AudioContext());
    const comp = new DynamicsCompressorNode(c);
    comp.connect(c.destination);
    this.out = new GainNode(c, { gain: 0.7 });
    this.out.connect(comp);
    const len = c.sampleRate * 4, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    this.wet = new ConvolverNode(c, { buffer: ir });
    this.wet.connect(this.out);
  }

  private stop() {
    clearTimeout(this.timer);
    if (!this.pad || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.pad.g.gain.cancelScheduledValues(t);
    this.pad.g.gain.setTargetAtTime(0, t, 0.5);
    this.pad.o.forEach((o) => o.stop(t + 3));
    this.pad = null;
  }
}
