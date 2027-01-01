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
Blocker が 1 件以上ある場合、または `openspec validate` がエラーで終了した場合は NO としなければならない。(MUST) `Findings Not Counted` の項目は Blocker の件数に含めない。(MUST)
Blocker も validate のエラーも無く、未回答の `needs decision` が残っている場合は、利用者が回答するまでは `Waiting for decision` としなければならない。(MUST) `Findings Not Counted` を未回答の `needs decision` として数えてはならない。(MUST NOT)
Blocker も validate のエラーも無く、未回答の `needs decision` も無い場合は YES とする。(MUST)
NO のときも、`needs decision` の項目はレポートに残さなければならない。(MUST)

#### Scenario: Blocker があれば NO
- **WHEN** Blocker が 1 件以上報告される
- **THEN** 実装開始判定は NO となる

#### Scenario: validate がエラーなら NO
- **WHEN** `openspec validate` がエラーで終了する
- **THEN** 実装開始判定は NO となる

#### Scenario: 未回答の要判断があれば判断待ち
- **WHEN** Blocker も validate のエラーも無く、未回答の `needs decision` が残っている
- **THEN** 実装開始判定は、利用者が回答するまで `Waiting for decision` となる

#### Scenario: 問題なければ YES
- **WHEN** Blocker も validate のエラーも無く、未回答の `needs decision` も無い
- **THEN** 実装開始判定は YES となる

#### Scenario: NO でも要判断を残す
- **WHEN** Blocker が 1 件以上あり、未回答の `needs decision` も残っている
- **THEN** 実装開始判定は NO となり、`needs decision` の項目はレポートに残る

#### Scenario: 判定に数えない指摘だけでは NO にしない
- **GIVEN** Blocker も validate のエラーも無く、未回答の `needs decision` も無い
- **WHEN** `## Findings Not Counted` に複数の項目が載る
- **THEN** 実装開始判定は YES となり、その項目は判定に数えないままレポートに残る

#### Scenario: 判定に数えない指摘があっても未回答の要判断が優先する
- **GIVEN** Blocker も validate のエラーも無い
- **WHEN** `## Findings Not Counted` に項目が載り、別に未回答の `needs decision` が残っている
- **THEN** 実装開始判定は利用者が回答するまで `Waiting for decision` となり、`## Findings Not Counted` をその `needs decision` として数えない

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

### Requirement: レビュー後の修正指示の文
スキルは、レポートの `## Summary` の後に `## Fix Instructions` を置き、1 行目を `/opsx-update <change>` とした、入力欄にそのまま貼れる 1 本の文を書かなければならない。(MUST)
直す項目は `- Ruling: mechanical` の指摘と、validate がエラーで終わったときの ERROR と WARNING の V-n に限らなければならない。(MUST) `needs decision` の指摘は直す項目に入れず、その Q の問いと選択肢を示し、回答が書き足されたときだけ反映すると書かなければならない。(MUST) `Findings Not Counted` は ID だけを `## Not Fixing` に並べなければならない。(MUST)
文の末尾には、範囲の基準 (intent.md、無ければ proposal の Why と What Changes) から辿れないものを足さないこと、`openspec validate <change> --strict` を実行して項目ごとに報告すること、git 操作・archive・sync をしないことを書かなければならない。(MUST)
直す項目も利用者の判断が要る項目も無い場合は、文を作らずにその旨を書かなければならない。(MUST)

#### Scenario: 機械的な指摘と判断事項がある
- **GIVEN** `- Ruling: mechanical` の R、`- Ruling: needs decision` の R とその Q、`Findings Not Counted` の X を含むレビュー
- **WHEN** スキルがレポートを出力する
- **THEN** `## Fix Instructions` の文は `/opsx-update <change>` で始まり、mechanical の R が直す項目に、Q が問いと選択肢とともに利用者の判断が要る項目に、X が `## Not Fixing` に ID だけで載る

#### Scenario: 直すものが無い
- **GIVEN** mechanical の指摘も needs decision の指摘も無く、validate がエラーで終わっていない
- **WHEN** スキルがレポートを出力する
- **THEN** `## Fix Instructions` に文は無く、直す項目が無い旨が書かれる

### Requirement: 意図からの変更項目の照合

スキルは、`changeRoot` に `intent.md` があれば `## Original Request` だけを根拠に次を照合する。(SHALL)
- `## Anchor`・`In scope`・`## Completion Criteria` が `## Original Request` から辿れるか。
- proposal の各変更項目が `intent.md` の項目から辿れるか。

原文から辿れない項目は `needs decision` とする。(MUST)
`Out of scope` は上の 3 節に優先し、反する項目を範囲外とする。(MUST)
範囲外の要求の扱いは `範囲の基準と判定に数えない指摘` に従う。(MUST)
この照合は既存の判定を弱めない。(MUST NOT)
既存の判定と重なる項目は既存の指摘だけを残し、意図から辿れないか `Out of scope` に反する場合だけ併記する。(MUST)
`intent.md` が無い change では照合しない。(MUST NOT)
4 項目が 60 行を超えれば指摘する。(SHALL)

#### Scenario: 2 段とも辿れる
- **WHEN** `intent.md` の `## Anchor`・`In scope`・`## Completion Criteria` のすべてが `## Original Request` から辿れ、proposal の変更項目がすべて `intent.md` の項目から辿れ、`Out of scope` に反しない
- **THEN** 意図からの照合を理由にした指摘は出ない

#### Scenario: 原文から辿れない項目
- **WHEN** `intent.md` の `## Anchor`、`In scope`、`## Completion Criteria` のいずれかに、`## Original Request` のどの項目からも辿れない項目がある
- **THEN** その項目が `needs decision` として報告される

#### Scenario: やらないことに反する項目は範囲外
- **WHEN** proposal の変更項目が `intent.md` の `Out of scope` に反し、`## Anchor`・`In scope`・`## Completion Criteria` には沿っている
- **THEN** その項目が範囲外として報告される。既存の規則も同じ項目を指摘しているときは、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 意図に沿う項目は既存の指摘だけを残す
- **WHEN** 実装前レビューで既存の規則が Blocker と判定した項目が、`intent.md` の項目から辿れ、`intent.md` の `Out of scope` に反しない
- **THEN** その項目は Blocker のまま報告され、意図の照合を理由に重大度が下がらず、意図の指摘は併記されない

#### Scenario: 意図の側にも独立した指摘があるときだけ併記する
- **WHEN** 実装前レビューで既存の規則が Blocker と判定した項目が、`intent.md` のどの項目からも辿れない、または `Out of scope` に反する
- **THEN** その項目は Blocker のまま報告され、既存の重大度・判定を保ったまま、意図の指摘が別に併記される

#### Scenario: 範囲外の要求は次の候補
- **WHEN** 指摘が `intent.md` の範囲外の機能または保証を求める
- **THEN** その指摘は Blocker にされず、`## Findings Not Counted` の `Next candidates` として報告され、実装開始判定を変えない

#### Scenario: 意図の無い change では照合しない
- **WHEN** 対象 change に `intent.md` が無い
- **THEN** 意図からの照合は行われず、従来どおり提案以降の成果物どうしが照合される

#### Scenario: 行数超過の指摘
- **WHEN** 対象 change の `intent.md` の 4 項目が合計 61 行である
- **THEN** レポートに、上限 60 行に対する超過の指摘が現れる

### Requirement: 意図から辿れない変更項目の扱い

スキルは、proposal の変更項目が `intent.md` から辿れない場合、「決め方の規則」の 5 で対象外に決めて機械的としなければならない。(MUST) 修正の方向性には、残したいときは利用者が intent.html で `intent.md` を直してから再レビューすることを添える。(SHALL)

#### Scenario: 辿れない変更項目は対象外に決める
- **WHEN** proposal の変更項目に、`intent.md` のどの項目からも辿れないものがある
- **THEN** その項目は機械的として、proposal・specs・design・tasks から外す修正の方向性が規則 5 の番号とともに書かれ、残したいときは intent.html で `intent.md` を直してから再レビューすることが添えられ、利用者の判断事項に Q は作られない

### Requirement: 意図の照合の数え方

スキルは、`intent.md` の行数を、`## Original Request` 以外の 4 項目について見出し行と空行を除いた本文の行数の合計として数えなければならない。(MUST)
この数え方は `sprt-opsx-intent` と `sprt-opsx-verify-deep` が使う数え方と同じでなければならない。(MUST)

#### Scenario: 見出しと空行を数えない
- **GIVEN** 4 項目の本文が 60 行で、見出し行と空行が 12 行ある
- **WHEN** `intent.md` の行数を数える
- **THEN** 合計は 60 行で、上限内と判定される

#### Scenario: 原文の節を数えない
- **GIVEN** `## Original Request` の節が 200 行で、他の 4 項目の本文が 40 行である
- **WHEN** `intent.md` の行数を数える
- **THEN** 合計は 40 行で、上限内と判定される

### Requirement: 範囲の基準と判定に数えない指摘

スキルは、指摘の範囲の基準を、対象 change に `intent.md` があればそれ、無ければ proposal の Why と What Changes と定めなければならない。(SHALL) 基準は既にある成果物から決め、基準を決めるためのファイル・設定・外部コマンドを追加してはならない。(MUST)
基準の外の機能または保証を求める指摘と、まれな構成でしか起きない指摘は `## Findings Not Counted` に分け、`Next candidates` と `Rare composition` を区別して残さなければならない。(MUST) 範囲内の指摘はこの欄に載せず、`## Findings` にその重大度のまま残す。(MUST NOT) この欄の項目は実装開始判定と `## User Decisions` の Q に数えてはならない。(MUST)
この欄の条件と Blocker の認定列挙の両方に当たる指摘は、Blocker として判定に数える。(MUST) その優先規則は「2. 重大度」の 1 か所に書き、各観点はその規定を参照する。(MUST)

#### Scenario: intent.md が基準になる
- **GIVEN** 対象 change に `intent.md` がある
- **WHEN** `intent.md` の `## Anchor`、`In scope`、`## Completion Criteria` のいずれからも辿れない保証を求める指摘を立てる
- **THEN** その指摘は `## Findings Not Counted` の `Next candidates` に載り、Blocker にならず、実装開始判定を変えない

#### Scenario: intent.md が無い change の基準
- **GIVEN** 対象 change に `intent.md` が無い
- **WHEN** proposal の Why と What Changes のいずれからも辿れない機能を求める指摘を立てる
- **THEN** その指摘は `## Findings Not Counted` の `Next candidates` に載り、Blocker にならず、実装開始判定を変えない

#### Scenario: まれな構成の反例
- **WHEN** 利用者の通常の使い方と変更が述べたシナリオのどちらでも起きず、まれな構成でのみ起きる反例を見つける
- **THEN** その指摘は `## Findings Not Counted` の `Rare composition` に載り、Blocker にならず、実装開始判定を変えない

#### Scenario: 停止条件と重なったら停止条件を優先する
- **WHEN** まれな構成でしか起きないセキュリティ上の問題を、範囲の基準から辿れる変更に見つける
- **THEN** その指摘は Blocker として報告され、`## Findings Not Counted` には載らない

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
- **THEN** その指摘は Blocker として報告され、「決め方の規則」の 4 に従い、無くても範囲の基準を満たせるなら取り除く方向、必要なら design への Decision の追記を、`mechanical` の `- Fix direction:` として示し、実装開始判定は NO になる

#### Scenario: 5 種類に当たらない範囲内の欠陥は止めない
- **WHEN** 範囲の基準から辿れる箇所の記述の不一貫を発見し、5 種類のどれにも当たらない
- **THEN** その指摘は Major または Minor として `## Findings` に載り、`## Findings Not Counted` には載らず、Blocker が無ければ実装開始判定は NO にならない

### Requirement: 推奨と選択肢の形

スキルは、`mechanical` の指摘の `- Fix direction:` に、決めた最小の修正を 1 つだけ書かなければならない。(MUST) `needs decision` の指摘の `- Options:` には、欠陥を取り除く最小の修正を最初に示し、`Out of scope` を必ず含め、それを採った場合に挙動・スコープ・残る重複として何が残るかを 1 文で示さなければならない。(MUST)
`## User Decisions` の各 Q の選択肢は、番号付きの行 (`1. <option name>: <description>`) で書かなければならない。(MUST)
`## Findings` と `## User Decisions` の節の見出しが、後段のレビュー結果 HTML の取り出し場所になる。引用や他の節に同じ形の見出しを書いても、その箇所は Q・R として扱わない。

#### Scenario: 選択肢に「対象外にする」を含める
- **WHEN** `needs decision` の指摘を `## User Decisions` に載せる
- **THEN** `- Options:` に `Out of scope` が含まれ、採った場合に残る挙動・スコープ・重複が 1 文で書かれている

#### Scenario: 機械的の方向は 1 つ
- **WHEN** `mechanical` の指摘の `- Fix direction:` を書く
- **THEN** 決めた修正が 1 つだけ書かれ、選択肢と `Out of scope` は並ばない

#### Scenario: 最小の修正を先に示す
- **WHEN** `needs decision` の指摘の選択肢を書く
- **THEN** 欠陥を取り除く最小の修正が最初に書かれ、より広い修正はその後ろに置かれる

#### Scenario: 選択肢は番号付きの行
- **WHEN** `## User Decisions` の Q の選択肢を読む
- **THEN** 各選択肢は `1. <option name>: <description>` の形の番号付きの行に載る

#### Scenario: 引用した同形の見出しは取り出さない
- **GIVEN** レビュー結果の本文や `- Facts:` が `### [Q-9]` や `### [R-9]` を引用している
- **WHEN** 後段が `## Findings` と `## User Decisions` から Q と R を取り出す
- **THEN** 引用中の見出しは選択肢・指摘の項目として現れない

### Requirement: 決め方の規則

スキルは、修正の方向を、利用者に聞く前に次の規則を上から順に当て、最初に決まったもので決めなければならない。(MUST)
1. 範囲の基準が決めていれば、それに従う。
2. 本仕様、design の Decision、規約正本の現行の規約が決めていれば、それに合わせ、規約正本は変えない。
3. 通常の使い方で起きる破綻は欠陥のある側を直し、利用者の通常の使い方では通らない構成への約束は、仕組みを足さずに絞る。セキュリティ上の問題と、利用者が書いたファイルが失われる問題は絞らない。
4. 残れば、新しい層・継ぎ目・検査・テスト・設定を足さない最小の修正を採る。Decision の無い継ぎ目は、無くても範囲の基準を満たせるなら取り除き、必要なら design に Decision を追記する。
5. 範囲の基準から辿れないものは次の候補にする。

規則で方向を決めた指摘は `mechanical` とし、`- Fix direction:` に規則の番号を添える。(MUST)
この規則の本文は `sprt-opsx-verify-deep` と同じ文でなければならない。(MUST)

#### Scenario: まれな構成への約束は絞る方向に決める
- **WHEN** design が、書き込みの途中の I/O 失敗でも生成し直せる出力ファイルを保つと約束し、tasks にそれを実現する仕組みが無い
- **THEN** その指摘は `mechanical` として、仕組みを足さずに約束を絞る `- Fix direction:` が規則 3 の番号とともに書かれ、`## User Decisions` に Q は作られない

#### Scenario: 利用者が書いたファイルの消失は絞らない
- **WHEN** 同じ約束が、利用者が書いた `intent.md` の正本についてのものである
- **THEN** `- Fix direction:` は約束を絞る修正にならず、最小の実装修正になる

#### Scenario: 要らない継ぎ目は取り除く方向に決める
- **WHEN** design が Decision の無い注入口を計画し、その注入口が無くても範囲の基準を満たせる
- **THEN** その指摘は Blocker のまま `mechanical` として、注入口を取り除く `- Fix direction:` が規則 4 の番号とともに書かれ、Q は作られない

#### Scenario: 根拠の無い数値も規則で決まれば聞かない
- **WHEN** 計画に根拠の無い上限値があり、本仕様の同じ機能に既存の上限値が書かれている
- **THEN** その指摘は `mechanical` として、既存の上限値に合わせる `- Fix direction:` が規則 2 の番号とともに書かれ、Q は作られない

#### Scenario: 後ろのグループを前提にするタスクは移す方向に決める
- **WHEN** tasks のグループ 5 のタスクが、グループ 6 のタスクで作る関数を前提にしていることが tasks の文面から読み取れる
- **THEN** その指摘は Major・`mechanical` として、前提にしている側のタスクを依存先より後ろへ移してラベルを振り直す `- Fix direction:` が規則 4 の番号とともに書かれ、Q は作られない

#### Scenario: 約束した失敗の条件を代わりの条件で確かめるタスクには実経路の検証を足す方向に決める
- **WHEN** design が「利用者が store を指定したときは保存先にも同じ store を使う」と決めており、tasks の検証が store を指定しない実行だけである
- **THEN** その指摘は Major・`mechanical` として、store を指定した実行で保存先を確かめる検証を対応するタスクに足す `- Fix direction:` が規則 4 の番号とともに書かれ、Q は作られない

### Requirement: 利用者に聞く場合

スキルは、次のどれかに当たる指摘だけを `needs decision` とし、方向を決めずに `## User Decisions` の Q にしなければならない。(MUST) 規則 1〜4 で 1 つに決まらず、どの案を採るかで利用者から見える挙動（画面、出力、操作の手順）が変わる場合。直すには `intent.md` の範囲を変える必要がある場合。BREAKING を受け入れるかを決める必要がある場合。規約正本の `must` の規約か許可表を変えないと直せない場合。
これらに当たらない指摘を Q にしてはならない。(MUST NOT)

#### Scenario: 規則で決まらない表示の違いは聞く
- **WHEN** 指摘を直す案が 2 つあり、範囲の基準・本仕様・Decision・規約のどれも一方を決めず、案によって利用者が見る表示が変わる
- **THEN** その指摘は `needs decision` となり、Q に最小の修正を最初にした `- Options:` と `Out of scope` が並ぶ

#### Scenario: must 規約を変えないと直せないときは聞く
- **WHEN** 指摘を直すには規約正本の `must` の規約を変える必要がある
- **THEN** その指摘は `needs decision` となり、Q として報告される

### Requirement: モデルへの指示で実現するシナリオに自動テストを求めない

実装がモデルへの指示（`SKILL.md` などの本文）で実現されるシナリオについて、スキルは、その挙動を確かめる自動テストの追加を求める指摘をしてはならない。(MUST NOT) 本文にその規定があれば検証済みとして扱い、実機での観測はあれば証拠に加えてよいが求めてはならない。(MUST) 自動テストを求める指摘を立てた場合は `## Findings Not Counted` に載せなければならない。(MUST)

#### Scenario: 自動テスト要求は判定に数えない
- **WHEN** 本文で実現するシナリオの挙動を確かめる自動テストの欠落を発見する
- **THEN** その指摘は Blocker・Major ではなく `## Findings Not Counted` に載り、実装開始判定を変えない

#### Scenario: 本文の確認と実機での観測を受理する
- **WHEN** 本文にその規定があり、実機で観測した結果が記録されている
- **THEN** そのシナリオは本文の規定だけで検証済みとして扱い、実機の観測はあれば証拠に加えてよいが求めず、自動テストの欠落を指摘しない

#### Scenario: 実機観測が無くても受理する
- **WHEN** 本文にその規定があり、実機での観測が記録されていない
- **THEN** そのシナリオは検証済みとして扱い、観測の追加や自動テストの追加を求めない

### Requirement: 審査基準は実行中の CLI から読む

スキルは、schemaName を問わず、`openspec status` が返した各成果物について `openspec instructions <artifact-id> --change "<name>" --json` を実行し、返された `instruction` と `rules` をその成果物の審査基準として使わなければならない。(MUST) 実行前に審査基準の版を固定してはならない。(MUST NOT)
本文が持つ静的観点(A1〜F6)は `instruction` と `rules` が網羅しない観点として追加で適用し、同じ箇所を別の方向へ導く場合は `instruction` と `rules` を優先する。(MUST)

#### Scenario: spec-driven でも各成果物の指示を読む
- **GIVEN** schemaName が `spec-driven` の変更をレビューしている
- **WHEN** 事前収集の 3 を実行する
- **THEN** proposal・specs・design・tasks の 4 成果物それぞれで `openspec instructions` が実行され、返された `instruction` と `rules` が審査基準として収集ログに記録される

#### Scenario: 版を比較した報告を出さない
- **GIVEN** `openspec --version` の結果が収集ログに記録されている
- **WHEN** 総評を出力する
- **THEN** 審査基準と CLI の版を比べた記載は含まれず、未確認事項には実行できなかった検証と `openspec instructions` を取得できなかった成果物だけが並ぶ

#### Scenario: 取得できない成果物は静的観点だけで審査する
- **GIVEN** 実行中の CLI が `openspec instructions` を返さない
- **WHEN** その成果物を審査する
- **THEN** 本文が持つ静的観点だけで審査し、取得できなかったことを収集ログと総評の未確認事項に記録する

### Requirement: タスクの検証の実行可能性の判定
スキルは、D2 で各タスクの検証が apply の run の中で実行できるかを、成果物の文面だけで判定しなければならない。(MUST) 環境を調べるコマンドを追加してはならない。(MUST NOT) 実行できない確認は、別ホスト・新しいコンテナや VM・実ブラウザの用意、人の操作、後の工程（レビュー・深い検証・archive・リリース）の結果を必要とする検証とする。(MUST) リポジトリのコマンドやスクリプトで apply の run から用意できるもの、成果物に実行できると書かれているものは当たらない。(MUST NOT)

#### Scenario: 2.2 の新しい rootless Podman 実測を実行不能と判定する
- **GIVEN** タスク 2.2 の検証が開発環境に無い新しい rootless Podman での実測を求めている
- **WHEN** スキルが D2 で検証方法を読む
- **THEN** 環境を調べるコマンドを実行せず、その検証は apply の run で実行できないと判定される

#### Scenario: 3.1 の実機観測 5 項目を実行不能と判定する
- **GIVEN** タスク 3.1 の検証がスキル本文の変更に実機観測 5 項目を求めており、その観測には人の操作が必要で、apply 内で用意できる手段も実行可能との記載もない
- **WHEN** スキルが D2 で検証方法を読む
- **THEN** その検証は apply の run で実行できないと判定される

#### Scenario: apply の run で用意できる検証は実行可能と判定する
- **WHEN** 検証がリポジトリのコマンドやスクリプトで apply の run から用意でき、成果物に実行できると書かれている
- **THEN** その検証は実行できない確認に該当しない

### Requirement: 実行できない確認の指摘の扱い
スキルは、前件に該当する検証を Major・mechanical の指摘として報告し、Q にしてはならない。(MUST) 修正方向は 1 つに固定し、同じ挙動を apply の run で確かめられる検証に置き換え、残りをチェックボックスを付けずに tasks.md 末尾の `## Workflow follow-up` に未確認の事実として書かせなければならない。(MUST)

#### Scenario: 置換と Workflow follow-up への移動を固定する
- **WHEN** タスクの検証が apply の run で実行できない確認を含む
- **THEN** Major・mechanical の指摘となり、選択肢や Q を出さず、apply の run で確かめられる検証への置換と、残りの `## Workflow follow-up` への移動だけが Fix direction に書かれる

#### Scenario: 後の工程の結果を要する検証も判断事項にしない
- **WHEN** 検証がレビュー・深い検証・archive・リリースの結果を必要とする
- **THEN** 利用者への質問ではなく Major・mechanical の指摘として報告される

### Requirement: Phase 1 の観点の並列分担
スキルは、tsrepl のツール説明に `parallel` の案内があるときだけ、Phase 1 の観点を「A・B」「C・D」「F」の 3 つの子に分け、親が準備を終えた後に 1 つのセルで `Promise.allSettled` を使い `rlm(prompt, { parallel: true, maxDepth: 1 })` で起動しなければならない。(SHALL) 案内が無い環境では 1 人で全観点を見る。(SHALL) Pre-collection、E、Intent の照合、Phase 2 は親が行い、Phase 2 は変えない。(MUST)

#### Scenario: parallel の案内がある環境での分担
- **WHEN** tsrepl のツール説明に `parallel` の案内があり、前回のレビュー結果が無い
- **THEN** Phase 1 は「A・B」「C・D」「F」の 3 子に分担され、Pre-collection、E、Intent の照合は親が行う

#### Scenario: parallel の案内が無い環境
- **WHEN** tsrepl のツール説明に `parallel` の案内が無い
- **THEN** 観点を分けず、今までどおり 1 人で全観点を見る

#### Scenario: Phase 2 は変えない
- **WHEN** 前回のレビュー結果があり Phase 2 でレビューする
- **THEN** 子は起動せず、Phase 2 の手順は変更せずに親が行う

### Requirement: 並列レビューの子への渡し方と返り値
スキルは、子へ SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報だけを渡し、観点の本文を prompt に写してはならない。(MUST NOT) 子にファイルの作成・変更、テストの実行、担当外の観点の指摘を禁じ、観点ごとに場所・問題 1 文・根拠・確信の度合いを返させ、問題が無い観点は「問題なし」と返させなければならない。(SHALL) 重大度、指摘の ID、直し方は書かせない。(MUST NOT)

#### Scenario: 子へ渡す情報
- **WHEN** 親が 3 つの子を起動する
- **THEN** SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報が渡され、観点の本文は prompt に含まれない

#### Scenario: 子への禁止
- **WHEN** 子が担当観点を読む
- **THEN** ファイルの作成・変更、テストの実行、担当外の観点の指摘を行わない

#### Scenario: 子の返り値
- **WHEN** 子が担当観点の読み取りを終える
- **THEN** 観点ごとに場所・問題 1 文・根拠・確信の度合いを返し、問題が無い観点は「問題なし」と返し、重大度・指摘の ID・直し方は含まない

### Requirement: 並列レビューの親の確認と失敗の扱い
スキルは、子の指摘の根拠を自分で開いて確かめてから採らなければならない。(MUST) 重複の整理、重大度、判定、レポートは親が行う。(MUST) 子が例外、打ち切り、途中結果で終わった観点は親が自分で見て、子を起動し直さない。(MUST NOT)

#### Scenario: 根拠の確認と判定
- **WHEN** 子から指摘が返る
- **THEN** 親は根拠の場所を自分で開いて確かめ、重複の整理、重大度、判定、レポートを親が行う

#### Scenario: 失敗した観点の扱い
- **WHEN** いずれかの子が例外、打ち切り、または途中結果で終わる
- **THEN** 親がその観点を自分で見て処理し、同じ観点の子を起動し直さない

### Requirement: タスクの順序の確認
スキルは D6 で、tasks.md の並びが実行できる順になっているかを、同じグループの中とグループ間の両方で確かめなければならない。(MUST) 確かめるのは、タスクが自分より後ろのタスクの成果を前提にしていないこと、グループの番号とタスクのラベルがファイルの並び順に増えること、待つグループを書いた行があるときは自分より前のグループだけを指すことである。(MUST) 文面から読み取れない依存を指摘してはならない。(MUST NOT)
前後していた場合は Major・`mechanical` の指摘とし、並びを直す修正を 1 つ書かなければならない。(MUST) Phase 2 で tasks.md が確認の対象に入ったときは、この確認を tasks.md 全体に行わなければならない。(MUST)

#### Scenario: 同じグループの中の前後
- **WHEN** タスク 2.1 が、タスク 2.3 で作る関数を使うことが tasks の文面から読み取れる
- **THEN** Major・`mechanical` の指摘となり、2.1 を 2.3 の後ろへ移してラベルを振り直す修正が書かれる

#### Scenario: 待つグループの行が後ろを指す
- **WHEN** グループ 2 の待つグループの行がグループ 4 を指している
- **THEN** Major・`mechanical` の指摘となり、依存があれば並びを、無ければその行を直す修正が書かれる

#### Scenario: 修正で崩れた順番を Phase 2 で見つける
- **GIVEN** 前回のレビュー結果があり、その後に tasks.md が変わった
- **WHEN** 修正で足されたタスクが、それを前提にするタスクより後ろにある
- **THEN** Phase 2 のレビューで順序の指摘として報告される

### Requirement: 修正指示でのタスクの順序の制限
スキルは、`## Fix Instructions` でタスクを足す・移す・分ける項目に、置くグループと、どのタスクの後ろに置くかを書かなければならない。(MUST) その位置は、前提にするタスクより後ろ、それを前提にするタスクより前でなければならない。(MUST)
貼り付ける文を作るときは `## Task order` を必ず入れ、tasks.md を変えるときに依存の順とラベルの並びを保つこと、変えたラベルへの参照を直すこと、チェックの状態を変えないこと、順序を保つのに要らない並べ替えをしないことを書かなければならない。(MUST)

#### Scenario: 足すタスクの置き場所を書く
- **WHEN** グループ 2 のタスク 2.2 が使う関数を作るタスクを足す修正を指示する
- **THEN** その項目に、2.2 より前になる置き場所がグループとラベルで書かれ、末尾のグループに足す指示にはならない

#### Scenario: tasks.md を直す項目が無くても制限を書く
- **WHEN** 直す項目が design と specs だけである
- **THEN** 貼り付ける文に `## Task order` が含まれる
