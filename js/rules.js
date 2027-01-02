/* あやふやなルールの「とりあえずの決め」をここに集める。
   遊んでみて違ったら、ここの値を変えるだけで動きが変わる。 */
export const RULES = {
  hp: 20,              // 初期HP（これより上には回復しない）
  cost: 10,            // リセットフェイズに戻るコスト
  endRecover: true,    // ターンが終わるたびに、お互いのコストを回復する（そのコストで相手のターンにブレイクなどを使う。作者に確認済み）
  hand: 5,             // ドローフェイズにこの枚数まで引く
  fieldMax: 5,         // モンスターゾーンの枚数
  deckMin: 40, deckMax: 60,
  resetBothCosts: false,   // true: リセットフェイズにお互いのコストが10になる / false: ターンの人だけ
  attackPhase: false,      // false: アタックフェイズは無い。自分のターン中なら、召喚や効果の合間にいつでも攻撃できる（作者に確認済み） / true: メイン→アタック→メイン2 の順に進む
  firstTurnAttack: false,  // 先攻1ターン目に攻撃できるか
  summonSick: false,       // true: 召喚したターンは攻撃できない
  blocksPerTurn: 1,        // 1体のモンスターが1ターンにブロックできる回数
  exFromField: true,       // エクス召喚の素材にフィールドのモンスターも使えるか（false: 手札のモンスターだけ）
  trueUnder: true,         // トゥルー召喚でデッキの上から取った T-COST 枚を、カードの下に重ねるか（false: エンドゾーンへ捨てる）
  lvOnWin: true,           // 戦闘に勝った（相手だけが倒れた）モンスターは、Lvが1上がる。攻撃した側もブロックした側も同じ
  tokenPower: 500,
};
