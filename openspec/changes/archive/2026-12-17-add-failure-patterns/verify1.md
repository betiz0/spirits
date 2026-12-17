## Verification Report: add-failure-patterns

Schema: spec-driven. Artifacts: proposal, 3 delta specs (failure-patterns / spirits-apply / sprt-opsx-verify-deep), design, tasks. Implementation is the uncommitted working tree on top of dc57e3bbb; no files changed after tasks.md completion, and no commit exists for this change yet.

### Summary

| Dimension | Status |
|---|---|
| Completeness | 14/14 tasks done (0 unchecked); 8/8 delta requirements located in code |
| Correctness | 8/8 requirements mapped; all spec scenarios covered by tests or SKILL.md text |
| Coherence | All 8 design decisions followed; no pattern deviations |

### Requirement Implementation Mapping

`failure-patterns` (new capability, 5 ADDED):
- 保管ファイルの形式と読み取り — `shared/failure-patterns.ts` (`parseStoredFailurePatterns`, `readFailurePatterns`); broken-line drop, absent/directory/symlink read empty, store path is the CLI-resolved project root's `openspec/` (`failurePatternStorePath`), never cwd walk-up.
- 再検証レポートの保存が保管を更新する — `verify/register.ts:783-845`: holds saved bodies per run (`pendingRecords`, filed at `agent_end:1054` under the run's own verdict), merges once per body at the `agent_before_settle` boundary when `boundaryRunKind(outcome)==="settled"`; gates: deep series, `pin.pinned()`, `pin.storeId()===undefined`, header-only `- モード:` check (`shared/failure-patterns.ts:isReverificationReport`).
- ワークフローのステップへの供給 — `harness/openspec/failure-patterns.ts` (propose/review/apply step gate + briefing silence) and `commands/apply-prompt.ts:182-197` (fixed-part English block).
- 深い検証のステップには名前の一覧だけ — `buildFailurePatternNamesSection` (unfiltered, uncapped, names only).
- 記録の失敗を 1 行で伝える — mode-split `tell(FAIL_PATTERN_RECORD_FAILED_STDERR_NOTICE, FAIL_PATTERN_RECORD_FAILED_NOTICE)` at the single write point `verify/register.ts:838` (`writeRegularFile`, O_NOFOLLOW).

`spirits-apply` (MODIFIED): fixed part now Project context → `### Failure patterns` → intent.md → proposal → design → specs (`apply-prompt.ts:fixedPart`); empty/unreadable store yields the byte-identical old brief.

`sprt-opsx-verify-deep` (MODIFIED 読み取り専用 + ADDED 失敗の型の節): SKILL.md 1.18 carries `### 失敗の型` in 出力形式 between `### verify1 との突き合わせ` and `### 次の手順`, plus the re-verification paragraph (confirmed-CRITICAL-only, 4-field ` | ` line, reuse of existing names, list is naming-only, 「なし」, not in normal mode); the product's store update is the sole added exception.

### Scenario Coverage

All delta scenarios are covered by passing tests: seed rows readable (`shared-failure-patterns.test.ts` "this repository's own store…"), broken lines (`a broken storage line drops…`), absent store (`an absent, a directory, and a linked store…`), merge rules (new row appended / existing keeps avoidance+stages, date moves / same change count unchanged / already-recorded → undefined, byte-identical neighbours, CRLF preserved), the 10→5 selection boundary ("the window is ten dates of the stage, then five by count": oldest-most-cited outside window, other-stage rows excluded), report reading (fenced template copy not read, quoted headings/lines only → nothing, other sections and `#### 失敗の型` → nothing, 通常 mode → nothing), supply sections for the four steps + silence for other steps, apply-briefing single supply, record route through both save paths, and every "records nothing" gate (stopped-after-save, stopped auto-save, error verdict, `--store`, default verify, no-section / 「なし」 / normal-mode). Failure-notice scenarios covered in both TUI and print modes with the report still landing. Task-cited existing suites pass unchanged: `verify-report-save`, `verify-report-register` (save timing untouched), `bundled-skills`, `extension-degradation` (handler counts 5→6), `constants-verify-report` heading-collision case, `verify-report-change-root` project-root parser/reader.

### Design Adherence

- D1 plain five-field lines, non-parsing rows dropped: yes. D2 trimmed exact name match, date always moves, no normalization: yes (`mergeFailurePatterns`). D3 shared module + existing `harness/openspec/`, one supply per entry point, apply-prompt called directly with only the resolved project root: yes (shared reader `createOpenspecProjectRootReader` in `verify/change-root.ts`, wired once in `index.ts` and shared by all consumers). D4 hold-then-boundary recording, fallback-included, stops drop holds: yes. D5 per-run read, project root resolved once: yes. D6 read→merge→full rewrite via `writeRegularFile`, absent-only creation, link/dir refused non-destructively, last-write-wins accepted: yes. D7 constants split (file-local separator/counts/caps; English block heading and cautions in constants): yes. D8 human notes allowed, seed header line: yes.
- No new layers, directories, settings, or host surface; layer rule holds (shared does not import siblings; harness reads the orchestrator structurally).

### Issues

CRITICAL: none. WARNING: none.

SUGGESTION:
1. `/home/betiz/projects/spirits/spirits-apply-english.patch` is an untracked leftover at the repo root (dated 2026-12-17 03:42, from the 0.9.8 English-language work). It is not part of this change; delete it so it cannot be staged accidentally when committing `add-failure-patterns`.

### Verification evidence

- `openspec instructions apply`: 14/14 tasks; `openspec validate add-failure-patterns --strict` exit 0.
- Targeted test run (8 files incl. existing save/register/degradation/bundled-skills suites): all pass, 0 fail.
- `bun run check` from repo root: exit 0, no diagnostics (architecture baselines needed no re-record; new files fall under registered dirs). The full clean-env suite (`scripts/test-clean-env.sh check test`) was green on this same tree at chunk-6 integration (2382 pass / 0 fail).

### Final Assessment

No critical issues or warnings. 1 suggestion (remove the stray `spirits-apply-english.patch` before committing). All checks ran; ready for archive.