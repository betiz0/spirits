# Tasks

## 1. 固定値と manifest

- [x] 1.1 `PINNED_PI` (`packages/spirits/src/constants.ts`) から `artifactName` / `artifactSha256` / `bunArtifactSha256` / `overlayVersion` / `overlaySha256` を外し、`managedSetId()` (`pi-npm-${PINNED_PI.version}`) を足す。`firstSupportedManifest()` (`managed-pi/manifest.ts`) が Pi artifact と Bun artifact の `{ url, sha256 }`、overlay の `{ version, sha256 }` を引数に取るようにする。検証: `cd packages/spirits && bun test test/managed-pi-manifest.test.ts` が、`firstSupportedManifest()` の `pi.artifact`・`bun.artifact`・`overlay` が渡した値と一致し、`managedSetId()` が `pi-npm-<版>` であるケースで pass する。
- [x] 1.2 リリースアセット名の定数 `MANAGED_PI_PI_ASSET_NAME` (`pi-node-modules.tar.gz`)、`MANAGED_PI_BUN_ASSET_NAME` (`bun.tgz`)、`.sha256` の接尾辞、set に置く空の `bunfig.toml` の名前の定数を `constants.ts` に足す。検証: `bun test test/managed-pi-manifest.test.ts` と `bun test test/constants-steps.test.ts` が pass し、`rg -n "MANAGED_PI_PI_ASSET_NAME" packages/spirits/src/constants.ts` が 1 件を返す。

## 2. リリース工程の npm 組み立て

- [x] 2.1 npm 組み立てを `scripts/build-managed-pi-inputs.ts` に収める (独立スクリプトを足さない)。`PINNED_PI.version` の公式インストーラの `package.json` と `package-lock.json` を取得し、一時ディレクトリで `npm ci --ignore-scripts --omit=dev --include=optional` を走らせ、`pi/package.json`・`pi/pi`・`pi/node_modules/` を含む `pi-node-modules.tar.gz` を組み立てて SHA256 を標準出力に出す。検証: fixture の registry を指すテスト (`test/managed-pi-host-artifact.test.ts`) が、tar.gz に `pi/package.json`・`pi/pi`・`pi/node_modules/@earendil-works/pi-coding-agent/package.json` が入り、SHA256 が内容から計算されることを確認して pass する。
- [x] 2.2 `build-managed-pi-inputs.ts` が tar.gz と `.sha256` を生成し、内容を照合したうえで manifest に `pi.artifact.sha256`・`bun.artifact.sha256`・overlay の `{ version, sha256 }` を書く。検証: `bun test test/managed-pi-build-inputs.test.ts` が、書かれた manifest の `pi.artifact.sha256`・`bun.artifact.sha256`・`overlay.sha256` が BUILD の入力と一致するケースで pass する。
- [x] 2.3 `.github/workflows/spirits-release.yml` に npm 組み立てステップ (2.1) と `dist/pi-node-modules.tar.gz`・`dist/bun.tgz` の検証・リリース添付 (`.sha256` を含む) を追加する。検証: `rg -n "pi-node-modules|bun.tgz" .github/workflows/spirits-release.yml` が組み立て・検証・添付の各箇所以上で返す。

## 3. host descriptor と overlay

- [x] 3.1 `managed-pi/host.ts` の `packageDirName` を `packageDir` (set からの相対パス) に、`executableName` を `dist/bundle/cli.js` に変え、`launchCommand()` を descriptor に足す。`launchCommand()` は managed 起動・直接実行案内・互換ランナーで共通の prefix を返し、呼び出し側は固有の引数だけを追加する。検証: `bun test test/managed-pi-host.test.ts` が npm の package root と `cli.js` のパス、および `launchCommand()` の先頭が `bun` であることを確認するケースで pass する。
- [x] 3.2 `managed-pi/overlay.ts` と `environment.ts` が、overlay を npm の `package.json` に書き、`PI_PACKAGE_DIR` をその package root に固定する。検証: `bun test test/managed-pi-env.test.ts` が `PI_PACKAGE_DIR` が npm の package root であるケースで pass し、`bun test test/managed-pi-overlay.test.ts` が overlay の `piConfig.name` が `spirits` であるケースで pass する。

## 4. 導入・検証・repair

- [x] 4.1 `managed-pi/layout.ts` の `managedPiDir` / `managedPiExecutable` を npm の package root (`pi/node_modules/@earendil-works/pi-coding-agent`) と `dist/bundle/cli.js` に合わせ、`managedBunfigPath()` (`<set>/bunfig.toml`) を足す。検証: `bun test test/managed-pi-layout.test.ts` が両パスと `bunfig.toml` のパスを確認するケースで pass する。
- [x] 4.2 `managed-pi/install.ts` が npm の tar.gz を取得し、`.sha256` を manifest と照合してから `<set>/` に展開し、空の `bunfig.toml` を書く。`hostExecutablePath()` の展開後 `chmod 0o755` は `cli.js` に適用する。検証: `bun test test/managed-pi-install.test.ts` が、fixture の npm tar.gz から `<set>/pi/node_modules/.../cli.js` と `<set>/bunfig.toml` が作られ、SHA256 不一致の再導入で既存 set が不変のまま非ゼロになるケースで pass する。
- [x] 4.3 `managed-pi/verify.ts` の `piExecutableSha256` を `cli.js` の digest にし、起動時検証が `cli.js` の存在・digest・実行ビット、`bunfig.toml` の存在と内容、実行される npm ツリーの整合性、Bun の記録と照合を確認する。検証: `bun test test/managed-pi-install.test.ts` と `test/managed-pi-repair.test.ts` が、`cli.js` の欠落・改変、`bunfig.toml` の欠落・内容変更、npm ツリーの改変、Bun の記録の欠落を検出するケースで pass する。
- [x] 4.4 `repair` が同じ manifest から npm の tar.gz を含めて再導入することを確認する。検証: `bun test test/managed-pi-repair.test.ts` が、Pi を欠いた set の repair で `cli.js` が戻り `verifyManagedSet()` を通るケースで pass する。

## 5. 起動命令

- [x] 5.1 `managed-pi/launch.ts` の `spawnManagedSet()` が descriptor の `launchCommand()` を使い、`[bun, "--no-env-file", "--config=<set>/bunfig.toml", "run", <cli.js>, "-e", <bundle>, ...args]` で起動する。検証: `bun test test/managed-pi-launch.test.ts` が spawn に渡る command の先頭 5 項を一字一句で照合するケースで pass する。
- [x] 5.2 `--config` の `=` 形式と、`.env` と `preload` を指定した `bunfig.toml` のあるプロジェクトから managed 経路で起動し、双方の影響がないことを確認する。検証: `bun test test/managed-pi-launch.test.ts` が、`--config=<path>` が bun 1.5.0 で受け入れられ、`--no-env-file` で `.env` が読まれず、プロジェクトの `bunfig.toml` の `preload` が効かないことを確認するケースで pass する。

## 6. set id と移行

- [x] 6.1 `managedSetId()` を manifest 生成と既定経路・隔離経路の両方で使い、set id を `pi-npm-<版>` にする。検証: `bun test test/managed-pi-manifest.test.ts` と `test/managed-pi-layout.test.ts` が set id を確認するケースで pass する。
- [x] 6.2 `managed-pi/default-route.ts` の `requireCurrentSet()` が、current の set id が `managedSetId()` と異なるとき、または導入時の状態が Bun の digest を記録しないとき、未導入として同じリリースから manifest を取り直して導入する。隔離経路も同じ規則で移行する。未コンパイル実行は取得せず既存の導入案内を返す。検証: `bun test test/managed-pi-default-route.test.ts` が、コンパイル済みバイナリ版の set id を current にして既定経路と隔離経路を起動すると npm 版の set が導入されて起動し、取得回数と移行後の保存状態が期待どおりであるケースで pass する。
- [x] 6.3 隔離経路が、同じ id の set で検証を通らないものを起動せず、`spirits managed-pi repair` と既定経路を名指して非ゼロで終了することを確認する。検証: `bun test test/managed-pi-launch.test.ts` が、別 id の set と検証失敗する set で Pi が spawn されず理由が表示されるケースで pass する。

## 7. 互換ランナー

- [x] 7.1 `scripts/managed-pi-compat/official.ts` と `run.ts` の公式モードが、npm の tar.gz を展開し、`cli.js` を検証済み同梱 Bun (artifact root の `bun`) で起動し、npm のツリーと `cli.js` の SHA256 と Bun の版を来歴に記録する。同梱 Bun への fallback は廃止し、起動直前に Bun と Pi entry point を manifest と照合して不一致なら実行せず公式結果も生成しない。公式 artifact の digest は測定入力とは独立して確認した対象リリースまたは承認済みビルドの値と照合する。`run.ts`・`fit-gate-preconditions.ts`・`verify-report.ts`・`verify-report-exit.ts` の直接起動箇所は D3 の `launchCommand()` を再利用し、差し替えホスト経路は維持する。検証: `bun test test/managed-pi-compat-runner.test.ts` が、npm の tar.gz からの公式モードの起動 command と来歴、照合失敗時の非実行を確認するケースで pass する。
- [x] 7.2 `scripts/managed-pi-compat/fixture-bundle.ts` が npm の layout の staged set (`pi/node_modules` 全体・Bun・空設定ファイル) を作る。検証: `--mode fixture --bundle` の実行が npm の staged set で `verifyManagedSet()` を通る (`bun scripts/managed-pi-compat/run.ts --mode fixture --bundle <path> --artifact-root <dir>` の exit code 0)。

## 8. スモークと文書

- [x] 8.1 `scripts/self-update-smoke.sh` が npm の layout (`<set>/pi/pi` と `<set>/pi/node_modules/.../cli.js` と `<set>/bunfig.toml`) を検証し、npm の tar.gz と `.sha256` を配信する。前リリース実バイナリ (同一ソースで作った旧版風バイナリではない) を使い、その `update` が終了コード 0 になることを確認する。既存 smoke の成功条件 (update 0・版・managed 起動検証・`pi/pi` 実行ビット・一時ディレクトリなし) を維持する。検証: `sh scripts/self-update-smoke.sh <old-bin> <new-bin> <ver>` が exit 0 になる。
- [x] 8.2 `docs/spirits-managed-pi.md`、`docs/spirits-host-upgrade.md`、`docs/spirits-design.md`、`docs/spirits-default-launch.md`、`docs/architecture/fixed-value-constants.md`、`README.md` (4言語版) を npm の artifact・layout・起動命令・set id・移行に更新する。host コマンド拒否時の案内を、拡張引数なしの同梱 Bun と `cli.js` の直接実行命令に更新する (`bootstrap.ts` の案内、README 4言語版、default-launch 文書、既存拒否検証を含む)。手順書の完了条件に、公式依存ファイル欠落時の棄却、採用時の digest 記録、実測値と旧値の照合、一次検証と正式測定の区別 (承認済み commit の具体的な識別子と再生成した成果物、終了コード 0、必須観測 confirmed、failed 0)、順序・実行可能なコマンド・失敗時の中止条件を含める。検証: `rg -n "pi-npm-|pi-node-modules|bunfig.toml" docs/spirits-managed-pi.md docs/spirits-host-upgrade.md docs/spirits-design.md docs/architecture/fixed-value-constants.md` がそれぞれ 1 件以上を返す。

## 9. 統合確認

- [x] 9.1 `bun run check` と `cd packages/spirits && bun test` が 0 fail になる。検証: 両コマンドの exit code が 0 である。
- [x] 9.2 既存の spec の約束どおり、npm 版 artifact で互換性ランナーの公式モードを実行し、必須観測がすべて `confirmed` で `failed` が 0 件であることを確認する。正式測定は承認済み commit の具体的な識別子から再生成した成果物で行う。検証: `bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root <dir> --commit <sha> --out <file>` の `Compatibility met` が真で、`## Required observations not confirmed` が `none` である。
