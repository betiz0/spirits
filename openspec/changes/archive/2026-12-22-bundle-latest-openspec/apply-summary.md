# Apply summary

- Change: bundle-latest-openspec
- Progress: 9/9

## 1. Dynamic release selection and artifact verification

- Completed tasks: 1.1, 1.2, 1.3

### Decisions
- 年齢門と時計は resolver の注入入力 (`minAgeSeconds` / `now`)。spirits 自身の呼び出しは門なしで従来の選択を維持。
- checksum list は該当 entry を basename 一致 + GNU の `*` マーカー除去で検索 (`checksumEntryFor`)。SHA256SUMS を先に読み、見つかってから archive を要求する順序。
- 配置失敗テストは配置先に非空ディレクトリを置いて実際の `rename` の EISDIR を通した（実行可能ファイル宛先で失敗させる条件は非 root では作れない）。通る経路は本番と同じ `rename`。

### Deviations from design
なし。

### Interfaces for later chunks
- `src/update/release.ts`: `resolveLatestStableRelease({env,fetch,timeoutMs,repository?,tagPrefix?,minAgeSeconds?,now?})` → `StableRelease`、`releaseAssetUrl(repository, tag, assetName, releaseBaseUrl)`、`releaseEntriesFromPayload`、`selectLatestStableTag(entries,{minAgeMs,nowMs})`、`tagToVersion(tag, tagPrefix?)`、`NoStableReleaseError(tagPrefix)`
- `src/update/download.ts`: `checksumEntryFor(text, assetName)`、`downloadChecksummedArtifact({fetch,assetUrl,checksumListUrl,assetName,destinationPath,timeoutMs})`
- `src/update/openspec-artifact.ts`: `installOpenspecArtifact({home,fetch,timeoutMs?,env?})`（`expectedSha256` 削除、`LauncherRuntime.openspecSha256` も削除）
- `src/constants.ts`: `GitHubRepository`、`SPIRITS_RELEASE_REPOSITORY`、`OPENSPEC_RELEASE_REPOSITORY`、`OPENSPEC_RELEASE_TAG_PREFIX`、`OPENSPEC_RELEASE_MIN_AGE_SECONDS`、`OPENSPEC_ARCHIVE_ASSET_NAME`、`OPENSPEC_CHECKSUM_ASSET_NAME`（`OPENSPEC_STANDALONE_URL` / `_SHA256` は削除）

### Remaining issues
None。検証記録: `bun test test/update-release.test.ts test/openspec-artifact.test.ts` 29 pass、`bun run check` exit 0、`bash scripts/test-clean-env.sh check test` 2602 pass / 0 fail、docs 配下に旧 `OPENSPEC_STANDALONE_*` と旧固定取得の記述 0 件。`scripts/install.sh` の同意ゲートは 2.2 のまま未変更。

## 2. Automatic install and self-update wiring

- Completed tasks: 2.1, 2.2, 2.3, 2.4

### Decisions
- 識別表示は `OPENSPEC_DYNAMIC_HELP_MARKER = "latest stable OpenSpec"`。実 release の 0.9.14 バイナリの `--help` に非含有(旧 marker は含有)を実測で確認。
- 自己更新の「実行中の起動役がその表示を持つ場合だけ」は、marker と配線が同一バイナリで出荷されるため構成的に成立。ランタイムの自己検査は入れなかった。
- update 経路のテストは `runUpdate` シームではなく実際の `runSelfUpdate` をフィクスタで駆動し、置換・同版 no-op・新版 no-op を再現。

### Deviations from design
なし。

### Interfaces for later chunks
- `packages/spirits/src/constants.ts`: `OPENSPEC_DYNAMIC_HELP_MARKER`、`OPENSPEC_HELP_LINE`(`bin/bootstrap.ts` の help が使用)。
- `src/update/openspec-artifact.ts`: `autoFetchMayReplace(targetPath)`(自動経路専用の配置前ゲート)。
- `scripts/install.sh`: `auto_install_openspec`(`offer_openspec`/`INSTALL_TTY`/旧 marker は削除)。`scripts/self-update-smoke.sh`: OpenSpec フィクスタと移行検査追加。

### Remaining issues
なし。検証記録: `bun test test/managed-pi-bootstrap.test.ts` 37 pass、`sh scripts/install.test.sh` 171 pass / 0 fail、`sh scripts/self-update-smoke.sh /tmp/old-0914/spirits dist/spirits-linux-x64 0.9.15-smoke` exit 0(初回更新 OpenSpec 要求 0 件・既存保持、2 回目で取得・選択版へ置換)、`openspec show` の overview 一致・delta spec に Purpose なし、`bun run check` exit 0、`bash scripts/test-clean-env.sh check test` 2613 pass / 0 fail、`openspec validate bundle-latest-openspec --strict` valid。変更は uncommitted(規則上 self-commit しない)。

## 3. Integration verification

- Completed tasks: 3.1, 3.2

### Decisions
特になし。3.1 の「変更した対象 suite」は chunk 1・2 が対象とした TS 3 ファイルと install.test.sh を実行した。self-update-smoke.sh は chunk 2 で実バイナリ検証済みで、タスクの検証条件(終了コード 0・報告 0 件)には含まれないため再実行していない。

### Deviations from design
なし。

### Interfaces for later chunks
なし(最終チャンク)。変更は未コミットのまま: src/update/{release,download,openspec-artifact,run}.ts、bin/bootstrap.ts、constants.ts、managed-pi/release-assets.ts、scripts/install.sh、対応テスト、docs 3 ファイル、openspec/specs/openspec-integration/spec.md、変更ディレクトリ openspec/changes/bundle-latest-openspec/。

### Remaining issues
なし。

## Changed files

- packages/spirits/src/constants.ts
- packages/spirits/src/update/release.ts
- packages/spirits/src/update/run.ts
- packages/spirits/src/managed-pi/release-assets.ts
- packages/spirits/src/update/download.ts
- packages/spirits/src/update/openspec-artifact.ts
- packages/spirits/bin/bootstrap.ts
- packages/spirits/test/update-release.test.ts
- packages/spirits/test/openspec-artifact.test.ts
- packages/spirits/test/managed-pi-bootstrap.test.ts
- docs/spirits-design.md
- docs/architecture/fixed-value-constants.md
- openspec/changes/bundle-latest-openspec/tasks.md
- scripts/install.sh
- scripts/install.test.sh
- scripts/self-update-smoke.sh
- openspec/specs/openspec-integration/spec.md
- README.md
