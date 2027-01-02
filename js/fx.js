/* 演出。盤の上に重ねた1枚のキャンバスに、火花・衝撃波・光の柱・雷・鎖などを描く。
   強いカードほど派手：strength() が 0〜5 の段階を返し、数・大きさ・揺れ・登場シーンの長さが変わる。
   座標は #stage の中の座標（スマホで回転・拡大していても同じ）。
   「視差効果を減らす」設定の人には、揺れと点滅を出さない。 */
import { CARDS } from './cards.js';
import { shape } from './marks.js';

const R = Math.random, TAU = Math.PI * 2, rnd = (a, b) => a + R() * (b - a), now = () => performance.now();
/* 演出の量。on＝全部／calm＝画面のゆれ・光の点滅・集中線だけを無くす／off＝動きなし（テスト用にも使う）。
   端末の「動きを減らす」設定がある時も、攻撃やカードを使った事が分かるように、はじめは calm にする（off にはしない） */
const saved = () => { try { return JSON.parse(localStorage.getItem('cg_fx')); } catch (e) { return null; } };
let mode = ['on', 'calm', 'off'].includes(saved()) ? saved() : matchMedia('(prefers-reduced-motion:reduce)').matches ? 'calm' : 'on';
export const fxMode = () => mode, calm = () => mode !== 'on', off = () => mode === 'off';
export function setFxMode(m) { mode = m; try { localStorage.setItem('cg_fx', JSON.stringify(m)); } catch (e) {} document.documentElement.classList.toggle('still', m === 'off'); }
document.documentElement.classList.toggle('still', mode === 'off');
let cv, c, app, view, items = [], raf = 0, sprites = {}, pics = {};
/* 端末が重そうなら、粒の数と絵の細かさを自動で下げる（Q＝1がふつう） */
let Q = 1, slow = 0, lastT = 0; const many = n => Math.max(1, Math.round(n * Q));

/* 種類の色 [明るい色, 芯の色] */
export const COL = { M: ['#ffcf6b', '#fff3cf'], B: ['#c9b8ff', '#ffffff'], X: ['#5f8dff', '#dbe6ff'], L: ['#ff4f9a', '#ffe0ee'], J: ['#e8ecff', '#ffffff'], R: ['#a86bff', '#efe0ff'], F: ['#57cfff', '#e0f7ff'], T: ['#a9e07f', '#f0ffe4'],
  fire: ['#ff7a2e', '#ffe6b0'], red: ['#ff3d3d', '#ffd9c9'], green: ['#5dea8a', '#e6ffe9'], blue: ['#59b8ff', '#e4f5ff'], seal: ['#9b4dff', '#ecd9ff'], wind: ['#a5ffd9', '#ffffff'], gold: ['#ffc83d', '#fff6d2'], dark: ['#7a2bd6', '#ff5470'], bolt: ['#7fb4ff', '#ffffff'], ghost: ['#74f0c8', '#e9fff7'] };

/* カードの強さ 0〜5。ATKでも決められる */
export function strength(id, tr) {
  const d = CARDS[id]; if (!d || d.type === 'T') return 0;
  if (d.type === 'L' || tr || d.cost >= 10) return 5;
  if (d.type === 'X') return d.ex >= 15 ? 5 : 4;
  return d.cost >= 8 ? 4 : d.cost >= 6 ? 3 : d.cost >= 3 ? 2 : 1;
}
export const atkTier = n => n >= 12000 ? 5 : n >= 9000 ? 4 : n >= 6000 ? 3 : n >= 3000 ? 2 : 1;

export function initFx(stage, appEl, view0) {
  app = appEl; view = view0; cv = document.createElement('canvas'); cv.className = 'fxc'; cv.setAttribute('aria-hidden', 'true'); stage.appendChild(cv); c = cv.getContext('2d');
}
function size() {
  const r = Math.min(Q < .8 ? 1 : 1.5, (devicePixelRatio || 1) * view.k), w = Math.round(view.W * r), h = Math.round(view.H * r);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } c.setTransform(r, 0, 0, r, 0, 0);
}
/* over：false＝光として重ねる / true＝光の下に、ふつうに描く（暗がり・煙・破片） / 2＝いちばん上に描く（文字） */
function add(life, draw, delay = 0, over = false) { items.push({ t: now() + delay, life, draw, over }); if (!raf) { lastT = 0; raf = requestAnimationFrame(tick); } }
function tick() {
  size(); c.clearRect(0, 0, view.W, view.H); const t = now(), dt = t - lastT; items = items.filter(i => t < i.t + i.life);
  if (lastT && dt < 400) { slow = dt > 30 ? slow + 1 : Math.max(0, slow - .5); if (slow > 14 && Q > .4) { Q *= .75; slow = 0; } } lastT = t;
  for (const pass of [true, false, 2]) { c.globalCompositeOperation = pass === false ? 'lighter' : 'source-over'; for (const i of items) if (i.over === pass && t >= i.t) { c.save(); i.draw((t - i.t) / i.life, (t - i.t) / 1000); c.restore(); } }
  raf = items.length ? requestAnimationFrame(tick) : 0; if (!raf) c.clearRect(0, 0, view.W, view.H);
}
export function clearFx() { items = []; }
/* 登場シーンを飛ばした時：これから出る物を ms だけ早める */
export function hurry(ms) { const t = now(); for (const i of items) if (i.t > t) i.t = Math.max(t, i.t - ms); }
function sprite(col) {
  if (sprites[col]) return sprites[col]; const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(.22, col); r.addColorStop(1, col + '00'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return sprites[col] = s;
}
const glows = {}; function glow(col) {
  if (glows[col]) return glows[col]; const s = document.createElement('canvas'); s.width = s.height = 128; const g = s.getContext('2d'), h = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [k, a] of [[0, 'aa'], [.25, '78'], [.5, '38'], [.75, '10'], [1, '00']]) h.addColorStop(k, col + a); g.fillStyle = h; g.fillRect(0, 0, 128, 128); return glows[col] = s;
}
const pic = id => { const u = CARDS[id] && CARDS[id].img; if (!u) return null; if (!pics[u]) { pics[u] = new Image(); pics[u].src = u; } return pics[u].complete && pics[u].naturalWidth ? pics[u] : null; };
const out = p => 1 - (1 - p) ** 3;

/* ---- 部品 ---- */
export function sparks(x, y, n, col, { speed = 420, size: s = 5, life = 700, grav = 500, up = 0, spread = TAU, ang = 0, delay = 0, streak = .06, w = 0, h = 0 } = {}) {   // 尾を引いて飛ぶ火花（先が太く、尾が細い）
  const ps = Array.from({ length: many(n) }, () => { const a = ang + (R() - .5) * spread, v = speed * (.2 + .8 * R() ** 1.4); return { x: x + (R() - .5) * w, y: y + (R() - .5) * h, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .8 - up * rnd(.4, 1), s: s * rnd(.35, 1.1), d: rnd(.45, 1), hot: R() < .4 }; });
  add(life, (p, t) => { const E = Math.exp(-3 * t), e = (1 - E) / 3; for (const q of ps) { const k = p / q.d; if (k >= 1) continue; const px = q.x + q.vx * e, py = q.y + q.vy * e + grav * t * t * .5, ux = q.vx * E, uy = q.vy * E + grav * t, V = Math.hypot(ux, uy) || 1, L = V * streak + q.s * 1.5, nx = -uy / V, ny = ux / V, z = q.s * (1 - k * .7) * .62; for (const [cl, m, a] of [[col, 2.6, .28], [col, 1, 1], ...(q.hot ? [['#ffffff', .5, .9]] : [])]) { c.globalAlpha = (1 - k * k) * a; c.fillStyle = cl; c.beginPath(); c.moveTo(px - ux / V * L, py - uy / V * L); c.lineTo(px + nx * z * m, py + ny * z * m); c.lineTo(px + ux / V * z * m, py + uy / V * z * m); c.lineTo(px - nx * z * m, py - ny * z * m); c.fill(); } } }, delay);
}
export function motes(x, y, n, col, { w = 80, h = 60, rise = 130, size: s = 5, life = 1200, delay = 0 } = {}) {
  const ps = Array.from({ length: many(n) }, () => ({ x: x + (R() - .5) * w, y: y + (R() - .5) * h, v: rise * rnd(.5, 1.2), s: s * rnd(.5, 1.5), o: R() * TAU, d: rnd(0, .35) })), sp = sprite(col);
  add(life, (p, t) => { for (const q of ps) { const k = (p - q.d) / (1 - q.d); if (k <= 0 || k >= 1) continue; const z = q.s * Math.sin(k * Math.PI); c.globalAlpha = Math.sin(k * Math.PI); c.drawImage(sp, q.x + Math.sin(q.o + t * 4) * 7 - z * 2, q.y - q.v * k - z * 2, z * 4, z * 4); } }, delay);
}
export function ring(x, y, r1, col, { r0 = 0, life = 550, width = 10, flat = .62, delay = 0, inward = false } = {}) {
  add(life, p => { const e = inward ? 1 - out(p) : out(p), r = r0 + (r1 - r0) * e; c.globalAlpha = inward ? Math.min(1, p * 3) * (1 - p * .4) : 1 - p; const ga = c.globalAlpha; for (const [k, l, al] of [[3.6, col, .2], [2, col, .35], [1, col, 1], [.35, '#fff', 1]]) { c.globalAlpha = ga * al; c.strokeStyle = l; c.lineWidth = Math.max(.5, width * (inward ? 1 : 1 - p) * k); c.beginPath(); c.ellipse(x, y, Math.max(1, r), Math.max(1, r * flat), 0, 0, TAU); c.stroke(); } }, delay);
}
/* 光の柱と光の筋は、ふちがぼけた画像を先に作っておいて引きのばす */
const soft = {};
function beam(col, kind) {
  const k = kind + col; if (soft[k]) return soft[k]; const s = document.createElement('canvas'), W = 96, H = 256; s.width = W; s.height = H; const g = s.getContext('2d'), h = g.createLinearGradient(0, 0, W, 0);
  h.addColorStop(0, col + '00'); h.addColorStop(.3, col + '55'); h.addColorStop(.44, col); h.addColorStop(.5, '#fff'); h.addColorStop(.56, col); h.addColorStop(.7, col + '55'); h.addColorStop(1, col + '00');
  g.fillStyle = h; if (kind === 'ray') { g.beginPath(); g.moveTo(W / 2, H); g.lineTo(0, 0); g.lineTo(W, 0); g.fill(); } else g.fillRect(0, 0, W, H);
  const v = g.createLinearGradient(0, 0, 0, H); if (kind === 'ray') { v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(.75, 'rgba(0,0,0,.7)'); v.addColorStop(1, '#000'); } else { v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(.45, 'rgba(0,0,0,.75)'); v.addColorStop(.9, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)'); }
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = v; g.fillRect(0, 0, W, H); return soft[k] = s;
}
export function pillar(x, y, w, col, { life = 900, delay = 0, h = y + 60 } = {}) {
  add(life, p => { const k = p < .12 ? p / .12 : 1 - (p - .12) / .88, im = beam(col, 'pil'), H = h * 1.08; for (const [m, a] of [[2.6, .55], [1.1, 1]]) { const ww = w * m * (.3 + .7 * k); c.globalAlpha = Math.min(1, k * 1.2) * a; c.drawImage(im, x - ww, y - h, ww * 2, H); } const sp = glow(col), z = w * 3.4 * k; c.globalAlpha = k; c.drawImage(sp, x - z, y - z * .45, z * 2, z * .9); }, delay);
}
export function rays(x, y, len, col, { n = 14, life = 1300, delay = 0, a = .5 } = {}) {
  const rs = Array.from({ length: n }, (_, i) => [TAU * i / n + rnd(-.16, .16), rnd(.05, .2), rnd(.55, 1), rnd(.4, 1), i % 2 ? 1 : -.6]);
  add(life, (p, t) => { const im = beam(col, 'ray'), f = Math.min(1, p * 5, (1 - p) * 2.5); c.translate(x, y); for (const [o, w, l, al, d] of rs) { c.save(); c.rotate(o + t * .22 * d); c.globalAlpha = a * f * al; const L = len * l * (.6 + .4 * out(Math.min(1, p * 4))); c.drawImage(im, -L * w, -L, L * w * 2, L); c.restore(); } const z = len * .2 * f, sp = glow(col); c.globalAlpha = a * f; c.drawImage(sp, -z, -z, z * 2, z * 2); }, delay);
}
export function flash(col, a = .6, life = 260, delay = 0) { if (calm()) return; add(life, p => { c.globalAlpha = a * (1 - p); c.fillStyle = col; c.fillRect(0, 0, view.W, view.H); }, delay); }
export function dim(a = .6, life = 900, delay = 0) { add(life, p => { c.globalAlpha = a * Math.min(1, p * 6, (1 - p) * 4); c.fillStyle = '#04050a'; c.fillRect(0, 0, view.W, view.H); }, delay, true); }
const zig = (x0, y0, x1, y1, j) => { let P = [[x0, y0], [x1, y1]]; for (let n = 0; n < 5; n++) { const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const [a, b] = P[i - 1], [d, e] = P[i]; Q.push([(a + d) / 2 + (R() - .5) * j, (b + e) / 2 + (R() - .5) * j * .5], P[i]); } P = Q; j *= .55; } return P; };
export function bolt(x0, y0, x1, y1, col, { width = 7, life = 420, delay = 0, fork = 3 } = {}) {
  const L = Math.hypot(x1 - x0, y1 - y0), main = zig(x0, y0, x1, y1, L * .32), br = Array.from({ length: fork }, () => { const s = main[Math.floor(rnd(.2, .8) * main.length)]; return zig(s[0], s[1], s[0] + (R() - .5) * L * .6, s[1] + rnd(.1, .4) * L, L * .15); });
  add(life, p => { const k = p < .12 ? 1 : p < .22 ? .25 : p < .4 ? .9 : (1 - p) * 1.2; for (const [P, w] of [[main, 1], ...br.map(b => [b, .45])]) for (const [m, l, al] of [[3.4, col, .22], [1.3, col, .75], [.5, '#fff', 1]]) { c.globalAlpha = Math.max(0, Math.min(1, k * al)); c.strokeStyle = l; c.lineWidth = width * w * m; c.lineJoin = 'round'; c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); } }, delay);
}
export function slash(x, y, len, ang, col, { width = 20, life = 320, delay = 0 } = {}) {
  add(life, p => { const s = out(Math.min(1, p * 2.4)), f = p < .35 ? 1 : 1 - (p - .35) / .65; c.translate(x, y); c.rotate(ang); c.globalAlpha = f; const a = -len / 2, b = -len / 2 + len * s; for (const [k, l] of [[1, col], [.42, '#fff']]) { const w = width * k * (.4 + .6 * f); c.fillStyle = l; c.beginPath(); c.moveTo(a, 0); c.quadraticCurveTo((a + b) / 2, -w * 1.5, b, 0); c.quadraticCurveTo((a + b) / 2, w * .35, a, 0); c.fill(); } }, delay);
}
/* 魔法陣の絵。にじむ光つきで1度だけ作り、あとは回して重ねる。kind：0＝外側の輪と文字、1＝内側の星 */
const seals = {};
function sealPic(col, kind, n) {
  const k = col + kind + n; if (seals[k]) return seals[k]; const S = 512, s = document.createElement('canvas'); s.width = s.height = S; const g = s.getContext('2d'), A = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  g.translate(S / 2, S / 2); g.lineJoin = g.lineCap = 'round'; let seed = 7 + n * 13; const rr = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const paint = () => {
    const arc = (r, w, x = 0, y = 0) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); }, poly = (r, m, o, st, w) => { g.lineWidth = w; g.beginPath(); for (let i = 0; i <= m; i++) { const [x, y] = A(r, TAU * i * st / m + o); g[i ? 'lineTo' : 'moveTo'](x, y); } g.stroke(); };
    if (!kind) {
      arc(232, 5); arc(222, 1.6); arc(180, 2.6); arc(173, 1.2); seed = 7 + n * 13;
      for (let i = 0; i < 24; i++) { g.save(); g.rotate(TAU * i / 24); g.translate(0, -201); g.lineWidth = 3.4; const q = [[-7, -12], [7, -12], [-7, 0], [7, 0], [-7, 12], [7, 12], [0, -12], [0, 12]]; g.beginPath(); g.moveTo(...q[6]); g.lineTo(...q[7]); for (let j = 0; j < 2; j++) { g.moveTo(...q[Math.floor(rr() * 8)]); g.lineTo(...q[Math.floor(rr() * 6)]); } g.stroke(); g.restore(); }   // 文字のように見える線（意味は無い）
      for (let i = 0; i < 4; i++) { const [x, y] = A(227, TAU * i / 4); g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(...A(248, TAU * i / 4)); g.lineTo(...A(227, TAU * i / 4 + .05)); g.lineTo(...A(206, TAU * i / 4)); g.lineTo(...A(227, TAU * i / 4 - .05)); g.fill(); }
    } else {
      for (const o of n % 2 ? [0] : [0, Math.PI / n]) poly(168, n % 2 ? n : n / 2 < 3 ? 3 : n / 2, o, n % 2 ? 2 : 1, 4); if (!(n % 2)) for (let o = 0; o < 2; o++) poly(168, n / 2, TAU / n * o, 1, 4);
      arc(118, 2); arc(66, 4); arc(58, 1.4); for (let i = 0; i < n; i++) { const a = TAU * i / n, [x, y] = A(142, a); arc(15, 2.6, x, y); arc(5, 3, x, y); const [u, v] = A(66, a), [z, w] = A(118, a); g.lineWidth = 1.6; g.beginPath(); g.moveTo(u, v); g.lineTo(z, w); g.stroke(); }
      poly(56, 4, Math.PI / 4, 1, 2); poly(56, 4, 0, 1, 2);
    }
  };
  g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 26; paint(); g.shadowBlur = 10; paint(); g.shadowBlur = 0; g.strokeStyle = '#ffffff'; g.globalAlpha = .55; paint(); return seals[k] = s;
}
export function circle(x, y, r, col, { life = 1000, delay = 0, flat = .62, n = 6, dir = 1 } = {}) {
  add(life, (p, t) => {
    const s = out(Math.min(1, p * 3.4)), q = r * 1.1 * s, a = Math.min(1, p * 7, (1 - p) * 3), sp = glow(col); c.translate(x, y); c.scale(1, flat);
    c.globalAlpha = a * .55; c.drawImage(sp, -q * 1.35, -q * 1.35, q * 2.7, q * 2.7);
    c.globalAlpha = a * .9; c.save(); c.rotate((t * .9 + (1 - s) * 2) * dir); c.drawImage(sealPic(col, 0, n), -q, -q, q * 2, q * 2); c.restore(); c.rotate(-(t * 1.5 + (1 - s) * 3) * dir); c.drawImage(sealPic(col, 1, n), -q, -q, q * 2, q * 2);
  }, delay);
}
/* ---- 煙・炎・衝撃 ---- */
/* もやもやした固まり。むらのある丸を何枚か作っておいて、回しながら重ねる */
const puffs = {};
function puff(col, k) {
  const key = col + k; if (puffs[key]) return puffs[key]; const s = document.createElement('canvas'); s.width = s.height = 128; const g = s.getContext('2d');
  for (let i = 0; i < 26; i++) { const a = R() * TAU, d = Math.sqrt(R()) * 36, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = rnd(12, 27), h = g.createRadialGradient(x, y, 0, x, y, r); h.addColorStop(0, col + '48'); h.addColorStop(1, col + '00'); g.fillStyle = h; g.fillRect(0, 0, 128, 128); }
  return puffs[key] = s;
}
/* 爆炎：白→色→暗い煙 の順に広がる */
export function fire(x, y, r, col = COL.fire[0], { delay = 0, life = 760, n = 12, smoke = true, flat = .85 } = {}) {
  const mk = m => Array.from({ length: many(m) }, () => { const a = R() * TAU, d = Math.sqrt(R()); return { x: Math.cos(a) * d, y: Math.sin(a) * d * flat, z: rnd(.55, 1.1), o: R() * TAU, w: rnd(-1.6, 1.6), k: Math.floor(R() * 3), s: rnd(0, .16) }; }), A = mk(n), S = mk(n * .7);
  if (smoke) add(life * 1.7, p => { for (const q of S) { const e = out(p), z = r * q.z * (.7 + e * .9); c.save(); c.globalAlpha = Math.min(1, p * 5) * (1 - p) * .62; c.translate(x + q.x * r * (.5 + e * .7), y + q.y * r * (.5 + e * .5) - r * p * .7); c.rotate(q.o + q.w * p); c.drawImage(puff('#1a1310', q.k), -z, -z, z * 2, z * 2); c.restore(); } }, delay + 70, true);
  add(life, p => { for (const q of A) { const k = (p - q.s) / (1 - q.s); if (k <= 0) continue; const e = out(k), z = r * q.z * (.35 + e * .75) * (1 - .6 * k * k); c.save(); c.translate(x + q.x * r * e * 1.1, y + q.y * r * e * 1.1 - r * k * .45); c.rotate(q.o + q.w * k); for (const [cl, a, m] of [[col, (1 - k) ** 2.2 * .8, 1], ['#ffe2a0', Math.max(0, 1 - k * 3.2) * .7, .5]]) { if (!a) continue; c.globalAlpha = a; c.drawImage(puff(cl, q.k), -z * m, -z * m, z * 2 * m, z * 2 * m); } c.restore(); } const z = r * 2.4 * (1 - p * .4), sp = glow(col); c.globalAlpha = (1 - p) ** 1.5; c.drawImage(sp, x - z, y - z, z * 2, z * 2); }, delay);
}
/* 土煙：地面にそって外へ広がる */
export function dust(x, y, r, { delay = 0, life = 900, n = 16, col = '#b9a78c' } = {}) {
  const P = Array.from({ length: many(n) }, (_, i) => ({ a: TAU * i / n + rnd(-.2, .2), d: rnd(.7, 1.15), z: rnd(.22, .42), o: R() * TAU, k: Math.floor(R() * 3) }));
  add(life, p => { const e = out(p); for (const q of P) { const z = r * q.z * (.5 + e), X = x + Math.cos(q.a) * r * q.d * e, Y = y + Math.sin(q.a) * r * q.d * e * .5 - p * 12; c.save(); c.globalAlpha = Math.min(1, p * 8) * (1 - p) * .85; c.translate(X, Y); c.rotate(q.o + p); c.drawImage(puff(col, q.k), -z, -z * .7, z * 2, z * 1.4); c.restore(); } }, delay, true);
}
/* 地割れ：光る割れ目が走って、ゆっくり消える */
export function cracks(x, y, r, col, { delay = 0, life = 1500, n = 9, flat = .6 } = {}) {
  const L = Array.from({ length: n }, (_, i) => { let a = TAU * i / n + rnd(-.25, .25), d = 8; const len = r * rnd(.6, 1.1), P = [[Math.cos(a) * d, Math.sin(a) * d]]; while (d < len) { d += rnd(12, 30); a += rnd(-.3, .3); P.push([Math.cos(a) * d, Math.sin(a) * d]); } return P; });
  const line = (P, s, w0) => { const m = P.length * s; for (let i = 1; i < P.length && i <= m; i++) { c.lineWidth = Math.max(.6, w0 * (1 - i / P.length)); c.beginPath(); c.moveTo(P[i - 1][0], P[i - 1][1] * flat); c.lineTo(P[i][0], P[i][1] * flat); c.stroke(); } };
  add(life, p => { const s = Math.min(1, p * 9); c.translate(x, y); c.lineCap = 'round'; c.globalAlpha = Math.min(1, (1 - p) * 2) * .9; c.strokeStyle = '#070605'; for (const P of L) line(P, s, 8); }, delay, true);
  add(life, p => { const s = Math.min(1, p * 9), f = (1 - p) ** 1.5; c.translate(x, y); c.lineCap = 'round'; for (const [w, l, a] of [[13, col, .28], [4.5, col, 1], [1.8, '#ffffff', 1]]) { c.strokeStyle = l; c.globalAlpha = f * a; for (const P of L) line(P, s, w); } }, delay);
}
/* まわりを暗くして、当たる場所だけ明るく残す。白く飛ばすより、何が起きたか見える */
export function spot(x, y, r, a = .6, life = 700, delay = 0) { if (calm()) return; add(life, p => { const g = c.createRadialGradient(x, y, r * .55, x, y, Math.max(r * 2.4, 10)); g.addColorStop(0, 'rgba(3,4,9,0)'); g.addColorStop(1, 'rgba(3,4,9,1)'); c.globalAlpha = a * Math.min(1, p * 7, (1 - p) * 3); c.fillStyle = g; c.fillRect(0, 0, view.W, view.H); }, delay, true); }
/* まわりから中心へ集まる速さの線 */
export function speed(x, y, col, { delay = 0, life = 420, n = 70, r0 = 170 } = {}) {
  if (calm()) return; const D = Math.hypot(view.W, view.H) * .62, L = Array.from({ length: many(n) }, () => [R() * TAU, rnd(1.1, 2.4), rnd(1.5, 6), R()]);
  add(life, p => { c.translate(x, y); for (const [a, d, w, o] of L) { const f = Math.sin(Math.min(1, p * 1.2 + o * .1) * Math.PI); if (f <= 0) continue; const i = r0 * d, C = Math.cos(a), S = Math.sin(a); c.globalAlpha = f * .38; c.fillStyle = o > .7 ? '#fff' : col; c.beginPath(); c.moveTo(C * i, S * i); c.lineTo(C * D - S * w, S * D + C * w); c.lineTo(C * D + S * w, S * D - C * w); c.fill(); } }, delay);
}
/* 光の軌跡：a から b へ走り抜けた跡 */
export function trail(a, b, w, col, { delay = 0, run = 130, life = 460 } = {}) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, g = Math.atan2(dy, dx), im = beam(col, 'pil');
  add(life, (p, t) => { const h = Math.min(1, t * 1000 / run), tl = Math.max(0, (t * 1000 - run * .7) / (life - run * .7)), len = L * (h - tl * .9); if (len <= 4) return; c.translate(a.x + dx * h, a.y + dy * h); c.rotate(g + Math.PI / 2); for (const [m, al] of [[2.2, .45], [1, 1]]) { c.globalAlpha = al * (1 - tl); c.save(); c.scale(1, -1); c.drawImage(im, -w * m / 2, -len, w * m, len); c.restore();} const z = w * 1.6, sp = glow(col); c.globalAlpha = 1 - tl; c.drawImage(sp, -z, -z, z * 2, z * 2); }, delay);
}
/* 何が起きたかを、当たった場所に大きな文字で出す。mark＝マークの種類 */
const P2 = {}; export function word(x, y, text, col, { delay = 0, life = 1050, size: z = 30, mark, num } = {}) {   // num＝HPの増減。後ろの帯を付けず、数字の書体で出す
  y = Math.max(z, Math.min(view.H - z, y)); const m = mark && shape(mark); if (m && !P2[mark]) P2[mark] = new Path2D(m);
  add(life, p => {
    const s = off() ? 1 : p < .09 ? 2 - p / .09 : p < .15 ? 1 - .06 * Math.sin((p - .09) / .06 * Math.PI) : 1, a = p < .05 ? p / .05 : p > .78 ? (1 - p) / .22 : 1; c.font = `800 ${z}px ${num ? '"Num",' : ''}"Shippori Mincho B1","Hiragino Mincho ProN","Yu Mincho",serif`; c.textBaseline = 'middle'; const w = c.measureText(text).width, iw = m ? z * 1.25 : 0, T = w + iw, X = Math.max(T / 2 + 14, Math.min(view.W - T / 2 - 14, x));
    c.translate(X, y - (p > .78 ? (p - .78) * 60 : 0)); c.scale(s, s); c.globalAlpha = a * .8; const g = c.createLinearGradient(-T * .8, 0, T * .8, 0); g.addColorStop(0, 'rgba(6,7,12,0)'); g.addColorStop(.25, 'rgba(6,7,12,.95)'); g.addColorStop(.75, 'rgba(6,7,12,.95)'); g.addColorStop(1, 'rgba(6,7,12,0)'); if (!num) { c.fillStyle = g; c.fillRect(-T * .8, -z * .72, T * 1.6, z * 1.44); }
    c.globalAlpha = a; if (m) { c.save(); const k = z * 1.05 / 512; c.translate(-T / 2, -z * .54); c.scale(k, k); c.fillStyle = col; c.fill(P2[mark]); c.restore(); }
    c.lineJoin = 'round'; c.lineWidth = z * .2; c.strokeStyle = '#0a0b10'; c.strokeText(text, -T / 2 + iw, 0); c.fillStyle = col; c.fillText(text, -T / 2 + iw, 0); c.lineWidth = z * .02;
  }, delay, 2);
}
export function chains(b, col, { delay = 0, n = 4, life = 900 } = {}) {
  const L = [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, -1], [0, 1]].slice(0, n).map(([sx, sy]) => [b.x + sx * 260, b.y + sy * 200]);
  add(life, p => { const s = out(Math.min(1, p * 3.2)), f = p > .7 ? (1 - p) / .3 : 1; c.globalAlpha = f; for (const [x, y] of L) { const tx = b.x - (x - b.x) * .16, ty = b.y - (y - b.y) * .22, D = Math.hypot(tx - x, ty - y), a = Math.atan2(ty - y, tx - x), m = Math.floor(D / 13 * s); for (let i = 0; i < m; i++) { c.save(); c.translate(x + Math.cos(a) * 13 * i, y + Math.sin(a) * 13 * i); c.rotate(a); c.strokeStyle = i % 2 ? '#e8d9ff' : col; c.lineWidth = 2.6; c.beginPath(); c.ellipse(0, 0, 9, i % 2 ? 1.6 : 4.6, 0, 0, TAU); c.stroke(); c.restore(); } } }, delay);
}
export function swirl(b, col, { delay = 0, n = 40, life = 800 } = {}) {
  const ps = Array.from({ length: n }, () => ({ o: R() * TAU, r: rnd(.2, 1), h: R(), s: rnd(2, 5) })), sp = sprite(col);
  add(life, (p, t) => { c.globalAlpha = Math.min(1, (1 - p) * 2); for (const q of ps) { const h = (q.h + p * 1.3) % 1.4, r = (20 + h * 70) * q.r, a = q.o + t * 12, x = b.x + Math.cos(a) * r, y = b.b - h * (b.b - b.t) * 1.4 + Math.sin(a) * r * .3, z = q.s * 2.4; c.drawImage(sp, x - z, y - z, z * 2, z * 2); } }, delay);
}
export function shot(a, b, col, { delay = 0, life = 260, size: s = 16 } = {}) {
  const sp = sprite(col); add(life, p => { for (let i = 0; i < 12; i++) { const k = p * p - i * .03; if (k < 0) break; const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * 40, z = s * (1 - i / 12) * 2; c.globalAlpha = 1 - i / 12; c.drawImage(sp, x - z, y - z, z * 2, z * 2); } }, delay);
}
/* ねらい：選ばれた物の四すみを、かぎ括弧がせばまって囲む */
export function lock(b, col, { delay = 0, life = 900 } = {}) {
  const w = (b.r - b.l) / 2 + 8, h = (b.b - b.t) / 2 + 8, q = Math.min(w, h) * .55;
  add(life, p => { const k = 1 + (1 - out(Math.min(1, p * 3.2))) * 1.5, a = p < .1 ? p * 10 : p > .75 ? (1 - p) * 4 : 1; c.translate(b.x, b.y); c.scale(k, k); c.lineCap = 'square'; for (const [W, C, A] of [[11, '#000', .55], [6, col, 1], [2, '#fff', .9]]) { c.globalAlpha = a * A; c.strokeStyle = C; c.lineWidth = W; c.beginPath(); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(x * w, y * (h - q)); c.lineTo(x * w, y * h); c.lineTo(x * (w - q), y * h); } c.stroke(); } }, delay, 2);
}
/* 絵がくだけ散る */
export function shatter(b, id, tier = 1, { delay = 0, dx = 0, dy = 0, turn = 0 } = {}) {   // turn＝倒れているカードの角度
  const W = b.r - b.l, H = b.b - b.t, im = pic(id), w = turn ? H : W, h = turn ? W : H, ra = turn * Math.PI / 180, cs = Math.cos(ra), sn = Math.sin(ra), nx = 4 + Math.min(3, tier), ny = nx + 1, P = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const ox = (i + .5) / nx - .5, oy = (j + .5) / ny - .5; P.push({ i, j, ox, oy, vx: ox * rnd(200, 520) + dx * rnd(.3, 1), vy: oy * rnd(200, 420) - rnd(20, 160) + dy * rnd(.3, 1), a: rnd(-9, 9) }); }
  if (im) add(850, (p, t) => { c.globalAlpha = p < .5 ? 1 : (1 - p) * 2; for (const q of P) { const e = (1 - Math.exp(-2.5 * t)) / 2.5, pw = w / nx, ph = h / ny; c.save(); c.translate(b.x + q.ox * w * cs - q.oy * h * sn + q.vx * e, b.y + q.ox * w * sn + q.oy * h * cs + q.vy * e + 520 * t * t); c.rotate(ra + q.a * t); c.scale(1 - p * .5, (1 - p * .5) * Math.cos(q.a * t * 1.4)); c.drawImage(im, q.i * im.naturalWidth / nx, q.j * im.naturalHeight * .72 / ny, im.naturalWidth / nx, im.naturalHeight * .72 / ny, -pw / 2, -ph / 2, pw, ph); c.restore(); } }, delay, true);
  fire(b.x, b.y, w * (.5 + tier * .07), COL.fire[0], { delay, n: 8 + tier * 2, life: 560 + tier * 60 }); motes(b.x, b.y, 10 + tier * 5, COL.fire[0], { delay: delay + 120, w, h, rise: 150, life: 1200, size: 3.4 }); sparks(b.x, b.y, 18 + tier * 14, COL.fire[0], { speed: 300 + tier * 100, size: 3 + tier * .7, delay }); ring(b.x, b.y, 50 + tier * 28, COL.fire[0], { width: 4 + tier * 2, delay });
}
export function shake(n, delay = 0, at) {   // n=1〜5。at＝寄っていく場所
  if (calm() || !app || !app.animate) return; const m = [0, 2, 4, 8, 13, 20][n] || 0, k = 6 + n * 2, z = at && n >= 3 ? [0, 0, 0, .03, .055, .085][n] : 0; if (at) app.style.transformOrigin = `${at.x}px ${at.y}px`;
  const F = Array.from({ length: k }, (_, i) => { const f = m * (1 - i / k); return { transform: `translate(${((i % 2 ? 1 : -1) * f * rnd(.6, 1)).toFixed(1)}px,${(rnd(-1, 1) * f).toFixed(1)}px) scale(${(1 + z * (1 - i / k) ** 1.6).toFixed(4)})` }; });
  app.animate([{ transform: 'none' }, ...F, { transform: 'none' }], { duration: 180 + n * 90, delay, easing: 'linear' });
  if (n >= 3 && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) setTimeout(() => navigator.vibrate(n * 9), delay);
}

/* ---- 組み合わせ ---- */
/* 着地。b=カードの位置 */
export function land(b, tier, type, delay = 0) {
  const [col] = COL[type] || COL.M, y = b.b - (b.b - b.t) * .12, o = { delay }, w = b.r - b.l;
  if (tier <= 0) { ring(b.x, y, 60, col, { ...o, width: 5 }); dust(b.x, y, 46, { ...o, n: 9, life: 600 }); return; }
  if (tier >= 3) spot(b.x, b.y, w * (1 + tier * .3), .3 + tier * .1, 500 + tier * 160, Math.max(0, delay - 160));
  dust(b.x, y, w * (.75 + tier * .28), { ...o, n: 10 + tier * 3, life: 700 + tier * 130 }); circle(b.x, y, w * (.62 + tier * .2), col, { ...o, life: 620 + tier * 190, n: tier >= 4 ? 8 : tier >= 2 ? 6 : 5 });
  ring(b.x, y, 70 + tier * 40, col, { ...o, width: 6 + tier * 3 }); sparks(b.x, y, 12 + tier * tier * 7, col, { ...o, speed: 260 + tier * 130, up: 90 * tier, size: 2.6 + tier * .9, life: 560 + tier * 150 }); shake(Math.min(5, tier), delay, b);
  if (tier >= 2) { motes(b.x, y, tier * 9, col, { ...o, w: 70 + tier * 18, h: 40, rise: 110 + tier * 40, life: 800 + tier * 170 }); pillar(b.x, b.b, 18 + tier * 15, col, { ...o, life: 460 + tier * 150 }); }
  if (tier >= 3) { cracks(b.x, y, w * (.8 + tier * .32), col, { ...o, n: 5 + tier * 2, life: 900 + tier * 260 }); ring(b.x, y, 150 + tier * 75, col, { delay: delay + 90, width: 5 + tier * 3, life: 700 }); }
  if (tier >= 4) { flash(col, .26, 260, delay); rays(b.x, b.y, 380 + tier * 80, col, { ...o, life: 1300, n: 14 + tier, a: .6 }); speed(b.x, b.y, col, { ...o, r0: w * 1.5 }); for (const k of [-1, 1]) pillar(b.x + k * w * .95, b.b, 24, col, { delay: delay + 110, life: 620 }); }
  if (tier >= 5) { flash('#ffffff', .22, 160, delay); ring(b.x, y, 1000, '#ffffff', { delay: delay + 60, width: 28, life: 900 }); ring(b.x, y, 760, col, { delay: delay + 170, width: 24, life: 950 }); for (let i = 0; i < 8; i++) { const a = TAU * i / 8 + rnd(-.25, .25); bolt(b.x, b.y, b.x + Math.cos(a) * rnd(260, 430), b.y + Math.sin(a) * rnd(170, 290), col, { delay: delay + 30 + i * 40, width: 6 }); } motes(view.W / 2, view.H, 70, col, { w: view.W, h: 100, rise: view.H * .7, life: 1900, delay: delay + 120, size: 6 }); }
}
/* 攻撃が当たった瞬間。b=当たった場所、tier=攻撃力の段階、dir=1なら上へ */
export function impact(b, tier, delay = 0, hp = 0) {
  hp = Math.min(hp, 3);
  const col = tier >= 5 ? '#ff3b2e' : tier >= 4 ? '#ff6a2e' : tier >= 3 ? '#ffa23d' : '#ffd88a', o = { delay }, r = 44 + tier * 20;
  if (tier >= 3 || hp) spot(b.x, b.y, 90 + tier * 34, .28 + tier * .08, 380 + tier * 80, Math.max(0, delay - 120));
  fire(b.x, b.y, r, col, { ...o, n: 7 + tier * 2, life: 460 + tier * 90, smoke: tier >= 2 }); for (let i = 0; i < Math.max(2, tier); i++) slash(b.x, b.y, 150 + tier * 62, [-.75, .8, -.1, 1.45, .35][i] + rnd(-.1, .1), i % 2 ? '#ffffff' : col, { delay: delay + i * 48, width: 14 + tier * 7 });
  sparks(b.x, b.y, 14 + tier * 17, col, { ...o, speed: 320 + tier * 150, size: 2.8 + tier * .8 }); ring(b.x, b.y, 60 + tier * 36, col, { ...o, width: 6 + tier * 3, flat: .8 }); shake(Math.max(1, tier), delay, b);
  if (tier >= 3) { if (!hp) cracks(b.x, b.y, 70 + tier * 34, col, { ...o, n: 4 + tier * 2, life: 700 + tier * 150, flat: .85 }); speed(b.x, b.y, col, { ...o, n: 14 + tier * 9, life: 300 + tier * 30 }); }
  if (tier >= 4) { flash(col, .24, 200, delay); ring(b.x, b.y, 380, '#ffffff', { delay: delay + 70, width: 16, flat: .8, life: 650 }); }
  if (tier >= 5) { flash('#ffffff', .2, 130, delay); fire(b.x, b.y, r * 1.35, col, { delay: delay + 90, n: 12, life: 620 }); for (let i = 0; i < 7; i++) { const a = R() * TAU; bolt(b.x, b.y, b.x + Math.cos(a) * 320, b.y + Math.sin(a) * 230, col, { delay: delay + i * 36, width: 6 }); } }
  if (hp) { sparks(b.x, b.y, 26 + hp * 30, COL.red[0], { ...o, speed: 500 + hp * 100, size: 5 }); ring(b.x, b.y, 150 + hp * 70, COL.red[0], { ...o, width: 11 + hp * 5 }); shake(Math.min(5, 2 + hp), delay, b); }
}
/* レベルが上がった。Lv3 はさらに派手 */
export function levelUp(b, lv, delay = 0) {
  const col = COL.gold[0]; circle(b.x, b.b - 14, 62 + lv * 16, col, { delay, life: 900 + lv * 120, n: 8 }); pillar(b.x, b.b, 26 + lv * 14, col, { delay, life: 700 + lv * 130 }); ring(b.x, b.b - 20, 60 + lv * 34, col, { delay, width: 6 + lv * 2 }); motes(b.x, b.y, 14 * lv, col, { delay, w: 90, h: 110, rise: 170, life: 1100 });
  if (lv >= 3) { rays(b.x, b.y, 330, col, { delay }); ring(b.x, b.b - 20, 260, '#fff', { delay: delay + 110, width: 10 }); sparks(b.x, b.y, 50, col, { delay, speed: 520, up: 160 }); shake(2, delay); }
}
/* カードの効果。k=マークの種類、src=使った側の位置、to=対象の位置の並び、hpMe/hpOp=使った側・相手のHPの位置 */
export function effect(k, tier, v, { src, to = [], hpMe, hpOp, deck, hand, end, ohand, all = [] }, delay = 0) {
  const o = { delay }, T = Math.max(1, tier), mid = { x: view.W / 2, y: view.H * .48 };
  switch (k) {
    case 'kill':
      if (v === '全') { dim(.72, 1500, delay); if (tier >= 5 && !all.dark) { flash('#cfe0ff', .8, 160, delay + 250); flash('#cfe0ff', .55, 200, delay + 520); shake(5, delay + 260); for (const [i, b] of all.entries()) { bolt(b.x + rnd(-90, 90), -20, b.x, b.y, COL.bolt[0], { delay: delay + 240 + i * 90, width: 11, life: 620, fork: 5 }); sparks(b.x, b.y, 40, COL.bolt[0], { delay: delay + 260 + i * 90, speed: 560 }); ring(b.x, b.y, 150, COL.bolt[0], { delay: delay + 260 + i * 90, width: 12 }); } for (let i = 0; i < 5; i++) { const x = rnd(.1, .9) * view.W; bolt(x, -20, x + rnd(-80, 80), rnd(.3, .8) * view.H, COL.bolt[0], { delay: delay + 200 + i * 150, width: 5 }); } }
        else { const [a, b] = COL.dark; for (let i = 0; i < 4; i++) ring(src.x, src.y, 1000, i % 2 ? b : a, { delay: delay + 150 + i * 130, width: 34 - i * 5, life: 1000 }); rays(src.x, src.y, 900, a, { delay: delay + 100, n: 22, life: 1500, a: .8 }); flash(b, .5, 420, delay + 260); shake(5, delay + 240); for (const [i, q] of all.entries()) sparks(q.x, q.y, 40, b, { delay: delay + 300 + i * 50, speed: 520 }); } return; }
      for (const b of to) { shot(src, b, COL.fire[0], { ...o, size: 12 + T * 4 }); impact(b, Math.min(5, T + 1), delay + 220); sparks(b.x, b.y, 24 + T * 12, COL.fire[0], { delay: delay + 230, speed: 420, up: 120 }); } return;
    case 'seal': for (const b of to) { spot(b.x, b.y, 150, .6, 1100, delay); circle(b.x, b.y, 80 + T * 14, COL.seal[0], { ...o, life: 1100 }); chains(b, COL.seal[0], { ...o, n: 2 + Math.min(4, T) }); ring(b.x, b.y, 220, COL.seal[0], { delay: delay + 380, width: 12, inward: true, life: 420 }); flash(COL.seal[0], .22, 260, delay + 720); sparks(b.x, b.y, 34, COL.seal[0], { delay: delay + 720 }); shake(T - 1, delay + 720); } return;
    case 'bounce': case 'self': for (const b of to) { dust(b.x, b.b, 90, { ...o, n: 10, col: '#a9c9bb' }); swirl(b, COL.wind[0], { ...o, n: 30 + T * 10 }); ring(b.x, b.b, 110, COL.wind[0], { ...o, width: 6 }); } return;
    case 'dmg': shot(src || mid, hpOp, COL.red[0], { ...o, size: 20 }); impact(hpOp, Math.min(4, 1 + (+v || 1)), delay + 230, +v || 1); return;
    case 'heal': motes(hpMe.x, hpMe.y, 16 + 14 * (parseInt(v) || 2), COL.green[0], { ...o, w: 130, h: 80, rise: 130, life: 1300 }); ring(hpMe.x, hpMe.y, 110, COL.green[0], { ...o, width: 8, flat: 1 }); rays(hpMe.x, hpMe.y, 150, COL.green[0], { ...o, a: .3, life: 900 }); return;
    case 'guard': circle(hpMe.x, hpMe.y, 95, COL.blue[0], { ...o, flat: 1, life: 1200 }); ring(hpMe.x, hpMe.y, 110, COL.blue[0], { ...o, width: 10, flat: 1 }); return;
    case 'draw': if (deck && hand) for (let i = 0; i < Math.min(5, parseInt(v) || 1); i++) shot(deck, hand, COL.gold[0], { delay: delay + i * 110, life: 380, size: 11 }); return;
    case 'atk': for (const b of to) { motes(b.x, b.b, 26 + T * 10, COL.fire[0], { ...o, w: 90, h: 30, rise: 210, life: 900 }); ring(b.x, b.b - 14, 110, COL.fire[0], { ...o, width: 9 }); pillar(b.x, b.b, 30, COL.fire[0], { ...o, life: 600 }); } return;
    case 'grave': case 'unseal': case 'revive': { const a = end || mid; motes(a.x, a.y, 26, COL.ghost[0], { ...o, w: 70, h: 60 }); if (hand) shot(a, hand, COL.ghost[0], { delay: delay + 200, life: 480, size: 14 }); ring(a.x, a.y, 80, COL.ghost[0], { ...o, width: 6 }); return; }
    case 'disc': if (ohand) { sparks(ohand.x, ohand.y, 34, COL.red[0], { ...o, up: -60 }); slash(ohand.x, ohand.y, 150, .5, COL.red[0], { ...o }); } return;
    case 'noAtk': for (const b of to) { chains(b, COL.blue[0], { ...o, n: 2 }); ring(b.x, b.y, 120, COL.blue[0], { ...o, width: 8, inward: true }); } return;
    case 'neg': circle(mid.x, mid.y, 130, COL.red[0], { ...o, life: 500 }); for (const a of [.78, -.78]) slash(mid.x, mid.y, 340, a, COL.red[0], { delay: delay + 130, width: 30, life: 420 }); sparks(mid.x, mid.y, 60, COL.blue[0], { delay: delay + 230, speed: 560 }); shake(3, delay + 200); return;
    case 'field': ring(mid.x, mid.y, 760, COL.F[0], { ...o, width: 26, life: 1100 }); ring(mid.x, mid.y, 520, '#ffffff', { delay: delay + 120, width: 10, life: 1000 }); flash(COL.F[0], .22, 520, delay); motes(mid.x, mid.y, 50, COL.F[0], { ...o, w: view.W * .8, h: view.H * .7, life: 1800, rise: 90 }); return;
  }
}
/* ブレイク・効果を使った瞬間の魔法陣 */
export function cast(x, y, tier, type, delay = 0) { const [col] = COL[type] || COL.B; circle(x, y, 60 + tier * 26, col, { delay, life: 700 + tier * 110, n: tier >= 4 ? 8 : 6 }); if (tier >= 3) { ring(x, y, 120 + tier * 40, col, { delay, width: 6 + tier }); motes(x, y, tier * 9, col, { delay, w: 200, h: 90 }); } if (tier >= 5) { rays(x, y, 520, col, { delay }); flash(col, .3, 300, delay); } }
export function finale(win) {
  const [col] = win ? COL.gold : COL.dark, x = view.W / 2, y = view.H * .42; flash(win ? '#ffffff' : '#c01224', win ? .7 : .42, 420); shake(5);
  if (win) { rays(x, y, Math.max(view.W, view.H), col, { n: 20, life: 3600, a: .3 }); for (let i = 0; i < 4; i++) sparks(rnd(.2, .8) * view.W, rnd(.2, .6) * view.H, 60, [col, '#ff9ad0', '#8fd0ff', '#ffffff'][i], { delay: 200 + i * 330, speed: 620, life: 1500, grav: 260 }); motes(x, view.H, 70, col, { w: view.W, h: 80, rise: view.H * .8, life: 3400, delay: 200, size: 6 }); ring(x, y, 900, col, { width: 30, life: 1100 }); }
  else { dim(.5, 2600); motes(x, view.H, 40, '#7d5cff', { w: view.W, h: 60, rise: view.H * .5, life: 2800, size: 4 }); for (let i = 0; i < 4; i++) bolt(x, y, rnd(0, 1) * view.W, rnd(0, 1) * view.H, '#ff4a5a', { delay: i * 60, width: 5 }); }
}
