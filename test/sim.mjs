/* ルール処理のテスト：CPU同士と、でたらめな操作で何百試合も回して、止まったり壊れたりしないか確かめる。
   実行： node test/sim.mjs */
import { newGame, legal, free, act, view, deckErrors } from '../js/engine.js';
import { aiMove } from '../js/ai.js';
import { CARDS, SAMPLE_DECKS } from '../js/cards.js';
import { RULES } from '../js/rules.js';

for (const d of SAMPLE_DECKS) { const e = deckErrors(d.cards); if (e.length) throw new Error(d.name + ': ' + e.join(' / ')); }
// フィールドカードをぜんぶ入れたテスト用デッキ（でたらめ操作の試合で使う）
const FDECK = [...SAMPLE_DECKS[0].cards.filter(id => id[0] !== 'f'), ...Object.keys(CARDS).filter(id => CARDS[id].type === 'F'), ...Object.keys(CARDS).filter(id => CARDS[id].type === 'F')];
let seed = 1; const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(R() * a.length)];
function randomMove(S, p) {
  const L = legal(S, p), pr = S.prompt, m = pick(L.length > 2 && R() < .7 ? L.filter(x => x.a !== 'next' && x.a !== 'endturn' && x.a !== 'pass') : L), A = { a: m.a, iid: m.iid };
  if (m.tgts) A.tgt = pick(m.tgts);
  if (m.a === 'order') A.first = m.first;
  if (m.a === 'mull') A.iids = S.P[p].hand.filter(() => R() < .3);
  if (m.a === 'disc') A.iids = R() < .5 ? [] : m.ex.length && R() < .5 ? [m.ex[0]] : m.breaks.filter(() => R() < .3);
  if (m.a === 'summon' && m.mats) A.mats = m.over ? m.mats.slice(0, m.over) : m.mats.filter(() => R() < .7);
  if (m.tru) A.tru = true;
  return A;
}
function check(S) {
  const seen = new Set();
  for (const p of [0, 1]) { const P = S.P[p]; if (P.field.length > 5) throw new Error('フィールド超過'); if (P.hp > RULES.hp) throw new Error('HP超過'); if (P.cost < 0) throw new Error('コストが負');
    if (P.field.length > (S.fz != null ? 5 : 5)) throw new Error('フィールド超過');
    for (const z of ['deck', 'hand', 'field', 'end', 'seal']) for (const i of P[z]) { if (seen.has(i)) throw new Error('カード重複 ' + i); seen.add(i); if (S.C[i].z !== z || S.C[i].o !== p) throw new Error('ゾーン不一致'); } }
  for (const i in S.C) { const c = S.C[i]; if (c.under) for (const j of c.under) { if (seen.has(j) || S.C[j].z !== 'under') throw new Error('重ねたカードの不整合'); seen.add(j); } if (c.z === 'under' && !Object.values(S.C).some(x => (x.under || []).includes(+i) || (x.pend || []).includes(+i))) throw new Error('持ち主のいない重ねカード'); }
  JSON.parse(JSON.stringify(view(S, 0))); 
}
const stat = { games: 0, w: [0, 0, 0], turns: 0, moves: 0, rejected: 0, stalled: 0, used: {} };
function play(kind, g) {
  const S0 = newGame([kind[0] === 'rnd' && g % 3 === 0 ? FDECK : SAMPLE_DECKS[g % 2].cards, SAMPLE_DECKS[(g + (g >> 1)) % 2].cards], ['A', 'B'], g * 7919 + 1);
  let S = S0, n = 0;
  while (S.winner == null && n < 4000 && S.turnNo < 200) {
    if (kind[0] === 'rnd' && R() < .15) { const q = 1 - S.prompt.p, F = free(S, q); if (F.length) { const m = pick(F), e = act(S, q, { a: m.a, iid: m.iid, tgt: m.tgts && pick(m.tgts) }); if (e) throw new Error('割りこみが断られた: ' + e); stat.cut = (stat.cut || 0) + 1; check(S); n++; continue; } }   // 相手の番への割りこみ
    const p = S.prompt.p, A = kind[p] === 'ai' ? aiMove(S, p) : randomMove(S, p);
    const before = JSON.stringify(S), e = act(S, p, A);
    if (e) { stat.rejected++; if (JSON.stringify(S) !== before) throw new Error('断った操作で状態が変わった: ' + e); if (kind[p] === 'ai') throw new Error('CPUの操作が断られた: ' + e + ' ' + JSON.stringify(A)); continue; }
    if (n % 7 === 0) { S = JSON.parse(JSON.stringify(S)); }   // 保存→復元しても続けられること
    check(S); n++;
  }
  if (S.winner == null) stat.stalled++; else stat.w[S.winner]++;
  stat.games++; stat.turns += S.turnNo; stat.moves += n;
  for (const l of S.log) for (const m of l.matchAll(/《(.+?)》/g)) stat.used[m[1]] = 1;
  stat.tru = (stat.tru || 0) + S.log.filter(l => l.includes('トゥルー召喚に成功')).length;
  return S;
}
let last;
for (let g = 0; g < 300; g++) last = play(['ai', 'ai'], g);
console.log('CPU対CPU', JSON.stringify({ ...stat, used: undefined }), '平均ターン', (stat.turns / stat.games).toFixed(1));
const never = Object.values(CARDS).map(c => c.name).filter(n => !stat.used[n]); console.log('CPU戦で一度も出なかったカード:', never.join(' ') || 'なし');
Object.assign(stat, { games: 0, w: [0, 0, 0], turns: 0, moves: 0, rejected: 0, stalled: 0 });
for (let g = 0; g < 300; g++) play(['rnd', 'rnd'], g);
for (let g = 0; g < 200; g++) play(['ai', 'rnd'], g);
console.log('でたらめ操作', JSON.stringify({ ...stat, used: undefined }));
const never2 = Object.values(CARDS).map(c => c.name).filter(n => !stat.used[n]); console.log('全体で一度も出なかったカード:', never2.join(' ') || 'なし');
if (process.argv[2] === 'log') console.log(last.log.slice(-45).join('\n'));
