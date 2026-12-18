# Design: add-output-language

## Context

`packages/spirits/src/harness/bundled-skills/` の 5 スキルのうち 4 つ(`sprt-opsx-intent`・`sprt-opsx-review-change`・`sprt-opsx-verify-deep`・`sprt-architecture-guards`)は日本語で書かれ、その出力テンプレートの見出し・項目名・値をコードが文字列で読む。

- `shared/markdown-sections.ts`: `## 利用者の判断事項` / `## 指摘` / `## 総評`、`- 選択肢:`、`- 問い:` / `- 判断材料:` / `- 推奨:`、`- 対象:` / `- 修正の方向性:`、`- 判断:` の値 `機械的`
- `verify/digest.ts` + `constants.ts`: `### 判定` / `### 指摘` / `### 未検証の項目` / `### 次の手順` / `### 修正指示` / `### 判定に数えない指摘`、`判断: 利用者の判断が要る`(`DECISION_FIELD` は `[:：]` だが句点は `。` だけ)
- `shared/failure-patterns.ts`: 冒頭の `- モード:` の値 `再検証`、実節 `### 失敗の型`
- `constants.ts` の `INTENT_SECTION_HEADINGS` / `INTENT_REQUEST_HEADING`: `intent.md` の 5 見出し
- `harness/review/html.ts` と `harness/intent/*`: 上と同じ見出しを HTML の取り出し場所にする

全体設定の読みは `index.ts` の `readGlobalSettings()` が 1 回だけ行い、`resolveRlmChildDurationMs()` と TODO 設定が同じ値を使う。システムプロンプトの節は `harness/install.ts` の `before_agent_start` が足す。rlm の子セッションは拡張を読み込まない。

## Goals / Non-Goals

**Goals:**

- 同梱スキルのモデル向け本文を英語にし、コードが読む語彙を英語に固定する。翻訳は構造を保つ(規則・条件・優先順位・数値・例・手順の順序を変えない)。
- 全体設定 `output.language` で最終出力の言語を選ばせ、`intent.md` の本文と run の最終回答をその言語にする。
- 読み取りは見出しの下の本文の言語と、値の区切り(全角/半角コロン、「。」/「.」)に依存しない。

**Non-Goals:**

- 固定文言(通知・HTML のラベル・案内文・レポート表示ブロックの見出し・TODO パネル・`install.sh`・`openspec/failure-patterns.md` の見出し)の英訳。
- 旧い日本語見出しの互換読み取り、翻訳の仕組み、言語の自動検出、設定コマンド、プロジェクト設定での指定。
- rlm 子セッションの出力言語、OpenSpec 成果物(proposal/specs/design/tasks)の言語。

## Decisions

### D1. 語彙は 1 つの表に固定し、両方向で同じ名前を使う

見出し・項目名・値は次の表の英語だけを使う。スキルの出力テンプレート、コードの定数、テストの見本がすべてこの表を写す。表に無い見出しの訳もここで 1 つに決める(下の D2 の表)。

| 種別 | 日本語 | 英語 |
|---|---|---|
| intent.md | `## Anchor` | 変えない |
| intent.md | `## やること・やらないこと` | `## In and Out of Scope` |
| intent.md | `## 完了条件` | `## Completion Criteria` |
| intent.md | `## 未決事項` | `## Open Questions` |
| intent.md | `## 依頼の原文` | `## Original Request` |
| intent 本文 | `やること` / `やらないこと` | `In scope` / `Out of scope` |
| レビュー節 | `## 指摘` / `## 判定に数えない指摘` / `## 利用者の判断事項` / `## 総評` | `## Findings` / `## Findings Not Counted` / `## User Decisions` / `## Summary` |
| レビュー項目 | `対象` / `問題` / `判断` / `修正の方向性` | `Target` / `Problem` / `Ruling` / `Fix direction` |
| レビュー項目 | `問い` / `選択肢` / `判断材料` / `推奨` | `Question` / `Options` / `Facts` / `Recommendation` |
| 判断の値 | `機械的` / `要判断` / `決定` / `利用者の判断が要る` | `mechanical` / `needs decision` / `decided` / `needs user decision` |
| 深い検証の節 | `判定` / `指摘` / `判定に数えない指摘` / `未検証の項目` | `Verdict` / `Findings` / `Findings Not Counted` / `Unverified Items` |
| 深い検証の節 | `次の手順` / `修正指示` / `失敗の型` | `Next Steps` / `Fix Instructions` / `Failure Patterns` |
| 深い検証の冒頭 | `モード: 通常` / `モード: 再検証` | `Mode: normal` / `Mode: reverification` |

代替案として、両方の見出しを読む互換読み取りも検討したが採らない。利用者の決定(やらないこと)が旧見出しとの互換を禁じており、二重の語彙はコードとテストに同じ判断を 2 回書かせる。

### D2. 表に無い見出し・ラベルの訳

スキル本文の節見出しと、レポートに出すラベルは次の英語に固定する。テストが見出し名で節を切る箇所もこの名前に合わせる。

| スキル | 日本語 | 英語 |
|---|---|---|
| intent | 役割 / 書く項目と順 / 行数上限 | `Role` / `Sections and Order` / `Line Limit` |
| review | 役割と目的 / 作業範囲 / 対象changeの決定 / 範囲の基準 / 決め方の規則 / 意図ファイルとの照合 | `Role and Purpose` / `Work Scope` / `Deciding the Target Change` / `Scope Basis` / `Deciding Rules` / `Comparison with the Intent File` |
| review | 0. 事前収集 / 1. 審査観点 / 2. 重大度 / 3. 出力形式 / 4. 制約 | `0. Pre-collection` / `1. Review Viewpoints` / `2. Severity` / `3. Output Format` / `4. Constraints` |
| review | 判定に数えない指摘 / 判断の区分 / 実装開始の判定 | `Findings Not Counted` / `Ruling Classes` / `Implementation Start Decision` |
| review | E. 生成経路に起因するリスク / F. 抽象化と重複 | `E. Risks from the Generation Path` / `F. Abstraction and Duplication` |
| review 出力 | 収集ログ / validate結果 / 意図からの照合 / 継ぎ目一覧 / 観点チェック | `Collection Log` / `validate Result` / `Intent Comparison` / `Seams` / `Viewpoint Check` |
| review 出力 | 根拠 / 照合先 / 確度 | `Evidence` / `Compared with` / `Confidence` |
| verify | 基本姿勢 / 入力 / 範囲の基準 / 決め方の規則 / 意図からの照合 | `Basic Stance` / `Input` / `Scope Basis` / `Deciding Rules` / `Intent Comparison` |
| verify | Phase A: 準備 / Phase B: 独立検証 / Phase C: verify1 との突き合わせ / 再検証モード / 重大度 / 出力形式 / レポートの保存 | `Phase A: Preparation` / `Phase B: Independent Verification` / `Phase C: Comparison with verify1` / `Reverification Mode` / `Severity` / `Output Format` / `Saving the Report` |
| verify 出力 | 集計 / verify1 との突き合わせ / 判定に数えない指摘(置き理由) / 未検証の項目 | `Totals` / `Comparison with verify1` / `Findings Not Counted` / `Unverified Items` |
| verify 修正指示 | 決めた事項 / 実装を直す / 文書を直す / 利用者の判断が要る項目 / 直さないもの / 完了したら | `Decisions` / `Fix implementation` / `Fix documents` / `Items needing a user decision` / `Not Fixing` / `When done` |
| verify 手順 | B-0. OpenSpec の strict 検証 / B-1. テストの実行 / B-2. 要件とシナリオの挙動 / B-3. テストの実質性 / B-4. 逆方向の検査（diff → spec） / B-5. 設計判断と横断的な観点 / B-6. タスクの完了 / B-7. 抽象化と重複 | `B-0. OpenSpec strict validation` / `B-1. Running Tests` / `B-2. Requirement and Scenario Behavior` / `B-3. Test Substance` / `B-4. Reverse Check (diff → spec)` / `B-5. Design Decisions and Cross-cutting Viewpoints` / `B-6. Task Completion` / `B-7. Abstraction and Duplication` |
| verify 冒頭 | 検証対象 / テストコマンド / strict 検証 / 規約正本 / verify1 レポート / 未コミット変更 / 基点からの変更 / 前回レポート | `Verification target` / `Test command` / `strict validation` / `Convention registry` / `verify1 report` / `Uncommitted changes` / `Changes since the base` / `previous report` |
| verify 冒頭の値 | あり / なし（有無） / 成功 / 失敗 / 未検証（状態） / パスが無いときの なし | `yes` / `no` / `success` / `failure` / `unverified` / `None` |
| guards | 0. 対象判定 / 1. スタック検出 / 2. import 依存の実測と許可表原案の確認 / 3. 重複と継承の計測 | `0. Target Decision` / `1. Stack Detection` / `2. Measuring Import Dependencies and the Allowlist Draft` / `3. Measuring Duplication and Inheritance` |
| guards | 4. 利用者のテストランナーで動く検査の生成 / 5. OpenSpec rules への追記案 / 6. 規約正本 / 7. 差分提示と承認後の書き込み | `4. Generating Checks That Run on the User's Test Runner` / `5. Proposed Addition to OpenSpec Rules` / `6. Convention Registry` / `7. Presenting the Diff and Writing After Approval` |
| guards references | 規約をどう考えるか / 1. 統制対象は抽象化の追加と重複の蓄積の両方向 / 2. 機械判定できる規約は CI で強制し、人間のレビューは新しい継ぎ目に絞る / 3. 規約本文は正本 1 か所 / 4. 導入前後で成果指標を比較する | `How to Think About Conventions` / `1. Control Both Added Abstraction and Accumulated Duplication` / `2. Enforce Machine-checkable Conventions in CI and Limit Human Review to New Seams` / `3. Keep Convention Text in One Registry` / `4. Compare Outcome Measures Before and After Adoption` |
| guards references | 規約正本の書式 / 置き場所 / 各規約のフィールド / 書式の例 / AG-001: repl は harness を import しない / 運用規則 | `Convention Registry Format` / `Location` / `Fields of Each Convention` / `Format Example` / `AG-001: repl does not import harness` / `Operating Rules` |
| guards references | 検査の生成方法 / 対象判定の詳細 / 依存方向検査 / 型のみの import を AST で判定する理由 / TypeScript のバージョンと API の選択 / 循環の判定 | `How to Generate Checks` / `Target Decision Details` / `Dependency Direction Check` / `Why Type-only Imports Are Classified with the AST` / `Choosing the TypeScript Version and API` / `Cycle Decision` |
| guards references | 重複と継承の計測 / 検査の実行形式 / CI が無いリポジトリ / 再実行と冪等性 / OpenSpec rules への追記案 / 差分の提示 | `Measuring Duplication and Inheritance` / `How Checks Run` / `A Repository Without CI` / `Re-runs and Idempotence` / `Proposed Addition to OpenSpec Rules` / `Presenting the Diff` |
| レポートのラベル | 次の候補 / まれな構成 / 既存の不一致 / ワークフロー作業 / 再検証の対象外 / 対象外にする / 文書のみ / なし / 判断待ち | `Next candidates` / `Rare composition` / `Pre-existing mismatch` / `Workflow work` / `Out of reverification scope` / `Out of scope` / `Documents only` / `None` / `Waiting for decision` |

intent の手順内の小見出し（依頼の原文、Anchor、やること・やらないこと、完了条件、未決事項）は D1 の 5 見出しと同じ英語を使う。review の A–D は英語のまま残す。verify の B-0〜B-7 は ID を残し、`Phase A` と `B-1` のようにテストが接頭辞で節を切れる形を保つ。スキルの節 `## 判定` は D1 の `Verdict` を使う。

代替案として、レポートのラベルを日本語のまま残す案もあったが、スキル本文が英語になるため、モデルは英語の指示から日本語ラベルを書くことになり、4 スキルに日本語の文が残る条件を満たせない。

### D3. 読み取りは英語見出し・任意の本文言語・2 種類の区切り

`shared/markdown-sections.ts` と `verify/digest.ts` の定数を上の英語に置き換える。見出しは完全一致の英語だけで、旧日本語は読まない。一方、見出しの下の本文は言語を見ない(構造だけを読む)ので、日本語の本文でも動く。

値の区切りは正規表現で両対応にする。

- フィールド: `^[ \t]*-\s*<Name>\s*[:：]`(既存の `FIELD_HEAD` と同じ形)
- 判断の値: `Ruling\s*[:：]\s*([^。.\r\n]+)` として句点 2 種で切る。`verify/digest.ts` の `DECISION_FIELD` は現在 `[^。\r\n]+` なので `.` を加える。
- 選択肢: `- Options:` の行の後に続く番号付き行(`1. <name>: <description>`)。名前と説明の区切りは既存どおり全角/半角コロン。

代替案として、見出しも日本語と英語の両方を許す案は採らない(利用者の決定)。

### D4. `output.language` は `rlm.timeoutMinutes` と同じ読み方をする

`config.ts` に `resolveOutputLanguage(settings): string | undefined` を足す。`settingsValue(settings, SETTINGS_KEY_OUTPUT)` → `SETTINGS_KEY_OUTPUT_LANGUAGE` を読み、ロケール形式(`^[A-Za-z]{2,3}([_-][A-Za-z0-9]{1,8})*$`)に合わない値・文字列でない値は `undefined` にする。基底言語は 2〜3 文字なので `ja_JP` と `en` は通り、`japanese` は未設定になる。`undefined` は未設定で、通知しない。

`index.ts` は `readGlobalSettings()` の 1 回の読みを `resolveRlmChildDurationMs` と共有し、解決した値を `registerContinualHarness` に渡す。確認根拠は `src/index.ts` のこの 1 回読みである。反映の時機は `rlm.timeoutMinutes` と同じ前提に置く。`/reload` が拡張ファクトリを再実行するかは、この change ではホストの公式 artifact で再計測せず、断定しない。検証は、同じ登録では設定変更が反映されず、ファクトリを再実行した登録では反映されることまでとする。プロジェクト設定(`projectSettings`)と環境変数は候補にしない。

代替案として `harness/install.ts` で設定ファイルを読み直す案は、`SettingsManager` のパス解決と二重になり、`/reload` の時機も 2 つに分かれるので採らない。

### D5. 出力言語の節は 3 行で、キーは `spirits_output_language`

`harness/install.ts` の `before_agent_start` で、`resolveOutputLanguage` の値が `en` / `en_*` 以外のとき `event.systemPromptOptions.sections["spirits_output_language"]` に 3 行を置く。基底言語は `_` と `-` の前で切り、小文字化して比べる。未設定と en 系では節を置かない(既存の節も消さない)。rlm の子セッションにこの節は届かない。根拠はリポジトリ内の `src/rlm/spawn.ts` で、子の `createResourceLoader` が `noExtensions: true` であることである。ホストが子に拡張を載せる別経路は再計測していない。

節の中身は次の 3 点だけとする(タグをそのまま書く)。

1. Write the run's final answer and the body of `intent.md` in `<language>`.
2. Keep headings, field names, IDs, paths, commands, and code in English as the skills write them.
3. Do not rewrite the Original Request.

代替案として、言語名の対応表(ja_JP → 日本語)を持つ案は、ロケールすべてに対応できず、対応表の保守が要るので採らない。タグをそのまま渡し、モデルに解釈させる。

### D6. スキルの翻訳は構造を写す。決め方の規則の 2 つは同じ作業で訳す

4 スキルと 3 references を英語にする。段落の順、箇条書きの数、番号、`MUST`/`SHALL`、例、表の行を変えない。見出しと項目名は D1/D2 の表の語を使う。

`sprt-opsx-review-change` と `sprt-opsx-verify-deep` の `## 決め方の規則` は、`packages/spirits/test/bundled-skills.test.ts` が節の本文の一致を確かめている。2 つを同じ作業で同じ英文に訳し、節見出しを `## Deciding Rules` にそろえる。

本文の言語の規則は 5 スキルで同じ 1 文を追加する。`sprt-opsx-apply` の "Write the text under them in the language of the change's documents." は、この 1 文に置き換える。

代替案として、スキルごとに文を書き分ける案は、テストの一致条件と `opsx-review-*` の読み取りを 2 通りにし、将来の変更でずれるので採らない。

### D7. コード内のモデル向けの文は訳さない。名前で挙げた箇所だけ直す

翻訳しない: ツールの説明、`spirits` / `spirits_memory` / `spirits_failure_patterns` の節、エラー文、`REVIEW_TEMPLATE_CONSTRAINTS` の固定文、`REVIEW_TEMPLATE_MECHANICAL_HEADING`(`機械的な指摘`)、HTML のラベル(`自分の案`・`補足`・`全体への指示`・`反映するものはありません`)、通知、`INTENT_EXTRA_REQUEST_LABEL`。

名前で挙げている箇所だけ直す: `constants.ts` の `INTENT_APPLY_HEADINGS_REASON`(5 見出しを名前で列挙する文)、`harness/review/paste.js` が組み立てる `- 問い:`・`- 選んだ選択肢:`・`- 対象:`・`- 修正の方向性:`、`harness/review/digest.ts` が組み立てる `- 問い:`・`- 選択肢:`。いずれも読む側の英語名に合わせ、paste.js は自前の文字列なのでテストの見本と一緒に直す。`html.ts` の「推奨」は固定ラベルなので変えない。

代替案として、`paste.js` を const から読む案は、ブラウザで走る自己完結ファイルの制約(`design Decision 6`、`shared/intent-document.ts` の註)に反する。

### D8. 英語化で 500 文字を超える MODIFIED の説明文だけを詰める

`--strict` は、MODIFIED の説明文が 500 文字を超え、かつ現行 spec の説明文より長いとき警告し、終了コードが 1 になる。空行は数えず、残った行は trim して改行でつなぐ。現行の説明文が 500 文字以下の要件もある。「決め方の規則」は 424〜427 文字、「修正指示と次の手順」は 391 文字である。

詰めるのは、語彙を英語へ置き換えたあと 500 文字を超え、かつ現行より長くなる説明文だけとする。語彙以外の規範(MUST/SHALL/NOT の条件と適用範囲)は落とさない。scenario の名前は変えない。scenario の本文は、見出し・項目名・値の語彙変更に合わせ、それ以外の条件と期待結果は変えない。

落とさないと確かめる規範は次のとおり。

- `sprt-opsx-verify-deep` / 「検証レポートの出力」: レポート出力の SHALL と指摘の 4 分類
- 同 / 「範囲の基準と判定に数えない指摘」: 次の候補・まれな構成が機械的な停止条件または CRITICAL の 4 種類と重なれば CRITICAL
- 同 / 「再検証モードの失敗の型の節」: 解消・未解消・悪化のどれでもよい
- `failure-patterns` / 「再検証レポートの保存が保管を更新する」: 各レポートから 1 度だけ
- `opsx-review-html` / 「判断事項の質問形式」: 「補足」は自由入力欄、「全体への指示」は Q に属さない自由入力欄

代替案として、警告を許容する案は完了条件(`--strict` が通る)を満たさない。長い要件を ADDED に分割する案は、利用者が求めた範囲(文字列で固定した要件だけを MODIFIED)を超える。

### D9. 審査基準は実行中の CLI の `openspec instructions` から読む

成果物の書式要求は OpenSpec の版で変わる(`## Workflow follow-up` の追記規則、要求説明文の 500 文字上限、チェックボックス書式)。これらは `openspec instructions <artifact-id> --change "<name>" --json` の `instruction` と `rules` にだけ現れる。そこで schemaName を問わず全成果物でこの出力を取り、審査基準として優先する。A1〜F6 は CLI が網羅しない観点(意図との照合・継ぎ目・規約正本・生成経路)として追加で適用し、同じ箇所を別の方向へ導く場合は CLI の出力を優先する。frontmatter の `compatibility` から版指定を外し、`--version` の結果は収集ログに記録するだけにする。

対価は既存経路の読み取り先が変わるだけで、新しい層・設定・検査は足さない。`openspec instructions` は spec `sprt-opsx-review-change` / 読み取り専用 が既に許している読み取りコマンドの 1 つなので、許可コマンド一覧も変わらない。

代替案 1: `compatibility` に新版(2.4.1)を書き換えて据える案。CLI を上げるたびに同じ編集が要り、その間だけ審査基準が古くなるので採らない。代替案 2: `instruction` と `rules` を読まない案。CLI の新書式要求をレビューが見逃し、archive 失敗まで気づけない。

撤回条件: `openspec instructions` の出力から `instruction` / `rules` が消えるなどして、成果物の書式要求を読めなくなった時点でこの読み取りをやめ、静的観点だけを審査基準に戻す。

## 検証と文書

決定ではなく、利用者が指定済みの確認と文書更新である。対応する作業は tasks にある。

- `test/review-fixtures.ts` と `test/verify-digest-fixtures.ts` を見本の語彙に合わせ、日本語本文のままの Q/Spec を 1 つずつ残して D3 の読み取りを確かめる。23 件の ID を確かめる見本は、archive 済みの `d-verify1.md` ではなく、その本文と件数を保って見出し・項目名・値だけ英語にした見本とする。
- `bundled-skills.test.ts` の節名・一致条件を D2 の見出し名に変える。3 スキル共通の行数規則と範囲外の扱いを引用している期待値は、3 スキルの翻訳が揃った後に更新する。
- `harness-intent-*`・`commands-intent-apply`・`harness-review-*`・`harness-review-paste`・`verify-report-*`・`shared-failure-patterns`・`constants-verify-report`・`spirits-apply-prompt` の見本を新しい語に置き換える。`FAIL_PATTERN_REPORT_SECTION` は英語にし、保管の `# 失敗の型` と供給の `## 失敗の型` は変えず、衝突しない検査は残す。
- 出力言語は `test/` の設定解決と `before_agent_start` の節の有無で確かめる(ja_JP で節、未設定と en_US で節なし)。プロジェクト設定だけの値、登録時に渡した値を読み直さないこと、不正値では通知も節も出ないこと、ファクトリ再実行後の登録では節が足されること、子の resourceLoader が `noExtensions: true` のままであること、全角・半角コロン、句点 2 種、旧日本語見出し、英語本文も同じ検証に入れる。ホストの `/reload` コマンド自体は再計測しない。
- `packages/spirits/README.md` の `todo.toggleKey` を載せている設定の表に `output.language` の行を足す(既定なし、全体設定のみ、`/reload` で反映、不正値は未設定)。`docs/` は変えない。
- 審査基準の読み取りは spec `sprt-opsx-review-change`「審査基準は実行中の CLI から読む」の本文規定と実機での観測で確かめる(本文で実現するシナリオなので自動テストは足さない)。frontmatter の `metadata.version` 1.7 は `bundled-skills.test.ts` の version アサーションが守る。

## Risks / Trade-offs

- [旧い日本語見出しの保存済みレポートは要点を作れず、`review.html` は書いても Q と機械的な指摘を取り出さない。旧見出しの `intent.md` は `/spirits-intent-apply` の見出し検査で書き戻さない] → 意図した BREAKING。互換読み取りは足さない(利用者の決定)。移行手順は設けない。
- [4 スキルの翻訳で規則や数値が抜ける] → 段落・箇条書き・番号・表の行数を突き合わせる確認を使い捨てで 1 回行い、`--strict` とスキルのテストで構造を確かめる。
- [説明文の詰めで語彙以外の規範が落ちる] → D8 に列挙した規範を説明文に残し、レビューで照合できるようにする。
- [コードが読む語とスキルが書く語がずれる] → 定数・スキル・見本を同じタスクのグループで変える(tasks のグループ分け)。
- [rlm 子エージェントに出力言語の節が届かない] → 仕様で既知の範囲とする。子の出力は親の最終回答の材料であり、利用者が読む文章は親が書く。
- [CLI の版が上がり `instruction` と `rules` が新書式要求を返すと、既存の change が新しい指摘で通らなくなる] → 新書式要求は Blocker の 5 種類に当たらないので Major 以下に下がる(「Blocker の認定範囲」)。strict validate の結果と照合して出し、実装開始判定の規則は変えない。

## Migration Plan

なし。設定は任意で、未設定のときの出力言語の節の有無は今と同じ。見出しの非互換は Risks の BREAKING のとおりで、移行手順は設けない。
