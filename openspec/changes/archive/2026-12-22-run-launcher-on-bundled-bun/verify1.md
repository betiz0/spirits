## Verification Report: run-launcher-on-bundled-bun

### Summary
| Dimension | Status |
|-----------|--------|
| Completeness | 16/16 tasks; 22 requirements (19 MODIFIED + 3 ADDED); 3 requirements with findings |
| Correctness | 19/22 fully matched; 3 partially matched; Scenario Coverage has 1 Not verified item |
| Coherence | D1/D3/D5/D7 followed; D2/D6/D8 and documentation issues found |

### Verification scope and evidence
- OpenSpec root is repo-local `/home/betiz/projects/spirits`; `openspec store list --json` returned no registered stores. The schema is `spec-driven`, and proposal/specs/design/tasks are all `done`.
- The delta contains 19 MODIFIED and 3 ADDED requirements (108 scenarios total). There are no REMOVED or RENAMED requirements, so those checks are Not applicable.
- `bun run check`: exit 0.
- `cd packages/spirits && bun test`: 2585 pass, 0 fail across 169 files.
- `bash scripts/test-clean-env.sh`: exit 0; installer 165 passed and tmux-verify 185 passed.
- `sh scripts/install.test.sh`: 165 passed, 0 failed.
- `bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`: all environment-isolation and routing checks passed.
- The real public `spirits-v0.9.14` binary checksum and version were verified. `scripts/self-update-smoke.sh` completed with exit 0, including default/isolated routes and fresh no-set launches.
- `openspec validate run-launcher-on-bundled-bun --strict`: valid. `git diff --check`: clean.
- Additional official compatibility and tmux matrices are Not applicable because task 8.2 explicitly excludes them; they are not counted as skipped checks.

### Issues by Priority

#### CRITICAL
1. **Self-update downloads Bootstrap before the writable-install-dir refusal.**
   - `scripts/build-binaries.ts:483-505` classifies `update` and then calls `spirits_preflight`; missing/old sets reach `spirits_bootstrap prepare` at `scripts/build-binaries.ts:508`. The writable check exists only later in launcher JS at `packages/spirits/src/update/run.ts:102-124`. This contradicts design D6 (`openspec/changes/run-launcher-on-bundled-bun/design.md:113`), which requires existing refusal guards before helper download, and the `自己更新できない環境での案内` requirement.
   - Probe: with an isolated HOME, `.spirits/bin` mode `0500`, no managed set, and a localhost release URL, `dist/spirits-linux-x64 update` returned `Bootstrap download failed; the managed set was not changed.` It attempted helper acquisition instead of reporting `not writable` with installer re-run guidance.
   - Recommendation: perform the existing self-update refusal guards before any helper acquisition in the generated entry, preserving the offline fast path. Add a generated-entry regression case for an unwritable install directory with no managed set and assert zero release requests plus the installer guidance.

#### WARNING
1. **Non-runtime `installed.json` corruption is refused by the shell instead of delegated to launcher JS verification.**
   - `scripts/build-binaries.ts:325-335` marks missing, unreadable, or malformed state as `ambiguous`, and `scripts/build-binaries.ts:519` refuses it before starting JS. The modified managed-pi integrity requirement and design D2/D4 require non-runtime corruption to be handled by the existing launcher JS verification.
   - Probe with valid Bun/config digests: malformed `installed.json` produced the shell message `The managed Pi runtime or state failed verification; launcher JS and Pi were not started.` With structurally valid state, the same generated entry reached JS and produced the existing manifest verification error. Thus the branch is specifically skipping the required JS verification path.
   - Recommendation: check the runtime digests before rejecting non-runtime state errors. When Bun/config match, let launcher JS report non-runtime corruption; only a confirmed current-form runtime mismatch should be refused locally, and ambiguous state must not trigger a helper download. Add generated-entry coverage for malformed and unreadable `installed.json`.

2. **The host-upgrade record-update procedure is incomplete and the current record is stale.**
   - `docs/spirits-host-upgrade.md:485-530` does not instruct recording the new shell launcher and Bootstrap asset names/digests in the final document-update step. The current Pi 1.10.0 record at `docs/spirits-host-upgrade.md:685` still lists the old compiled launcher size/hash and has no Bootstrap row. This partially misses the modified `ホスト版の更新手順` requirement and its `記録値の更新` scenario.
   - Recommendation: update section 9 and the current measurement record with `spirits-linux-x64` (shell entry) and `spirits-bootstrap-linux-x64` names and digests; explicitly mark older compiled-launcher rows as historical if they are retained.

3. **The release workflow no longer runs the design-required self-update smoke.**
   - Design D8 (`openspec/changes/run-launcher-on-bundled-bun/design.md:135`) says CI/release workflows verify the existing self-update smoke. `.github/workflows/spirits-release.yml:83-132` now performs artifact/checksum/local-version checks but contains no `self-update-smoke.sh` invocation. The removed synthetic-old-binary step was not replaced by the required real `spirits-v0.9.14` migration check.
   - Recommendation: restore a release smoke step using the actual public `spirits-v0.9.14` compiled launcher, isolated HOME, and fixture release URLs; do not substitute a synthetic old binary.

4. **The package README contradicts first-launch Bootstrap provisioning.**
   - `packages/spirits/README.md:346` says a copied launcher without a verified managed set will not start. The ADDED `移行用 Bootstrap 成果物と初回起動` requirement and design D4 require an installed script launcher to provision a missing/old set through the verified Bootstrap helper.
   - Recommendation: revise the sentence to describe Bootstrap provisioning for missing/old sets and reserve refusal for source or acquisition-impossible routes.

#### SUGGESTION
None.

### Not verified
- **Scenario Coverage — real `0.8.14` explicit re-placement:** not independently rerun in this report. `scripts/install.test.sh` covers the old-form path with a fixture, and `spirits-apply-log.jsonl` records a prior claim, but there is no independent current-run evidence for the real binary. Recommendation: run the real `0.8.14` re-placement in an isolated HOME and record the result if this limitation needs to be closed. This is a limit of this report, not a new archive prerequisite.

### Final Assessment
1 critical issue found. Fix before archiving. 4 warnings to consider. Scenario Coverage also has 1 Not verified item: real `0.8.14` explicit re-placement (not independently rerun). Additional official compatibility/tmux matrices are Not applicable per task 8.2 and are not counted as skipped.
