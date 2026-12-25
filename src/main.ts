import './style.css';
import { AiError, checkKey, collide, FREE_MODELS, observe, peek, talk } from './gemini';
import { Music } from './music';
import { calm, Sky } from './sky';
import { fromShareHash, normalize, SAMPLES, toShareUrl, type Star } from './star';
import { clearKey, deleteStar, getKey, getModel, loadStars, saveStar, setKey } from './store';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const word = $<HTMLTextAreaElement>('word'), go = $<HTMLButtonElement>('go'), keyBox = $<HTMLDialogElement>('keyBox');
const chartList = document.querySelector('#chart ol')!;

let sky: Sky;
let stars: Star[] = [];
let now: Star | null = null;
let busy = false, choosing = false, replying = false;
let afterKey: (() => void) | null = null;
const music = new Music();

let noteTimer = 0;
function note(t: string, sec = 6) {
  clearTimeout(noteTimer);
  $('note').textContent = t;
  if (t && sec) noteTimer = window.setTimeout(() => ($('note').textContent = ''), sec * 1000);
}

/* ---- 表示 ---- */
function write(name: string, epithet = '', myth = '', origin = '') {
  $('name').textContent = name; $('epithet').textContent = epithet; $('myth').textContent = myth; $('origin').textContent = origin;
}
function describe(s: Star) {
  write(s.name, s.epithet, s.myth, s.parents ? `${s.parents[0]}と${s.parents[1]}の衝突から誕生` : `「${s.word}」から誕生${s.sample ? '（見本の星）' : ''}`);
  $('del').hidden = !!s.sample;
}
function drawChart() {
  chartList.replaceChildren(...[...stars].reverse().map((s) => {
    const li = document.createElement('li'), b = document.createElement('button'), i = document.createElement('i');
    i.style.background = `radial-gradient(circle at 32% 30%, ${s.peak}, ${s.land} 45%, ${s.sea})`;
    b.append(i, s.name);
    if (s.sample) { const m = document.createElement('small'); m.textContent = '見本'; b.append(m); }
    if (s === now) b.setAttribute('aria-current', 'true');
    b.disabled = busy || (choosing && s === now);
    b.onclick = () => (choosing ? void crashInto(s) : visit(s));
    li.append(b);
    return li;
  }));
}
function visit(s: Star) {
  if (busy || s === now) return;
  now = s;
  closeTalk();
  describe(s); drawChart();
  void sky.show(s);
  music.play(s);
}
function setBusy(b: boolean) {
  busy = b;
  go.disabled = b;
  document.body.classList.toggle('busy', b);
  drawChart();
}
function choose(on: boolean) {
  choosing = on;
  document.body.classList.toggle('choosing', on);
  $('crash').setAttribute('aria-pressed', String(on));
  $('crash').textContent = on ? 'やめる' : '別の星とぶつける';
  note(on ? 'ぶつける相手を下の星図から選んでください。' : '', 0);
  drawChart();
}
function fail(e: unknown, retry: () => void) {
  if (!(e instanceof AiError)) console.error(e);
  const m = e instanceof AiError ? e.message : 'うまく観測できませんでした。もう一度試してください。';
  if (e instanceof AiError && e.needKey) openKey(retry, m); else note(m, 10);
}

/* ---- 星を生む ---- */
async function birth(origin: string, ask: (cb: (t: string) => void) => Promise<unknown>, scene: Promise<void>, parents?: [string, string]) {
  const before = now;
  write('', '', '');
  note('言葉の行方を観測しています', 0);
  try {
    const raw = await Promise.all([
      ask((t) => {
        note('');
        write(peek(t, 'name'), peek(t, 'epithet'), peek(t, 'myth'));
        sky.tint(peek(t, 'sea'), peek(t, 'land'), peek(t, 'peak'));
      }),
      scene,
    ]).then((r) => r[0]);
    const s = normalize(raw, origin);
    s.parents = parents;
    now = s;
    stars.push(s);
    note('');
    describe(s);
    music.play(s);
    if (!(await saveStar(s))) note('このブラウザでは星を保存できません。残したいときはリンクをコピーしてください。', 10);
    await sky.condense(s);
    return true;
  } catch (e) {
    note('');
    await scene.catch(() => {});
    await sky.scatter();
    now = before;
    if (before) { describe(before); void sky.show(before); }
    throw e;
  }
}

async function release() {
  const text = word.value.trim();
  if (busy) return;
  if (!text) { word.focus(); note('短冊に言葉を書いてください。'); return; }
  if (!getKey()) { openKey(release); return; }
  if (choosing) choose(false);
  closeTalk(); word.blur();
  setBusy(true);
  const scene = sky.release(text, word.getBoundingClientRect());
  word.value = '';
  try { await birth(text, (cb) => observe(text, cb), scene); }
  catch (e) { word.value = text; fail(e, release); }
  finally { setBusy(false); }
}

async function crashInto(b: Star) {
  const a = now;
  if (busy || !a || a === b) return;
  if (!getKey()) { openKey(() => void crashInto(b)); return; }
  choose(false); closeTalk(); setBusy(true);
  const scene = sky.crash(a, b);
  setTimeout(() => music.impact(), 1950);
  try { await birth(`${a.word} × ${b.word}`, (cb) => collide(a, b, cb), scene, [a.name, b.name]); }
  catch (e) { fail(e, () => void crashInto(b)); }
  finally { setBusy(false); }
}

/* ---- 住人との会話 ---- */
function bubble(role: 'user' | 'model', text: string) {
  const d = document.createElement('div');
  d.className = role; d.textContent = text;
  $('log').append(d);
  $('log').scrollTop = 1e9;
  return d;
}
function openTalk() {
  if (!now) return;
  $('who').textContent = now.dweller;
  $('log').replaceChildren();
  bubble('model', now.greeting);
  now.chat.forEach((m) => bubble(m.role, m.text));
  $('talk').hidden = false;
  document.body.classList.add('talking');
  $('line').focus();
}
function closeTalk() { $('talk').hidden = true; document.body.classList.remove('talking'); }

async function send() {
  const input = $<HTMLInputElement>('line'), text = input.value.trim(), s = now;
  if (!text || !s || replying) return;
  if (!getKey()) { openKey(send); return; }
  replying = true;
  input.value = '';
  s.chat.push({ role: 'user', text });
  const mine = bubble('user', text), theirs = bubble('model', '……');
  try {
    const all = await talk(s, (t) => { theirs.textContent = t; if (now === s) $('log').scrollTop = 1e9; });
    s.chat.push({ role: 'model', text: all.trim() });
    if (!s.sample) void saveStar(s);
  } catch (e) {
    s.chat.pop(); mine.remove(); theirs.remove();
    if (now === s && !input.value) input.value = text;
    fail(e, send);
  } finally { replying = false; }
}

/* ---- APIキー ---- */
function fillModels(list: string[], chosen: string) {
  $('model').replaceChildren(...list.map((m, i) => new Option(i === 0 ? `${m}（おすすめ）` : m, m, false, m === chosen)));
}
function openKey(then: (() => void) | null = null, msg = '') {
  afterKey = then;
  const has = !!getKey();
  $<HTMLInputElement>('key').value = getKey();
  $('keyMsg').textContent = msg;
  $('keyDel').hidden = !has;
  $('modelRow').hidden = !has;
  if (has) fillModels([...new Set([...FREE_MODELS, getModel()].filter(Boolean))], getModel());
  if (!keyBox.open) keyBox.showModal();
}
async function saveKey() {
  const key = $<HTMLInputElement>('key').value.trim(), btn = $<HTMLButtonElement>('keySave');
  if (!key) { $('keyMsg').textContent = 'APIキーを貼り付けてください。'; return; }
  if (!/^[\x21-\x7e]+$/.test(key)) { $('keyMsg').textContent = 'キーに使えない文字が入っています。コピーし直してください。'; return; }
  btn.disabled = true; btn.textContent = '確認しています'; $('keyMsg').textContent = '';
  try {
    const list = await checkKey(key);
    if (!keyBox.open) return;
    const want = $('modelRow').hidden ? '' : $<HTMLSelectElement>('model').value;
    setKey(key, list.includes(want) ? want : list[0] ?? FREE_MODELS[0], $<HTMLInputElement>('keep').checked);
    const next = afterKey;
    afterKey = null;
    keyBox.close();
    if (next) next(); else note('APIキーを設定しました。短冊に言葉を書いて放ってください。');
  } catch (e) {
    $('keyMsg').textContent = e instanceof AiError ? e.message : '確認できませんでした。もう一度試してください。';
  } finally { btn.disabled = false; btn.textContent = '確認して保存'; }
}

/* ---- 操作 ---- */
function wire() {
  $('strip').onsubmit = (e) => { e.preventDefault(); void release(); };
  word.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void release(); } };
  $('sound').onclick = async () => {
    const on = await music.toggle();
    $('sound').textContent = on ? '音を止める' : '音を鳴らす';
    $('sound').setAttribute('aria-pressed', String(on));
  };
  if (!calm) music.onNote = () => sky.beat();
  $('talkOpen').onclick = openTalk;
  $('talkClose').onclick = closeTalk;
  $('say').onsubmit = (e) => { e.preventDefault(); void send(); };
  $('crash').onclick = () => choose(!choosing);
  $('share').onclick = async () => {
    if (!now) return;
    try { await navigator.clipboard.writeText(await toShareUrl(now)); note('リンクをコピーしました。開いた人にも同じ星が見えます。'); }
    catch { note('コピーできませんでした。ブラウザのクリップボードの許可を確認してください。'); }
  };
  $('shot').onclick = async () => {
    const blob = now && (await sky.picture(now));
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `kotodama-${now!.name}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('del').onclick = () => {
    const s = now;
    if (!s || s.sample || !confirm(`「${s.name}」を星図から消しますか？ 元には戻せません。`)) return;
    void deleteStar(s.id);
    stars = stars.filter((x) => x !== s);
    visit(stars[stars.length - 1]);
  };
  $('keyOpen').onclick = () => openKey();
  $('keyForm').onsubmit = (e) => { e.preventDefault(); void saveKey(); };
  $('keyCancel').onclick = () => keyBox.close();
  keyBox.onclose = () => { afterKey = null; };
  $('keyDel').onclick = () => { clearKey(); keyBox.close(); note('APIキーを削除しました。'); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && choosing) choose(false); });
  addEventListener('hashchange', async () => { const s = await fromShareHash(location.hash); if (s && !busy) await receive(s); });

  // 音声入力（対応ブラウザだけ）
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  if (SR) {
    const mic = $('mic');
    mic.hidden = false;
    let rec: any = null;
    mic.onclick = () => {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = 'ja-JP'; rec.interimResults = true;
      rec.onresult = (e: any) => { word.value = [...e.results].map((r: any) => r[0].transcript).join('').slice(0, 80); };
      rec.onerror = (e: any) => { if (e.error !== 'aborted' && e.error !== 'no-speech') note('マイクを使えませんでした。ブラウザのマイクの許可を確認してください。'); };
      rec.onend = () => { rec = null; mic.textContent = '声で書く'; };
      mic.textContent = '聞いています';
      rec.start();
    };
  }
}

async function receive(s: Star) {
  history.replaceState(null, '', location.pathname + location.search);
  stars.push(s);
  await saveStar(s);
  visit(s);
  note('届いた星を星図に加えました。');
}

async function start() {
  try { sky = new Sky($<HTMLCanvasElement>('sky')); }
  catch (e) {
    console.error(e);
    write('観測不能');
    note('このブラウザではWebGLを使えません。ブラウザの設定でハードウェアアクセラレーションをオンにしてください。', 0);
    go.disabled = true;
    return;
  }
  stars = [...SAMPLES, ...(await loadStars())];
  wire();
  const got = await fromShareHash(location.hash);
  if (got) await receive(got); else visit(stars.length > SAMPLES.length ? stars[stars.length - 1] : stars[0]);
}
void start();
