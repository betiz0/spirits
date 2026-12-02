# opsx-intent Specification

## Purpose

propose の前に依頼の意図を短い文書へ固定し、propose・レビュー・深い検証が、使うモデルにかかわらず同じ範囲の基準を持てるようにする。意図は対象 change の `intent.md` に置き、archive まで change と一緒に残す。

## Requirements

### Requirement: 意図ファイルの置き場

システムは、意図を対象 change のディレクトリの `intent.md` にだけ置かなければならない。(MUST)
意図の手順は change を作らず、change のディレクトリが無い場合は何も書かずに理由を報告しなければならない。(MUST)
`intent.md` は archive で change と一緒に移らなければならない。(MUST)
意図を書くのは、その run で propose が新しく作った change だけとする。(MUST)
既存の change と `/skill:sprt-opsx-intent` の手動起動では、`intent.md` を読むだけで書いてはならない。(MUST NOT)
既存の `intent.md` を書き換えてはならない。(MUST NOT)

#### Scenario: 新しい change の意図ファイル
- **GIVEN** propose が `add-foo` の change を作成した
- **WHEN** 意図の手順を実行する
- **THEN** `openspec/changes/add-foo/intent.md` が存在し、`openspec/changes/add-foo/.openspec.yaml` は propose が作ったままである

#### Scenario: archive の後も残る
- **GIVEN** `openspec/changes/add-foo/intent.md` がある
- **WHEN** その change を archive する
- **THEN** `openspec/changes/archive/<日付>-add-foo/intent.md` が存在する

#### Scenario: change が無ければ書かない
- **GIVEN** `openspec/changes/add-foo/` が無い
- **WHEN** `add-foo` の意図の手順を実行する
- **THEN** `intent.md` も change のディレクトリも作られず、理由が報告される

#### Scenario: 既存の意図ファイルは書き換えない
- **GIVEN** `openspec/changes/add-foo/intent.md` が既にある
- **WHEN** 同じ change で意図の手順を実行する
- **THEN** 手順は既存の内容を読み、`intent.md` は保存前の内容のままである

#### Scenario: 既存の change には書かない
- **GIVEN** `openspec/changes/add-foo/` はあるが `intent.md` は無い
- **WHEN** `add-foo` の意図の手順を実行する
- **THEN** `intent.md` は作られず、手順は読むだけで終わる

### Requirement: 意図ファイルの内容

`intent.md` は依頼の原文、Anchor、やること・やらないこと、完了条件、未決事項の 5 項目だけを含まなければならない。(SHALL)
依頼の原文は、利用者が依頼として送った本文をモデルが写したものでなければならない。(SHALL)
変更名だけの入力では、変更名を書き、依頼文が無いことを明記しなければならない。(MUST)
依頼文を参照できないときは、参照できないことを依頼の原文の節に明記しなければならない。(MUST)
引数を本文に含めない利用者テンプレートは、propose 自体が依頼を受け取れないため対象外とする。
厳密な一致を要求してはならない。(MUST NOT)
機密情報の伏せ字は対象外とする。
添付は有無だけを書き、内容を保存してはならない。(MUST)
完了条件は外から観測できる形で書き、未決事項は書き出すだけで埋めてはならない。(MUST)

#### Scenario: 5 項目だけの意図ファイル
- **WHEN** 意図の手順が `intent.md` を書く
- **THEN** 見出しは依頼の原文、Anchor、やること・やらないこと、完了条件、未決事項の 5 つだけで、完了条件の各項目がコマンドまたは観測可能な結果で書かれている

#### Scenario: 依頼の原文を残す
- **WHEN** `/opsx-propose ユーザー認証を追加する` の依頼から意図を書く
- **THEN** 依頼の原文の節に `ユーザー認証を追加する` が現れる

#### Scenario: 変更名だけの依頼
- **WHEN** `/opsx-propose add-foo` の依頼から意図を書く
- **THEN** 依頼の原文の節に `add-foo` が現れ、依頼文が無いことが明記される

#### Scenario: 添付は有無だけを残す
- **GIVEN** 依頼に画像が添付されている
- **WHEN** 意図を書く
- **THEN** `intent.md` に画像データは含まれず、添付があったことだけが書かれている

### Requirement: 意図ファイルの行数上限

`## 依頼の原文` 以外の 4 項目について、見出し行と空行を除いた本文の行数の合計は 60 行以下でなければならない。(MUST)
依頼の原文の節の行は数えてはならない。(MUST NOT)
`sprt-opsx-review-change` と `sprt-opsx-verify-deep` は、対象 change の合計が 60 行を超える場合、その超過を指摘として報告しなければならない。(SHALL)
数え方はスキル、レビュー、深い検証で同じ文を使わなければならない。(MUST)

#### Scenario: 上限内の意図
- **WHEN** 4 項目の本文が合計 60 行の `intent.md` をレビューする
- **THEN** レビューと深い検証は行数超過を報告しない

#### Scenario: 上限超過の指摘
- **WHEN** 対象 change の `intent.md` の 4 項目が合計 61 行である
- **THEN** レビューまたは深い検証のレポートに、61 行と上限 60 行を示す超過の指摘が現れる

### Requirement: 節の追加

`opsx-propose` ステップの run では、システムプロンプトに節を 1 つ足さなければならない。(SHALL)
節は、proposal より前に `intent.md` を作ること、範囲の基準にすること、`intent.md` があるときだけ変更項目に該当箇所を示すこと、既にあるものは読み書き換えないことを述べる。(SHALL)
`intent.md` が無い既存 change を続けるときは、後付けせず従来の propose の手順で進めなければならない。(MUST)
節が示す手順は、有効な `sprt-opsx-intent` の `SKILL.md` の本文とそのファイルの場所とする。(MUST)
他のステップの run では節を足してはならない。(MUST NOT)
強制システムプロンプト時と、物理モデルでステップが閉じた後の回答の run では節は描画されない。これは既知の例外とする。

#### Scenario: propose の run に節が入る
- **WHEN** `/opsx-propose add-foo` で `opsx-propose` ステップの run が始まる
- **THEN** その run のシステムプロンプトに、`intent.md` を proposal より前に作る指示と `sprt-opsx-intent` の手順が含まれる

#### Scenario: 他のステップでは入らない
- **WHEN** `/opsx-apply add-foo` で `opsx-apply` ステップの run が始まる
- **THEN** その run のシステムプロンプトに意図の節は含まれない

#### Scenario: 利用者スキルの手順を使う
- **GIVEN** 同梱スキルが有効で、`sprt-opsx-intent` と同じ名前の利用者スキルが Pi に読み込まれている
- **WHEN** `opsx-propose` ステップの run が始まる
- **THEN** 節の手順は同梱版ではなくその利用者スキルの `SKILL.md` の本文と場所である

#### Scenario: 既存の意図は読むだけ
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** その change 名で propose の run が始まる
- **THEN** 節は既存の `intent.md` を読んで使い、書き換えないことを述べる

#### Scenario: intent.md の無い既存 change を続ける
- **GIVEN** 対象 change は既にあり、`intent.md` が無い
- **WHEN** その change 名で propose の run が始まる
- **THEN** 節は `intent.md` の後付けを求めず、proposal の変更項目に `intent.md` の参照を求めず、従来の propose の手順で進む

#### Scenario: 強制プロンプトでは節が描画されない
- **GIVEN** Pi が `forceSystemPrompt` を使う
- **WHEN** `opsx-propose` ステップの run が始まる
- **THEN** 節は描画されず、強制プロンプトは変更されない

#### Scenario: 物理モデルの回答の run では節が付かない
- **GIVEN** 物理モデルのセッションで `opsx-propose` の最初の run が終わり、ステップが閉じた
- **WHEN** 質問への回答の run が始まる
- **THEN** その run のシステムプロンプトに意図の節は含まれない

### Requirement: 節を足さない条件

システムは、同梱スキルが無効なとき、Pi が `sprt-opsx-intent` を読み込んでいないとき、その `SKILL.md` を読めないとき、または frontmatter を解析できないときに、節を足してはならない。(MUST NOT)
その場合、propose は変更前と同じ動きをしなければならない。(MUST)

#### Scenario: 同梱スキルが無効
- **GIVEN** `SPIRITS_BUNDLED_SKILLS=0` である
- **WHEN** `/opsx-propose add-foo` を送る
- **THEN** 節は足されず、`intent.md` は作られず、propose が変更前と同じ手順で進む

#### Scenario: スキルが読み込まれていない
- **GIVEN** Pi のスキル一覧に `sprt-opsx-intent` が無い
- **WHEN** `opsx-propose` ステップの run が始まる
- **THEN** 節は足されず、propose がそのまま進む

#### Scenario: スキルを読めない、または解析できない
- **GIVEN** Pi は `sprt-opsx-intent` を読み込んでいるが、その `SKILL.md` を読めない、または frontmatter を解析できない
- **WHEN** `opsx-propose` ステップの run が始まる
- **THEN** 節は足されず、run は失敗しない

### Requirement: 意図の質問範囲

意図の手順は、モードにかかわらず利用者に尋ねてはならない。(MUST NOT)
コードを読んでも決まらない範囲の境目は、未決事項に書かなければならない。(MUST)
propose 自身が change の作成前に行う確認は変えない。(MUST)
意図の手順は計画アーティファクトだけを扱い、実装コードを編集してはならない。(MUST NOT)

#### Scenario: 明確な依頼では質問しない
- **WHEN** スコープと完了条件が依頼文と既存コードから一意に決まる状態で意図を書く
- **THEN** 利用者への質問を出さずに `intent.md` が書かれる

#### Scenario: 決まらない境目は未決事項に書く
- **WHEN** 依頼にもコードにも対象外の範囲が書かれておらず、その境目が範囲を変える状態で意図を書く
- **THEN** 利用者への質問は出ず、その境目が未決事項に書かれる

### Requirement: 意図の改訂

意図の改訂は、利用者が `intent.md` を直接編集し、その後にレビューまたは深い検証を実行することで行わなければならない。(MUST)
範囲を広げるときは、利用者が依頼の原文の節に追記しなければならない。(MUST)
承認の印のような別の仕組みを作ってはならない。(MUST NOT)
意図の手順は、既存の `intent.md` を書き換えてはならない。(MUST NOT)

#### Scenario: 利用者の編集が次の照合に反映される
- **GIVEN** 利用者が依頼の原文の節に 1 項追記した
- **WHEN** その change をレビューする
- **THEN** 追記した項を基準に intent と proposal の変更項目が照合される

#### Scenario: 改訂は手順の外で行う
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** 意図の手順を実行する
- **THEN** 手順は `intent.md` を書き換えず、改訂は利用者の直接編集であると案内する

### Requirement: 同梱スキルの配布

`sprt-opsx-intent` は、既存の `bundled-skills` の規則に従って同梱され、スキルの探索に供給されなければならない。(MUST)
規則の中身はここで繰り返さない。

#### Scenario: 同梱スキルとして供給される
- **WHEN** セッションが始まり、同梱スキルが有効である
- **THEN** スキル一覧に `sprt-opsx-intent` が現れる

### Requirement: 既存の propose の起動経路

システムは、propose の入力を書き換えず、意図のための新しいステップも保存ツールも足してはならない。(MUST NOT)
既存の収容量の判定とステップ開始時の確認は、変更前と同じ入力に同じ順で適用されなければならない。(MUST)

#### Scenario: 入力はそのまま実行される
- **WHEN** 対話端末で `/opsx-propose add-foo` を送る
- **THEN** 入力の本文は書き換えられず、propose がそのまま実行される

#### Scenario: 収容量の判定が元の本文を戻す
- **GIVEN** 振り分け先の閾値を会話が越えており、圧縮後も越えている
- **WHEN** 対話端末で `/opsx-propose 説明` を送る
- **THEN** propose は始まらず、入力欄には利用者が打った `/opsx-propose 説明` が戻る
