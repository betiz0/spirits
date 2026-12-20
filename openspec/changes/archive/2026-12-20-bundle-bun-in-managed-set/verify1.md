## Verification Report: bundle-bun-in-managed-set

### Summary

| Dimension | Status |
|---|---|
| Completeness | 17/17 tasks done (progress.remaining=0)。ADDED 3 + MODIFIED 1 の 4 要求をすべて実装対応。うち 1 要求 (`managed 一式の Bun の起動時の検証`) はシナリオ 1 本が未実装 |
| Correctness | 4/4 要求をコードへマッピング。シナリオ 13 本中 12 本はテストで確認、1 本 (`旧形式の保存済み manifest の再導入`) は実装なし・テストなし |
| Coherence | design D1〜D9 は追従。D10 は「旧形式 set を起動できる」側のみ実装、既定経路の再導入側が未実装。コードパターンはプロジェクト慣習に沿う |

検証でスキップしたチェックはなし (タスク追跡・delta specs・design・実装 diff のすべてが読める状態)。

### 実行した検証コマンドと結果

| 検証 | 結果 |
|---|---|
| `openspec validate bundle-bun-in-managed-set --strict` | `Change 'bundle-bun-in-managed-set' is valid` |
| `bun run check` (repo root) | exit 0 |
| `cd packages/spirits && bun test` | 2565 pass / 0 fail、exit 0 |
| 1.1 / 1.3 の固定値の独立照合 | `curl https://registry.npmjs.org/@oven/bun-linux-x64/1.5.0` の `dist.tarball` = `https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.5.0.tgz`、実 tarball を落として `sha256sum` → `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6`。`PINNED_PI.bunArtifactSha256` (`packages/spirits/src/constants.ts:874`) と一致 |
| 4.1 `rg -n "bun-version" .github/workflows/` | `spirits-ci.yml:52` / `spirits-release.yml:27` とも `1.5.0` のみ |
| 4.2 `rg -n "1\.4\.2" README*.md packages/spirits/README.md` | 0 件 |
| 4.3 `rg -n "推奨\|ベースライン\|警告" docs/spirits-design.md` | 36 行 `推奨 >= 1.5.0`、52 行 `開発 CI のベースラインは 1.5.0`、176 行 `< 1.5.0 は警告` |
| 4.5 `rg -n "<set>/bun" / "bun.version" docs/spirits-managed-pi.md` | 19/37/60/62/109 行と 36 行に一致 |
| 3.3 `rg -n "^## cell Bun の環境変数名" docs/architecture/fixed-value-constants.md` | 1 件 (90 行)、層制約を理由として記載 |
| 5.2 の証跡 (`.artifacts/verify-52/`) | `smoke.log`: 前リリース実バイナリからの self-update smoke が `Self-update smoke passed: spirits 0.9.15-smoke (Bun 1.5.0)`。`fixture.log`: 導入済み `installed.json` に `bunSha256=323303f7…`、`<set>/bun --version` = `1.5.0`、`managed-pi -- --version` exit 0、`--mode fixture --bundle` は `confirmed=38 not-run=10 failed=1`。`.artifacts/base-run.log` (変更前 HEAD の runner + bundle) も同一の集計で、唯一の失敗 `rlm child abort` は本変更前の既存失敗 (ただし必須観測の 1 件として残る) |

### 要求別マッピング

| 要求 (delta) | 実装 | テスト |
|---|---|---|
| ADDED `managed 一式の Bun の取得と検証` (managed-pi) | `constants.ts:866-874` (`bunVersion`/`bunNpmPackage`/`bunArtifactSha256`)、`manifest.ts:110-118` (`pinnedBunArtifactUrl`)、`manifest.ts:229-241`/`308-312`、`install.ts:156-176` (取得→SHA256 照合→`extractTarGz`→`package/bin/bun` を `<set>/bun` へ `rename`→`chmod 0o755`) | `managed-pi-manifest.test.ts:44-101`、`managed-pi-install.test.ts:43-77`、`managed-pi-repair.test.ts:44-56`、`managed-pi-build-inputs.test.ts:132-153` |
| ADDED `managed 一式の Bun の起動時の検証` (managed-pi) | `verify.ts:44-52`/`99-105`/`145-151`/`187-205` (`bunSha256` 記録、ネットワーク無しで digest と実行ビットを照合、`bunSha256` 欠落時は照合スキップ) | `managed-pi-install.test.ts:80-115`、`managed-pi-manifest.test.ts:69-95`。**再導入シナリオのみ実装・テスト無し (CRITICAL 1)** |
| ADDED `managed 経路の tsrepl 子の Bun` (managed-pi) | `environment.ts:27-35`/`60-68`/`101`、`launch.ts:149-155`/`171-178`、`supervisor.ts:756-768` (`childExecutable`)、`supervisor.ts:779` | `managed-pi-env.test.ts:85-112`、`supervisor.test.ts:162-174`、`child-entry.test.ts:637-674`、`managed-pi-repair.test.ts:58-124` |
| MODIFIED `開発時の Bun バージョンゲート` (binary-distribution) | `bin/bun-gate.ts:13` (`RECOMMENDED_BUN_VERSION = "1.5.0"`、下限 1.4.0 は不変) | `bun-gate.test.ts:14-29` (1.4.9 で warn、1.5.0 で pass) |

REMOVED / RENAMED 要件は delta に無し。

### CRITICAL (archive 前に修正必須)

1. **ADDED 要求 `managed 一式の Bun の起動時の検証` のシナリオ `旧形式の保存済み manifest の再導入` が未実装**

   - 要求: 「WHEN `bun` を持たない保存済み manifest の set で既定経路を起動する / THEN 起動中バイナリのリリースから manifest を取得・検証して再導入し、`<set>/bun` が配置される」。proposal の What Changes と design D10 (`packages/spirits/src/managed-pi/default-route.ts` の注) も同じ挙動を前提にしている。
   - 実装: `packages/spirits/src/managed-pi/default-route.ts:152-176` の `requireCurrentSet()` は `setId` があれば `verifyManagedSet()` を通すだけ。旧形式 set は `installed.json` に `bunSha256` を持たないので検証が成功し (`packages/spirits/src/managed-pi/verify.ts:190`)、そのまま `spawnManagedSet()` へ進む。リリース再解決は `setId === undefined` の分岐 (`default-route.ts:155-167`) でしか起きない。
   - 実測 (一時的な検証専用テストで既定経路を駆動、`makeReleaseFixture` + `installManagedSet` + `stripBunFromInstalledSet` の後に `runDefaultManagedStartup`): `{ exitCode: 0, launched: true, out: ["No agent directory to back up yet; …"], bunExists: false, stateBunSha256: undefined, verifiedBunExecutable: undefined, bunTgzRequests: 1 }`。`bunTgzRequests: 1` は初回導入のもので、再導入による取得は起きていない。「Installing it from spirits-v0.1.0」も出ない。
   - 派生する不整合: `docs/spirits-managed-pi.md:62` は「既定経路の初回起動がその set を未導入として現行バイナリのリリースから manifest を取り直して再導入し、`<set>/bun` を配置する」と書いており、実装と文档が食い違う。tasks 1.2 の「既定経路がそれを未導入と同じ扱いにできるようにする (D10)」も `[x]` になっているが実現していない。
   - 推奨: `requireCurrentSet()` で、`compiled` の起動時に `verified.bunExecutable === undefined`(または保存 manifest の `shape === "legacy"`)を検出したら `setId` を無視して `installManagedSetFromRelease({ tag: releaseTagForVersion(options.version) })` を走らせ、再検証した set を返す。隔離経路 `launchManagedPi()` と `scripts/self-update-smoke.sh` は D10 のとおり再導入しないこと (`旧形式の set は Bun 無しで起動する` シナリオと smoke 証跡がこの挙動に依存している)。テストは `packages/spirits/test/managed-pi-default-route.test.ts` に「導入 → `stripBunFromInstalledSet` → 既定経路起動 → `<set>/bun` が存在し、`fixture.requests` の `/bun.tgz` が 2 本になり、`installed.json` の `bunSha256` が復活する」を追加する。

### WARNING (修正すべき)

1. **シナリオ `Bun の欠落時の起動拒否` を起動経路で見るテストが無い**

   `packages/spirits/test/managed-pi-install.test.ts:80-94` は `verifyManagedSet()` が `"managed Bun executable"` で reject することしか見ていない。THEN の「`spirits managed-pi repair` を含む復旧手順が表示され、終了コードは非ゼロ」は `default-route.ts:228` → `defaultManagedFailureMessage()` → `managedRepairHint()` (`verify.ts:248-250`) の組み立てに依存する。既定経路で `<set>/bun` を削除して exit 1 と `spirits managed-pi repair` を確認するテストを `managed-pi-default-route.test.ts` に追加する。なお隔離経路 (`launch.ts:131` の `managedSetFailureMessage()`) は `spirits managed-pi install` しか表示しないため、シナリオを隔離経路にも適用する読み方なら messages の文言を `repair` を含む形に寄せる判断が必要。

2. **`--mode fixture --artifact-root` が旧形式の artifact root で `ENOENT` になる**

   `scripts/managed-pi-compat/fixture-bundle.ts:69` の `cp(managedBunPath(...))` が `requireCurrentStoredManifest()` (76 行) より先に走る。`bunSha256` を記録しない旧形式 set を渡すと、親切な拒否メッセージ (`manifest.ts:252-258`) ではなく raw な ENOENT になる。`docs/spirits-managed-pi.md:322` の documented flow は manifest を先に読んでから `cp` する順序に直すか、`installed.json` に `bunSha256` が無いときは `cp` をスキップする。

### SUGGESTION

1. **design D8 に未記載の互換ランナー変更**: `scripts/managed-pi-compat/official.ts:153` と `fixture-bundle.ts:76` は `requireCurrentStoredManifest()` で旧形式 manifest を拒否する。design D8 は「ランナーの manifest 読みは `manifest.pi` のまま」としか書いていないので、design.md の D8 に「Bun 以前の manifest は測らない」を追記する (または official モードは導入を行わないので legacy 読みを許す)。
2. **`openspec/config.yaml:7` の「CI基準1.4.2」が新しい基準版と矛盾する**: apply-summary.md:86 で意図的な残しとして記録済みだが、この行は OpenSpec のプロジェクト文脈として毎 run に注入される。別の更新で `1.5.0` に揃える。
3. **`parseManagedManifest()` のエラー文言**: `packages/spirits/src/managed-pi/manifest.ts:168-171` は `bun` が**欠落**している場合にも `"Manifest field bun must be an object."` を返す。欠落には「`bun` は必須」を明示する別の文言にする (リリース manifest を手で書く人の切り分けが楽になる)。

### 参考 (問題なしと確認した点)

- 固定値の Discipline: `MANAGED_PI_SET_BUN_NAME` は `constants.ts:920`、URL 生成は `manifest.ts` のローカル定数 `NPM_REGISTRY_ORIGIN` に集約され、層間の複製 (環境変数名) だけが `docs/architecture/fixed-value-constants.md:90-99` に理由付きで登録され、一致は `managed-pi-env.test.ts:108-112` が検査する (D6 と一致)。
- D3/D7: `managedBunPath()` は `<set>/bun` を返し (`layout.ts:73-75`、テスト `managed-pi-layout.test.ts:49-51`)、set id は `pi-<version>` のまま。
- D5: 子の起動引数 `--no-env-file run -` と標準入力の本体受け渡しは不変で、`childExecutable()` は純関数として切り出され空文字を未設定として扱う (`supervisor.ts:764-768`)。
- D10 の「旧形式は Bun を取得せず起動できる」側は実装・テスト済み (`managed-pi-install.test.ts:96-115`、`managed-pi-repair.test.ts:58-88`)。`smoke.log` の旧形式 set での `managed-pi -- --version` exit 0 とも整合。
- テストは実 registry に触れない (`managed-pi-install.test.ts:56-66` が `registry.npmjs.org` へリクエストしないことを検査、fixture がローカル `/bun.tgz` を配信)。

### Final Assessment

1 件の CRITICAL があります (シナリオ `旧形式の保存済み manifest の再導入` が未実装・未テスト、文档と design D10 がその挙動を前提にしている)。archive 前に修正してください。WARNING 2 件、SUGGESTION 3 件。スキップしたチェックはありません。
