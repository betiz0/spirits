# Verification Report: add-notes-compaction

## Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 19/19 tasks done; 9/9 requirements (7 ADDED + 2 MODIFIED) implemented; no REMOVED/RENAMED |
| Correctness  | 9/9 requirements mapped to code; 44/45 scenarios test-covered, 1 scenario divergence |
| Coherence    | Design D1–D9 all followed; patterns consistent; 1 out-of-scope lockfile drift |

Evidence (run fresh for this verification):
- `openspec validate add-notes-compaction --strict` → exit 0 (task 4.3)
- `bun run check` (repo root) → exit 0, no findings (task 4.1)
- `bash scripts/test-clean-env.sh check test` (Bun 1.5.0) → **2507 pass / 0 fail**, 167 files, "all suites passed with no spirits or pi variables" (task 4.2; the recorded child-entry flake is resolved)

## Completeness

**Task Completion**: 19/19 via `instructions apply` (`state: all_done`, `taskTrackingConfigured: true`, `unavailableTrackingFiles` empty). All task claims spot-checked against the working tree, not just checkboxes.

**Spec Coverage** (delta `specs/continual-harness/spec.md`; 7 ADDED + 2 MODIFIED, 0 REMOVED/RENAMED):

| Requirement | Implementation evidence |
|---|---|
| notes.md 整理の起動条件 | `notes-compaction.ts:readNotesCompactionTrigger` (>2N, strictly-newer ≥N, ENOENT-only archive scan) + `install.ts:pi.on("session_start")` sync gates (tui, startup/new, model, in-flight) and background promise |
| 整理の archive と前回の整理の時刻 | `createNotesCompactionArchive` (atomic create, name = ms-precision time), `parseNotesArchiveTime`; summary exclusion via `memory/` subdir + `entry.isDirectory()` |
| 整理の操作をモデルに求める | `buildNotesCompactionPrompt` (English, numbered lines), `requestNotesCompactionChild` (direct `createAgentSession`/`SessionManager.inMemory`/`DefaultResourceLoader`, `noTools:"all"`), resolver injected from `index.ts:418-424` |
| 統合行の位置と形 | `applyCompactionOperations` (newest source position+timestamp, `(×n)` summed incl. existing marker), name constraints in `inspectMerge`/`inspectDelete` |
| 操作の検証順 | `selectValidCompactionOperations` (per-op validity first, answer order, overlap drop; delete consumes its replacement line) |
| 書き換えの失敗時の原文保持 | `commitNotesCompaction` (queue + head-match re-read + tail surplus) + `shared/regular-file.ts:rewriteAtomically` (O_EXCL temp → lstat regular → rename) |
| 整理の結果の知らせ | `notesCompactionNotice` (1-line info with line delta + archive path / 1-line warning; `escapeTerminalControlChars` on all external strings) |
| MODIFIED note によるメモリ追記 | `memory.ts:createNoteHostFn` (cwd-basename name via `formatNoteLine`, empty/`]` → no name, newline-pad, `spirits_memory` entry, queue-wrapped append) |
| MODIFIED メモリの整理候補 | MUST now exempts `notes.md` only (`docs/spirits-m4-harness.md` + spec); candidate display unchanged, regression tests added |

## Correctness

**Requirement Implementation Mapping**: all 9 requirements map to concrete implementations above; no requirement found unimplemented; no divergence found between requirement text (2N boundary, strict-newness, name rules, LF/CRLF symmetry, 5 failure stages) and code.

**Scenario Coverage** (45 scenarios): test-mapped per file — `harness-notes-compaction.test.ts` (grammar, CRLF, legacy `[name]`), `-files.test.ts` (trigger boundaries 40/41, 19/20, `.100` vs `.123`, ENOTDIR; archive creation/collision/failed-write leaves nothing adoptable; validation order incl. invalid-delete-does-not-take-down-merge both orders; apply position/timestamp/marker/count; guarded commit incl. both append-survival scenarios, symlink target, LF==CRLF), `-child.test.ts` (prompt/answer scan, real `createAgentSession` vs fake provider, no tools, thinking level, call failures), `-run.test.ts` (success line, all 5 failure stages with file-unchanged, control-char path/reason stay 1 line, failed attempt not retried), `-wiring.test.ts` (print/json/rpc + reload/resume/fork + no-model no-ops, startup/new compact, handler returns <300ms with 400ms endpoint, no second run, physical and `spirits/auto` model resolution), `shared-regular-file-atomic.test.ts` (real write/rename failure paths, symlink/dir refusal), `harness-memory.test.ts` (named/unnamed lines, archive out of summary, oversized notes.md still a candidate). 1 gap below.

## Coherence

**Design Adherence**: D1 (one harness file, direct published SDK, resolver injected from entry, `ChildModelContext` narrowing in `types/host.ts:44-55` instead of re-declaring host types) ✓; D2/Q-1=3 ✓; D3 single parser/formatter ✓; D4 name-based last-compaction time, stateless ✓; D5 sync-only handler + fire-and-forget + in-flight flag ✓; D6 first-`[`-to-`]` scan with string tracking ✓; D7 validation order + `withFileMutationQueue` (host public export, no private promise chain) ✓; D8 `ctx.ui.notify` one-liners ✓; D9 guidance text untouched, summary untouched ✓. Layering verified: no `harness → routing|rlm` import (`rg` gate clean); `extension-degradation.test.ts` session_start handler count updated 9→10. Docs: all 4 READMEs + `docs/spirits-m4-harness.md` + `docs/spirits-design.md` updated, zero stale `ISO8601` occurrences, Migration Plan consistent with the tail-surplus append rule.

**Code Pattern Consistency**: no new deps, fixed values centralized per task 1.1, `unknown`-narrowing instead of `any`, erasable TS, test naming/fake-host/faux-provider conventions followed. No deviation.

## Issues

### CRITICAL
None.

### WARNING

1. **Scenario divergence: symlink/directory `notes.md` is skipped silently, not announced.** Spec scenario 「実体が通常ファイルでなければ書かない」(Requirement 書き換えの失敗時の原文保持) says WHEN compaction runs with `notes.md` a symlink or directory THEN 失敗が知らされる. The implementation catches this at `readNotesCompactionTrigger` (`notes-compaction.ts`, `notes-unreadable`), which returns `{ start: false }`, so `runNotesCompaction` returns `{ kind: "skipped" }` and no notice is ever shown; design D5 ("notes.md が symlink … 失敗の結果を返す") also expects a failure result. The safety MUST (nothing written, entity unchanged) holds and commit-level rejection is tested (`commitNotesCompaction` → `ok:false`), but at run level that rejection is unreachable. Recommendation: in `runNotesCompaction`, treat trigger reason `notes-unreadable` as `failed` (stage `rewrite`, or a dedicated stage) so the 1-line warning fires, and add a wiring/run test with a symlinked `notes.md`; alternatively revise the spec scenario to state the silent skip.
2. **`bun.lock` carries unrelated transitive drift in the working tree** (aws-sdk/smithy/babel bumps, 106 diff lines; host pins `@earendil-works/*` and `typebox` unchanged). The proposal states 依存なし; this change must not sweep the lockfile in. Recommendation: exclude `bun.lock` from the commit for this change (stage explicit paths); if the refresh is wanted, land it as a separate intentional lockfile change with `PI_ALLOW_LOCKFILE_CHANGE=1`.

### SUGGESTION

1. In `commitNotesCompaction`, the per-operation input-line existence check is vacuous once the snapshot head-match passes (head-match implies every snapshot line is present). The spec mandates both checks so keeping it is correct defensive depth; if kept, a comment noting the implication would prevent a future reader deleting the "vanished input" branch as dead code.

## Final Assessment

No critical issues. 2 warning(s) to consider. Ready for archive (with noted improvements). 1 suggestion noted. All applicable checks ran; none skipped.