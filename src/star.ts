export const SURFACES = ['terran', 'desert', 'ice', 'lava', 'gas', 'crystal', 'forest', 'city'] as const;
export const SCALES = ['bright', 'wistful', 'japanese', 'eerie', 'dreamy'] as const;

export interface Msg { role: 'user' | 'model'; text: string }

export interface Star {
  id: string;
  word: string;
  name: string;
  epithet: string;
  myth: string;
  surface: (typeof SURFACES)[number];
  sea: string; land: string; peak: string; sky: string; glow: string;
  seaLevel: number; rough: number; cloud: number; lights: number;
  ring: boolean; moons: number;
  dweller: string; nature: string; greeting: string;
  scale: (typeof SCALES)[number]; tempo: number;
  parents?: [string, string];
  sample?: boolean;
  born: number;
  chat: Msg[];
}

const str = (v: unknown, max: number, d = '') => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : d);
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const hex = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : d);
const pick = <T extends string>(v: unknown, list: readonly T[], d: T) => (list.includes(v as T) ? (v as T) : d);

/** AIの出力や共有URLなど、外から来たデータはすべてここを通して安全な値に揃える */
export function normalize(raw: unknown, word: string): Star {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const p = r.parents;
  return {
    id: crypto.randomUUID(),
    word: str(word, 80, '無題'),
    name: str(r.name, 14, '名もなき星'),
    epithet: str(r.epithet, 40),
    myth: str(r.myth, 260),
    surface: pick(r.surface, SURFACES, 'terran'),
    sea: hex(r.sea, '#1c4f8f'), land: hex(r.land, '#5f8f5a'), peak: hex(r.peak, '#f2ead8'),
    sky: hex(r.sky, '#8fc7e8'), glow: hex(r.glow, '#ffc861'),
    seaLevel: num(r.seaLevel, 0, 10, 5), rough: num(r.rough, 0, 10, 5),
    cloud: num(r.cloud, 0, 10, 4), lights: num(r.lights, 0, 10, 3),
    ring: r.ring === true, moons: Math.round(num(r.moons, 0, 3, 0)),
    dweller: str(r.dweller, 20, '星の住人'), nature: str(r.nature, 200), greeting: str(r.greeting, 120, '……こんにちは。'),
    scale: pick(r.scale, SCALES, 'dreamy'), tempo: num(r.tempo, 0, 10, 4),
    parents: Array.isArray(p) && p.length === 2 ? [str(p[0], 14, '?'), str(p[1], 14, '?')] : undefined,
    born: Date.now(),
    chat: [],
  };
}

export function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}

/* 共有URL: 星のデータを圧縮してハッシュに入れる。サーバーは不要で、会話とAPIキーは含めない */
const pipe = async (data: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(t)).arrayBuffer());

export async function toShareUrl(s: Star) {
  const { id: _i, chat: _c, born: _b, sample: _s, ...rest } = s;
  const z = await pipe(new TextEncoder().encode(JSON.stringify(rest)), new CompressionStream('deflate-raw'));
  const b = btoa(String.fromCharCode(...z)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${location.href.split('#')[0]}#s=${b}`;
}

export async function fromShareHash(h: string): Promise<Star | null> {
  const m = h.match(/^#s=([\w-]{10,6000})$/);
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const z = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const o = JSON.parse(new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw'))));
    return normalize(o, o?.word);
  } catch {
    return null;
  }
}

export const SAMPLES: Star[] = [
  {
    word: '雨あがりの商店街', name: 'アマヤドリ', epithet: '水たまりだけが海の星', surface: 'terran',
    myth: 'この星の海は、だれかが傘を閉じた瞬間にひとしずくずつ増える。住人は水たまりを覗きこみ、向こう側の街でまだ降っている雨に手を振る。',
    sea: '#1f6f8b', land: '#c9785d', peak: '#f4dfb8', sky: '#a7dbe0', glow: '#ffb84d',
    seaLevel: 5.5, rough: 5, cloud: 5, lights: 8, ring: false, moons: 1,
    dweller: '傘屋のミズハ', nature: 'のんびりした聞き上手。', greeting: 'あら、濡れてない？', scale: 'wistful', tempo: 4,
  },
  {
    word: '眠れない午前三時', name: 'ヨイノコリ', epithet: '環を時計の針にした星', surface: 'gas',
    myth: '眠れなかった夜は捨てられず、この星の縞になって積もっていく。いちばん古い縞の底では、最初の夜更かしがまだ天井を見つめている。',
    sea: '#2b2f77', land: '#7d6bb8', peak: '#f0c7c0', sky: '#a99be8', glow: '#ffe08a',
    seaLevel: 4, rough: 4, cloud: 2, lights: 1, ring: true, moons: 2,
    dweller: '縞読みのトキ', nature: '夜更かし好き。', greeting: '起きてたんだ。', scale: 'dreamy', tempo: 2,
  },
  {
    word: '締め切り前夜', name: 'アトイチニチ', epithet: '燃えながら間に合う星', surface: 'lava',
    myth: '地面が熱いのは、約束が地下で走り続けているからだ。夜明けの一分前になると火山はいっせいに息を止め、翌朝にはなぜか道ができている。',
    sea: '#ff5a1f', land: '#3a2630', peak: '#8c5a52', sky: '#ff9b5e', glow: '#ffd23f',
    seaLevel: 4.5, rough: 8, cloud: 1, lights: 3, ring: false, moons: 0,
    dweller: '火守りのギリ', nature: '早口で面倒見がいい。', greeting: '話は手短にな！', scale: 'japanese', tempo: 8,
  },
].map((s, i) => ({ ...normalize(s, s.word), id: `sample-${i}`, sample: true, born: i }));
