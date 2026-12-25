# opsx-review-report Specification

## Purpose

実装前レビュー (`sprt-opsx-review-change`) の結果を `reviewN.md` として 1 から連番で change のディレクトリに残し、次回のレビューが前回の指摘を読めるようにする。

## ADDED Requirements

### Requirement: レビュー結果 Markdown の作成

システムは、`sprt-opsx-review-change` ステップの run が中断でもエラーでもなく正常に終わったとき、`review.html` と同じ境界で対象 change のディレクトリへ `reviewN.md` を 1 回書かなければならない。(MUST)
`reviewN.md` の本文は、その run の最終回答 (レビュー結果) から作らなければならない。(MUST)
`reviewN.md` の書き込みは、`review.html` の通知を増やさない。(MUST NOT)
`reviewN.md` の読み書きの失敗は run を失敗させてはならない。(MUST NOT)

#### Scenario: レビューの run の後に Markdown が出る
- **GIVEN** `sprt-opsx-review-change` の run がレビュー結果を返して正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** 対象 change のディレクトリに `reviewN.md` が書かれ、`review.html` の通知は増えない

#### Scenario: 中断した run では Markdown を作らない
- **GIVEN** レビューの run が Escape で中断された
- **WHEN** その run が終わる
- **THEN** `reviewN.md` は書かれない

#### Scenario: 書き込みに失敗しても run は成功する
- **GIVEN** 対象ディレクトリに `reviewN.md` を書けない
- **WHEN** 正常に終わったレビューの後に書き込む
- **THEN** 書き込みは行われず、run は成功して終わる

### Requirement: レビュー結果 Markdown は連番で残る

システムは、既存の `reviewN.md` の最大の N を読んで、その 1 大きい N の `reviewN.md` を書かなければならない。(MUST)
既存が無いときは 1 を使う。(MUST)
既存の `reviewN.md` を上書きまたは削除してはならない。(MUST NOT)
連番に穴があっても、最大値の 1 大きい N を使う。(MUST)

#### Scenario: 最初の review は review1.md
- **GIVEN** 対象 change に `reviewN.md` が無い
- **WHEN** レビューが正常に終わる
- **THEN** `review1.md` が書かれる

#### Scenario: 2 回目の review は review2.md
- **GIVEN** 対象 change に `review1.md` がある
- **WHEN** もう一度レビューが正常に終わる
- **THEN** `review1.md` は変わらず、`review2.md` が書かれる

#### Scenario: 穴があっても最大値の次を使う
- **GIVEN** `review1.md` と `review3.md` がある
- **WHEN** レビューが正常に終わる
- **THEN** 書かれるのは `review4.md` で、`review2.md` は作られない

### Requirement: レビュー結果 Markdown の対象の一致

システムは、レビューを開いた入力 `/skill:sprt-opsx-review-change <change>` の第 1 引数の change 名を `openspec` CLI が返すディレクトリを対象として `reviewN.md` を書かなければならない。(MUST)
CLI の答えを run をまたいで保持してはならない。(MUST NOT)
第 1 引数が無いとき、`--store` が付いた入力のとき、および CLI がその change 名を解決できないときには、何も書いてはならない。(MUST NOT)
書き込みと読み取りは CLI が返したディレクトリの内側に限る。最終シンボリックリンクを追って外側のファイルを読んだり書いたりしてはならない。(MUST NOT)
対話端末以外で動いているときには、書いてはならない。(MUST NOT)

#### Scenario: 名前が無いときは書かない
- **GIVEN** 引数の無い `/skill:sprt-opsx-review-change` で開いた run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** `reviewN.md` は書かれない

#### Scenario: --store 付きの入力では書かない
- **GIVEN** `/skill:sprt-opsx-review-change add-sample --store other-repo` で開いた run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** どのディレクトリにも `reviewN.md` は書かれない

#### Scenario: 書き込み先がシンボリックリンクなら書かない
- **GIVEN** 対象のディレクトリに `reviewN.md` としてシンボリックリンクがあり、別のファイルを指している
- **WHEN** 正常に終わったレビューの後に書き込む
- **THEN** リンク先は変わらず、run は成功して終わる