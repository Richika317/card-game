/* 音。全部、録音された素材（audio/。出どころは audio/README.md）を鳴らす。合成音は使わない。
   効果音は tools/make_sounds.py で作り直せる。1つの名前に番号違いが複数ある時は、同じ音が続かないように順に使う。 */
const SE = { tap: 1, card: 3, dash: 2, draw: 3, shuffle: 1, place: 2, phase: 1, turn: 1, coin: 1, coinfall: 1, pick: 1, play: 1, summonA: 1, summonB: 1, summonC: 1, summonD: 1, summonE: 1, rise: 1, legend: 1, attack: 2, hit: 3, heavy: 2, boom: 1, damage: 1, destroy: 2, thunder: 1, seal: 1, bounce: 1, heal: 1, level: 1, win: 1, lose: 1 };
const BIG = { legend: 2200, boom: 900, thunder: 1500, rise: 700, damage: 500, summonC: 500, summonD: 900, summonE: 1500 };   // 鳴っている間、BGMを少し下げる
const V = new URL(import.meta.url).search, url = f => new URL('../audio/' + f + '.mp3' + V, import.meta.url).href;
const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : Math.min(10, Math.max(0, +v || 0)); } catch (e) { return d; } };
let old = null; try { old = localStorage.getItem('cg_sound'); } catch (e) {}   // 前の版の「効果音OFF」を引きつぐ
const vol = { se: get('cg_se', old === '0' ? 0 : 7), bgm: get('cg_bgm', old === '0' ? 0 : 5) };
let ctx = null, seOut, bgmOut, duck, bgmEl = null; const buf = {}, turnOf = {}, last = {}, amp = v => (v / 10) ** 1.6;   // つまみの真ん中が、耳でも真ん中に聞こえるように
export const volume = k => vol[k];
export const soundOn = () => vol.se > 0 || vol.bgm > 0;
export function setVolume(k, v) {
  vol[k] = v; try { localStorage.setItem('cg_' + k, v); } catch (e) {}
  if (!ctx) return; const g = k === 'se' ? seOut : bgmOut; g.gain.setTargetAtTime(amp(v) * (k === 'se' ? 1.6 : 1.25 * own.v), ctx.currentTime, .05); if (k === 'bgm') play();
}
/* ブラウザは、画面にさわるまで音を出せない。最初のタッチで準備する */
export function unlock() {
  try {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A();
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = .003; lim.release.value = .18; lim.connect(ctx.destination);   // 音が重なっても大きくなりすぎない
      seOut = ctx.createGain(); seOut.gain.value = amp(vol.se) * 1.6; seOut.connect(lim);
      bgmOut = ctx.createGain(); bgmOut.gain.value = amp(vol.bgm) * 1.25; duck = ctx.createGain(); duck.connect(bgmOut).connect(lim);
      bgmEl = new Audio(); bgmEl.loop = true; bgmEl.preload = 'auto'; ctx.createMediaElementSource(bgmEl).connect(duck);
      for (const k in SE) for (let i = 1; i <= SE[k]; i++) { const f = SE[k] > 1 ? k + i : k; fetch(url('se/' + f)).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => new Promise((ok, ng) => ctx.decodeAudioData(b, ok, ng))).then(b => { buf[f] = b; }).catch(() => {}); }
      play();
    }
    if (ctx.state !== 'running' && !document.hidden) ctx.resume(); if (bgmEl && bgmEl.paused) play();
  } catch (e) {}
}
/* 音が耳に届くまでの遅れ（秒）。動きと音をぴったり合わせたい所で使う */
export const lag = () => !ctx || !vol.se ? 0 : Math.min(.25, ctx.outputLatency || ctx.baseLatency || 0);
export function sfx(name, delay = 0, gain = 1) {
  if (!ctx || !vol.se || !SE[name] || document.hidden) return;
  if (delay > 40) { setTimeout(() => sfx(name, 0, gain), delay); return; }
  const now = performance.now(); if (now - (last[name] || -1e4) < 70) return; last[name] = now;   // 同じ音が同時に重なってうるさくなるのを防ぐ
  const n = turnOf[name] = ((turnOf[name] || 0) % SE[name]) + 1, b = buf[SE[name] > 1 ? name + n : name]; if (!b || ctx.state !== 'running') return;
  const s = ctx.createBufferSource(); s.buffer = b; if (SE[name] > 1 || name.startsWith('summon')) s.playbackRate.value = .97 + Math.random() * .06; if (gain !== 1) { const q = ctx.createGain(); q.gain.value = gain; s.connect(q).connect(seOut); } else s.connect(seOut); s.start();
  if (BIG[name]) { const g = duck.gain, t = ctx.currentTime, end = t + BIG[name] / 1000; if (end > duckEnd) { duckEnd = end; g.cancelScheduledValues(t); g.setTargetAtTime(.5, t, .06); g.setTargetAtTime(1, end, .5); } }
}
let duckEnd = 0;
/* BGM。曲を変える時は、いまの曲を小さくしてから次の曲を始める */
let want = null, now = null, swap = 0;
export function bgm(name) { if (name === want) return; want = name; play(); }
function play() {
  if (!bgmEl) return; if (!vol.bgm || document.hidden) { bgmEl.pause(); return; }
  if (now === want) { if (want && bgmEl.paused) bgmEl.play().catch(() => {}); return; }
  if (swap) return; const go = () => { swap = 0; if (document.hidden) { now = null; return; } now = want; if (!now) { bgmEl.pause(); return; } fade(1, .01); bgmEl.src = url('bgm/' + now); bgmEl.play().catch(() => {}); };
  if (now && !bgmEl.paused) { fade(0, .9); swap = setTimeout(go, 950); } else go();
}
const own = { v: 1 }; let fadeT = 0;
function fade(to, sec) { clearInterval(fadeT); const from = own.v, t0 = performance.now(), set = v => { own.v = v; bgmOut.gain.setTargetAtTime(amp(vol.bgm) * 1.25 * v, ctx.currentTime, .03); }; if (sec < .05) return set(to); fadeT = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / sec / 1000); set(from + (to - from) * k); if (k === 1) clearInterval(fadeT); }, 50); }
/* 画面を閉じたり別のアプリに移ったら止める */
document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) { bgmEl.pause(); ctx.suspend(); } else { ctx.resume(); play(); } });
