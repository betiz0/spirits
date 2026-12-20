## Deep Verification Report: bundle-bun-in-managed-set

- Verification target: afab55fda..afab55fda (uncommitted changes: yes)
- Test command: `bash scripts/test-clean-env.sh test` (runs `cd packages/spirits && bun test` with every `PI_*`/`SPIRITS_*` variable scrubbed)
- strict validation: `openspec validate bundle-bun-in-managed-set --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/bundle-bun-in-managed-set/verify1.md`
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2565 / failure 0 |
| convention check | success (in-suite: `architecture-conventions.test.ts` 7 pass, decision method of the registry's `must` conventions) / failure 0 |
| unverified | None |
| requirements | as intended 3 / of 4 |
| scenarios | behaviour confirmed 12 / of 13, tests substantive 12 / of 13 |
| out-of-spec changes | behaviour changed 0 / none 0 (the compat-runner change is tied to D8; see W-1) |
| seams | added 7 (with Decision 7 / without 0), price unrealized 0 |
| duplication | new duplication 1 (the cell-Bun environment name, registered in `docs/architecture/fixed-value-constants.md`) |
| tasks | completed 17 / of 17 |

Evidence for the fixed values: I downloaded `https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.5.0.tgz` (80,756,368 bytes), computed `sha256 = ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` (equals `PINNED_PI.bunArtifactSha256`) and `sha512` base64 `D42dKQKqEJGGJ7ECSHkF8BV2M/nTP6ZJPr1p1ph3LHo79R4WPicLRDewd9O7yLRnExExNmr033YebWE8INHAPg==` (equals the registry `dist.integrity`); the tarball contains `package/bin/bun` (mode 0755). `bun run check` (repo root) exited 0.

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | manifest の `bun` member と `LegacyManagedManifest` / `StoredManagedManifest` / `InstallableManifest` | boundary (schema) | `packages/spirits/src/managed-pi/manifest.ts:55` | D1 | None | None |
| N-2 | `parseStoredManagedManifest` / `requireCurrentStoredManifest` (形状判別) | abstract type / interface | `packages/spirits/src/managed-pi/manifest.ts:182`, `:252` | D10 | None | W-1 |
| N-3 | `managedBunPath` と `<set>/bun` | boundary (layout) | `packages/spirits/src/managed-pi/layout.ts:74` | D3 | None | None |
| N-4 | npm registry を新しい取得元にする | external dependency | `packages/spirits/src/managed-pi/manifest.ts:101` | D4 | None | None |
| N-5 | `SPIRITS_TSREPL_CELL_BUN` の層間複製 (読み側/書き側) | extension point (environment) | `packages/spirits/src/repl/protocol.ts:50`, `packages/spirits/src/managed-pi/environment.ts:35` | D6 | ARCH-REPL, ARCH-SPIRITS-LAYER | None |
| N-6 | `ManagedInstalledState.bunSha256` / `VerifiedManagedSet.bunExecutable` | boundary (state / verified set) | `packages/spirits/src/managed-pi/verify.ts:51`, `:71` | D3, D5 | None | None |
| N-7 | `ManagedEnvOptions.cellBunPath` / `SpawnManagedSetOptions.bunExecutable` | interface | `packages/spirits/src/managed-pi/environment.ts:68`, `packages/spirits/src/managed-pi/launch.ts:154` | D5 | None | None |

### Findings

#### CRITICAL
- **[C-1] 既定経路が旧形式 set を再導入せず、delta シナリオ 「旧形式の保存済み manifest の再導入」 が未実装**
  - Location: `packages/spirits/src/managed-pi/default-route.ts:152` (`requireCurrentSet`)
  - Evidence: delta spec `specs/managed-pi/spec.md` の ADDED 要求 「managed 一式の Bun の起動時の検証」 のシナリオ 「旧形式の保存済み manifest の再導入」 は THEN 「起動中バイナリのリリースから manifest を取得・検証して再導入し、`<set>/bun` が配置される」を求める。`requireCurrentSet` は `setId !== undefined` のとき `verifyManagedSet()` を通すだけ (`default-route.ts:173`) で、`setId === undefined` の分岐 (`:157`) だけが `installManagedSetFromRelease` を走らせる。旧形式 set は `installed.json` に `bunSha256` が無く `verifyManagedSet()` が通る (`verify.ts:190`) ため、そのまま `spawnManagedSet()` へ進む。実測 (fixture で導入 → `stripBunFromInstalledSet` → `runDefaultManagedStartup`): `{ exitCode: 0, launched: true }`、保存 manifest に `bun` なし、`<set>/bun` なし、`/bun.tgz` 要求は初回導入の 1 本のみで再取得なし。design D10 の第 3 項 「`requireCurrentSet()` は旧形式 set を未導入と同じ扱いにし…再導入する」 と `docs/spirits-managed-pi.md:62` の記述もこの挙動を前提にしている。task 1.2 の「既定経路がそれを未導入と同じ扱いにできるようにする (D10)」が `[x]` になっているが実現していない。
  - Unmet condition: 旧形式 set で既定経路を起動したときに、リリースの再解決と再導入によって `<set>/bun` が配置されること。
  - Fix target: Implementation
  - Recommendation: `requireCurrentSet` (`default-route.ts:152`) で `loadManagedManifest(managedManifestPath(options.root, setId))` を読み、`shape === "legacy"` なら `setId === undefined` の分岐 (`releaseTagForVersion(options.version)` で再解決して `installManagedSetFromRelease`) と同じ経路に落とし、再検証した set を返す。隔離経路 `launchManagedPi()` と `scripts/self-update-smoke.sh` は D10 のとおり再導入しない。`managed-pi-default-route.test.ts` に「導入 → `stripBunFromInstalledSet` → 既定経路起動 → `<set>/bun` が存在し `installed.json` に `bunSha256` が復活し、`fixture.requests` の `/bun.tgz` が 2 本になる」ケースを足す (rule 1, rule 3)。

#### WARNING
- **[W-1] 互換ランナーが旧形式 manifest を拒否する (design D8 とのずれ)。fixture staging は `cp` が形状判定より先に走り raw ENOENT になる**
  - Location: `scripts/managed-pi-compat/official.ts:153`, `scripts/managed-pi-compat/fixture-bundle.ts:71`, `:76`
  - Evidence: design D8 は 「The runner's manifest read stays on `manifest.pi`」 とし、公式モードは managed install を走らせないので Bun は不要と書く。実装は `requireCurrentStoredManifest()` で `bun`  member を持たない保存 manifest を拒否する。`fixture-bundle.ts` では `cp(managedBunPath(...))` (71 行) が `requireCurrentStoredManifest()` (76 行) より先に走るため、`bunSha256` を記録しない旧形式 set を渡すと、 manifest の shape 判定より先に raw な ENOENT になる。提案の What Changes と design D8 は fixture staging に `<set>/bun` をコピーすることしか書いておらず、公式モードの読みを厳しくする変更はどの要求にも紐付かない。影響は互換ランナーの `--bundle` 単独 ( manifest を `--artifact-root` から読む) 経路と fixture 経路に限定される (CI の `--inputs dist` 経路は current manifest を読むため通る)。
  - Fix target: Implementation
  - Recommendation: D8 に従い、公式モードは `stored.manifest` をそのまま使い (legacy を拒否せず)、fixture staging は shape を先に判定して legacy なら `cp` をスキップする。または「この変更を測る set を要求する」挙動を D8 に明記する (rule 2)。

- **[W-2] シナリオ 「Bun の欠落時の起動拒否」 を起動経路で見るテストが無い**
  - Location: `packages/spirits/test/managed-pi-install.test.ts:80` (既存の `verifyManagedSet` 検査のみ)
  - Evidence: `verifyManagedSet` が `"managed Bun executable"` で reject することは検査されているが、THEN の 「Pi は起動せず、`spirits managed-pi repair` を含む復旧手順が表示され、終了コードは非ゼロ」 は起動経路の組み立て (`default-route.ts:228` → `defaultManagedFailureMessage()` → `managedRepairHint()`) に依存し、これを駆動するテストが無い。隔離経路 (`launch.ts:131` の `managedSetFailureMessage()`) は `spirits managed-pi install` しか命令として出さない。
  - Fix target: Implementation
  - Recommendation: `managed-pi-default-route.test.ts` に、`<set>/bun` を削除して既定経路を起動し、exit 1・Pi 未起動・`spirits managed-pi repair` を含む message を確認するケースを足す。

- **[W-3] 一式の layout _doc が `bun.tgz` を載せていない**
  - Location: `docs/spirits-managed-pi.md:49`
  - Evidence: `installManagedSet` は `bun.tgz` を set 内に残す (fixture 導入後の `readdir` は `bun, bun.tgz, installed.json, manifest.json, pi, pi.tar.gz, spirits-extension.js`)。この変更で layout の block に `bun` を足したのに `bun.tgz` を足していない (既存の `pi.tar.gz` も similarly 欠落)。
  - Fix target: Documents only
  - Recommendation: block に `bun.tgz` を (可能なら `pi.tar.gz` も) 追加する。

#### SPEC
None.

#### SUGGESTION
- **[G-1] `parseManagedManifest()` のエラー文言が `bun` 欠落を 「must be an object」 としか言わない**
  - Location: `packages/spirits/src/managed-pi/manifest.ts:168`
  - Evidence: `parseStoredManagedManifest` の legacy 戻りを `parseManagedManifest` が `"Manifest field bun must be an object."` で拒否する。release manifest を手で書いた人が 「欠落」 と 「不正」 を切り分けにくい。
  - Fix target: Implementation
  - Recommendation: 欠落の場合に 「bun is required」 を明示する文言へ分ける。

### Findings Not Counted
- **[X-1] `openspec/config.yaml:7` の 「CI基準1.4.2」 が新しい基準版と矛盾する** (reference: WARNING / reason: Next candidates)
  - Location: `openspec/config.yaml:7`
  - Reason: A6 の対象リスト (`.github/workflows` の bun-version、README、`docs/spirits-design.md`、binary-distribution spec) に無く、config 編集は openspec スキルの管轄として意図的に残されている (apply-summary.md の leftover)。既是存 spec の約束にも触れないため、この変更の baseline 外。
- **[X-2] `assets` に `bun` と同じ名前の資産があると、検証対象の `<set>/bun` を_shadow_ できる** (reference: WARNING / reason: Rare composition)
  - Location: `packages/spirits/src/managed-pi/install.ts:189`, `packages/spirits/src/managed-pi/verify.ts:103`
  - Reason: 資産は Bun 配置より後に `join(tempDir, asset.name)` へ書き込まれ、`writeInstalledStateForSet` はその後の `<set>/bun` の digest を記録するため、`bun`  named 資産が Bundled runtime を置き換えても検証は一致する。`firstSupportedManifest()` は `assets: []` を返し release manifest は資産を持たないため、製品の通常経路では到達しない稀な構成。

### Unverified Items
なし。

### Intent Comparison
- traceable: manifest/install/verify/repair/layout は A1・A2、env/supervisor は A3・A4・A5、workflows/README/design/bun-gate は A6、互換ランナーの type 追従は A7 に紐付く。
- next candidate: `openspec/config.yaml:7` の基準版表記 (A6 の対象外、X-1)。
- out of scope: 該当なし (OpenSpec 同梱・起動役のスクリプト化・engines/@types/bun/bun.lock の変更は diff に無い)。
- Lines: 4 項目 (Anchor / In and Out of Scope / Completion Criteria / Open Questions) の本文行数は 28 行で、上限 60 行を超えない。

### Comparison with verify1
- verify1 の CRITICAL (旧形式 set の再導入が未実装) は独立に再現して採用した。verify1 が `bunTgzRequests: 1` と報告した再取得なしを、こちらも別実装の同一手順で確認した。
- verify1 WARNING 1 (起動拒否シナリオの起動経路テスト欠落) は採用し W-2 とした。
- verify1 WARNING 2 (fixture staging の `cp` が形状判定より先) は採用し W-1 に統合した。
- verify1 SUGGESTION 1 (design D8 に無い互換ランナー変更) は、既存に無かった入力 (旧形式 manifest) を拒否する挙動変更だと確認できたため、SUGGESTION から WARNING (W-1) に上げた。
- verify1 SUGGESTION 2 (`openspec/config.yaml`) は X-1、SUGGESTION 3 (エラー文言) は G-1 とした。
- こちらで追加した W-3 (`bun.tgz` の layout 記載欠落) は、verify1 が doc の列挙成员のみを見ていたため取りこぼしたもの。実導入の `readdir` で確認した。

### Next Steps
- FAIL: 修正指示の項目だけを apply で直し、reverification mode で再実行する。

### Fix Instructions
~~~text
/skill:openspec-apply-change bundle-bun-in-managed-set
Of the deep verification findings, fix only the items below. Do not make any fix, refactor, or test addition not listed below. Do not change intent.md.

## Fix implementation
- [C-1] `packages/spirits/src/managed-pi/default-route.ts:152` (`requireCurrentSet`): a set whose stored manifest has no `bun` member verifies as legacy and the default route spawns without reinstalling, so the delta scenario 「旧形式の保存済み manifest の再導入」 is unmet. Read the stored manifest (`loadManagedManifest(managedManifestPath(options.root, setId))`) in `requireCurrentSet` and, when its shape is `legacy`, take the same branch as `setId === undefined` (re-resolve `releaseTagForVersion(options.version)` and reinstall) so `<set>/bun` is placed and `installed.json` records `bunSha256`; leave `launchManagedPi()` and the self-update smoke path unchanged. Add a case in `packages/spirits/test/managed-pi-default-route.test.ts`: install, `stripBunFromInstalledSet`, run the default route, then assert `<set>/bun` exists, `installed.json` has `bunSha256`, and `fixture.requests` gained a second `/bun.tgz`. (rule 1, rule 3)

## Fix documents
- [W-3] `docs/spirits-managed-pi.md:49`: the set layout block lists `bun` but not `bun.tgz`, which `installManagedSet` leaves in the set (fixture install `readdir` returns `bun, bun.tgz, installed.json, manifest.json, pi, pi.tar.gz, spirits-extension.js`). Add `bun.tgz` to the block (and `pi.tar.gz` if the block is meant to be exhaustive).

## Not Fixing
- Next candidates: X-1, X-2
- Behavior-changing WARNINGs: W-1, W-2
- SUGGESTION: G-1

## When done
- Run `openspec validate bundle-bun-in-managed-set --strict` and `cd packages/spirits && bun test`, and report per item the files changed and the result.
- Do not run git operations, openspec archive, or openspec sync.
~~~
