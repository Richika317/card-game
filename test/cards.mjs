/* カード1枚ずつの確認：場面を作って使い、カードに書いてあるとおりになるか調べる。
   実行： node test/cards.mjs */
import { newGame, legal, act, power, kw, deckErrors, view } from '../js/engine.js';
import { CARDS, SAMPLE_DECKS } from '../js/cards.js';
import { RULES } from '../js/rules.js';

let ok = 0; const bad = [];
const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else bad.push(`${n}：${JSON.stringify(a)}（正しくは ${JSON.stringify(b)}）`); };
const other = p => 1 - p;
/* 場面を作る。{me:{hand,field,end,seal}, op:{…}, turnNo, phase} の id で並べる。自分＝0 */
function scene(o = {}) {
  const S = newGame([Array(60).fill('c501'), Array(60).fill('c501')], ['自分', '相手'], 7);
  while (S.prompt.kind !== 'main') act(S, S.prompt.p, S.prompt.kind === 'mull' ? { a: 'mull', iids: [] } : S.prompt.kind === 'order' ? { a: 'order', first: S.prompt.p === 0 } : { a: 'pass' });
  S.turnNo = o.turnNo || 3;
  for (const p of [0, 1]) { const P = S.P[p]; for (const i of P.hand.splice(0)) { S.C[i].z = 'deck'; P.deck.push(i); } }
  const mk = (id, p, z) => { const i = S.n++; S.C[i] = { id, o: p, z, lv: 1, js: null, tp: 0, tk: {}, ok: z === 'field', sum: 0, atkT: 0, atkN: 0, blkT: 0, blkN: 0, useT: 0, ...(id === 'tok' ? { tok: true } : {}) }; if (z === 'fz') S.fz = i; else S.P[p][z].push(i); return i; };
  const ids = {};
  for (const [k, p] of [['me', 0], ['op', 1]]) for (const z of ['hand', 'field', 'end', 'seal']) ids[k + z] = (o[k] && o[k][z] || []).map(id => mk(id, p, z));
  if (o.fz) ids.fz = mk(o.fz, 0, 'fz');
  if (o.phase) S.phase = o.phase;
  if (o.hp) { S.P[0].hp = o.hp[0]; S.P[1].hp = o.hp[1]; }
  if (o.cost) { S.P[0].cost = o.cost[0]; S.P[1].cost = o.cost[1]; }
  return [S, ids];
}
/* 両者が「何もしない」を選び続けて、自分のメインかターゲット選択に戻るまで進める */
function settle(S, tgt) {
  for (let k = 0; k < 40 && S.winner == null; k++) {
    const pr = S.prompt;
    if (pr.kind === 'target') { act(S, pr.p, { a: 'target', tgt: tgt ?? pr.opts[0] }); continue; }
    if (pr.kind === 'chain' || pr.kind === 'prio') { act(S, pr.p, { a: 'pass' }); continue; }
    if (pr.kind === 'block') { act(S, pr.p, { a: 'block', iid: null }); continue; }
    break;
  }
}
const names = (S, p, z) => S.P[p][z].map(i => CARDS[S.C[i].id].name);
const can = (S, p, f) => legal(S, p).some(f);
const toNext = (S, stop) => { for (let k = 0; k < 80 && S.winner == null && !stop(S); k++) { const pr = S.prompt; act(S, pr.p, pr.kind === 'main' ? { a: 'endturn' } : pr.kind === 'enddisc' ? { a: 'disc', iids: [] } : pr.kind === 'block' ? { a: 'block', iid: null } : pr.kind === 'target' ? { a: 'target', tgt: pr.opts[0] } : { a: 'pass' }); } };
const go = (S, A, t) => { const e = act(S, S.prompt.p, A); if (e) bad.push('操作が断られた：' + e + ' ' + JSON.stringify(A)); settle(S, t); return e; };

{ // コスト1
  let [S, x] = scene({ me: { hand: ['c101'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('コロコロ兵', names(S, 0, 'field'), ['コロコロ兵', '子分']); eq('コロコロ兵コスト', S.P[0].cost, 9);
  [S, x] = scene({ me: { field: ['c102'] }, op: { field: ['c501'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('しんがり', [names(S, 0, 'field'), names(S, 0, 'end')], [['子分'], ['しんがり']]);
  [S, x] = scene({ me: { hand: ['b103'] } }); go(S, { a: 'play', iid: x.mehand[0] }); eq('わらわら', [names(S, 0, 'field'), names(S, 0, 'end')], [['子分', '子分'], ['わらわら']]);
  [S, x] = scene({ me: { hand: ['b103'], field: ['c501', 'c501', 'c501', 'c501'] } }); go(S, { a: 'play', iid: x.mehand[0] }); eq('わらわら満員', S.P[0].field.length, 5);
  [S, x] = scene({ me: { hand: ['b104'] }, op: { field: ['c501'] } }); eq('足払いは自分のターンに使えない', can(S, 0, a => a.a === 'play'), false);
  toNext(S, S => S.turn === 1 && S.prompt.kind === 'prio' && S.prompt.p === 0); go(S, { a: 'play', iid: x.mehand[0], tgt: x.opfield[0] }); eq('足払い', can(S, 1, a => a.a === 'attack' && a.iid === x.opfield[0]), false);
  [S, x] = scene({ me: { hand: ['b105'] }, op: { field: ['c501'] } }); toNext(S, S => S.turn === 1 && S.prompt.kind === 'prio' && S.prompt.p === 0); go(S, { a: 'play', iid: x.mehand[0] }); act(S, 1, { a: 'attack', iid: x.opfield[0], tgt: 'P' }); settle(S); eq('見切り', S.P[0].hp, RULES.hp);
}
{ // コスト2
  let [S, x] = scene({ me: { end: ['c201'], hand: ['c201'] } }); go(S, { a: 'summon', iid: x.meend[0] }); eq('ゾンビ兵 エンドから', [S.C[x.meend[0]].lv, kw(S, x.meend[0], 'force')], [2, false]); S.C[x.meend[0]].lv = 3; eq('ゾンビ兵 Lv3', kw(S, x.meend[0], 'force'), true); go(S, { a: 'summon', iid: x.mehand[0] }); eq('ゾンビ兵 手札から', [S.C[x.mehand[0]].lv, kw(S, x.mehand[0], 'force')], [1, false]);
  [S, x] = scene({ me: { field: ['c202'] }, op: { field: ['c501'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('骨犬', names(S, 0, 'hand'), ['骨犬']);
  [S, x] = scene({ me: { hand: ['b203'], end: ['c501', 'c801', 'b303'] } }); eq('墓あらしの対象', legal(S, 0).find(a => a.a === 'play').tgts, [x.meend[0]]); go(S, { a: 'play', iid: x.mehand[0], tgt: x.meend[0] }); eq('墓あらし', [names(S, 0, 'hand')[0], S.P[0].hand.length], ['重装騎士', 2]);
  [S, x] = scene({ me: { field: ['c204'], end: ['c501', 'c501', 'c501', 'b303', 'c202'] } }); eq('腐肉あさり', power(S, x.mefield[0]), 4000);
  [S, x] = scene({ me: { field: ['c205'] } }); go(S, { a: 'eff', iid: x.mefield[0] }); eq('いけにえの使い', [S.P[0].hand.length, names(S, 0, 'end')], [2, ['いけにえの使い']]);
}
{ // コスト3
  let [S, x] = scene({ me: { field: ['c301'] }, op: { field: ['c501'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('特攻兵', [names(S, 1, 'end'), names(S, 0, 'end')], [['重装騎士'], ['特攻兵']]);
  [S, x] = scene({ me: { field: ['c302'] }, op: { field: ['c501'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('爆弾岩', [names(S, 1, 'end'), names(S, 0, 'end')], [['重装騎士'], ['爆弾岩']]);
  [S, x] = scene({ me: { hand: ['b303'] }, op: { field: ['c501', 'c502'] } }); eq('撃ち落としの対象', legal(S, 0).find(a => a.a === 'play').tgts, [x.opfield[1]]);
  [S, x] = scene({ me: { hand: ['c501'] }, op: { hand: ['b304'] } }); act(S, 0, { a: 'summon', iid: x.mehand[0] }); eq('召喚破り 使える', can(S, 1, a => a.a === 'play'), true); go(S, { a: 'play', iid: x.ophand[0] }); eq('召喚破り', [names(S, 0, 'field'), names(S, 0, 'end'), S.P[0].cost], [[], ['重装騎士'], 5]);
  [S, x] = scene({ me: { hand: ['c801'] }, op: { hand: ['b304'] } }); act(S, 0, { a: 'summon', iid: x.mehand[0] }); eq('召喚破り コスト8には使えない', S.prompt.kind, 'main');
  [S, x] = scene({ me: { hand: ['b305'], field: ['c501'] } }); go(S, { a: 'play', iid: x.mehand[0], tgt: x.mefield[0] }); eq('突撃命令', power(S, x.mefield[0]), 9500); toNext(S, S => S.turn === 1); eq('突撃命令 ターン後', power(S, x.mefield[0]), 5500);
  [S, x] = scene({ me: { hand: ['b306'], field: ['c501'] }, phase: 'attack' }); eq('追い討ち まだ使えない', can(S, 0, a => a.a === 'play'), false); go(S, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); go(S, { a: 'play', iid: x.mehand[0] }); eq('追い討ち', [S.P[1].hp, S.P[0].hand.length], [RULES.hp - 3, 1]);
  [S, x] = scene({ me: { hand: ['b307'] }, op: { hand: ['c901'] } }); go(S, { a: 'play', iid: x.mehand[0] }); eq('手札くずし', [S.P[1].hand.length, names(S, 1, 'end')], [0, ['覇王竜']]);
}
{ // コスト4・5
  let [S, x] = scene({ me: { hand: ['c401'] }, op: { field: ['c601', 'c701', 'x01'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('風の精', [names(S, 1, 'hand'), S.P[1].field.length], [['月の射手'], 2]);
  [S, x] = scene({ me: { hand: ['b402'] }, op: { field: ['c801'] } }); go(S, { a: 'play', iid: x.mehand[0], tgt: x.opfield[0] }); eq('突風', names(S, 1, 'hand'), ['軍団長']);
  [S, x] = scene({ me: { field: ['c403'] } }); go(S, { a: 'eff', iid: x.mefield[0] }); eq('渡り鳥', names(S, 0, 'hand'), ['渡り鳥']);
  [S, x] = scene({ me: { hand: ['c502'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('魔導士', S.P[0].hand.length, 1);
  [S, x] = scene({ me: { hand: ['b503'] }, hp: [5, 10] }); go(S, { a: 'play', iid: x.mehand[0] }); eq('回復の泉', [S.P[0].hp, S.P[0].hand.length], [7, 1]);
  [S, x] = scene({ me: { hand: ['b503'] }, hp: [RULES.hp - 1, RULES.hp] }); go(S, { a: 'play', iid: x.mehand[0] }); eq('回復の泉 上限', S.P[0].hp, RULES.hp);
  for (const [hp, js, pw, h2] of [[3, 'B', CARDS.j504.black.power, 3], [5, null, CARDS.j504.power, 5], [8, 'W', CARDS.j504.white.power, 9]]) { [S, x] = scene({ me: { hand: ['j504'] }, hp: [hp, 10] }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('天秤の番人 HP' + hp, [S.C[x.mehand[0]].js, power(S, x.mehand[0]), S.P[0].hp], [js, pw, h2]); }
}
{ // コスト6・7
  let [S, x] = scene({ me: { field: ['c601'] }, op: { field: ['c901', 'c501', 'c801'] } }); eq('月の射手 Lv1は使えない', can(S, 0, a => a.a === 'eff'), false);
  toNext(S, S => S.turn === 1 && S.prompt.kind === 'main'); eq('月の射手 Lv2', [S.C[x.mefield[0]].lv, power(S, x.mefield[0])], [2, CARDS.c601.lv2.power]);
  toNext(S, S => S.turn === 0 && S.prompt.kind === 'main'); eq('月の射手の対象（覇王竜は受けない・ATK7000以下だけ）', legal(S, 0).find(a => a.a === 'eff').tgts, [x.opfield[1]]); go(S, { a: 'eff', iid: x.mefield[0], tgt: x.opfield[1] }); eq('月の射手 使った後', [S.C[x.mefield[0]].lv, names(S, 1, 'end').includes('重装騎士')], [1, true]);
  [S, x] = scene({ me: { field: ['c602'] }, op: { field: ['c202', 'c202'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('見習い剣聖', [S.C[x.mefield[0]].lv, can(S, 0, a => a.a === 'attack')], [2, true]); go(S, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); eq('見習い剣聖 2回まで', can(S, 0, a => a.a === 'attack'), false);
  [S, x] = scene({ me: { hand: ['b603'], field: ['c602', 'c501'] } }); eq('レベルアップの対象', legal(S, 0).find(a => a.a === 'play').tgts, x.mefield); go(S, { a: 'play', iid: x.mehand[0], tgt: x.mefield[0] }); eq('レベルアップ', S.C[x.mefield[0]].lv, 2);
  [S, x] = scene({ me: { hand: ['c701'] }, op: { field: ['c801'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('封印術師', names(S, 1, 'seal'), ['軍団長']);
  [S, x] = scene({ me: { hand: ['b702'] }, op: { field: ['c801'] } }); go(S, { a: 'play', iid: x.mehand[0], tgt: x.opfield[0] }); eq('封印の鎖', [names(S, 1, 'seal'), S.P[0].hand.length], [['軍団長'], 0]);
  [S, x] = scene({ me: { hand: ['b703'], seal: ['c801', 'c1001'] } }); eq('解呪の対象', legal(S, 0).find(a => a.a === 'play').tgts, [x.meseal[0]]); go(S, { a: 'play', iid: x.mehand[0], tgt: x.meseal[0] }); eq('解呪', names(S, 0, 'hand'), ['軍団長']);
}
{ // コスト8〜10
  let [S, x] = scene({ me: { hand: ['c801'], field: ['c901'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('軍団長', [S.P[0].field.map(i => power(S, i))], [[CARDS.c901.power, CARDS.c801.power, 1500, 1500]]);
  [S, x] = scene({ me: { field: ['c802', 'c501'] }, phase: 'attack' }); eq('巨神兵 2体', can(S, 0, a => a.a === 'attack' && a.iid === x.mefield[0]), false);
  [S, x] = scene({ me: { field: ['c802', 'c501', 'tok'] }, phase: 'attack' }); eq('巨神兵 3体', can(S, 0, a => a.a === 'attack' && a.iid === x.mefield[0]), true);
  [S, x] = scene({ me: { field: ['c803'] }, op: { field: ['c501'] }, phase: 'attack', hp: [5, 10] }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('吸血の女王', [S.P[0].hp, S.P[1].hp], [7, 9]);
  [S, x] = scene({ me: { field: ['c902'] }, op: { field: ['c901'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('死神 対 覇王竜', [names(S, 1, 'end'), names(S, 0, 'field')], [['覇王竜'], ['死神']]);
  [S, x] = scene({ me: { field: ['c902'] }, op: { field: ['c902'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('強制勝利どうし', [S.P[0].field.length, S.P[1].field.length], [0, 0]);
  [S, x] = scene({ me: { hand: ['c1001'], field: ['c501'] }, op: { field: ['c501', 'c901'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('終焉の王', [names(S, 0, 'field'), names(S, 1, 'field')], [['終焉の王'], ['覇王竜']]);
  [S, x] = scene({ me: { hand: ['b1002'] }, op: { field: ['c501', 'c501'] } }); go(S, { a: 'play', iid: x.mehand[0] }); eq('天罰', [S.P[1].field.length, S.P[1].hp], [0, RULES.hp]);
}
{ // トゥルー・エクス・リミット
  let [S, x] = scene({ me: { hand: ['r01'] }, op: { field: ['c502', 'c901'] } }); const dk = S.P[0].deck.length; go(S, { a: 'summon', iid: x.mehand[0], tru: true }); eq('トゥルー召喚', [power(S, x.mehand[0]), S.P[0].deck.length, S.P[0].cost], [CARDS.r01.lvT.power, dk - CARDS.r01.tcost, 10]);
  go(S, { a: 'eff', iid: x.mehand[0], tgt: x.opfield[0] }); eq('トゥルーの効果', [names(S, 1, 'seal'), S.P[0].end.length], [['魔導士'], 6]);
  [S, x] = scene({ me: { hand: ['r01'] }, op: { field: ['c801'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('トゥルーを普通に召喚', [power(S, x.mehand[0]), S.P[0].cost, can(S, 0, a => a.a === 'eff')], [CARDS.r01.power, 10 - CARDS.r01.cost, false]);
  [S, x] = scene({ me: { hand: ['x01', 'c801'], field: ['c501'] } }); eq('エクス 素材不足は断る', act(S, 0, { a: 'summon', iid: x.mehand[0], mats: [x.mehand[1]] }), '素材のコストが足りません');
  go(S, { a: 'summon', iid: x.mehand[0], mats: [x.mehand[1], x.mefield[0]] }); eq('合体騎士', [names(S, 0, 'field'), S.P[0].end.length, S.P[0].hand.length, S.P[0].cost], [['合体騎士'], 2, 1, 10]);
  [S, x] = scene({ me: { field: ['x02'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); eq('融合竜', S.P[1].hp, RULES.hp - 2);
  [S, x] = scene({ me: { hand: ['x03', 'c801'] } }); go(S, { a: 'summon', iid: x.mehand[0], mats: [x.mehand[1]] }); eq('群れの王', names(S, 0, 'field'), ['群れの王', '子分']);
  [S, x] = scene({ me: { hand: ['l01'], end: ['x01', 'x02'] }, op: { field: ['c801'] } }); go(S, { a: 'summon', iid: x.mehand[0], mats: x.meend }); eq('限界神', [names(S, 0, 'field'), S.P[0].seal.length, names(S, 1, 'end')], [['限界神'], 2, ['軍団長']]);
  [S, x] = scene({ me: { hand: ['l02'], end: ['x01'], seal: ['c801'] } }); go(S, { a: 'summon', iid: x.mehand[0], mats: x.meend }, x.meseal[0]); eq('封印を破る者', names(S, 0, 'hand'), ['軍団長']);
}
{ // フィールドカード
  let [S, x] = scene({ fz: 'f01', hp: [5, 5] }); toNext(S, S => S.turn === 1 && S.prompt.kind === 'main'); eq('天空', [S.P[0].hp, S.P[1].hp], [5, 6]);
  [S, x] = scene({ fz: 'f02' }); toNext(S, S => S.turn === 1 && S.prompt.kind === 'main'); eq('森の神秘', S.P[1].cost, 15);
  [S, x] = scene({ fz: 'f03' }); toNext(S, S => S.turn === 1 && S.prompt.kind === 'main'); eq('海の神秘', S.P[1].hand.length, 7);
  [S, x] = scene({ fz: 'f04', me: { hand: ['c602', 'c501'] }, cost: [20, 0] }); go(S, { a: 'summon', iid: x.mehand[0] }); go(S, { a: 'summon', iid: x.mehand[1] }); eq('月夜の森', x.mehand.map(i => S.C[i].lv), [2, 2]);
  [S, x] = scene({ fz: 'f05', me: { hand: ['c501', 'b103'], field: ['c501', 'c501'] } }); go(S, { a: 'play', iid: x.mehand[1] }); eq('ふたつのソラ トークンも3体まで', S.P[0].field.length, 3); eq('ふたつのソラ', can(S, 0, a => a.a === 'summon'), false);
  [S, x] = scene({ fz: 'f06', me: { hand: ['c901', 'c801'] } }); eq('大自然', legal(S, 0).filter(a => a.a === 'summon').map(a => a.iid), [x.mehand[1]]);
  [S, x] = scene({ fz: 'f07', me: { hand: ['c501'] } }); go(S, { a: 'summon', iid: x.mehand[0] }); eq('夜のお花畑', S.P[0].cost, 4);
  [S, x] = scene({ fz: 'f08', me: { hand: ['b103', 'b503'] } }); eq('蒼の魔方陣', legal(S, 0).filter(a => a.a === 'play').map(a => a.iid), x.mehand); go(S, { a: 'play', iid: x.mehand[0] }); eq('蒼の魔方陣 支払い', S.P[0].cost, 4);
  [S, x] = scene({ fz: 'f09', me: { hand: ['b103', 'b103'] } }); go(S, { a: 'play', iid: x.mehand[0] }); eq('水玉', can(S, 0, a => a.a === 'play'), false);
  [S, x] = scene({ fz: 'f10', me: { hand: ['b103'] } }); go(S, { a: 'play', iid: x.mehand[0] }); eq('見捨てられた船', [names(S, 0, 'end'), names(S, 0, 'seal')], [[], ['わらわら']]);
  [S, x] = scene({ fz: 'f11', me: { hand: ['b503'] }, hp: [3, 10] }); go(S, { a: 'play', iid: x.mehand[0] }); eq('千の夜と百億の朝の国', S.P[0].hp, 7);
  [S, x] = scene({ fz: 'f01', me: { hand: ['f02'] } }); go(S, { a: 'field', iid: x.mehand[0] }); eq('フィールドの張りかえ', [S.C[S.fz].id, names(S, 0, 'end')], ['f02', ['天空']]);
}
{ // 基本ルール
  let [S, x] = scene({ turnNo: 1, me: { field: ['c501'] } }); eq('先攻1ターン目は攻撃できない', can(S, 0, a => a.a === 'attack'), false);
  [S, x] = scene({ me: { field: ['c501'] }, op: { field: ['c501'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('同じATKは相打ち', [S.P[0].field.length, S.P[1].field.length], [0, 0]);
  [S, x] = scene({ me: { field: ['c501'] }, op: { field: ['c801'] }, phase: 'attack' }); act(S, 0, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); act(S, 1, { a: 'block', iid: x.opfield[0] }); settle(S); eq('ブロック', [S.P[1].hp, names(S, 0, 'end')], [RULES.hp, ['重装騎士']]);
  [S, x] = scene({ me: { hand: ['c403'], field: ['c403'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); go(S, { a: 'eff', iid: x.mefield[0] }); eq('手札に戻したら新しいカード扱い', [S.C[x.mefield[0]].atkT, S.C[x.mefield[0]].useT], [0, 0]);
  [S, x] = scene({ me: { hand: ['b303'] }, op: { field: ['c502'], hand: ['b402'] }, cost: [10, 10] }); act(S, 0, { a: 'play', iid: x.mehand[0], tgt: x.opfield[0] }); act(S, 1, { a: 'play', iid: x.ophand[0], tgt: x.opfield[0] }); settle(S); eq('後出し先処理', [names(S, 1, 'hand'), S.P[1].end.length], [['魔導士'], 1]);
  [S, x] = scene({ me: { field: ['c501'] }, phase: 'attack', hp: [10, 1] }); go(S, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); eq('HP0で勝ち', S.winner, 0);
  [S, x] = scene(); S.P[1].deck.length = 0; S.P[1].deck.push(...[]); act(S, 0, { a: 'endturn' }); eq('デッキ切れ', S.winner, 0);
  eq('変なデッキを断る', [deckErrors(Array(40).fill('constructor')).length > 0, deckErrors([1, 2, null]).length > 0], [true, true]);
  [S, x] = scene({ op: { hand: ['c1001'] } }); eq('相手の手札は見えない', JSON.stringify(view(S, 0)).includes('c1001'), false);
}
{ // レベル：戦闘に勝つと1上がる
  let [S, x] = scene({ me: { field: ['c501'] }, op: { field: ['c301', 'c301', 'c301', 'c301'] }, phase: 'attack' }); const a = x.mefield[0], lv = () => [S.C[a].lv, power(S, a)];
  go(S, { a: 'attack', iid: a, tgt: x.opfield[0] }); eq('撃破でLv2', lv(), [2, CARDS.c501.lv2.power]);
  S.C[a].atkT = 0; go(S, { a: 'attack', iid: a, tgt: x.opfield[1] }); eq('撃破でLv3', lv(), [3, CARDS.c501.lv3.power]);
  S.C[a].atkT = 0; go(S, { a: 'attack', iid: a, tgt: x.opfield[2] }); eq('Lv3より上がらない', lv(), [3, CARDS.c501.lv3.power]);
  [S, x] = scene({ me: { field: ['c501'] }, op: { field: ['c501'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('相打ち', [S.P[0].field.length, S.P[1].field.length, names(S, 0, 'end').length, names(S, 1, 'end').length], [0, 0, 1, 1]);
  [S, x] = scene({ me: { field: ['c501'] }, op: { field: ['c301'] }, phase: 'attack' }); act(S, 0, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); while (S.prompt.kind !== 'block') act(S, S.prompt.p, { a: 'pass' }); act(S, 1, { a: 'block', iid: x.opfield[0] }); settle(S); eq('ブロックしてきた相手を撃破', S.C[x.mefield[0]].lv, 2);
  [S, x] = scene({ me: { field: ['c301'] }, op: { field: ['c501'] }, phase: 'attack' }); act(S, 0, { a: 'attack', iid: x.mefield[0], tgt: 'P' }); while (S.prompt.kind !== 'block') act(S, S.prompt.p, { a: 'pass' }); S.C[x.opfield[0]].tp = 5000; act(S, 1, { a: 'block', iid: x.opfield[0] }); settle(S); eq('ブロックして勝つ', [S.P[0].field.length, S.C[x.opfield[0]].lv], [0, 2]);
  [S, x] = scene({ me: { field: ['c501'], hand: ['b402'] }, op: {} }); S.C[x.mefield[0]].lv = 3; go(S, { a: 'play', iid: x.mehand[0], tgt: x.mefield[0] }); eq('場を離れるとLv1', [S.C[x.mefield[0]].z, S.C[x.mefield[0]].lv], ['hand', 1]);
  for (const [id, n] of [['c501', 2], ['c602', 2]]) { [S, x] = scene({ me: { field: ['c301'] }, op: { field: [id] }, phase: 'attack' }); S.C[x.mefield[0]].tk.dieAfter = 1; S.C[x.opfield[0]].tp = 9000; go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('守って勝った ' + CARDS[id].name, S.C[x.opfield[0]].lv, n); }
  [S, x] = scene({ me: { field: ['c602'] }, op: { field: ['c301'] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('見習い剣聖は攻撃で2つ上がらない', S.C[x.mefield[0]].lv, 2);
  for (const [id, d] of Object.entries(CARDS)) if (d.type === 'M') eq('Lv1〜Lv3がある ' + d.name, [d.power, d.lv2.power, d.lv3.power].every(n => n > 0), true);
}
{ // コイントス：表なら0番、裏なら1番が先攻・後攻を選ぶ。かたよらない
  const n = [0, 0];
  for (let k = 0; k < 400; k++) { const S = newGame([Array(60).fill('c501'), Array(60).fill('c501')], ['a', 'b'], k * 7919); act(S, 0, { a: 'mull', iids: [] }); act(S, 1, { a: 'mull', iids: [] }); const e = S.ev.find(e => e.k === 'coin'); n[e.w]++; if (k < 6) { eq('コイントスで決まった人が選ぶ', [S.prompt.kind, S.prompt.p], ['order', e.w]); act(S, e.w, { a: 'order', first: false }); eq('後攻を選ぶと相手から', S.turn, 1 - e.w); } }
  eq('コイントスはかたよらない ' + n, Math.abs(n[0] - 200) < 50, true);
}
{ // ターン終わりに捨てる時の支払い。《夜のお花畑》は「支払うすべてのカード」なので+1、《蒼の魔方陣》は「使用コスト」なのでそのまま
  RULES.endRecover = false;
  RULES.discAny = false;
  for (const [fz, left] of [[undefined, 9], ['f07', 8], ['f08', 9]]) { const [S, x] = scene({ fz, me: { hand: ['b103'] } }); act(S, 0, { a: 'endturn' }); for (let k = 0; k < 9 && S.prompt.kind !== 'enddisc'; k++) act(S, S.prompt.p, { a: 'pass' }); act(S, 0, { a: 'disc', iids: x.mehand }); eq('捨てる支払い ' + (fz ? CARDS[fz].name : 'なし'), [S.P[0].cost, S.C[x.mehand[0]].z], [left, 'end']); }
  RULES.discAny = true;
  RULES.endRecover = true;
  { const [S] = scene({}); S.P[0].cost = 2; S.P[1].cost = 3; act(S, 0, { a: 'endturn' }); for (let k = 0; k < 20 && S.turn === 0; k++) act(S, S.prompt.p, S.prompt.kind === 'enddisc' ? { a: 'disc', iids: [] } : { a: 'pass' }); eq('ターンの終わりに、お互いのコストが回復', [S.turn, S.P[0].cost, S.P[1].cost], [1, 10, 10]); }
  { const [S] = scene({}); S.P[0].cost = 14; act(S, 0, { a: 'endturn' }); for (let k = 0; k < 20 && S.turn === 0; k++) act(S, S.prompt.p, S.prompt.kind === 'enddisc' ? { a: 'disc', iids: [] } : { a: 'pass' }); eq('10より多いコストは減らない', S.P[0].cost, 14); }
  // 戦闘の結果（演出に渡す）
  for (const [a, b, ko] of [['c501', 'c301', 2], ['c301', 'c901', 1], ['c501', 'c501', 3], ['c901', 'c302', 2]]) { const [S, x] = scene({ me: { field: [a] }, op: { field: [b] }, phase: 'attack' }); go(S, { a: 'attack', iid: x.mefield[0], tgt: x.opfield[0] }); eq('戦闘の結果 ' + a + b, S.ev.find(e => e.k === 'hit').ko, ko); }
}
{ // ターンの終わりに捨てる：どのカードでも、コスト無しで何枚でも。捨てたカードの効果（エンドゾーンへ送られた時）は発動しない
  const [S, x] = scene({ me: { hand: ['c102', 'b303', 'x01', 'l01', 'c901', 'f04'] } }); S.P[0].cost = 0; act(S, 0, { a: 'endturn' }); for (let k = 0; k < 9 && S.prompt.kind !== 'enddisc'; k++) act(S, S.prompt.p, { a: 'pass' });
  const h = x.mehand; eq('捨てられるカード', legal(S, 0)[0].breaks, h); eq('まとめて捨てる', act(S, 0, { a: 'disc', iids: h.slice(0, 5) }), null);
  eq('捨てた後', names(S, 0, 'end').length, 5); eq('捨てても効果は発動しない', S.P[0].field.length, 0);
}
{ // ブレイクカードは、相手が考えている間にもいつでも割りこんで使える。コストが足りない時・自分の番でない召喚は使えない
  const [S, x] = scene({ me: { field: ['c202'], hand: ['c501'] }, op: { hand: ['b303', 'c501'] } }); S.P[1].cost = 3;
  eq('割りこめるカード', view(S, 1).free.map(m => m.iid), [x.ophand[0]]); eq('番の人には割りこみは無い', view(S, 0).free, []);
  eq('割りこんで召喚はできない', typeof act(S, 1, { a: 'summon', iid: x.ophand[1] }), 'string');
  eq('割りこみが通る', act(S, 1, { a: 'play', iid: x.ophand[0], tgt: x.mefield[0] }), null); eq('割りこみで破壊', S.C[x.mefield[0]].z, 'end'); eq('番は元の人のまま', [S.turn, S.prompt.p, S.prompt.kind], [0, 0, 'main']); eq('コストを払う', S.P[1].cost, 0); eq('もう使えない', view(S, 1).free, []);
}
for (const d of SAMPLE_DECKS) eq('サンプルデッキ ' + d.name, deckErrors(d.cards), []);
for (const [id, d] of Object.entries(CARDS)) if (['M', 'X', 'L', 'J', 'R'].includes(d.type)) eq('ATKがある ' + d.name, d.power >= 0, true);
console.log(`${ok}件 正しい / ${bad.length}件 まちがい`); bad.forEach(b => console.log(' ×', b)); process.exit(bad.length ? 1 : 0);
