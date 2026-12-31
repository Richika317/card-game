/* 画面の描き直し。新しいHTMLを、いまの画面と見くらべて、変わった所だけを入れかえる。
   全部を作り直さないので、スマホでも軽く、押している途中のボタンや動いている途中のカードが消えない。
   tree＝いま画面に出している内容の「もとの形」。あとから付けた class や文字の大きさは含まないので、見くらべやすい。 */
let tree = null; const live = new WeakMap();   // もとの形の節 → 画面の節
const link = (p, l) => { live.set(p, l); for (let a = p.firstChild, b = l.firstChild; a; a = a.nextSibling, b = b.nextSibling) link(a, b); return l; };
const make = p => link(p, document.importNode(p, true));
/* 同じ物どうしを結びつける名前。カードは番号、マスは中のカードの番号。data-k は、動きの途中のマス（番号が変わったら新しく作り直す） */
const key = n => { if (n.nodeType !== 1) return '#'; const c = n.getAttribute('class') || '', z = c.startsWith('zone') && n.firstElementChild; return n.tagName + ' ' + c.split(' ')[0] + ' ' + (n.id || '') + (n.dataset.c || (z && z.dataset.c) || '') + '|' + (n.dataset.k || ''); };
const base = k => k.slice(0, k.lastIndexOf('|') + 1);

function patch(p, n) {
  if (p.isEqualNode(n)) return; const l = live.get(p);
  if (p.nodeType !== 1) { p.data = l.data = n.data; return; }
  const moving = n.dataset.k && p.dataset.k === n.dataset.k;
  for (const a of n.getAttributeNames()) { const v = n.getAttribute(a); if (p.getAttribute(a) === v || (moving && a === 'style')) continue; p.setAttribute(a, v); l.setAttribute(a, v); if (a === 'value') l.value = v; }
  for (const a of p.getAttributeNames()) if (!n.hasAttribute(a)) { p.removeAttribute(a); l.removeAttribute(a); }
  kids(p, l, n);
}
function kids(P, L, N) {
  const pool = new Map(), out = []; for (const c of P.childNodes) { const k = key(c); pool.has(k) ? pool.get(k).push(c) : pool.set(k, [c]); }
  const take = k => { const q = pool.get(k); return q && q.length ? q.shift() : null; };
  for (const n of [...N.childNodes]) { const k = key(n); let p = take(k); if (!p && k.endsWith('|')) for (const [o, q] of pool) if (q.length && base(o) === k) { p = q.shift(); break; } if (p) { patch(p, n); out.push(p); } else { make(n); out.push(n); } }   // 動き終わったマスは、そのまま使い続ける
  for (const q of pool.values()) for (const c of q) { live.get(c).remove(); c.remove(); }
  let at = L.firstChild; for (const p of out) { const l = live.get(p); if (l === at) at = at.nextSibling; else L.insertBefore(l, at); }
  let same = P.childNodes.length === out.length; if (same) { let c = P.firstChild; for (const p of out) { if (p !== c) { same = false; break; } c = c.nextSibling; } } if (!same) P.replaceChildren(...out);
}
/* keep＝前と同じ種類の画面なので、変わった所だけにする */
export function draw(el, html, keep) {
  const t = document.createElement('template'); t.innerHTML = html; const n = t.content;
  if (keep && tree && el.firstChild) kids(tree, el, n); else { el.replaceChildren(make(n)); tree = n; }
}
