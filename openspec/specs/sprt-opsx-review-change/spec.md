# sprt-opsx-review-change Specification

## Purpose

OpenSpec 変更（`openspec/changes/<name>/`）を実装前にレビューし、成果物間の不整合・archive 時の spec 欠落リスク・検証不能な要求・変更が追加する継ぎ目の判断記録を洗い出し、`/opsx-apply` 開始可否を YES/NO で判定する同梱スキル。

## Requirements

### Requirement: 明示起動とモデル自動起動の両方を許可
スキルは、`/skill:sprt-opsx-review-change` で明示的に起動されたとき、またはモデルが自動選択したときに本文が読み込まれ、レビューを開始しなければならない。(SHALL)

#### Scenario: 自動選択向け一覧に現れる
- **WHEN** 同梱スキルが読み込まれた spirits のスキル一覧を確認する
- **THEN** 自動選択向けの一覧に `sprt-opsx-review-change` が含まれる

#### Scenario: 明示起動でレビューが始まる
- **WHEN** 利用者が `/skill:sprt-opsx-review-change` を実行する
- **THEN** スキルの手順が読み込み、対象 change の選定から始まる

### Requirement: 読み取り専用
スキルは、成果物・コードの作成・編集・削除をしてはならない。(MUST)
`openspec archive` / `sync` / `update` など、書き込みを伴うコマンドは実行してはならない。(MUST)
実行を許されるのは、`openspec` の読み取りコマンド（`--version` / `status` / `instructions` / `validate` / `list` / `show`）、ファイルの読み取り、検索、`git log` / `ls -l` に限られる。(MUST)

#### Scenario: 読み取り専用であること
- **WHEN** スキルがレビューを実行した後のプロジェクトの git 状態を確認する
- **THEN** レビュー対象の変更のファイル以外に、新規作成・変更・削除されたファイルが存在しない

### Requirement: 成果物間の不整合の検出
スキルは、proposal・delta specs・design・tasks の間で、capability パス・要件名・シナリオ・設計判断・タスクの対応に不整合がないかを確認しなければならない。(SHALL)
proposal の Capabilities に列挙された各 capability に `specs/<path>/spec.md` が存在すること、列挙されていない delta ファイルが存在しないことを確認しなければならない。(SHALL)

#### Scenario: 欠落した spec ファイルの検出
- **WHEN** proposal の Capabilities に列挙された capability に対応する delta spec ファイルが存在しない
- **THEN** その欠落が Blocker として報告される

### Requirement: archive 時の spec 欠落リスクの検出
スキルは、archive 時に spec が欠落・破損する記述を検出しなければならない。(SHALL)
MODIFIED の Requirement ヘッダが現行 spec と一致していること、REMOVED に Reason と Migration があること、全 Requirement が REMOVED され ADDED が無い capability に `retire_capabilities: true` があることを確認しなければならない。(SHALL)

#### Scenario: archive を失敗させる記述の検出
- **WHEN** 現行 spec の全 Requirement が REMOVED され ADDED が無い capability で `retire_capabilities` が宣言されていない
- **THEN** その点が Blocker として報告される

### Requirement: 検証不能な要求の検出
スキルは、SHALL/MUST でない規範表現、WHEN/THEN 形式でないシナリオ、「適切に」「正しく」「高速に」など検証できない語を含む記述を検出しなければならない。(SHALL)

#### Scenario: 検証不能な要求の検出
- **WHEN** delta spec のシナリオに「適切に」「正しく」など検証できない語が含まれている
- **THEN** その記述が Major として報告される

### Requirement: 継ぎ目一覧の提示
スキルは、変更が追加する継ぎ目（新しい層・interface・拡張点・外部依存・フォーク元変更）をすべて列挙し、「継ぎ目一覧」に載せなければならない。(SHALL)
各継ぎ目に対応する design の Decision があること、その Decision に代替案・対価・撤回条件があることを確認しなければならない。(SHALL)

#### Scenario: 継ぎ目一覧の提示
- **WHEN** 変更が新しい interface・外部依存・拡張点を追加する
- **THEN** それらが継ぎ目一覧に列挙され、対応する Decision の有無と内容が確認される

### Requirement: YES/NO 判定
スキルは、`/opsx-apply` 開始可否を YES/NO で判定しなければならない。(SHALL)
Blocker が 1 件以上ある場合、または `openspec validate` がエラーで終了した場合は NO としなければならない。(MUST) 「判定に数えない指摘」の項目は Blocker の件数に含めない。(MUST)
Blocker も validate のエラーも無く、未回答の要判断が残っている場合は、利用者が回答するまでは「判断待ち」としなければならない。(MUST) 「判定に数えない指摘」を未回答の要判断として数えてはならない。(MUST NOT)
Blocker も validate のエラーも無く、未回答の要判断も無い場合は YES とする。(MUST)
NO のときも、要判断の項目はレポートに残さなければならない。(MUST)

#### Scenario: Blocker があれば NO
- **WHEN** Blocker が 1 件以上報告される
- **THEN** 実装開始判定は NO となる

#### Scenario: validate がエラーなら NO
- **WHEN** `openspec validate` がエラーで終了する
- **THEN** 実装開始判定は NO となる

#### Scenario: 未回答の要判断があれば判断待ち
- **WHEN** Blocker も validate のエラーも無く、未回答の要判断が残っている
- **THEN** 実装開始判定は、利用者が回答するまで「判断待ち」となる

#### Scenario: 問題なければ YES
- **WHEN** Blocker も validate のエラーも無く、未回答の要判断も無い
- **THEN** 実装開始判定は YES となる

#### Scenario: NO でも要判断を残す
- **WHEN** Blocker が 1 件以上あり、未回答の要判断も残っている
- **THEN** 実装開始判定は NO となり、要判断の項目はレポートに残る

#### Scenario: 判定に数えない指摘だけでは NO にしない
- **GIVEN** Blocker も validate のエラーも無く、未回答の要判断も無い
- **WHEN** 「判定に数えない指摘」に複数の項目が載る
- **THEN** 実装開始判定は YES となり、その項目は判定に数えないままレポートに残る

#### Scenario: 判定に数えない指摘があっても未回答の要判断が優先する
- **GIVEN** Blocker も validate のエラーも無い
- **WHEN** 「判定に数えない指摘」に項目が載り、別に未回答の要判断が残っている
- **THEN** 実装開始判定は利用者が回答するまで「判断待ち」となり、「判定に数えない指摘」をその要判断として数えない

### Requirement: レビューレポートの出力
スキルは、レビュー結果をレポートとして出力しなければならない。(SHALL)
レポートには、収集ログ、validate 結果、継ぎ目一覧、指摘（重大度・観点コード・判断区分）、判定に数えない指摘、利用者の判断事項、観点チェック、総評を含めなければならない。(MUST)
「判定に数えない指摘」の節は常備し、該当が無い場合はその旨を書く。(MUST)
各指摘を「機械的」または「要判断」のいずれかに区分しなければならない。(MUST)
要判断の指摘では、レビュアーが方向を選ばず、選択肢を提示しなければならない。(MUST)

#### Scenario: レポートの出力
- **WHEN** スキルがレビューを完了する
- **THEN** 収集ログ・validate 結果・継ぎ目一覧・指摘・総評を含むレポートが出力される

#### Scenario: 判定に数えない指摘の節
- **WHEN** 範囲外の要求とまれな構成の反例がそれぞれ 1 件以上ある
- **THEN** レポートの「判定に数えない指摘」の節に、次の候補とまれな構成を分けて載せ、総評の Blocker の一覧には載らない

#### Scenario: 該当が無いことも書く
- **WHEN** 判定に数えない指摘が 0 件である
- **THEN** その節に該当が無い旨が書かれる

### Requirement: 意図からの変更項目の照合

スキルは、`changeRoot` に `intent.md` があるとき、依頼の原文だけを根拠に次を照合する。(SHALL)
- `intent.md` の Anchor・やること・完了条件の各項目が依頼の原文から辿れるか。
- proposal の各変更項目が `intent.md` の項目から辿れるか。

辿れない項目は要判断とする。(MUST)
「やらないこと」は Anchor・やること・完了条件に優先し、反する項目を範囲外とする。(MUST)
範囲外の要求の重大度と置き場は「範囲の基準と判定に数えない指摘」の要件に従う。(MUST)
この照合は既存の判定への追加であり、既存の重大度を下げない。(MUST NOT)
同じ項目に既存の判定と意図の照合が当たるときは既存の指摘だけを残し、意図から辿れない、または「やらないこと」に反する場合だけ、重大度・判定を保ったまま意図の指摘を併記する。(MUST)
`intent.md` が無い change では照合しない。(MUST NOT)
4 項目が 60 行を超える場合は超過を指摘する。(SHALL)

#### Scenario: 2 段とも辿れる
- **WHEN** `intent.md` の Anchor・やること・完了条件のすべてが依頼の原文から辿れ、proposal の変更項目がすべて `intent.md` の項目から辿れ、「やらないこと」に反しない
- **THEN** 意図からの照合を理由にした指摘は出ない

#### Scenario: 原文から辿れない項目
- **WHEN** `intent.md` の Anchor、やること、完了条件のいずれかに、依頼の原文のどの項目からも辿れない項目がある
- **THEN** その項目が要判断として報告される

#### Scenario: 辿れない変更項目は要判断
- **WHEN** proposal の変更項目に、`intent.md` のどの項目からも辿れないものがある
- **THEN** その項目が「対象外にする」と「利用者が依頼の原文の節に追記してから再レビューする」の 2 択の要判断として報告され、選択肢には欠陥を取り除く最小の修正が最初に書かれ、Blocker も validate のエラーも無ければ実装開始は利用者の回答まで判断待ちになる

#### Scenario: やらないことに反する項目は範囲外
- **WHEN** proposal の変更項目が `intent.md` の「やらないこと」に反し、Anchor・やること・完了条件には沿っている
- **THEN** その項目が範囲外として報告される。既存の規則も同じ項目を指摘しているときは、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 意図に沿う項目は既存の指摘だけを残す
- **WHEN** 実装前レビューで既存の規則が Blocker と判定した項目が、`intent.md` の項目から辿れ、`intent.md` の「やらないこと」に反しない
- **THEN** その項目は Blocker のまま報告され、意図の照合を理由に重大度が下がらず、意図の指摘は併記されない

#### Scenario: 意図の側にも独立した指摘があるときだけ併記する
- **WHEN** 実装前レビューで既存の規則が Blocker と判定した項目が、`intent.md` のどの項目からも辿れない、または「やらないこと」に反する
- **THEN** その項目は Blocker のまま報告され、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 範囲外の要求は次の候補
- **WHEN** 指摘が `intent.md` の範囲外の機能または保証を求める
- **THEN** その指摘は Blocker にされず、「判定に数えない指摘」の次の候補として報告され、実装開始判定を変えない

#### Scenario: 意図の無い change では照合しない
- **WHEN** 対象 change に `intent.md` が無い
- **THEN** 意図からの照合は行われず、従来どおり提案以降の成果物どうしが照合される

#### Scenario: 行数超過の指摘
- **WHEN** 対象 change の `intent.md` の 4 項目が合計 61 行である
- **THEN** レポートに、上限 60 行に対する超過の指摘が現れる

### Requirement: 意図の照合の数え方

スキルは、`intent.md` の行数を、`## 依頼の原文` 以外の 4 項目について見出し行と空行を除いた本文の行数の合計として数えなければならない。(MUST)
この数え方は `sprt-opsx-intent` と `sprt-opsx-verify-deep` が使う数え方と同じでなければならない。(MUST)

#### Scenario: 見出しと空行を数えない
- **GIVEN** 4 項目の本文が 60 行で、見出し行と空行が 12 行ある
- **WHEN** `intent.md` の行数を数える
- **THEN** 合計は 60 行で、上限内と判定される

#### Scenario: 原文の節を数えない
- **GIVEN** 依頼の原文の節が 200 行で、他の 4 項目の本文が 40 行である
- **WHEN** `intent.md` の行数を数える
- **THEN** 合計は 40 行で、上限内と判定される

### Requirement: 範囲の基準と判定に数えない指摘

スキルは、指摘の範囲の基準を、対象 change に `intent.md` があればそれ、無ければ proposal の Why と What Changes と定めなければならない。(SHALL) 基準は既にある成果物から決め、基準を決めるためのファイル・設定・外部コマンドを追加してはならない。(MUST)
基準の外の機能または保証を求める指摘と、まれな構成でしか起きない指摘は「判定に数えない指摘」の欄に分け、次の候補とまれな構成を区別して残さなければならない。(MUST) 範囲内の指摘はこの欄に載せず、通常の指摘にその重大度のまま残す。(MUST NOT) この欄の項目は実装開始判定と「利用者の判断事項」の Q に数えてはならない。(MUST)
この欄の条件と Blocker の認定列挙の両方に当たる指摘は、Blocker として判定に数える。(MUST) その優先規則は「2. 重大度」の 1 か所に書き、各観点はその規定を参照する。(MUST)

#### Scenario: intent.md が基準になる
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** `intent.md` の Anchor、やること、完了条件のいずれからも辿れない保証を求める指摘を立てる
- **THEN** その指摘は「判定に数えない指摘」の次の候補に載り、Blocker にならず、実装開始判定を変えない

#### Scenario: intent.md が無い change の基準
- **GIVEN** 対象 change に `intent.md` が無い
- **WHEN** proposal の Why と What Changes のいずれからも辿れない機能を求める指摘を立てる
- **THEN** その指摘は「判定に数えない指摘」の次の候補に載り、Blocker にならず、実装開始判定を変えない

#### Scenario: まれな構成の反例
- **WHEN** 利用者の通常の使い方と変更が述べたシナリオのどちらでも起きず、まれな構成でのみ起きる反例を見つける
- **THEN** その指摘は「判定に数えない指摘」のまれな構成に載り、Blocker にならず、実装開始判定を変えない

#### Scenario: 停止条件と重なったら停止条件を優先する
- **WHEN** まれな構成でしか起きないセキュリティ上の問題を、範囲の基準から辿れる変更に見つける
- **THEN** その指摘は Blocker として報告され、「判定に数えない指摘」には載らない

#### Scenario: 基準内の本当の欠陥は数える
- **WHEN** 範囲の基準から辿れる変更の実装に、通常の使い方で誤った挙動が現れる
- **THEN** その指摘は従来の重大度で報告され、実装開始判定はその重大度どおりに変わる

### Requirement: Blocker の認定範囲

スキルは、Blocker を次の 5 種類に限定しなければならない。(SHALL) 通常の使い方、または変更が specs・design・tasks に述べたシナリオで起きる破綻。archive 時に spec が欠落または破損する記述。テストまたは規約検査の弱体化。セキュリティ上の問題。design の Decision の無い継ぎ目。
5 種類に当たらない指摘は Major または Minor に下げ、範囲内のものであっても実装開始を止めてはならない。(MUST)

#### Scenario: 通常の使い方の破綻は Blocker
- **WHEN** 利用者の通常の使い手で成果物どおりの結果にならず、誤った挙動になる
- **THEN** その指摘は Blocker として報告され、実装開始判定は NO になる

#### Scenario: archive を失敗させる記述は Blocker
- **WHEN** MODIFIED の Requirement ヘッダが現行 spec と違い、archive 時に spec が欠落する
- **THEN** その指摘は Blocker のまま報告される

#### Scenario: Decision の欠如は Blocker に残す
- **WHEN** design に Decision の無い継ぎ目を発見する
- **THEN** その指摘は Blocker として報告され、design への Decision の追記を修正の方向性として示し、実装開始判定は NO になる

#### Scenario: 5 種類に当たらない範囲内の欠陥は止めない
- **WHEN** 範囲の基準から辿れる箇所の記述の不一貫を発見し、5 種類のどれにも当たらない
- **THEN** その指摘は Major または Minor として通常の指摘に載り、「判定に数えない指摘」には載らず、Blocker が無ければ実装開始判定は NO にならない

### Requirement: 推奨と選択肢の形

スキルは、機械的および要判断の指摘の修正の方向性と選択肢に、欠陥を取り除く最小の修正を最初に示さなければならない。(SHALL) 要判断の指摘の選択肢には「対象外にする」を必ず含め、それを採った場合に挙動・スコープ・残る重複として何が残るかを 1 文で示さなければならない。(MUST)

#### Scenario: 選択肢に「対象外にする」を含める
- **WHEN** 要判断の指摘を「利用者の判断事項」に載せる
- **THEN** 選択肢に「対象外にする」が含まれ、採った場合に残る挙動・スコープ・重複が 1 文で書かれている

#### Scenario: 最小の修正を先に示す
- **WHEN** 機械的または要判断の指摘の修正の方向性と選択肢を書く
- **THEN** 欠陥を取り除く最小の修正が最初に書かれ、より広い修正はその後ろに置かれる

### Requirement: モデルへの指示で実現するシナリオに自動テストを求めない

実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオについて、スキルは、その挙動を確かめる自動テストの追加を求める指摘をしてはならない。(MUST NOT) 受理する検証方法は、本文にその規定があることと実機での観測に限る。(MUST) 自動テストを求める指摘を立てた場合は「判定に数えない指摘」に載せなければならない。(MUST)

#### Scenario: 自動テスト要求は判定に数えない
- **WHEN** 本文で実現するシナリオの挙動を確かめる自動テストの欠落を発見する
- **THEN** その指摘は Blocker・Major ではなく「判定に数えない指摘」に載り、実装開始判定を変えない

#### Scenario: 本文の確認と実機での観測を受理する
- **WHEN** 本文にその規定があり、実機で観測した結果が記録されている
- **THEN** そのシナリオは検証済みとして扱い、テストの欠落を指摘しない
