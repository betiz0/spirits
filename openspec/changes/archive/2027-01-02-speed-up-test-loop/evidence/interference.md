# 並列実行の干渉確認 (7.3)

測定日: 2027-01-01 (UTC)
測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / `nproc` 32 / cgroup memory limit `max` / `TZ` 未設定 (システム時刻帯 UTC)
測定方法: 他のテストを走らせない状態で、`bun run test:fast` と `bun run test:all` を既定の並列数 4 で 3 回ずつ、ランダム順は `packages/spirits` で `bun test --parallel=4 --path-ignore-patterns '**/managed-pi-integration.test.ts' --randomize --seed=<seed>` を直接 3 seed で実行した。

## 訂正 (seed 1 の結論)

以前の記録 (並列数 8) では、seed 1 の失敗を「8 worker + 子 Bun プロセスの同時起動で起きる Bun ランタイム側の干渉」としていた。design Context の実測に基づき、この結論を「実行環境の資源の上限 (プロセス数 1228)」に訂正する。

- design Context: サンドボックス (podman) 内のサービスはプロセス数の上限が 1228。8 worker・ランダム順 seed 1 の失敗はこの上限への到達が原因だった。上限の無いホストでは同じ seed が 4 回とも成功し (最大 1242)、ホストで上限を 1228 にすると 13 件失敗した。4 worker は上限 1228 でも seed 1 (最大 737) と `test:all` (最大 628、17.4 秒) が成功した。
- 今回の環境も同じ cgroup サービスで `pids.max = 1228`。並列数 4 の seed 1 は 2746 件すべて成功し、`pids.peak` は 745、`pids.events` の `max` は増えなかった。

## 入口の 3 回ずつ (並列数 4)

| 入口 | 回 | files | pass | fail | exit | wall (s) |
|---|---:|---:|---:|---:|---:|---:|
| `bun run test:fast` | 1 | 170 | 2746 | 0 | 0 | 16.970 |
| `bun run test:fast` | 2 | 170 | 2746 | 0 | 0 | 16.984 |
| `bun run test:fast` | 3 | 170 | 2746 | 0 | 0 | 16.829 |
| `bun run test:all` | 1 | 170 + 1 | 2746 + 2 = 2748 | 0 | 0 | 16.882 |
| `bun run test:all` | 2 | 170 + 1 | 2746 + 2 = 2748 | 0 | 0 | 17.021 |
| `bun run test:all` | 3 | 170 + 1 | 2746 + 2 = 2748 | 0 | 0 | 17.022 |

- 6 回とも fail 0 で、件数は同じ。`test:all` は並列側 170 ファイル / 2746 件と統合テスト 1 ファイル / 2 件を同時に走らせる。
- `test:fast` の wall は 16.829〜16.984 秒、`test:all` は 16.882〜17.022 秒。両入口の差はほぼ無く、統合テスト側 (内部 4.6 秒台) は並列側 (16.8 秒台) と同時に終わる。

## ランダム順 3 seed (並列数 4)

| 実行 | seed | files | pass | fail | exit | wall (s) | `pids.peak` | 備考 |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 並列 `--randomize` | 1 | 170 | 2746 | 0 | 0 | 13.765 | 745 | 成功 |
| 並列 `--randomize` | 42 | 170 | 2746 | 0 | 0 | 16.229 | 763 | 成功 |
| 並列 `--randomize` | 20270101 | 170 | 2746 | 0 | 0 | 12.769 | 763 | 成功 |

- 3 seed とも fail 0。`pids.events` の `max` はいずれも増加せず、上限 1228 には達していない。
- 単一ファイル実行との差分確認: `bun test test/managed-pi-host-artifact.test.ts` が 51 ms (2 pass / 0 fail)、`bun test --parallel=4 test/managed-pi-host-artifact.test.ts` が 47 ms (2 pass / 0 fail) で、単独・並列の差はなかった。

## 以前の記録 (並列数 8)

| 入口 | 回 | files | pass | fail | exit | wall (s) |
|---|---:|---:|---:|---:|---:|---:|
| `bun run test:fast` | 1 | 170 | 2745 | 0 | 0 | 11.548 |
| `bun run test:fast` | 2 | 170 | 2745 | 0 | 0 | 11.523 |
| `bun run test:fast` | 3 | 170 | 2745 | 0 | 0 | 11.509 |
| `bun run test:all` | 1 | 170 + 1 | 2745 + 2 = 2747 | 0 | 0 | 11.490 |
| `bun run test:all` | 2 | 170 + 1 | 2745 + 2 = 2747 | 0 | 0 | 11.468 |
| `bun run test:all` | 3 | 170 + 1 | 2745 + 2 = 2747 | 0 | 0 | 11.503 |

| 実行 | seed | files | pass | fail | exit | wall (s) | 備考 |
|---|---:|---:|---:|---:|---:|---:|---|
| 並列 `--randomize` | 1 | 170 | 2740 | 5 | 1 | 9.041 | 失敗 (上限に達したと見られる) |
| 並列 `--randomize` (同じ seed の再試行) | 1 | 170 | 2739 | 6 | 1 | 9.040 | 失敗 (上限に達したと見られる) |
| 並列 `--randomize` | 42 | 170 | 2745 | 0 | 0 | 10.922 | 成功 |
| 並列 `--randomize` | 20270101 | 170 | 2745 | 0 | 0 | 11.856 | 成功 |
| 並列なし `--randomize` | 1 | 171 | 2747 | 0 | 0 | 50.610 | 成功 |

- seed 42、seed 20270101: 並列・ランダム順でも fail 0。
- seed 1: 並列数 8 の 2 回とも失敗。同じ seed の並列なしは 2747 件すべて成功。失敗したテストは `test/child-entry.test.ts` の 4 件、`test/managed-commands.test.ts` の `two processes that write different fields both land`、再試行では `test/rlm-hostfn.test.ts` の `nested host fn receives the same resolver`。直接の原因は子プロセスの異常終了 (`EAGAIN` / `SIGABRT`)。
- 上記の seed 1 の失敗は、design Context の実測に従い「実行環境の資源の上限 (プロセス数 1228)」として区分する。skip・アサーションの緩和・並列数の引き下げはしていない。
- test:fast / test:all の既定 3 回ずつは fail 0・件数一定。ランダム順の失敗は seed 1 のみ。

## 分類

- 並列数 4: seed 1 / 42 / 20270101 がいずれも fail 0。上限 1228 には到達せず。
- 並列数 8: seed 1 のみ失敗。実行環境の資源の上限。並列数 4 では再現しない。
- test:fast / test:all の既定 3 回ずつは fail 0・件数一定。
