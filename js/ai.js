/* CPUの考え。強くはない。動作確認と1人での試し遊び用。 */
import { CARDS } from './cards.js';
import { legal, power, kw } from './engine.js';

export function aiMove(S, p) {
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
      if (m.ex.length && (P.hand.some(i => d(i).type === 'L') || P.hand.length >= 5)) return { a: 'disc', iids: [m.ex[0]] };
      if (P.hand.length >= 5 && m.breaks.length) return { a: 'disc', iids: [best(m.breaks, i => -d(i).cost)] };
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
      if (st && S.phase === 'attack') { const t = best(st.tgts, pw); if (pw(t) >= 3000) return { a: 'play', iid: st.iid, tgt: t }; }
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
        const fc = L.find(x => x.a === 'field'); if (fc && S.fz == null) return { a: 'field', iid: fc.iid };
        const ts = sums.find(x => x.tru); if (ts && P.deck.length > ts.tcost + 12) return { a: 'summon', iid: ts.iid, tru: true };
        const lim = sums.find(x => x.over); if (lim) return { a: 'summon', iid: lim.iid, mats: lim.mats.slice(0, lim.over) };
        for (const x of sums.filter(x => x.need)) {   // エクス召喚・トゥルー召喚：安い素材から選ぶ
          const c = x.mats.slice().sort((a, b) => (S.C[a].z === 'field' ? pw(a) : d(a).cost * 400) - (S.C[b].z === 'field' ? pw(b) : d(b).cost * 400));
          const m = []; let s = 0; for (const i of c) { if (s >= x.need) break; if (d(i).cost > 0) { m.push(i); s += d(i).cost; } }
          const lost = m.filter(i => S.C[i].z === 'field').reduce((t, i) => t + pw(i), 0);
          if (s >= x.need && lost < (x.tru ? d(x.iid).lvT.power : d(x.iid).power) && P.field.length - m.filter(i => S.C[i].z === 'field').length < (S.fz != null && CARDS[S.C[S.fz].id].fz === 'max3' ? 3 : 5)) return { a: 'summon', iid: x.iid, mats: m, tru: x.tru };
        }
        const sm = best(sums.filter(x => !x.mats && !x.tru), x => d(x.iid).cost); if (sm) return { a: 'summon', iid: sm.iid };
        const bn = plays.find(x => d(x.iid).ai === 'buffnow'); if (bn) return { a: 'play', iid: bn.iid, tgt: bn.tgts[0] };
        const dv = plays.find(x => d(x.iid).ai === 'dev' && (d(x.iid).id !== 'b103' || P.field.length <= 3)); if (dv) return { a: 'play', iid: dv.iid, tgt: dv.tgts && best(dv.tgts, i => d(i).cost || 0) };
        const hl = plays.find(x => d(x.iid).ai === 'heal'); if (hl && P.hp <= 7) return { a: 'play', iid: hl.iid };
        return { a: 'next' };
      }
      // アタックフェイズ
      const blk = O.field.filter(i => S.C[i].blkT !== S.turnNo), maxB = Math.max(0, ...blk.map(pw)), anyForce = blk.some(i => kw(S, i, 'force'));
      for (const x of L.filter(x => x.a === 'attack')) {
        const a = x.iid, pa = pw(a) + (d(a).aiAtk || 0), fa = kw(S, a, 'force');
        if (!O.field.length || (!blk.length)) return { a: 'attack', iid: a, tgt: 'P' };
        const kills = O.field.filter(i => (fa && !kw(S, i, 'force')) || (!kw(S, i, 'force') && pw(i) < pa));
        const k = best(kills, pw); if (k != null && (pw(k) >= 2000 || kills.length === O.field.length)) return { a: 'attack', iid: a, tgt: k };
        if ((pa > maxB || fa) && !anyForce) return { a: 'attack', iid: a, tgt: 'P' };
        if (S.turnNo > 24 && P.field.length >= 4) return { a: 'attack', iid: a, tgt: 'P' };   // にらみ合いが続いたら押す
        const bf = plays.find(y => d(y.iid).ai === 'buff' && y.tgts.includes(a));
        if (bf) { const t = best(O.field.filter(i => !kw(S, i, 'force') && pw(i) >= pa && pw(i) < pa + d(bf.iid).buff), pw); if (t != null && pw(t) >= 4000) return { a: 'play', iid: bf.iid, tgt: a }; }
      }
      return { a: 'next' };
    }
  }
  return L[0];
}
