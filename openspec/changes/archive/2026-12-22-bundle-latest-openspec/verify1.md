## Verification Report: bundle-latest-openspec

### Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 9/9 tasks complete。ADDED 6・MODIFIED 3 の要求をすべて実装で確認、REMOVED 1 件の削除確認済み、RENAMED 0 件 |
| Correctness  | 9/9 要求に実装対応。全 scenario に証跡 (うち 1 件は smoke スクリプトの記録、本実行では再走させていない) |
| Coherence    | design D1–D5 に準拠、コードパターン一致 (Not applicable な検査なし) |

検証対象の変更は 17 ファイル (未コミット) + `openspec/changes/bundle-latest-openspec/` (untracked)。

### 実行した検査と結果

| コマンド | 結果 |
|---|---|
| `openspec status --change bundle-latest-openspec --json` | schema `spec-driven`、proposal / specs(3) / design / tasks すべて done |
| `openspec instructions apply --change … --json` | `taskTrackingConfigured: true`、`progress: 9/9`、`state: all_done`、`unavailableTrackingFiles` なし |
| `bun test test/update-release.test.ts test/openspec-artifact.test.ts test/managed-pi-bootstrap.test.ts` | 66 pass / 0 fail |
| `sh scripts/install.test.sh` | 171 passed / 0 failed |
| `bun test` (packages/spirits 全 suite) | 2613 pass / 0 fail (169 files) |
| `bun run check` (repo root) | exit 0、報告 0 件 |
| `openspec validate bundle-latest-openspec --strict` | exit 0 (`Change 'bundle-latest-openspec' is valid`) |
| `bash scripts/test-clean-env.sh check test install` | `all suites passed with no spirits or pi variables in the environment` |
| `openspec show "openspec-integration" --type spec --json --no-scenarios` | `overview` が新しい Purpose と一致 |

### Completeness

**Task Completion**: 9/9 complete (`progress.remaining = 0`)。CRITICAL な未完了タスクなし。

**Spec Coverage**:

- delta specs は 3 capability (`binary-distribution` / `self-update` / `openspec-integration`) で読める。`rg Purpose openspec/changes/bundle-latest-openspec/specs/` は 0 件 = task 2.3 の「delta spec に Purpose を足さない」を満たす。
- **REMOVED: インストーラによる OpenSpec の導入** — 基準を `openspec/specs/binary-distribution/spec.md:477` (正規化名が完全一致) で読み、本体 (1 回だけの確認 / 制御端末ゲート / 同意が無ければ配置しない) を検索対象にした。結果:
  - `scripts/install.sh` から `offer_openspec`・`INSTALL_TTY`・`OPENSPEC_HELP_MARKER`・`[y/N]` 確認は削除済み (`scripts/install.sh:262` `auto_install_openspec` に置換、呼び出し 2 箇所 = 配置経路 `:471` と最新で配置省略経路 `:411`)。
  - リポジトリ全体で `/dev/tty` と `[y/N]` の残骸は `scripts/install.test.sh:907` の `assert_not_contains "the automatic step asks nothing"` だけ = 削除を確認する検査であって実装ではない。
  - 旧要件が定めていた「失敗しても本体配置と managed 導入をやり直さない」保証は新要件が引き継ぎ、`scripts/install.test.sh` の `a failed fetch does not re-request the executable asset` / `a failed fetch does not re-run the managed install` で検査されている。
  - 削除された要求がまだ実装されている形跡はなし (CRITICAL 0 件)。
- **固定値の削除**: `OPENSPEC_STANDALONE_URL` / `OPENSPEC_STANDALONE_SHA256` / `releaseArtifactUrl` / `openspecSha256` は change 成果物を除くリポジトリ全体で 0 件。`OPENSPEC_MIN_VERSION` (`packages/spirits/src/constants.ts:2110`) と `OPENSPEC_TELEMETRY_ENV` (`:2142`) は保持され、`harness/openspec/detect.ts` が読み続けている。docs・README に旧固定取得の記述残骸は 0 件。

### Correctness

**Requirement Implementation Mapping** (REMOVED/RENAMED を除く 9 要求):

| 要求 | 実装 |
|---|---|
| MODIFIED 起動役による OpenSpec 実行ファイルの配置 | `openspec-artifact.ts:167` `installOpenspecArtifact` (release 解決→same-release digest→展開→`rename`)、help 標識は `bootstrap.ts:60` の `OPENSPEC_HELP_LINE`、`bin/bootstrap.ts:266` 手動経路は非ゼロ、`:271` 未知サブコマンド拒否 |
| MODIFIED 後段フェーズ機能への非依存 | `bootstrap.ts` と `scripts/install.sh` に `rlm|harness|phase2` の参照 0 件、インストーラの依存は配置済み起動役の `--help` 標識のみ (`install.sh:272-276`) |
| ADDED インストーラによる OpenSpec の自動取得 | `install.sh:262` `auto_install_openspec` (対話・制御端末ゲートなし、help 標識と配置先ゲートで呼ぶ、失敗は理由を出して `return 0`) |
| ADDED 自動取得が置換する既存ファイルの範囲 | `openspec-artifact.ts:83` `autoFetchMayReplace` (`lstat`、symlink 拒否、実行可能通常ファイルのみ、ENOENT は取得可)、`install.sh:263-269` の `-L` / `-f -x` ゲート |
| ADDED OpenSpec のリリース解決と archive 検証 | `release.ts:120` `selectLatestStableTag` (年齢門、`publishedAtMs` 欠落は不適格)、`release.ts:158` `resolveLatestStableRelease` (repository / tagPrefix / minAgeSeconds / 注入時計)、`download.ts:57` `checksumEntryFor` + `:87` `downloadChecksummedArtifact` |
| ADDED 検証済み archive のリンクを配置しない | `openspec-artifact.ts:145` `verifiedExecutable` — `lstat` で symlink を拒否、chmod/rename は通常ファイルのみ |
| ADDED 自己更新に伴う OpenSpec CLI の取得 | `bin/bootstrap.ts:185` `autoFetchOpenspec`、`:312` で `result.exitCode !== 0` と `managedExit !== 0` の後にのみ到達 (本体・managed 失敗時は到達しない)、`return managedExit` で終了コードを変えない |
| MODIFIED OpenSpec の有無でほかの機能が落ちない | 取得失敗は警告のみ (`bootstrap.ts:193` `io.err`)、検出は既存の `harness/openspec/detect.ts` の PATH・実行可否・`2.1.0` 下限のまま |

**Scenario Coverage** — delta specs の scenario はすべて検査対象を持っていた (REMOVED 配下の scenario は指示どおりスキップ):

- 年齢門・境界・draft/prerelease+メジャー・`published_at` 欠落・全件不適格 → `test/update-release.test.ts:134,142,155,169,180`
- checksum list の該当 entry (複数 entry・CRLF)、entry 欠落で archive を取得しない、各取得段階の失敗、展開失敗・配置失敗での既存保持、symlink archive 拒否 (リンク先 0o600 と内容の不変まで確認) → `test/openspec-artifact.test.ts` の該当 14 件
- 自己更新の 8 scenario → `test/managed-pi-bootstrap.test.ts:542,557,568,580,589,603,617,632,645,670,693` (`a plain host launch makes no OpenSpec request` で通常起動の要求 0 件も)
- インストーラの 9 scenario → `scripts/install.test.sh` 28 系統 (自動配置・最新で配置省略・成功時置換・失敗時保持・旧版/固定版 marker 起動役での要求 0・実行不可能ファイルと dangling link の保持と要求 0 件・本体と managed の再実行なし)
- 手動 `--help` 標識 → `test/managed-pi-bootstrap.test.ts:400` が実際の `--help` 出力に `OPENSPEC_DYNAMIC_HELP_MARKER` を含め、`scripts/install.test.sh:883` が constants.ts の標識文字列と installer fixture の一致を固定している (fixture だけが動く形になっていない)

### Coherence

**Design Adherence**: D1–D5 すべて準拠。

- D1 呼び出し点は install.sh と自己更新の成功経路のみ。`installOpenspecArtifact` の呼び出し箇所は `bin/bootstrap.ts` の 2 箇所 (手動サブコマンドと update 成功末尾) だけで、通常起動・managed 起動・裏の更新確認に経路はない。
- D2 resolver を汎用化して新層を作っていない (新規ファイル 0、`release.ts` / `download.ts` / `openspec-artifact.ts` の層内変更)。spirits 自身の呼び出しは `minAgeSeconds` 非指定で年齢門なし (`release.ts:170`)。
- D3 same-release `SHA256SUMS` の該当 entry を先に読み、entry が無ければ archive を取得しない (`download.ts:88-95`)。staging は配置先と同じディレクトリに作る (`openspec-artifact.ts:176`)。
- D4 自動は best-effort・手動は非ゼロ、置換対象は実行可能通常ファイルのみ。両経路のゲートが揃っている。
- D5 削除した固定値は 2 つだけ、`OPENSPEC_MIN_VERSION` / `OPENSPEC_TELEMETRY` は保持、Purpose は main spec 直接更新で delta には書かない。design と実装の矛盾は検出せず。
- 参考 (問題ではない): spec の「実行中の起動役の `--help` に表示がある」条件は実行時の自己検査ではなく構成的成立 (`bootstrap.ts:306-311` のコメントどおり、同じ標識を助けるバイナリだけが配線をコンパイルする)。標識が help から消えれば `test/managed-pi-bootstrap.test.ts:400` が落ち、installer 側の文字列は `scripts/install.test.sh:883` が固定しているので、構成の崩れは検査で捕まる。

**Code Pattern Consistency**: 一致。固定値は `constants.ts` に集約し `docs/architecture/fixed-value-constants.md` に Layer 2 の契約語として記録、`releaseArtifactUrl` → `releaseAssetUrl` の改名は全呼び出し側 (`update/run.ts`、`managed-pi/release-assets.ts`) で追従済みで旧名の残骸は 0 件、新層・新 dependency はなし、テストは fake host / fixture fetch の既存流儀に従っている。`bun run check` と `test-clean-env.sh check` が 0 件。

### Issues

**CRITICAL**: なし。

**WARNING**: なし。

**SUGGESTION**

1. 移行経路の証跡が今回の検証では再実行されていない。scenario 非対応旧版からの初回更新では取得しない の実証は `scripts/self-update-smoke.sh:392-401,425-438` (要求 0 件・既存 CLI 不変、続く更新での取得・選択版への置換) で、記録 `/tmp/smoke.out` (2026-12-22T08:52Z、`OpenSpec kept across the first update … 0 requests, file unchanged` / `OpenSpec fetched on the second update` / `smoke passed`) に残る。この記録は現在の実装ファイル (最終更新 08:52:22 以前) より後で整合するが、今回の run では再走させていない (実 `spirits-v0.9.14` バイナリと新ビルドが必要。旧バイナリは `/tmp/old-0914/spirits` に残存、新ビルドは消えている)。推奨: リリース前に `sh scripts/self-update-smoke.sh /tmp/old-0914/spirits <new-binary> <ver>` を再実行し、出力を `openspec/changes/bundle-latest-openspec/evidence/` に保存する。
2. scenario 検証済み archive の展開・配置失敗でも既存 CLI を保持する の検証が 2 層に分散している。実展開失敗・実配置失敗は `test/openspec-artifact.test.ts` (`bytes that match their digest but do not extract leave the existing file`、`a verified archive that cannot be moved onto the install path changes nothing`)、インストーラ側の継続 (終了コード 0・警告・本体と managed を触らない) は `scripts/install.test.sh` の fake launcher 非ゼロ終了で、どちらも spec 上 1 つの scenario を指す。挙動の保証は成立しているので実装変更は不要。推奨: `scripts/install.test.sh` の該当検査コメントに、実展開・配置失敗は `test/openspec-artifact.test.ts` 側であることを 1 行残す。
3. MODIFIED 後段フェーズ機能への非依存 の scenario 後段機能の非参照 / 登録内容に依存しない起動 を点検する自動化がない。`test/harness-isolation.test.ts` は `src/` 配下だけを対象にし、起動役エントリ `packages/spirits/bin/bootstrap.ts` と `scripts/install.sh` は見ない (本次元では grep で参照 0 件を確認済み。本 change 以前からの欠落)。推奨: 起動役エントリとインストーラの import・文字列を `LATER_PHASE_PATTERN` で点検する検査を `test/harness-isolation.test.ts` に足す。

### 参考 (検証判定外)

- 変更はすべて未コミット (`git status` で 17 ファイル modified、`openspec/changes/bundle-latest-openspec/` は untracked)。archive 前に承認済みコミットが必要 (このリポジトリの規則では自己コミットしない)。
- `openspec/specs/binary-distribution/spec.md` の旧要求 (REMOVED 対象と MODIFIED 前の本文) がまだ main spec に残っているのは正常な状態で、archive / sync で delta が適用される。

### Final Assessment

No critical issues or warnings. 3 suggestion(s) to consider. Ready for archive (with noted improvements).

- CRITICAL 0 件 (タスク 9/9 完了、ADDED/MODIFIED 9 要求すべて実装確認、REMOVED 1 要求は main spec の基準挙動を検索して削除を確認)
- WARNING 0 件 (scenario カバレッジで未カバー 0 件、design D1–D5 に矛盾なし)
- SUGGESTION 3 件のうち 1 件は証跡の再実行 (リリース前)、2 件は検査の補充で、archive の妨げにはならない