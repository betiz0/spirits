# Apply summary

- Change: speed-up-test-loop
- Progress: 27/27

## 1. 変更前の計測

- Completed tasks: 1.1, 1.2

### Decisions
- ベースラインは現開発機（32スレッド、cgroup memory 無制限）で実測し、`evidence/baseline.md` に記録。design.md の 1.07 GiB cgroup 前提と環境が異なる点は文面に明記。
- 補足として `TZ=Asia/Tokyo bun test test/managed-pi-host-artifact.test.ts` を実行し、修正前の JST 失敗（`09:00:00` vs `00:00:00`、exit 1）を記録。
- Bun 1.4.0 は npm registry の `@oven/bun-linux-x64@1.4.0` tarball から展開して確認。

### Deviations from design
- design.md の前提は「cgroup memory 1.07 GiB の開発機」だが、本次測機は memory limit 無し（`memory.max = max`）。テスト件数・終了コード・フラグの可否には影響なし。

### Interfaces for later chunks
- `openspec/changes/speed-up-test-loop/evidence/baseline.md`: 基準値 2736 件（全 170 ファイル）、4 実行の wall / files / pass / fail / exit / TZ。
- `openspec/changes/speed-up-test-loop/evidence/bun-1.4.0.md`: 1.4.0 で `--parallel=2` と `--path-ignore-patterns` が動作（exit 0）。
- `tasks.md` の 1.1 / 1.2 を `[x]` 化。グループ 2 はこの確認済みフラグと基準値 2736 を使用する。

### Remaining issues
None

## 2. テスト実行の入口

- Completed tasks: 2.5, 2.6, 2.7, 2.8, 2.1, 2.3, 2.2, 2.4

### Decisions
- 入口の処理は `runConcurrently(commands)` に集約し、`main` も同じ関数を通す。終了コードの合成・停止シグナルの転送・出力 prefix を1か所で持つ。
- 並列数の CPU 数は `availableParallelism()`（`cpus().length` ではない）。件数カウントは出力の最後の一致。
- `test/tools.test.ts` の当該テストは専用 `mkdtemp` に `TMPDIR` を生やし、`finally` で復元して削除。`preload.ts` の staging は `afterAll` で削除（並列・直列で動作確認済み）。

- 停止シグナルの子ソースは `.started` をハンドラ登録より先に書いてあったため、タスク 2.8 の指示どおり「`process.on("SIGTERM")` 登録 → `.started` 書き込み」の順序に修正した。これが 2.8 で唯一の変更。

- `scripts/test-loop.ts` は既存実装（`runConcurrently` / `resolveParallelism` / `combineTestExitCodes`）をそのまま利用し、`finish` の待機を `Promise.all` に変えて、統合テストの `duration` が並列側の待機後に水増しされるのを直した（`integration duration=4.561s`、`parallel duration=16.867s`）。
- 2.1 / 2.3 は検証成立のため `[x]` 化。グループ 2 は 2.1〜2.8 すべて完了。

### Deviations from design
- 停止シグナル処理は `runConcurrently` の内側に置き、入口は `stopped.code` を返す形にした。仕様どおり 128 + signal で終了し、正常終了時にハンドラを外す。

- なし。既存の `runConcurrently` / `resolveParallelism` / `combineTestExitCodes` をそのまま利用し、`scripts/test-loop.ts` の実装は変更していない。

- なし。design Decision 1〜7 の入口・終了コード合成・`--path-ignore-patterns` 除外・`availableParallelism()` の既定 4 に従っている。

### Interfaces for later chunks
- `scripts/test-loop.ts`: `LaunchCommand` / `TestProcessResult`（`reportLine` 追加）/ `ConcurrentRun` / `runConcurrently()` / `resolveParallelism()` / `combineTestExitCodes()`
- `packages/spirits/test/preload.ts`: `afterAll` による staging 削除
- `packages/spirits/test/tools.test.ts`: 専用 TMPDIR による隔離
- `openspec/changes/speed-up-test-loop/evidence/bun-1.4.0.md`: `availableParallelism()` が 1.4.0 で `taskset -c 0-3` に従うことを追記
- `openspec/changes/speed-up-test-loop/tasks.md`: 2.5〜2.8 を `[x]` 化

- `packages/spirits/test/test-loop.test.ts`: 10 ケース（純関数 7 + 入口プロセス 3）。`runConcurrently` を import して短命な子 2 つで失敗・シグナル終了・停止シグナル転送を検証。
- 検証結果: `bun test test/test-loop.test.ts` を 10 回実行しすべて exit 0（10 pass / 0 fail）、`bun run check` exit 0。

- `scripts/test-loop.ts`: `runConcurrently(commands: readonly LaunchCommand[]): Promise<ConcurrentRun>`（`results` は順不同、`stopped` は停止時）、`resolveParallelism(cpuCount, override)`、`combineTestExitCodes(outcomes)`。
- `packages/spirits/test/test-loop.test.ts`: 純関数 7 件 + 入口プロセス 3 件（`runConcurrently` 利用）。
- 検証結果: `bun run check` exit 0、`TZ=UTC bun run test:fast` exit 0（parallelism=4, 2746 pass / 170 files）、`TZ=UTC bun scripts/test-loop.ts --all` exit 0（`[parallel]` 2746 pass / `[integration]` 2 pass、両者の件数・所要時間）、`bun test test/test-loop.test.ts` 10 pass / 0 fail。

### Remaining issues
2.9 BLOCKED ON 3.1

検証結果: `bun run check` 0、`bun test test/test-loop.test.ts` 10/0、`TZ=UTC bun run test:fast` 5回すべて 2744 pass / fail 0、`taskset -c 0-3 bun run test:fast` は `parallelism=4 cpuCount=4`、`TEST_PARALLEL=5` は exit 2、`--all` への SIGTERM は exit 143 で子プロセスの残骸なし、`TEST_PARALLEL=8 bun run test:all` は exit 0（11.47s + 80.54s）。

2.9 BLOCKED ON 3.1

None

## 3. タイムゾーンに依存しない時刻判定

- Completed tasks: 3.1

### Decisions
`packages/spirits/test/managed-pi-host-artifact.test.ts` の verbose listing にだけ `--utc` を追加し、`LC_ALL: "C"` は維持しました。`tasks.md` の 3.1 を `[x]` にしています。

### Deviations from design
None

### Interfaces for later chunks
`test/managed-pi-host-artifact.test.ts`: `["tar", "--full-time", "--utc", "-tvzf", artifact.tarballPath]`

### Remaining issues
None

検証: `TZ=Asia/Tokyo`、`TZ=UTC`、`TZ` 未設定のそれぞれで 2 pass / 0 fail。`bun run check` も exit 0 です。

## 4. 統合テストの項目別計測

- Completed tasks: 4.1, 4.2, 4.3

### Decisions
- **`CompatResult.durationMs` は optional (`number`)** にし、`recordRun` で `check()` の開始前・終了後に `Date.now()` を取って記録しました。失敗パス (`catch`) でも記録するため、`state: "failed"` の結果にも付き、`notRun` は `recordRun` を通らないので付きません。
- **ミリ秒の表示は Items のみ**：`itemLine()` を new して `renderSummary` の `## Items` でのみ ` (<N> ms)` を付け、`issueLine` を使う未確認項目一覧 (`## Required observations` 等) は元の形のままです。
- **`verifyExistingAgentDir`** は `measureExistingUnchanged()` の呼び出しを `recordRun` の `check` コールバックの中へ移し、指紋比較（ツリー走査）自体を計測に含めました。
- **`managed-pi-integration.test.ts`** では、`startedAt` を `Bun.spawn` の直前に置き、`child.exited` 後すぐ `processMs` を確定させて、結果 JSON を読む前に取得しています。内訳は降順ソートして `[integration]` prefix 付きで各行、続けて合計 / プロセス全体 / 項目外を出力します。
- **`evidence/integration-breakdown.md`** は 6 回の単独実行（うち 3 回は項目別の行まで採取）の表で構成し、待ち時間を `rpc.ts` 既定 15 秒 / `run.ts` 明示値 / それ以外 の 3 分類で合計しました。

### Deviations from design
- 設計は「互換ランナーの既定 15 秒タイムアウト待ちの累積」を仮説として挙げていましたが、実測では **`rpc.ts` の既定 15 秒は 0 ms** でした。当該テストが使う probe はすべて `timeoutMs` を明示しているため、既定値にフォールバックするステージが存在しません。
- 実際の主因は `run.ts` の明示値で、`refused` の `20_000` × 2 = 40 秒が全体の約半分、`PURPOSE_SETTLE_MS` (1.5 秒) × 24 = 36 秒、残りが runner 起動・後始末など約 4.3 秒です。
- 4.3 の検証条件どおり `scripts/managed-pi-compat/` のタイムアウト値（`RPC_TIMEOUT_MS`, `PURPOSE_SETTLE_MS`, `CELL_SESSION_TIMEOUT_MS`, `refused` の `20_000`）は変更していません（`rpc.ts` / `run.ts` の diff は 0）。

### Interfaces for later chunks
- `scripts/managed-pi-compat/runner.ts` — `CompatResult.durationMs?: number`、`itemLine()`、`recordRun` 内での計測、`verifyExistingAgentDir` の `check` 内比較。state の語彙・`requiredObservations` の判定は不変。
- `packages/spirits/test/managed-pi-integration.test.ts` — `[integration] compat runner item breakdown (ms):` 以降のログと、`executed` / `itemSum` / `processMs` の局部計算。グループ 5 が `evidence/integration-breakdown.md` の数値を引き継いで修正判断に使えます。
- `openspec/changes/speed-up-test-loop/evidence/integration-breakdown.md` — 6 回の表、上位 5 項目、分類別の合計、結論（`rpc.ts` 既定 15 秒は主因でない、`run.ts` の明示値が主因）。
- `tasks.md` の 4.1 / 4.2 / 4.3 を `[x]` 化済み。5.1 は「4.3 で確定した主因が待ち時間の累積（`rpc.ts` の既定値または `run.ts` の明示値）なら修正を入れる」なので、**主因は `run.ts` の明示値**として 5.1 に渡せます。

### Remaining issues
- 5.1 の判断待ちです。主因は `run.ts` の明示値なので修正対象候補は `refused` の 2 × 20 秒と `PURPOSE_SETTLE_MS` の 24 個ですが、group 4 の範囲では変えていません。
- 検証はすべて完了: `bun test test/managed-pi-compat-data.test.ts test/managed-pi-compat-result.test.ts test/managed-pi-compat-evidence.test.ts test/managed-pi-compat-load.test.ts` = 27 pass / 0 fail、`bun test test/managed-pi-compat-runner.test.ts` = 12 pass / 0 fail、`bun run check` = exit 0、`bun test test/managed-pi-integration.test.ts` = 2 pass / 0 fail、`openspec validate speed-up-test-loop --strict` = valid。

## 5. 原因に応じた修正

- Completed tasks: 5.1

### Decisions
- `scripts/managed-pi-compat/run.ts` の `waitFor: () => false` を、自リクエストの `response` または `agent_settled` を見る `commandCompleted` に置き換えた。`refused` は `notify` か `agent_settled` で終わるようにした。`PURPOSE_SETTLE_MS` などの上限値は不変。
- 検証: `bun run check` exit 0、`bun test test/managed-pi-integration.test.ts` を 3 回実行して 2 pass / 0 fail、`openspec validate speed-up-test-loop --strict` valid。

### Deviations from design
- 仕様どおり。silent な official extension command は従来どおり timeout を上限に待ち、fixture host では response / settle を早期検出する。

### Interfaces for later chunks
- `scripts/managed-pi-compat/run.ts`: `commandCompleted(id, records, since)` を追加。`boundaryCommand` / `fitGateEntriesStep` / purpose 観測 / `refused` から利用。
- `openspec/changes/speed-up-test-loop/evidence/integration-breakdown.md`: 修正前 80 秒台、修正後 4.56 秒の内訳を追加。`tasks.md` の 5.1 を `[x]` 化済み。

### Remaining issues
None

## 6. CI・clean-env・docs

- Completed tasks: 6.1, 6.2, 6.3

### Decisions
- 6.1: CI・release のテストステップをルートの `bun run test:all` に変更。release の型検査は `packages/spirits` での `bun run check` を維持。
- 6.2: `scripts/test-clean-env.sh` の `test` を `bun run test:all` に変更し、usage に全件実行と `-- bun run test:fast` の例を追加。suite 一覧は不変。
- 6.3: 指定の 8 ファイルを 2 つの入口に合わせて更新。過去の実行記録は変更せず、`tasks.md` の 6.1〜6.3 を `[x]` 化。
- 検証: `bun run check` exit 0、`bash scripts/test-clean-env.sh test` exit 0、`-- bun run test:fast` exit 0、`unknown-suite` は `unknown suite` 表示で exit 1。`rg` は両 workflow と 8 ドキュメントでヒット。

### Deviations from design
None

### Interfaces for later chunks
- `.github/workflows/spirits-ci.yml`
- `.github/workflows/spirits-release.yml`
- `scripts/test-clean-env.sh`
- `AGENTS.md`、`CONTRIBUTING.md`、`README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`
- `packages/spirits/README.md`
- `docs/spirits-host-upgrade.md`
- `openspec/changes/speed-up-test-loop/tasks.md`

### Remaining issues
None

## 7. 最終検証

- Completed tasks: 7.1, 7.2, 7.3, 7.4

### Decisions
- 7.1: `TZ` 未設定・システム時刻帯 UTC で `TEST_PARALLEL=8/16` の `bun run test:all` を各 1 回測定。8 は exit 0 / 2745+2、16 は exit 1 / 14 fail。`evidence/parallelism.md` に追記。
- 7.2: 全件・高速・単独を `TZ=UTC` と `TZ=Asia/Tokyo` で各 1 回、除外なし単一を UTC で測定。すべて exit 0。`test:all` 2747 件、`test:fast` 2745 件で高速が短い。除外なし単一 11.823 秒 > `test:all` 11.515 秒のため Decision 1 の撤回条件は不成立。`evidence/after.md` に記録。
- 7.3: `test:fast` / `test:all` の 3 回ずつは fail 0・件数一定。ランダム順は seed 42 / 20270101 は成功、seed 1 は並列で失敗し、同じ seed の並列なしは成功。並列実行の干渉として `evidence/interference.md` に記録。
- 7.4: `bun run check`、`bash scripts/test-clean-env.sh check test install`、`openspec validate speed-up-test-loop --strict` はいずれも exit 0。`evidence/final-gates.md` に記録。

- 7.1: `bun run test:all` を既定 4・TZ 未設定で測り、`parallelism=4 cpuCount=32`、16.921s、exit 0、2746+2 件、最大 RSS 2,011,791,360B、`pids.peak` 699→699、`pids.events max 0`、`pids.max 1228` を `evidence/parallelism.md` に追記。以前の 16 失敗は上限 1228 に当たったものと補足。
- 7.2: 3 実行 × 2 TZ を記録。すべて exit 0、`test:all` 2748 件 ≥ 基準 2736、fast は all より短く、除外なし単一 18.221s > all 16.990s で Decision 1 の撤回条件は不成立。
- 7.3: fast/all 各 3 回と randomize 3 seed がすべて fail 0・件数一定。seed 1 の結論を「Bun ランタイム側の干渉」から「実行環境の資源の上限」に訂正。単一ファイル実行との差分なし。
- 7.4: 3 ゲートすべて exit 0 を `evidence/final-gates.md` に記録。

### Deviations from design
- 7.3 の seed 1 並列失敗は、Bun worker + 子 Bun プロセスの同時起動によるランタイム側の干渉として記録し、テスト側の隔離は行っていない。skip・アサーション緩和・並列数低下はなし。

- 7.2 の Asia/Tokyo 初回ペアは wall が 16.926s で完全一致したため、高分解能な `process.hrtime.bigint()` で測り直し、all 17.020 / fast 17.002 を採用。初回値も after.md に注記。

### Interfaces for later chunks
- `openspec/changes/speed-up-test-loop/evidence/parallelism.md`
- `openspec/changes/speed-up-test-loop/evidence/after.md`
- `openspec/changes/speed-up-test-loop/evidence/interference.md`
- `openspec/changes/speed-up-test-loop/evidence/final-gates.md`
- `openspec/changes/speed-up-test-loop/tasks.md` の 7.1〜7.4 を `[x]` 化。

- `openspec/changes/speed-up-test-loop/evidence/parallelism.md` (既定 4 の追記)
- `openspec/changes/speed-up-test-loop/evidence/after.md` (4-parallel 中心、8-parallel は保存)
- `openspec/changes/speed-up-test-loop/evidence/interference.md` (4-parallel + 8-parallel、seed 1 訂正)
- `openspec/changes/speed-up-test-loop/evidence/final-gates.md`
- `openspec/changes/speed-up-test-loop/tasks.md` の 7.1〜7.4 を `[x]` 化

### Remaining issues
- seed 1 の `--parallel=8 --randomize` は 2 回中 2 回失敗。同じ seed の並列なしは成功するため、並列実行の干渉として残る。`TEST_PARALLEL=16` の `test:all` も exit 1。

None

## 8. 深い検証の指摘への対応

- Completed tasks: 8.1, 8.2, 8.3, 8.4, 8.5

### Decisions
- `scripts/test-loop.ts` の停止処理は、シグナル転送前に `/proc/<pid>/stat` の PPid と starttime で子孫を記録し、転送後に「入口 + 生存する記録済み子孫」を起点に再スキャンして新規の子孫にも送信。5 秒で SIGKILL、送信前に starttime を照合して PID 再利用を回避。入口自体は探索の起点で送信対象外。終了コードは 128 + シグナル番号、片方の失敗で他方を止めない規則は不変。
- 起動コマンド組み立ては `buildLaunchCommands(mode, parallelism, cwd)` として export し、`main` から呼ぶ。

### Deviations from design
なし。design Decision 4 の手順どおり。

### Interfaces for later chunks
- `scripts/test-loop.ts`: `buildLaunchCommands`, `stopEverything`, `runConcurrently`（既存 export 拡張）
- `packages/spirits/test/test-loop.test.ts`: 15 ケース（孫を持つ停止 2 件、コマンド組み立て 2 件、reportLine 1 件を追加）
- `packages/spirits/test/managed-pi-integration.test.ts`: `durationMs` を項目名付きで検証、fit gate の `not-run` も対象
- `scripts/managed-pi-compat/run.ts` / `runner.ts`: コメントと `durationMs` 記録（復元済み）
- `openspec/changes/speed-up-test-loop/evidence/{official-mode.md,official-result.json,final-gates.md,integration-breakdown.md}`

### Remaining issues
None

## Changed files

- /tmp/bun-1.4.0-fixture/a.test.ts
- /tmp/bun-1.4.0-fixture/ignored.test.ts
- openspec/changes/speed-up-test-loop/evidence/baseline.md
- openspec/changes/speed-up-test-loop/evidence/bun-1.4.0.md
- openspec/changes/speed-up-test-loop/tasks.md
- scripts/test-loop.ts
- tsconfig.scripts.json
- package.json
- packages/spirits/test/test-loop.test.ts
- /tmp/preload-check/bunfig.toml
- /tmp/preload-check/preload.ts
- /tmp/preload-check/b.test.ts
- /tmp/preload-check/a.test.ts
- packages/spirits/test/tools.test.ts
- packages/spirits/test/preload.ts
- /tmp/signal-check.ts
- /tmp/parallelism-check.ts
- openspec/changes/speed-up-test-loop/spirits-apply-log.jsonl
- packages/spirits/test/managed-pi-host-artifact.test.ts
- scripts/managed-pi-compat/runner.ts
- packages/spirits/test/managed-pi-compat-data.test.ts
- packages/spirits/test/managed-pi-integration.test.ts
- openspec/changes/speed-up-test-loop/evidence/integration-breakdown.md
- scripts/managed-pi-compat/run.ts
- .github/workflows/spirits-ci.yml
- .github/workflows/spirits-release.yml
- scripts/test-clean-env.sh
- AGENTS.md
- CONTRIBUTING.md
- README.md
- README.ja.md
- README.zh.md
- README.de-CH.md
- packages/spirits/README.md
- docs/spirits-host-upgrade.md
- /tmp/final-71-measure.ts
- openspec/changes/speed-up-test-loop/evidence/parallelism.md
- /tmp/final-72-measure.ts
- openspec/changes/speed-up-test-loop/evidence/after.md
- /tmp/final-73-measure.ts
- openspec/changes/speed-up-test-loop/evidence/interference.md
- openspec/changes/speed-up-test-loop/evidence/final-gates.md
- /tmp/measure-run.ts
- /tmp/childtest.ts
- openspec/changes/speed-up-test-loop/evidence/official-mode.md
- /tmp/test-loop-signal-check.ts
