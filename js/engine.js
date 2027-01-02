/* ルール処理。画面も通信も知らない、ただの計算。
   状態 S はそのままJSONにできる（ホストの保存・通信用）。
   使い方：S=newGame(...) → legal(S,p) でできる操作を調べ → act(S,p,操作) で進める。
   進行は S.flow（これからやる手順の山）で管理し、誰かの入力が必要になると S.prompt を立てて止まる。 */
import { RULES } from './rules.js';
import { CARDS } from './cards.js';

const D = id => CARDS[id];
const ZONES = ['deck', 'hand', 'field', 'end', 'seal'];
const isMonType = t => t === 'M' || t === 'J' || t === 'T' || t === 'X' || t === 'L' || t === 'R';
const isMat = d => d.type === 'M' || d.type === 'J' || d.type === 'T' || d.type === 'R';

/* ---- 乱数（シードつき。同じシードなら同じ展開になる） ---- */
function rnd(S) { let t = S.seed = (S.seed + 0x6D2B79F5) | 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
function shuffle(S, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(S) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

const log = (S, s) => { S.log.push(s); if (S.log.length > 200) S.log.shift(); };
/* 画面の演出用の出来事（使ったカード・効果・攻撃）。最近の10個だけ持つ */
const ev = (S, o) => { S.evn = (S.evn || 0) + 1; (S.ev = S.ev || []).push({ n: S.evn, ...o }); if (S.ev.length > 10) S.ev.shift(); };
const nm = (S, i) => '《' + D(S.C[i].id).name + '》';
const pn = (S, p) => S.P[p].name;
/* フィールドカード：場に1枚だけ。効果はお互いに適用される。fz(S) はいま出ているフィールドカードの効果の名前 */
const fz = S => (S.fz != null ? D(S.C[S.fz].id).fz : null);
/* いま支払うコスト。f＝フィールドカードの効果の名前。disc＝エンドフェイズに捨てる時（「使用コスト」が増える効果はかからない） */
export const costNow = (f, d, disc) => (d.cost || 0) + (f === 'plus1' ? 1 : 0) + (f === 'brk5' && d.type === 'B' && !disc ? 5 : 0);
const costOf = (S, d, disc) => costNow(fz(S), d, disc);
const fieldMax = S => (fz(S) === 'max3' ? 3 : RULES.fieldMax);

/* ---- カードの状態を読む ---- */
/* Lvを1上げる。Lv3まで。トゥルー召喚したカード（Lv:T）、エクス、リミット、ジャッジメントは上がらない */
export const canLvUp = (S, i) => { const c = S.C[i]; return !c.tr && !!D(c.id)['lv' + (c.lv + 1)]; };
function lvUp(S, i) { if (!canLvUp(S, i)) return; const c = S.C[i]; c.lv++; log(S, nm(S, i) + 'はLv' + c.lv + 'になった（ATK' + power(S, i) + '）'); }
export function mode(S, i) { const c = S.C[i], d = D(c.id); if (d.type === 'J') return c.js === 'B' ? d.black : c.js === 'W' ? d.white : null; if (c.tr && d.lvT) return d.lvT; return c.lv >= 3 && d.lv3 ? d.lv3 : c.lv >= 2 && d.lv2 ? d.lv2 : null; }
export function kw(S, i, k) { const c = S.C[i], m = mode(S, i); return !!(c.tk[k] || (m && m[k] != null ? m[k] : D(c.id)[k])); }
export function power(S, i) {
  const c = S.C[i], d = D(c.id), m = mode(S, i);
  let v = (m && m.power != null ? m.power : d.power || 0) + c.tp;
  if (d.pw) v += d.pw(H(S, c.o, i));
  if (c.z === 'field') for (const j of S.P[c.o].field) if (j !== i && D(S.C[j].id).aura && canAffect(S, j, i)) v += D(S.C[j].id).aura;
  return Math.max(0, v);
}
/* 「効果を受けない」カードは、自分以外のカードの効果を受けない */
const canAffect = (S, src, i) => src === i || !kw(S, i, 'immune');

/* ---- カードを動かす ---- */
function newCard(S, id, o, z) { const i = S.n++; S.C[i] = { id, o, z, lv: 1, js: null, tp: 0, tk: {}, ok: false, sum: 0, atkT: 0, atkN: 0, blkT: 0, blkN: 0, useT: 0 }; return i; }
function move(S, i, z) {
  const c = S.C[i], P = S.P[c.o];
  if (ZONES.includes(c.z)) { const a = P[c.z], k = a.indexOf(i); if (k >= 0) a.splice(k, 1); }
  if (c.under && c.under.length && z !== 'field') { const u = c.under; c.under = []; for (const j of u) { S.C[j].z = 'limbo'; move(S, j, 'end'); } }
  if (c.tok && z !== 'field') { c.z = 'gone'; return; }   // トークンはフィールドを離れると消える
  if (z === 'end' && fz(S) === 'sealAll' && D(c.id).type !== 'F') z = 'seal';   // 《見捨てられた船》
  c.z = z; if (ZONES.includes(z)) P[z].push(i);
  if (z !== 'field') Object.assign(c, { lv: 1, js: null, tp: 0, tk: {}, ok: false, jl: false, tr: false, atkT: 0, atkN: 0, blkT: 0, blkN: 0, useT: 0 });
}
function qTrig(S, i, key, x) { const c = S.C[i]; if (c.z === 'gone') return; const e = key === 'onJudge' ? (mode(S, i) || {}).onJudge : D(c.id)[key]; if (e) S.trig.push({ p: c.o, iid: i, key, x: x || {}, z: c.z }); }
function destroy(S, i, x) { if (S.C[i].z !== 'field') return; log(S, nm(S, i) + 'はエンドゾーンへ'); move(S, i, 'end'); qTrig(S, i, 'onDead', x); }
function draw(S, p, n) { const P = S.P[p]; for (let k = 0; k < n && P.deck.length; k++) move(S, P.deck[P.deck.length - 1], 'hand'); }
function dmg(S, p, n) {
  const sh = Math.min(n, S.P[p].shield || 0); if (sh) { S.P[p].shield -= sh; n -= sh; log(S, pn(S, p) + 'はダメージを' + sh + '防いだ'); if (!n) return; }
  S.P[p].hp -= n; log(S, pn(S, p) + 'に' + n + 'ダメージ（HP ' + Math.max(0, S.P[p].hp) + '）'); }
function token(S, p, n) { for (let k = 0; k < n && S.P[p].field.length < fieldMax(S); k++) { const i = newCard(S, 'tok', p, 'field'); Object.assign(S.C[i], { tok: true, ok: true, sum: S.turnNo }); S.P[p].field.push(i); } }
function judge(S, i) {
  const c = S.C[i], d = D(c.id); if (d.type !== 'J' || c.jl) return;
  const hp = S.P[c.o].hp, ns = hp <= d.bmax ? 'B' : hp >= d.wmin ? 'W' : null;
  if (ns === c.js) return; c.js = ns;
  log(S, nm(S, i) + 'はジャッジメントで' + (ns === 'B' ? 'ブラック' : ns === 'W' ? 'ホワイト' : 'Lv1（効果なし）') + 'になった');
  if (ns) qTrig(S, i, 'onJudge');
}

/* ---- カード効果に渡す道具箱 ---- */
function H(S, p, me) {
  const o = 1 - p, on = i => S.C[i] && S.C[i].z === 'field' && canAffect(S, me, i);
  return {
    S, p, o, me,
    mine: () => S.P[p].field.slice(), theirs: () => S.P[o].field.slice(), all: () => [...S.P[0].field, ...S.P[1].field],
    zone: (z, q = p) => S.P[q][z].slice(), def: i => D(S.C[i].id), card: i => S.C[i], pow: i => power(S, i),
    top: () => S.stack[S.stack.length - 1],
    destroy: i => { if (on(i)) destroy(S, i, {}); },
    bounce: i => { if (on(i)) { log(S, nm(S, i) + 'は手札に戻った'); move(S, i, 'hand'); } },
    seal: i => { if (on(i)) { log(S, nm(S, i) + 'は封印された'); move(S, i, 'seal'); } },
    toHand: i => { log(S, nm(S, i) + 'を手札に加えた'); move(S, i, 'hand'); },
    pump: (i, n) => { if (on(i)) S.C[i].tp += n; },
    flag: (i, k) => { if (on(i)) S.C[i].tk[k] = 1; },
    under: (i = me) => (S.C[i].under || []).slice(),
    detach: (i = me) => { const u = S.C[i].under || []; if (!u.length) return false; const j = u.pop(); S.C[j].z = 'limbo'; log(S, nm(S, i) + 'の下の' + nm(S, j) + 'をエンドゾーンへ送った'); move(S, j, 'end'); return true; },
    lvDown: i => { const c = S.C[i]; if (on(i) && c.lv > 1) { c.lv--; log(S, nm(S, i) + 'はLv' + c.lv + 'に下がった'); } },
    shield: n => { S.P[p].shield = (S.P[p].shield || 0) + n; },
    discardRandom: (q = o) => { const hd = S.P[q].hand; if (hd.length) { const i = hd[Math.floor(rnd(S) * hd.length)]; log(S, pn(S, q) + 'の手札' + nm(S, i) + 'をエンドゾーンへ送った'); move(S, i, 'end'); } },
    hitThisTurn: () => S.hitT && S.hitT[p] === S.turnNo,
    lvUp: i => { if (on(i)) lvUp(S, i); },
    draw: (n, q = p) => draw(S, q, n), dmg: (n, q = o) => dmg(S, q, n),
    heal: n => { if (fz(S) === 'heal2') n *= 2; S.P[p].hp = Math.min(RULES.hp, S.P[p].hp + n); log(S, pn(S, p) + 'のHPは' + S.P[p].hp); },
    token: n => token(S, p, n),
    negate: () => { const t = S.stack[S.stack.length - 1]; if (t && !t.neg) { t.neg = true; log(S, nm(S, t.iid) + 'は無効になった'); move(S, t.iid, 'end'); } },
  };
}

/* ---- デッキ構築ルール ---- */
export function deckErrors(ids) {
  const e = [], cnt = {};
  if (ids.length < RULES.deckMin || ids.length > RULES.deckMax) e.push(`デッキは${RULES.deckMin}〜${RULES.deckMax}枚（いま${ids.length}枚）`);
  if (!ids.every(id => typeof id === 'string' && Object.hasOwn(CARDS, id))) return ['使えないカードが入っています'];
  for (const id of ids) { if (!CARDS[id] || CARDS[id].type === 'T') { e.push('使えないカードが入っています'); return e; } cnt[id] = (cnt[id] || 0) + 1; }
  let t10 = 0, m10 = 0;
  for (const id in cnt) {
    const d = CARDS[id], k = cnt[id], one = d.type === 'X' || d.type === 'L' || d.cost === 10;
    if (one && k > 1) e.push(`《${d.name}》は1枚まで`); else if (k > 3) e.push(`《${d.name}》は3枚まで`);
    if (d.cost === 10) { t10 += k; if (d.type !== 'B') m10 += k; }
  }
  if (t10 > 3) e.push('コスト10のカードは合計3枚まで');
  if (m10 > 1) e.push('コスト10のモンスター・ジャッジメントは1枚まで');
  return e;
}

/* ---- ゲーム開始 ---- */
export function newGame(decks, names, seed) {
  const S = { v: 2, seed: seed | 0, n: 1, turn: 0, turnNo: 0, phase: 'setup', C: {}, stack: [], flow: [], trig: [], prompt: null, battle: null, log: [], winner: null,
    P: [0, 1].map(p => ({ name: names[p], hp: RULES.hp, cost: RULES.cost, deck: [], hand: [], field: [], end: [], seal: [] })) };
  for (const p of [0, 1]) { for (const id of decks[p]) S.P[p].deck.push(newCard(S, id, p, 'deck')); shuffle(S, S.P[p].deck); draw(S, p, RULES.hand); }
  S.flow.push({ t: 'reset' }, { t: 'coin' }, { t: 'mull', p: 1 }, { t: 'mull', p: 0 });
  run(S); return S;
}

/* ---- いまできる操作 ---- */
const tgOk = (S, src, list) => list.filter(t => S.C[t].z !== 'field' || canAffect(S, src, t));
const pendingSummons = (S, p) => S.stack.filter(it => it.k === 'summon' && it.p === p && !it.neg).length;
const room = (S, p) => S.P[p].field.length + pendingSummons(S, p) < fieldMax(S);
function plays(S, p) {
  const r = [];
  for (const i of S.P[p].hand) {
    const d = D(S.C[i].id); if (d.type !== 'B' || S.P[p].cost < costOf(S, d) || (fz(S) === 'brk1' && S.brkT && S.brkT[p] === S.turnNo)) continue;
    const h = H(S, p, i); if (d.play.when && !d.play.when(h)) continue;
    if (d.play.tgt) { const t = tgOk(S, i, d.play.tgt(h)); if (t.length) r.push({ a: 'play', iid: i, tgts: t }); } else r.push({ a: 'play', iid: i });
  }
  for (const i of S.P[p].field) {
    const c = S.C[i], e = D(c.id).act; if (!e || !c.ok || c.useT === S.turnNo) continue;
    const h = H(S, p, i); if (e.when && !e.when(h)) continue;
    if (e.tgt) { const t = tgOk(S, i, e.tgt(h)); if (t.length) r.push({ a: 'eff', iid: i, tgts: t }); } else r.push({ a: 'eff', iid: i });
  }
  return r;
}
function summons(S, p) {
  const r = [], P = S.P[p], rm = room(S, p);
  for (const i of P.hand) {
    const d = D(S.C[i].id);
    const no9 = fz(S) === 'no9' && (d.cost || 0) >= 9;
    if ((d.type === 'M' || d.type === 'J' || d.type === 'R') && rm && !no9 && P.cost >= costOf(S, d)) r.push({ a: 'summon', iid: i });
    if (d.type === 'F' && S.phase !== 'attack' && !S.stack.length) r.push({ a: 'field', iid: i });
    if (d.type === 'R' && rm && !no9 && P.deck.length > d.tcost) r.push({ a: 'summon', iid: i, tru: true, tcost: d.tcost });   // トゥルー召喚：デッキの上から T-COST 枚
    if (d.type === 'X' && (rm || RULES.exFromField)) { const m = [...P.hand, ...(RULES.exFromField ? P.field : [])].filter(j => j !== i && isMat(D(S.C[j].id))); if (m.reduce((s, j) => s + D(S.C[j].id).cost, 0) >= d.ex) r.push({ a: 'summon', iid: i, need: d.ex, mats: m }); }
    if (d.type === 'L' && rm) { const m = P.end.filter(j => D(S.C[j].id).type === 'X'); if (m.length >= d.over) r.push({ a: 'summon', iid: i, over: d.over, mats: m }); }
  }
  if (rm) for (const i of P.end) { const d = D(S.C[i].id); if (d.revive && P.cost >= costOf(S, d)) r.push({ a: 'summon', iid: i }); }
  return r;
}
export function canAttack(S, i) {
  const c = S.C[i], d = D(c.id);
  if (!c.ok || kw(S, i, 'noAtk') || (RULES.summonSick && c.sum === S.turnNo)) return false;
  if (d.canAtk && !d.canAtk(H(S, c.o, i))) return false;
  return c.atkT !== S.turnNo || (kw(S, i, 'twice') && c.atkN < 2);
}
const blockers = S => { const B = S.battle; return S.P[1 - B.p].field.filter(i => i !== B.t && S.C[i].ok && !kw(S, i, 'noBlk') && !(S.C[i].blkT === S.turnNo && S.C[i].blkN >= RULES.blocksPerTurn)); };
function discOpts(S, p) { const P = S.P[p]; return RULES.discAny ? { breaks: P.hand.slice(), ex: [] } : { breaks: P.hand.filter(i => D(S.C[i].id).type === 'B' && costOf(S, D(S.C[i].id), true) <= P.cost), ex: P.hand.filter(i => D(S.C[i].id).type === 'X') }; }

export function legal(S, p) {
  const pr = S.prompt; if (S.winner != null || !pr || pr.p !== p) return [];
  switch (pr.kind) {
    case 'mull': return [{ a: 'mull' }];
    case 'order': return [{ a: 'order', first: true }, { a: 'order', first: false }];
    case 'target': return [{ a: 'target', tgts: pr.opts }];
    case 'enddisc': return [{ a: 'disc', ...discOpts(S, p) }];
    case 'prio': case 'chain': return [...plays(S, p), { a: 'pass' }];
    case 'block': return [...pr.opts.map(i => ({ a: 'block', iid: i })), { a: 'block', iid: null }, ...plays(S, p)];
    case 'main': {
      const r = [...summons(S, p), ...plays(S, p)];
      if (S.phase === 'attack' || (!RULES.attackPhase && (S.turnNo > 1 || RULES.firstTurnAttack))) for (const i of S.P[p].field) if (canAttack(S, i)) r.push({ a: 'attack', iid: i, tgts: ['P', ...S.P[1 - p].field] });
      if (RULES.attackPhase) r.push({ a: 'next' }); if (S.phase !== 'main2') r.push({ a: 'endturn' });
      return r;
    }
  }
  return [];
}

/* 相手が自分のターンに次の手を考えている間も、条件とコストが合えば、ブレイクカードと起動効果をいつでも割りこんで使える */
export function free(S, p) { const pr = S.prompt; return S.winner == null && pr && pr.p !== p && pr.kind === 'main' && !S.stack.length && !S.battle ? plays(S, p) : []; }

/* ---- 操作を受けつける。だめなら理由の文字列、通れば null ---- */
export function act(S, p, A) {
  if (A.a === 'giveup' && S.winner == null) { S.winner = 1 - p; S.prompt = null; log(S, pn(S, p) + 'は降参した'); log(S, pn(S, 1 - p) + 'の勝ち'); return null; }
  const pr = S.prompt; if (S.winner != null || !pr) return '今は操作できません'; const cut = pr.p !== p ? free(S, p) : null; if (cut && !cut.length) return '今は操作できません';
  if (A.a === 'block' && A.iid == null) A.iid = null;
  const m = (cut || legal(S, p)).find(x => x.a === A.a && (x.iid === undefined || x.iid === A.iid) && (A.a !== 'order' || x.first === A.first) && (A.a !== 'summon' || !!x.tru === !!A.tru));
  if (!m) return 'その操作はできません';
  if (m.tgts && !m.tgts.includes(A.tgt)) return '対象が正しくありません';
  const P = S.P[p], o = 1 - p, uniq = a => Array.isArray(a) && new Set(a).size === a.length;
  const again = () => { if (pr.kind === 'main') S.flow.push({ t: 'main' }); else if (pr.kind === 'prio') S.flow.push({ t: 'prio', p, aft: pr.aft }); else if (pr.kind === 'block') S.flow.push({ t: 'block' }); };
  const push = it => { if (it.tgt != null) it.tz = S.C[it.tgt].z; it.sz = S.C[it.iid].z; S.stack.push(it); };

  // 先に中身を確かめる（ここより下は状態を書きかえる）
  if (A.a === 'mull' && !(uniq(A.iids) && A.iids.every(i => P.hand.includes(i)))) return '戻すカードが正しくありません';
  if (A.a === 'summon' && m.mats) {
    if (!(uniq(A.mats) && A.mats.every(i => m.mats.includes(i)))) return '素材が正しくありません';
    if (m.need) {
      if (A.mats.reduce((s, i) => s + D(S.C[i].id).cost, 0) < m.need) return '素材のコストが足りません';
      if (P.field.length - A.mats.filter(i => S.C[i].z === 'field').length + pendingSummons(S, p) >= fieldMax(S)) return 'モンスターゾーンがいっぱいです';
    } else if (A.mats.length !== m.over) return `エクスカードを${m.over}枚選んでください`;
  }
  if (A.a === 'disc') {
    const ids = A.iids || []; if (!uniq(ids)) return '捨てるカードが正しくありません';
    const ex = ids.filter(i => m.ex.includes(i)), br = ids.filter(i => m.breaks.includes(i));
    if (ex.length + br.length !== ids.length || (ex.length && br.length) || ex.length > 1) return 'ブレイクカード数枚か、エクスカード1枚のどちらかです';
    if (!RULES.discAny && br.reduce((s, i) => s + costOf(S, D(S.C[i].id), true), 0) > P.cost) return 'コストが足りません';
  }

  S.prompt = null;
  switch (A.a) {
    case 'mull':
      if (A.iids.length) { for (const i of A.iids) move(S, i, 'deck'); shuffle(S, P.deck); draw(S, p, A.iids.length); log(S, pn(S, p) + 'は' + A.iids.length + '枚引き直した'); }
      break;
    case 'order': S.turn = A.first ? p : o; log(S, pn(S, S.turn) + 'が先攻'); break;
    case 'pass': if (pr.kind === 'chain') S.flow.push({ t: 'resolve' }); break;
    case 'play': {
      const d = D(S.C[A.iid].id); P.cost -= costOf(S, d); (S.brkT = S.brkT || {})[p] = S.turnNo; move(S, A.iid, 'limbo');
      log(S, pn(S, p) + 'はブレイクカード' + nm(S, A.iid) + 'を発動' + (A.tgt != null ? '（対象' + nm(S, A.tgt) + '）' : ''));
      ev(S, { k: 'play', p, id: S.C[A.iid].id, i: A.iid, tgt: A.tgt }); push({ k: 'break', p, iid: A.iid, tgt: A.tgt }); again(); S.flow.push({ t: 'chain', p: o }); break;
    }
    case 'field': {   // フィールドカードを出す。前のフィールドカードは持ち主のエンドゾーンへ
      if (S.fz != null) { const old = S.fz; S.fz = null; S.C[old].z = 'limbo'; log(S, nm(S, old) + 'はエンドゾーンへ'); move(S, old, 'end'); }
      move(S, A.iid, 'fz'); S.fz = A.iid; ev(S, { k: 'play', p, id: S.C[A.iid].id, i: A.iid }); log(S, pn(S, p) + 'はフィールドカード' + nm(S, A.iid) + 'を出した'); again(); break;
    }
    case 'eff':
      S.C[A.iid].useT = S.turnNo; ev(S, { k: 'eff', p, i: A.iid, id: S.C[A.iid].id, tgt: A.tgt }); log(S, nm(S, A.iid) + 'の効果を発動');
      push({ k: 'eff', p, iid: A.iid, key: 'act', tgt: A.tgt }); again(); S.flow.push({ t: 'chain', p: o }); break;
    case 'summon': {
      const d = D(S.C[A.iid].id);
      if (m.tru) {   // デッキの上から T-COST 枚を取り、下に重ねる（RULES.trueUnder が false ならエンドゾーンへ）
        const c = S.C[A.iid]; c.pend = [];
        for (let k = 0; k < d.tcost; k++) { const i = P.deck.pop(); if (RULES.trueUnder) { S.C[i].z = 'under'; c.pend.push(i); } else { S.C[i].z = 'limbo'; move(S, i, 'end'); } }
        log(S, pn(S, p) + 'はデッキの上から' + d.tcost + '枚を' + (RULES.trueUnder ? nm(S, A.iid) + 'の下に重ねた' : 'エンドゾーンへ送った'));
      }
      else if (m.need) { for (const i of A.mats) { log(S, nm(S, i) + 'をエンドゾーンへ送った'); move(S, i, 'end'); } }
      else if (m.over) { for (const i of A.mats) { log(S, nm(S, i) + 'を封印した'); move(S, i, 'seal'); } }
      else P.cost -= costOf(S, d);
      const from = S.C[A.iid].z; move(S, A.iid, 'limbo'); log(S, pn(S, p) + 'は' + nm(S, A.iid) + 'を召喚した');
      push({ k: 'summon', p, iid: A.iid, from, tru: !!m.tru }); again(); if (!RULES.attackPhase) S.flow.push({ t: 'prio', p: o, aft: A.iid }); S.flow.push({ t: 'chain', p: o }); break;   // aft：召喚が終わって効果も出しきったあと、相手がカードを使える時
    }
    case 'attack': {
      const c = S.C[A.iid]; if (c.atkT !== S.turnNo) { c.atkT = S.turnNo; c.atkN = 0; } c.atkN++;
      S.battle = { p, a: A.iid, t: A.tgt, b: null };
      log(S, nm(S, A.iid) + 'が' + (A.tgt === 'P' ? pn(S, o) : nm(S, A.tgt)) + 'に攻撃');
      qTrig(S, A.iid, 'onAttack');
      again(); S.flow.push({ t: 'trig' }, { t: 'battle' }, { t: 'prio', p }, { t: 'block' }, { t: 'trig' }); break;
    }
    case 'block':
      if (A.iid != null) { const c = S.C[A.iid]; if (c.blkT !== S.turnNo) { c.blkT = S.turnNo; c.blkN = 0; } c.blkN++; S.battle.b = A.iid; log(S, nm(S, A.iid) + 'でブロック'); }
      break;
    case 'target': { const t = pr.tr; ev(S, { k: 'eff', p, i: t.iid, id: S.C[t.iid].id, tgt: A.tgt }); log(S, nm(S, t.iid) + 'の効果が発動'); push({ k: 'eff', p, iid: t.iid, key: t.key, tgt: A.tgt, x: t.x }); S.flow.push({ t: 'chain', p: o }); break; }
    case 'next':
      if (S.phase === 'main1' && (S.turnNo > 1 || RULES.firstTurnAttack)) { S.phase = 'attack'; S.flow.push({ t: 'main' }, { t: 'prio', p: o }); }
      else if (S.phase === 'attack') { S.phase = 'main2'; S.flow.push({ t: 'main' }); }
      else S.flow.push({ t: 'endphase' });
      break;
    case 'endturn': S.flow.push({ t: 'endphase' }); break;
    case 'disc': {
      const ids = A.iids || [];
      for (const i of ids) { const d = D(S.C[i].id); if (!RULES.discAny && d.type === 'B') P.cost -= costOf(S, d, true); log(S, pn(S, p) + 'は' + nm(S, i) + 'をエンドゾーンへ捨てた'); move(S, i, 'end'); }
      break;
    }
  }
  run(S); return null;
}

/* ---- 進行の手順 ---- */
const STEP = {
  mull(S, st) { S.prompt = { p: st.p, kind: 'mull' }; },
  /* コイントス：表なら部屋を作った人（0番）、裏なら相手の勝ち。勝った人が先攻・後攻を選ぶ */
  coin(S) { const w = rnd(S) < .5 ? 0 : 1; ev(S, { k: 'coin', w }); log(S, 'コイントス：' + (w ? '裏' : '表') + '　' + pn(S, w) + 'が先攻・後攻を選ぶ'); S.prompt = { p: w, kind: 'order' }; },
  reset(S) {
    const p = S.turn; S.turnNo++; S.phase = 'reset';
    log(S, '── ターン' + S.turnNo + '：' + pn(S, p) + ' ──');
    for (const q of [0, 1]) if (q === p || RULES.resetBothCosts) S.P[q].cost = fz(S) === 'cap15' ? 15 : RULES.cost;
    if (fz(S) === 'healTurn' && S.P[p].hp < RULES.hp) { S.P[p].hp++; log(S, pn(S, p) + 'のHPは' + S.P[p].hp + '（フィールドカード）'); }
    for (const i of S.P[p].field) { S.C[i].jl = false; judge(S, i); qTrig(S, i, 'onReset'); }
    for (const i of S.P[1 - p].field) qTrig(S, i, 'onOppReset');
    S.flow.push({ t: 'draw' }, { t: 'trig' });
  },
  draw(S) {
    const p = S.turn, P = S.P[p]; S.phase = 'draw';
    const hmax = fz(S) === 'hand7' ? 7 : RULES.hand;
    if (P.hand.length < hmax) draw(S, p, hmax - P.hand.length);
    S.phase = 'main1'; S.flow.push({ t: 'main' }, { t: 'prio', p: 1 - p });
  },
  main(S) { S.prompt = { p: S.turn, kind: 'main' }; },
  prio(S, st) { if (st.aft != null && S.C[st.aft].z !== 'field') return; if (plays(S, st.p).length) S.prompt = { p: st.p, kind: 'prio', aft: st.aft }; },
  chain(S, st) { if (plays(S, st.p).length) S.prompt = { p: st.p, kind: 'chain' }; else S.flow.push({ t: 'resolve' }); },
  resolve(S) {   // あと出しから先に処理する
    if (!S.stack.length) { S.flow.push({ t: 'trig' }); return; }
    const it = S.stack.pop(); S.flow.push({ t: 'resolve' });
    const c = S.C[it.iid], d = D(c.id);
    if (it.k === 'summon') {
      if (it.neg || c.z !== 'limbo') { if (c.pend) { for (const j of c.pend) { S.C[j].z = 'limbo'; move(S, j, 'end'); } c.pend = null; } return; }
      if (S.P[it.p].field.length >= fieldMax(S)) { log(S, 'モンスターゾーンがいっぱいで' + nm(S, it.iid) + 'はエンドゾーンへ'); move(S, it.iid, 'end'); return; }
      move(S, it.iid, 'field'); c.ok = true; c.sum = S.turnNo; if (it.tru) { c.tr = true; c.under = c.pend || []; c.pend = null; }
      log(S, nm(S, it.iid) + (it.tru ? 'のトゥルー召喚に成功' : 'の召喚に成功'));
      if (fz(S) === 'lv2' && d.lv2 && c.lv < 2 && !c.tr && !kw(S, it.iid, 'immune')) { c.lv = 2; log(S, nm(S, it.iid) + 'はLv2になった（フィールドカード）'); }
      judge(S, it.iid); qTrig(S, it.iid, 'onSummon', { from: it.from, tru: it.tru }); return;
    }
    const fizz = it.tgt != null && S.C[it.tgt].z !== it.tz;
    if (it.k === 'break') {
      if (it.neg || fizz) log(S, nm(S, it.iid) + 'は不発'); else d.play.run(H(S, it.p, it.iid), it.tgt, {});
      if (c.z === 'limbo') move(S, it.iid, 'end'); return;
    }
    const e = it.key === 'act' ? d.act : it.key === 'onJudge' ? (mode(S, it.iid) || {}).onJudge : d[it.key];
    if (!e || c.z !== it.sz || fizz) { log(S, nm(S, it.iid) + 'の効果は不発'); return; }
    e.run(H(S, it.p, it.iid), it.tgt, it.x || {});
  },
  trig(S) {   // たまった誘発効果を1つずつ発動する（ターンの人のものから）
    if (!S.trig.length) return;
    let k = S.trig.findIndex(t => t.p === S.turn); if (k < 0) k = 0;
    const t = S.trig.splice(k, 1)[0]; S.flow.push({ t: 'trig' });
    const c = S.C[t.iid]; if (c.z !== t.z) return;
    const e = t.key === 'onJudge' ? (mode(S, t.iid) || {}).onJudge : D(c.id)[t.key]; if (!e || (e.when && !e.when(H(S, t.p, t.iid), t.x))) return;   // 条件に合わない時は、発動もしない
    const it = { k: 'eff', p: t.p, iid: t.iid, key: t.key, x: t.x, sz: c.z };
    if (e.tgt) {
      const opts = tgOk(S, t.iid, e.tgt(H(S, t.p, t.iid), t.x)); if (!opts.length) return;
      if (opts.length > 1) { S.prompt = { p: t.p, kind: 'target', tr: t, opts }; return; }
      it.tgt = opts[0]; it.tz = S.C[opts[0]].z;
    }
    ev(S, { k: 'eff', p: t.p, i: t.iid, id: S.C[t.iid].id, tgt: it.tgt }); log(S, nm(S, t.iid) + 'の効果が発動'); S.stack.push(it); S.flow.push({ t: 'chain', p: 1 - t.p });
  },
  block(S) {
    const B = S.battle; if (!B || S.C[B.a].z !== 'field') return;
    const opts = blockers(S), d = 1 - B.p;
    if (opts.length || plays(S, d).length) S.prompt = { p: d, kind: 'block', opts };
  },
  battle(S) {
    const B = S.battle; S.battle = null; if (!B) return;
    const a = B.a; if (S.C[a].z !== 'field') return;
    const on = i => i != null && i !== 'P' && S.C[i].z === 'field';
    const d = on(B.b) ? B.b : B.t === 'P' ? null : on(B.t) ? B.t : -1;
    if (d !== -1) ev(S, { k: 'hit', p: B.p, a, t: d === null ? 'P' : d });
    if (d === -1) { log(S, '攻撃先がいなくなった'); }
    else if (d === null) { const h0 = S.P[1 - B.p].hp; dmg(S, 1 - B.p, kw(S, a, 'dbl') ? 2 : 1); if (S.P[1 - B.p].hp < h0) (S.hitT = S.hitT || {})[B.p] = S.turnNo; }
    else {
      const pa = power(S, a), pd = power(S, d), fa = kw(S, a, 'force'), fd = kw(S, d, 'force');
      const aDies = fd || (!fa && pd >= pa), dDies = fa || (!fd && pa >= pd);
      log(S, nm(S, a) + '(' + pa + ') 対 ' + nm(S, d) + '(' + pd + ')' + (fa || fd ? '　強制勝利' : ''));
      S.ev[S.ev.length - 1].ko = (aDies ? 1 : 0) + (dDies ? 2 : 0);   // 演出用：戦闘で倒れたほう（1＝攻撃した側、2＝受けた側、3＝相打ち）
      if (dDies) destroy(S, d, { battle: true, foe: a });
      if (aDies) destroy(S, a, { battle: true, foe: d });
      const win = dDies && !aDies ? a : aDies && !dDies ? d : null;
      if (win != null) { if (RULES.lvOnWin && S.C[win].z === 'field') lvUp(S, win); qTrig(S, win, 'onWin'); }
      qTrig(S, a, 'onBattle'); qTrig(S, d, 'onBattle');
    }
    if (S.C[a].z === 'field' && S.C[a].tk.dieAfter) destroy(S, a, {});
  },
  endphase(S) { const p = S.turn; S.phase = 'end'; S.flow.push({ t: 'cleanup' }, { t: 'enddisc', p: 1 - p }, { t: 'enddisc', p }, { t: 'prio', p: 1 - p }); },
  enddisc(S, st) { const o = discOpts(S, st.p); if (o.breaks.length || o.ex.length) S.prompt = { p: st.p, kind: 'enddisc' }; },
  cleanup(S) {
    /* ターンが終わったら、お互いのコストを回復する。相手のターンに、そのコストでブレイクカードや効果を使える（森の神秘などで10より多く残っている時は減らさない） */
    if (RULES.endRecover && S.P.some(E => E.cost < RULES.cost)) { for (const E of S.P) E.cost = Math.max(E.cost, RULES.cost); log(S, `お互いのコストが${RULES.cost}に回復した`); }
    S.P[0].shield = S.P[1].shield = 0; for (const q of [0, 1]) for (const i of S.P[q].field) { S.C[i].tp = 0; S.C[i].tk = {}; } S.turn = 1 - S.turn; S.flow.push({ t: 'reset' }); },
};
function checkWin(S) {
  if (S.winner != null) return;
  const lose = [0, 1].map(p => S.P[p].hp <= 0 || S.P[p].deck.length === 0);
  if (lose[0] || lose[1]) {
    S.winner = lose[0] && lose[1] ? 2 : lose[0] ? 1 : 0; S.prompt = null;
    for (const p of [0, 1]) if (lose[p]) log(S, pn(S, p) + (S.P[p].hp <= 0 ? 'のHPがなくなった' : 'のデッキがなくなった'));
    log(S, S.winner === 2 ? '引き分け' : pn(S, S.winner) + 'の勝ち');
  }
}
function run(S) { checkWin(S); let g = 0; while (!S.prompt && S.winner == null) { const st = S.flow.pop(); if (!st) throw new Error('進行が止まりました'); STEP[st.t](S, st); checkWin(S); if (++g > 5000) throw new Error('進行が終わりません'); } }

/* ---- プレイヤー p に見せてよい情報だけを取り出す（相手の手札・デッキの中身は入れない） ---- */
export function view(S, p) {
  const cv = i => {
    const c = S.C[i], d = D(c.id), o = { i, id: c.id, o: c.o };
    if (isMonType(d.type)) { o.pw = power(S, i); if (c.lv > 1) o.lv = c.lv; if (c.js) o.js = c.js; if (c.tr) o.tr = 1; if (c.under && c.under.length) o.un = c.under.length; const k = ['force', 'immune', 'dbl', 'twice', 'noAtk', 'noBlk'].filter(x => kw(S, i, x) || (x === 'noAtk' && c.z === 'field' && d.canAtk && !d.canAtk(H(S, c.o, i)))); if (k.length) o.kw = k; if (c.z === 'field' && c.atkT === S.turnNo && !canAttack(S, i)) o.done = 1; }
    return o;
  };
  const pr = S.prompt;
  return {
    me: p, turn: S.turn, turnNo: S.turnNo, phase: S.phase, winner: S.winner,
    P: S.P.map((P, q) => ({ name: P.name, hp: Math.max(0, P.hp), cost: P.cost, deck: P.deck.length, hand: q === p ? P.hand.map(cv) : P.hand.length, field: P.field.map(cv), end: P.end.map(cv), seal: P.seal.map(cv) })),
    fz: S.fz != null ? cv(S.fz) : null, fieldMax: fieldMax(S),
    stack: S.stack.map(it => ({ k: it.k, p: it.p, c: cv(it.iid), tgt: it.tgt })),
    battle: S.battle && { ...S.battle },
    prompt: pr && { p: pr.p, kind: pr.kind, aft: pr.aft, ...(RULES.attackPhase && pr.p === p && pr.kind === 'main' && S.phase === 'main1' && (S.turnNo > 1 || RULES.firstTurnAttack) ? { atk: S.P[p].field.filter(i => canAttack(S, i)) } : {}), ...(pr.p === p ? { legal: legal(S, p), src: pr.tr ? pr.tr.iid : undefined } : {}) },
    free: pr && pr.p !== p ? free(S, p) : [], log: S.log.slice(-60), ev: (S.ev || []).slice(),
  };
}

/* ---- CPUの先読み用：状態の写しを作る。hide を渡すと、その人から見えないカード（相手の手札と両者のデッキ）をまぜ直す ---- */
export function clone(S, hide, seed) {
  const C = {}; for (const i in S.C) { const c = S.C[i]; C[i] = { ...c, tk: { ...c.tk } }; if (c.under) C[i].under = c.under.slice(); if (c.pend) C[i].pend = c.pend.slice(); }
  const N = { ...S, C, log: [], ev: [], stack: S.stack.map(x => ({ ...x })), flow: S.flow.map(x => ({ ...x })), trig: S.trig.map(x => ({ ...x })), battle: S.battle && { ...S.battle }, hitT: S.hitT && { ...S.hitT }, brkT: S.brkT && { ...S.brkT },
    P: S.P.map(P => ({ ...P, deck: P.deck.slice(), hand: P.hand.slice(), field: P.field.slice(), end: P.end.slice(), seal: P.seal.slice() })) };
  if (seed != null) N.seed = seed | 0;
  if (hide != null) {
    shuffle(N, N.P[hide].deck);
    const O = N.P[1 - hide], pool = [...O.deck, ...O.hand]; shuffle(N, pool);
    const ids = pool.map(i => i), nh = O.hand.length; O.hand = ids.slice(0, nh); O.deck = ids.slice(nh);
    for (const i of O.hand) C[i].z = 'hand'; for (const i of O.deck) C[i].z = 'deck';
  }
  return N;
}
