/* 演出。盤の上に重ねた1枚のキャンバスに、火花・衝撃波・光の柱・雷・鎖などを描く。
   強いカードほど派手：strength() が 0〜5 の段階を返し、数・大きさ・揺れ・登場シーンの長さが変わる。
   座標は #stage の中の座標（スマホで回転・拡大していても同じ）。
   「視差効果を減らす」設定の人には、揺れと点滅を出さない。 */
import { CARDS } from './cards.js';

const R = Math.random, TAU = Math.PI * 2, rnd = (a, b) => a + R() * (b - a), now = () => performance.now();
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
let cv, c, app, view, items = [], raf = 0, sprites = {}, pics = {};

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
  const r = Math.min(1.5, (devicePixelRatio || 1) * view.k), w = Math.round(view.W * r), h = Math.round(view.H * r);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } c.setTransform(r, 0, 0, r, 0, 0);
}
function add(life, draw, delay = 0, over = false) { items.push({ t: now() + delay, life, draw, over }); if (!raf) raf = requestAnimationFrame(tick); }
function tick() {
  size(); c.clearRect(0, 0, view.W, view.H); const t = now(); items = items.filter(i => t < i.t + i.life);
  for (const pass of [true, false]) { c.globalCompositeOperation = pass ? 'source-over' : 'lighter'; for (const i of items) if (i.over === pass && t >= i.t) { c.save(); i.draw((t - i.t) / i.life, (t - i.t) / 1000); c.restore(); } }
  raf = items.length ? requestAnimationFrame(tick) : 0; if (!raf) c.clearRect(0, 0, view.W, view.H);
}
export function clearFx() { items = []; }
/* 登場シーンを飛ばした時：これから出る物を ms だけ早める */
export function hurry(ms) { const t = now(); for (const i of items) if (i.t > t) i.t = Math.max(t, i.t - ms); }
function sprite(col) {
  if (sprites[col]) return sprites[col]; const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(.22, col); r.addColorStop(1, col + '00'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return sprites[col] = s;
}
const pic = id => { const u = CARDS[id] && CARDS[id].img; if (!u) return null; if (!pics[u]) { pics[u] = new Image(); pics[u].src = u; } return pics[u].complete && pics[u].naturalWidth ? pics[u] : null; };
const out = p => 1 - (1 - p) ** 3;

/* ---- 部品 ---- */
export function sparks(x, y, n, col, { speed = 420, size: s = 5, life = 700, grav = 500, up = 0, spread = TAU, ang = 0, delay = 0, streak = .035, w = 0, h = 0 } = {}) {
  const ps = Array.from({ length: n }, () => { const a = ang + (R() - .5) * spread, v = speed * rnd(.25, 1); return { x: x + (R() - .5) * w, y: y + (R() - .5) * h, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .8 - up * rnd(.4, 1), s: s * rnd(.5, 1.4), d: rnd(.55, 1) }; }), sp = sprite(col);
  add(life, (p, t) => { for (const q of ps) { const k = p / q.d; if (k >= 1) continue; const e = (1 - Math.exp(-3 * t)) / 3, px = q.x + q.vx * e, py = q.y + q.vy * e + grav * t * t * .5, z = q.s * (1 - k), f = Math.exp(-3 * t) * streak; c.globalAlpha = 1 - k * k; c.strokeStyle = col; c.lineWidth = z * .7; c.beginPath(); c.moveTo(px, py); c.lineTo(px - q.vx * f, py - (q.vy * Math.exp(-3 * t) + grav * t) * streak); c.stroke(); c.drawImage(sp, px - z * 2, py - z * 2, z * 4, z * 4); } }, delay);
}
export function motes(x, y, n, col, { w = 80, h = 60, rise = 130, size: s = 5, life = 1200, delay = 0 } = {}) {
  const ps = Array.from({ length: n }, () => ({ x: x + (R() - .5) * w, y: y + (R() - .5) * h, v: rise * rnd(.5, 1.2), s: s * rnd(.5, 1.5), o: R() * TAU, d: rnd(0, .35) })), sp = sprite(col);
  add(life, (p, t) => { for (const q of ps) { const k = (p - q.d) / (1 - q.d); if (k <= 0 || k >= 1) continue; const z = q.s * Math.sin(k * Math.PI); c.globalAlpha = Math.sin(k * Math.PI); c.drawImage(sp, q.x + Math.sin(q.o + t * 4) * 7 - z * 2, q.y - q.v * k - z * 2, z * 4, z * 4); } }, delay);
}
export function ring(x, y, r1, col, { r0 = 0, life = 550, width = 10, flat = .62, delay = 0, inward = false } = {}) {
  add(life, p => { const e = inward ? 1 - out(p) : out(p), r = r0 + (r1 - r0) * e; c.globalAlpha = inward ? Math.min(1, p * 3) * (1 - p * .4) : 1 - p; for (const [k, l] of [[1, col], [.35, '#fff']]) { c.strokeStyle = l; c.lineWidth = Math.max(.5, width * (inward ? 1 : 1 - p) * k); c.beginPath(); c.ellipse(x, y, Math.max(1, r), Math.max(1, r * flat), 0, 0, TAU); c.stroke(); } }, delay);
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
  add(life, p => { const k = p < .12 ? p / .12 : 1 - (p - .12) / .88, im = beam(col, 'pil'), H = h * 1.08; for (const [m, a] of [[2.6, .55], [1.1, 1]]) { const ww = w * m * (.3 + .7 * k); c.globalAlpha = Math.min(1, k * 1.2) * a; c.drawImage(im, x - ww, y - h, ww * 2, H); } const sp = sprite(col), z = w * 2.6 * k; c.globalAlpha = k; c.drawImage(sp, x - z, y - z * .45, z * 2, z * .9); }, delay);
}
export function rays(x, y, len, col, { n = 14, life = 1300, delay = 0, a = .5 } = {}) {
  const rs = Array.from({ length: n }, (_, i) => [TAU * i / n + rnd(-.16, .16), rnd(.05, .2), rnd(.55, 1), rnd(.4, 1), i % 2 ? 1 : -.6]);
  add(life, (p, t) => { const im = beam(col, 'ray'), f = Math.min(1, p * 5, (1 - p) * 2.5); c.translate(x, y); for (const [o, w, l, al, d] of rs) { c.save(); c.rotate(o + t * .22 * d); c.globalAlpha = a * f * al; const L = len * l * (.6 + .4 * out(Math.min(1, p * 4))); c.drawImage(im, -L * w, -L, L * w * 2, L); c.restore(); } const z = len * .2 * f, sp = sprite(col); c.globalAlpha = a * f; c.drawImage(sp, -z, -z, z * 2, z * 2); }, delay);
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
export function circle(x, y, r, col, { life = 1000, delay = 0, flat = .62, n = 6, dir = 1 } = {}) {
  add(life, (p, t) => { const s = out(Math.min(1, p * 3)), q = r * s; c.translate(x, y); c.scale(1, flat); c.globalAlpha = Math.min(1, p * 6, (1 - p) * 3) * .95; c.strokeStyle = col; c.lineWidth = 2.6;
    for (const k of [1, .92, .58]) { c.beginPath(); c.arc(0, 0, q * k, 0, TAU); c.stroke(); } c.rotate(t * 1.3 * dir);
    for (const o of [0, Math.PI / n]) { c.beginPath(); for (let i = 0; i <= n; i++) { const a = TAU * i * 2 / n + o * 2; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q * .92, Math.sin(a) * q * .92); } c.stroke(); }
    c.rotate(-t * 2.4 * dir); for (let i = 0; i < 24; i++) { const a = TAU * i / 24; c.beginPath(); c.moveTo(Math.cos(a) * q * .94, Math.sin(a) * q * .94); c.lineTo(Math.cos(a) * q * .99, Math.sin(a) * q * .99); c.stroke(); } }, delay);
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
/* 絵がくだけ散る */
export function shatter(b, id, tier = 1, { delay = 0, dx = 0, dy = 0 } = {}) {
  const im = pic(id), w = b.r - b.l, h = b.b - b.t, nx = 4 + Math.min(3, tier), ny = nx + 1, P = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const ox = (i + .5) / nx - .5, oy = (j + .5) / ny - .5; P.push({ i, j, ox, oy, vx: ox * rnd(200, 520) + dx * rnd(.3, 1), vy: oy * rnd(200, 420) - rnd(20, 160) + dy * rnd(.3, 1), a: rnd(-9, 9) }); }
  if (im) add(850, (p, t) => { c.globalAlpha = p < .5 ? 1 : (1 - p) * 2; for (const q of P) { const e = (1 - Math.exp(-2.5 * t)) / 2.5, pw = w / nx, ph = h / ny; c.save(); c.translate(b.x + q.ox * w + q.vx * e, b.y + q.oy * h + q.vy * e + 520 * t * t); c.rotate(q.a * t); c.scale(1 - p * .5, (1 - p * .5) * Math.cos(q.a * t * 1.4)); c.drawImage(im, q.i * im.naturalWidth / nx, q.j * im.naturalHeight * .72 / ny, im.naturalWidth / nx, im.naturalHeight * .72 / ny, -pw / 2, -ph / 2, pw, ph); c.restore(); } }, delay, true);
  sparks(b.x, b.y, 14 + tier * 12, COL.fire[0], { speed: 260 + tier * 90, size: 3 + tier * .7, delay }); ring(b.x, b.y, 50 + tier * 28, COL.fire[0], { width: 4 + tier * 2, delay });
}
export function shake(n, delay = 0) {   // n=1〜5
  if (calm() || !app || !app.animate) return; const m = [0, 2, 4, 8, 13, 20][n] || 0, k = 6 + n * 2;
  const F = Array.from({ length: k }, (_, i) => { const f = m * (1 - i / k); return { transform: `translate(${((i % 2 ? 1 : -1) * f * rnd(.6, 1)).toFixed(1)}px,${(rnd(-1, 1) * f).toFixed(1)}px)` }; });
  app.animate([{ transform: 'none' }, ...F, { transform: 'none' }], { duration: 180 + n * 90, delay, easing: 'linear' });
}

/* ---- 組み合わせ ---- */
/* 着地。b=カードの位置 */
export function land(b, tier, type, delay = 0) {
  const [col] = COL[type] || COL.M, y = b.b - (b.b - b.t) * .25, o = { delay };
  if (tier <= 0) { ring(b.x, y, 46, col, { ...o, width: 4 }); motes(b.x, y, 6, col, { ...o, w: 50, h: 20, rise: 50, life: 600, size: 3 }); return; }
  ring(b.x, y, 60 + tier * 34, col, { ...o, width: 5 + tier * 2.6 }); sparks(b.x, y, 8 + tier * tier * 6, col, { ...o, speed: 220 + tier * 110, up: 60 * tier, size: 2.4 + tier * .8, life: 520 + tier * 140 }); shake(tier - 1, delay);
  if (tier >= 2) motes(b.x, y, tier * 8, col, { ...o, w: 70 + tier * 18, h: 40, rise: 90 + tier * 35, life: 800 + tier * 160 });
  if (tier >= 3) { pillar(b.x, b.b, 26 + tier * 14, col, { ...o, life: 560 + tier * 130 }); ring(b.x, y, 130 + tier * 60, col, { delay: delay + 90, width: 4 + tier * 2, life: 700 }); }
  if (tier >= 4) { flash(col, .34, 320, delay); rays(b.x, b.y, 340 + tier * 60, col, { ...o, life: 1200, n: 12 + tier }); circle(b.x, y, 96 + tier * 10, col, { ...o, life: 1300 }); }
  if (tier >= 5) { flash('#ffffff', .75, 380, delay); ring(b.x, y, 900, '#ffffff', { delay: delay + 60, width: 26, life: 900 }); ring(b.x, y, 700, col, { delay: delay + 170, width: 20, life: 950 }); for (let i = 0; i < 6; i++) { const a = TAU * i / 6 + rnd(-.3, .3); bolt(b.x, b.y, b.x + Math.cos(a) * rnd(230, 380), b.y + Math.sin(a) * rnd(150, 260), col, { delay: delay + 30 + i * 45, width: 5 }); } motes(view.W / 2, view.H * .8, 46, col, { delay: delay + 150, w: view.W, h: view.H * .5, rise: 230, life: 2100, size: 5 }); }
}
/* 攻撃が当たった瞬間。b=当たった場所、tier=攻撃力の段階、dir=1なら上へ */
export function impact(b, tier, delay = 0, hp = 0) {
  const col = tier >= 5 ? '#ff3b2e' : tier >= 4 ? '#ff6a2e' : tier >= 3 ? '#ffa23d' : '#ffd88a', o = { delay };
  for (let i = 0; i < Math.max(1, tier - 1); i++) slash(b.x, b.y, 110 + tier * 44, [-.75, .8, -.1, 1.45][i] + rnd(-.1, .1), col, { delay: delay + i * 55, width: 10 + tier * 5 });
  sparks(b.x, b.y, 8 + tier * 14, col, { ...o, speed: 260 + tier * 130, size: 2.5 + tier * .7 }); ring(b.x, b.y, 50 + tier * 30, col, { ...o, width: 5 + tier * 2.5, flat: .8 }); shake(Math.max(1, tier - 1), delay);
  if (tier >= 4) { flash(col, .3, 240, delay); ring(b.x, b.y, 340, '#ffffff', { delay: delay + 70, width: 14, flat: .8, life: 650 }); }
  if (tier >= 5) { flash('#ffffff', .55, 200, delay); for (let i = 0; i < 5; i++) { const a = R() * TAU; bolt(b.x, b.y, b.x + Math.cos(a) * 280, b.y + Math.sin(a) * 200, col, { delay: delay + i * 40, width: 5 }); } }
  if (hp) { sparks(b.x, b.y, 20 + hp * 26, COL.red[0], { ...o, speed: 460 + hp * 90, size: 5 }); ring(b.x, b.y, 130 + hp * 60, COL.red[0], { ...o, width: 9 + hp * 5 }); shake(Math.min(5, 1 + hp * 2), delay); }
}
/* レベルが上がった。Lv3 はさらに派手 */
export function levelUp(b, lv, delay = 0) {
  const col = COL.gold[0]; pillar(b.x, b.b, 26 + lv * 14, col, { delay, life: 700 + lv * 130 }); ring(b.x, b.b - 20, 60 + lv * 34, col, { delay, width: 6 + lv * 2 }); motes(b.x, b.y, 14 * lv, col, { delay, w: 90, h: 110, rise: 170, life: 1100 });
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
    case 'seal': for (const b of to) { circle(b.x, b.y, 80 + T * 14, COL.seal[0], { ...o, life: 1100 }); chains(b, COL.seal[0], { ...o, n: 2 + Math.min(4, T) }); ring(b.x, b.y, 220, COL.seal[0], { delay: delay + 380, width: 12, inward: true, life: 420 }); flash(COL.seal[0], .22, 260, delay + 720); sparks(b.x, b.y, 34, COL.seal[0], { delay: delay + 720 }); shake(T - 1, delay + 720); } return;
    case 'bounce': case 'self': for (const b of to) { swirl(b, COL.wind[0], { ...o, n: 30 + T * 10 }); ring(b.x, b.b, 110, COL.wind[0], { ...o, width: 6 }); } return;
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
  const [col] = win ? COL.gold : COL.dark, x = view.W / 2, y = view.H * .42; flash(win ? '#ffffff' : '#ff2030', .7, 420); shake(5);
  if (win) { rays(x, y, Math.max(view.W, view.H), col, { n: 20, life: 3600, a: .3 }); for (let i = 0; i < 4; i++) sparks(rnd(.2, .8) * view.W, rnd(.2, .6) * view.H, 60, [col, '#ff9ad0', '#8fd0ff', '#ffffff'][i], { delay: 200 + i * 330, speed: 620, life: 1500, grav: 260 }); motes(x, view.H, 70, col, { w: view.W, h: 80, rise: view.H * .8, life: 3400, delay: 200, size: 6 }); ring(x, y, 900, col, { width: 30, life: 1100 }); }
  else { dim(.5, 2600); motes(x, view.H, 40, '#7d5cff', { w: view.W, h: 60, rise: view.H * .5, life: 2800, size: 4 }); for (let i = 0; i < 4; i++) bolt(x, y, rnd(0, 1) * view.W, rnd(0, 1) * view.H, '#ff4a5a', { delay: i * 60, width: 5 }); }
}
