# Spec Delta

## MODIFIED Requirements

### Requirement: レビュー結果 HTML の作成

システムは、`sprt-opsx-review-change` ステップの run が中断でもエラーでもなく、自動的に続く処理 (リトライ・compaction・入力の続き) も無いと確定した後に限り、対象 change のディレクトリへ `review.html` を 1 回書かなければならない。(MUST)
HTML の本文は、その run の最終回答 (レビュー結果) から作らなければならない。(MUST)
run の途中の境界 (settle 前) だけでは書いてはならない。(MUST NOT)
同じ名前で毎回上書きし、書いたときにはそのパスを 1 回だけ通知し、配信できているときはその同じ通知に URL を含めなければならない。(MUST)
配信できていないときは、その URL を含めてはならない。(MUST NOT) 書き込みが待ち受けを起こすことはない (「レビュー結果 HTML は配信を起こさない」)。

#### Scenario: レビューの run の後に HTML が出る
- **GIVEN** `sprt-opsx-review-change` の run が選択肢の付いた Q を 2 つ以上含むレビュー結果を返して正常に終わり、意図編集 HTML の書き込みが既に待ち受けを起こしている
- **WHEN** その run の終わりが確定する
- **THEN** 対象 change のディレクトリに `review.html` が書かれ、そのパスと配信 URL を載せた通知が 1 回出る

#### Scenario: 配信していなければパスだけの通知が出る
- **GIVEN** まだ待ち受けが起きていないセッションで正常なレビューが終わった
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれ、通知は待ち受けを増やさず URL を含まない

#### Scenario: 中断した run では HTML を作らない
- **GIVEN** `sprt-opsx-review-change` の run が Escape で中断された
- **WHEN** その run が終わる
- **THEN** `review.html` は書かれない

#### Scenario: エラーで終わった run では HTML を作らない
- **GIVEN** `sprt-opsx-review-change` の run がエラーで終わった
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれない

#### Scenario: settle の前の境界だけでは書かない
- **GIVEN** レビューの run が正常な終わり方に見え、settle の前の境界だけを通過した
- **WHEN** まだ run の確定の通知が来ていない
- **THEN** `review.html` は書かれていない

#### Scenario: 同じ名前で上書きされる
- **GIVEN** 同じ change で既に `review.html` がある
- **WHEN** もう一度レビューが走ってその run が正常に終わる
- **THEN** 同じ `review.html` が新しいレビュー結果の内容で上書きされ、`review.html` が連番になることはない

### Requirement: レビュー結果 HTML の対象の一致

システムは、レビューを開いた入力 `/skill:sprt-opsx-review-change <change>` の第 1 引数の change 名を `openspec` CLI が返すディレクトリを対象として `review.html` を書かなければならない。(MUST)
CLI の答えを run をまたいで保持してはならない。(MUST NOT)
第 1 引数が無いとき、`--store` が付いたとき、および CLI がその change 名を解決できないときには、何も書かず、その旨を 1 回通知しなければならない。(MUST)
`@file` と instruction が続く入力では書く。(MUST)
書き込みと読み取りは CLI が返したディレクトリの内側に限る。最終シンボリックリンクを追って外側のファイルを読んだり書いたりしてはならない。(MUST NOT)
対話端末以外で動いているときには、書いてはならない。(MUST NOT)
この層の読み書きの失敗は run を失敗させてはならない。(MUST NOT)

#### Scenario: 第 1 引数の change のディレクトリに書く
- **GIVEN** `/skill:sprt-opsx-review-change add-sample` が開いた run が正常に終わり、CLI が `add-sample` のディレクトリを返す
- **WHEN** その run の終わりが確定する
- **THEN** そのディレクトリに `review.html` が書かれる

#### Scenario: 名前が無いときは書かず通知する
- **GIVEN** 引数の無い `/skill:sprt-opsx-review-change` で開いた run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれず、対象が決まらない旨の通知が 1 回出る

#### Scenario: 解決できない change は書かず通知する
- **GIVEN** 第 1 引数の change 名を CLI が解決できない (不在、CLI 不在、非 0 終了、timeout)
- **WHEN** その run の終わりが確定する
- **THEN** `review.html` は書かれず、その旨が 1 回通知され、run は成功して終わる

#### Scenario: @file と instruction が続く入力では書く
- **GIVEN** `/skill:sprt-opsx-review-change add-sample @openspec/changes/add-sample/review1.md 指摘解消の確認` で開いた run が正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** 対象 change のディレクトリに `review.html` が書かれる

#### Scenario: 第 1 引数の後ろにほかの引数があれば書かず通知する
- **GIVEN** `/skill:sprt-opsx-review-change add-sample --store other-repo` のように、第 1 引数の後ろに保存対象外の `--store` 指定が続く入力でレビューが開かれた ("ほかの引数" は `@file` と instruction ではなく `--store` を指す)
- **WHEN** その run の終わりが確定する
- **THEN** どのディレクトリにも `review.html` は書かれず、対象が決まらない旨の通知が 1 回出る

#### Scenario: 対話端末以外では書かない
- **GIVEN** セッションが RPC、print、または json モードで動いている
- **WHEN** 対象が決まるレビューの run の終わりが確定する
- **THEN** `review.html` は書かれない

#### Scenario: 書き込み先がシンボリックリンクなら書かない
- **GIVEN** 対象のディレクトリに `review.html` としてシンボリックリンクがあり、別のファイル (`intent.md` など) を指している
- **WHEN** 正常に終わったレビューの後に HTML を書く
- **THEN** リンク先は変わらず、`review.html` も新しい内容で置き換わらず、run は成功して終わる