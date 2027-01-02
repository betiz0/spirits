# Baseline (task 1.1)

Recorded before any code change for `speed-up-check-and-build`. Linux x86_64, isolated environment
via `bash scripts/test-clean-env.sh -- <command>` so no `PI_*` / `SPIRITS_*` variable reaches the
measured process.

## Environment

| Item | Value |
|---|---|
| Date | 2027-01-02T08:48:27+09:00 |
| Kernel | Linux 7.0.0-56-generic x86_64 |
| Bun | 1.5.0 |
| Node | v24.17.0 |
| Biome | 2.3.5 |
| TypeScript (`tsc`) | 7.0.2 |
| npm | 12.0.2 |
| tar | GNU tar 1.35 |
| gzip | 1.14 |
| spirits version | 0.0.3 |
| git HEAD | 2acaf2c80afbaaf48dc92a4b293654cf86359287 |
| git status | 24 changed paths (other in-progress sessions; see Notes) |

## `bun run check`

Command: `bash scripts/test-clean-env.sh -- bun run check`

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 1448 ms |
| 2 | 0 | 1437 ms |
| 3 | 0 | 1540 ms |
| 中央値 (median) | 0 | **1448 ms** |

The command runs `biome check --error-on-warnings .`, then `tsc -p tsconfig.scripts.json --noEmit`,
then `tsc --noEmit` in `packages/spirits`.

## `bun scripts/build-managed-pi-inputs.ts`

Command: `bash scripts/test-clean-env.sh -- bun scripts/build-managed-pi-inputs.ts --version 0.0.3 --out <empty temp dir>`

| Run | Exit | Duration |
|---|---|---|
| 1 | 0 | 5889 ms |
| 2 | 0 | 5744 ms |
| 3 | 0 | 5881 ms |
| 中央値 (median) | 0 | **5881 ms** |

Each run used a fresh empty output directory. All three runs produced byte-identical outputs.

### Distribution digests (identical across runs 1-3)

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

## Test counts

Command: `bash scripts/test-clean-env.sh test` (runs `bun run test:all`), exit 0.

| Loop | Files | Pass | Fail | Duration |
|---|---|---|---|---|
| parallel | 170 | 2751 | 0 | 18.815 s |
| integration | 1 | 2 | 0 | 4.963 s |

Both loops report `fail 0`.

## 起動 (startup)

Not measured (起動は未測定). There is no isolated managed set and launcher pair built from this checkout: the
repository's `dist/spirits-linux-x64` reports `spirits 0.9.15-verify`, while the installed managed set
at `~/.spirits/managed-pi` is `pi-npm-1.12.0` driven by a `0.10.9` launcher. Building and installing a
matching isolated pair from this checkout needs the network and a full install, and this change does
not modify the launcher, bootstrap, installer, or startup verification (design Decision 3). Startup is
therefore recorded as unmeasured and is not treated as compared.

## Notes

- The working tree carried 24 changed paths from other in-progress sessions when this baseline was
  taken. One of them, `scripts/test-loop.ts`, had a Biome formatting error that made `bun run check`
  fail before measurement; it was formatted (whitespace only, no behavior change) so the required
  baseline could run. No other file outside this change was modified for the measurement.
