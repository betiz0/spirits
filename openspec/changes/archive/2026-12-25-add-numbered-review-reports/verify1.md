# Verification Report: add-numbered-review-reports

## Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 10/10 tasks、ADDED+MODIFIED 要求 9 件すべてに実装痕跡 (REMOVED/RENAMED なし → 該当チェックは Not applicable) |
| Correctness  | 要求マッピング 9/9、シナリオは harness 側 22 件が自動テストでカバー、skill 側 (モデル指示驱动) 16 件は本文規定のみ — Not verified (タスク 3.1 の実機観測 5 項目が未実施、apply-summary が Workflow follow-up へ明示的に繰り越し) |
| Coherence    | design D1〜D9 すべてfollow、コードパターン逸脱なし |

検証実行の証拠 (この run で再実行):
- `openspec validate add-numbered-review-reports --strict` → exit 0
- `bun run check` → exit 0 (biome / tsc scripts / tsc spirits)
- `cd packages/spirits && bun test` → 2710 pass / 0 fail (対象 2 ファイルは 89 pass / 0 fail)
- `bash scripts/test-clean-env.sh` → exit 0 (shell suite 185 passed / 0 failed)

変更は未コミット (作業ツリー): `constants.ts` +13、`harness/review/html.ts` +76/-19、`SKILL.md` +42、`harness-review-html.test.ts` +134、`bundled-skills.test.ts` +38、`docs/spirits-design.md` 1 行。

## Completeness

### Task Completion: 10/10 完了
`openspec instructions apply` の progress は complete 10 / total 10 / remaining 0、state `all_done`。

### Spec Coverage: 9 要求すべてに実装対応

ADDED (opsx-review-report、新規 capability):
1. **レビュー結果 Markdown の作成** → `html.ts:523-537` (`writeReviewPage` 内の `reviewN.md` 書き込み、`createRegularFileExclusive` 排他的作成、自前 try で失敗時サイレント続行、`review.html` の前・同一 settle 境界、本文は `slot.answer` のそのまま)
2. **レビュー結果 Markdown は連番で残る** → `html.ts:487-497` (`nextReviewReportNumber`: 最大値 +1、穴は埋めない、既存 0 で 1。`REVIEW_REPORT_FILE_PREFIX`/`REVIEW_REPORT_FILE_EXTENSION` の 2 定数のみ使用、`review.html` は拡張子でSerie外)
3. **レビュー結果 Markdown の対象の一致** → 同一 settle パスを通る (対象一致・TUI のみ・CLI 解決結果を run をまたいで保持せず settle 毎に `resolveChangeRoot`)。`O_NOFOLLOW|O_EXCL` で最終シンボリックリンクを追わない (`shared/regular-file.ts:155-169`)

MODIFIED (opsx-review-html):
4. **レビュー結果 HTML の作成** → 従来実装のまま +「`review.html` が連番にならない」をテストで固定 (`harness-review-html.test.ts` の上書きテストが `["intent.md","review.html","review1.md","review2.md"]` を検証)
5. **レビュー結果 HTML の対象の一致** → `html.ts:414` `REVIEW_STORE_FLAG = /(?:^|\s)--store(?:$|[=\s])/u`。`@file`・instruction は対象を保ち、`--store` のときだけ不成立 (不成立は第 1 引数なし・`--store`・CLI 解決不能の 3 条件のみ、という delta と一致)

ADDED (sprt-opsx-review-change):
6. **前回レビュー結果の受け取り** → `SKILL.md:50-58` (Previous Review Result 節: change dir 内の読み取り可能な通常ファイル限定、展開済み本文は元パス特定+同じ検査を通ったときだけ受理、いずれか失敗で前回なし)
7. **前回指摘の確認** → `SKILL.md:368-377` (Previous Findings 表 `| ID | One-line summary | Confirmation |`、`解消`/`一部解消`/`未解消`、前回なしでは節を置かない、`一部解消`/`未解消` は同一 ID で `## Findings` へ重大度・`- Ruling:`・修正方向・Q を維持して引き継ぎ、同じ欠陥に新しい R-n を立てない)
8. **前回結果の有無でレビューを 2 相に分ける** → `SKILL.md:60-73` (Phase 1 全面 / Phase 2 は前回 R-n 確認・変更成果物・`openspec validate --strict` の 3 項目限定、D9 の mtime 比較と全計画成果物フォールバック、Phase 2 で判明した欠陥 (Blocker 含む) を `Findings Not Counted` へ逃がさない)

MODIFIED (sprt-opsx-review-change):
9. **レビューレポートの出力** → テンプレートに `## Previous Findings` (Intent Comparison と Seams の間) を条件付きで追加、既存 8 節は維持

REMOVED / RENAMED: delta specs になし → 該当チェックは **Not applicable**。

## Correctness

### Requirement Implementation Mapping: 9/9
上表のとおり全要求に実装箇所を特定。実装意図との乖離は検出せず。

### Scenario Coverage
- **harness 側 22 シナリオ (opsx-review-report 9 + opsx-review-html 13): 全カバー**。新規テスト: `a clean review saves its answer verbatim as review1.md beside the page`、`a gap in the series is skipped and the earlier reports keep their bytes`、`an existing reviewN.md that is a symlink is never written through`、`a directory that will not take new files loses only the report...` (Markdown 固有失敗: 書き込み可な既存 `review.html` + ディレクトリ書込不可)、`an input with @file and an instruction writes the page and the next report`、`an input whose name is followed by --store writes nothing and says so once` (旧「another argument」テスト名を `--store` 参照へ更新=R-9 対応済み)。run 境界 (settle 前・aborted・error・settle abort)・対象不成立 (名前なし・`--store`・CLI 解決不能)・非対話 (rpc/print/json) の各ケースに `savedReports()` 検証が増えている (R-7)。通知が 1 回のままである検証も全ケース入り。
- **skill 側 16 シナリオ (前回受け取り 5 + 前回指摘確認 5 + 2 相 3 + レポート出力 3): Not verified**。根拠は SKILL.md の本文規定 + `bundled-skills.test.ts` の本文固定テストのみで、タスク 3.1 が要求する実機観測 5 項目 (前回なし=Phase 1、有効 `@file`=Phase 2、対象外 `@file`、未解消指摘の連続レビュー、`@file` の展開形式) の記録が存在しない。apply-summary.md が「Remaining issues」として Workflow follow-up (archive 前のレビュー 2 巡) へ明示的に繰り越しており、意図的な後置き。main spec の「モデルへの指示で実現するシナリオに自動テストを求めない」により自動テスト不足自体は欠陥ではないが、実機観測の証拠はこのレポートでは確認できない。

## Coherence

### Design Adherence: D1〜D9 follow
- D1 harness が書く ✓ / D2 harness 局所採番 + `createRegularFileExclusive`、共通層新設なし (`verify` への import なし、`architecture-conventions.test.ts` 通過) ✓ / D3 `review.html` は上書きのまま ✓ / D4 引数 `@<file>` ✓ / D5 展開済み本文は元パス確認つきのみ受理 ✓ / D6 切替は前回ファイルの有無 ✓ / D7 全 R-n を表へ、未解消・一部解消は `## Findings` へ同一 ID 引き継ぎ ✓ / D8 表形式・3 値 ✓ / D9 mtime 比較・生成物を除く・比較不能時フォールバック・Phase 1 に適用なし ✓
- design.md D5 の「未確認: 対象版ホストが `@<file>` を実際にどう展開するか」は実機観測待ちのまま残存 (上記 WARNING と同一事項)。

### Code Pattern Consistency: 逸脱なし
定数は `constants.ts` の `REVIEW_HTML_FILE_NAME` 直後 (タスク 1.1 の場所どおり)、`REVIEW_STORE_FLAG` は html.ts の file-local で doc コメントつき。テストは既存ファイルに既存命名様式 (英文・振る舞い名) で追加。トップレベル import のみ、`any` なし、`bun run check` exit 0。

## Issues

### CRITICAL
なし。

### WARNING
1. **タスク 3.1 の実機観測 5 項目が未実施** (skill 側 16 シナリオのシナリオカバレッジが Not verified)。design D5 の「未確認」もこれに紐づく。推奨: archive 前に Workflow follow-up どおり本変更へ `sprt-opsx-review-change` を 2 巡実行する — 1 巡目で `review1.md` が生成され Phase 1 になること、2 巡目を `/skill:sprt-opsx-review-change add-numbered-review-reports @openspec/changes/add-numbered-review-reports/review1.md <instruction>` で開き Phase 2 化と `## Previous Findings` の出力、対象外 `@file` で Phase 1 へ落ちることを確認し、`@<file>` の展開形式 (元パスが残るか) を観測して記録する (例: 変更ディレクトリへ evidence ファイル)。観測結果を apply-summary.md の Remaining issues の解消として反映する。

### SUGGESTION
なし。

## Final Assessment

実行したチェックに CRITICAL なし。タスク 10/10、要求マッピング 9/9、harness 側 22 シナリオはテストでカバー、design D1〜D9 follow、全ゲート (`bun run check` / `bun test` 2710 pass / `test-clean-env.sh` / `openspec validate --strict`) exit 0。

ただし **skill 側の 16 シナリオは Not verified: タスク 3.1 の実機観測 5 項目 (前回なし=Phase 1、有効 `@file`=Phase 2、対象外 `@file`、未解消指摘の連続レビュー、`@file` の展開形式) の記録が存在せず、apply-summary.md が archive 前の Workflow follow-up へ繰り越しているため**。WARNING 1 件。この実機観測と Workflow follow-up (レビュー・深い検証を通す) を済ませるまで archive の準備完了とは判定しない。