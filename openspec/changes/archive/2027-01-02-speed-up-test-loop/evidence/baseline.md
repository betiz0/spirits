# 変更前のベースライン

測定日: 2027-01-01 (UTC) / リポジトリ: /home/betiz/projects/spirits

## 実行環境

- Bun: 1.5.0（`bun test` ヘッダー: `bun test v1.5.0 (9749a871a)`）
- nproc: 32
- cgroup v2: `/user.slice/user-1000.slice/user@1000.service/run-p86-i2476149.service`
- cgroup memory limit: `memory.max = max`（無制限）、`memory.high = max`
- MemTotal: 128201100 kB（約 122 GiB）
- TZ: 未設定。システム時刻は UTC（`date` と `date -u` が一致）
- cwd: `packages/spirits`（`bunfig.toml` の `preload = ["./test/preload.ts"]`）

design.md が前提にしている「cgroup memory 1.07 GiB の開発機」とは異なり、この開発機は memory limit が無い（32 スレッドという点だけ一致）。

## 4 つの実行（それぞれ 1 回）

| # | command | wall (s) | bun 報告 (s) | files | pass | fail | expect() | exit | TZ |
|---|---------|---------:|-------------:|------:|-----:|-----:|---------:|-----:|----|
| 1 | `cd packages/spirits && bun test` | 125.755 | 125.73 | 170 | 2736 | 0 | 12449 | 0 | 未設定（UTC） |
| 2 | `bun test test/managed-pi-integration.test.ts` | 80.329 | 80.32 | 1 | 2 | 0 | 23 | 0 | 未設定（UTC） |
| 3 | `bun test --parallel=8 --path-ignore-patterns '**/managed-pi-integration.test.ts'` | 11.808 | 11.80 | 169 | 2734 | 0 | 12426 | 0 | 未設定（UTC） |
| 4 | `bun test --parallel=8` | 83.230 | 83.23 | 170 | 2736 | 0 | 12449 | 0 | 未設定（UTC） |

補足:

- #2 の当該テストの計時は 80280.58ms、#4 では 80306.18ms。wall の差は起動・収集。
- #1 と #4 は同じ 170 ファイル・2736 件。#3 は 169 ファイル・2734 件で、差分は統合テスト 1 ファイル（2 件）。
- design.md の元測定（127 秒 / 80.36 秒 / 11.57 秒、1.07 GiB cgroup）に対し、本次測は 125.755 秒 / 80.329 秒 / 11.808 秒で、傾向は同じ。

## 基準値

以後の比較の基準値: **2736 件**（全 170 ファイルの `bun test`、#1）。

## JST での既知の失敗（補足実行・修正前）

| command | wall (s) | pass | fail | exit | TZ |
|---------|---------:|-----:|-----:|-----:|----|
| `TZ=Asia/Tokyo bun test test/managed-pi-host-artifact.test.ts` | 0.042 | 1 | 1 | 1 | Asia/Tokyo |

失敗内容: `test/managed-pi-host-artifact.test.ts:95` が `1970-01-01 00:00:00` を期待するが、`tar --full-time -tvzf` の出力が `1970-01-01 09:00:00`（JST）になる。`tar` の verbose listing だけの失敗で、同じテストの残り 1 件は成功。この開発機では TZ 未設定時の時刻系が UTC のため、上記 4 つの実行では失敗しない。
