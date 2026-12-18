# Spec Delta

## MODIFIED Requirements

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

### Requirement: タスクの完了確認
スキルは、tasks のチェックボックスを数え、未完了のタスクを検出しなければならない。(SHALL)
未完了のタスク、およびチェック済みだが実装が見つからないタスクは CRITICAL として報告しなければならない。(MUST)
ただし、この深い検証そのものの実行、または archive・sync・本仕様への同期を完了条件とし、本文にこのスキル名・deep verify・archive・sync のいずれかが明記された未完了のタスク（`Workflow work`）は、CRITICAL にせず `### Findings Not Counted` に置き理由 `Workflow work` で載せなければならない。(MUST) 明記の無い未完了のタスクは CRITICAL のままとする。(MUST)

#### Scenario: 未完了タスクの検出
- **WHEN** tasks に未完了のチェックボックスが残っている
- **THEN** そのタスクが CRITICAL として報告される

#### Scenario: ワークフロー作業のタスクは判定に数えない
- **GIVEN** tasks に「`/skill:sprt-opsx-verify-deep` で深い検証を実行する」と「change を archive する」が未完了で残り、ほかのタスクは完了している
- **WHEN** スキルがタスクの完了を確認する
- **THEN** 2 件は CRITICAL にされず、`### Findings Not Counted` に置き理由 `Workflow work` で載り、判定を FAIL にしない

#### Scenario: 明記の無い未完了タスクは CRITICAL のまま
- **WHEN** 本文にこのスキル名・deep verify・archive・sync のいずれも明記されていない「全体の動作を最終確認する」が未完了で残っている
- **THEN** そのタスクは CRITICAL として報告され、判定は FAIL になる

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
スキルは検証結果をレポート出力する。(SHALL) 節は `### Verdict`、`### Totals`（テスト・規約・未検証・要件・シナリオ・spec 外・継ぎ目・重複・タスク）、`### Seams`、`### Findings`（CRITICAL/WARNING/SPEC/SUGGESTION）、`### Findings Not Counted`、`### Unverified Items`、`### Comparison with verify1`、`### Next Steps`、`### Fix Instructions` を含む。(MUST) Findings Not Counted と Unverified Items は常備し、無ければその旨を書く。(MUST) 本文実現のシナリオは本文の規定と実機の観測で数える。(SHALL) 指摘には `file:line` と具体的な推奨を付ける。(SHALL) 保存は「判定と未検証にかかわらずレポートを保存する」に従う。(MUST) 画面は「レポートを先に保存し保存済み本文をモード分担で表示する」に従う。(SHALL)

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
- **WHEN** 実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオについて、本文の規定と実機での観測を記録して検証を完了する
- **THEN** 集計のシナリオの挙動確認にその1件が数えられ、自動テストの欠落は指摘しない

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

### Requirement: 修正指示と次の手順

スキルは、レポートの `### Next Steps` の後に `### Fix Instructions` を置き、直す項目を、apply の入力欄にそのまま貼れる 1 本の文として書かなければならない。(MUST) 直す項目は CRITICAL、`decided` の SPEC、`Documents only` の WARNING に限り、挙動を変える WARNING・SUGGESTION・`Findings Not Counted` は ID だけを `## Not Fixing` に並べる。(MUST) `needs user decision` の SPEC は直す項目に入れず、問いと選択肢を示し、回答が書き足されたときだけ直すと書く。(MUST)
`### Next Steps` の FAIL では、`Fix Instructions` の項目だけを apply で修正し、再検証モードで実行するよう示す。(SHALL) PASS WITH WARNINGS では、文書だけの WARNING を直した後は再検証せずに archive に進めてよいと示す。(SHALL)

#### Scenario: 挙動を変える WARNING は直す項目に入れない
- **WHEN** CRITICAL が 1 件、挙動を変える WARNING が 1 件、修正先が `Documents only` の WARNING が 1 件あり、SPEC が無い
- **THEN** `Fix Instructions` の文の直す項目には CRITICAL と `Documents only` の WARNING が載り、挙動を変える WARNING は `## Not Fixing` に ID だけが載る

#### Scenario: 利用者の判断が要る SPEC は直す項目に入れない
- **WHEN** `- Ruling: needs user decision` の SPEC が 1 件ある
- **THEN** その SPEC は直す項目に入らず、`Fix Instructions` の文に問いと選択肢と、回答が書き足されたときだけ直す旨が書かれる

### Requirement: 修正指示の文の形

スキルは、`Fix Instructions` の文の 1 行目を `/skill:openspec-apply-change <change>` とし、続けて、下に無い修正・リファクタ・テストの追加をしないこと、`intent.md` を変えないことを書かなければならない。(MUST) 文の末尾には、`openspec validate <change> --strict` と Phase A で特定したテストコマンドを実行して項目ごとに報告すること、git 操作・archive・sync をしないことを書かなければならない。(MUST) 直す項目も利用者の判断が要る項目も無い場合は、文を作らずにその旨を書く。(MUST)

#### Scenario: そのまま貼れる文
- **WHEN** 判定が FAIL である
- **THEN** `Fix Instructions` の文は `/skill:openspec-apply-change <change>` で始まり、末尾に strict 検証とテストの実行と報告、git 操作・archive・sync をしないことが書かれる

#### Scenario: 直すものが無ければ文を作らない
- **WHEN** 判定が PASS である
- **THEN** `### Fix Instructions` には文が無く、直す項目が無い旨が書かれる

#### Scenario: 文書だけの WARNING を直したら再検証しない
- **WHEN** 判定が PASS WITH WARNINGS で、WARNING がすべて修正先 `Documents only` である
- **THEN** `### Next Steps` に、それらを直した後は再検証せずに archive に進めてよいと書かれる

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

実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオについて、スキルは、その挙動を確かめる自動テストの追加を求める指摘をしてはならない。(MUST NOT) 受理する検証方法は、本文にその規定があることと実機での観測に限る。(MUST) 自動テストを求める指摘を立てた場合は `### Findings Not Counted` に載せなければならない。(MUST)

#### Scenario: 自動テスト要求は判定に数えない
- **WHEN** 本文で実現するシナリオの挙動を確かめる自動テストが存在しない
- **THEN** その指摘は CRITICAL・WARNING ではなく `### Findings Not Counted` に載り、判定を変えない

#### Scenario: 本文の確認と実機での観測を受理する
- **WHEN** 本文にその規定があり、実機で観測した結果が成果物に記録されている
- **THEN** そのシナリオは検証済みとして扱い、テストの欠落を指摘しない

### Requirement: 再検証モードで判定に数える範囲

スキルは、前回レポートが渡された再検証モードで、`openspec validate <change> --strict`、全テストと `must` 規約の検査、前回の CRITICAL・WARNING・SPEC の解消状況、前回以降に変わったファイルの指摘だけを判定に数える。(SHALL) 機械的な停止条件に当たるものは、前回以降に変えていない箇所で見つけても CRITICAL として判定に数える。(MUST) それ以外の新指摘は範囲の基準に当たるものも含めて `### Findings Not Counted` に載せ、同じ行に置き理由 `Out of reverification scope` を書く。(MUST) 引き継ぐのはその箇所の結論だけとし、総合判定は今回の集計で決める。(MUST) 差分の基点が取れない場合（前回レポートに HEAD の記載が無い、前回の検証が未コミット）も新的な指摘を判定に数えることはせず、前回レポートの検証対象と指摘の場所（`file:line`）を変えた箇所の候補とし、候補に上がらない新指摘は同じ欄に載せる。(MUST)

#### Scenario: 前回以降に変わっていない箇所の新指摘
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変わっていないファイルについて、前回に報告していない新しい指摘を見つける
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
- **WHEN** 前回レポートの検証対象と指摘の場所のいずれにも当たらない新しい問題を見つける
- **THEN** その指摘は `### Findings Not Counted` に載り、判定は strict 検証、全テストと `must` 規約の検査、前回指摘の解消状況だけで決まる

#### Scenario: 前回レポートに HEAD の記載が無い場合も同じ候補を使う
- **GIVEN** 前回の検証レポートが渡され、検証対象に HEAD の記載が無い
- **WHEN** 前回レポートの検証対象と指摘の場所に当たらない新しい問題を見つける
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` に載り、総合判定には数えない

#### Scenario: 範囲内の新指摘も再検証の対象外なら数えない
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変えていない範囲内のファイルに、範囲の基準に当たる新しい WARNING を見つける
- **THEN** その指摘は `Out of reverification scope` として `### Findings Not Counted` に載り、WARNING の件数に入らず、総合判定は今回の集計で決まる

#### Scenario: 機械的な停止条件は再検証の対象外にしない
- **GIVEN** 前回の検証レポートが渡されている
- **WHEN** 前回以降に変えていないファイルに、前回に報告していない挙動を変える spec 外の変更を発見する
- **THEN** その指摘は CRITICAL として判定に数え、判定は FAIL となり、`### Findings Not Counted` には載らない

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
