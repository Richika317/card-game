/* バランスを測る：つよいCPU同士をサンプルデッキの総当たりで戦わせ、デッキの勝率・先攻の勝率・カードごとの強さを出す。
   実行： node tools/balance.mjs 600   （試合数。600で3分くらい）
   カードの数字は「そのカードを1度でも手札に持った試合の勝率 − デッキ全体の勝率」。大きいほど強いカード。
   「使」は、手札に来た試合のうち実際に使った割合。低いカードは重すぎるか、使いどころが無い。 */
import { newGame, act } from '../js/engine.js';
import { think } from '../js/ai.js';
import { SAMPLE_DECKS, CARDS } from '../js/cards.js';
const N = +process.argv[2] || 600, off = +process.argv[3] || 0, D = SAMPLE_DECKS.length, mu = {}, card = {}, used = {}, first = [0, 0], turns = [], out = { n: 0 }, add = (o, k, w) => { (o[k] ??= [0, 0])[w ? 0 : 1]++; };
for (let g = 0; g < N; g++) {
  const a = g % D, b = Math.floor(g / D) % D, S = newGame([SAMPLE_DECKS[a].cards, SAMPLE_DECKS[b].cards], ['a', 'b'], (g + off) * 7919 + 13), seen = [new Set(), new Set()], pl = [new Set(), new Set()]; let n = 0, f = null;
  while (S.winner == null && n++ < 4000 && S.turnNo < 120) {
    for (const p of [0, 1]) for (const i of S.P[p].hand) seen[p].add(S.C[i].id);
    const p = S.prompt.p, k = S.prompt.kind, m = k === 'order' ? { a: 'order', first: (g >> 3) % 2 === 0 } : think(S, p, { worlds: 3, ms: 9e9 });
    if (['summon', 'play', 'field'].includes(m.a)) pl[p].add(S.C[m.iid].id); act(S, p, m); if (k === 'order') f = S.turn;
  }
  if (S.winner !== 0 && S.winner !== 1) continue; const w = S.winner; first[w === f ? 0 : 1]++; turns.push(S.turnNo); if (S.P.every(P => P.hp > 0)) out.n++;
  if (a !== b) { add(mu, a + '-' + b, w === 0); add(mu, b + '-' + a, w === 1); }
  for (const p of [0, 1]) { const d = p ? b : a; add(card, d + ':*', p === w); for (const id of seen[p]) add(card, d + ':' + id, p === w); for (const id of pl[p]) add(used, d + ':' + id, p === w); }
}
const pc = x => x ? 100 * x[0] / (x[0] + x[1]) : NaN; turns.sort((x, y) => x - y);
for (let a = 0; a < D; a++) { const t = [0, 0]; for (let b = 0; b < D; b++) if (mu[a + '-' + b]) { t[0] += mu[a + '-' + b][0]; t[1] += mu[a + '-' + b][1]; } console.log(SAMPLE_DECKS[a].name.padEnd(10, '　'), SAMPLE_DECKS.map((_, b) => a === b ? '  --' : pc(mu[a + '-' + b]).toFixed(0).padStart(3) + '%').join(' '), '  計', pc(t).toFixed(1) + '%'); }
console.log('先攻の勝率', pc(first).toFixed(1) + '%', ' 決着ターン（早い1割／まん中／遅い1割）', turns[turns.length * .1 | 0], turns[turns.length >> 1], turns[turns.length * .9 | 0], ' デッキ切れで決着', (100 * out.n / turns.length).toFixed(0) + '%');
for (let d = 0; d < D; d++) { const base = pc(card[d + ':*']); console.log('\n' + SAMPLE_DECKS[d].name); console.log(Object.keys(card).filter(k => k.startsWith(d + ':') && !k.endsWith('*')).map(k => { const u = used[k] || [0, 0], c = card[k]; return [pc(c) - base, CARDS[k.split(':')[1]].name + ' ' + (pc(c) - base).toFixed(1) + '（使' + Math.min(100, Math.round(100 * (u[0] + u[1]) / (c[0] + c[1]))) + '%）']; }).sort((x, y) => y[0] - x[0]).map(x => x[1]).join('、')); }
