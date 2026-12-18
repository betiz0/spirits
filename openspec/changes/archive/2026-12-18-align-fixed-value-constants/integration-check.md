# 統合検査の証跡 (タスク 6.1 / 6.2 / 6.3)

実行日時: 2026-12-18 (chunk 6)。実行ディレクトリは特記が無ければリポジトリルート。

## 6.1 置き換えで値が変わっていないこと (検索)

| 検索 | 結果 | 判定 |
| --- | --- | --- |
| `rg --glob 'packages/spirits/src/**' --glob 'scripts/**/*.ts' -F '"spirits-v"'` | `constants.ts` の `RELEASE_TAG_PREFIX = "spirits-v"` の 1 件 | OK (定義だけ) |
| 同上 `-F '"spirits-linux-x64"'` | `constants.ts` の `RELEASE_ARTIFACT_NAME` の 1 件 | OK |
| 同上 `-F '"settings.json"'` | `constants.ts` の `SETTINGS_FILE_NAME` の 1 件 | OK |
| `rg -n '2147483647' packages/spirits/src` | `repl/cell.ts:34` の `MAX_TIMEOUT` の 1 件 | OK |
| `rg -n '2147483647' packages scripts` (参考) | src 1 件 + `test/config.test.ts:200` と `test/cell.test.ts:168,170,180` の fixture | 除外対象 (1.4) |
| `rg --glob 'scripts/**/*.ts' -F '"spirits_verify_report_save"'` | `managed-pi-compat/fixtures/verify-report-probe.ts` の 1 件 | OK (fixture だけ) |

## 6.2 層・循環・重複の基準

- `cd packages/spirits && bun test test/architecture-conventions.test.ts` → **7 pass / 0 fail / 24 expect() calls**
  (`no violations`、`cycles and duplication match the registry`、`every reportable rule id exists in the registry` を含む。`ARCH-REPL` により repl の `constants.ts` import 追加も検査済み)
- `git diff --name-only docs/architecture/convention-registry.md` → 出力なし (`registry:layer-members`、`registry:cycles: []`、重複の基数 0 は無変更)

## 6.3 全体の検査とテスト、1.5 との比較

- `cd packages/spirits && bun test test/update-run.test.ts test/update-routing.test.ts` → **20 pass / 0 fail / 96 expect() calls / 2 files**、`update-baseline-before-replacement.md` の 1.5 基準と同一。
  比較した期待値の行も無変更 (`test/update-run.test.ts:173,198` = `["/repos/betiz0/spirits/releases"]`、`:185` = `endsWith("spirits-linux-x64")`、`test/update-routing.test.ts:131` = `includes("spirits-v0.2.0")`、`releaseTag` は `spirits-v0.3.0` / `spirits-v0.2.0` / `spirits-v0.4.0-rc.1`)。両ファイルは `git status` 上 変更なし (新規テストは `fixed-value-contract.test.ts` のみ)。
- `bun run check` (ルート) → exit 0。`biome check --error-on-warnings`、`tsc -p tsconfig.scripts.json --noEmit`、`packages/spirits` の `tsc --noEmit` とも 0 件。
- `bash scripts/test-clean-env.sh check test` → **2408 pass / 0 fail / 10894 expect() calls / 161 files**、`ok - all suites passed with no spirits or pi variables in the environment`。chunk 1 時点の 2405 から +3 は chunk 5 の `fixed-value-contract.test.ts`。
- `openspec validate align-fixed-value-constants --strict` → `Change 'align-fixed-value-constants' is valid`、exit 0。

## 状態

tasks.md の 1.1〜6.3 がすべて `[x]`。実装は未コミット (変更 38 ファイル + 新規 3: `docs/architecture/fixed-value-constants.md`、`packages/spirits/test/fixed-value-contract.test.ts`、本 change ディレクトリ)。
