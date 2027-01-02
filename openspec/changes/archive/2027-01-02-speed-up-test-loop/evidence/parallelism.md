# 並列数の実測

測定日: 2027-01-01 (UTC)
測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / nproc 32 / cgroup memory limit `max`
測定方法: `/proc` の process tree を 200ms ごとに採取し、`TEST_PARALLEL=<N> bun run test:all` のツリー合計 RSS の最大値を記録した。他のテストは実行していない。

| `TEST_PARALLEL` | command | wall (s) | exit | parallel files / pass / fail | integration files / pass / fail | 最大 RSS (bytes) | 最大 RSS (KiB) |
|---:|---|---:|---:|---|---|---:|---:|
| 8 | `bun run test:all` | 80.687 | 0 | 170 / 2740 / 0 | 1 / 2 / 0 | 2,704,105,472 | 2,640,728 |
| 16 | `bun run test:all` | 80.710 | 1 | 170 / 2721 / 19 | 1 / 2 / 0 | 4,189,175,808 | 4,090,992 |

- 8 は両プロセスが 0 で、統合テスト 80.474 秒に対し並列側は 11.640 秒。OOM は起きていない。
- 16 は 8 より最大 RSS が約 1.55 倍になり、並列側で 19 件の失敗が出て全体が 1 になった。統合テストは 0。
- 採用した上限は `min(nproc, 8)` のままとする。8 で OOM は起きていないため、design Decision 2 に従って 4 へは下げない。
- 16 の失敗は記録のみ。上限の引き下げは行わない。

## 修正後の再測定 (7.1, 2027-01-01)

測定日時: 2027-01-01 16:44〜16:47 UTC / 測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / `nproc` 32 / cgroup memory limit `max`

- `TZ` は両実行の親で未設定 (`process.env.TZ === undefined`)。システムの時刻帯は `Etc/UTC (UTC, +0000)` で、`date` と `date -u` は一致。
- 測定方法: `/proc` の process tree を 100ms ごとに採取し、`TEST_PARALLEL=<N> bun run test:all` のツリー合計 RSS の最大値を記録。実行前に既存の `bun test` / `test-loop` プロセスが無いことを `ps` で確認。
- 以前の 2.4 の記録は上の表のまま残す。

| `TEST_PARALLEL` | command | wall (s) | exit | parallel files / pass / fail | integration files / pass / fail | 最大 RSS (bytes) | 最大 RSS (KiB) |
|---:|---|---:|---:|---|---|---:|---:|
| 8 | `bun run test:all` | 11.534 | 0 | 170 / 2745 / 0 | 1 / 2 / 0 | 2,641,158,144 | 2,579,256 |
| 16 | `bun run test:all` | 9.264 | 1 | 170 / 2731 / 14 | 1 / 2 / 0 | 4,160,839,680 | 4,063,320 |

- 8 は両プロセスが 0。並列側 11.516 秒、統合テスト 11.517 秒で、両者が同時に走っている。
- 16 は並列側が 9.248 秒で速いが、14 件が失敗して全体は 1。統合テストは 0。
- 16 の失敗は資源枯渇 (`EAGAIN` / `Cannot fork`) と、その影響を受ける時間依存のテスト。失敗名と直接の原因:
  - `test/test-loop.test.ts`: `runConcurrently waits for the slow child while the fast one has already failed` (250ms 待ちの予定が 1ms で終わり `>=200` 失敗)、`runConcurrently reports the child that a signal killed` (signal が `null`)、`an invalid TEST_PARALLEL refuses before any test process starts` と `a stop signal reaches every child of the entry point` (`posix_spawn '/usr/local/bin/bun'` が `EAGAIN`)。
  - `test/managed-pi-layout.test.ts`: `各入口の配置失敗は旧セットを復元して非ゼロで終了する` (tar の `Cannot fork` で `placement failed` にならず)、`配置失敗後に旧セットは検証できて起動できる`、`欠落していた repair 対象は配置失敗後に元の欠落状態へ戻る`、`各入口の保全失敗は旧セットを削除せず退避の理由を表示する`、`各入口の削除失敗 (途中失敗を含む) は旧状態を復元する`、`各入口の切替失敗は配置済みのセットをリンクが解決する`、`旧形式の repair 後も起動拒否は従来どおり` (はいずれも `tar` / `mkfifo` の `posix_spawn` が `EAGAIN` または `Cannot fork`)。
  - `test/managed-pi-agent-backup.test.ts`: `reports special entries instead of copying them` (`mkfifo` の `posix_spawn` が `EAGAIN`)。
  - `test/role-approvals.test.ts`: `an approval that loses the lock fails and leaves the record alone` (5 秒間で相手プロセスがロックを取得せず timeout)。
  - `test/managed-pi-compat-fake-provider.test.ts`: `the endpoint records the connection state of each request` (`closedAt` が `undefined`)。
- 採用した上限は `min(nproc, 8)` のまま。8 は exit 0、16 は exit 1。

## 既定 4 での再測定 (7.1, 2027-01-01)

測定日時: 2027-01-01 (UTC) / 測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / `nproc` 32 / cgroup memory limit `max`

- `TZ` は親で未設定 (`process.env.TZ` 未設定)。システムの時刻帯は `Etc/UTC (UTC, +0000)` (`date` と `date -u` が一致)。
- 測定方法: `/proc` の process tree を 100ms ごとに採取し、`bun run test:all` (上書きなし) のツリー合計 RSS の最大値を記録。実行前に既存の `bun test` / `test-loop` プロセスが無いことを `ps` で確認。
- cgroup は `/user.slice/user-1000.slice/user@1000.service/run-p87-i3170229.service`。

| `TEST_PARALLEL` | command | wall (s) | exit | parallel files / pass / fail | integration files / pass / fail | 最大 RSS (bytes) | 最大 RSS (KiB) |
|---:|---|---:|---:|---|---|---:|---:|
| 既定 4 (`parallelism=4 cpuCount=32`) | `bun run test:all` | 16.921 | 0 | 170 / 2746 / 0 | 1 / 2 / 0 | 2,011,791,360 | 1,964,640 |

- 内部所要は並列側 16.905 秒、統合テスト 4.556 秒。両プロセスは同時に走った。
- プロセス数: `pids.max` = `1228`、`pids.peak` = 実行前 699 → 実行後 699 (この実行で増加なし)、`pids.events` = `max 0` (この実行で `max` は増えていない)。実行中の `pids.current` の採取最大は 669。
- 以前の 16 worker の失敗 (2.4 の 19 件、修正後再測定の 14 件) は、サンドボックスのプロセス数の上限 1228 に当たったためと見られる。design Context の実測では、8 worker が上限 1228 を超えて 1242 に達し、上限の無いホストでは同じ seed が成功し、上限を 1228 にしたホストでは 13 件が失敗した。4 worker は同じ上限でも収まる。
- 採用した上限は `min(nproc, 4)`。4 は exit 0。
