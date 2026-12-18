# opsx-review-digest Specification

## Purpose

実装前レビュー (`sprt-opsx-review-change`) の run が TUI で正常に終わったとき、最終回答の後ろに、レビュー報告の本文から機械的に抜き出した要点ブロックを 1 回描く。人間が run の終わりに読む部分を 2500 文字以内に保ち、最終回答と review.html の全文はそのまま残す。

## Requirements

### Requirement: 正常終了したレビュー run の終端に要点ブロックを出す
システムは、`sprt-opsx-review-change` ステップの run が中断でもエラーでもなく正常に終わったとき、その run の最終回答の後ろに、モデルのコンテキストに入らない session entry として要点ブロックを 1 回描かなければならない。(SHALL) 最終回答 (レビュー報告全文) はそのまま残す。(MUST NOT 削除) ただしその最終回答が総評の節と指摘の節を持つ場合に限り、change 名が決まらず `review.html` を書かない run でも要点ブロックは出す。(SHALL) 中断された run とエラーで終わった run では描かない。(MUST NOT) TUI 以外のモードでは entry を追加しない。(MUST NOT) 同じ run に高々 1 本とする。(SHALL) この表示に設定項目・コマンド・新しい外部依存を用いない。(MUST NOT)

#### Scenario: 正常終了で要点が出る
- **GIVEN** TUI で `sprt-opsx-review-change` の run が最終回答を返して正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** 最終回答の後ろに要点ブロックが 1 回描かれる

#### Scenario: review.html を書かない run でも出る
- **GIVEN** 第 1 引数の無い (または第 1 引数の後ろに store 指定が続く) `/skill:sprt-opsx-review-change` で開いた run が、総評の節と指摘の節を持つ報告を返して正常に終わり、`review.html` は書かれず対象が決まらない旨の通知だけが出ている
- **WHEN** その run の終わりが確定する
- **THEN** 要点ブロックは描かれる

#### Scenario: 中断とエラーでは出ない
- **GIVEN** レビューの run が Escape で中断された、またはエラーで終わった
- **WHEN** その run の終わりが確定する
- **THEN** 要点ブロックは描かれない

#### Scenario: TUI 以外では entry が増えない
- **GIVEN** RPC、print、または json のセッションでレビューの run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** 要点ブロックの session entry は追加されず、各モードの出力は表示の導入前と同じである

#### Scenario: 要点はモデルのコンテキストに入らない
- **GIVEN** 要点ブロックが描画されたレビューがある
- **WHEN** 次の run の最初のリクエストがモデルに届く
- **THEN** そのリクエストの会話に要点の本文は現れない

#### Scenario: 会話を再開すると記録から描画される
- **GIVEN** 要点ブロックが描かれたセッションがある
- **WHEN** そのセッションを resume する、または `/reload` する
- **THEN** ホストが再開時に描画する対象に残っている要点ブロックは、セッションの記録から同じ内容で描画される (圧縮で描画対象から落ちた entry は復活しない)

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
