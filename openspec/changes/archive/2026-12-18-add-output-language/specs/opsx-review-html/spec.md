# Spec Delta

## MODIFIED Requirements

### Requirement: 判断事項の質問形式

レビュー結果 HTML は、`## User Decisions` 節から各 Q-n について、`- Question:`、選択肢のラジオボタン、`- Facts:`、`- Recommendation:` を提示する。(MUST) 引用やほかの節の同じ形の見出しは Q にしない。
選択肢が取れない Q には「自分の案」の自由入力欄だけを出し、最初から使えるようにする。ページ全体を失敗としない。(MUST NOT)
選択肢がある Q では、最後のラジオボタンに「自分の案」を置き、選んだときだけ自由入力欄を使えるようにする。(MUST)
各 Q に「補足」の自由入力欄を 1 つ付ける。(MUST)
推奨は表示するだけで、初期選択にしてはならない。(MUST NOT)
`- Ruling: mechanical` の指摘 (R-n) は一覧で表示し、`- Ruling: needs decision` の R-n は一覧に出してはならない。(MUST)
Q-n の後に、Q に属さない「全体への指示」の自由入力欄を 1 つ置く。(MUST)
全文は参照用に下部へ出す。(MUST)

#### Scenario: 選択肢の付いた Q がラジオで出る
- **GIVEN** 選択肢の付いた Q を 2 つ含むレビュー結果のフィクスチャから `review.html` を生成した
- **WHEN** ページを読む
- **THEN** Q ごとに `- Question:`・番号付きの選択肢のラジオ・`- Facts:`・`- Recommendation:`・「自分の案」と「補足」の欄があり、いずれも選択されていない

#### Scenario: 選択肢が無い Q は自分の案だけ
- **GIVEN** 選択肢の無い Q を含むレビュー結果のフィクスチャから `review.html` を生成した
- **WHEN** ページを読む
- **THEN** その Q には「自分の案」の自由入力欄があり、有効化のための操作は要らず、ラジオボタンは無く、他の Q とページ全体はいつもどおり出ている

#### Scenario: 機械的な R-n の一覧
- **GIVEN** `- Ruling: mechanical` の R と `- Ruling: needs decision` の R が混在するレビュー結果から `review.html` を生成した
- **WHEN** ページを読む
- **THEN** `mechanical` の R-n だけの一覧があり、推奨の選択肢は選ばれていない
