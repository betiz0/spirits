# Tasks

## 1. 固定値と manifest

- [x] 1.1 `PINNED_PI` (`packages/spirits/src/constants.ts`) に Bun の版・npm パッケージ名 (`@oven/bun-linux-x64`)・SHA256 (npm が公開する `integrity` と照合した値) を足し、npm registry の origin から artifact URL (`https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-<version>.tgz`) を作る。検証: `cd packages/spirits && bun test test/managed-pi-manifest.test.ts` が、`PINNED_PI` の Bun の版と SHA256 を npm registry の `@oven/bun-linux-x64` メタデータ (`dist.tarball` と `dist.integrity`) から独立に書き起こした期待値と照合するケースで pass する。
- [x] 1.2 `ManagedManifest` の型と `parseManagedManifest()` (`packages/spirits/src/managed-pi/manifest.ts`) に `bun` を必須 member として足す (release manifest は `bun` 必須)。加えて、保存済み manifest を読む `loadManagedManifest()` は `bun` を欠く旧形式を legacy として返せるようにし、既定経路がそれを未導入と同じ扱いにできるようにする (D10)。`repair` は保存済み manifest をそのまま再導入する現行契約を変えない (リリースの再解決は既定経路だけ)。検証: `bun test test/managed-pi-manifest.test.ts` が、`bun` を欠く release manifest を `ManagedManifestError` で拒否し、legacy の保存済み manifest を検出するケースで pass する。
- [x] 1.3 `firstSupportedManifest()` が `bun` member を含む manifest を返すようにし、`scripts/build-managed-pi-inputs.ts` が書く manifest にも `bun` が載ることを確認する。検証: `bun test test/managed-pi-build-inputs.test.ts` と `test/managed-pi-manifest.test.ts` が、ビルドした manifest と `firstSupportedManifest()` の `bun.version`・`bun.artifact.sha256` が `PINNED_PI` と一致することを確認するケースで pass する (1.1 から移した検証)。

## 2. 導入・検証・repair

- [x] 2.1 `layout.ts` (`packages/spirits/src/managed-pi/layout.ts`) に `managedBunPath(root, setId)` を足し、`<set>/bun` を返す。検証: `bun test test/managed-pi-layout.test.ts` がそのパスを確認するケースで pass する。
- [x] 2.2 `install.ts` が npm の Bun `.tgz` を取得して SHA256 を照合し、既存の `extractTarGz()` で展開して `package/bin/bun` を `<set>/bun` に配置し、既存の host 実行ファイルと同じく `chmod 0o755` を適用する (npm tarball 内の mode は未確認なので展開後の mode に依存しない)。取得と照合は既存の `downloadManagedArtifact()` (`artifact.ts`) を使う。検証: `bun test test/managed-pi-install.test.ts` が、fixture のローカル `.tgz` (`test/managed-pi-fixtures.ts` と `test/managed-pi-release-fixtures.ts` が `package/bin/bun` を `tar -czf` して生成) から `<set>/bun` が作られ、その実行ビットが確認され、導入済み一式に対し SHA256 を変更した再導入で非ゼロ終了・既存 `<set>/bun` 不変・`current` 不変を確認するケース、そして既存の導入・更新・repair テストが実 registry へ接続しないケースで pass する。
- [x] 2.3 `installed.json` (`verify.ts` の `ManagedInstalledState`) に `bunSha256` を足し、`writeInstalledStateForSet()` が書き、`verifyManagedSet()` が `<set>/bun` の digest と照合し、`bunSha256` を欠く旧形式の state は Bun の照合をスキップする (D10)。検証: `bun test test/managed-pi-install.test.ts` と `test/managed-pi-repair.test.ts` が、`bunSha256` を記録する set の `<set>/bun` の欠落・改変を検出するケース、`bunSha256` を欠く旧形式の set が `verifyManagedSet()` を通り `launchManagedPi()` が Pi を spawn して Bun を取得しないケース、`scripts/managed-pi-compat/fixture-bundle.ts` が導入済み `<set>/bun` を staged set へコピーし `verifyManagedSet()` が通るケースで pass する。
- [x] 2.4 `repair.ts` が同じ manifest から Bun を含めて再導入することを確認する。検証: `bun test test/managed-pi-repair.test.ts` が、Bun を欠いた set を repair すると `<set>/bun` が戻り、repair 後の set が `verifyManagedSet()` を通るケースで pass する。

## 3. 子の実行に使う Bun

- [x] 3.1 `computeManagedEnv()` (`packages/spirits/src/managed-pi/environment.ts`) が cell Bun の環境変数を持ち、`spawnManagedSet()` (`launch.ts`) が `bunSha256` を記録する set では `<set>/bun` を渡しかつ旧形式の set では何も渡さない (D10)。`test/managed-pi-repair.test.ts` に、repair の後に子環境の変数が `<set>/bun` を指すケースを足す。検証: `bun test test/managed-pi-env.test.ts` が、managed の子環境にその変数が入るケースと、旧形式の set の子環境にはその変数が入らないケースで pass し、`bun test test/managed-pi-repair.test.ts` が、repair の後に子環境の変数が `<set>/bun` を指すケースで pass する。
- [x] 3.2 `spawnChildProcess()` (`packages/spirits/src/repl/supervisor.ts`) が、その環境変数が設定されていれば子実行ファイルに使い、未設定か空文字なら `process.execPath` を使う。子実行ファイルの選び方を 1 つの純関数に切り出し、引数と標準入力の本体受け渡しは変えない。検証: managed 経路の実セルが `(await use("node:process")).execPath` を報告し、fixture の `<set>/bun` (実行中 Bun のコピー) に対してその値が `<set>/bun` に一致すること、非 managed および変数未設定の旧形式の set では親の `process.execPath` に一致すること、空文字の環境変数を未設定として扱うことを `test/supervisor.test.ts` と `test/child-entry.test.ts` で確認するケースで pass する。基準版 1.5.0 同一性は 1.1 の npm registry メタデータとの独立照合が担い、実 registry に触れないテストで `versions.bun` の `1.5.0` を照合しない。
- [x] 3.3 repl 層と managed-pi 層で環境変数の名前が一致することを検査し、その複製を `docs/architecture/fixed-value-constants.md` へ理由付きで 1 項目登録する (repl は `constants.ts` を import できない)。検証: `bun test test/managed-pi-env.test.ts` が、両層の定数が等しいことを確認するケースで pass し、`rg -n "^## cell Bun の環境変数名" docs/architecture/fixed-value-constants.md` が 1 件を返し、その節が層制約を理由として書く。

## 4. 基準版 1.5.0

- [x] 4.1 `.github/workflows/spirits-ci.yml` と `spirits-release.yml` の `bun-version` を `1.5.0` に変える。検証: `rg -n "bun-version" .github/workflows/` が `1.5.0` だけを返す。
- [x] 4.2 `README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`、`packages/spirits/README.md` の推奨版と出力例を `1.5.0` に変える。検証: `rg -n "1\.4\.2" README.md README.ja.md README.zh.md README.de-CH.md packages/spirits/README.md` が 0 件になる。
- [x] 4.3 `docs/spirits-design.md` のランタイムの行、開発 CI のベースライン、開発時ゲートの警告閾値を `1.5.0` に更新する。検証: `rg -n "推奨|ベースライン|警告" docs/spirits-design.md` が `1.5.0` を指す。
- [x] 4.4 `packages/spirits/bin/bun-gate.ts` の `RECOMMENDED_BUN_VERSION` を `1.5.0` にし、`packages/spirits/test/bun-gate.test.ts` を 1.5.0 未満の警告と 1.5.0 の通過に更新する。検証: `cd packages/spirits && bun test test/bun-gate.test.ts` が pass する。
- [x] 4.5 `docs/spirits-managed-pi.md` の manifest field 一覧・一式の layout・`repair` の記述を `bun` 込みへ更新する。検証: `rg -n "<set>/bun" docs/spirits-managed-pi.md` と `rg -n "bun.version" docs/spirits-managed-pi.md` がそれぞれ 1 件以上を返す。

## 5. 統合確認

- [x] 5.1 `bun run check` と `cd packages/spirits && bun test` が 0 fail になる。検証: 両コマンドの exit code が 0 である。
- [x] 5.2 自己更新・manifest・互換ランナーの既存テストが変更前と同じく pass することを確認する。検証: `cd packages/spirits && bun test test/managed-pi-manifest.test.ts test/managed-pi-install.test.ts test/managed-pi-repair.test.ts test/managed-pi-release-assets.test.ts test/managed-pi-compat-runner.test.ts` が 0 fail になる。加えて、`scripts/self-update-smoke.sh` を前リリースの実バイナリで実行し、更新直後の旧形式 set で再更新を挟まず `managed-pi -- --version` が 0 で起動すること (D10 の許容)、`--mode fixture --bundle` の run が Bun を含む staged set で通ること (D8) を確認する。
