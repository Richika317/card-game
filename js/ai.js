/* CPUの考え。
   quick：決まった手順で動く「ふつう」。先読みの中で、その先の手を進めるのにも使う。
   aiMove(S, p, 'hard')：できる手を1つずつ試し、そのあと相手のターンが終わるまでを quick どうしで進めてみて、いちばん良くなった手を選ぶ「つよい」。
   相手の手札とデッキの並びはのぞかない（clone がまぜ直した「ありそうな場面」を何通りか作って平均する）。 */
import { CARDS } from './cards.js';
import { RULES } from './rules.js';
import { legal, act, power, kw, clone } from './engine.js';

/* easy＝quick だけ／normal＝先読みするが、ときどき quick で済ませる／hard＝先読みする */
export function aiMove(S, p, level = 'easy', opt) {
  if (level === 'hard') return think(S, p, { worlds: 10, ms: 700, ...opt });
  if (level === 'normal' && (S.log.length * 7 + S.turnNo * 13 + S.P[p].hand.length * 5) % 10 >= 6) return think(S, p, { worlds: 2, horizon: 1, ...opt });
  return quick(S, p);
}

export function quick(S, p) {
  const L = legal(S, p), pr = S.prompt, o = 1 - p, P = S.P[p], O = S.P[o];
  const d = i => CARDS[S.C[i].id], pw = i => power(S, i);
  const best = (a, f) => a.reduce((m, x) => (m == null || f(x) > f(m) ? x : m), null);
  const theirs = t => t.filter(i => S.C[i].o === o && S.C[i].z === 'field');
  switch (pr.kind) {
    case 'mull': return { a: 'mull', iids: P.hand.filter(i => (d(i).cost || 0) >= 9) };
    case 'order': return { a: 'order', first: true };
    case 'target': { const t = L[0].tgts; return { a: 'target', tgt: best(t, i => S.C[i].o === o ? pw(i) : (d(i).cost || 0) * 1000 + (d(i).power || 0)) }; }
    case 'enddisc': {   // 手札が詰まっていたら1枚捨てて回す（手札5枚だと引けないので）
      const m = L[0];
      const H = m.breaks, ex = m.ex.length ? m.ex : H.filter(i => d(i).type === 'X'); if (ex.length && (P.hand.some(i => d(i).type === 'L') || P.hand.length >= 5)) return { a: 'disc', iids: [ex[0]] };
      const z = m.breaks.filter(i => d(i).revive), br = m.breaks.filter(i => d(i).type === 'B'); if (z.length) return { a: 'disc', iids: [z[0]] };   // ゾンビ兵はエンドゾーンに置いておく
      if (P.hand.length >= 5 && br.length) return { a: 'disc', iids: [best(br, i => -d(i).cost)] };
      return { a: 'disc', iids: [] };
    }
    case 'block': {
      const B = S.battle, pa = pw(B.a), fa = kw(S, B.a, 'force'), opts = pr.opts;
      const sh = L.find(x => x.a === 'play' && d(x.iid).ai === 'shield'); if (sh && B.t === 'P' && P.hp <= 4 && !opts.some(i => !fa && pw(i) > pa)) return { a: 'play', iid: sh.iid };
      const rm = L.find(x => x.a === 'play' && d(x.iid).ai === 'removal' && x.tgts && x.tgts.includes(B.a));
      if (rm && pa >= 5000) return { a: 'play', iid: rm.iid, tgt: B.a };
      const kill = opts.filter(i => !fa && (pw(i) > pa || kw(S, i, 'force')));
      if (kill.length) return { a: 'block', iid: best(kill, i => -pw(i)) };
      const weak = best(opts, i => -pw(i));
      if (weak != null && (d(weak).cost || 0) <= 2 && (B.t === 'P' ? P.hp <= 6 : (d(B.t).cost || 0) > 2 && pw(B.t) <= pa)) return { a: 'block', iid: weak };
      if (weak != null && B.t === 'P' && P.hp <= 2) return { a: 'block', iid: weak };
      return { a: 'block', iid: null };
    }
    case 'chain': {
      const top = S.stack[S.stack.length - 1];
      const ct = L.find(x => x.a === 'play' && d(x.iid).ai === 'counter'); if (ct && (d(top.iid).cost || 0) >= 4) return ct;
      const dg = L.find(x => x.a === 'eff' && d(x.iid).ai === 'dodge' && top.tgt === x.iid && top.p === o); if (dg) return { a: 'eff', iid: dg.iid };
      return { a: 'pass' };
    }
    case 'prio': {
      const st = L.find(x => x.a === 'play' && d(x.iid).ai === 'stall');
      if (st && S.turn !== p && !S.battle && S.phase !== 'end') { const t = best(st.tgts, pw); if (pw(t) >= 3000) return { a: 'play', iid: st.iid, tgt: t }; }
      /* 相手のターン：コストはターンの終わりに戻るので、強いモンスターが出たらその場で除去する。ターンの終わりなら、余った除去も使う */
      if (S.turn !== p && !S.battle) for (const x of L.filter(x => x.a === 'play' && d(x.iid).ai === 'removal')) {
        if (!x.tgts) { if (O.field.length >= 3) return { a: 'play', iid: x.iid }; continue; }
        const t = best(theirs(x.tgts), pw); if (t != null && pw(t) >= (S.phase === 'end' ? 3500 : 5000)) return { a: 'play', iid: x.iid, tgt: t };
      }
      if (S.turn !== p && S.phase === 'end') { const hl = L.find(x => x.a === 'play' && d(x.iid).ai === 'heal'); if (hl && P.hp <= RULES.hp - 2) return { a: 'play', iid: hl.iid }; }
      return { a: 'pass' };
    }
    case 'main': {
      const plays = L.filter(x => x.a === 'play'), sums = L.filter(x => x.a === 'summon');
      const fin = plays.find(x => d(x.iid).ai === 'finish'); if (fin) return { a: 'play', iid: fin.iid };
      const ar = L.find(x => x.a === 'eff' && d(x.iid).ai === 'actRemoval'); if (ar) { const t = best(ar.tgts, pw); if (pw(t) >= 3000) return { a: 'eff', iid: ar.iid, tgt: t }; }
      if (S.phase !== 'attack') {
        for (const x of plays.filter(x => d(x.iid).ai === 'removal')) {
          if (!x.tgts) { if (O.field.length >= 2) return { a: 'play', iid: x.iid }; continue; }
          const t = best(theirs(x.tgts), pw); if (t != null && (pw(t) >= 4000 || d(x.iid).cost <= 3)) return { a: 'play', iid: x.iid, tgt: t };
        }
        /* フィールドカードは、出ていない時か、手札が詰まって引けない時に出す（同じカードには替えない） */
        const fc = L.find(x => x.a === 'field' && (S.fz == null || (P.hand.length >= 5 && S.C[x.iid].id !== S.C[S.fz].id))); if (fc) return { a: 'field', iid: fc.iid };
        const ts = sums.find(x => x.tru); if (ts && P.deck.length > ts.tcost + 12) return { a: 'summon', iid: ts.iid, tru: true };
        const lim = sums.find(x => x.over); if (lim) return { a: 'summon', iid: lim.iid, mats: lim.mats.slice(0, lim.over) };
        for (const x of sums.filter(x => x.need)) {   // エクス召喚・トゥルー召喚：安い素材から選ぶ
          const c = x.mats.slice().sort((a, b) => (S.C[a].z === 'field' ? pw(a) : d(a).cost * 400) - (S.C[b].z === 'field' ? pw(b) : d(b).cost * 400));
          const m = []; let s = 0; for (const i of c) { if (s >= x.need) break; if (d(i).cost > 0) { m.push(i); s += d(i).cost; } }
          const lost = m.filter(i => S.C[i].z === 'field').reduce((t, i) => t + pw(i), 0);
          if (s >= x.need && lost < (x.tru ? d(x.iid).lvT.power : d(x.iid).power) && P.field.length - m.filter(i => S.C[i].z === 'field').length < (S.fz != null && CARDS[S.C[S.fz].id].fz === 'max3' ? 3 : 5)) return { a: 'summon', iid: x.iid, mats: m, tru: x.tru };
        }
        const sm = best(sums.filter(x => !x.mats && !x.tru), x => d(x.iid).cost); if (sm) return { a: 'summon', iid: sm.iid };
        const bn = plays.find(x => d(x.iid).ai === 'buffnow'); if (bn) return { a: 'play', iid: bn.iid, tgt: best(bn.tgts, i => d(i)['lv' + (S.C[i].lv + 1)].power - pw(i) + (d(i).lv2 && d(i).lv2.text ? 3000 : 0)) };
        const dv = plays.find(x => d(x.iid).ai === 'dev' && (d(x.iid).id !== 'b103' || P.field.length <= 3)); if (dv) return { a: 'play', iid: dv.iid, tgt: dv.tgts && best(dv.tgts, i => d(i).cost || 0) };
        const hl = plays.find(x => d(x.iid).ai === 'heal'); if (hl && P.hp <= RULES.hp - 3) return { a: 'play', iid: hl.iid };
        if (RULES.attackPhase) return { a: 'next' };
      }
      // 攻撃
      const blk = O.field.filter(i => S.C[i].blkT !== S.turnNo), maxB = Math.max(0, ...blk.map(pw)), anyForce = blk.some(i => kw(S, i, 'force'));
      for (const x of L.filter(x => x.a === 'attack')) {
        const a = x.iid, pa = pw(a) + (d(a).aiAtk || 0), fa = kw(S, a, 'force');
        if (!O.field.length || (!blk.length)) return { a: 'attack', iid: a, tgt: 'P' };
        const kills = O.field.filter(i => (fa && !kw(S, i, 'force')) || (!kw(S, i, 'force') && pw(i) < pa));
        const k = best(kills, pw); if (k != null && (pw(k) >= 2000 || kills.length === O.field.length)) return { a: 'attack', iid: a, tgt: k };
        if ((pa > maxB || fa) && !anyForce) return { a: 'attack', iid: a, tgt: 'P' };
        /* 相手がブロックできる数より多く攻撃できるなら、とどめの時か、にらみ合いが続いた時は数で押す */
        const na = L.filter(y => y.a === 'attack').length;
        if (na > blk.length && (S.turnNo > 24 || na - blk.length >= O.hp)) return { a: 'attack', iid: a, tgt: 'P' };
        if (S.turnNo > 24 && (P.field.length >= 4 || (d(a).revive && P.hp >= O.hp))) return { a: 'attack', iid: a, tgt: 'P' };
        const bf = plays.find(y => d(y.iid).ai === 'buff' && y.tgts.includes(a));
        if (bf) { const t = best(O.field.filter(i => !kw(S, i, 'force') && pw(i) >= pa && pw(i) < pa + d(bf.iid).buff), pw); if (t != null && pw(t) >= 4000) return { a: 'play', iid: bf.iid, tgt: a }; }
      }
      return { a: RULES.attackPhase ? 'next' : 'endturn' };
    }
  }
  return L[0];
}

/* ---- 先読み ---- */
const CFG = { worlds: 3, ms: 900, horizon: 2 };
function value(S, p) {   // 場面の良さ（p から見て）
  if (S.winner != null) return S.winner === p ? 1000 - S.turnNo : S.winner === 2 ? 0 : -1000 + S.turnNo;
  const side = q => {
    const P = S.P[q]; let v = 0;
    v += P.hp * 1.6 + Math.min(P.hp, 4) * 1.6;                                   // 残りが少ないほど1点が重い
    v += Math.min(P.hand.length, 7) * 1.5;
    for (const i of P.field) { const pw = power(S, i); v += .9 + Math.min(pw, 13000) / 1000 * .75 + (kw(S, i, 'force') ? 2.5 : 0) + (kw(S, i, 'immune') ? 1 : 0) + (CARDS[S.C[i].id].act ? .6 : 0); }
    for (const i of P.end) { const d = CARDS[S.C[i].id]; v += d.revive ? .9 : d.type === 'X' ? .5 : 0; }
    if (P.deck.length < 14) v -= (14 - P.deck.length) * .8;
    return v;
  };
  return side(p) - side(1 - p);
}
function moves(S, p) {   // できる手を、対象や素材まで決めた形で並べる
  const L = legal(S, p), pr = S.prompt, d = i => CARDS[S.C[i].id], r = [];
  for (const x of L) {
    if (x.a === 'target') for (const t of x.tgts) r.push({ a: 'target', tgt: t });
    else if (x.a === 'disc') { r.push({ a: 'disc', iids: [] }); if (x.ex.length) for (const i of new Map(x.ex.map(i => [S.C[i].id, i])).values()) r.push({ a: 'disc', iids: [i] }); for (const i of new Map(x.breaks.map(i => [S.C[i].id, i])).values()) r.push({ a: 'disc', iids: [i] }); }
    else if (x.mats) {
      if (x.over) { r.push({ a: 'summon', iid: x.iid, mats: x.mats.slice(0, x.over) }); continue; }
      const pick = order => { const m = []; let s = 0; for (const i of order) { if (s >= x.need) break; if (d(i).cost > 0) { m.push(i); s += d(i).cost; } } for (const i of m.slice()) if (s - d(i).cost >= x.need) { m.splice(m.indexOf(i), 1); s -= d(i).cost; } return s >= x.need ? m : null; };
      const worth = i => (S.C[i].z === 'field' ? power(S, i) : d(i).cost * 450), seen = new Set();
      for (const o of [x.mats.slice().sort((a, b) => worth(a) - worth(b)), x.mats.filter(i => S.C[i].z === 'hand').sort((a, b) => d(b).cost - d(a).cost), x.mats.filter(i => S.C[i].z === 'field').sort((a, b) => worth(a) - worth(b))]) { const m = pick(o); if (m) { const k = m.slice().sort().join(); if (!seen.has(k)) { seen.add(k); r.push({ a: 'summon', iid: x.iid, mats: m }); } } }
    }
    else if (x.tgts) for (const t of x.tgts) r.push({ a: x.a, iid: x.iid, tgt: t });
    else if (x.a === 'order' || x.a === 'mull') r.push(null);
    else r.push({ a: x.a, iid: x.iid, ...(x.tru ? { tru: true } : {}) });
  }
  /* 同じ名前のカードの同じ使い方は1つだけ試す */
  const uniq = new Map(); for (const m of r) if (m) { const c = m.iid != null && S.C[m.iid], t = m.tgt != null && m.tgt !== 'P' && S.C[m.tgt]; const k = [m.a, c && c.z === 'hand' ? c.id : m.iid, t && t.tok ? t.id + t.o + t.atkT + t.blkT : m.tgt, m.tru, m.mats, m.iids && m.iids.map(i => S.C[i].id)].join('|'); if (!uniq.has(k)) uniq.set(k, m); }
  return [...uniq.values()];
}
function rollout(N, p, endTurn) { let g = 0; while (N.winner == null && N.turnNo < endTurn && g++ < 400) { const q = N.prompt.p, e = act(N, q, quick(N, q)); if (e) break; } return value(N, p); }
export function think(S, p, opt = {}) {
  const pr = S.prompt, base = quick(S, p);
  if (pr.kind === 'mull' || pr.kind === 'order') return base;
  const ms = moves(S, p); if (ms.length <= 1) return ms[0] || base;
  const cf = { ...CFG, ...opt }, end = S.turnNo + (S.turn === p ? cf.horizon : 1), t0 = Date.now(), sc = ms.map(() => 0); let w = 0;
  for (; w < cf.worlds; w++) {
    if (w && Date.now() - t0 > cf.ms * w / (w + 1)) break;
    const W = clone(S, p, (S.seed ^ (w * 0x9E3779B1)) + w + 1), alive = w ? ms.map((_, k) => k).sort((a, b) => sc[b] - sc[a]).slice(0, Math.max(4, Math.ceil(ms.length / 2))) : ms.map((_, k) => k);
    const keep = new Set(alive);
    ms.forEach((m, k) => { if (!keep.has(k)) { sc[k] = -1e9; return; } const N = clone(W); if (act(N, p, { ...m })) { sc[k] = -1e9; return; } sc[k] += rollout(N, p, end); });
  }
  let b = 0; for (let k = 1; k < ms.length; k++) if (sc[k] > sc[b]) b = k;
  return ms[b];
}
