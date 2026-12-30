# カードゲーム(仮)

ブラウザで遊べる、2人対戦のカードゲームの試作版です。昔遊んでいたルールメモ（`docs/rules-memo.txt`）をもとにしています。

- CPUと対戦できます
- 部屋番号（4けた）を伝えて、友だちとオンラインで対戦できます
- デッキを作って保存できます（そのブラウザの中に保存）

## 遊ぶには

GitHub Pages で公開すると、そのままURLで遊べます（Settings → Pages → Branch を `main` / `/ (root)` に）。
ビルドは要りません。ファイルを置くだけです。

手元で動かすときは、このフォルダで `python3 -m http.server 8000` を実行して `http://localhost:8000/` を開きます
（`index.html` を直接ダブルクリックしても動きません）。

## 画面の向き

いつも横画面です。スマホを縦に持っていても、画面全体を90度回して横長に表示します（`js/app.js` の `fit()` と `css/style.css` の `html.rot`）。

## ファイル

| ファイル | 中身 |
|---|---|
| `index.html` | ページ本体 |
| `js/cards.js` | **カードの定義**。名前・コスト・ATK・効果・サンプルデッキ。カードを足す・直すのはここ |
| `js/rules.js` | **あやふやなルールの決め**。数字や true/false を変えると動きが変わる |
| `js/engine.js` | ルールの処理（フェイズ、召喚、戦闘、あと出し先処理など） |
| `js/ai.js` | CPUの考え |
| `js/app.js` | 画面と、対戦の進め方（CPU戦／部屋を作る／部屋に入る） |
| `js/net.js` | 通信 |
| `js/sound.js` | 効果音（ファイルを使わずその場で合成。本物の音に差し替える口もある） |
| `css/ui.css` | 画面の見た目（ホーム・対戦・デッキ作り） |
| `css/style.css` | カードの見た目と土台 |
| `images/ui/` | 盤面の床・額縁・ボタン・カードの裏。床は `tools/make_floor.py` で作り直せる |
| `images/` | カードの絵と枠の画像の置き場（入れ方は `images/README.md`） |
| `config.js` | オンライン対戦の通信先（Firebase） |
| `docs/rules-memo.txt` | もとのルールメモ（原文） |
| `docs/card-spec.md` | 当時のカードから読み取った、カードの種類と仕様 |
| `docs/original-cards.md` | 当時のカードの効果一覧（新しいカードを考えるための参考） |
| `docs/open-questions.md` | メモだけでは決まらなかったことと、いまの仮の決め |
| `test/` | 動作確認（`node test/sim.mjs` で数百試合を自動で回す） |

## オンライン対戦のしくみ

部屋を作った人（ホスト）のブラウザがルールを計算し、相手（ゲスト）には「見てよい情報」だけを送ります。
通信は Firebase Realtime Database を使っています。**いまは「ローグ・アセント オンライン」と同じFirebaseプロジェクトを借りていて**、
`live/cg_<部屋番号>/` の下だけを使います。専用のプロジェクトに分けるときは `config.js` を差し替えてください。

- ホストが画面を閉じると、その対戦は終わります（途中からの再開はまだありません）
- URLの最後に `?local` を付けると通信なしになり、同じブラウザの別タブ同士で対戦できます（動作確認用）

## カードを足すには

`js/cards.js` に1つ書き足すだけです。例：

```js
c503: { name: '新しいカード', type: 'M', cost: 5, power: 5000, text: '召喚成功時、カードを1枚引く。',
  onSummon: { run: h => h.draw(1) } },
```

使える効果の部品（`h.destroy` `h.bounce` `h.seal` `h.token` など）は `js/cards.js` の先頭に書いてあります。
足したあとは `node test/sim.mjs` を回すと、止まったり壊れたりしないか確かめられます。

## 使っているもの

- Firebase JavaScript SDK（`vendor/`、Apache License 2.0）
- Dela Gothic One（数字の書体、`fonts/`、SIL Open Font License）
- Cinzel、Shippori Mincho B1（カードの書体、Google Fonts から読みこみ、SIL Open Font License）

## 対戦の操作

- 手札のカード：盤へドラッグすると使う。押すと左に大きく出て、カードの上に「召喚」「発動」などが出る
- モンスター：相手のモンスターかHPへドラッグすると攻撃する。押して「攻撃」を選んでもよい
- 右の丸いボタン：次へ進む（アタックフェイズ・ターン終了・何もしない など、いま起きることが書いてある）
- 長押し（PCはマウスを乗せる）：カードの詳細
- PCのキー：スペース＝丸いボタン、Esc＝やめる
