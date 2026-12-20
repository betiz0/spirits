## Verification Report: add-apply-summary

### Summary
| Dimension | Status |
|-----------|--------|
| Completeness | 11/11 tasks; 5/5 ADDED/MODIFIED requirements covered (1 MODIFIED, 4 ADDED; 0 REMOVED/RENAMED) |
| Correctness | 5/5 requirement mappings; 19 scenarios checked against code and test evidence |
| Coherence | Decisions 1–7 followed; Decision 8 has 1 warning; no additional code-pattern deviations |

### Coverage evidence
- `packages/spirits/src/commands/apply-summary.ts:103-186` assembles the file and block, including final-group `doneOutside`, root-relative path conversion, post-conversion deduplication, and empty/`None`/`なし` filtering. Covered by `packages/spirits/test/spirits-apply-summary.test.ts:97-161`.
- `packages/spirits/src/commands/apply-run.ts:471-520` and `:596-627` handle completion and completed-change re-entry with atomic create/replace and TUI-only entries. Covered by `packages/spirits/test/spirits-apply-run.test.ts:382-440` and `:526-579`.
- `packages/spirits/src/commands/apply-log.ts:141-185` preserves full heading text while `packages/spirits/src/commands/apply-run.ts:777-785` caps only the next-chunk brief. Covered by `packages/spirits/test/spirits-apply-log.test.ts:141` and `packages/spirits/test/spirits-apply-run.test.ts:859-882`.
- `packages/spirits/src/commands/apply-summary.ts:193-219` renders the custom entry with control-character escaping; the pinned host projection test confirms that the entry body stays out of the next request (`packages/spirits/test/spirits-apply-summary.test.ts:179-223`).
- The design documentation update is present at `docs/spirits-design.md:242-243`.

### Issues by Priority

#### CRITICAL
None.

#### WARNING
1. **Design decision not followed: Decision 8** — `openspec/changes/add-apply-summary/design.md:80-86` requires the four headings to reuse `APPLY_SUMMARY_HEADINGS`, but `packages/spirits/src/commands/apply-run.ts:769-774` still declares `SUMMARY_LABELS` with all four literals, and `packages/spirits/src/commands/apply-log.ts:182-185` repeats them as lookup keys. This leaves the heading mapping duplicated despite the decision's stated reason. **Recommendation:** derive both mappings from `APPLY_SUMMARY_HEADINGS` (or one shared mapping) and retain a test that pins the four heading/order mappings.

#### SUGGESTION
None.

### Verification performed
- `openspec status --change add-apply-summary --json` and `openspec instructions apply --change add-apply-summary --json`: schema `spec-driven`; proposal, delta spec, design, and tasks were read; task tracking reported 11/11 complete with no unavailable tracking files.
- `openspec validate add-apply-summary --strict`: passed.
- Targeted apply tests: 71 passed, 0 failed across the summary, log, chunk, and run test files.
- `bun run check`: passed (Biome, scripts type check, and package type check).
- `bash scripts/test-clean-env.sh check test`: passed; 2522 tests passed, 0 failed across 168 files with spirits/PI variables scrubbed.
- `git diff --check`: passed.

### Final Assessment
No critical issues. 1 warning to consider. Ready for archive (with noted improvements). No checks were skipped.
