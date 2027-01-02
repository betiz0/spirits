## Verification Report: speed-up-test-loop

### Summary

| Dimension | Status |
|---|---|
| Completeness | 6/17 tasks complete; 7 ADDED requirements, 4 implemented, 3 missing |
| Correctness | 4/7 requirements covered; 11/17 scenarios covered; 6 scenarios uncovered |
| Coherence | Decisions 1-4 and 8 followed; Decisions 5 and 6 contradicted; Decision 7 not verified |

### Checks run

- `bun run check`: exit 0 (biome, `tsc -p tsconfig.scripts.json`, package type check).
- `cd packages/spirits && bun test test/test-loop.test.ts`: 6 pass / 0 fail.
- `bun scripts/test-loop.ts --fast`: exit 0, 2740 pass / 170 files / 11.57s. The 170 files are the 169 baseline fast files plus the new `test/test-loop.test.ts`; the integration test is excluded (wall time is the fast path, not the ~80s integration path).
- `openspec validate speed-up-test-loop --strict`: exit 0.
- `TZ=Asia/Tokyo bun test test/managed-pi-host-artifact.test.ts`: 1 fail (`1970-01-01 09:00:00` vs expected `1970-01-01 00:00:00`).

### Requirement coverage

| Requirement | Status | Evidence |
|---|---|---|
| 2 つのテスト実行入口を持つ | Covered | `scripts/test-loop.ts`, `package.json:14-16`, `tsconfig.scripts.json:34` |
| 全件実行は片方の失敗を全体の失敗にする | Covered | `scripts/test-loop.ts:57-59`, `scripts/test-loop.ts:199-208`, `packages/spirits/test/test-loop.test.ts` |
| テストの件数と検証内容を変えない | Covered (after-evidence missing) | No test deletion/skip; `evidence/parallelism.md` shows 2740 + 2 tests vs baseline 2736 |
| 並列数は固定値と設定可能な既定で決まる | Covered | `scripts/test-loop.ts:36-54`, unit tests, `evidence/bun-1.4.0.md` |
| 時刻の判定はタイムゾーンに依存しない | Not implemented | `packages/spirits/test/managed-pi-host-artifact.test.ts:90` still lacks `--utc` |
| CI と clean-env は全件実行の入口を使う | Not implemented | workflows and `scripts/test-clean-env.sh:50` still use `bun test` |
| 統合テストの所要時間は項目別に観測できる | Not implemented | `scripts/managed-pi-compat/runner.ts:96-104` has no `durationMs`; integration test has no breakdown |

### Issues by Priority

#### CRITICAL (must fix before archive)

1. **Task 3.1 / Requirement "時刻の判定はタイムゾーンに依存しない"**: `packages/spirits/test/managed-pi-host-artifact.test.ts:90` still calls `["tar", "--full-time", "-tvzf", artifact.tarballPath]`. `TZ=Asia/Tokyo` reproduces the 1-test failure.
   - Recommendation: change the verbose listing call to `["tar", "--full-time", "--utc", "-tvzf", artifact.tarballPath]`, keep `LC_ALL: "C"`, and verify with `TZ=Asia/Tokyo`, `TZ=UTC`, and no `TZ`.

2. **Task 4.1 / Requirement "統合テストの所要時間は項目別に観測できる"**: `scripts/managed-pi-compat/runner.ts:96-104` defines `CompatResult` without `durationMs`; `recordRun` (`runner.ts:279-296`) does not timestamp checks; `writeResult` (`runner.ts:388-398`) and `renderSummary` (`runner.ts:192`) do not emit milliseconds; no case exists in `packages/spirits/test/managed-pi-compat-data.test.ts`.
   - Recommendation: add optional `durationMs`, capture `Date.now()` around each executed check, include it in JSON and summary Items, omit it for `notRun`, and add the data-test case.

3. **Task 4.2 / Requirement "統合テストの所要時間は項目別に観測できる"**: `packages/spirits/test/managed-pi-integration.test.ts:118-145` only checks states and names; it does not read `durationMs` or print per-item, total, process-wide, and outside-item time.
   - Recommendation: extend the result type/assertions and add the breakdown output required by the spec.

4. **Task 4.3 / Requirement "統合テストの所要時間は項目別に観測できる"**: `openspec/changes/speed-up-test-loop/evidence/integration-breakdown.md` does not exist, so the 80-second root cause is not established.
   - Recommendation: measure the 4.2 breakdown and record top 5 items, `rpc.ts` default-15s wait total, `run.ts` explicit timeout wait total, and other time.

5. **Task 5.1 / Requirement "テストの件数と検証内容を変えない" + Decision 8**: No root-cause-driven fix or "not fixed because cause is outside wait accumulation" record exists; 5.1 is blocked by the missing 4.3 evidence.
   - Recommendation: after 4.3, either implement the early-exit fix without changing timeout values, or record the cause and a separate change candidate in `evidence/integration-breakdown.md`.

6. **Task 6.1 / Requirement "CI と clean-env は全件実行の入口を使う"**: `.github/workflows/spirits-ci.yml:67` and `.github/workflows/spirits-release.yml:39` still run `bun test` from `packages/spirits`, not `bun run test:all` from the root.
   - Recommendation: switch both test steps to `bun run test:all`; keep release type-checking as `packages/spirits` `bun run check`.

7. **Task 6.2 / Requirement "CI と clean-env は全件実行の入口を使う"**: `scripts/test-clean-env.sh:50` still runs `(cd packages/spirits && bun test)` for the `test` suite.
   - Recommendation: change the `test` suite to `bun run test:all` and update the usage comment to show both entry points.

8. **Task 6.3 / Requirement "CI と clean-env は全件実行の入口を使う"**: `AGENTS.md:53`, `README.md:205`, and `docs/spirits-host-upgrade.md:481` still document `cd packages/spirits && bun test`.
   - Recommendation: add `bun run test:fast` and `bun run test:all` guidance in all three files, preserving historical run records.

9. **Task 7.1**: `openspec/changes/speed-up-test-loop/evidence/after.md` is absent. The required `TZ=UTC` and `TZ=Asia/Tokyo` runs for `test:all`, `test:fast`, and the standalone integration test are not recorded.
   - Recommendation: run the three commands in both TZs, record wall/pass/fail/exit, compare with baseline, and report the Decision 1 rollback condition if met.

10. **Task 7.2 / Decision 7**: `openspec/changes/speed-up-test-loop/evidence/interference.md` is absent. The 3-run `test:fast`/`test:all` and 3-seed `--randomize` checks are not recorded.
   - Recommendation: run each entry 3 times and the parallel suite with 3 seeds, record counts/fails/wall/seeds, and classify any randomized failure as order dependence or parallel interference.

11. **Task 7.3**: `openspec/changes/speed-up-test-loop/evidence/final-gates.md` is absent. `bun run check` and `openspec validate --strict` are 0 here, but `bash scripts/test-clean-env.sh check test install` is not recorded as run.
   - Recommendation: run the three gates, record their summaries and exit codes in `evidence/final-gates.md`.

#### WARNING (should fix)

- **Scenario coverage**: 6 of 17 scenarios are uncovered: the 2 TZ scenarios for `managed-pi-host-artifact`, the 2 CI/clean-env scenarios, and the 2 compatibility measurement scenarios. All are direct consequences of CRITICAL items 1, 6, 7, 8 above.
  - Recommendation: close those CRITICAL items, then re-run the scenario checks and record the evidence files.

#### SUGGESTION (nice to fix)

- None.

### Final Assessment

11 critical issue(s) found. Fix before archiving.

Skipped check: **Design Adherence** for Decision 7 — `evidence/interference.md` is absent, so parallel-execution interference cannot be verified.