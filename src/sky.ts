import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { airFrag, dustFrag, dustVert, planetFrag, planetVert, ringFrag, ringVert } from './shaders';
import { SURFACES, hash, type Star } from './star';

const SUN = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();
const N = 16000;
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Planet {
  group = new THREE.Group();
  reveal = { value: 0 };
  pulse = { value: 0 };
  private rot = new THREE.Matrix3();
  private body: THREE.Mesh;
  private center = new THREE.Vector3();
  private moons: { m: THREE.Mesh; r: number; v: number; p: number; tilt: number }[] = [];

  constructor(s: Star, time: { value: number }) {
    const r = rng(hash(s.name + s.word));
    const c = (h: string) => ({ value: new THREE.Color(h) });
    const seed = { value: new THREE.Vector3(r() * 40, r() * 40, r() * 40) };
    const shared = { uSky: c(s.sky), uSun: { value: SUN }, uReveal: this.reveal, uPulse: this.pulse };
    const u = {
      ...shared, uSea: c(s.sea), uLand: c(s.land), uPeak: c(s.peak), uGlow: c(s.glow), uSeed: seed,
      uLevel: { value: s.seaLevel }, uRough: { value: s.rough }, uCloud: { value: s.cloud }, uLights: { value: s.lights },
      uTime: time, uType: { value: SURFACES.indexOf(s.surface) }, uRot: { value: this.rot },
    };
    const geo = new THREE.SphereGeometry(1, 128, 96);
    this.body = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: planetVert, fragmentShader: planetFrag, uniforms: u }));
    const air = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: planetVert, fragmentShader: airFrag, uniforms: shared,
      side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    air.scale.setScalar(1.22);
    this.group.add(this.body, air);
    if (s.ring) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 2.4, 160, 1), new THREE.ShaderMaterial({
        vertexShader: ringVert, fragmentShader: ringFrag, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        uniforms: { uLand: u.uLand, uPeak: u.uPeak, uSun: shared.uSun, uSeed: seed, uReveal: this.reveal, uCenter: { value: this.center } },
      }));
      ring.rotation.x = -Math.PI / 2;
      this.group.add(ring);
    }
    for (let i = 0; i < s.moons; i++) {
      const size = 0.05 + r() * 0.07;
      const g = new THREE.IcosahedronGeometry(size, 4);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexShader: planetVert, fragmentShader: planetFrag,
        uniforms: { ...u, uType: { value: 0 }, uCloud: { value: 0 }, uLights: { value: 0 }, uLevel: { value: -4 }, uRot: { value: new THREE.Matrix3() }, uLand: u.uPeak },
      }));
      this.moons.push({ m, r: (s.ring ? 2.6 : 1.55) + i * 0.32, v: 0.22 / (i + 1), p: r() * 6.3, tilt: (r() - 0.5) * 0.7 });
      this.group.add(m);
    }
    this.group.rotation.set(0.18 + r() * 0.2, 0, (r() - 0.5) * 0.6);
  }

  update(dt: number, t: number) {
    this.body.rotation.y += dt * (calm ? 0.015 : 0.06);
    this.pulse.value *= Math.exp(-dt * 2.5);
    for (const o of this.moons) {
      const a = o.p + t * o.v;
      o.m.position.set(Math.cos(a) * o.r, Math.sin(a) * o.r * o.tilt, Math.sin(a) * o.r);
      o.m.visible = this.reveal.value > 0.9;
    }
    this.group.updateMatrixWorld(true);
    this.center.setFromMatrixPosition(this.group.matrixWorld);
    this.rot.setFromMatrix4(this.body.matrixWorld);
  }

  dispose() {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.group.removeFromParent();
  }
}

export class Sky {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private orbit: OrbitControls;
  private comp: EffectComposer;
  private bloom: UnrealBloomPass;
  private time = { value: 0 };
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private chart = new THREE.Group();
  private planet: Planet | null = null;
  private jobs = new Set<(dt: number) => boolean>();
  private last = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 760 ? 1.5 : 1.75));
    this.scene.background = new THREE.Color('#0f2050');
    this.orbit = new OrbitControls(this.cam, canvas);
    Object.assign(this.orbit, { enableDamping: true, enablePan: false, minDistance: 3, maxDistance: 11 });
    this.buildChart();

    const g = new THREE.BufferGeometry();
    const from = new Float32Array(N * 3), dir = new Float32Array(N * 3), rnd = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      dir.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
      rnd.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    g.setAttribute('position', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('aFrom', new THREE.BufferAttribute(from, 3));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uFly: { value: 0 }, uFall: { value: 0 }, uAlpha: { value: 0 }, uTime: this.time, uScale: { value: 30 },
        uA: { value: new THREE.Color('#f5efdf') }, uB: { value: new THREE.Color('#f2b63c') }, uC: { value: new THREE.Color('#7cc4b4') },
      },
    }));
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    this.scene.add(this.dust);

    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    this.comp = new EffectComposer(this.renderer, rt);
    this.comp.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.42, 0.7, 0.78);
    this.comp.addPass(this.bloom);
    this.comp.addPass(new OutputPass());
    this.cam.position.set(0, 0.5, innerWidth < 760 ? 8.4 : 6.6);
    this.resize();
    addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => { this.last = t; this.loop(t); });
  }

  /** 江戸期の星図にならい、点と細線の星座、赤道と緯線を天球に描く */
  private buildChart() {
    const r = rng(1677), R = 60, pts: number[] = [], cols: number[] = [], seg: number[] = [];
    const inks = ['#f5efdf', '#f2b63c', '#7cc4b4'].map((c) => new THREE.Color(c));
    const at = (lon: number, lat: number, k = R) => [Math.cos(lat) * Math.cos(lon) * k, Math.sin(lat) * k, Math.cos(lat) * Math.sin(lon) * k];
    for (let i = 0; i < 150; i++) {
      const ink = inks[Math.floor(r() * 3)];
      let lon = r() * 6.283, lat = Math.asin(r() * 1.9 - 0.95), prev: number[] | null = null, ang = r() * 6.28;
      for (let j = 0, n = 2 + Math.floor(r() * 5); j < n; j++) {
        const p = at(lon, lat);
        pts.push(...p); cols.push(ink.r, ink.g, ink.b);
        if (prev) seg.push(...prev, ...p);
        prev = p; ang += (r() - 0.5) * 1.8;
        const d = 0.035 + r() * 0.06;
        lon += (Math.cos(ang) * d) / Math.max(0.3, Math.cos(lat)); lat += Math.sin(ang) * d;
      }
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const dot = document.createElement('canvas'); dot.width = dot.height = 32;
    const x = dot.getContext('2d')!; x.fillStyle = '#fff'; x.arc(16, 16, 13, 0, 7); x.fill();
    this.chart.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.7, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })));
    const line = (a: number[], o: number, loop = false) => {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
      const m = new THREE.LineBasicMaterial({ color: '#c9d6ee', transparent: true, opacity: o, depthWrite: false });
      this.chart.add(loop ? new THREE.LineLoop(g, m) : new THREE.LineSegments(g, m));
    };
    line(seg, 0.3);
    for (const lat of [-0.9, -0.41, 0, 0.41, 0.9]) line(Array.from({ length: 160 }, (_, i) => at((i / 160) * 6.2832, lat, R + 2)).flat(), lat ? 0.09 : 0.2, true);
    for (let i = 0; i < 28; i++) line([at((i / 28) * 6.2832, -1.1, R + 2), at((i / 28) * 6.2832, 0, R + 2), at((i / 28) * 6.2832, 0, R + 2), at((i / 28) * 6.2832, 1.1, R + 2)].flat(), 0.06);
    this.chart.rotation.set(0.45, 0, 0.3);
    this.scene.add(this.chart);
  }

  private resize() {
    const w = innerWidth, h = innerHeight, small = w < 760;
    this.cam.aspect = w / h;
    // 文字と重ならないよう、惑星を画面の中心から少しずらす
    this.cam.setViewOffset(w, h, small ? 0 : w * 0.06, small ? h * 0.2 : h * 0.035, w, h);
    this.renderer.setSize(w, h, false);
    this.comp.setSize(w, h);
    this.dust.material.uniforms.uScale.value = h * 0.03 * this.renderer.getPixelRatio();
  }

  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time.value += dt;
    this.jobs.forEach((j) => { if (!j(dt)) this.jobs.delete(j); });
    if (!calm) this.chart.rotation.y += dt * 0.004;
    this.planets.forEach((p) => p.update(dt, this.time.value));
    this.orbit.update();
    this.comp.render();
  };
  private planets = new Set<Planet>();

  private tween(sec: number, f: (k: number) => void) {
    return new Promise<void>((ok) => {
      let t = 0;
      this.jobs.add((dt) => {
        t = Math.min(1, t + dt / sec);
        f(t * t * (3 - 2 * t));
        if (t < 1) return true;
        ok();
        return false;
      });
    });
  }

  private add(s: Star) {
    const p = new Planet(s, this.time);
    this.scene.add(p.group);
    this.planets.add(p);
    return p;
  }
  private drop(p: Planet) { this.planets.delete(p); p.dispose(); }

  /** 惑星を表面から崩して消す */
  async hide() {
    const p = this.planet;
    this.planet = null;
    if (!p) return;
    await this.tween(0.9, (k) => (p.reveal.value = 1 - k));
    this.drop(p);
  }

  async show(s: Star) {
    void this.hide();
    const p = (this.planet = this.add(s));
    await this.tween(1.8, (k) => (p.reveal.value = Math.max(p.reveal.value, k)));
  }

  beat() { if (this.planet) this.planet.pulse.value = 1; }

  /** 文字を描いた画素を、そのまま光の粒の出発点にする */
  private lettersFrom(word: string, rect: DOMRect) {
    const c = document.createElement('canvas');
    const chars = [...word.replace(/\s+/g, '')].slice(0, 48);
    const rows = Math.min(12, Math.max(4, chars.length)), cols = Math.ceil(chars.length / rows), f = 40;
    c.width = Math.max(1, cols) * f; c.height = rows * f;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.font = `600 ${f * 0.92}px "Shippori Mincho B1", serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    chars.forEach((ch, i) => x.fillText(ch, c.width - (Math.floor(i / rows) + 0.5) * f, ((i % rows) + 0.5) * f));
    const d = x.getImageData(0, 0, c.width, c.height).data, hit: number[] = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 120) hit.push(i / 4);
    const out = this.dust.geometry.attributes.aFrom as THREE.BufferAttribute;
    this.cam.updateMatrixWorld();
    const v = new THREE.Vector3(), pos = this.cam.position, len = pos.length();
    const scale = Math.min(rect.width / c.width, (rect.height * 0.8) / c.height);
    const ox = rect.left + (rect.width - c.width * scale) / 2, oy = rect.top + rect.height * 0.12;
    for (let i = 0; i < N; i++) {
      const h = hit.length ? hit[Math.floor(Math.random() * hit.length)] : 0;
      const px = ox + ((h % c.width) + Math.random()) * scale, py = oy + (Math.floor(h / c.width) + Math.random()) * scale;
      v.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(this.cam).sub(pos).normalize().multiplyScalar(len * 0.9).add(pos);
      out.setXYZ(i, v.x, v.y, v.z);
    }
    out.needsUpdate = true;
  }

  private startDust() {
    const u = this.dust.material.uniforms;
    u.uFly.value = 0; u.uFall.value = 0; u.uAlpha.value = 1;
    this.dust.visible = true;
    return this.tween(2.6, (k) => (u.uFly.value = k));
  }

  release(word: string, rect: DOMRect) {
    this.lettersFrom(word, rect);
    void this.hide();
    return this.startDust();
  }

  async crash(a: Star, b: Star) {
    const old = this.planet;
    this.planet = null;
    const p = old ?? this.add(a), q = this.add(b);
    p.reveal.value = 1;
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion);
    q.group.position.copy(side).multiplyScalar(9);
    void this.tween(0.6, (k) => (q.reveal.value = k));
    await this.tween(1.5, (k) => { p.group.position.copy(side).multiplyScalar(-1.5 * k); q.group.position.copy(side).multiplyScalar(5 - 3.3 * k); });
    let e = 0;
    await this.tween(0.55, (k) => { e = k; p.group.position.copy(side).multiplyScalar(-1.5 + 1.1 * e); q.group.position.copy(side).multiplyScalar(1.7 - 1.3 * e); });
    const from = this.dust.geometry.attributes.aFrom as THREE.BufferAttribute, dir = this.dust.geometry.attributes.aDir;
    for (let i = 0; i < N; i++) {
      const s = i % 2 ? 0.4 : -0.4;
      from.setXYZ(i, dir.getX(i) + side.x * s, dir.getY(i) + side.y * s, dir.getZ(i) + side.z * s);
    }
    from.needsUpdate = true;
    const base = this.bloom.strength;
    void this.tween(calm ? 0.01 : 1.4, (k) => (this.bloom.strength = base + (calm ? 0 : 1.6) * (1 - k)));
    void this.startDust();
    await this.tween(0.5, (k) => { p.reveal.value = q.reveal.value = 1 - k; });
    this.drop(p); this.drop(q);
  }

  /** 受信中に決まった色から順に、渦へ反映する */
  tint(sea: string, land: string, peak: string) {
    const u = this.dust.material.uniforms;
    for (const [k, v] of [['uC', sea], ['uA', land], ['uB', peak]]) if (/^#[0-9a-f]{6}$/i.test(v)) (u[k].value as THREE.Color).lerp(new THREE.Color(v), 0.25);
  }

  /** 渦を球に落とし込み、惑星を立ち上げる */
  async condense(s: Star) {
    const u = this.dust.material.uniforms;
    const cs = [s.land, s.peak, s.sea].map((h) => new THREE.Color(h)), names = ['uA', 'uB', 'uC'];
    const p = (this.planet = this.add(s));
    await this.tween(2.2, (k) => { u.uFall.value = k; names.forEach((n, i) => (u[n].value as THREE.Color).lerp(cs[i], 0.06)); });
    await this.tween(1.8, (k) => { p.reveal.value = Math.max(p.reveal.value, k); u.uAlpha.value = 1 - k; });
    this.dust.visible = false;
  }

  /** 失敗したときは渦を散らして元の星に戻す */
  async scatter() {
    const u = this.dust.material.uniforms;
    await this.tween(0.8, (k) => (u.uAlpha.value = 1 - k));
    this.dust.visible = false;
  }

  /** 星の姿と名前を1枚の画像にする */
  picture(s: Star): Promise<Blob | null> {
    this.comp.render();
    const src = this.canvas, c = document.createElement('canvas');
    c.width = c.height = 1200;
    const x = c.getContext('2d')!;
    const { offsetX, offsetY } = this.cam.view!;
    const size = Math.min(src.width, src.height), k = src.width / innerWidth;
    const fit = (v: number, max: number) => Math.min(max - size / 2, Math.max(size / 2, v));
    const cx = fit(src.width / 2 - offsetX * k, src.width), cy = fit(src.height / 2 - offsetY * k, src.height);
    x.fillStyle = '#0f2050'; x.fillRect(0, 0, 1200, 1200);
    x.drawImage(src, cx - size / 2, cy - size / 2, size, size, 0, 0, 1200, 1200);
    x.fillStyle = '#f5efdf'; x.textAlign = 'center';
    const col = (t: string, px: number, right: number, top: number) => {
      x.font = `600 ${px}px "Shippori Mincho B1", serif`;
      [...t].forEach((ch, i) => {
        x.save(); x.translate(right, top + (i + 0.5) * px * 1.08);
        if (/[ー〜—…]/.test(ch)) x.rotate(Math.PI / 2);
        x.textBaseline = 'middle'; x.fillText(ch, 0, 0); x.restore();
      });
    };
    col(s.name, 76, 1110, 80);
    col(s.epithet, 28, 1030, 90);
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
}
