# sprt-opsx-verify-deep Specification

## Purpose

既定の verify（verify1）とは独立した深い検証（verify2）を実装する同梱スキル。実装が spec の意図を満たすか、spec 外の変更が混ざっていないか、テストが実質的に検証しているか、規約検査が弱められていないかをコードとテストの実行結果から確かめ、archive 可否の判定を下す。

## Requirements

### Requirement: 明示起動のみでの実行
同梱スキル `sprt-opsx-verify-deep` は、frontmatter に `disable-model-invocation: true` を持ち、モデルの自動選択向けスキル一覧に現れてはならない。(MUST)
スキルは、`/skill:sprt-opsx-verify-deep` で明示的に起動されたときだけ本文が読み込まれ、検証を開始しなければならない。(SHALL)

#### Scenario: 自動選択向け一覧に現れない
- **WHEN** 同梱スキルが読み込まれた spirits のスキル一覧を確認する
- **THEN** 自動選択向けの一覧に `sprt-opsx-verify-deep` が含まれない

#### Scenario: 明示起動で検証が始まる
- **WHEN** 利用者が `/skill:sprt-opsx-verify-deep` を実行する
- **THEN** スキルの手順が読み込まれ、検証対象の変更の選定から始まる

### Requirement: 読み取り専用
スキルは、コード・テスト・成果物を一切変更してはならない。(MUST)
ファイルの作成・編集・削除、`openspec archive` / `sync` / `update` など書き込みを伴うコマンドの実行をしてはならない。(MUST NOT)
例外は検証レポートの新規ファイルの保存だけであり、これは製品が提供する保存手段へ本文を渡して行う。(SHALL) 保存手段以外の経路でファイルを作成・変更・削除してはならず、検証対象の変更の既存ファイル（ `tasks.md` や spec を含む）も変更しない。(MUST NOT)
これに加えて、製品の記録が再検証レポートの保存成功時にプロジェクトの保管 `openspec/failure-patterns.md` を更新することがある。例外は製品によるこの保管更新と、`/spirits-apply` の塊 briefing 固定分への当該ファイルの供給だけとする。スキルとモデルがこのファイルへ書くことはない。(MUST NOT)

#### Scenario: 読み取り専用であること
- **WHEN** スキルが検証を実行した後のプロジェクトの git 状態を確認する
- **THEN** 検証で新規に保存された検証レポートファイルと、製品の記録による `openspec/failure-patterns.md` の更新以外に、新規作成・変更・削除されたファイルが存在しない

#### Scenario: 例外は保存手段を通す
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** スキルが検証レポートを保存する
- **THEN** 保存手段へ本文を渡して保存し、ファイル書き込みツールやリダイレクトでは書き出さない

#### Scenario: 保管更新は製品の記録
- **GIVEN** 再検証のレポートが `### Failure Patterns` を含み、その保存が成功した
- **WHEN** 検証後のプロジェクトを見る
- **THEN** `openspec/failure-patterns.md` が製品の記録で更新されていることがあり、スキルが自分の書き込みツールで保管や変更のファイルへ書いた痕跡はない

### Requirement: テストの実行と失敗の記録
スキルは、検証対象の変更のテストをすべて実行し、失敗を記録しなければならない。(SHALL)
テストの失敗は CRITICAL として報告しなければならない。(MUST)
スナップショットの更新、自動修正、失敗の許容オプションを使用してはならない。(MUST)
環境が拒んでセッション内で実行できなかったテストと検査は、「未検証」として理由とともに集計しなければならない。(MUST) ただし対象変更のディレクトリに実行ログがあり、その先頭行の作業ツリーの指紋が検証の前と判定の前の両方で計算した指紋と一致する場合は、そのログの結果を実行結果として扱う。(SHALL) 指紋が一致しないログと過去の実行結果を、実行結果として扱ってはならない。(MUST NOT) 指紋は、対象変更の `tasks.md` を追跡済みの差分と未追跡ファイルの一覧の両方から除いて計算し、ほかの change の `tasks.md` とほかのファイルは含めなければならない。(MUST)

#### Scenario: テストの実行
- **WHEN** スキルが検証対象の変更のテストを実行する
- **THEN** テストコマンドの実行結果が記録され、成功数と失敗数が報告される

#### Scenario: テスト失敗は CRITICAL
- **WHEN** テストが失敗する
- **THEN** その失敗は CRITICAL として報告され、判定は FAIL になる

#### Scenario: 実行できなかったテストは未検証
- **GIVEN** セッションのガードが Python の実行を拒み、指紋の一致する実行ログが無い
- **WHEN** Python を使うスイートを実行できない
- **THEN** そのスイートは理由とともに未検証として集計され、判定は PASS にも PASS WITH WARNINGS にもならない

#### Scenario: 指紋が一致する実行ログを証拠にする
- **GIVEN** 対象変更のディレクトリの実行ログの先頭行の指紋が、検証の前と判定の前に計算した指紋と一致する
- **WHEN** そのログに、セッション内で実行できなかったスイートの成功が記録されている
- **THEN** そのスイートは実行済みとして数えられ、レポートに指紋とログの該当行が記される

#### Scenario: 指紋が一致しないログは使わない
- **WHEN** 実行ログの先頭行の指紋が、検証の前または判定の前に計算した指紋と一致しない
- **THEN** そのログの結果は使われず、セッション内で実行できなかったスイートは未検証になる

#### Scenario: ログに記録された失敗は CRITICAL
- **WHEN** 指紋の一致する実行ログにスイートの失敗が記録されている
- **THEN** その失敗は CRITICAL として報告され、判定は FAIL になる

#### Scenario: 対象変更の tasks.md への記録では指紋が失効しない
- **GIVEN** 実行ログを書いた後に、対象変更の `tasks.md` へ実行の記録とチェックを書いた
- **WHEN** 検証の前と判定の前に指紋を計算する
- **THEN** 指紋はログの先頭行と一致し、ログの結果が実行結果として扱われる

#### Scenario: ほかのファイルの変更では指紋が変わる
- **GIVEN** 実行ログを書いた後に、ほかの change の `tasks.md` または実装のファイルを変えた
- **WHEN** 検証の前に指紋を計算する
- **THEN** 指紋はログの先頭行と一致せず、そのログの結果は使われない

### Requirement: 要件とシナリオの意図確認
スキルは、差分 spec の各要件とシナリオについて、実装しているコードを読み、spec の期待どおりの挙動になるかを確認しなければならない。(SHALL)
コードの挙動とテストの実行結果に基づいて判断し、キーワードの一致や文件名を実装の証拠として扱ってはならない。(MUST)
実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオでは、本文に規定があれば検証済みとして受け入れ、実機での観測はあれば証拠に加えてよいが求めず、実装コードの経路とテストの実行結果を要求してはならない。(MUST)

#### Scenario: シナリオの挙動確認
- **WHEN** 差分 spec のシナリオに対応する実装コードを読む
- **THEN** そのシナリオの条件から結果までの実行経路がたどれ、spec の期待どおりの挙動になるかが判定される

#### Scenario: 本文で実現するシナリオは本文と実機で確認する
- **WHEN** 差分 spec のシナリオの実装がモデルへの指示で実現されており、その規定が本文にある（実機での観測はあれば証拠に加えてよく、記録が無くてもよい）
- **THEN** そのシナリオは本文の規定だけで挙動を確認済みとして扱い、実装コードの経路を読めないことと自動テストの無さを指摘しない

#### Scenario: 実機観測が無くても本文の規定だけで受理する
- **WHEN** 差分 spec のシナリオの実装がモデルへの指示で実現されており、本文にその規定があるが実機での観測は記録されていない
- **THEN** そのシナリオは挙動を確認済みとして扱い、観測の追加を求めない

### Requirement: spec 外の変更の検出
スキルは、差分の各変更を対応する要件・タスク・設計判断に紐づけ、紐づかない変更を列挙しなければならない。(SHALL)
挙動を変える spec 外の変更は CRITICAL として報告しなければならない。(MUST)

#### Scenario: spec 外の変更の検出
- **WHEN** 差分に要件・タスク・設計判断のいずれにも紐づかない変更が含まれている
- **THEN** その変更が列挙され、挙動を変えるものは CRITICAL として報告される

### Requirement: タスクの完了確認
スキルは、tasks のチェックボックスを数え、未完了のタスクを検出しなければならない。(SHALL)
通常の完了済みタスクと `Workflow work` を除外し、残る未完了タスク、およびチェック済みだが実装が見つからないタスクは CRITICAL とする。(MUST) ただし未完了タスクのうち「実行不能な確認だけが残るタスクの WARNING 化」を満たすものは、WARNING を CRITICAL より優先し、`Documents only` の WARNING とする。(MUST)
この深い検証そのものの実行、または archive・sync・本仕様への同期を完了条件とし、本文にこのスキル名・deep verify・archive・sync のいずれかが明記された未完了のタスク（`Workflow work`）は、CRITICAL にせず `### Findings Not Counted` に置き理由 `Workflow work` で載せなければならない。(MUST) 明記の無い未完了タスクで a〜c を満たさないものは CRITICAL のままとする。(MUST)

#### Scenario: 未完了タスクの検出
- **WHEN** tasks に `Workflow work` でも「実行不能な確認だけが残るタスクの WARNING 化」を満たすのでもない未完了のチェックボックスが残っている
- **THEN** そのタスクが CRITICAL として報告される

#### Scenario: ワークフロー作業のタスクは判定に数えない
- **GIVEN** tasks に「`/skill:sprt-opsx-verify-deep` で深い検証を実行する」と「change を archive する」が未完了で残り、ほかのタスクは完了している
- **WHEN** スキルがタスクの完了を確認する
- **THEN** 2 件は a〜c の判定より先に `Workflow work` として扱われ、CRITICAL にされず、`### Findings Not Counted` に置き理由 `Workflow work` で載り、判定を FAIL にしない

#### Scenario: 明記の無い未完了タスクは CRITICAL のまま
- **WHEN** 本文にこのスキル名・deep verify・archive・sync のいずれも明記されていない「全体の動作を最終確認する」が未完了で残っており、a〜c を満たさない
- **THEN** そのタスクは CRITICAL として報告され、判定は FAIL になる

#### Scenario: 実行不能な確認だけのタスクは停止条件の例外
- **WHEN** 未完了タスクが「実行不能な確認だけが残るタスクの WARNING 化」の a〜c をすべて満たす
- **THEN** そのタスクは CRITICAL より WARNING を優先して報告され、`Documents only` の WARNING として停止条件から除かれる

### Requirement: 判定と archive 可否
スキルは、検証結果を FAIL / BLOCKED / UNVERIFIED / PASS WITH WARNINGS / PASS で判定しなければならない。(SHALL)
CRITICAL か `decided` の SPEC が 1 件以上なら FAIL、`needs user decision` の SPEC が 1 件以上なら BLOCKED、未検証が 1 件以上なら UNVERIFIED とし、この 3 つは併記できる。(MUST) `### Findings Not Counted` の項目は CRITICAL、SPEC、WARNING の件数に含めない。(MUST)
archive に進めるのは PASS と PASS WITH WARNINGS だけである。(MUST)
判定の前に `openspec validate <change> --strict` を実行して結果を記録する。(SHALL) 失敗は CRITICAL とする。(MUST)
再検証モードでは `再検証モードで判定に数える範囲` の要件に従い、総合判定は今回の集計で決める。(MUST)

#### Scenario: CRITICAL があれば FAIL
- **WHEN** CRITICAL が 1 件以上報告される
- **THEN** 判定は FAIL となり、archive に進めない

#### Scenario: 決定の SPEC だけなら FAIL
- **WHEN** CRITICAL が無く、`- Ruling: decided` の SPEC が 1 件あり、`- Ruling: needs user decision` の SPEC が無い
- **THEN** 判定は FAIL となり、BLOCKED にならず、archive に進めない

#### Scenario: すべて PASS
- **WHEN** CRITICAL・SPEC・WARNING・未検証がいずれも報告されない
- **THEN** 判定は PASS となり、archive に進める

#### Scenario: strict 検証が失敗する
- **WHEN** 対象の変更について `openspec validate <change> --strict` が失敗する
- **THEN** その失敗は CRITICAL として報告され、判定は FAIL となり、archive に進めない

#### Scenario: strict 検証が通る
- **WHEN** 対象の変更について `openspec validate <change> --strict` が成功し、他の指摘も未検証も無い
- **THEN** strict 検証の結果がレポートに記録され、archive に進める

#### Scenario: 判定に数えない指摘だけでは FAIL にしない
- **WHEN** `### Findings Not Counted` に複数の項目が載り、CRITICAL と SPEC と未検証が無く、strict 検証が成功している
- **THEN** 判定は PASS または PASS WITH WARNINGS となり、archive に進める

#### Scenario: 未検証が残れば UNVERIFIED
- **WHEN** CRITICAL と SPEC が無く、未検証が 1 件以上ある
- **THEN** 判定は UNVERIFIED となり、archive に進めない

#### Scenario: 未検証は FAIL と併記する
- **WHEN** CRITICAL と未検証がそれぞれ 1 件以上ある
- **THEN** 判定は FAIL と UNVERIFIED の併記となり、archive に進めない

### Requirement: 検証レポートの出力
スキルは `### Verdict`、`### Totals`（テスト・規約・未検証・要件・シナリオ・spec 外・継ぎ目・重複・タスク）、`### Seams`、`### Findings`（CRITICAL/WARNING/SPEC/SUGGESTION）、`### Findings Not Counted`、`### Unverified Items`、`### Comparison with verify1`、`### Next Steps`、`### Fix Instructions` を含むレポートを出力する。(MUST) Findings Not Counted と Unverified Items は常備し、無ければその旨を書く。(MUST) 本文実現のシナリオは本文の規定だけで受理・集計し、実機観測の追加は任意とする。(MUST) 指摘には `file:line` と具体的な推奨を付ける。(SHALL) 保存は「判定と未検証にかかわらずレポートを保存する」に従う。(MUST) 画面は「レポートを先に保存し保存済み本文をモード分担で表示する」に従う。(SHALL)

#### Scenario: レポートの出力
- **WHEN** スキルが検証を完了する
- **THEN** `### Verdict`・`### Totals`・`### Seams`・`### Findings`・`### Next Steps` を含むレポートが出力される

#### Scenario: 判定に数えない指摘の節
- **WHEN** 範囲外の要求とまれな構成の反例がそれぞれ1件以上ある
- **THEN** レポートの `### Findings Not Counted` に、置き理由（`Next candidates`・`Rare composition`・`Pre-existing mismatch`・`Workflow work`・`Out of reverification scope`）を分けて載せ、判定の集計には数えない

#### Scenario: 該当が無いことも書く
- **WHEN** `Findings Not Counted` が0件である
- **THEN** その節に該当が無い旨が書かれる

#### Scenario: 未検証の項目の節
- **WHEN** 環境が拒んで実行できなかったスイートが1件以上ある
- **THEN** レポートの `### Unverified Items` に、そのスイートと実行できなかった理由、決着に必要な環境が書かれ、`### Totals` の未検証の件数と一致する

#### Scenario: 本文で実現するシナリオを集計に数える
- **WHEN** 実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオについて、本文の規定だけで記録して検証を完了する
- **THEN** 集計のシナリオの挙動確認にその1件が数えられ、実機観測の追加と自動テストの欠落は指摘しない

#### Scenario: 保存手段が有効なら本文を渡す
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** スキルが検証を完了した
- **THEN** 本文をチャットへ先に出さずそのまま保存手段へ渡し、保存成功後に保存先パスを報告する。画面の検証レポートは「レポートを先に保存し保存済み本文をモード分担で表示する」のモード分担保証に従って表示され、モデルに全文の再出力は要求されない

#### Scenario: 対象未固定で拒否されたら開き直しを案内する
- **GIVEN** 検証対象が未固定で、保存手段が有効である
- **WHEN** 保存手段が対象未固定の理由を返した
- **THEN** 別の変更へ保存せず、保存を再試行せず、本文を出力したまま、変更名を第1引数にしてこのスキルを開き直すよう利用者に伝えて終わる

#### Scenario: 保存手段が無効な環境では出力で終わる
- **GIVEN** 検証レポートの保存手段が有効でない
- **WHEN** スキルが検証を完了した
- **THEN** 従来どおり本文を出力して終わり、検証を失敗として扱わない

#### Scenario: 引数なしで対象が一意なら確認せずに始める
- **GIVEN** 検証レポートの保存手段が有効であり、アクティブな変更が1件だけである
- **WHEN** 利用者が変更名の引数なしで開く
- **THEN** 確認を待たずに検証が始まり、対象名と検証・保存で使う同一の変更が示される

#### Scenario: 保存に失敗してもレポート内容は失わない
- **GIVEN** 保存手段が有効で、保存先へ書き込めない
- **WHEN** 保存手段が失敗理由を返した
- **THEN** 同じ本文を画面へ表示し、失敗理由も示すが、保存済みとは報告せず、保存のためだけにモデルの再実行を要求しない

#### Scenario: 実機観測が無くても本文の規定だけで集計する
- **WHEN** 本文で実現するシナリオに本文の規定があり、実機での観測が記録されていない
- **THEN** その1件は集計のシナリオの挙動確認に数えられ、観測の追加は求められない

### Requirement: 検証レポートを証拠の読み取りに含めない
スキルは、検証の前収集（未追跡ファイルの内容収集と差分収集）で、対象変更ディレクトリの検証レポートファイル（ `verify<N>.md` と `d-verify<N>.md` の系列）を内容として読み取って、実装の証拠として扱ってはならない。(MUST) verify 系列のレポートは verify との突き合わせ段階でのみ読む。

#### Scenario: 未追跡の検証レポートは証拠に入らない
- **GIVEN** 対象変更ディレクトリに未追跡の `verify1.md` がある
- **WHEN** スキルが深層検証の前収集を行う
- **THEN** `verify1.md` の内容は実装の証拠として収集・引用されない

#### Scenario: 突き合わせでは明示的に読む
- **WHEN** スキルが verify との突き合わせを行う
- **THEN** verify 系列のレポートをその段階で読み、比較結果をレポートに反映する

### Requirement: 差分の意図からの照合

スキルは、`changeRoot` に `intent.md` があれば、`## Original Request` を根拠に差分の各変更を `## Anchor`・`In scope`・`## Completion Criteria` のいずれかへ照合する。(SHALL)
辿れない挙動変更は `Next candidates` として報告し、WARNING として扱う。(MUST)
`Out of scope` は 3 節に優先し、反する挙動変更を範囲外として報告する。(MUST)
範囲外の要求の重大度と置き場は `範囲の基準と判定に数えない指摘` に従う。(MUST)
この照合は既存の判定を弱めない。(MUST NOT)
既存の判定と重なる項目は既存の指摘だけを残し、意図から辿れない場合と `Out of scope` に反する場合だけ、重大度・判定を保ったまま意図の指摘を併記する。(MUST)
`intent.md` が無い change では照合しない。(MUST NOT)
4 項目の行数が 60 行を超える場合は超過を指摘として報告する。(SHALL)

#### Scenario: 差分が意図の範囲に収まる
- **WHEN** 差分の各変更が `intent.md` の項目から辿れ、`intent.md` の `Out of scope` に反しない
- **THEN** 意図からの照合を理由にした指摘は出ない

#### Scenario: 意図の外の挙動変更は WARNING
- **WHEN** 差分に、`intent.md` のどの項目からも辿れない挙動変更がある
- **THEN** その変更が `Next candidates` として WARNING で報告される

#### Scenario: やらないことに反する挙動変更は範囲外
- **WHEN** 差分の挙動変更が `intent.md` の `Out of scope` に反し、`## Anchor`・`In scope`・`## Completion Criteria` には沿っている
- **THEN** その変更が範囲外として報告される。既存の判定も同じ変更を指摘しているときは、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 意図に沿う差分は既存の指摘だけを残す
- **WHEN** 差分に spec 外の挙動変更があり、その変更が `intent.md` の項目から辿れ、`intent.md` の `Out of scope` に反しない
- **THEN** その変更は従来どおり CRITICAL として報告され、意図の照合を理由に重大度が下がらず、意図の指摘は併記されない

#### Scenario: 意図の側にも独立した指摘があるときだけ併記する
- **WHEN** 差分に spec 外の挙動変更があり、その変更が `intent.md` のどの項目からも辿れない、または `Out of scope` に反する
- **THEN** その変更は従来どおり CRITICAL として報告され、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 範囲外の要求は次の候補
- **WHEN** 指摘が `intent.md` の範囲外の機能または保証を求める
- **THEN** その指摘は CRITICAL にされず、`### Findings Not Counted` の `Next candidates` として報告され、判定を変えない

#### Scenario: 意図の無い change では照合しない
- **GIVEN** 対象 change に `intent.md` が無い
- **WHEN** 深い検証を実行する
- **THEN** 意図からの照合は行われず、従来どおり差分が要件・タスク・設計判断と照合される

#### Scenario: 行数超過の指摘
- **WHEN** 対象 change の `intent.md` の 4 項目が合計 61 行である
- **THEN** レポートに、上限 60 行に対する超過の指摘が現れる

### Requirement: 範囲の基準と判定に数えない指摘

範囲の基準は、対象 change に `intent.md` があればそれ、無ければ proposal の Why と What Changes とする。(SHALL) 基準は既にある成果物と差分から決め、そのためにファイル・設定・外部コマンドを足さない。(MUST)
基準外の機能・保証を求める指摘と、まれな構成だけの指摘は `### Findings Not Counted` に分け、`Next candidates` と `Rare composition` を区別して残す。範囲内は通常の指摘にその重大度のまま残す。(MUST) この欄は判定と archive 可否に数えない。(MUST) 次の候補・まれな構成が機械的な停止条件または CRITICAL の 4 種類と重なれば CRITICAL として数える。(MUST) `Pre-existing mismatch` は `基点からある不一致を判定に数えない` に従う。(MUST) 優先規則と機械的な停止条件、4 種類、WARNING 例示の関係は「重大度」の 1 か所に書き、観点の節は重大度を決めない。(MUST)

#### Scenario: intent.md が基準になる
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** `intent.md` の `## Anchor`、`In scope`、`## Completion Criteria` のいずれからも辿れない保証を求める指摘を立てる
- **THEN** その指摘は `### Findings Not Counted` の `Next candidates` に載り、CRITICAL にならず、判定を変えない

#### Scenario: intent.md が無い change の基準
- **GIVEN** 対象 change に `intent.md` が無い
- **WHEN** proposal の Why と What Changes のいずれからも辿れない機能を求める指摘を立てる
- **THEN** その指摘は `### Findings Not Counted` の `Next candidates` に載り、CRITICAL にならず、判定を変えない

#### Scenario: まれな構成の反例
- **WHEN** 利用者の通常の使い方と変更が述べたシナリオのどちらでも起きず、まれな構成でのみ起きる反例を見つける
- **THEN** その指摘は `### Findings Not Counted` の `Rare composition` に載り、CRITICAL にならず、判定を変えない

#### Scenario: 停止条件と重なったら停止条件を優先する
- **WHEN** まれな構成でしか起きないセキュリティ上の問題を、範囲の基準から辿れる実装に見つける
- **THEN** その指摘は CRITICAL として報告され、`### Findings Not Counted` には載らない

#### Scenario: 基準内の本当の破綻は数える
- **WHEN** 範囲の基準から辿れる変更の実装に、通常の使い方で起きる破綻経路がある
- **THEN** その指摘は CRITICAL として報告され、判定は FAIL になる

#### Scenario: 観点固有の節が重大度を下げない
- **WHEN** spec に書かれていないエッジケースとして、通常の使い方で破綻する問題を見つける
- **THEN** その指摘は 4 種類に当たるため CRITICAL になり、`B-2` の記述によって WARNING に下げられない

#### Scenario: 観点固有の節が重大度を上げない
- **WHEN** 片方だけを直すと診断文が食い違う重複を見つけるが、機械的な停止条件と 4 種類には当たらない
- **THEN** その指摘は WARNING にとどまり、`B-7` の記述によって CRITICAL に上げられない

#### Scenario: 既存の不一致は次の候補と分けて載せる
- **WHEN** `基点からある不一致を判定に数えない` の 3 つの条件をすべて確かめた指摘を見つける
- **THEN** その指摘は置き理由 `Pre-existing mismatch` で `### Findings Not Counted` に載り、`Next candidates`・`Rare composition` とは別の理由として示される

### Requirement: 機械的な停止条件

スキルは、次の機械的な停止条件に当たる指摘を今までどおり CRITICAL として判定に数えなければならない。(SHALL) `openspec validate <change> --strict` の失敗、全テストと `must` 規約の検査の失敗、成果物で説明されていないテストと規約検査の弱体化、挙動を変える spec 外の変更、通常の完了済みタスクと「タスクの完了確認」のワークフロー作業を先に外し、さらに「実行不能な確認だけが残るタスクの WARNING 化」を満たす残確認を除いた未完了タスクと実装の無い完了済みタスク。

#### Scenario: テストの弱体化は CRITICAL のまま
- **WHEN** 成果物で説明されていないテストの削除またはアサーションの緩和を発見する
- **THEN** その指摘は CRITICAL として報告され、判定は FAIL になる

#### Scenario: 機械的な停止条件は CRITICAL のまま
- **WHEN** 挙動を変える spec 外の変更、または `Workflow work` でも a〜c を満たす残確認でもない未完了のタスクを発見する
- **THEN** その指摘は CRITICAL として報告され、判定は FAIL になる

#### Scenario: 実行不能な確認だけのタスクは停止条件から除く
- **WHEN** 未完了タスクが「実行不能な確認だけが残るタスクの WARNING 化」を満たす
- **THEN** そのタスクは停止条件に数えられず、CRITICAL として判定されない

### Requirement: CRITICAL の認定範囲

機械的な停止条件に当たらない指摘の CRITICAL は、通常の使い方または変更が specs・design・tasks に述べたシナリオで起きる破綻、archive 時の spec の欠落・破損、テストまたは規約検査の弱体化、セキュリティ上の問題の 4 種類に限定し、当たらない指摘は WARNING、SUGGESTION、または SPEC に下げなければならない。(MUST) `Pre-existing mismatch` は 4 種類に当たっても CRITICAL にしない。(MUST NOT) 前回または前段の指摘への対応で増えた間接層、条件、例外は、停止条件と 4 種類に当たらない限り CRITICAL にしてはならない。(MUST NOT)

#### Scenario: 4 種類に当たらない指摘は下げる
- **WHEN** 変更に関係する境界条件や横断的な観点の改善案を見つけ、機械的な停止条件と 4 種類のどれにも当たらない
- **THEN** その指摘は WARNING または SUGGESTION として報告され、判定は FAIL にならない

#### Scenario: 指摘への対応で増えた構造は材料にしない
- **WHEN** 前回の CRITICAL を解消するために増えた条件分岐を、前回の指摘とは別の観点で調べる
- **THEN** その分岐は機械的な停止条件と 4 種類に当たらない限り CRITICAL にされず、design への追記を推奨に示す

#### Scenario: 既存の不一致は 4 種類に当たっても CRITICAL にしない
- **WHEN** 通常の使い方で起きる表示の不一致が、`基点からある不一致を判定に数えない` の 3 つの条件をすべて満たす
- **THEN** その指摘は CRITICAL にされず、`### Findings Not Counted` に置き理由 `Pre-existing mismatch` で載る

### Requirement: 推奨の形

スキルは、直し方を決めた指摘の推奨に、欠陥を取り除く最小の修正を 1 つだけ書かなければならない。(MUST) 選択肢と `Out of scope` は `needs user decision` の項目にだけ示し、そこでは最小の修正を最初に示し、`Out of scope` を採った場合に挙動・スコープ・残る重複として何が残るかを 1 文で示さなければならない。(MUST)

#### Scenario: 決めた推奨は 1 つ
- **WHEN** WARNING の推奨を書き、規則で直し方が決まる
- **THEN** 欠陥を取り除く最小の修正が 1 つだけ書かれ、より広い修正と `Out of scope` は並ばない

#### Scenario: 対象外にするは聞く項目にだけ示す
- **WHEN** `- Ruling: needs user decision` の SPEC の選択肢を書く
- **THEN** 最小の修正が最初に書かれ、選択肢に `Out of scope` が含まれ、採った場合に挙動・スコープ・残る重複として何が残るかが 1 文で書かれている

### Requirement: SPEC の認定範囲

スキルは、次に当たる指摘だけを SPEC として報告しなければならない。(MUST) 変更内の差分 spec（`openspec/changes/<change>/specs/` 配下）の矛盾・欠落・曖昧さ、実装のほうが妥当で spec を改めるべき箇所、design に Decision の無い継ぎ目と Decision と形が違う継ぎ目、`must` 規約の違反を検出できなかった検査の不足。
design・tasks・proposal・`intent.md` の古い記述、実在しない名前への言及、矛盾は、SPEC にせず WARNING とし、修正先を「文書のみ」と書かなければならない。(MUST)

#### Scenario: 文書だけの古い記述は WARNING
- **WHEN** design.md が、実装で改名された関数の古い名前に言及している
- **THEN** その指摘は SPEC ではなく WARNING として報告され、修正先は「文書のみ」と書かれ、判定は BLOCKED にならない

#### Scenario: 文書の中の矛盾は WARNING
- **WHEN** design.md の Decision と tasks.md のタスクが、同じ処理に異なる手順を書いている
- **THEN** その指摘は SPEC ではなく WARNING として報告され、修正先は「文書のみ」と書かれ、判定は BLOCKED にならない

#### Scenario: 差分 spec の矛盾は SPEC
- **WHEN** 変更内の差分 spec の 2 つのシナリオが、同じ条件に異なる結果を求めている
- **THEN** その指摘は SPEC として報告され、archive に進めない

### Requirement: CRITICAL の満たされていない条件

スキルは、CRITICAL の各項目に、根拠（再現の経路）に加えて「満たされていない条件」として、どの比較・状態・前提が欠けているかを 1 文で書かなければならない。(MUST) CRITICAL の推奨に書く最小の修正は、その条件を満たす修正でなければならない。(MUST)

#### Scenario: 条件を満たす修正を先に示す
- **WHEN** ある入力でだけ失敗する CRITICAL を報告し、その原因が比較の欠落である
- **THEN** 項目に欠けている比較が「満たされていない条件」として 1 文で書かれ、推奨はその比較を加える修正であり、その入力だけを避ける修正ではない

### Requirement: 修正指示と次の手順

スキルは `### Next Steps` の後に `### Fix Instructions` を置き、直す項目を apply に貼れる文で書く。(MUST) 直す項目は CRITICAL・`decided` の SPEC・`Documents only` の WARNING に限り、挙動を変える WARNING・SUGGESTION・`Findings Not Counted` は ID だけ `## Not Fixing` に並べる。例外は、当該 CRITICAL を検査するテスト不足 WARNING を一緒に直すことだけである。(MUST) CRITICAL は修正前に失敗し後に通る回帰テストを含む。`needs user decision` の SPEC は載せず、回答が書かれたら直す。(MUST) FAIL では直す項目だけ apply で直し再検証モードで実行するよう示し、PASS WITH WARNINGS では文書だけの WARNING を直したら再検証せず archive へ進んでよい。(SHALL)

#### Scenario: 挙動を変える WARNING は直す項目に入れない
- **WHEN** CRITICAL が 1 件、挙動を変える WARNING が 1 件、修正先が `Documents only` の WARNING が 1 件あり、SPEC が無い
- **THEN** `Fix Instructions` の文の直す項目には CRITICAL と `Documents only` の WARNING が載り、挙動を変える WARNING は `## Not Fixing` に ID だけが載る

#### Scenario: 利用者の判断が要る SPEC は直す項目に入れない
- **WHEN** `- Ruling: needs user decision` の SPEC が 1 件ある
- **THEN** その SPEC は直す項目に入らず、`Fix Instructions` の文に問いと選択肢と、回答が書き足されたときだけ直す旨が書かれる

#### Scenario: CRITICAL の項目に回帰テストを含める
- **WHEN** CRITICAL の修正がテストで検査できる
- **THEN** 直す項目の CRITICAL に、修正前に失敗し修正後に通る回帰テストが含まれる

#### Scenario: CRITICAL を検査するテストの不足の WARNING は一緒に直す
- **WHEN** 直す項目の CRITICAL を検査するテストの不足が WARNING にある
- **THEN** その WARNING は直す項目に載り、`## Not Fixing` には載らない

#### Scenario: 回帰テストの対象外と理由
- **WHEN** 修正が文書だけ、またはシナリオがモデルへの指示文で実現される、または自動テストにできない
- **THEN** 回帰テストは直す項目に含まれず、自動テストにできない場合だけその理由が書かれる

### Requirement: 修正指示の文の形

スキルは `Fix Instructions` の 1 行目を `/skill:openspec-apply-change <change>` とし、続けて下に無い修正・リファクタ・テストの追加をしないこと、`intent.md` を変えないことを書く。(MUST) 禁止は直す項目に書かれていない修正・リファクタ・テストの追加を対象にする。(MUST) 末尾には `openspec validate <change> --strict` と Phase A のテストコマンドを実行し項目ごとに報告し、git 操作・archive・sync をしないことを書く。未検証時の B-1 指紋計算内の読み取りだけは例外とする。(MUST) 全体テストか検査が未検証なら、他を終えてから suite-run.log を作り、Phase B-1 の指紋計算コマンドを当該 change 名入りで載せ、前後の指紋を確かめ、一致したときだけ 1 行目は指紋のみ、続けてコマンド・結果を書く。直す項目・判断事項・未検証が無ければ文を作らず、未検証だけが残れば When done を含む文を出す。(MUST)

#### Scenario: そのまま貼れる文
- **WHEN** 判定が FAIL である
- **THEN** `Fix Instructions` の文は `/skill:openspec-apply-change <change>` で始まり、末尾に strict 検証とテストの実行と報告、git 操作・archive・sync をしないことが書かれる

#### Scenario: 直すものが無ければ文を作らない
- **WHEN** 判定が PASS である
- **THEN** `### Fix Instructions` には文が無く、直す項目が無い旨が書かれる

#### Scenario: 文書だけの WARNING を直したら再検証しない
- **WHEN** 判定が PASS WITH WARNINGS で、WARNING がすべて修正先 `Documents only` である
- **THEN** `### Next Steps` に、それらを直した後は再検証せずに archive に進めてよいと書かれる

#### Scenario: 項目に書いたテストは禁止の対象外
- **WHEN** 直す項目に回帰テストが書かれている
- **THEN** そのテストの追加は「下に無い修正・リファクタ・テストの追加をしない」の禁止に当たらず、直す項目のまま残る

#### Scenario: 未検証なら When done に suite-run.log の作成を書く
- **WHEN** 全体テストまたは検査が未検証である
- **THEN** `Fix Instructions` の文の末尾に、suite-run.log の作成と Phase B-1 の指紋の計算コマンドが書かれ、ほかの変更をすべて終えてから実行し、実行の前後で指紋が一致したときだけ、1 行目に指紋、続けてコマンドと結果を書くことが書かれる

### Requirement: 決め方の規則

スキルは、指摘の推奨と SPEC の直し方を、利用者に聞く前に次の規則を上から順に当て、最初に決まったもので決めなければならない。(MUST)
1. 範囲の基準が決めていれば、それに従う。
2. 本仕様、design の Decision、規約正本の現行の規約が決めていれば、それに合わせ、規約正本は変えない。
3. 通常の使い方で起きる破綻は欠陥のある側を直し、利用者の通常の使い方では通らない構成への約束は、仕組みを足さずに絞る。セキュリティ上の問題と、利用者が書いたファイルが失われる問題は絞らない。
4. 残れば、新しい層・継ぎ目・検査・テスト・設定を足さない最小の修正を採る。Decision の無い継ぎ目は、無くても範囲の基準を満たせるなら取り除き、必要なら design に Decision を追記する。
5. 範囲の基準から辿れないものは次の候補にする。

規則で決めた推奨には、使った規則の番号を添えなければならない。(MUST)

#### Scenario: まれな構成への約束は絞る
- **WHEN** 差分 spec が、書き込みの途中の I/O 失敗でも生成し直せる出力ファイルを保つと約束し、実装がそれを満たさない
- **THEN** その指摘は CRITICAL のまま報告され、推奨は一時ファイルなどの仕組みを足さずに差分 spec と design の約束を絞る修正で、規則 3 の番号が添えられる

#### Scenario: 利用者が書いたファイルの消失は絞らない
- **WHEN** 同じ約束が、利用者が書いた `intent.md` の正本についてのものである
- **THEN** 推奨は約束を絞る修正にならず、最小の実装修正になる

#### Scenario: 直し方を 1 つに決める
- **WHEN** CRITICAL の直し方が 2 つ考えられ、design の Decision が一方に沿う
- **THEN** 推奨にはその 1 つだけが規則 2 の番号とともに書かれ、もう一方は並ばない

### Requirement: 利用者の判断が要る SPEC

スキルは、次のどれかに当たる SPEC だけを `needs user decision` とし、直し方を決めずに問いと選択肢を示さなければならない。(MUST) 規則 1〜4 で 1 つに決まらず、どの案を採るかで利用者から見える挙動（画面、出力、操作の手順）が変わる場合。直すには `intent.md` の範囲を変える必要がある場合。BREAKING を受け入れるかを決める必要がある場合。規約正本の `must` の規約か許可表を変えないと直せない場合。
それ以外の SPEC は `decided` とし、決めた直し方を推奨に書かなければならない。(MUST)

#### Scenario: Decision が決める矛盾は決定
- **WHEN** 差分 spec の 2 つのシナリオが同じ条件に異なる結果を求め、design の Decision が一方の結果を採っている
- **THEN** その SPEC は `decided` として、Decision に合わせる直し方が規則 2 の番号とともに `Fix Instructions` の文に載り、判定は FAIL となり BLOCKED にならない

#### Scenario: 規則で決まらない表示の違いは聞く
- **WHEN** 差分 spec の 2 つのシナリオが同じ条件に異なる表示を求め、範囲の基準・本仕様・Decision・規約のどれも一方を決めない
- **THEN** その SPEC は `needs user decision` として問いと選択肢が示され、判定は BLOCKED になる

### Requirement: モデルへの指示で実現するシナリオに自動テストを求めない

実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオについて、スキルは、その挙動を確かめる自動テストの追加を求める指摘をしてはならない。(MUST NOT) 本文にその規定があれば検証済みとして扱い、実機での観測はあれば証拠に加えてよいが求めてはならない。(MUST) 自動テストを求める指摘を立てた場合は `### Findings Not Counted` に載せなければならない。(MUST)

#### Scenario: 自動テスト要求は判定に数えない
- **WHEN** 本文で実現するシナリオの挙動を確かめる自動テストが存在しない
- **THEN** その指摘は CRITICAL・WARNING ではなく `### Findings Not Counted` に載り、判定を変えない

#### Scenario: 本文の確認と実機での観測を受理する
- **WHEN** 本文にその規定があり、実機で観測した結果が成果物に記録されている
- **THEN** そのシナリオは本文の規定だけで検証済みとして扱い、実機の観測はあれば証拠に加えてよいが求めず、自動テストの欠落を指摘しない

#### Scenario: 実機観測が無くても受理する
- **WHEN** 本文にその規定があり、実機で観測した結果が成果物に記録されていない
- **THEN** そのシナリオは検証済みとして扱い、観測の追加や自動テストの追加を求めない

### Requirement: 再検証モードで判定に数える範囲

再検証モードでは strict 検証、全テストと `must` 規約の検査、前回指摘の解消状況、変更ファイルの指摘だけを数える。(SHALL) 機械的な停止条件は未変更箇所でも数え、未解消 CRITICAL の原因の新指摘は範囲外にせずその CRITICAL に統合する。(MUST) 計上対象・停止条件・原因統合を除く新指摘は `### Findings Not Counted` に載せ、理由 `Out of reverification scope` を書く。(MUST) 引き継ぐのは箇所の結論だけ、総合判定は今回の集計で決める。(MUST) 基点が取れない場合も新指摘は数えず、候補外も同じ優先順で同じ欄に載せる。(MUST) 前回・今回とも未解消か悪化だった CRITICAL には反例ごとの修正を書かず、原因の構造・置き換え方・維持する挙動・同じ条件を破り得る入力と経路の一覧を書き、回帰テストの対象にする（対象外は修正指示に同じ）。(MUST) 必要なら design.md の Decision を直す（範囲内）。(MUST)

#### Scenario: 前回以降に変わっていない箇所の新指摘
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変わっていないファイルについて、前回に報告していない、未解消の CRITICAL の原因に当たらない新しい指摘を見つける
- **THEN** その指摘は `### Findings Not Counted` に載り、総合判定はその指摘を数えない今回の集計で決まる

#### Scenario: 前回の CRITICAL の未解消は数える
- **GIVEN** 前回のレポートに CRITICAL が記録されている
- **WHEN** その CRITICAL が解消されていない
- **THEN** それは CRITICAL として判定に数えられ、判定は FAIL になる

#### Scenario: 厳密検証とテストは常に数える
- **GIVEN** 再検証モードで前回以降に変わったファイルが無い
- **WHEN** `openspec validate <change> --strict` または全テストが失敗する
- **THEN** その失敗は CRITICAL として判定に数えられ、判定は FAIL になる

#### Scenario: 基点が取れない場合は前回レポートの場所を候補にする
- **GIVEN** 前回の検証が未コミット状態で、前回レポートに HEAD から差分の基点が取れない
- **WHEN** 前回レポートの検証対象と指摘の場所のいずれにも当たらない新しい問題を見つける（未解消の CRITICAL の原因に当たるものを除く）
- **THEN** その指摘は `### Findings Not Counted` に載り、判定は strict 検証、全テストと `must` 規約の検査、前回指摘の解消状況だけで決まる

#### Scenario: 前回レポートに HEAD の記載が無い場合も同じ候補を使う
- **GIVEN** 前回の検証レポートが渡され、検証対象に HEAD の記載が無い
- **WHEN** 前回レポートの検証対象と指摘の場所に当たらない新しい問題を見つける（未解消の CRITICAL の原因に当たるものを除く）
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` に載り、総合判定には数えない

#### Scenario: 範囲内の新指摘も再検証の対象外なら数えない
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変えていない範囲内のファイルに、範囲の基準に当たる新しい WARNING を、それが未解消の CRITICAL の原因に当たらない場合に見つける
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` に載り、WARNING の件数に入らず、総合判定は今回の集計で決まる

#### Scenario: 機械的な停止条件は再検証の対象外にしない
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変えていないファイルに、前回に報告していない挙動を変える spec 外の変更を発見する
- **THEN** その指摘は CRITICAL として判定に数え、判定は FAIL となり、`### Findings Not Counted` には載らない

#### Scenario: 未解消の CRITICAL の原因に当たる新指摘は統合する
- **GIVEN** 前回のレポートに未解消の CRITICAL がある
- **WHEN** その原因に当たる新しい指摘を前回以降に変わっていない箇所で見つける
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` には載らず、その CRITICAL に統合され、判定に数えられる

#### Scenario: 2 回続けて未解消の CRITICAL には構造の修正を書く
- **GIVEN** 前回のレポートと今回の検証の双方で未解消か悪化だった CRITICAL がある
- **WHEN** その CRITICAL の推奨を書く
- **THEN** 反例ごとの修正は書かれず、原因の構造、置き換え方、維持する挙動、同じ条件を破り得る入力と経路の一覧が書かれ、一覧が回帰テストの対象とされる。一覧へのテスト追加にも対象外（文書だけの修正、モデルへの指示文シナリオ、自動テストにできないもの）が適用され、自動テストにできない場合だけ理由が書かれる

### Requirement: 判定と未検証にかかわらずレポートを保存する

保存手段が有効なとき、スキルは判定を書いたレポートの本文を、判定が FAIL・BLOCKED・UNVERIFIED であっても、未検証の項目が残っていても、保存手段へ渡さなければならない。(MUST) 判定を書いたレポートは完了した検証のレポートとして扱い、テストの未実行などを理由に保存を省いてはならない。(MUST NOT) 渡していない検証は未完了である。(MUST) レポート本文を保存手段へ渡すより先に、同じ本文をチャットへ出力してはならない。(MUST NOT) 保存成功後は保存先と判定だけを伝え、全文を再出力しない。(SHALL) 保存を省略できるのは spirits の自動保存がその本文を保存したときだけである。(SHALL) 同じ本文を保存手段へもう一度渡してはならない。(MUST NOT)

#### Scenario: FAIL のレポートも保存する
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** CRITICAL が 1 件以上あり、判定が FAIL のレポートを出力した
- **THEN** その本文が保存手段へ渡され、保存先のパスが報告される

#### Scenario: 未検証が残っても保存する
- **GIVEN** 検証レポートの保存手段が有効で、環境が拒んで実行できなかったテストがある
- **WHEN** 未検証の項目を含み、判定が UNVERIFIED のレポートを出力した
- **THEN** 「テストが未実行だから」を理由に保存を省かず、本文が保存手段へ渡される

#### Scenario: 本文はチャットより先に保存手段へ渡る
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** スキルが検証を完了する
- **THEN** 本文はまず保存手段へ渡され、チャットには保存先と判定が示され、モデルに全文の再出力は要求されない

#### Scenario: 拒否されたら再試行しない
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** 保存手段が保存を拒否した
- **THEN** 拒否の理由が報告され、同じ本文で保存は再試行されず、レポート本文は未保存のままチャットへ出される

#### Scenario: 保存が失敗したあともう渡さない
- **GIVEN** 保存手段が保存の失敗理由を返した
- **WHEN** スキルがその run を終える
- **THEN** 同じ本文をもう一度保存手段へ渡さず、理由と未保存を報告して終わる

#### Scenario: 自動保存された本文はもう渡さない
- **GIVEN** spirits がその run のレポートを自動保存したことを示す通知が出ている
- **WHEN** 後続の run でスキルが続ける
- **THEN** 同じ本文を保存手段へ渡さず、保存先を報告して終わる

### Requirement: 保存手段がある環境では検証を開いた行から変更名を取る
保存手段が有効な環境では、検証を開いた行の第1引数を対象の明示入力として使わなければならない。(SHALL) 明示した変更名は完全一致の場合に限り受け付ける。(MUST) 引数がない場合も対象を省略できる。アクティブな変更が1件なら自動選択して確認なしで検証を始め、複数なら候補を表示してどれを対象にするか問い合わせ、質問で終わった run は保存義務を負わない。(SHALL) 対象は会話から推定しない。(MUST NOT) 変更名を伴わない store 指定は名前省略として扱い、同じ store の変更集合内で選ぶ。(SHALL) 解決できない対象（無効な明示名・もはや解決されない参照・CLI 失敗）は、別の候補へ切り替えずに止まる。(MUST) 自動選択した場合は対象名を表示する。(SHALL) 保存手段が無い環境では、従来どおり変更名の省略時に会話から推定する。(SHALL)

#### Scenario: 第 1 引数が変更名なら検証を始める
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** 利用者が `/skill:sprt-opsx-verify-deep <change> <前回レポートのパス>` で開き、`<change>` が `openspec list --json` の名前と完全一致する
- **THEN** その変更の検証が始まる

#### Scenario: 第 1 引数が変更名でなければ開き直しを案内する
- **GIVEN** 検証レポートの保存手段が有効である
- **WHEN** 利用者が第1引数に実在しない変更名または前回レポートのパスを置く
- **THEN** 別の候補へ切り替えずに止め、実在する変更名での開き直しを案内する

#### Scenario: 引数なしで変更が1件なら自動選択する
- **GIVEN** 検証レポートの保存手段が有効であり、アクティブな変更が1件だけである
- **WHEN** 利用者が変更名の引数なしで開く
- **THEN** その変更を確認なしで対象に固定し、検証を始め、対象名を表示する

#### Scenario: 引数なしで変更が複数ならどれを対象にするか問い合わせる
- **GIVEN** 検証レポートの保存手段が有効であり、アクティブな変更が複数ある
- **WHEN** 利用者が変更名の引数なしで開く
- **THEN** 候補を表示してどれを対象にするか問い合わせ、検証を開始せず、質問で終わった run は保存義務を負わない

#### Scenario: --store のみは名前省略として扱う
- **GIVEN** 検証を開いた行が store 指定を含み変更名を含まない
- **WHEN** 利用者がその行で開く
- **THEN** 名前省略として扱い、同じ store の変更集合内で自動選択または問い合わせる

#### Scenario: 保存手段が無い環境では従来どおり推定する
- **GIVEN** 検証レポートの保存手段が有効でない
- **WHEN** 利用者が変更名を省いて開く
- **THEN** 変更名を会話から推定し、候補が複数あれば一覧を出して利用者に選ばせる

### Requirement: 基点からある不一致を判定に数えない

スキルは、次の 3 つをすべて確かめた指摘を `### Findings Not Counted` に置き、置き理由を `Pre-existing mismatch` として後続の候補に示さなければならない。(MUST) 差分 spec の該当する文が本仕様と同じであること、その経路のコードが基点と同じように振る舞うこと、変更がその文にもそのコードにも手を入れていないこと。1 つでも確かめられない指摘と、変更がその文かコードに手を入れている指摘は、通常どおり判定に数える。(MUST) `Pre-existing mismatch` は CRITICAL の 4 種類に当たっても判定に数えず、機械的な停止条件に当たる場合だけ CRITICAL として数える。(MUST)

#### Scenario: 基点からある表示の不一致は数えない
- **GIVEN** MODIFIED の要件が本仕様の文をそのまま写し、その文と一致しない表示のコードが基点から変わっておらず、変更もその文とコードに手を入れていない
- **WHEN** その表示が要件と一致しないことを見つける
- **THEN** その指摘は `### Findings Not Counted` に置き理由 `Pre-existing mismatch` で載り、後続の候補として示され、CRITICAL・WARNING・SPEC の件数に入らない

#### Scenario: 変更が手を入れた不一致は数える
- **GIVEN** 変更が要件の該当する文、またはその経路のコードに手を入れている
- **WHEN** その文とコードの不一致を見つける
- **THEN** その指摘は通常の欄にその重大度で載り、判定に数えられる

#### Scenario: 確かめられない条件があれば数える
- **WHEN** 不一致の経路のコードが基点と同じように振る舞うかを確かめられない
- **THEN** その指摘は `Pre-existing mismatch` にされず、通常の欄で判定に数えられる

#### Scenario: 既存の不一致でも機械的な停止条件は数える
- **WHEN** 3 つの条件をすべて満たす不一致の経路で、全テストの実行が失敗する
- **THEN** テストの失敗は CRITICAL として判定に数えられ、「既存の失敗の可能性」と付記され、不一致そのものは `Pre-existing mismatch` として判定に数えない欄に載る

### Requirement: 深い検証のレポートはモデルの応答可否によらず disk に残る

保存手段が有効な環境で、スキルはレポートの保存がモデルの応答できたか否かに左右されないことを受け入れなければならない。(SHALL) スキルが保存の要否を判断してはならない。(MUST NOT) spirits が自動保存をしたあとは、その本文を再保存せず、別の内容のレポートは新しい検証で開くことを利用者に伝える。(SHALL) 検証の中断や実行環境の失敗でも保存手段は失われないため、後続の run で保存できる。(SHALL) spirits が自動保存した検証を、スキルが未完了として報告してはならない。(MUST NOT)

#### Scenario: 実行環境の失敗で保存できなくてもレポートが残る
- **GIVEN** 深い検証の run で検証の実行が失敗し、モデルが保存手段を呼ばずに終わった
- **WHEN** run が settle したあとに対象変更のディレクトリを見る
- **THEN** `d-verify<N>.md` が存在し、run に出した本文がそのまま入っている

#### Scenario: 自動保存のあとは再保存しない
- **GIVEN** 自動保存の保存先が通知されている
- **WHEN** 利用者が「続けて」と入力する
- **THEN** 同じ本文の保存は行われず、レポートの本数が増えないことを伝える

#### Scenario: 自動保存済みなら検証完了として報告する
- **GIVEN** 自動保存の保存先が通知されている
- **WHEN** 利用者が検証の結果を尋ねる
- **THEN** 保存先と判定を伝え、レポート未保存や検証未完了とは報告しない

#### Scenario: 別内容のレポートは新しい検証で開く
- **GIVEN** 自動保存された本文が意図したレポートと違う
- **WHEN** 利用者がより良いレポートを disk に残したいと求める
- **THEN** 変更名を付けてこのスキルを開き直すことを案内し、新しい検証として次の番号に保存される

#### Scenario: 中断しても保存手段が残る
- **GIVEN** 深い検証の run を利用者が中断した
- **WHEN** 後続の入力でレポート本文を保存する
- **THEN** 保存手段は呼べて、深い検証の系列の次の番号に保存される

### Requirement: 再検証モードの失敗の型の節
スキルは、再検証モードのレポートに `### Failure Patterns` を常備する。(MUST) 載せるのは、前回の CRITICAL のうち、今回の再検証で指摘が正しかったと確かめたものだけとする (解消・未解消・悪化のどれでもよい)。前回の指摘が誤りだったものと、その change に固有でほかの change では起こり得ないものは載せない。1 件 1 行で、型の名前、効く工程 (propose / review / apply のうち 1 つ以上を `, ` で並べる)、次に避けるための 1 文、前回レポートの ID の 4 項目を、保管と同じ ` | ` 区切りの形で書く。保管の行が持つ change 名一覧と日付は書かず、記録時に固定済みの対象 change 名と保存日が補われて保管の 5 項目形へ展開される。既にある型に当たるときは同じ名前を使い、当たる型が無いときだけ新しい名前を付ける。該当が無くても `None` と書く。通常モードのレポートにはこの節を入れない。(MUST NOT) 渡された名前の一覧は型の命名にだけ使い、指摘と判定の根拠にしない。

#### Scenario: 確かめた CRITICAL が載る
- **GIVEN** 再検証モードで、前回の CRITICAL のうち 2 件が正しかったと確かめ (1 件解消・1 件未解消)、1 件は誤りだった
- **WHEN** レポートを作る
- **THEN** 正しかった 2 件だけの型が `### Failure Patterns` の節に名前・工程・避け方・前回レポートの ID の 4 項目で並び、誤りの 1 件は載らない

#### Scenario: 既にある型名をそのまま使う
- **GIVEN** run に渡された型の名前の一覧に当たる失敗が見つかった
- **WHEN** `### Failure Patterns` の節を書く
- **THEN** 新しい名前を付けず、渡された名前をそのまま使う

#### Scenario: 該当なしも書く
- **WHEN** 再検証で前回 CRITICAL のうち正しかったと確かめたものが 0 件である
- **THEN** その節に `None` が書かれる

#### Scenario: 通常モードには出ない
- **WHEN** 通常モードの深い検証のレポートを作る
- **THEN** `### Failure Patterns` の節は入らない

#### Scenario: run の応答にも節を残す
- **GIVEN** 再検証 run が保存手段を通さず最終回答だけで終わったので自動保存される
- **WHEN** 自動保存の本文を見る
- **THEN** `### Failure Patterns` の節が本文の一部として残っている (記録は保存された本文のその節から行われる)

### Requirement: 実行不能な確認だけが残るタスクの WARNING 化
スキルは、通常の完了済みタスクと既存の `Workflow work` を CRITICAL の対象から先に外し、残る未完了タスクについて次の a〜c をすべて満たすものを CRITICAL でも未検証でもなく、修正先 `Documents only` の WARNING として報告しなければならない。(MUST) a. 実装が見つかり、関係する差分 spec の挙動が B-2・B-3 で確認できている。b. 残りがこの環境で実行できない確認だけであり、今回の run のコマンドと結果、または後の工程を待つというタスクの文言で示せる。c. strict 検証・全テスト・`must` 規約の検査ではない。単に未実施であることや別環境待ちと書かれているだけでは条件 b を満たさない。(MUST) a〜c を 1 つでも満たさない未完了タスクは CRITICAL とし、WARNING を優先してはならない。(MUST)

#### Scenario: 3.1 の実機観測 5 項目だけが残るタスクは WARNING
- **GIVEN** タスク 3.1 がスキル本文の変更に実機観測 5 項目を求め、実装と差分 spec の挙動は B-2・B-3 で確認でき、今回の run でその観測を試したコマンドが必要な実行手段の欠如を示すエラーを返し、この環境で実行できないことがコマンドと結果で確認できている
- **WHEN** スキルがタスクの完了を確認する
- **THEN** そのタスクは CRITICAL でも未検証でもなく、修正先 `Documents only` の WARNING として報告される

#### Scenario: 2.2 の新しい rootless Podman 実測だけが残るタスクは WARNING
- **GIVEN** タスク 2.2 の残りが新しい rootless Podman での実測だけであり、実装と差分 spec の挙動は B-2・B-3 で確認でき、今回の run で `command -v podman` が終了コード 1 を返して `podman` が見つからないことが確認できている
- **WHEN** スキルがタスクの完了を確認する
- **THEN** そのタスクは修正先 `Documents only` の WARNING として報告される

#### Scenario: 条件を 1 つでも満たさなければ CRITICAL のまま
- **WHEN** `Workflow work` と通常の完了済みタスクを除く未完了タスクについて、実装が見つからない、または実行可能な確認が残っている、または strict 検証・全テスト・`must` 規約の検査である
- **THEN** そのタスクは今までどおり CRITICAL として報告され、判定は FAIL になる

### Requirement: 実行不能な確認の移動の推奨
スキルは、前件の WARNING の推奨を 1 つに固定し、その確認を `## Workflow follow-up` に移して確かめたことと未確認のことを書かせなければならない。(MUST) タスク全体がその確認だけなら行ごと移す。(MUST) `Fix Instructions` ではその確認の実行を指示してはならない。(MUST NOT) チェックが `[ ]` でも `[x]` でも同じ扱いとし、再検証モードでも同じ基準で判定しなければならない。(MUST) この a〜c による重要度の判定は前回指摘の再判定にも同じ基準で適用するが、再検証の集計範囲は「再検証モードで判定に数える範囲」の既存規則を変えず、未変更箇所の新指摘は `Out of reverification scope` として集計対象外とする。(MUST) intent.md や design に同じ確認が書かれていても同じ扱いとし、intent.md は変えず利用者にも聞かない。(MUST) design の古い記述は同じ WARNING で直さなければならない。(MUST)

#### Scenario: Workflow follow-up への移動だけを推奨する
- **WHEN** 実装と差分 spec の挙動が確認でき、残りがこの環境で実行できない確認だけである
- **THEN** 推奨は `## Workflow follow-up` への移動と確かめたこと・未確認のことの記載だけであり、`Fix Instructions` はその確認の実行を指示しない

#### Scenario: チェックの有無と再検証モードで判定を変えない
- **WHEN** その確認のチェックが `[ ]` または `[x]` であり、再検証モードで前回指摘を再判定する
- **THEN** 同じ a〜c の基準で同じ WARNING として報告されるが、前回以降に変わっていない箇所の新指摘は「再検証モードで判定に数える範囲」に従い `Out of reverification scope` として `### Findings Not Counted` に載り、WARNING の件数には数えない

#### Scenario: intent.md と design の同じ確認も同じ扱いにする
- **WHEN** intent.md や design にこの環境で実行できない同じ確認が書かれている
- **THEN** intent.md は変えず利用者に聞かず、design の古い記述は同じ `Documents only` の WARNING で直すよう書かれる

### Requirement: 通常モードの観点の並列分担
スキルは、tsrepl のツール説明に `parallel` の案内があるときだけ、通常モードの観点を「B-2・B-3」「B-4・B-5」「B-7」の 3 つの子に分け、親が準備を終えた後に 1 つのセルで `Promise.allSettled` を使い `rlm(prompt, { parallel: true, maxDepth: 1 })` で起動しなければならない。(SHALL) 案内が無い環境では 1 人で全観点を見る。(SHALL) 順序は Phase A、B-0、B-1、子の起動、残りとし、B-1 のテストは親が 1 回だけ行い、子が動いている間はテストを走らせない。(MUST) 再検証モードは変えない。(MUST)

#### Scenario: parallel の案内がある環境での分担
- **WHEN** tsrepl のツール説明に `parallel` の案内があり、通常モードで検証する
- **THEN** 「B-2・B-3」「B-4・B-5」「B-7」の 3 子が起動し、順序は Phase A、B-0、B-1、子の起動、残りになる

#### Scenario: parallel の案内が無い環境
- **WHEN** tsrepl のツール説明に `parallel` の案内が無い
- **THEN** 観点を分けず、今までどおり 1 人で全観点を見る

#### Scenario: 子が動いている間のテスト
- **WHEN** 3 つの子が起動している
- **THEN** 親は B-1 のテストを 1 回だけ実行しており、子の稼働中はテストを走らせない

#### Scenario: 再検証モードは変えない
- **WHEN** 前回の深い検証レポートが渡され再検証モードで検証する
- **THEN** 観点の並列分担は行わず、再検証モードの手順は変更しない

### Requirement: 並列検証の子への渡し方と返り値
スキルは、子へ SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報だけを渡し、観点の本文を prompt に写してはならない。(MUST NOT) 子には verify と d-verify のレポートを読ませず、ファイルの作成・変更、テストの実行、担当外の観点の指摘を禁じる。(MUST NOT) 観点ごとに場所・問題 1 文・根拠・確信の度合いを返させ、問題が無い観点は「問題なし」と返させ、重大度・指摘の ID・直し方は書かせない。(SHALL)

#### Scenario: 子へ渡す情報
- **WHEN** 親が 3 つの子を起動する
- **THEN** SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報が渡され、観点の本文と verify / d-verify のレポートは渡されない

#### Scenario: 子への禁止
- **WHEN** 子が担当観点を読む
- **THEN** ファイルの作成・変更、テストの実行、担当外の観点の指摘、verify と d-verify のレポートの閲覧を行わない

#### Scenario: 子の返り値
- **WHEN** 子が担当観点の読み取りを終える
- **THEN** 観点ごとに場所・問題 1 文・根拠・確信の度合いを返し、問題が無い観点は「問題なし」と返し、重大度・指摘の ID・直し方は含まない

### Requirement: 並列検証の親の確認と失敗の扱い
スキルは、B-6、Intent の照合、Phase C、判定、レポートの保存を親が行い、子の指摘の根拠を自分で開いて確かめてから採らなければならない。(MUST) 子が例外、打ち切り、途中結果で終わった観点は親が自分で見て、子を起動し直さない。(MUST NOT)

#### Scenario: 根拠の確認と親の担当
- **WHEN** 子から指摘が返る
- **THEN** 親は根拠を自分で開いて確かめてから採り、B-6、Intent の照合、Phase C、判定、レポートの保存を親が行う

#### Scenario: 失敗した観点の扱い
- **WHEN** いずれかの子が例外、打ち切り、または途中結果で終わる
- **THEN** 親がその観点を自分で見て処理し、同じ観点の子を起動し直さない
