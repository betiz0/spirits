# Spec Delta

## ADDED Requirements

### Requirement: 前回レビュー結果の受け取り

スキルは、起動時の引数に `@<file>` があり、それが前回のレビュー結果だと確認できたとき、前回のレビュー結果として使い、レビューを始めなければならない。(MUST)
`@<file>` は、ホストが本文を展開して渡した場合と、スキルがパスからファイルを読んだ場合の両方を受け入れる。(MUST)
展開済みの本文を受け取ったときも、入力から元のパスを特定し、それが対象 change のディレクトリ内の読み取り可能な通常ファイルであることを確認できた場合に限り、前回のレビュー結果として扱わなければならない。(MUST) 元のパスが特定できない、対象 change の外にある、不在、通常ファイルでない、読めないときは、前回の結果が無いものとして扱う。(MUST)
`@<file>` が無いときは、前回の結果は無いものとする。(MUST)

#### Scenario: 前回ファイルをパスで読む
- **GIVEN** `/skill:sprt-opsx-review-change add-sample @openspec/changes/add-sample/review1.md` で起動した
- **WHEN** レビューを始める
- **THEN** `review1.md` を前回のレビュー結果として使い、`review1.md` が指す change のディレクトリの中だけを読む

#### Scenario: 展開済み本文でも元のパスを確認できれば前回結果にする
- **GIVEN** ホストが `@openspec/changes/add-sample/review1.md` を展開して本文を渡し、入力から元のパスが特定できる
- **WHEN** レビューを始める
- **THEN** その本文を前回のレビュー結果として使う

#### Scenario: 出所を確認できない本文は前回結果にしない
- **GIVEN** `@<file>` の本文だけが渡され、元のパスが特定できない。または特定できたパスが対象 change の外・不在・通常ファイルでない・読めない
- **WHEN** レビューを始める
- **THEN** その本文は前回のレビュー結果として使われず、前回結果が無いものとして扱われる

#### Scenario: change dir 外のファイルは前回結果にしない
- **GIVEN** `@<file>` が対象 change のディレクトリの外を指す
- **WHEN** レビューを始める
- **THEN** そのファイルは前回のレビュー結果として使われず、前回結果が無いものとして扱われる

#### Scenario: 引数が無ければ前回結果は無い
- **GIVEN** `/skill:sprt-opsx-review-change add-sample` で起動した
- **WHEN** レビューを始める
- **THEN** 前回のレビュー結果は無いものとして扱われる

### Requirement: 前回指摘の確認

前回のレビュー結果があるとき、スキルは前回の各 R-n を `解消` / `一部解消` / `未解消` のいずれかの確認結果で確認し、すべてを次のとおり置かなければならない。(MUST)
- すべての R-n: レポートの `## Previous Findings` 節に、ID・1 行の要約・確認結果 (`解消` / `一部解消` / `未解消`) を載せる。(MUST)
- `一部解消` または `未解消` の R-n: 同じ R-n を今回の `## Findings` にも載せ直す。重大度・Ruling (`- Ruling:`)・修正方向・必要な Q は前回の値を維持する。(MUST)
前回の R-n と今回の指摘が同じ欠陥なら、新たな R-n を立ててはならない。(MUST NOT) 未解消のまま同じ ID で `## Findings` に残す。
前回のレビュー結果が無いとき、`## Previous Findings` 節を置いてはならない。(MUST NOT)

#### Scenario: 前回の指摘と確認結果が Previous Findings に載る
- **GIVEN** 前回のレビュー結果の `## Findings` に R-1 と R-2 があり、R-1 は解消し R-2 は未解消のままだった
- **WHEN** 今回のレビューで前回指摘を確認する
- **THEN** `## Previous Findings` に R-1 (`解消`) と R-2 (`未解消`) が、それぞれ ID・1 行の要約とともに載る

#### Scenario: 未解消の指摘は Previous Findings と Findings の両方に載る
- **GIVEN** `## Previous Findings` に `未解消` の R-2 が載っている
- **WHEN** 今回の指摘を書く
- **THEN** `## Findings` にも R-2 が載り、前回の重大度・Ruling・修正方向・必要な Q が維持される

#### Scenario: 前回が無ければ節を置かない
- **GIVEN** 引数に前回のレビュー結果が無い
- **WHEN** レポートを書く
- **THEN** `## Previous Findings` 節は置かれない

#### Scenario: 同じ欠陥を新しい R-n にしない
- **GIVEN** 前回の R-1 の欠陥が今回も残っている
- **WHEN** 今回の指摘を書く
- **THEN** 新しい R-n を立てず、`## Previous Findings` に R-1 (`未解消`) を載せ、`## Findings` にも R-1 を未解消のまま、前回の重大度・Ruling・修正方向・必要な Q を維持して載る

#### Scenario: 未解消の Blocker は 3 回目の判定から消えない
- **GIVEN** review1 で R-1 が Blocker として出て、review2 でも未解消のままだった
- **WHEN** review2 の結果を前回ファイルとして review3 を実行する
- **THEN** review3 の `## Previous Findings` に R-1 (Blocker・`未解消`) が載り、`## Findings` にも同じ ID が Blocker として残る

### Requirement: 前回結果の有無でレビューを 2 相に分ける

前回のレビュー結果があるとき、Phase 2 の調査対象は、前回の各 R-n の解消確認、変更の成果物、および `openspec validate "<name>" --strict` に限定する。(SHALL) 対象外を新たに調査してはならない。(MUST NOT)
前回のレビュー結果が無いときは Phase 1 として、A1〜F6 の全体と変更の全ファイルを審査する。(MUST)
Phase 2 でも、その調査過程で判明した欠陥は Phase 1 と同じ重大度規則と停止条件で分類する。(MUST) 新しい要求やまれな構成の反例だけを `## Findings Not Counted` の次の候補として残し、判明した欠陥 (Blocker を含む) を同欄に入れて判定から外してはならない。(MUST NOT)

#### Scenario: 前回結果があれば Phase 2
- **GIVEN** `@<file>` で前回のレビュー結果を渡された
- **WHEN** レビューを実行する
- **THEN** 前回の指摘の解消確認と変更の成果物と `openspec validate "<name>" --strict` だけを調査し、対象外の新しい要求は `## Findings Not Counted` に載る

#### Scenario: 前回結果がなければ Phase 1
- **GIVEN** 前回のレビュー結果が無い最初のレビュー
- **WHEN** レビューを実行する
- **THEN** A1〜F6 の全体と変更の全ファイルが審査される

#### Scenario: 変更の成果物は前回 report より新しい計画成果物
- **GIVEN** change dir の計画成果物 (`proposal.md`・`design.md`・`tasks.md`・`specs/` 配下の全ファイル) と前回の `reviewN.md` の mtime が分単位で比較できる
- **WHEN** Phase 2 が変更の成果物を選ぶ
- **THEN** 前回の `reviewN.md` より mtime が新しい計画成果物だけを対象とし、`review.html` と `reviewN.md` は生成物なので含めない

#### Scenario: 時刻を比較できないときは全計画成果物
- **GIVEN** 前回の `reviewN.md` と計画成果物の mtime が同じ分で順序を決められない、または比較できない
- **WHEN** Phase 2 が変更の成果物を選ぶ
- **THEN** 生成物を除く全計画成果物を対象とする

#### Scenario: 確認過程で判明した Blocker は判定に数える
- **GIVEN** Phase 2 で前回指摘を確認しているあいだに、前回の R-n と無関係な Blocker が見つかった
- **WHEN** 指摘を分類する
- **THEN** その Blocker は `## Findings Not Counted` に載せず `## Findings` に Blocker として載り、`/opsx-apply` の停止条件になる

## MODIFIED Requirements

### Requirement: レビューレポートの出力
スキルは、レビュー結果をレポートとして出力しなければならない。(SHALL)
レポートには、`## Collection Log`、`## validate Result`、`## Seams`、`## Findings`（重大度・観点コード・`- Ruling:`）、`## Findings Not Counted`、`## User Decisions`、`## Viewpoint Check`、`## Summary` を含めなければならない。(MUST)
前回のレビュー結果があるときは、`## Previous Findings` も含めなければならない。(MUST)
`## Findings Not Counted` の節は常備し、該当が無い場合はその旨を書く。(MUST)
各指摘を `- Ruling: mechanical` または `- Ruling: needs decision` のいずれかに区分しなければならない。(MUST)
`needs decision` の指摘では、レビュアーが方向を選ばず、`- Options:` を提示しなければならない。(MUST)

#### Scenario: レポートの出力
- **WHEN** スキルがレビューを完了する
- **THEN** `## Collection Log`・`## validate Result`・`## Seams`・`## Findings`・`## Summary` を含むレポートが出力される

#### Scenario: 判定に数えない指摘の節
- **WHEN** 範囲外の要求とまれな構成の反例がそれぞれ 1 件以上ある
- **THEN** レポートの `## Findings Not Counted` に、`Next candidates` と `Rare composition` を分けて載せ、`## Summary` の Blocker の一覧には載らない

#### Scenario: 該当が無いことも書く
- **WHEN** `Findings Not Counted` が 0 件である
- **THEN** その節に該当が無い旨が書かれる