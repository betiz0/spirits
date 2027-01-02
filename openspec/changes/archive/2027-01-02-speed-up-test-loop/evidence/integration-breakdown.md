# 統合テストの項目別内訳 (80 秒の主因)

測定日: 2027-01-01 (UTC)
測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / nproc 32 / cgroup memory limit `max` / TZ 未設定 (UTC)
測定方法: 他のテストを一切走らせず、`cd packages/spirits && bun test test/managed-pi-integration.test.ts` を 6 回実行し、Task 4.2 が出力する項目別内訳 (`[integration] ...`) を記録した。うち 3 回は項目別の行まで採取した。

## 6 回の合計値 (test 単独)

| 回 | wall (ms) | 項目の合計 (ms) | プロセス全体 (ms) | 項目外 (ms) |
|---:|---:|---:|---:|---:|
| 1 | 80411 | 63288 | 80336 | 17048 |
| 2 | 80413 | 63318 | 80342 | 17024 |
| 3 | 80400 | 63305 | 80332 | 17027 |
| 4 | 80387 | 63287 | 80307 | 17020 |
| 5 | 80346 | 63259 | 80280 | 17021 |
| 6 | 80390 | 63314 | 80320 | 17006 |

- 6 回の wall は 80.35〜80.41 秒。件数は毎回 2 pass / 0 fail。
- 項目の合計 63.3 秒に対し項目外が 17.0 秒ある。項目外は `run()` の外で走る処理 (runner 生成、`loadRun`、purpose 観測の `stagedProbe`、結果書き込み、cleanup) で構成される。

## 上位 5 項目 (項目別を採取した 3 回の平均)

| 順位 | 項目 | ミリ秒 (平均) | 内訳 |
|---:|---|---:|---|
| 1 | `fit gate refuses a conversation that stays over the small window` | 41587 | `refused(1)` と `refused(2)` の 2 ステージが `notifyRecords` を待ってそれぞれ 20000 ms を満了 (+ `fitGateEntriesStep` 1500 ms) |
| 2 | `clear boundary manual compaction` | 6141 | `attempt` × 2 × (`boundaryCommand` 2 個 × 1500 ms) |
| 3 | `clear boundary resume` | 4605 | seed の `boundaryCommand` 2 個 + run の `boundaryCommand` 1 個 = 3 × 1500 ms |
| 4 | `clear boundary automatic compaction` | 3067 | `boundaryCommand` 2 個 × 1500 ms |
| 5 | `clear boundary tree move` | 3057 | seed の `boundaryCommand` 2 個 × 1500 ms |

以下も同じパターン: `clear boundary fork` 3052 (seed 2 個 × 1500 ms)、`fit gate ahead compaction summarizes on the previous model` 1584 (`fitGateEntriesStep` 1 個 × 1500 ms)。

## 待ち時間の分類 (6 回の平均)

| 分類 | ミリ秒 | 内訳 |
|---|---:|---|
| `rpc.ts` の既定 15 秒 (`DEFAULT_TIMEOUT_MS`) による待ち | 0 | 当該テストが走らせる `runRpcProbe` / `runCommandProbe` / `runStagedRpcProbe` はすべて `timeoutMs` を明示している (`RPC_TIMEOUT_MS` 60000、ステージ独自は `PURPOSE_SETTLE_MS` 1500、`CELL_SESSION_TIMEOUT_MS` 20000)。既定値にフォールバックするステージは無い |
| `run.ts` の明示値による待ち | 約 76000 | `refused` の `20_000` × 2 = 40000。`PURPOSE_SETTLE_MS` (1500) の `waitFor: () => false` ステージ × 24 = 36000。内訳: boundary 系 13 (`seed` 3 回 × 2 + auto 2 + manual 4 + resume 1、fork と tree は seed のみ)、fit gate 系 2 (`fitGateEntriesStep` × 2)、purpose 観測 (`role` 4 / `model` 2 / `clear` 3) 9。purpose 観測の 9 個 (13.5 秒) は項目外 |
| それ以外 | 約 4300 | プロセス起動、fixture の seed、fingerprint、`loadRun`、cleanup、host の即応 |

`PURPOSE_SETTLE_MS` のステージは `waitFor: () => false` のため、host が即答しても残り、`refused` のステージは fixture の fake pi が `notify` を一切出さないため 20 秒を満了する。`RPC_TIMEOUT_MS` (60 秒) は上限であり、応答が来ればそこで終わるため実際の待ちにはならない。

## 5.1 の修正 (終了条件の早期検出)

`scripts/managed-pi-compat/run.ts` の `waitFor: () => false` を、そのステージの終了条件に置き換えた。`PURPOSE_SETTLE_MS` / `RPC_TIMEOUT_MS` / `CELL_SESSION_TIMEOUT_MS` / `refused` の `20_000` という上限値そのものは変えていない。

- `boundaryCommand` / `fitGateEntriesStep` / purpose 観測の command ステージは、`commandCompleted(id, records, since)` が自リクエストの `response` か `agent_settled` を見て終わる。fixture host は即答するため、公式 host 1.12.0 はコマンドの処理が終わってから応答を返し、応答が無いときだけ timeout を上限に待つ。
- `refused` は `notifyRecords` の数か、stage 開始後の `agent_settled` で終わる。拒否は notify、非拒否は run の settle で終わる。
- 削除・skip・アサーションの緩和はしていない。全項目は前回と同じく実行され、`confirmed` / `limited` / `not-run` の語彙も同じまま。

修正後の `cd packages/spirits && bun test test/managed-pi-integration.test.ts` を 3 回実行した (Bun 1.5.0 / nproc 32 / TZ 未設定):

| 回 | wall (ms) | 項目の合計 (ms) | プロセス全体 (ms) | 項目外 (ms) |
|---:|---:|---:|---:|---:|
| 1 | 4560 | 880 | 4496 | 3616 |
| 2 | 4560 | 882 | 4495 | 3613 |
| 3 | 4560 | 882 | 4495 | 3613 |

- 3 回とも 2 pass / 0 fail。wall は修正前の 80.35〜80.41 秒から約 4.56 秒になった。
- 項目の合計は 63.3 秒から約 0.88 秒、プロセス全体は約 80.3 秒から約 4.50 秒、項目外は約 17.0 秒から約 3.61 秒。
- 残りの項目外 3.6 秒は runner 生成、`loadRun`、purpose 観測の `stagedProbe`、結果書き込み、cleanup などで、待ち時間の累積ではない。

## 結論

- 主因は `run.ts` の明示値による待ちの累積であった。とくに `refused` の 2 × 20 秒と `PURPOSE_SETTLE_MS` の固定待ちが支配的だった。
- 仮説だった `rpc.ts` の既定 15 秒の累積は、この 80 秒に一切関与していなかった (0 ms)。
- 5.1 で終了条件を早期検出するようにし、タイムアウト値は変えずに当該テストを 80 秒台から 4.56 秒へ短縮した。公式 host 1.12.0 はコマンドの処理が終わってから応答を返すため、応答が無いコマンドは timeout を上限に待つ。
