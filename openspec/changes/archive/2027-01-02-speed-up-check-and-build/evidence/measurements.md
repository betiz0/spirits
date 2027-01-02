# Post-change measurements (task 3.1)

Same conditions as `evidence/baseline.md`: Linux x86_64, isolated environment via
`bash scripts/test-clean-env.sh -- <command>`, fresh empty output directories, a new empty cache for
every miss, and the immediately preceding miss's cache for every hit.

## Environment

| Item | Value |
|---|---|
| Date | 2027-01-02T09:04-09:06+09:00 |
| Bun | 1.5.0 |
| Biome | 2.3.5 |
| TypeScript (`tsc`) | 7.0.2 |
| npm | 12.0.2 |
| tar | GNU tar 1.35 |
| gzip | 1.14 |
| git HEAD | 2acaf2c80afbaaf48dc92a4b293654cf86359287 |

## Machine-load caveat

The machine was under a heavier load during this measurement than during the baseline (load average
5.1, a local model server at ~59% CPU). The canonical `bun run check` measured 3.28 s here but 1.45 s
in a quieter window, and the same command on the pre-change tree also measured 3.27 s, so the
difference is environmental, not caused by this change. The comparisons below that matter are taken
in the same window: `check` vs `check:fast`, and cache miss vs hit. Absolute values are recorded as
measured and are not treated as a baseline comparison.

## `bun run check` (canonical)

Command: `bash scripts/test-clean-env.sh -- bun run check`

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 1493 ms |
| 2 | 0 | 1479 ms |
| 3 | 0 | 1449 ms |
| 中央値 (median) | 0 | **1479 ms** |

A second interleaved sample (8 runs, same window as `check:fast` below) gave a 中央値 of **3287 ms**.

## `bun run check:fast`

Command: `bash scripts/test-clean-env.sh -- bun run check:fast`

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 649 ms |
| 2 | 0 | 1369 ms |
| 3 | 0 | 1462 ms |
| 中央値 (median) | 0 | **1369 ms** |

Interleaved with `bun run check` (8 pairs, same window): `check` 中央値 **3287 ms**, `check:fast`
中央値 **1474 ms**. The fast entry is about 2.2x faster than the canonical check in the same window.
The canonical check remains the source of truth and is what CI and releases run.

## `bun scripts/build-managed-pi-inputs.ts`

Command: `bash scripts/test-clean-env.sh -- bun scripts/build-managed-pi-inputs.ts --version 0.0.3 --out <dir> [--cache-dir <dir>]`

### Unspecified (no cache)

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 13645 ms |
| 2 | 0 | 13423 ms |
| 3 | 0 | 13222 ms |
| 中央値 (median) | 0 | **13423 ms** |

### ミス (new empty cache each run)

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 14934 ms |
| 2 | 0 | 14851 ms |
| 3 | 0 | 6294 ms |
| 中央値 (median) | 0 | **14851 ms** |

### ヒット (the immediately preceding miss's cache)

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 2363 ms |
| 2 | 0 | 1524 ms |
| 3 | 0 | 1808 ms |
| 中央値 (median) | 0 | **1808 ms** |

The hit is consistently several times faster than the miss and the unspecified build. The miss and
unspecified times are dominated by the installer fetch, `npm ci`, and the Bun tarball fetch, which
varied with the machine and network; the hit skips all of them.

## Distribution comparison

`sha256sum` of every file and `diff -qr` against the baseline output
(`/tmp/sucb-baseline/build-out-1`) were run for all three unspecified, three miss, and three hit
outputs. All nine were **identical** to the baseline. The digests are the baseline digests:

| File | SHA256 |
|---|---|
| `bun.tgz` | `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` |
| `bun.tgz.sha256` | `b0936be3971e2dfdb7a11d03c6ed6edfda2fa453bf2d3f884ebaf0c8067a6d2b` |
| `pi-node-modules.tar.gz` | `f26b19f37144b68d07688756d361b20aaadc39663a0b1d8ac825fdca26ae2163` |
| `pi-node-modules.tar.gz.sha256` | `75ebb9a97af933e4fd63b4c71ae3013f5fc85d8febedef21d57a388c714c895d` |
| `spirits-managed-pi-extension.js` | `d4ccc217ffd8954b2d45f289c01f909e9eeb4a1b4c78568e92228cbfaea2fca0` |
| `spirits-managed-pi-extension.js.sha256` | `099dead074e25afe8af357082b34de5d75b73be4bf924ec161930d36616f5d38` |
| `spirits-managed-pi-manifest.json` | `9e2539e79263058cc71f66c83f15cd801bd6b8a9dd59edf8323966d1541b9503` |
| `spirits-managed-pi-manifest.json.sha256` | `c214490d4b5a6120a27c3dfdb3b7fef169c78ba3f6afb7b37504adeecd0cb85a` |

The cache directory and its metadata are not in the output; the file name set is the baseline set.

## 起動 (startup)

Not measured, for the same reason as the baseline: there is no isolated managed set and launcher pair
built from this checkout, and this change does not modify the launcher, bootstrap, installer, or
startup verification (design Decision 3). The startup code is unchanged, so it is recorded as
unmeasured and is not treated as compared.
