# Bun 1.4.0 で入口のフラグが動くか

## 版表示

- 展開元: npm registry の `@oven/bun-linux-x64@1.4.0`
  - tarball: `https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.4.0.tgz`
  - 展開先: `/tmp/bun-1.4.0/package/bin/bun`
- `/tmp/bun-1.4.0/package/bin/bun --version` → `1.4.0`
- `bun test` ヘッダー → `bun test v1.4.0 (34cbb9a40)`

`bun test --help` に入口が使うフラグが存在することを確認:

```
--path-ignore-patterns=<val>    Glob patterns for test file paths to ignore.
--parallel=<val>                Run test files in parallel using N worker processes. Implies --isolate. Defaults to CPU core count.
```

## 最小 `bun test`

`/tmp/bun-1.4.0-fixture` に `a.test.ts`（pass）と `ignored.test.ts`（失敗するが無視対象）を置き、次を実行:

```
cd /tmp/bun-1.4.0-fixture
/tmp/bun-1.4.0/package/bin/bun test --parallel=2 --path-ignore-patterns '**/ignored.test.ts'
```

- 終了コード: 0
- 所要時間: 10 ms（wall、bun 内部 4.00ms）
- 出力: `bun test v1.4.0 (34cbb9a40) 2x PARALLEL`
- 結果: `1 pass / 0 fail`、`Ran 1 test across 1 file`（`ignored.test.ts` は走らず）

結論: 下限版 Bun 1.4.0 でも `--parallel` と `--path-ignore-patterns` は動作する。グループ 2 に進んでよい。

## CPU 数の取得 (`availableParallelism`)

`node:os` の `availableParallelism()` が CPU 割り当てを反映するかを、`taskset -c 0-3` で確認した。

- 展開元: 上記と同じ `@oven/bun-linux-x64@1.4.0` の tarball
- 計測コード (`/tmp/parallelism-check.ts`):

  ```ts
  import { availableParallelism, cpus } from "node:os";
  console.log(JSON.stringify({ version: Bun.version, availableParallelism: availableParallelism(), cpus: cpus().length }));
  ```

| 実行 | 結果 |
|---|---|
| `/tmp/bun-1.4.0/package/bin/bun /tmp/parallelism-check.ts` | `{"version":"1.4.0","availableParallelism":32,"cpus":32}` |
| `taskset -c 0-3 /tmp/bun-1.4.0/package/bin/bun /tmp/parallelism-check.ts` | `{"version":"1.4.0","availableParallelism":4,"cpus":32}` |
| `taskset -c 0-3 bun /tmp/parallelism-check.ts` (Bun 1.5.0) | `{"version":"1.5.0","availableParallelism":4,"cpus":32}` |

結論: 下限版 1.4.0 でも `availableParallelism()` は `taskset -c 0-3` の割り当て (4) を返す。design Decision 2 の CPU 数取得はこの関数でよい。
