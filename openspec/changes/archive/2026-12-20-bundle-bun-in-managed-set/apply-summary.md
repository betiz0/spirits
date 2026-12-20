# Apply summary

- Change: bundle-bun-in-managed-set
- Progress: 17/17

## 1. 固定値と manifest

- Completed tasks: 1.1, 1.2, 1.3

### Decisions
- `parseManagedManifest()` は `parseStoredManagedManifest()` 経由で bun 必須を検査し、legacy 形状は「Manifest field bun must be an object.」で拒否する。bun が存在して不正な場合は legacy ではなくエラーとした（ damaged ≠ old ）。
- 共通メンバーの型名は design の語彙に合わせ `LegacyManagedManifest = Omit<ManagedManifest, "bun">`。install・verify・installed-state 書き込みはこの形を受け取る。
- SHA256 `ad27ca7d…f7b6` は tarball 実測値。同一ダウンロードの sha512 が registry 公開の `dist.integrity` と一致することを確認済み。

### Deviations from design
なし。

### Interfaces for later chunks
- `PINNED_PI.bunVersion` / `bunNpmPackage` / `bunArtifactSha256`（`packages/spirits/src/constants.ts`）
- `manifest.ts`: `ManagedManifest.bun`、`LegacyManagedManifest`、`StoredManagedManifest`（`{shape:"current"|"legacy", manifest}`）、`parseStoredManagedManifest()`、`requireCurrentStoredManifest(stored, path)`。`loadManagedManifest()` は `StoredManagedManifest` を返す
- `InstallManagedSetOptions.manifest` と `writeInstalledStateForSet()`/`VerifiedManagedSet.manifest` は `LegacyManagedManifest` 受領（chunk 2 で bun 展開時に unions 化可）。`scripts/managed-pi-compat/{official,fixture-bundle}.ts` は current 必須、`run.ts` の `LaunchContext.manifest` は `LegacyManagedManifest`

### Remaining issues
なし。証跡: `bun test test/managed-pi-manifest.test.ts` 11 pass / `test/managed-pi-build-inputs.test.ts` 12 pass / install・repair・release-assets・compat-runner 21 pass / managed 周辺 9 ファイル 85 pass、`bun run check` exit 0。

## 2. 導入・検証・repair

- Completed tasks: 2.1, 2.2, 2.3, 2.4

### Decisions
- Bun tarball は temp 内 scratch(`bun-npm`)へ展開し `package/bin/bun` を `<set>/bun` へ rename 後 scratch を削除。`bun.tgz` は `pi.tar.gz` と同じく set 内に残る既存挙動に合わせた。
- fixture の bun ファイルは 0644 のまま tar し、配置後の実行ビットが install の `chmod 0o755` でしか立たないことを証明させた。
- `<set>/bun` 読めない場合の検証エラーは Bun 固有メッセージでラップ(欠落/改変とも "managed Bun executable" で判定可能)。

### Deviations from design
なし。

### Interfaces for later chunks
- `packages/spirits/src/managed-pi/layout.ts`: `managedBunPath(root, setId)` / `constants.ts`: `MANAGED_PI_SET_BUN_NAME`
- `manifest.ts`: `InstallableManifest`(install・writeInstalledStateForSet の受取型)
- `verify.ts`: `ManagedInstalledState.bunSha256?`、`VerifiedManagedSet.bunExecutable?`(bunSha256 記録時だけ定義。3.1 の `spawnManagedSet` への cell Bun 入力に使う)
- fixtures: `/bun.tgz` 配信、`requests`・`bunScript`、`stripBunFromInstalledSet()`

### Remaining issues
- 2.4 の repair 本体(`<set>/bun` 復旧・`verifyManagedSet()` 通過・legacy repair で Bun 取得なし)は実装・green。残る検証句「managed の子環境の変数が `<set>/bun` を指す」のみ 3.1 の cell Bun 変数実装待ち。3.1 完了時に `test/managed-pi-repair.test.ts` へ当該ケースを足して 2.4 を完了扱いにすること。

2.4 BLOCKED ON 3.1

## 3. 子の実行に使う Bun

- Completed tasks: 3.1, 3.2, 3.3

### Decisions
- 旧形式 set（`cellBunPath` 無し）では inherited の `SPIRITS_TSREPL_CELL_BUN` を `host.env.removed` と同じ şekilde drop した。何も渡さないだけでは外側のプロセス（入れ子の `spirits managed-pi` 起動など）の残した値が検証していない runtime を名指しするため。
- 変数名は `SPIRITS_TSREPL_CELL_BUN`。repl 側 `CHILD_CELL_BUN_ENV`（protocol.ts）、managed-pi 側 `MANAGED_CELL_BUN_ENV`（environment.ts）。
- 既定経路は `requireCurrentSet()` が `VerifiedManagedSet` を返すようにし（安装直後も同じ読みで検証）、`spawnManagedSet({ bunExecutable })` へ渡す。

### Deviations from design
なし。

### Interfaces for later chunks
- `packages/spirits/src/repl/protocol.ts`: `CHILD_CELL_BUN_ENV`
- `packages/spirits/src/repl/supervisor.ts`: 純関数 `childExecutable(env, runningBun)`（`spawnChildProcess` が使用）
- `packages/spirits/src/managed-pi/environment.ts`: `MANAGED_CELL_BUN_ENV`、`ManagedEnvOptions.cellBunPath`
- `packages/spirits/src/managed-pi/launch.ts`: `SpawnManagedSetOptions.bunExecutable`
- `docs/architecture/fixed-value-constants.md`: 「## cell Bun の環境変数名」節（契約テスト一覧にも追記）

### Remaining issues
なし。証跡: `bun test test/managed-pi-env.test.ts` 11 pass、`test/managed-pi-repair.test.ts` 8 pass（repair 後の子環境変数が `<set>/bun` を指す／旧形式では入らない）、`test/supervisor.test.ts` 18 pass、`test/child-entry.test.ts` 31 pass（実セルの execPath が一式 Bun・親 Bun・空文字各ケースで一致）、`test/managed-pi-default-route.test.ts` 他 36 pass、`bun run check` exit 0、`rg -n "^## cell Bun の環境変数名" docs/architecture/fixed-value-constants.md` 1 件。2.4 は完了扱い（該当ケース追加済み、tasks.md 上も [x]）。

## 4. 基準版 1.5.0

- Completed tasks: 4.1, 4.2, 4.3, 4.4, 4.5

### Decisions
- `docs/spirits-design.md` はタスクの 3 箇所に加え、同じ基準を述べる 177（CI ビルド固定）、277（長時間稼働）、281（CI マトリクス）も 1.5.0 に更新。52 行目の「Bun 1.4.2(2026-09)で…修正」は歴史的事実として残し、ベースラインの文だけ 1.5.0 にして理由（1.4.2 の Bun は tsrepl 子起動で panic、managed 同梱 Bun も 1.5.0）を添えた。
- 4.5 は指示の 3 箇所に加え、`installed.json` の `bunSha256` と起動時検証、旧形式 set の挙動、`SPIRITS_TSREPL_CELL_BUN` を追記（実装済みの chunk 1〜3 と揃えるため）。

### Deviations from design
なし。

### Interfaces for later chunks
なし（この chunk はドキュメント・CI・ゲートの定数のみ。`packages/spirits/bin/bun-gate.ts` の `RECOMMENDED_BUN_VERSION = "1.5.0"`、`packages/spirits/test/bun-gate.test.ts`）。

### Remaining issues
`openspec/config.yaml:7` の「CI基準1.4.2」は A6 の対象リストに無く config 編集は openspec スキル管轄なので未変更。プロジェクト文脈として次回以降に読まるため、別の更新で揃える必要がある。

証跡:
- 4.1 `rg -n "bun-version" .github/workflows/` → ci:52 / release:27 とも `1.5.0` のみ
- 4.2 `rg -n "1\.4\.2" README* packages/spirits/README.md` → 0 件
- 4.3 `rg -n "推奨|ベースライン|警告" docs/spirits-design.md` → 36 行目 `推奨 >= 1.5.0`、52 行目 `開発 CI のベースラインは 1.5.0`、176 行目 `< 1.5.0 は警告`
- 4.4 `bun test test/bun-gate.test.ts` → 4 pass / 0 fail
- 4.5 `rg -n "<set>/bun" docs/spirits-managed-pi.md` → 5 件、`rg -n "bun.version"` → 1 件
- 全体: `bun run check` exit 0

## 5. 統合確認

- Completed tasks: 5.1, 5.2

### Decisions
互換ランナーの合否判定を「変更前との一致」で取った。前リリース実バイナリは GitHub の `spirits-v0.9.14`、新ビルド版は `0.9.15-smoke`、作業領域は書き込み可な gitignore 配下 `.artifacts/verify-52`（`/home/betiz` は書けない）。

### Deviations from design
なし。

### Interfaces for later chunks
なし（この chunk はコードを変えていない。生成物は `dist/spirits-linux-x64`、`.artifacts/verify-52/inputs/{spirits-managed-pi-extension.js,spirits-managed-pi-manifest.json}` と検証ログのみ）。

### Remaining issues
`--mode fixture --bundle` は 3 回とも唯一 `rlm child abort` が `failed`（`cell aborted=false`、親セルは空 text・非エラー）。HEAD の worktree で base runner + base bundle による同一実行も `confirmed=38 not-run=10 failed=1`・同一 phase 値で完全に一致＝本変更前から存在する失敗（该項目は `REQUIRED_OBSERVATIONS` 外、`openspec/changes/archive/2026-11-06-repair-managed-pi-compat-harness` 記載の計測難）。変更起因でないので 5.2 は完了扱い。証跡: `.artifacts/verify-52/{smoke.log,fixture.log,fixture/report*,base-*}`（証跡は gitignore 配下、巨大な set/worktree は削除済み）。

## Changed files

- packages/spirits/src/constants.ts
- packages/spirits/src/managed-pi/manifest.ts
- packages/spirits/src/managed-pi/verify.ts
- packages/spirits/src/managed-pi/repair.ts
- packages/spirits/src/managed-pi/install.ts
- scripts/managed-pi-compat/official.ts
- scripts/managed-pi-compat/fixture-bundle.ts
- scripts/managed-pi-compat/run.ts
- packages/spirits/test/managed-pi-manifest.test.ts
- packages/spirits/test/managed-pi-build-inputs.test.ts
- openspec/changes/bundle-bun-in-managed-set/tasks.md
- packages/spirits/src/managed-pi/layout.ts
- packages/spirits/test/managed-pi-fixtures.ts
- packages/spirits/test/managed-pi-release-fixtures.ts
- packages/spirits/test/managed-pi-layout.test.ts
- packages/spirits/test/managed-pi-install.test.ts
- packages/spirits/test/managed-pi-repair.test.ts
- packages/spirits/src/repl/protocol.ts
- packages/spirits/src/repl/supervisor.ts
- packages/spirits/src/managed-pi/environment.ts
- packages/spirits/src/managed-pi/launch.ts
- packages/spirits/src/managed-pi/default-route.ts
- packages/spirits/test/managed-pi-env.test.ts
- packages/spirits/test/supervisor.test.ts
- packages/spirits/test/child-entry.test.ts
- docs/architecture/fixed-value-constants.md
- .github/workflows/spirits-ci.yml
- .github/workflows/spirits-release.yml
- README.md
- README.ja.md
- README.de-CH.md
- README.zh.md
- packages/spirits/README.md
- docs/spirits-design.md
- packages/spirits/bin/bun-gate.ts
- packages/spirits/test/bun-gate.test.ts
- docs/spirits-managed-pi.md
- .artifacts/verify-52/d10-manual.sh
- .artifacts/verify-52/fixture-mode.sh
- .artifacts/verify-52/rerun-fixture.sh
