/* 効果音。音のファイルは使わず、その場で音を合成して鳴らす（Web Audio）。
   あとで本物の音に差し替えるときは FILES に 'summon': 'audio/summon.mp3' のように書く。 */
export const FILES = {};
let ctx = null, on = true, noiseBuf = null; const cache = {};
try { on = localStorage.getItem('cg_sound') !== '0'; } catch (e) {}
export const soundOn = () => on;
export function setSound(v) { on = v; try { localStorage.setItem('cg_sound', v ? '1' : '0'); } catch (e) {} if (v) sfx('tap'); }
/* ブラウザは、画面にさわるまで音を出せない。最初のタッチで準備する */
export function unlock() { try { if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A(); const n = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, n, n); const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; } if (ctx.state === 'suspended') ctx.resume(); } catch (e) {} }

function env(g, t, a, dur, vol) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function tone(f0, f1, dur, type = 'sine', vol = .2, at = 0) { const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, .008, dur, vol); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + .02); }
function noise(f0, f1, dur, q = 1.2, vol = .25, at = 0, kind = 'bandpass') { const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, .004, dur, vol); s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * .5); s.stop(t + dur + .02); }

const SYNTH = {
  tap: () => tone(880, 880, .035, 'triangle', .08),
  draw: () => noise(2500, 7000, .09, 1.5, .22),                                            // カードをめくる
  place: () => { noise(3200, 900, .1, 1, .3); tone(170, 70, .14, 'sine', .3, .02); },     // カードを場に出す
  play: () => { noise(5200, 1800, .08, 2, .3); tone(1500, 2400, .09, 'square', .05, .03); tone(520, 1040, .22, 'triangle', .12, .06); },   // ブレイク発動
  summon: () => { tone(120, 50, .28, 'sine', .4); noise(600, 150, .25, .8, .3); tone(660, 1320, .3, 'triangle', .14, .08); tone(990, 1980, .3, 'sine', .08, .14); },
  attack: () => { noise(300, 3200, .22, 1.4, .32); tone(260, 520, .16, 'sawtooth', .06, .04); },
  hit: () => { noise(900, 200, .16, .7, .4); tone(180, 60, .2, 'square', .16); },          // 戦闘
  damage: () => { tone(140, 45, .34, 'sawtooth', .26); noise(380, 120, .28, .8, .35); },
  destroy: () => { noise(4000, 200, .38, .9, .3, 0, 'lowpass'); tone(320, 55, .36, 'triangle', .16); },
  seal: () => { tone(900, 220, .4, 'sine', .16); tone(1350, 330, .4, 'sine', .08, .04); },
  bounce: () => { noise(800, 4200, .16, 1.6, .22); },
  turn: () => { tone(523, 523, .14, 'triangle', .16); tone(784, 784, .22, 'triangle', .16, .11); },
  phase: () => tone(660, 990, .12, 'triangle', .1),
  /* 強いカードの登場・着地・必殺の音 */
  rise: () => { noise(300, 6000, .75, 1.2, .22); tone(110, 440, .8, 'sawtooth', .07); tone(330, 660, .8, 'triangle', .1, .1); },
  legend: () => { tone(55, 55, 1.6, 'sawtooth', .12); noise(200, 7000, 1.3, 1, .24); [262, 330, 392, 523, 659].forEach((f, i) => { tone(f, f, 1.5 - i * .16, 'triangle', .1, i * .14); tone(f * 2, f * 2, 1 - i * .1, 'sine', .04, i * .14); }); tone(80, 30, .6, 'sine', .5, .05); },
  boom: () => { tone(110, 26, .75, 'sine', .7); tone(70, 22, .9, 'triangle', .4); noise(1800, 60, .6, .6, .55, 0, 'lowpass'); noise(5000, 900, .18, .8, .3); },
  thunder: () => [0, .16, .3, .52].forEach((a, i) => { noise(7000, 300, .1, .5, .5, a); noise(900, 50, .7, .5, .5, a + .03, 'lowpass'); tone(90 - i * 8, 28, .6, 'sawtooth', .16, a); }),
  level: () => { [523, 784, 1047, 1568].forEach((f, i) => tone(f, f, .34, 'triangle', .14, i * .07)); noise(1500, 8000, .4, 1.4, .12); },
  heal: () => [659, 880, 1175].forEach((f, i) => tone(f, f * 1.01, .4, 'sine', .13, i * .09)),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, .3, 'triangle', .18, i * .11)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f * .97, .4, 'sawtooth', .1, i * .16)),
};
export function sfx(name, delay = 0) {
  if (!on) return;
  if (FILES[name]) { try { const a = cache[name] || (cache[name] = new Audio(FILES[name])); setTimeout(() => { a.currentTime = 0; a.play().catch(() => {}); }, delay); } catch (e) {} return; }
  if (!ctx || ctx.state !== 'running' || !SYNTH[name]) return;
  try { if (delay) setTimeout(() => { try { SYNTH[name](); } catch (e) {} }, delay); else SYNTH[name](); } catch (e) {}
}
