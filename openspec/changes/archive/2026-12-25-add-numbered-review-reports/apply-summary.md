# Apply summary

- Change: add-numbered-review-reports
- Progress: 10/10

## 1. 定数と harness の書き込み

- Completed tasks: 1.1, 1.2, 1.3

### Decisions
タスクが認めた2形式のうち prefix + extension の形採った。`REVIEW_REPORT_FILE_PREFIX = "review"` と `REVIEW_REPORT_FILE_EXTENSION = ".md"` を `constants.ts` の `REVIEW_HTML_FILE_NAME` の直後に置き、名前生成と連番スキャンの両方がこの2定数だけを使うようにした(正規表現定数は作らず、スキャンは startsWith/endsWith + 数字判定)。

### Deviations from design
None

### Interfaces for later chunks
- `src/constants.ts`: `REVIEW_REPORT_FILE_PREFIX` / `REVIEW_REPORT_FILE_EXTENSION`
- `src/harness/review/html.ts`: 局所関数 `nextReviewReportNumber(dir)`(最大値+1、gap は埋めない);`writeReviewPage` は `resolveChangeRoot` 成功後・`review.html` 前に `createRegularFileExclusive` で `reviewN.md` を書く(自前 try、失敗時は通知なしで続行)
- `test/harness-review-html.test.ts`: helper `savedReports(changeRoot)`(連番ファイル名の抽出)

### Remaining issues
None

検証結果:
- `cd packages/spirits && bun test test/harness-review-html.test.ts` → 49 pass / 0 fail(新規4: `review1.md` 正文一致+通知1回、gap 1・3→4 で既存不変、`reviewN.md` が symlink なら書き通さない、ディレクトリ書込不可で Markdown だけが失敗し `review.html` は上書き・通知1回。既存の run 境界・対象不成立・非対話の各ケースに `savedReports` 検証を追加、上書きテストを `review1.md`/`review2.md` 込みに更新)
- `bun run check` → exit 0
- 隣接の `architecture-conventions.test.ts`(7 pass)と `harness-intent-html-serve.test.ts`(26 pass)も正常

## 2. harness の引数解析

- Completed tasks: 2.1, 2.2, 2.3

### Decisions
`--store` の判定は html.ts の file-local 定数 `REVIEW_STORE_FLAG = /(?:^|\s)--store(?:$|[=\s])/u` (`--store <id>` と `--store=<id>`、値なし、第 1 引数が `--store` 自体も対象不成立)。spec が不成立とするのは `--store` だけなので、`--store` 以外の未知のフラグは `@file`・instruction と同样に書く。検証: `bun test test/harness-review-html.test.ts` 50 pass / 0 fail、`bun run check` exit 0、フル suite 2709 pass / 0 fail。

### Deviations from design
None

### Interfaces for later chunks
- `packages/spirits/src/harness/review/html.ts`: file-local `REVIEW_STORE_FLAG`。対象一致は `firstArgument !== "" && !REVIEW_STORE_FLAG.test(line.rest)`(連番スキャン・`createRegularFileExclusive` は不変)。
- 後続 chunk 3 が受け取る入力形: `/skill:sprt-opsx-review-change <change> @openspec/changes/<change>/reviewN.md <instruction>`(harness はこの行で両方書く)。

### Remaining issues
None

変更ファイル:
- `packages/spirits/src/harness/review/html.ts`
- `packages/spirits/test/harness-review-html.test.ts`(新規 1: `an input with @file and an instruction writes the page and the next report`、旧 `...followed by another argument...` → `...followed by --store...`)
- `docs/spirits-design.md`(「レビュー結果 HTML」の対象が決まらない条件)
- `openspec/changes/add-numbered-review-reports/tasks.md`(2.1–2.3 を `[x]`)

## 3. 同梱 skill の本文

- Completed tasks: 3.1, 3.2

### Decisions
- 検証の実機観測 5 項目は「対象版ホストで記録する」もので、Workflow follow-up のレビュー実行（archive 前）で測るのが変更の予定どおり。3.1/3.2 は「本文に規定がある」検証（新規テスト + `bun run check` exit 0）で完了とした。
- 節内参照は `section()` テストの最初の一致が実見出しになるよう、`## ` 無しの引用名で書いた。

### Deviations from design
None

### Interfaces for later chunks
- `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md`: frontmatter `version: "1.9"`、新節 `## Previous Review Result`・`## Review Phases`、report テンプレートの `## Intent Comparison` と `## Seams` の間の `## Previous Findings`（表、`解消`/`一部解消`/`未解消`）
- `packages/spirits/test/bundled-skills.test.ts`: 新規テスト `sprt-opsx-review-change carries the previous-report argument, the two phases, and Previous Findings`、version 固定を 1.9 へ

### Remaining issues
- 3.1 の実機観測 5 項目（前回なし=Phase 1、有効 `@file`=Phase 2、対象外 `@file`、未解消指摘の連続レビュー、`@file` の展開形式）はまだ未実施。Workflow follow-up のレビュー 2 巡（review1→review2）で同じ run から記録すること。
- 検証実績: `bun test test/bundled-skills.test.ts` 39 pass / 0 fail、`bun run check` exit 0。

## 4. 検証

- Completed tasks: 4.1, 4.2

### Decisions
なし(検証のみ)。4.1: `bun run check` exit 0、`cd packages/spirits && bun test` 2710 pass / 0 fail exit 0、`bash scripts/test-clean-env.sh` exit 0(全 suite passed、185 passed / 0 failed の shell suite 含む)。4.2: `openspec validate add-numbered-review-reports --strict` exit 0。

### Deviations from design
None

### Interfaces for later chunks
なし(この chunk はコード変更なし、`tasks.md` の 4.1・4.2 を `[x]` にしたのみ)。

### Remaining issues
- chunk 3 から引き継ぎ: 3.1 の実機観測 5 項目(前回なし=Phase 1、有効 `@file`=Phase 2、対象外 `@file`、未解消指摘の連続レビュー、`@file` の展開形式)は未実施のまま。Workflow follow-up のレビュー 2 巡(review1→review2)で同じ run から記録すること。

## Changed files

- packages/spirits/src/constants.ts
- packages/spirits/src/harness/review/html.ts
- packages/spirits/test/harness-review-html.test.ts
- openspec/changes/add-numbered-review-reports/tasks.md
- docs/spirits-design.md
- packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md
- packages/spirits/test/bundled-skills.test.ts
