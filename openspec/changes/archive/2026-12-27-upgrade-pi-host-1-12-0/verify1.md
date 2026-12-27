## Verification Report: upgrade-pi-host-1-12-0

### Summary
| Dimension    | Status           |
|--------------|------------------|
| Completeness | 21/21 tasks, 1/1 ADDED requirement (0 REMOVED, 0 RENAMED) |
| Correctness  | 1/1 reqs covered, 2/2 scenarios covered |
| Coherence    | Followed (D1–D6) / 0 issues |

検証で実行した確認: `openspec status --change "upgrade-pi-host-1-12-0" --json`、`openspec instructions apply --change "upgrade-pi-host-1-12-0" --json`、全 planning artifact の精読、`bun run check` (exit 0)、`cd packages/spirits && bun test test/harness-intent-transcript.test.ts` (33 pass / 0 fail)、`cd packages/spirits && bun test` (2727 pass / 0 fail)、`git diff`・`git status`・証跡ファイルの照合。スキップした check なし。

### Completeness

**Task Completion**: 21/21 完了 (`taskTrackingConfigured: true`、`progress.total=21`、`complete=21`、`remaining=0`)。
- 0.1 / 0.2: 開始時 `bun.lock` に無関係差分なし、1.12.0 の公開日時・配布物サイズと SHA256・両型パッケージ公開日時・門不成立と今回限りの例外の 4 値を `tasks.md:13-25` に実測記録。
- 1.1 / 1.2 / 1.3: `bunfig.toml` 無変更 (`git diff -- bunfig.toml` 0 件、`rg -c "minimumReleaseAgeExcludes" bunfig.toml` 0 件)、`packages/spirits/package.json:15-16` と `bun.lock` の 8 host pin + `minimatch` / `semver` が 12 追加・12 削除で 1.12.0 へ移動、実型での `tsc --noEmit` 0 件。
- 2.1 / 2.2: `AT_PREFIX` 除去の削除と 2 件のテスト更新を確認 (下記 Correctness)。
- 3.1 / 3.2 / 4.1 / 4.2 / 5.1: `PINNED_PI.version = "1.12.0"` (`packages/spirits/src/constants.ts:964`)、`setId` `pi-npm-1.12.0`、tarball / overlay / bundle / 起動役 / Bootstrap の実測値を `tasks.md:47-57,68-75` と `docs/spirits-host-upgrade.md:702-724` に記録、fixture と固定版コメントを追従。
- 6.1 / 6.2 / 6.3 / 6.4: `openspec/changes/upgrade-pi-host-1-12-0/evidence/primary-result.json` は `compatibilityMet: true`、`requiredObservations` 31 件すべて `confirmed` (`managed-pi-compat-result.md` の `## Required observations not confirmed` が `none`、`confirmed=46 limited=0 unavailable=0 not-run=3 failed=0`、3 件の not-run は必須一覧外)、`targetCommit` = `815474043254bdeaecb903918218f1a8fbd40123` (現在の `git rev-parse HEAD` と一致)。`evidence/tmux/*.exit` 8 件すべて `0`、`evidence/host-1.12.0-help.txt` 198 行を保存。
- 7.1 / 7.2 / 7.3 / 8.1 / 8.2: `bun run check` 0 件、`bun test` 2727 pass / 0 fail、`test-clean-env.sh` 4 suite exit 0、`docs/spirits-host-upgrade.md` の「実測の記録 (Pi 1.12.0)」と手順 9 の照合 (`current_record` の起動役 1 行・Bootstrap 1 行、3 件目検索が 4 文書すべてにヒット) を実測で再確認。

**Spec Coverage**: `specs/opsx-intent/spec.md` の ADDED 1 件「観測パスの @ とホーム表記の扱い」を `packages/spirits/src/harness/intent/target.ts:176-194` に確認。REMOVED / RENAMED なし。

### Correctness

**Requirement Implementation Mapping**: 1/1 要求が実装と一致。
- 「観測パスの @ とホーム表記の扱い」: `observedPath` (`packages/spirits/src/harness/intent/target.ts:190-194`) は先頭 `@` を一切除去せずそのまま返し、`raw === "~"` と `raw.startsWith("~/")` のときだけ `homedir()` を展開する。`intentPathOf` (同 `:201-212`) は `read` / `write` / `edit` の `input.path` に `observedPath` を適用してから `path.resolve(cwd, named)` する。コメント (同 `:176-188`) も 1.12.0 実 artifact での `@` 保持を根拠に更新済みで、`AT_PREFIX` は残っていない。

**Scenario Coverage**: 2/2 シナリオが実装とテストでカバー。
- 「先頭の @ は取り除かない」: `packages/spirits/test/harness-intent-transcript.test.ts:744-764` の `the host's own read tool keeps a leading @, so only the bare path shows the intent` が 1.12.0 の `createReadTool` で `@openspec/changes/add-one/intent.md` が ENOENT になる前提を実測し、bare path のみ表示されること、`@` 付きパスが `<cwd>/@openspec/...` として扱われ bare path のファイルとして示されないことを固定。
- 「ホームの短縮形だけを展開する」: `packages/spirits/test/harness-intent-transcript.test.ts:887-900` の `the normalizer expands the home shorthand and keeps the @ marker` が `~` / `~/...` の展開、`a@b/intent.md`・`~rin/intent.md` の不変、`@` 付きパスの保持を各々検証。

### Coherence

**Design Adherence**: D1–D6 すべて遵守。
- D1 (対象版 1.12.0 固定・門の例外は今回限り): `docs/spirits-host-upgrade.md:60,71-72,711` に「門の判定は不成立」「利用者の決定による今回限りの例外」と実測経過時間 (17.61 / 17.66 時間) を記録。
- D2 (例外の適用範囲): `/tmp` config 写しと手順 2 の 1 コマンドに限定、`bunfig.toml` は無変更、`openspec/specs/host-upgrade/spec.md` も無変更。
- D3 (`@` 除去廃止とホーム展開維持): `packages/spirits/src/harness/intent/target.ts:176-194` が分岐を増やさず実装。
- D4 (現作業ツリー・手順 10 はタスク外): `tasks.md` 末尾の `## Workflow follow-up` にのみコマンドを記載し、チェックボックスにしていない。
- D5 (検証用版 `0.9.15-verify`・移行元 `spirits-v0.9.14`): `evidence/primary-result.json` の `bundleVersion`、5.1 / 6.4 の実測記録と一致。
- D6 (1.11.0 と 1.12.0 の両方を記録): `docs/spirits-host-upgrade.md:726-730` に両版の利用者に見える上流変更、`:720` に export 差分 (473→473 / 184→184、追加 0・削除 0)、`:722` に `bun.lock` の推移依存の移動と撤回条件を記録。新 host API の採用なし。

**Code Pattern Consistency**: 実装変更は `packages/spirits/src/harness/intent/target.ts` の 1 ファイルのみで、純粋関数・定数・コメントの配置と既存の erasable TypeScript / Biome 形式 (`bun run check` 0 件) に一致。Fixture とテストの版・SHA256 期待値も既存の `OFFICIAL_PACKAGE` 由来の計算パターンを維持し、検査の緩和や用例削りは見られない。

### 意図的な未実行項目 (issue ではない)
- 手順 10 (承認済み commit からの正式な再測定) は design D4 どおり `tasks.md` の `## Workflow follow-up` に置かれ、コミット後に実行予定。
- `evidence/managed-pi-compat-result.md` の必須一覧外 3 件の `not-run` は `host-upgrade` spec の必須観測に含まれず、既存の慣例どおり。
- `openspec/config.yaml` の未コミット変更は proposal の「やらないこと」どおり未touch。

### Issues by Priority

1. **CRITICAL** (Must fix before archive):
   - なし
2. **WARNING** (Should fix):
   - なし
3. **SUGGESTION** (Nice to fix):
   - なし

### Final Assessment

All checks passed. Ready for archive.
