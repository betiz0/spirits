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
その場合、節を足し `intent.md` を作るところまでの propose の手順は変更前と同じでなければならない。(MUST)
意図の表示 (`意図表示の発火条件`) はこの条件に依存せず、対象の `intent.md` が在るときには行わなければならない。(MUST)

#### Scenario: 同梱スキルが無効
- **GIVEN** `SPIRITS_BUNDLED_SKILLS=0` である
- **WHEN** `/opsx-propose add-foo` を送る
- **THEN** 節は足されず、`intent.md` は作られず、節と作成の propose の手順は変更前と同じで進む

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

### Requirement: 意図表示の発火条件

`opsx-propose` ステップの run が終わるとき (`agent_before_settle`)、システムは対象の `intent.md` の全文を Markdown で描画するトランスクリプト entry を TUI セッションへ追加しなければならない。(MUST)
entry はカスタム entry でなければならず、LLM の文脈に参加してはならない。(MUST)
TUI 以外のモード (RPC / print / json) では、意図表示の entry と、それに対応する `entry_appended` を追加・発生させてはならない。(MUST NOT)
禁止は意図表示が追加する entry とその `entry_appended` に限る。既存の `spirits_step` が生む `entry_appended` と、その data へのフィールド追加は対象ではなく従来どおり残る。
表示は同梱スキルの有効さに依存してはならない。(MUST)

#### Scenario: propose の run の終わりに出る
- **GIVEN** `opsx-propose` ステップの run が `intent.md` を書いた
- **WHEN** その run が終わる
- **THEN** TUI のトランスクリプトに `intent.md` の全文を Markdown で描画した entry が現れる

#### Scenario: entry は LLM の文脈に入らない
- **WHEN** 表示の entry が追加される
- **THEN** その entry は文脈メッセージにならず、その run の後のリクエストの文脈は変わらない

#### Scenario: 非 propose ステップでは出ない
- **GIVEN** 実行中のステップが `opsx-propose` ではない
- **WHEN** その run が終わる
- **THEN** 表示の entry は現れない

#### Scenario: RPC / print では意図表示の出力が増えない
- **GIVEN** セッションが RPC または print モードで動いている
- **WHEN** `opsx-propose` ステップの run が終わる
- **THEN** 意図表示の entry は追加されず、その entry に対応する `entry_appended` も現れず、RPC / print の出力は意図表示の追加前と同じである
- **AND** 既存の `spirits_step` は従来どおり書き込まれ、その data が実行識別子を載せることはこの禁止に反しない

#### Scenario: 同梱スキルが無効でも出る
- **GIVEN** `SPIRITS_BUNDLED_SKILLS=0` である
- **WHEN** 対象の `intent.md` が観測または補助解決で得られる run が終わる
- **THEN** 表示の entry は現れる

### Requirement: 意図表示の対象の解決

システムは表示の対象を次の順で解決しなければならない。(MUST)
主は、`opsx-propose` ステップのあいだに観測した read / write / edit のツール呼び出しのうち `input.path` が `*/intent.md` のものから、最後に観測したパスとする。(MUST)
bash / tsrepl 経由の読みは観測してはならない。(MUST NOT)
補助は、主が観測なく、propose の入力の第一引数が change 名であるとき、その change の `intent.md` のある場所を CLI の `changeRoot` から引くこととする。(MUST)
補助の解決は best-effort とし、CLI の不在・失敗・timeout は「対象なし」と扱わなければならない。(MUST)
propose の入力の書き換えはしてはならない。(MUST NOT)

#### Scenario: 最後の観測を使う
- **GIVEN** ステップのあいだに 2 つの `*/intent.md` のパスが観測された
- **WHEN** run が終わる
- **THEN** 表示されるのは最後に観測したパスの `intent.md` である

#### Scenario: 補助で既存 change を引く
- **GIVEN** 入力の第一引数が既に存在する change 名であり、run のあいだに read / write / edit による観測がない
- **WHEN** run が終わる
- **THEN** その change の `intent.md` の全文が表示される

#### Scenario: 補助が失敗しても何も出ない
- **GIVEN** 入力の第一引数が change 名でない、または CLI が使えない
- **WHEN** run が終わる
- **THEN** 表示の entry は現れず、run は失敗しない

#### Scenario: bash / tsrepl の読みは trigger にならない
- **GIVEN** `intent.md` に触れたのが bash または tsrepl 経由だけで、read / write / edit のツール呼び出しでの読み書きがなく、補助の対象でもない
- **WHEN** run が終わる
- **THEN** 表示の entry は現れない

### Requirement: 意図表示の頻度

システムは 1 つの `opsx-propose` ステップにつき表示を最初の 1 回だけ行わなければならない。(MUST)
次の `opsx-propose` の開始は表示の状態をリセットしなければならない。(MUST)
表示済みの照合はステップ記録の実行識別子で行う。(MUST)
入力を取り消してステップに戻したとき、その訂正記録は取り消しが戻した実行の識別子を運ばなければならない。(MUST) 実行名が同じでも新しい実行と区別できるようにするため、識別子が違えば訂正記録を書く。(MUST)
実行識別子を載せないステップ記録では、その記録自体で実行を識別しなければならない。(MUST) 復元のたびに新しい識別子を採番してはならない。(MUST NOT)

#### Scenario: 同じ propose では 1 回だけ
- **GIVEN** 表示済みの `opsx-propose` ステップで利用者が追加入力した
- **WHEN** その後の run が終わる
- **THEN** 2 つ目の表示 entry は現れない

#### Scenario: 次の propose でリセットされる
- **GIVEN** 1 つの `opsx-propose` で表示済みである
- **WHEN** 次の `opsx-propose` の run が終わる
- **THEN** 新しい表示 entry が現れる

#### Scenario: 同じ名前の propose を中止して再読み込みしても再表示しない
- **GIVEN** 表示済みの `opsx-propose` の run が続いており、2 つ目の `opsx-propose` の開始確認を入力を取り消して中止した
- **WHEN** 拡張を再読み込みし、同じ `intent.md` に触れた run が終わる
- **THEN** 2 つ目の表示 entry は現れない
- **AND** ブランチの最新のステップ記録は、取り消しが戻した実行の識別子を指す

#### Scenario: 実行識別子の無い古いステップ記録でも 1 回だけ
- **GIVEN** 実行識別子を載せない `spirits_step` のあるセッションで `opsx-propose` の意図を表示した
- **WHEN** 拡張を再読み込みして同じ run が続き、同じ `intent.md` に触れて終わる
- **THEN** 2 つ目の表示 entry は現れない

### Requirement: 意図表示の best-effort

`intent.md` が解決できない、または読めないとき、システムは何も表示してはならず、run を失敗させてはならない。(MUST NOT)
表示の失敗は propose の他の挙動 (節、スキル、propose 自身の openspec の実行) を変えてはならない。(MUST NOT)

#### Scenario: 無ければ出ない
- **GIVEN** 対象の `intent.md` が無く、補助も対象を返さない
- **WHEN** run が終わる
- **THEN** entry は現れず、run はいつも通り終わる

#### Scenario: 読めなければ出ない
- **GIVEN** 解決されたパスの `intent.md` を読めない
- **WHEN** run が終わる
- **THEN** entry は現れず、run は失敗しない
