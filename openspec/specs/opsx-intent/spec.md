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

`intent.md` は Anchor、In and Out of Scope、Completion Criteria、Open Questions、Original Request の 5 項目だけを含まなければならない。(SHALL)
Original Request は、利用者が依頼として送った本文をモデルが写したものでなければならない。(SHALL)
変更名だけの入力では、変更名を書き、依頼文が無いことを明記しなければならない。(MUST)
依頼文を参照できないときは、参照できないことを Original Request の節に明記しなければならない。(MUST)
引数を本文に含めない利用者テンプレートは、propose 自体が依頼を受け取れないため対象外とする。
厳密な一致を要求してはならない。(MUST NOT)
機密情報の伏せ字は対象外とする。
添付は有無だけを書き、内容を保存してはならない。(MUST)
Completion Criteria は外から観測できる形で書き、Open Questions は書き出すだけで埋めてはならない。(MUST)

#### Scenario: 5 項目だけの意図ファイル
- **WHEN** 意図の手順が `intent.md` を書く
- **THEN** 見出しは Anchor、In and Out of Scope、Completion Criteria、Open Questions、Original Request の 5 つだけで、Completion Criteria の各項目がコマンドまたは観測可能な結果で書かれている

#### Scenario: 依頼の原文を残す
- **WHEN** `/opsx-propose ユーザー認証を追加する` の依頼から意図を書く
- **THEN** Original Request の節に `ユーザー認証を追加する` が現れる

#### Scenario: 変更名だけの依頼
- **WHEN** `/opsx-propose add-foo` の依頼から意図を書く
- **THEN** Original Request の節に `add-foo` が現れ、依頼文が無いことが明記される

#### Scenario: 添付は有無だけを残す
- **GIVEN** 依頼に画像が添付されている
- **WHEN** 意図を書く
- **THEN** `intent.md` に画像データは含まれず、添付があったことだけが書かれている

### Requirement: 意図ファイルの行数上限

`## Original Request` 以外の 4 項目について、見出し行と空行を除いた本文の行数の合計は 60 行以下でなければならない。(MUST)
Original Request の節の行は数えてはならない。(MUST NOT)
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

意図の改訂は、利用者が `intent.md` を直接編集し、または意図編集 HTML で編集した全文を `/spirits-intent-apply` で書き込むことで行わなければならない。(MUST)
改訂の後は、レビューまたは深い検証を実行しなければならない。(MUST)
範囲を広げるときは、利用者が依頼の原文の節に追記しなければならない。(MUST)
承認の印のような別の仕組みを作ってはならない。(MUST NOT)
意図の手順は、既存の `intent.md` を書き換えてはならない。(MUST NOT)

#### Scenario: 利用者の編集が次の照合に反映される
- **GIVEN** 利用者が依頼の原文の節に 1 項追記した
- **WHEN** その change をレビューする
- **THEN** 追記した項を基準に intent と proposal の変更項目が照合される

#### Scenario: HTML 経由の改訂が次の照合に反映される
- **GIVEN** 利用者が意図編集 HTML で完了条件に 1 項足し、貼り付け用の文を `/spirits-intent-apply` に送った
- **WHEN** その change をレビューする
- **THEN** 足した項を基準に intent と proposal の変更項目が照合される

#### Scenario: 改訂は手順の外で行う
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** 意図の手順を実行する
- **THEN** 手順は `intent.md` を書き換えず、改訂は利用者の直接編集または意図編集 HTML からの貼り付けであると案内する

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

### Requirement: 意図編集 HTML の作成

正本は `intent.md` であり、`intent.html` はそれを作った時点の写しである。
システムは、`opsx-propose` ステップの run が中断でもエラーでもなく、自動的に続く処理 (リトライ・compaction・入力の続き) も無いと確定した後に限り、対象の `intent.md` と同じディレクトリへ `intent.html` を 1 回だけ書かなければならない。(MUST)
run の途中の境界 (settle 前) だけでは書いてはならない。(MUST NOT)
同じ名前で毎回上書きし、書いたときにはそのパスを 1 回だけ通知しなければならない。(MUST)
配信できているときは、その同じ通知に、そのマシンの IP と待ち受けポートの URL を含めなければならない。(MUST)
配信できていないときは、その URL を含めてはならない。(MUST NOT)

#### Scenario: propose の run の後に HTML が出る
- **GIVEN** `opsx-propose` の run が対象の `intent.md` を書いて正常に終わった
- **WHEN** その run の終わりが確定する
- **THEN** その `intent.md` と同じディレクトリの `intent.html` が書かれ、そのパスが 1 回通知される

#### Scenario: 中断した run では HTML を作らない
- **GIVEN** `opsx-propose` の run が Escape で中断された
- **WHEN** その run が終わる
- **THEN** `intent.html` は書かれない

#### Scenario: エラーで終わった run では HTML を作らない
- **GIVEN** `opsx-propose` の run がエラーで終わった
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は書かれない

#### Scenario: settle の前の境界だけでは書かない
- **GIVEN** `opsx-propose` の run が正常な終わり方に見え、settle の前の境界だけを通過した
- **WHEN** まだ run の確定の通知が来ていない
- **THEN** `intent.html` は書かれていない

#### Scenario: 置き直しの後にも HTML が作り直される
- **GIVEN** `/spirits-intent-apply` が `intent.md` を置き換えた
- **WHEN** 置き換えが成功する
- **THEN** 同じ change の `intent.html` が新しい内容で作り直される

### Requirement: 意図編集 HTML の対象の一致

システムは、意図表示と同じ方法で決めた候補の `intent.md` が、`openspec` CLI がその change のディレクトリとして返す場所の `intent.md` であるときにだけ `intent.html` を書かなければならない。(MUST)
候補がその場所と違うとき、CLI が change を解決できないとき、対話端末以外で動いているときには、何も書いてはならない。(MUST NOT)

#### Scenario: CLI が指さない intent.md では書かない
- **GIVEN** run が観測した `intent.md` が archive へ移った change のものである
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は書かれず、run はいつも通り終わる

#### Scenario: CLI が解決できたが違う場所を指す場合は書かない
- **GIVEN** run が観測した `intent.md` のディレクトリと、CLI がその change 名に対して返すディレクトリが違う
- **WHEN** その run の終わりが確定する
- **THEN** どちらにも `intent.html` は書かれず、run はいつも通り終わる

#### Scenario: 対話端末以外では書かない
- **GIVEN** セッションが RPC または print モードで動いている
- **WHEN** 対象の `intent.md` が決まる run の終わりが確定する
- **THEN** `intent.html` は書かれない

### Requirement: 意図編集 HTML の best-effort

システムは、`intent.md` が無いとき、対象が一致しないとき、`intent.html` の書き込み先を開けないときに、何も書いてはならない。(MUST NOT)
一度開いた書き込み先への書込みの途中で失敗したときの既存の内容は、この要件が保証する範囲としない。その場合の `intent.html` は空または途中の内容になり得るが、正本の `intent.md` は書き換えない。apply の HTML 作り直しの失敗でも同じで、`intent.md` は保存済みとし、`intent.html` はその内容も有無も保証しない (旧版が残るとも、そもそも有るとも限らない)。
意図表示の対象の観測が行われない run では、`intent.html` も作らない。(MUST)
その失敗は run を失敗させず、意図の節・同梱スキル・意図表示・propose 自身の openspec の実行を変えてはならない。(MUST)

#### Scenario: 書き込み先を開けなければ何もしない
- **GIVEN** 対象の `intent.md` が決まっているが、そのディレクトリが `intent.html` の書き込み先を開かない (読み取り専用のディレクトリなど)
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は作られず (事前にあれば古いまま残る)、run は失敗せず、意図表示は従来どおり出る

#### Scenario: 意図表示の購読が無い run では HTML も作らない
- **GIVEN** 意図表示の購読をホストが拒否したセッションで、意図表示も縮退している
- **WHEN** 対象の `intent.md` に触れた `opsx-propose` の run が中断でもエラーでもなく終わる
- **THEN** `intent.html` は書かれず、run は失敗せず、縮退の通知は意図表示の 1 件だけである

#### Scenario: HTML 層の購読をホストが拒否しても他層が生きる
- **WHEN** `intent.html` を書く層の購読を拒否するホストで spirits 拡張を起動する
- **THEN** 中核機能と既存の意図の節・表示は登録され、その層だけが使えない旨が 1 回だけ通知される

### Requirement: 意図編集 HTML の単一ファイル化

`intent.html` は、外部の CSS・JS・フォント・画像を読まない 1 つの HTML ファイルでなければならない。(MUST)
利用者はそれを開発機で直接開いて読めなければならない。(MUST)
スマートフォン幅の画面でも読めるレイアウトでなければならない。(MUST)

#### Scenario: 外部参照が 0 件
- **WHEN** 生成した `intent.html` の中の外部リソースへの参照を数える
- **THEN** 外部の CSS・JS・フォント・画像の参照は 0 件である

### Requirement: 意図編集 HTML の編集欄

意図編集 HTML は、Anchor・In and Out of Scope (ファイルと同じく 1 欄)・Completion Criteria・Open Questions の 4 つの編集欄を持ち、それぞれに現在の `intent.md` の内容を初期値として置かなければならない。(MUST)
初期値は HTML に埋め込んだデータから復元し、本文に `</script>` やバッククォートを含む場合もそのまま復元しなければならない。(MUST)
Original Request は表示だけものとし、編集欄にしてはならない。(MUST NOT)
Original Request の下に「追加の依頼」の入力欄を置かなければならない。(MUST)

#### Scenario: 4 つの編集欄が現在の内容を映す
- **GIVEN** 5 項目を持つ `intent.md` のフィクスチャから `intent.html` を生成した
- **WHEN** 編集欄の内容を読む
- **THEN** 編集欄は 4 つで、それぞれの初期値が `intent.md` の対応する節の本文と一致する

#### Scenario: 原文は編集できない
- **WHEN** 生成した `intent.html` の Original Request の欄と「追加の依頼」の欄を見る
- **THEN** Original Request は編集欄ではなく、その下に「追加の依頼」の編集欄がある

### Requirement: 意図編集 HTML の行数の警告

意図編集 HTML は、4 項目の本文の行数を入力中に数えて表示し、上限 60 行を超えたら警告しなければならない。(MUST)
数え方は意図の行数上限と同じ数え方 (見出し行と空行を除く合計) でなければならない。(MUST)
4 つの欄には節の見出しが入らないため、欄の中では空行だけを数え外し、`#` で始まる行 (引用したコマンドのシェルコメントや `#123` のような行) も本文として数える。(MUST)
警告は貼り付け用の文の組み立てを止めてはならない。(MUST NOT)

#### Scenario: 上限内の行数が出る
- **GIVEN** 4 項目の本文の合計が 40 行の `intent.md` から `intent.html` を生成した
- **WHEN** 行数の表示を読む
- **THEN** 40 行と上限 60 行が示され、警告は出ていない

#### Scenario: 超過でも組み立てられる
- **GIVEN** 利用者が編集欄を入力して 4 項目の合計が 61 行になった
- **WHEN** 行数の表示を読み、貼り付け用の文を作る操作を行う
- **THEN** 61 行と上限 60 行の警告が示され、貼り付け用の文は作られる

### Requirement: 意図編集 HTML の改版標識

システムは、`intent.html` を作った時点の `intent.md` の SHA-256 をその HTML に埋め込まなければならない。(MUST)

#### Scenario: SHA-256 が埋め込まれる
- **WHEN** `intent.md` のフィクスチャから `intent.html` を生成する
- **THEN** 埋め込まれた改版標識がその時点の `intent.md` の SHA-256 と一致する

### Requirement: 貼り付け用の文の組み立て

意図編集 HTML は、編集欄と「追加の依頼」から貼り付け用の文を組み立てて出さなければならない。(MUST)
どの編集欄も初期値のまま「追加の依頼」も空のときには、文を作らず変更が無いことを示さなければならない。(MUST)
「追加の依頼」だけが入っているときは変更ありとして文を作らなければならない。(MUST)
見出しは編集された値から独立でなければならず、値の末尾に改行が無いかどうかとかかわらず、次の見出しが値の行に居着く形にしてはならない。(MUST)

#### Scenario: 変更がなければ文を作らない
- **GIVEN** `intent.md` の改行が LF で、どの編集欄も初期値のまま「追加の依頼」も空である
- **WHEN** 貼り付け用の文を作る
- **THEN** 文は作られず、変更が無いことが示される

#### Scenario: 追加の依頼だけが変更あつかい
- **GIVEN** 4 つの編集欄は初期値のまま「追加の依頼」だけ書かれている
- **WHEN** 貼り付け用の文を作る
- **THEN** 変更ありとして文が作られ、追加の依頼が依頼の原文の節の末尾に別のフェンスで入る

### Requirement: 貼り付け用の文の形

変更があるときの貼り付け用の文は、1 行目が `/spirits-intent-apply <change>`、2 行目が `sha256: <HTML に埋め込まれた値>` でなければならない。(MUST)
その後に編集後の全文をフェンスで囲んで置かなければならない。(MUST)
フェンスは、囲む内容にある最長のバッククォートの並びより長く、かつバッククォート 3 つ以上でなければならない。(MUST)

#### Scenario: 1 欄だけの編集でも全文になる
- **GIVEN** 完了条件だけを編集した
- **WHEN** 貼り付け用の文を作る
- **THEN** 1 行目と 2 行目の後に、編集後の 5 項目の全文がフェンスで囲まれて入る

#### Scenario: バッククォートを含む内容も文を壊さない
- **GIVEN** 編集欄の内容にバッククォートの並びと `</script>` が含まれている
- **WHEN** 貼り付け用の文を作り、その文を表示するテキスト欄を読む
- **THEN** フェンスは内容より長く、テキスト欄には組み立てられた文がそのまま表示される

### Requirement: 貼り付け用の文の受け渡し

意図編集 HTML は、貼り付け用の文を作る操作の結果をテキスト欄に表示し、コピーする手段を付けなければならない。(MUST)
貼り付けた文がターミナルの入力欄を通るとき、タブは空白に、CR は LF に変わる。編集欄のタブと CR が disk へそのまま運ばれる保証はない。
クリップボードへ書き込めないときには、テキスト欄を全選択しなければならない。(MUST)
ブラウザ側で入力の内容を保存してはならない。(MUST NOT)

#### Scenario: 作った文がコピーできる
- **WHEN** 貼り付け用の文を作る操作を行う
- **THEN** 文がテキスト欄に表示され、コピーするボタンが添えられる

#### Scenario: クリップボードが使えなければ全選択する
- **GIVEN** クリップボード API が使えない画面で貼り付け用の文を作った
- **WHEN** 結果の表示が終わる
- **THEN** テキスト欄の内容が全選択される

### Requirement: `/spirits-intent-apply` の受け取り

システムは拡張コマンド `/spirits-intent-apply` を提供し、コマンド名の後の文字列から change 名・改版標識・全文を取り出さなければならない。(MUST)
host はコマンド名を取り除いてハンドラに渡すため、受け取る文字列の 1 行目は `<change>` であり、解析はその形で行う。(MUST)
change のディレクトリは `openspec` CLI の解決結果で決める。(MUST)
形が違い、change を解決できないときには、何も書かずに理由を通知しなければならない。(MUST)

#### Scenario: 貼り付けた文からコマンド名を除いた形が解析の入力になる
- **GIVEN** 1 行目 `/spirits-intent-apply add-foo`、2 行目 `sha256: <値>`、その後に全文のフェンスがある文を画面に貼る
- **WHEN** host がコマンド名を取り除いてハンドラに渡す
- **THEN** ハンドラが受け取る文字列の 1 行目は `add-foo` で、その形のまま change 名・改版標識・全文が取り出される

#### Scenario: 形の違う入力は何も書かない
- **WHEN** 改版標識の行もフェンスもない文字列を `/spirits-intent-apply` に送る
- **THEN** `intent.md` は変わらず、理由が通知される

#### Scenario: 解決できない change では何も書かない
- **GIVEN** 貼り付け用の文の change 名が CLI で解決できない
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** どのファイルも変わらず、理由が通知される

### Requirement: `/spirits-intent-apply` の改訂の判定

現在の `intent.md` の SHA-256 が改版標識と違えば何も書かず、HTML が古いことを通知する。(MUST)
全文の見出しが Anchor、In and Out of Scope、Completion Criteria、Open Questions、Original Request の順であることを確かめ、バッククォート 3 つ以上のフェンスの中は見出しに数えない。(MUST)
Original Request は disk の節と一致するか、その内容を前に保ち後ろへ有効なフェンス 1 個だけを続ける。(MUST)
一致では空白・タブ・行末を正規化しない。(MUST NOT)
上を満たさない受け取りは `intent.md` にも `intent.html` にも書かない。(MUST NOT)
Original Request の既存部分が disk と違うとき (タブや CR の変更を含む) は何も書かず、直接編集を案内する。有効な追記 1 個は不一致にしない。(MUST)
disk の原文のタブや CR だけを理由に拒否しない。(MUST NOT)

#### Scenario: 古い HTML では書かない
- **GIVEN** HTML を作った後に `intent.md` が直接編集されている
- **WHEN** その HTML から作った貼り付け用の文を送る
- **THEN** `intent.md` は変わらず、HTML が古いことが通知される

#### Scenario: 見出しの欠落と順番違いでは書かない
- **WHEN** 見出しの 1 つが無い、または見出しの順が違う全文を載せた文を送る
- **THEN** `intent.md` は変わらず、理由が通知される

#### Scenario: 原文の既存部分を変えたら書かない
- **WHEN** Original Request の既存の行を消したり変えたりした全文を載せた文を送る
- **THEN** `intent.md` は変わらず、`intent.md` を直接編集するよう案内が通知される

#### Scenario: エディタがタブを変えただけでも書かない
- **GIVEN** Original Request の節の内容が、タブ 1 個を空白に置き換えられただけの文がある
- **WHEN** その文を `/spirits-intent-apply` に送る
- **THEN** `intent.md` は変わらず、正規化は行われず、`intent.md` を直接編集するよう案内が通知される

#### Scenario: フェンスの中の見出しは節に数えない
- **GIVEN** 追加の依頼のフェンスの中に `## Anchor` の行がある
- **WHEN** その文を `/spirits-intent-apply` に送る
- **THEN** 見出しの順序の判定はフェンスの中を見ず、追記 1 個として `intent.md` に書かれる

### Requirement: `/spirits-intent-apply` の成功時の挙動

システムは、改訂の判定を通った受け取りに対して `intent.md` を書き、同じ change の `intent.html` を作り直し、置き換えたことを通知しなければならない。(MUST)
`intent.md` の書き換えが通った後に `intent.html` の作り直しだけが失敗したときは、`intent.md` は保存済みで、`intent.html` は作り直しに失敗しその内容や有無は保証しないことを、成功時の通知とは違う文で通知しなければならない。(MUST)
`intent.html` の書き込みの失敗で `intent.md` の書き換えを戻してはならない。(MUST NOT)
次の手順として `/opsx-update <change> intent.md を改訂したので、proposal・design・specs・tasks を新しい intent.md に合わせて直す` を 1 行入力欄へ入れるのは、`intent.md` も `intent.html` も書けたときだけとし、送信は利用者に委ねなければならない。(MUST)

#### Scenario: 成功時に 3 つの副作用が揃う
- **GIVEN** 改版標識と見出しの条件を満たす貼り付け用の文がある
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** `intent.md` が新しい全文に置き換わり、`intent.html` が作り直され、置き換えたことが通知される

#### Scenario: 次の手順は入力欄に入るだけで送信しない
- **WHEN** `/spirits-intent-apply` が成功する
- **THEN** 入力欄に `/opsx-update <change> …` の 1 行が入り、そのリクエストは送信されない

#### Scenario: HTML の作り直しだけが失敗しても intent は保存する
- **GIVEN** 改訂の判定を通った文があり、`intent.html` の書き込み先が書けない状態である
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** `intent.md` は新しい全文に置き換わったままで、成功時とは違う「保存済み / HTML の作り直しに失敗し、その内容や有無は保証しない」の 1 件の通知が出る。入力欄には何も入らない

#### Scenario: 失敗時にはファイルへの変化が無い
- **GIVEN** 改版標識が合わない貼り付け用の文がある
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** `intent.md` も `intent.html` も変更されない

### Requirement: 意図編集 HTML の配信の起動

システムは、対話端末で `intent.html` を書いたとき、まだ配信していなければ読み取り専用のサーバーを 1 つ起動しなければならない。(MUST)
書く前と、対話端末以外では、起動してはならない。(MUST NOT)
配信を始められないときも、`intent.html` の書き込みと run を失敗させてはならない。(MUST NOT)

#### Scenario: 書く前は待ち受けない
- **GIVEN** 対話端末のセッションが始まり、そのセッションではまだ `intent.html` を書いていない
- **WHEN** 設定したポートへ `intent.html` を要求する
- **THEN** その配信は応答しない

#### Scenario: propose の後に 1 つ起動する
- **GIVEN** 対話端末で `opsx-propose` の run が対象の `intent.html` を書いて正常に終わった
- **WHEN** 設定したポートへ `GET /<change>/intent.html` を送る
- **THEN** その change の `intent.html` が返る

#### Scenario: 2 回目の書き込みではサーバーを増やさない
- **GIVEN** 対話端末で配信が既に始まっている
- **WHEN** 別の change の `intent.html` を書く
- **THEN** 待ち受けは 1 つのままで、両方の `GET /<change>/intent.html` がそれぞれのファイルを返す

#### Scenario: 対話端末以外では起動しない
- **GIVEN** セッションが RPC、print、または json である
- **WHEN** `/spirits-intent-apply` が `intent.html` を書く
- **THEN** サーバーは起動せず、通知に URL は含まれない

#### Scenario: 配信を始められなくても書き込みは残る
- **GIVEN** 対話端末で `intent.html` を書く条件は揃っているが、配信を始められない
- **WHEN** その書き込みが終わる
- **THEN** `intent.html` は書かれ、run は失敗せず、通知に URL は含まれない

### Requirement: 意図編集 HTML の取得

システムは、`GET /<change>/intent.html` に、openspec CLI がその change のディレクトリとして返す場所の通常ファイル `intent.html` の、その時点の内容を `text/html; charset=utf-8` で返さなければならない。(MUST)
HEAD は同じ状態を本文なしで返さなければならない。(MUST)
応答は本文を保存しないよう指示しなければならない。(MUST)
取得が `intent.html` の内容を変えてはならない。(MUST NOT)

#### Scenario: 既存の change のページが返る
- **GIVEN** change が解決でき、そのディレクトリに通常ファイルの `intent.html` がある
- **WHEN** 資格情報なしで `GET /<change>/intent.html` を送る
- **THEN** 状態は 200 で、`Content-Type` は `text/html; charset=utf-8`、本文はそのファイルの内容であり、`Cache-Control` は `no-store` である

#### Scenario: HEAD は本文を返さない
- **GIVEN** 同じ change の `intent.html` がある
- **WHEN** `HEAD /<change>/intent.html` を送る
- **THEN** 状態と `Content-Type` は GET と同じで、本文は空である

#### Scenario: 書き換えたあとは新しい内容が返る
- **GIVEN** 一度返した `intent.html` がディスク上で書き換わった
- **WHEN** 同じパスを再び GET する
- **THEN** 本文は書き換えたあとの内容である

#### Scenario: クエリ文字列はパスの一致を壊さない
- **GIVEN** change の `intent.html` がある
- **WHEN** `GET /<change>/intent.html?x=1` を送る
- **THEN** 状態は 200 で、本文はそのファイルの内容である

#### Scenario: 取得はファイルを変えない
- **WHEN** `GET /<change>/intent.html` が 200 を返す
- **THEN** そのファイルの内容は要求の前と同じである

### Requirement: 意図編集 HTML の取得の拒否

システムは、`/<change>/intent.html` と `/<change>/review.html` 以外のパス、解決できない change、要求されたファイルが無いとき、通常のファイルでないとき、change のディレクトリの外を指すパスに対して 404 を返さなければならない。(MUST)
意図編集 HTML は上のすべてで今までどおりに答え、そこに `review.html` を同じ規則で加える。両方のページは同じ待ち受けが、同じアドレス・ポートの設定 (`SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT`) で配信する。
ディレクトリの一覧を返してはならない。(MUST NOT)

#### Scenario: 解決できない change は 404
- **WHEN** openspec CLI が解決できない change 名で `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: intent.html 以外のパスは 404
- **GIVEN** change が解決できる
- **WHEN** `GET /<change>/intent.md`、`GET /<change>/proposal.md` または `GET /<change>/` を送る
- **THEN** 状態は 404 であり、change 名の一覧は返らない

#### Scenario: ファイルが無いときは 404
- **GIVEN** change は解決できるが、そのディレクトリに `intent.html` が無い
- **WHEN** `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: 通常のファイルでないときは 404
- **GIVEN** 解決したディレクトリの `intent.html` がディレクトリまたはシンボリックリンクである
- **WHEN** `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: 外を指すパスは 404
- **WHEN** `..` または `%2e%2e` を含むパスを GET する
- **THEN** 状態は 404 であり、change のディレクトリの外のファイルは返らない

#### Scenario: review.html が intent.html と同じ応答規則で返る
- **GIVEN** 意図編集 HTML の書き込みで既に動いている待ち受けがあり、change が解決でき、そのディレクトリに通常ファイルの `intent.html` と `review.html` がある
- **WHEN** `GET /<change>/intent.html` と `GET /<change>/review.html` を送る
- **THEN** 両方とも状態は 200 で、本文はそれぞれのファイルの内容である

### Requirement: 意図編集 HTML のメソッドの拒否

システムは、GET と HEAD 以外のメソッドを 405 で拒否しなければならない。(MUST)
その要求で `intent.md` も `intent.html` も変えてはならない。(MUST NOT)

#### Scenario: POST と OPTIONS は拒否される
- **WHEN** `POST /<change>/intent.html` または `OPTIONS /<change>/intent.html` を送る
- **THEN** 状態は 405 であり、`intent.md` も `intent.html` も変わらない

### Requirement: 意図編集 HTML の待ち受け

システムは、待ち受けアドレスとポートを環境変数 `SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT` で変えられなければならない。(MUST)
アドレスが未設定または空のときは `0.0.0.0` を使わなければならず、空でない値はそのまま待ち受けに使わなければならない。(MUST)
ポートが未設定、空、整数でない、または 1 から 65535 の範囲外のときは `4738` を使わなければならない。(MUST)
これらの設定の読み取りだけを理由に通知してはならない。(MUST NOT)
OS が空でないアドレスでの待ち受けを拒んだ場合、既定アドレスへ変更してはならず、待ち受け失敗の要件に従わなければならない。(MUST)
特定の IP を設定したときは、その IP だけで待たなければならない。(MUST)

#### Scenario: 未設定は既定で待ち受ける
- **GIVEN** 2 つの環境変数が未設定である
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 待ち受けアドレスは `0.0.0.0`、ポートは `4738` であり、設定についての通知は無い

#### Scenario: ポートの読めない値は既定に戻る
- **GIVEN** ポートが未設定、空、整数でない、または 1 から 65535 の範囲に無い
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** ポートは `4738` であり、読めなかった旨の通知は無い

#### Scenario: bind できないアドレスを既定へ広げない
- **GIVEN** 空でないアドレスが設定されていて、OS がそのアドレスでの待ち受けを拒む
- **WHEN** 対話端末で `intent.html` を書く
- **THEN** アドレスを `0.0.0.0` に変更せず、待ち受け失敗の要件に従って配信しない

#### Scenario: 特定の IP はそのアドレスだけで待つ
- **GIVEN** `SPIRITS_INTENT_HTML_ADDRESS` が `192.0.2.10` である
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 待ち受けアドレスはその IP だけである

### Requirement: 意図編集 HTML の待ち受け失敗

設定したアドレスまたはポートで待ち受けられないとき、システムは別のアドレスやポートへ移ってはならない。(MUST NOT)
その旨を 1 回通知しなければならない。(MUST)
配信してはならない。(MUST NOT)
その失敗のあと、同じサーバーでは配信を始めず、同じ通知を繰り返してはならない。(MUST NOT)

#### Scenario: 使われているポートでは配信しない
- **GIVEN** 設定したポートが既に使われている
- **WHEN** 対話端末で `intent.html` を書く
- **THEN** ポートが使われている旨が 1 回通知され、書き込みの通知に URL は含まれず、別のポートでは配信しない

#### Scenario: 同じ通知は繰り返さない
- **GIVEN** ポートが使われている旨を既に 1 回通知した
- **WHEN** 同じサーバーのまま再び `intent.html` を書く
- **THEN** その旨の通知は増えず、URL は出ず、配信は始まらない

### Requirement: 意図編集 HTML の配信の終了

システムは、セッションが終わるときにサーバーを閉じなければならない。(MUST)
待ち受けがプロセスの終了を妨げてはならない。(MUST NOT)

#### Scenario: セッションが終わると配信が止まる
- **GIVEN** 配信が始まっている
- **WHEN** セッションが終わる
- **THEN** そのポートへの `GET /<change>/intent.html` は HTML を返さない

#### Scenario: 待ち受けはプロセスを残さない
- **GIVEN** 配信が始まっていて、ほかに待つ仕事が無い
- **WHEN** セッションが終わる
- **THEN** プロセスは待ち受けのために残らない

### Requirement: 意図編集 HTML の URL のホスト

配信できているときの URL は `http://<ip>:<port>/<change>/intent.html` でなければならない。(MUST)
`<port>` は待ち受けたポートでなければならない。(MUST)
待ち受けアドレスが特定の IP のときは、`<ip>` はその IP だけでなければならない。(MUST)
待ち受けが `0.0.0.0` のときは、プロセスが見える非ループバックの IPv4 それぞれを `<ip>` とし、同じ通知に並べなければならない。(MUST)
その IPv4 が無いときは URL を含めてはならない。(MUST NOT)
この既定の URL に `localhost` を使ってはならない。(MUST NOT)

#### Scenario: 非ループバックの IPv4 をすべて通知する
- **GIVEN** 待ち受けが `0.0.0.0` で、プロセスが見える非ループバックの IPv4 が 2 つある
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 同じ 1 回の通知に、その 2 つの `http://<ip>:<port>/<change>/intent.html` が入り、`localhost` は含まれない

#### Scenario: 特定の IP の URL はそれだけ
- **GIVEN** 待ち受けアドレスが `192.0.2.10` である
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 通知の URL のホストはその IP だけで、ほかのアドレスは含まれない

#### Scenario: 非ループバックの IPv4 が無いときは URL を出さない
- **GIVEN** 待ち受けが `0.0.0.0` で、プロセスが見える非ループバックの IPv4 が無い
- **WHEN** 対話端末で `intent.html` を書いて配信が始まる
- **THEN** 配信は始まり、通知に URL は含まれない

### Requirement: `/spirits-intent-apply` の通知の URL

TUI で `/spirits-intent-apply` が `intent.md` と `intent.html` の書き直しに成功した後、まだ配信していなければ、システムは配信を試みなければならない。(MUST)
URL の有無は書き直し後の起動試行を終えた時点で決めなければならない。(MUST)
その時点で配信できていて、URL に使えるホストが 1 つ以上あるとき、成功の通知にそのマシンの IP と待ち受けポートの URL を含めなければならない。(MUST)
起動試行後も配信できていないとき、URL に使えるホストが無いとき、および HTML の作り直しに失敗した通知には、その URL を含めてはならない。(MUST NOT)

#### Scenario: 配信できているときは成功の通知に URL が入る
- **GIVEN** 改訂の判定を通る文があり、対話端末で配信が始まっていて、非ループバックの IPv4 が 1 つある
- **WHEN** `/spirits-intent-apply` が成功する
- **THEN** 成功の通知に `http://<そのIP>:<port>/<change>/intent.html` が含まれ、`localhost` は含まれない

#### Scenario: 初回の apply でも起動後の URL が成功通知に入る
- **GIVEN** 改訂の判定を通る文があり、TUI でサーバーがまだ起動しておらず、設定したアドレスとポートで待ち受けられ、URL に使える非ループバック IPv4 が 1 つ以上ある
- **WHEN** `/spirits-intent-apply` が `intent.html` を作り直して成功する
- **THEN** サーバーが起動し、成功通知に URL が入り、その URL の GET は書き直した HTML を返す

#### Scenario: 起動できないときは成功の通知に URL が無い
- **GIVEN** 改訂の判定を通る文があり、TUI で `intent.html` を作り直せるが、設定したアドレスまたはポートでは待ち受けられない
- **WHEN** `/spirits-intent-apply` が成功する
- **THEN** HTML の書き直しは保持され、置き換えたことは通知されるが、その通知に `http://` は含まれない

#### Scenario: HTML の作り直し失敗の通知に URL は無い
- **GIVEN** 改訂の判定を通った文があり、`intent.html` の書き込み先が書けない
- **WHEN** `/spirits-intent-apply` を送る
- **THEN** 成功時とは違う失敗の通知が出て、その通知に URL は含まれない

### Requirement: propose の通知 URL

TUI の `opsx-propose` が `intent.html` を書いた後、未起動ならサーバーを起動しなければならない。(MUST)
起動結果が確定した時点で、配信中かつ URL に使えるホストが 1 つ以上ある場合は、その書き込み通知に URL を含めなければならない。(MUST)
起動失敗時、または URL に使えるホストが無い場合は、通知に URL を含めてはならない。(MUST NOT)

#### Scenario: 初回 propose の起動後に URL が同じ通知へ入る
- **GIVEN** 対話端末の `opsx-propose` が正常に終わり、対象 `intent.html` を書ける。サーバーは未起動で、設定したアドレスとポートで待ち受けられ、URL に使えるホストが 1 つ以上ある
- **WHEN** `intent.html` の書き込み後に起動試行が完了する
- **THEN** サーバーが起動し、パスの通知は 1 回のままで、その通知に `http://<非ループバックのIPv4>:<port>/<change>/intent.html` が含まれ、URL の GET はそのファイルを返す

#### Scenario: 既に配信中なら同じ通知に URL が入る
- **GIVEN** 対話端末で配信が始まり、URL に使えるホストが 1 つ以上ある
- **WHEN** `opsx-propose` の run が対象の `intent.html` を書いて正常に終わる
- **THEN** パスの通知は 1 回のままで、その通知に `http://<非ループバックのIPv4>:<port>/<change>/intent.html` が含まれ、`localhost` は含まれない

#### Scenario: 起動に失敗したときは URL が出ない
- **GIVEN** 対話端末で `intent.html` は書けるが、書き込み後の起動試行が待ち受けに失敗する
- **WHEN** その run の終わりが確定する
- **THEN** `intent.html` は残り、パスの通知は 1 回出るが、その通知に `http://` は含まれない

#### Scenario: URL に使えるホストが無いときは URL を出さない
- **GIVEN** 待ち受けが始まっているが、URL に使えるホストが無い
- **WHEN** TUI の `opsx-propose` が `intent.html` を書く
- **THEN** サーバーは配信を続け、パスの通知に URL を含めない

### Requirement: 完了基準から実行不能な確認を除外する
スキルは、apply の run で実行できない確認を `intent.md` の `In scope` と `Completion Criteria` に書いてはならない。(MUST NOT) 対象は、別ホスト・新しいコンテナや VM・実ブラウザの用意、人の操作、後の工程（レビュー・深い検証・archive・リリース）の結果を必要とする確認とする。(MUST) リポジトリのコマンドやスクリプトで apply の run から用意できるもの、成果物に実行できると書かれているものは対象に当たらない。(MUST NOT) 元の依頼がその確認を明示して求めている場合に限り、例外的に書くことができる。(MUST)

#### Scenario: 実装の環境で実行できない確認は完了基準に書かない
- **WHEN** 元の依頼に新しい rootless Podman での実測やスキル本文の変更に対する実機観測 5 項目が含まれ、明示して求められていない
- **THEN** `intent.md` の `In scope` と `Completion Criteria` にその確認は書かれず、apply の run で実行できる確認だけが書かれる

#### Scenario: 元の依頼が明示して求める確認は残す
- **WHEN** 元の依頼が新しいコンテナでの実測を完了条件として明示して求めている
- **THEN** その確認は `intent.md` の `In scope` と `Completion Criteria` に書かれる

### Requirement: 観測パスの @ とホーム表記の扱い

固定ホストの file tools がパス先頭の `@` を外さなくなったのに合わせ、意図表示の対象を観測するとき、システムは `read` / `write` / `edit` の `input.path` に先頭の `@` が付いていても取り除かず、パスの一部として扱わなければならない。(MUST)
先頭が `~/` のときだけ、`~` の部分をホームディレクトリへ展開して対象を解決しなければならない。(MUST)
`~` が先頭の構成要素でないときは、そのままパスの一部として扱わなければならない。(MUST)

#### Scenario: 先頭の @ は取り除かない
- **GIVEN** 固定ホストの file tools が `@openspec/changes/add-one/intent.md` を `@` 付きのパスとして扱う
- **WHEN** `opsx-propose` の run が `@openspec/changes/add-one/intent.md` を `read` で触る
- **THEN** 観測されるパスは `@` を外した `openspec/changes/add-one/intent.md` ではなく、`@` を含むままのパスから解決される

#### Scenario: ホームの短縮形だけを展開する
- **WHEN** `~/openspec/changes/add-one/intent.md`、`a@b/intent.md` または `~rin/intent.md` が観測される
- **THEN** `~/openspec/changes/add-one/intent.md` はホームディレクトリを先頭にしたパスへ展開されて対象が解決され、`a@b/intent.md` と `~rin/intent.md` は変わらない
