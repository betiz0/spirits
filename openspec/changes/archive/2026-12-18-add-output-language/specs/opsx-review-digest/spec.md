# Spec Delta

## MODIFIED Requirements

### Requirement: レビュー要点の内容と順序
システムは、レビュー要点をその run の最終回答から機械的に抜き出して作らなければならない。(SHALL) モデルに要約を書かせてはならない。(MUST NOT) 要点は次の順に持つ。(SHALL) `## Summary`、`## User Decisions` の Q (問いと選択肢。省略しない)、`## Findings` の 1 件 1 行 (ID・重大度・`- Problem:` の 1 文)。`## Summary` の節または `## Findings` の節が見つからない最終回答では、要点ブロックを描いてはならない。(MUST NOT) 統合しない要点では、要約 (`- Problem:` の文) を取り出せない指摘は ID だけの行として残し、黙って落としてはならない。(MUST NOT)

#### Scenario: 総評と Q と 1 行の指摘が順番に出る
- **GIVEN** `## Summary`・`## User Decisions` の Q (選択肢付き)・複数 R を含むレビュー報告
- **WHEN** 要点を作る
- **THEN** `## Summary`、Q の問いと全選択肢、R の 1 件 1 行 (ID・重大度・`- Problem:` の 1 文)がこの順で出る

#### Scenario: 節が見つからなければブロックを出さない
- **GIVEN** `## Summary` または `## Findings` を持たない最終回答でレビュー run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** 要点ブロックは描かれず、run は今までどおり終わり、`review.html` の規則も変わらない

#### Scenario: 問題の文が取れない指摘は ID だけ
- **GIVEN** `- Problem:` を持たない R を含むレビュー報告から作った要点が 2500 文字以内である
- **WHEN** 要点を作る
- **THEN** その R は ID だけの行として出る (重大度も書かない)

### Requirement: レビュー要点の 2500 文字予算
システムは、折り畳み時に見せるレビュー要点の本文を 2500 文字以下にしなければならない。(SHALL) 測るのはその要点本文のみとし、ブロックの見出しと change 名は数えない。(SHALL) 超えるとき、`- Problem:` を持たないものを含み Major と Minor と分かる指摘すべてを、同一形式の件数と ID の 1 行へまとめる。(SHALL) `## Summary`・Q・Blocker は統合で省かない。(MUST NOT) 統合しても超える場合は切らずに出す。(MUST NOT 省略)

#### Scenario: Major と Minor が統合される
- **GIVEN** 1 件 1 行の指摘が多いレビュー報告 (Blocker・Major・Minor を含み、`- Problem:` を持たない Major も含む) から作った要点が 2500 文字を超える
- **WHEN** 要点を仕上げる
- **THEN** Major と Minor が件数と ID の行へまとまり (`- Problem:` を持たない Major もその ID で含まれる)、Blocker の行・`## Summary`・Q は残り、すべての指摘の ID が出ている

#### Scenario: 統合しても超える場合は切らない
- **GIVEN** Blocker と Q だけで 2500 文字を超えるレビュー報告
- **WHEN** 要点を仕上げる
- **THEN** 切らずにそのまま出す

#### Scenario: 予算内の要点はそのまま
- **GIVEN** 18 件の指摘と 1 件の Q (add-openspec-bootstrap の review.html に載るレビュー結果を写したフィクスチャ) から作った要点が 2500 文字以内に収まる
- **WHEN** 画面に出る要点を読む
- **THEN** 統合行は無く、すべての ID と Q の選択肢が出る
