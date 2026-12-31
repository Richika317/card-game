/* あやふやなルールの「とりあえずの決め」をここに集める。
   遊んでみて違ったら、ここの値を変えるだけで動きが変わる。 */
export const RULES = {
  hp: 10,              // 初期HP（これより上には回復しない）
  cost: 10,            // リセットフェイズに戻るコスト
  hand: 5,             // ドローフェイズにこの枚数まで引く
  fieldMax: 5,         // モンスターゾーンの枚数
  deckMin: 40, deckMax: 60,
  resetBothCosts: false,   // true: リセットフェイズにお互いのコストが10になる / false: ターンの人だけ
  firstTurnAttack: false,  // 先攻1ターン目に攻撃できるか
  summonSick: false,       // true: 召喚したターンは攻撃できない
  blocksPerTurn: 1,        // 1体のモンスターが1ターンにブロックできる回数
  exFromField: true,       // エクス召喚の素材にフィールドのモンスターも使えるか（false: 手札のモンスターだけ）
  trueUnder: true,         // トゥルー召喚でデッキの上から取った T-COST 枚を、カードの下に重ねるか（false: エンドゾーンへ捨てる）
  lvOnKill: true,          // 相手のモンスターに攻撃して撃破した（自分は残った）モンスターは、Lvが1上がる
  tokenPower: 500,
};
