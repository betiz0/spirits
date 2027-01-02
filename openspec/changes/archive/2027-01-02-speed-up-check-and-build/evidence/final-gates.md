# Final gates (task 3.2)

All commands were run from the repository root in a temporary `HOME` with `PI_*` / `SPIRITS_*`
removed by `bash scripts/test-clean-env.sh`.

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `bun run check` | 0 | Biome, `tsc -p tsconfig.scripts.json`, `tsc --noEmit` in `packages/spirits` all passed |
| 2 | `bash scripts/test-clean-env.sh check` | 0 | `ok - all suites passed with no spirits or pi variables in the environment` |
| 3 | `(cd packages/spirits && bun test test/check-fast.test.ts test/managed-pi-host-artifact.test.ts test/managed-pi-build-inputs.test.ts)` | 0 | 39 pass, 0 fail, 236 `expect()` calls |
| 4 | `bash scripts/test-clean-env.sh test` (`bun run test:all`) | 0 | parallel: 2775 pass, 0 fail across 171 files; integration: 2 pass, 0 fail across 1 file |
| 5 | `openspec validate speed-up-check-and-build --strict` | 0 | `Change 'speed-up-check-and-build' is valid` |

## Test counts against the baseline

| Loop | Baseline | After | Fail |
|---|---|---|---|
| parallel | 2751 pass / 170 files | 2775 pass / 171 files | 0 |
| integration | 2 pass / 1 file | 2 pass / 1 file | 0 |

The 24 additional parallel tests are the new `check-fast` tests (7) and the build-cache tests (17).

## Flaky test note

`packages/spirits/test/child-entry.test.ts` > `tsrepl セル用子プロセスの実行 > 中断は進行中のホスト関数に伝わる`
failed on the first `test:all` attempt and passed on the second. The test waits 60 ms for an abort to
propagate to an in-progress host function; under the machine load at the time (load average up to 14)
the propagation took longer. The same test passed when the wait was temporarily raised to 500 ms, and
it is flaky in isolation (1 pass, 2 fail in three consecutive runs). It is unrelated to this change
(no tsrepl or supervisor source was modified) and is recorded here rather than treated as a pass.

## Unconfirmed scope

- Bun 1.4.0 was later obtained (the official `bun-linux-x64` release, run from `/tmp`) and measured in
  task 4.4 below: the canonical `bun run check` exited 0, `check:fast` refused with the
  required-version message and exit 1, and `check-fast.test.ts` passed 7/7 with no skip. The refusal
  is also covered by the pure `decideBunVersion` test (1.4.0, 1.4.99, 1.5.0-beta.1 rejected; 1.5.0,
  1.5.1 accepted).
- Startup was not measured (see `evidence/baseline.md` and `evidence/measurements.md`); the startup
  code is unchanged.

## Task 4.4 re-run after the deep-review fixes

Same isolated environment as task 3.2: a temporary `HOME` (`/tmp/sucb-final/home`) with every
`PI_*` / `SPIRITS_*` variable removed by `bash scripts/test-clean-env.sh`. Date
2027-01-02T14:04+09:00, git HEAD `2acaf2c80afbaaf48dc92a4b293654cf86359287`, Bun 1.5.0.

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `bun run check` | 0 | Biome, `tsc -p tsconfig.scripts.json`, `tsc --noEmit` in `packages/spirits` all passed |
| 2 | `bash scripts/test-clean-env.sh check` | 0 | `ok - all suites passed with no spirits or pi variables in the environment` |
| 3 | `(cd packages/spirits && bun test test/check-fast.test.ts test/managed-pi-host-artifact.test.ts test/managed-pi-build-inputs.test.ts)` | 0 | 55 pass, 0 fail, 304 `expect()` calls |
| 4 | `bash scripts/test-clean-env.sh test` (`bun run test:all`) | 0 | parallel: 2791 pass, 0 fail across 171 files; integration: 2 pass, 0 fail across 1 file |
| 5 | `openspec validate speed-up-check-and-build --strict` | 0 | `Change 'speed-up-check-and-build' is valid` |

### Test counts against the task 3.2 run

| Loop | Task 3.2 | Task 4.4 | Fail |
|---|---|---|---|
| focused | 39 pass | 55 pass | 0 |
| parallel | 2775 pass / 171 files | 2791 pass / 171 files | 0 |
| integration | 2 pass / 1 file | 2 pass / 1 file | 0 |

The 16 additional focused tests are the B-1〜B-4 and BW-1 regressions in
`managed-pi-host-artifact.test.ts`. The 16 additional parallel tests are the same regressions.

### Bun 1.4.0 (task 4.3 verification)

The official `bun-linux-x64` 1.4.0 release was downloaded to `/tmp/bun-1.4.0` (the repository's
dependencies and `bun.lock` were not touched) and used as the test binary.

| Command | Exit | Result |
|---|---|---|
| `bun run check` on 1.4.0 | 0 | canonical Biome + `tsc` checks passed |
| `bun run check:fast` on 1.4.0 | 1 | `check:fast needs Bun 1.5.0 or newer (running 1.4.0). Use \`bun run check\` on this Bun.` |
| `(cd packages/spirits && bun test test/check-fast.test.ts)` on 1.4.0 | 0 | 7 pass, 0 fail, no skip |
| same test on 1.5.0 | 0 | 7 pass, 0 fail |

On 1.4.0 the four real-entry tests take the refusal branch: non-zero exit, the required version in
stderr, empty stdout, and an unchanged fixture.

### Distribution comparison (unspecified / miss / hit)

Managed inputs were generated once each into separate empty output directories: unspecified (no
cache), miss (a fresh empty cache), and hit (the immediately preceding miss's cache). `sha256sum` of
every file in all three matched `evidence/baseline.md` exactly, and `diff -qr` reported no difference
between any pair.

| File | SHA256 (all three outputs) |
|---|---|
| `bun.tgz` | `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` |
| `bun.tgz.sha256` | `b0936be3971e2dfdb7a11d03c6ed6edfda2fa453bf2d3f884ebaf0c8067a6d2b` |
| `pi-node-modules.tar.gz` | `f26b19f37144b68d07688756d361b20aaadc39663a0b1d8ac825fdca26ae2163` |
| `pi-node-modules.tar.gz.sha256` | `75ebb9a97af933e4fd63b4c71ae3013f5fc85d8febedef21d57a388c714c895d` |
| `spirits-managed-pi-extension.js` | `d4ccc217ffd8954b2d45f289c01f909e9eeb4a1b4c78568e92228cbfaea2fca0` |
| `spirits-managed-pi-extension.js.sha256` | `099dead074e25afe8af357082b34de5d75b73be4bf924ec161930d36616f5d38` |
| `spirits-managed-pi-manifest.json` | `9e2539e79263058cc71f66c83f15cd801bd6b8a9dd59edf8323966d1541b9503` |
| `spirits-managed-pi-manifest.json.sha256` | `c214490d4b5a6120a27c3dfdb3b7fef169c78ba3f6afb7b37504adeecd0cb85a` |

### Still unconfirmed

- Startup was not measured, for the same reason as the baseline and task 3.1; the startup code is
  unchanged.

## Task 5.3 re-run after the re-review fixes (R-1, R-2, BW-1)

Same isolated environment as tasks 3.2 and 4.4: a temporary `HOME` (`/tmp/sucb-final5/home`) with
every `PI_*` / `SPIRITS_*` variable removed by `bash scripts/test-clean-env.sh`. Date
2027-01-02T14:19+09:00, git HEAD `2acaf2c80afbaaf48dc92a4b293654cf86359287`, Bun 1.5.0.

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `bun run check` | 0 | Biome, `tsc -p tsconfig.scripts.json`, `tsc --noEmit` in `packages/spirits` all passed |
| 2 | `bash scripts/test-clean-env.sh check` | 0 | `ok - all suites passed with no spirits or pi variables in the environment` |
| 3 | `(cd packages/spirits && bun test test/check-fast.test.ts test/managed-pi-host-artifact.test.ts test/managed-pi-build-inputs.test.ts)` | 0 | 57 pass, 0 fail, 320 `expect()` calls |
| 4 | `bash scripts/test-clean-env.sh test` (`bun run test:all`) | 0 | parallel: 2793 pass, 0 fail across 171 files; integration: 2 pass, 0 fail across 1 file |
| 5 | `openspec validate speed-up-check-and-build --strict` | 0 | `Change 'speed-up-check-and-build' is valid` |

### Test counts against the task 4.4 run

| Loop | Task 4.4 | Task 5.3 | Fail |
|---|---|---|---|
| focused | 55 pass | 57 pass | 0 |
| parallel | 2791 pass / 171 files | 2793 pass / 171 files | 0 |
| integration | 2 pass / 1 file | 2 pass / 1 file | 0 |

The 2 additional focused tests are the R-1 and R-2 regressions in
`managed-pi-host-artifact.test.ts`. The 2 additional parallel tests are the same regressions.

### Bun 1.4.0 (re-run)

The same `/tmp/bun-1.4.0/bun-linux-x64/bun` binary from task 4.4 was used, with that directory first
on `PATH` so `bun run` starts the 1.4.0 binary (the repository's dependencies and `bun.lock` were not
touched).

| Command | Exit | Result |
|---|---|---|
| `bun run check` on 1.4.0 | 0 | canonical Biome + `tsc` checks passed |
| `bun run check:fast` on 1.4.0 | 1 | `check:fast needs Bun 1.5.0 or newer (running 1.4.0). Use \`bun run check\` on this Bun.` |
| `(cd packages/spirits && bun test test/check-fast.test.ts)` on 1.4.0 | 0 | 7 pass, 0 fail, no skip |

On 1.4.0 the four real-entry tests take the refusal branch: non-zero exit, the required version in
stderr, empty stdout, and an unchanged fixture.

### Distribution comparison (unspecified / miss / hit)

Managed inputs were generated once each into separate empty output directories: unspecified (no
cache), miss (a fresh empty cache `/tmp/sucb-final5/cache`), and hit (the same cache the miss just
populated). The miss populated both cache entries (`pi/…` and `bun/…`); `sha256sum` of every file in
all three outputs matched `evidence/baseline.md` exactly, and `diff -qr` reported no difference between
any pair.

| File | SHA256 (all three outputs) |
|---|---|
| `bun.tgz` | `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` |
| `bun.tgz.sha256` | `b0936be3971e2dfdb7a11d03c6ed6edfda2fa453bf2d3f884ebaf0c8067a6d2b` |
| `pi-node-modules.tar.gz` | `f26b19f37144b68d07688756d361b20aaadc39663a0b1d8ac825fdca26ae2163` |
| `pi-node-modules.tar.gz.sha256` | `75ebb9a97af933e4fd63b4c71ae3013f5fc85d8febedef21d57a388c714c895d` |
| `spirits-managed-pi-extension.js` | `d4ccc217ffd8954b2d45f289c01f909e9eeb4a1b4c78568e92228cbfaea2fca0` |
| `spirits-managed-pi-extension.js.sha256` | `099dead074e25afe8af357082b34de5d75b73be4bf924ec161930d36616f5d38` |
| `spirits-managed-pi-manifest.json` | `9e2539e79263058cc71f66c83f15cd801bd6b8a9dd59edf8323966d1541b9503` |
| `spirits-managed-pi-manifest.json.sha256` | `c214490d4b5a6120a27c3dfdb3b7fef169c78ba3f6afb7b37504adeecd0cb85a` |

### Still unconfirmed

- Startup was not measured, for the same reason as the baseline, task 3.1, and task 4.4; the startup
  code is unchanged.
