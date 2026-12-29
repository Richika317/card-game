/* あやふやなルールの「とりあえずの決め」をここに集める。
   遊んでみて違ったら、ここの値を変えるだけで動きが変わる。 */
export const RULES = {
  hp: 10,              // 初期HitPoint（これより上には回復しない）
  cost: 10,            // リセットフェイズに戻るコスト
  hand: 5,             // ドローフェイズにこの枚数まで引く
  fieldMax: 5,         // モンスターゾーンの枚数
  deckMin: 40, deckMax: 60,
  resetBothCosts: false,   // true: リセットフェイズにお互いのコストが10になる / false: ターンの人だけ
  firstTurnAttack: false,  // 先攻1ターン目に攻撃できるか
  summonSick: false,       // true: 召喚したターンは攻撃できない
  blocksPerTurn: 1,        // 1体のモンスターが1ターンにブロックできる回数
  exFromField: false,      // エクス召喚の素材にフィールドのモンスターも使えるか（false: 手札のモンスターだけ）
  tokenPower: 500,
};
