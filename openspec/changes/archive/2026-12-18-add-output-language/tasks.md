# Tasks

## 1. 出力言語の設定とシステムプロンプトの節

- [x] 1.1 `config.ts` に `SETTINGS_KEY_OUTPUT` / `SETTINGS_KEY_OUTPUT_LANGUAGE`(`constants.ts`)と `resolveOutputLanguage(settings)` を足し、D4 のロケール形式の値だけを返す。`ja_JP` は通り、`japanese`・数値・欠落は `undefined` になることを `bun test test/config.test.ts`(設定解決のケース)で確かめる
- [x] 1.2 `index.ts` の 1 回の `readGlobalSettings()` の結果から `resolveOutputLanguage` を解決し、`registerContinualHarness` の引数に渡す。`harness/install.ts` の `before_agent_start` が、登録時に渡した値を使い、リクエストのたびに設定を読み直さない。`en` / `en_*` 以外のときだけ `sections["spirits_output_language"]` に D5 の 3 行を置き、未設定と `en_US`・`en` では置かない。プロジェクト設定だけに `ja_JP` があるときは節を足さない。不正値 `japanese` は通知も節も出さない。同じ登録のまま設定ファイルを書き換えても節は足されず、拡張ファクトリを再実行した登録では足される（ホストの `/reload` がファクトリを再実行するかは D4 のとおり未計測で、ここでは再登録の経路だけを確かめる）。親の解決値が `ja_JP` でも、`src/rlm/spawn.ts` の `noExtensions: true` で作る子の resourceLoader には出力言語の節を渡さない。これらを `bun test test/harness-install.test.ts test/harness-prompt.test.ts test/rlm-spawn.test.ts` で確かめる
- [x] 1.3 `packages/spirits/README.md` の設定の表(`todo.toggleKey` を載せている表)に `output.language` の行を足し、既存の表の書式のまま読めることを `read` で確かめる

## 2. intent.md の見出しと意図スキル

- [x] 2.1 `constants.ts` の `INTENT_SECTION_HEADINGS`・`INTENT_REQUEST_HEADING` を `## Anchor` / `## In and Out of Scope` / `## Completion Criteria` / `## Open Questions` / `## Original Request` にし、5 見出しを名前で列挙する `INTENT_APPLY_*` の文もこの名前に合わせる。`shared/intent-document.ts` の見出し一致が新しい 5 つで通ることを `bun test test/harness-intent-paste.test.ts test/commands-intent-apply.test.ts` で確かめる
- [x] 2.2 `bundled-skills/sprt-opsx-intent/SKILL.md` の見出しを D2 の英語にし、出力テンプレートの 5 見出しと本文ラベル(`In scope` / `Out of scope`)を D1 にそろえる。`test/bundled-skills.test.ts` のうち intent だけを見る見出しの期待値も同じ作業で更新する。3 スキル共通の行数規則の期待値とファイル全体の実行は 4.5 に置く。規則・数値(60 行)・順序を変えていないことを `read` で前後を突き合わせる
- [x] 2.3 意図編集 HTML と `/spirits-intent-apply` の見本を新しい見出しに置き換え、`bun test test/harness-intent-html.test.ts test/harness-intent-transcript.test.ts test/commands-intent-apply.test.ts` が通ることを確かめる(英語見出し・日本語本文の見本を 1 つ残す)

## 3. レビュー報告の語彙とレビュースキル

- [x] 3.1 `constants.ts` の `REVIEW_FINDING_PROBLEM_FIELD` を `Problem` にし、`sprt-opsx-review-change/SKILL.md` の対応する項目名を `- Problem:` にする。`bun test test/constants-verify-report.test.ts` の項目名の一致が通ることを確かめる
- [x] 3.2 `shared/markdown-sections.ts` の `QUESTION_SECTION` / `FINDING_SECTION` / `REVIEW_OVERVIEW_SECTION` / `OPTION_FIELD_HEAD` / `MECHANICAL_VERDICT` と項目名(`Question` / `Options` / `Facts` / `Recommendation` / `Target` / `Problem` / `Ruling` / `Fix direction`)を D1 の英語にし、値の区切りを `[:：]`、判断の値を句点 2 種で切る形にする。`harness/review/paste.js` と `harness/review/digest.ts` が組み立てる行を同じ名前に合わせ、`html.ts` の固定ラベルは変えない。定数と組み立てる行が D1 と一致することを `read` で確かめる。見本が日本語見出しのままの `harness-review-html` と `harness-review-digest` の実行は 3.4 に置く
- [x] 3.3 `bundled-skills/sprt-opsx-review-change/SKILL.md` を英語にし、出力テンプレートを D1/D2 の見出し・項目・値にそろえる。同じ作業で `sprt-opsx-verify-deep/SKILL.md` の `## 決め方の規則` を同一の英文に訳し、節見出しを `## Deciding Rules` にする。2 スキルのその節本文が一致することを `read` で確かめる。範囲外・次の候補・やらないことの期待値と `bun test test/bundled-skills.test.ts` の全体実行は 4.5 に置く。frontmatter の `compatibility` から版指定を外し `metadata.version` を 1.7 に上げた本文(事前収集 1 の版比較の廃止、3 の schemaName を問わない `openspec instructions` 読み取り、総評の未確認事項の `openspec instructions` 未取得への置き換え = spec `sprt-opsx-review-change`「審査基準は実行中の CLI から読む」)も同じ作業で英訳し、本文にその規定として残ることを `read` で確かめる
- [x] 3.4 `test/review-fixtures.ts` と `test/harness-review-html.test.ts`・`test/harness-review-digest.test.ts`・`test/harness-review-paste.test.ts` の見本を D1 の語彙にする。英語見出し・日本語本文の報告から Q・選択肢・`mechanical` の一覧と `## Summary` の要点が出ること、`- Question:` と `- Question：` が同じ問いに読まれること、旧日本語見出しの報告から Q も機械的な指摘も出ないことを `bun test test/harness-review-html.test.ts test/harness-review-digest.test.ts test/harness-review-paste.test.ts` で確かめる

## 4. 深い検証報告の語彙と検証スキル

- [x] 4.1 `constants.ts` の `VERIFY_REPORT_HEADING_*` / `VERIFY_REPORT_NOT_COUNTED_NAME` / `SPEC_VERDICT_USER_DECISION` / `FAIL_PATTERN_REPORT_SECTION` を D1 の英語にし、`verify/digest.ts` の `DECISION_FIELD` を `[:：]` と `[^。.\r\n]` に変える。保管の見出しと供給節 `## 失敗の型` は変えない。定数の値が D1 と一致することを `read` で確かめる。スキル本文との一致と衝突検査は 4.5、見本を使う要点のテストは 4.4 で確かめる
- [x] 4.2 `shared/failure-patterns.ts` の実節を `FAIL_PATTERN_REPORT_SECTION`(`### Failure Patterns`)、冒頭の項目を `Mode`(`normal` / `reverification`)にし、保管の見出し(`# 失敗の型` / `### 既にある失敗の型`)と供給節 `## 失敗の型` は変えない。`test/shared-failure-patterns.test.ts` と `test/verify-report-failure-patterns.test.ts` の報告側の節名と `- Mode:` を同じ語に置き換え、保管の見出しは日本語のまま残す。両テストが通ることを確かめる
- [x] 4.3 `bundled-skills/sprt-opsx-verify-deep/SKILL.md` の残り(出力テンプレート、冒頭の項目、修正指示のフェンス内の小見出し、Phase 見出し、B-0〜B-7)を D1/D2 の英語にする。段落・番号・表の行を変えていないことを `read` で突き合わせる。`test/bundled-skills.test.ts` の残りの期待値更新と全体実行は 4.5 に置く
- [x] 4.4 `test/verify-digest-fixtures.ts` と、4.2 で置き換えていない `test/verify-report-*.test.ts`・`test/harness-review-digest.test.ts` の見本を新しい語彙にする。23 件の ID を確かめる見本は、archive 済みの `d-verify1.md` ではなく、その本文と件数を保って見出し・項目名・値だけ英語にした見本とする。英語見出し・日本語本文の報告から要点が出て `needs user decision` の SPEC が問いと選択肢ごと載ること、`needs user decision.` と `needs user decision。` の両方が引用されること、英語本文の報告も読めること、旧日本語見出しでは要点の構造を作らないことを `bun test test/verify-report-digest.test.ts test/verify-report-transcript.test.ts test/harness-review-digest.test.ts` で確かめる
- [x] 4.5 `test/bundled-skills.test.ts` の 3 スキル共通の行数規則と、範囲外・次の候補・やらないことの期待値を D1/D2 の英語に更新する。`test/constants-verify-report.test.ts` のスキル見出し一致(`FAIL_PATTERN_REPORT_SECTION` がスキルに 1 回だけあり、保管の `# 失敗の型` と供給の `## 失敗の型` とは衝突しないこと)も同じ作業で更新する。`bun test test/bundled-skills.test.ts test/constants-verify-report.test.ts` が通ることを確かめる

## 5. sprt-architecture-guards の翻訳

- [x] 5.1 `bundled-skills/sprt-architecture-guards/SKILL.md` と `references/check-generation.md`・`references/convention-registry.md`・`references/principles.md` を英語にする(節見出しは D2、規則・数値・例・順序は変えない)。`test/bundled-skills.test.ts` と `test/architecture-conventions.test.ts` が引用している日本語の期待値も同じ作業で更新する。両テストが通り、参照先のパス名が変わっていないことを確かめる

## 6. 本文の言語の規則を 5 スキルでそろえる

- [x] 6.1 5 スキルの本文に D6 の 1 文(出力言語の節があればその言語、無ければ change の文書の言語。`intent.md` は依頼の原文の言語)を同じ形で入れ、`sprt-opsx-apply/SKILL.md` の "Write the text under them in the language of the change's documents." を同じ文に置き換える。5 ファイルの文が同一であることを使い捨ての比較で 1 回確かめ、`bun test test/bundled-skills.test.ts test/spirits-apply-prompt.test.ts` を通す

## 7. 統合検査

- [x] 7.1 `bun run check` をリポジトリルートで実行し、biome・`tsc -p tsconfig.scripts.json`・パッケージの型検査がすべて通ることを確かめる
- [x] 7.2 `bash scripts/test-clean-env.sh check test` を単独で実行し、0 fail を確かめる
- [x] 7.3 `openspec validate add-output-language --strict` が終了コード 0 になることを確かめる
- [x] 7.4 4 つのスキル(`intent`・`review-change`・`verify-deep`・`architecture-guards`)の SKILL.md と references に日本語の文が残っていないことを使い捨ての確認で 1 回確かめる(コードとして引用する識別子と D7 の固定文言は除く)
