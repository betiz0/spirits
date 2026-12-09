# opsx-intent Specification

## ADDED Requirements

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

## MODIFIED Requirements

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