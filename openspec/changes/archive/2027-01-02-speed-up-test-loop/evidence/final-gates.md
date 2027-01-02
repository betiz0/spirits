# 最終ゲート (7.4)

測定日: 2027-01-01 (UTC)
測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / nproc 32 / TZ 未設定 (システム時刻帯 UTC)

| command | exit | 要旨 |
|---|---:|---|
| `bun run check` | 0 | biome `Checked 33 files. No fixes applied.`、`tsc -p tsconfig.scripts.json --noEmit`、`cd packages/spirits && bun run check` (`tsc --noEmit`) が成功 |
| `bash scripts/test-clean-env.sh check test install` | 0 | `check`、`test`、`install` の各スイートが成功。`test` は並列 170 ファイル / 2746 pass / 0 fail、統合 1 ファイル / 2 pass / 0 fail。`install` は 171 passed / 0 failed |
| `openspec validate speed-up-test-loop --strict` | 0 | `Change 'speed-up-test-loop' is valid` |

- 3 コマンドの終了コードはすべて 0。
- `test-clean-env.sh check test install` の test スイートは `bun run test:all` を実行し、統合テストを別プロセスで走らせている。
- `openspec validate --strict` は WARNING を含めて exit 0。

## 8.5 の再実行 (2027-01-01)

| command | exit | 要旨 |
|---|---:|---|
| `bun run check` | 0 | biome `Checked 33 files. No fixes applied.`、`tsc -p tsconfig.scripts.json --noEmit`、`cd packages/spirits && bun run check` (`tsc --noEmit`) が成功 |
| `bash scripts/test-clean-env.sh check test install` | 0 | `check`、`test`、`install` の各スイートが成功。`test` は並列 170 ファイル / 2751 pass / 0 fail、統合 1 ファイル / 2 pass / 0 fail。`install` は 171 passed / 0 failed |
| `openspec validate speed-up-test-loop --strict` | 0 | `Change 'speed-up-test-loop' is valid` |

`bun run test:all` を 3 回実行したいずれも exit 0:

| 回 | parallel wall | parallel 件数 | integration wall | integration 件数 | exit |
|---:|---:|---:|---:|---:|---:|
| 1 | 17.934 s | 2751 pass / 0 fail / 170 files | 4.684 s | 2 pass / 0 fail | 0 |
| 2 | 17.969 s | 2751 pass / 0 fail / 170 files | 4.705 s | 2 pass / 0 fail | 0 |
| 3 | 17.967 s | 2751 pass / 0 fail / 170 files | 4.700 s | 2 pass / 0 fail | 0 |

- 3 回とも fail 0、件数は 2751 + 2 = 2753 で、1.1 の基準値 2736 以上。
- `test-clean-env.sh check test install` は exit 0。

## 9.3 の再実行 (2027-01-02)

- `bun run check`: exit 0。biome `Checked 33 files. No fixes applied.`、`tsc -p tsconfig.scripts.json --noEmit`、`cd packages/spirits && bun run check` (`tsc --noEmit`) が成功。
- `openspec validate speed-up-test-loop --strict`: exit 0。`Change 'speed-up-test-loop' is valid`。
- `HOME=/tmp/spirits-c3-home.gYCwtI bash scripts/test-clean-env.sh test`: 3 回とも exit 0。

| 回 | clean-env wall | parallel | integration | 合計件数 | exit |
|---:|---:|---|---|---:|---:|
| 1 | 21.032 s | 2759 pass / 0 fail / 170 files (20.992 s) | 2 pass / 0 fail / 1 file (4.470 s) | 2761 | 0 |
| 2 | 21.035 s | 2759 pass / 0 fail / 170 files (21.008 s) | 2 pass / 0 fail / 1 file (4.542 s) | 2761 | 0 |
| 3 | 21.023 s | 2759 pass / 0 fail / 170 files (20.994 s) | 2 pass / 0 fail / 1 file (4.513 s) | 2761 | 0 |

- 3 回とも C-1・C-2 の回帰を含む全件で fail 0、件数は同一の 2759 + 2 = 2761 で、1.1 の基準値 2736 以上。

## 9.3 の最終再実行 (2027-01-02)

- `bun run check`: exit 0（biome、scripts の `tsc`、packages の `tsc`）。
- `openspec validate speed-up-test-loop --strict`: exit 0。
- `HOME=/tmp/spirits-c3-home.gYCwtI bash scripts/test-clean-env.sh test`: 3 回とも exit 0。

| 回 | clean-env wall | parallel | integration | 合計件数 | exit |
|---:|---:|---|---|---:|---:|
| 1 | 21.005 s | 2759 pass / 0 fail / 170 files (20.968 s) | 2 pass / 0 fail / 1 file (4.471 s) | 2761 | 0 |
| 2 | 21.013 s | 2759 pass / 0 fail / 170 files (20.985 s) | 2 pass / 0 fail / 1 file (4.564 s) | 2761 | 0 |
| 3 | 21.036 s | 2759 pass / 0 fail / 170 files (21.008 s) | 2 pass / 0 fail / 1 file (4.571 s) | 2761 | 0 |

- 3 回とも C-1・C-2 の回帰を含む全件で fail 0、件数は同一の 2761 で、1.1 の基準値 2736 以上。

## 9.3 の PID 照合後再実行 (2027-01-02)

- `bun run check`: exit 0。
- `openspec validate speed-up-test-loop --strict`: exit 0。
- `HOME=/tmp/spirits-c3-home.gYCwtI bash scripts/test-clean-env.sh test`: 3 回とも exit 0。

| 回 | clean-env wall | parallel | integration | 合計件数 | exit |
|---:|---:|---|---|---:|---:|
| 1 | 21.026 s | 2759 pass / 0 fail / 170 files (20.984 s) | 2 pass / 0 fail / 1 file (4.597 s) | 2761 | 0 |
| 2 | 21.069 s | 2759 pass / 0 fail / 170 files (21.040 s) | 2 pass / 0 fail / 1 file (4.586 s) | 2761 | 0 |
| 3 | 21.027 s | 2759 pass / 0 fail / 170 files (20.997 s) | 2 pass / 0 fail / 1 file (4.589 s) | 2761 | 0 |

- 3 回とも C-1・C-2 の回帰を含む全件で fail 0、件数は同一の 2761 で、1.1 の基準値 2736 以上。
