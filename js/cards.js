/* カードの定義。ぜんぶ仮のカード（名前・数値・効果はあとで本物に差し替える）。
   type: M=モンスター B=ブレイク X=エクス L=リミット J=ジャッジメント R=トゥルー F=フィールド T=トークン
   power はLv1のATK。Lv2・Lv3 のATKは下の LV_ATK に並べて書く（モンスターは全員 Lv1〜Lv3 を持つ）。レベルで能力が変わるカードだけ lv2 / lv3 に書く。race は種族、evo は「進化」欄の文。
   効果の関数は h（engine.js の H）を受け取る。
     h.p 自分 / h.o 相手 / h.me このカード
     h.mine() h.theirs() h.all()  フィールドのモンスター
     h.destroy(i) h.bounce(i) h.seal(i) h.toHand(i) h.pump(i,n) h.flag(i,k) h.lvUp(i)
     h.draw(n) h.dmg(n) h.heal(n) h.token(n) h.negate()
     h.lvDown(i) h.shield(n) h.discardRandom() h.hitThisTurn() h.under() 下に重ねたカード h.detach() 下の1枚をエンドゾーンへ
   onSummon 召喚成功時(x.from=どこから) / onOppReset 相手のリセットフェイズ / onBattle 戦闘した時 / onDead エンドゾーンへ送られた時 / onAttack 攻撃時 / onWin 戦闘で勝った時
   onReset 自分のリセットフェイズ / act 起動効果(1ターンに1度) / play ブレイクカードの効果
   tgt を書くと対象を1つ選ぶ効果になる。ai はCPUが使い方を決めるためのヒント。 */
const isMon = d => d.type === 'M' || d.type === 'J' || d.type === 'T';
const no10 = (h, z) => h.zone(z).filter(i => h.def(i).cost !== 10);

export const CARDS = {
  tok: { name: '子分', race: '小鬼', type: 'T', cost: 0, power: 500, text: 'トークン。フィールドを離れるとゲームから消える。' },

  // コスト1：大量に召喚して邪魔をする
  c101: { name: 'コロコロ兵', race: '小鬼', type: 'M', cost: 1, power: 1000, text: '召喚成功時、子分トークン(ATK500)を1体出す。',
    onSummon: { run: h => h.token(1) } },
  c102: { name: 'しんがり', race: '小鬼', type: 'M', cost: 1, power: 500, text: 'エンドゾーンへ送られた時、子分トークンを1体出す。',
    onDead: { run: h => h.token(1) } },
  b103: { name: 'わらわら', type: 'B', cost: 1, text: '子分トークンを2体出す。', ai: 'dev',
    play: { run: h => h.token(2) } },
  b104: { name: '足払い', type: 'B', cost: 1, text: '相手ターンに使える。相手モンスター1体は、このターン攻撃できない。', ai: 'stall',
    play: { when: h => h.S.turn !== h.p, tgt: h => h.theirs(), run: (h, t) => h.flag(t, 'noAtk') } },

  b105: { name: '見切り', type: 'B', cost: 1, text: 'このターン、自分へのHPダメージを2防ぐ。', ai: 'shield',
    play: { run: h => h.shield(2) } },

  // コスト2：ゾンビ
  c201: { name: 'ゾンビ兵', race: 'アンデッド', type: 'M', cost: 5, power: 2000, revive: true, evo: 'エンドゾーンから召喚するとLv2になる', text: 'エンドゾーンからも召喚できる。',
    onSummon: { when: (h, x) => x.from === 'end' && h.card(h.me).lv < 2, run: h => { if (h.card(h.me).lv < 2) h.lvUp(h.me); } },
    lv3: { force: true, text: 'Lv3：戦闘で強制勝利する。' } },
  c202: { name: '骨犬', race: 'アンデッド', type: 'M', cost: 2, power: 2500, text: '戦闘で負けた時、手札に戻る。',
    onDead: { when: (h, x) => x.battle, run: h => h.toHand(h.me) } },
  b203: { name: '墓あらし', type: 'B', cost: 2, text: '自分のエンドゾーンのコスト7以下のモンスター1体を手札に加え、カードを1枚引く。', ai: 'dev',
    play: { tgt: h => h.zone('end').filter(i => isMon(h.def(i)) && h.def(i).cost <= 7), run: (h, t) => { h.toHand(t); h.draw(1); } } },
  c204: { name: '腐肉あさり', race: 'アンデッド', type: 'M', cost: 2, power: 2000, text: '自分のエンドゾーンのモンスター2枚につきATK+1000（+3000まで）。',
    pw: h => Math.min(3000, 1000 * Math.floor(h.zone('end').filter(i => isMon(h.def(i))).length / 2)) },

  c205: { name: 'いけにえの使い', race: 'アンデッド', type: 'M', cost: 2, power: 1000, text: '起動(1ターンに1度)：このカードをエンドゾーンへ送り、カードを2枚引く。',
    act: { run: h => { h.destroy(h.me); h.draw(2); } } },

  // コスト3：特攻・ブレイク強め
  c301: { name: '特攻兵', race: '戦士', type: 'M', cost: 3, power: 3000, aiAtk: 3000, text: '攻撃する時ATK+3000。その戦闘のあとエンドゾーンへ送られる。',
    onAttack: { run: h => { h.pump(h.me, 3000); h.flag(h.me, 'dieAfter'); } } },
  c302: { name: '爆弾岩', race: '岩石', type: 'M', cost: 3, power: 2000, text: '戦闘で負けた時、戦った相手モンスターを破壊する。',
    onDead: { when: (h, x) => x.battle && x.foe != null && h.card(x.foe).z === 'field', run: (h, t, x) => h.destroy(x.foe) } },
  b303: { name: '撃ち落とし', type: 'B', cost: 3, text: 'ATK5000以下の相手モンスター1体を破壊する。', ai: 'removal',
    play: { tgt: h => h.theirs().filter(i => h.pow(i) <= 5000), run: (h, t) => h.destroy(t) } },
  b304: { name: '召喚破り', type: 'B', cost: 3, text: '相手がコスト7以下のモンスターを召喚した時に使える。その召喚を無効にしてエンドゾーンへ送る。', ai: 'counter',
    play: { when: h => { const t = h.top(); return !!t && t.k === 'summon' && t.p !== h.p && !t.neg && ['M', 'J'].includes(h.def(t.iid).type) && h.def(t.iid).cost <= 7; },
      run: h => h.negate() } },
  b305: { name: '突撃命令', type: 'B', cost: 3, text: '自分のモンスター1体は、ターン終了までATK+4000。', ai: 'buff', buff: 4000,
    play: { tgt: h => h.mine(), run: (h, t) => h.pump(t, 4000) } },

  b306: { name: '追い討ち', type: 'B', cost: 3, text: 'モンスターの攻撃で相手のHPにダメージを与えたターンにだけ使える。相手に2ダメージ。カードを1枚引く。', ai: 'finish',
    play: { when: h => h.hitThisTurn(), run: h => { h.dmg(2); h.draw(1); } } },
  b307: { name: '手札くずし', type: 'B', cost: 3, text: '相手の手札をランダムに1枚エンドゾーンへ送る。', ai: 'dev',
    play: { when: h => h.zone('hand', h.o).length > 0, run: h => h.discardRandom() } },

  // コスト4：バウンス
  c401: { name: '風の精', race: '精霊', type: 'M', cost: 4, power: 3500, text: '召喚成功時、相手のコスト6以下のモンスター1体を手札に戻す。(エクス・リミットは戻せない)',
    onSummon: { tgt: h => h.theirs().filter(i => isMon(h.def(i)) && h.def(i).cost <= 6), run: (h, t) => h.bounce(t) } },
  b402: { name: '突風', type: 'B', cost: 4, text: 'モンスター1体を持ち主の手札に戻す。', ai: 'removal',
    play: { tgt: h => h.all(), run: (h, t) => h.bounce(t) } },
  c403: { name: '渡り鳥', race: '鳥', type: 'M', cost: 4, power: 4500, text: '起動(1ターンに1度)：このカードを手札に戻す。相手の効果に対応して逃げられる。',
    act: { run: h => h.bounce(h.me) }, ai: 'dodge' },

  // コスト5：バランス
  c501: { name: '重装騎士', race: '戦士', type: 'M', cost: 5, power: 5500, text: '' },
  c502: { name: '魔導士', race: '魔法使い', type: 'M', cost: 5, power: 5000, text: '召喚成功時、カードを1枚引く。',
    onSummon: { run: h => h.draw(1) } },
  b503: { name: '回復の泉', type: 'B', cost: 5, text: '自分のHPを2回復し、カードを1枚引く。', ai: 'heal',
    play: { run: h => { h.heal(2); h.draw(1); } } },
  j504: { name: '天秤の番人', race: '天使', type: 'J', cost: 5, power: 1000, bmax: 4, wmin: 7,
    text: '',
    black: { power: 9000, text: 'ブラック(HP4以下)：ATK9000。' },
    white: { power: 6000, text: 'ホワイト(HP7以上)：ATK6000。ホワイトになった時、HPを1回復。', onJudge: { run: h => h.heal(1) } } },

  // コスト6：Lv2が強い
  c601: { name: '月の射手', race: 'エルフ', type: 'M', cost: 6, power: 5000, evo: '相手のリセットフェイズにLvが1上がる', text: '起動(1ターンに1度)：このカードのLvを1下げて、相手のATK7000以下のモンスター1体をエンドゾーンへ送る。', ai: 'actRemoval',
    onOppReset: { when: h => h.card(h.me).lv < 3, run: h => h.lvUp(h.me) },
    act: { when: h => h.card(h.me).lv >= 2, tgt: h => h.theirs().filter(i => h.pow(i) <= 7000), run: (h, t) => { h.lvDown(h.me); h.destroy(t); } } },
  c602: { name: '見習い剣聖', race: '戦士', type: 'M', cost: 6, power: 6000, text: '',
    lv2: { twice: true, text: 'Lv2から：1ターンに2回攻撃できる。' }, lv3: { twice: true } },
  b603: { name: 'レベルアップ', type: 'B', cost: 2, text: '自分のモンスター1体のLvを1上げる。', ai: 'buffnow',
    play: { tgt: h => h.mine().filter(i => !h.card(i).tr && h.def(i)['lv' + (h.card(i).lv + 1)]), run: (h, t) => h.lvUp(t) } },

  // コスト7：封印
  c701: { name: '封印術師', race: '魔法使い', type: 'M', cost: 7, power: 6500, text: '召喚成功時、相手モンスター1体を封印する。',
    onSummon: { tgt: h => h.theirs(), run: (h, t) => h.seal(t) } },
  b702: { name: '封印の鎖', type: 'B', cost: 7, text: 'ATK8000以下の相手モンスター1体を封印する。', ai: 'removal',
    play: { tgt: h => h.theirs().filter(i => h.pow(i) <= 8000), run: (h, t) => h.seal(t) } },
  b703: { name: '解呪', type: 'B', cost: 2, text: '自分の封印ゾーンのカード1枚の封印を解除して手札に加える。(コスト10は不可)', ai: 'dev',
    play: { tgt: h => no10(h, 'seal'), run: (h, t) => h.toHand(t) } },

  // コスト8：重いが展開できると強い
  c801: { name: '軍団長', race: '戦士', type: 'M', cost: 8, power: 7500, aura: 1000, text: '召喚成功時、子分トークンを2体出す。自分のほかのモンスターはATK+1000。',
    onSummon: { run: h => h.token(2) } },
  c802: { name: '巨神兵', race: '巨人', type: 'M', cost: 8, power: 11000, text: '自分のほかのモンスターが2体以上いないと攻撃できない。',
    canAtk: h => h.mine().length >= 3 },

  c803: { name: '吸血の女王', race: '吸血鬼', type: 'M', cost: 8, power: 6000, text: 'このカードが戦闘した時、相手のHPを1減らし、自分のHPを2回復する。',
    onBattle: { run: h => { h.dmg(1); h.heal(2); } } },

  // コスト9：単体でかなり強力
  c901: { name: '覇王竜', race: '竜', type: 'M', cost: 9, power: 8500, immune: true, text: 'このカード以外の効果を受けない。' },
  c902: { name: '死神', race: '死神', type: 'M', cost: 9, power: 7000, force: true, noBlk: true, text: '戦闘で強制勝利する。このカードではブロックできない。' },

  // コスト10：出せば強い
  c1001: { name: '終焉の王', race: '王', type: 'M', cost: 10, power: 8000, text: '召喚成功時、ほかのモンスターをすべて破壊する。',
    onSummon: { run: h => { for (const i of h.all()) if (i !== h.me) h.destroy(i); } } },
  b1002: { name: '天罰', type: 'B', cost: 10, text: '相手のモンスターをすべて破壊する。', ai: 'removal',
    play: { run: h => { for (const i of h.theirs()) h.destroy(i); } } },

  // トゥルーカード：ふつうに COST を払って召喚できる。または、デッキの上から T-COST の枚数を取って「トゥルー召喚」できる（コストは払わない）。
  // 取ったカードはこのカードの下に重なる。トゥルー召喚した時だけ lvT（Lv:T）のATKと効果になる。下のカードは、上のカードがフィールドを離れるとエンドゾーンへ。
  r01: { name: '真・竜騎士', race: '竜', type: 'R', cost: 9, tcost: 12, power: 6000, text: '', ai: 'actRemoval',
    lvT: { power: 7000, text: 'Lv:T（トゥルー召喚時）：ATK7000。起動(1ターンに1度)：下のカードを6枚エンドゾーンへ送り、相手のATK5000以下のモンスター1体を封印する。' },
    act: { when: h => h.card(h.me).tr && h.under().length >= 6, tgt: h => h.theirs().filter(i => h.pow(i) <= 5000), run: (h, t) => { for (let k = 0; k < 6; k++) h.detach(); h.seal(t); } } },

  // フィールドカード：コスト0。場に1枚だけ置け、効果はお互いに適用される。新しく出すと前のものはエンドゾーンへ。
  // （名前と効果は当時のカードのまま。fz が engine.js の中の効果の名前）
  f01: { name: '天空', type: 'F', cost: 0, fz: 'healTurn', text: 'お互い、自分のターンのリセットフェイズにHPが1回復する。' },
  f02: { name: '森の神秘', type: 'F', cost: 0, fz: 'cap15', text: 'お互い、リセットフェイズに戻るコストが15になる。' },
  f03: { name: '海の神秘', type: 'F', cost: 0, fz: 'hand7', text: 'お互い、ドローフェイズに手札が7枚になるようにドローする。' },
  f04: { name: '月夜の森', type: 'F', cost: 0, fz: 'lv2', text: '召喚に成功したモンスターは、すべてLv2になる。' },
  f05: { name: 'ふたつのソラ', type: 'F', cost: 0, fz: 'max3', text: 'お互い、フィールド上にモンスターを3枚までしか召喚できなくなる。' },
  f06: { name: '大自然', type: 'F', cost: 0, fz: 'no9', text: 'お互い、コスト9以上のカードを召喚できなくなる。' },
  f07: { name: '夜のお花畑', type: 'F', cost: 0, fz: 'plus1', text: 'コストを支払うすべてのカードの支払うコストが+1になる。' },
  f08: { name: '蒼の魔方陣', type: 'F', cost: 0, fz: 'brk5', text: 'ブレイクカードの使用コストが+5になる。' },
  f09: { name: '水玉', type: 'F', cost: 0, fz: 'brk1', text: 'お互い、1ターンに1度しかブレイクカードを発動できなくなる。' },
  f10: { name: '見捨てられた船', type: 'F', cost: 0, fz: 'sealAll', text: 'エンドゾーンへ送られるカードは、すべて封印される。' },
  f11: { name: '千の夜と百億の朝の国', type: 'F', cost: 0, fz: 'heal2', text: 'HPの回復量が2倍になる。' },

  // エクスカード：手札・フィールドのモンスターを合計コスト分エンドゾーンへ送って召喚
  x01: { name: '合体騎士', race: '戦士', type: 'X', ex: 12, power: 7000, text: '召喚成功時、カードを1枚引く。',
    onSummon: { run: h => h.draw(1) } },
  x02: { name: '融合竜', race: '竜', type: 'X', ex: 13, power: 10000, dbl: true, text: '直接攻撃のダメージが2になる。' },
  x03: { name: '群れの王', race: '小鬼', type: 'X', ex: 7, power: 4500, text: '召喚成功時、子分トークンを1体出す。',
    onSummon: { run: h => h.token(1) } },

  // リミットカード：エンドゾーンのエクスカードをオーバーコストの枚数だけ封印して召喚
  l01: { name: '限界神', race: '神', type: 'L', over: 2, power: 13000, immune: true, text: 'このカード以外の効果を受けない。召喚成功時、相手モンスター1体を破壊する。',
    onSummon: { tgt: h => h.theirs(), run: (h, t) => h.destroy(t) } },
  l02: { name: '封印を破る者', race: '魔法使い', type: 'L', over: 1, power: 8000, text: '召喚成功時、自分の封印ゾーンのカード1枚を手札に加える。(コスト10は不可)',
    onSummon: { tgt: h => no10(h, 'seal'), run: (h, t) => h.toHand(t) } },
};

/* モンスターの Lv2・Lv3 のATK（Lv1 は power）。元のカードと同じで、モンスターは全員 Lv1〜Lv3 を持つ。
   トゥルーは Lv1・Lv2・Lv:T なので Lv2 だけ。エクスは Lv3 固定、ジャッジメントは黒と白なのでここには書かない */
const LV_ATK = {
  tok: [1000, 1500], c101: [1500, 2000], c102: [500, 500],
  c201: [5000, 5000], c202: [3500, 4500], c204: [3000, 4000], c205: [1000, 1000],
  c301: [4000, 5000], c302: [2000, 2000],
  c401: [4500, 5500], c403: [5500, 6500],
  c501: [7000, 8500], c502: [6000, 7000],
  c601: [9000, 1000], c602: [8000, 10000],
  c701: [7500, 8500],
  c801: [8500, 9500], c802: [13000, 15000], c803: [7500, 9000],
  c901: [10500, 12500], c902: [8000, 9000], c1001: [11000, 14000],
  r01: [6500],
};
for (const [id, a] of Object.entries(LV_ATK)) a.forEach((n, k) => { const d = CARDS[id], v = 'lv' + (k + 2); d[v] = { ...d[v], power: n }; });

/* カードの絵： images/cards/ID.webp がある物を並べる。「横 縦」は切り取る位置（空なら中央・上寄り）。
   差し替える時は同じ名前で上書きするか、カードに img: '…' と直接書く */
const ART = {
  tok: '', c101: '50% 30%', c102: '30% 38%', b103: '50% 66%', b104: '50% 55%', b105: '',
  c201: '', c202: '', b203: '50% 40%', c204: '', c205: '',
  c301: '', c302: '50% 65%', b303: '50% 38%', b304: '50% 45%', b305: '50% 18%', b306: '50% 15%', b307: '50% 35%',
  c401: '40% 8%', b402: '50% 12%', c403: '55% 18%', c501: '50% 20%', c502: '45% 18%', b503: '50% 45%', j504: '50% 12%',
  c601: '65% 26%', c602: '50% 12%', b603: '50% 14%', c701: '45% 22%', b702: '55% 22%', b703: '50% 16%',
  c801: '50% 12%', c802: '45% 0%', c803: '55% 28%', c901: '75% 10%', c902: '55% 18%', c1001: '50% 8%', b1002: '50% 35%', r01: '65% 28%',
  x01: '50% 14%', x02: '50% 25%', x03: '50% 4%', l01: '50% 3%', l02: '55% 14%',
  f01: '50% 14%', f02: '50% 25%', f03: '50% 12%', f04: '50% 14%', f05: '50% 40%', f06: '50% 25%', f07: '50% 12%', f08: '55% 32%', f09: '50% 12%', f10: '50% 30%', f11: '50% 32%',
};
for (const [id, pos] of Object.entries(ART)) { const d = CARDS[id]; d.img ||= `images/cards/${id}.webp`; if (pos) d.imgPos ||= pos; }

const rep = o => Object.entries(o).flatMap(([id, n]) => Array(n).fill(id));
export const SAMPLE_DECKS = [
  { name: '群れとゾンビ', note: '軽いモンスターを並べ、ゾンビ兵をエンドゾーンから出す', cards: rep({ c101: 3, b103: 3, b104: 2, b105: 2, c201: 3, c202: 2, c204: 2, c205: 2, b203: 2, c301: 3, c302: 1, b303: 2, b305: 3, c401: 3, c501: 3, f04: 1, f09: 1, x03: 1, b304: 2, c701: 3, c601: 2, c502: 2 }) },
  { name: '封印と大型', note: '封印でしのいで重いカードを通す', cards: rep({ c302: 3, b303: 2, b304: 1, c401: 3, b402: 2, c403: 3, c501: 3, c502: 3, b503: 2, j504: 2, c601: 1, c602: 3, b603: 1, c701: 2, b702: 1, c801: 1, c803: 1, b1002: 1, f02: 1, f03: 1, r01: 1, x01: 1, x02: 1, l02: 1, b104: 1, c205: 3, b105: 2 }) },
  { name: 'エクスとリミット', note: '手札を重ねてエクスカードを出し、リミットカードにつなげる', cards: rep({ x01: 1, x02: 1, x03: 1, l01: 1, l02: 1, c101: 3, b103: 2, c201: 3, c205: 3, c302: 2, b303: 3, b304: 2, c401: 3, c403: 3, c501: 3, c502: 3, b503: 2, j504: 3, c602: 2, b603: 1, c701: 2, b703: 1, b1002: 1, f02: 1, f04: 1 }) },
];
/* カードの枠の画像（種類ごと）。例： M: 'images/frames/monster.png'　書いていない種類はCSSの枠のまま */
export const FRAMES = {};
export const TYPE_NAME = { M: 'モンスター', B: 'ブレイク', X: 'エクス', L: 'リミット', J: 'ジャッジメント', R: 'トゥルー', F: 'フィールド', T: 'トークン' };
