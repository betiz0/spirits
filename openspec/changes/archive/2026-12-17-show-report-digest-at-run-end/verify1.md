# Verification Report: show-report-digest-at-run-end

## Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 18/18 tasks done; 4 ADDED + 2 MODIFIED requirements all mapped (0 REMOVED, 0 RENAMED) |
| Correctness  | 6/6 requirements implemented; every delta scenario has a named test; full clean-env suite green |
| Coherence    | Design Decisions 1–7, 9 followed; Decision 8 partly not followed (1 warning); patterns consistent |

Evidence runs (this session):

- `openspec validate show-report-digest-at-run-end --strict` → exit 0, `Change ... is valid` (task 6.4 ✓)
- targeted suites (`verify-report-digest`, `harness-review-digest`, `verify-report-transcript`, `harness-review-html`, `constants-verify-report`, `bundled-skills`, `architecture-conventions`) → 148 pass / 0 fail
- `bun run check` → exit 0, no reports (task 6.1 ✓)
- `bash scripts/test-clean-env.sh check test` → exit 0, 2323 tests / 0 fail, `ok - all suites passed with no spirits or pi variables in the environment` (task 6.2 ✓)
- tmux evidence present under `openspec/changes/show-report-digest-at-run-end/evidence/tmux/` (`01-deep-digest-collapsed.txt`, `02-deep-full-expanded.txt`, `03-review-digest.txt` + README with the `clean` check note) (task 6.3 ✓)

## Completeness

- **Task Completion**: 18/18, verified by the commands above; the per-task verification clauses match the test names actually present.
- **Spec Coverage** (`opsx-review-digest`, 3 ADDED): all three requirements found in code — `harness/review/digest.ts` (`buildReviewDigest`, `renderReviewDigestTranscript`) + `html.ts:378,441` (`registerEntryRenderer`, `agent_settled` digest append before change-name resolution, own try). No new settings, commands, deps, or entry-layer `optional` registrations (index.ts untouched).
- **Spec Coverage** (`verification-report-saving`): the 2 MODIFIED requirements' series-split display is in `verify/transcript.ts` (digest-vs-full `expanded` branch, `SavedReportSlot { path, deep }` through `register.ts:1064,1129`); the ADDED "run 終端ブロックは要点を描く" is `verify/digest.ts`. No REMOVED/RENAMED blocks in either delta.

## Correctness

Requirement Implementation Mapping (6/6):

- 正常終了したレビュー run の終端に要点ブロックを出す → `harness/review/html.ts` `agent_settled` branch: slot answer + non-abort + TUI, append before name resolving/page write, once per run.
- レビュー要点の内容と順序 → `buildReviewDigest`: overview → Q (ask + all options) → one-line findings; no-overview-or-findings → undefined; no-problem finding → ID-only line.
- レビュー要点の 2500 文字予算 → `DIGEST_CHAR_BUDGET` measured on the composed string only; Major・Minor merged into `- Major・Minor: N 件 (ids)`; uncut when still over.
- レポートを先に保存し…（MODIFIED）/ レポート本文は…出さない（MODIFIED）→ series-split renderer (`expanded` branch, collapsed heading suffix `（展開操作で全文）`), default `verify<N>.md` series and digest-less old records keep full text.
- 深い検証の run 終端ブロックは要点を描く → `buildVerifyDigest`: fixed order (判定 → asking-SPEC quoted whole → CRITICAL/SPEC/WARNING/未検証 lines → SUGGESTION + 判定に数えない counts → 次の手順 → `### 修正指示` verbatim outside the budget), WARNING merge stage, undefined → full text.

Scenario Coverage: every scenario in both deltas maps to at least one passing test (e.g. 「review.html を書かない run でも出る」→ "the nameless input and the store-spelled input leave their blocks without a page"; 「実測レポートから 23 件の ID が揃う」→ d-verify1 fixture with all 23 IDs; 「判断が要る SPEC は省略しない」→ USER_DECISION_SPEC_SAMPLE test; 「描かれる時点で展開されていれば全文」→ "an entry created while already expanded shows the whole file"; context-invisibility and resume redraws exist for both capabilities). The untouched unchanged scenarios (auto-save, interrupted, failed save, nudge-continued, after-step-closed, non-TUI entry absence) are covered by the pre-existing register/transcript tests, all green in the clean-env run.

## Coherence

Design Adherence: D1 (shared `markdown-sections.ts` with range-returning `sections()`; one-way html→digest import, no cycle), D2 (single entry type + optional `digest` data field), D3 (`takeSavedSlot` carrying series from the save window), D4 (digest built at display from the read-back body), D5 (composition = code order), D6 (budget on composed string only, single merge stage, three boundary tests both sides), D7 (shared slots, renderer registered first, separate try, no new `optional` in index.ts), D9 (SKILL.md wording + version 1.15→1.16, `bundled-skills.test.ts` updated) all verified.

### WARNING (1)

1. Design Decision 8 not fully followed: it states that every non-constant heading value passes through `escapeTerminalControlChars` before drawing, explicitly including "深い検証の見出しの path". `verify/transcript.ts:165,171` builds both headings as `${VERIFY_REPORT_TRANSCRIPT_HEADING} ${path}` with the raw path (the review digest does escape its change name at `harness/review/digest.ts:135`, and there is a test for change-name/body neutralizing; nothing covers a control-character path). Pre-existing behavior kept, but it contradicts this change's own design text. Recommendation: either pass `path` through `escapeTerminalControlChars(path)` in the two heading constructions of `verify/transcript.ts` (plus a case beside "the renderer neutralizes control characters in a digest body too"), or amend design.md Decision 8 to record why the saved-path needs no escaping (its directory comes from the pinned change and the file name is spirit-generated).

### SUGGESTION (1)

1. `docs/decisions/m5-gate.md` is untracked in the working tree and is not part of this change's file set; it belongs to another workstream. When committing this change, stage only the files listed here (README×4, docs/spirits-design.md, SKILL.md, constants.ts, shared/markdown-sections.ts, verify/{digest,register,transcript}.ts, harness/review/{digest,html}.ts, scripts/managed-pi-compat/verify-report.ts, and the 7 test files) so the other session's file is not swept in.

## Final Assessment

No critical issues. 1 warning to consider (design Decision 8's heading-path escaping clause vs. `verify/transcript.ts`). Ready for archive (with noted improvements). All applicable checks ran; none skipped, none not-verified.