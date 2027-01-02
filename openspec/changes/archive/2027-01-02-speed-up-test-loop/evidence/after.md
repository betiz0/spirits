# 変更後の実測 (7.2)

測定日: 2027-01-01 (UTC)
測定環境: `/home/betiz/projects/spirits` / Bun 1.5.0 / `nproc` 32 / cgroup memory limit `max`
測定方法: 他のテストを走らせない状態で、各コマンドを 1 回ずつ実行した。`TZ` は各行の環境変数として設定し、それ以外の子プロセス環境は継承した。並列数は既定の 4。

## 3 実行 × 2 タイムゾーン

| TZ | command | wall (s) | files | pass | fail | exit |
|---|---|---:|---:|---:|---:|---:|
| UTC | `bun run test:all` | 16.990 | 170 + 1 | 2746 + 2 = 2748 | 0 | 0 |
| UTC | `bun run test:fast` | 16.875 | 170 | 2746 | 0 | 0 |
| UTC | `bun test test/managed-pi-integration.test.ts` | 4.517 | 1 | 2 | 0 | 0 |
| Asia/Tokyo | `bun run test:all` | 17.020 | 170 + 1 | 2746 + 2 = 2748 | 0 | 0 |
| Asia/Tokyo | `bun run test:fast` | 17.002 | 170 | 2746 | 0 | 0 |
| Asia/Tokyo | `bun test test/managed-pi-integration.test.ts` | 4.518 | 1 | 2 | 0 | 0 |

- `test:all` の `170 + 1` は、統合テストを除く並列プロセス (170 ファイル / 2746 件) と統合テスト単独プロセス (1 ファイル / 2 件) の合計。両プロセスは同時に走る。
- `test:all` の並列側の内部所要は 16.974 秒 (UTC) / 17.006 秒 (Asia/Tokyo)、統合テスト単独プロセスの内部所要は 4.559 秒 (UTC) / 4.631 秒 (Asia/Tokyo)。`test:all` の wall は並列側に合わせて終了した。
- 3 つのコマンドは TZ の差に関係なく exit 0。JST で `test/managed-pi-host-artifact.test.ts` の失敗は再発していない。
- `bun run test:fast` は両 TZ で `bun run test:all` より短い (UTC 16.875 < 16.990、Asia/Tokyo 17.002 < 17.020)。
- Asia/Tokyo の初回ペアは wall が 16.926 秒で完全一致していたため、より高分解能な `process.hrtime.bigint()` で測り直した値を上の表に採用した (再測定の結果も 17.020 > 17.002 で同じ関係)。

## 除外なしの単一実行

| TZ | command | wall (s) | files | pass | fail | exit |
|---|---|---:|---:|---:|---:|---:|
| UTC | `bun test --parallel=4` | 18.221 | 171 | 2748 | 0 | 0 |

- `bun run test:all` は 16.990 秒 (UTC) / 17.020 秒 (Asia/Tokyo) で、除外なしの単一実行 18.221 秒より短い。design Decision 1 の撤回条件 («単一実行の所要時間が `test:all` 以下») には当たらないため、起動層は維持する。

## 基準値との比較

- 変更前の基準: 全 170 ファイル / 2736 件 (`evidence/baseline.md` #1)。
- 変更後の `bun run test:all` は 171 ファイル / 2748 件で、2736 件以上。skip・失敗・削除はない。
- `bun run test:fast` は 2746 件、`bun test test/managed-pi-integration.test.ts` は 2 件。両 TZ ですべて exit 0。

## 以前の記録 (並列数 8)

以前このファイルに記録した並列数 8 の測定 (2027-01-01) は以下のとおり。

| TZ | command | wall (s) | files | pass | fail | exit |
|---|---|---:|---:|---:|---:|---:|
| UTC | `bun run test:all` | 11.515 | 170 + 1 | 2745 + 2 = 2747 | 0 | 0 |
| UTC | `bun run test:fast` | 11.498 | 170 | 2745 | 0 | 0 |
| UTC | `bun test test/managed-pi-integration.test.ts` | 4.571 | 1 | 2 | 0 | 0 |
| Asia/Tokyo | `bun run test:all` | 11.527 | 170 + 1 | 2745 + 2 = 2747 | 0 | 0 |
| Asia/Tokyo | `bun run test:fast` | 11.515 | 170 | 2745 | 0 | 0 |
| Asia/Tokyo | `bun test test/managed-pi-integration.test.ts` | 4.607 | 1 | 2 | 0 | 0 |
| UTC | `bun test --parallel=8` | 11.823 | 171 | 2747 | 0 | 0 |

- 当時の `test:all` 11.515 秒 < 除外なし単一 11.823 秒で、撤回条件には当たっていなかった。
