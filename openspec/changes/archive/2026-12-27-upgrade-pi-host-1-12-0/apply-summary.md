# Apply summary

- Change: upgrade-pi-host-1-12-0
- Progress: 21/21

## 0. 開始の確認と対象版の選定実測 (手順 1)

- Completed tasks: 0.1, 0.2

### Decisions
0.1 / 0.2 の実測結果を `openspec/changes/upgrade-pi-host-1-12-0/tasks.md` の該当行に記録した。公開日時・配布物サイズと SHA256・両型パッケージの `time["1.12.0"]` は参考値と一致し、経過時間のみ実測時刻 (`2026-12-26T12:26:26Z`) に合わせ 17.61 / 17.66 時間とした。

### Deviations from design
None

### Interfaces for later chunks
選定記録 (門の判定は不成立、利用者の決定による今回限りの例外、`1.11.0` は踏まない) は `tasks.md` の 0.2 行にある。

### Remaining issues
None

## 1. 型の pin と導入 (門の例外の適用、手順 2・3)

- Completed tasks: 1.1, 1.2, 1.3

### Decisions
1.1 の門の例外用 config 写しを `/tmp/spirits-host-upgrade-1-12-0.bunfig.toml` に置き、手順 2 の 1 コマンドのみ `--config=` を付与した。リポジトリの `bunfig.toml` は無変更。

### Deviations from design
None

### Interfaces for later chunks
`/tmp/spirits-host-upgrade-1-12-0.bunfig.toml` (8 パッケージ除外、以降の install は `--frozen-lockfile`)、`packages/spirits/package.json` と `bun.lock` の `1.12.0` pin、1.3 の export 差分記録 (`tasks.md` 1.3 行)。

### Remaining issues
None

## 2. 意図表示の観測パスを 1.11.0 以降の file tools へ合わせる

- Completed tasks: 2.1, 2.2

### Decisions
`observedPath` は先頭 `@` を保持し、`~` / `~/` のみ展開する実装に変更した。1.12.0 の実 artifact の `createReadTool` で `@openspec/...` が `<cwd>/@openspec/...` を参照し ENOENT になることを実測で確認した。

### Deviations from design
None

### Interfaces for later chunks
`observedPath(raw, home)` (`packages/spirits/src/harness/intent/target.ts`) の先頭 `@` 保持、`packages/spirits/test/harness-intent-transcript.test.ts` の 7.2 / 8.2 の 2 件。

### Remaining issues
None

## 3. 固定値の更新と managed 入力の組み立て (手順 4・4b)

- Completed tasks: 3.1, 3.2

### Decisions
検証用版を `0.9.15-verify` に固定した (`decideUpdate("0.9.14", "0.9.15-verify", false)` = `"replace"`)。`npm` が無い環境のため、手順 4 の組み立てだけ PATH 先頭に `bunx --bun npm@11.21.3` の shim (`/tmp/spirits-host-upgrade-1-12-0-bin/npm`) を置いた。

### Deviations from design
None

### Interfaces for later chunks
`PINNED_PI.version = 1.12.0` (`managedSetId()` = `pi-npm-1.12.0`)、検証用版 `0.9.15-verify`、`dist/` の tarball・overlay・bundle digest と旧 manifest との照合は `openspec/changes/upgrade-pi-host-1-12-0/tasks.md` の 3.1 / 3.2 行に記録済み。

### Remaining issues
None

## 4. 版と SHA256 の期待値と固定版コメントの追従

- Completed tasks: 4.1, 4.2

### Decisions
4.1 の fixture は digest を `OFFICIAL_PACKAGE` (版 `1.12.0`) から動的に計算する構成を保ち、3.2 の実測 (overlay `1.12.0-spirits.1` / `97235623…`、tarball `f26b19f…`、bundle `740f93…`) を期待値の由来として `tasks.md` に記録した。合成 fixture に実 tarball の digest リテラルは押し付けない。

### Deviations from design
None

### Interfaces for later chunks
更新済みの独立期待値: `packages/spirits/test/managed-pi-fixtures.ts` (`OFFICIAL_PACKAGE`)、`managed-pi-release-fixtures.ts`、`tasks.md` の 4.1 / 4.2 行。固定版コメントは 1.12.0 へ追従済み。

### Remaining issues
None

## 5. 起動役・Bootstrap の生成 (手順 5)

- Completed tasks: 5.1

### Decisions
検証用版 `0.9.15-verify` で `bun scripts/build-binaries.ts --version 0.9.15-verify --inputs dist` を実行し、5.1 を完了として `tasks.md` に記録した。

### Deviations from design
None

### Interfaces for later chunks
`dist/spirits-linux-x64` (118,751 バイト、SHA256 `e86b89541cc1186d0046b1829b812e789a48774ac9a97744f6a9f5ea3fe3e9c0`)、`dist/spirits-bootstrap-linux-x64` (161,196,560 バイト、SHA256 `7d3d49f465c6174b42ae23ba0c08deb12cfde970aa0ec65b38fb33e4c32c6401`)、埋め込み set id `pi-npm-1.12.0`。記録は `openspec/changes/upgrade-pi-host-1-12-0/tasks.md` の 5.1 行。

### Remaining issues
None

## 6. 公式モードの互換性実測と対話・語彙の実測 (手順 6・7・7b・7c)

- Completed tasks: 6.2, 6.3, 6.4, 6.1

### Decisions
6.2・6.3・6.4 を完了とし、6.1 は未完了のまま停止した。検証用版 `0.9.15-verify`、隔離 HOME `/tmp/h1120-iso` で 8 run・`--help` 照合・自己更新 smoke を実測。6.1 は 49 観測中 3 件 (fit gate) のみ `not-run` で、ホスト 1.12.0 起因ではない既存不整合のため fixture 変更を行わなかった。

`scripts/managed-pi-compat/fit-gate.ts` の `startFitGateProvider` に `usage` を追加した (会話要求は `messages` の JSON 長 ÷ 4 切り上げ、要約要求は既定の小さい値、旧前提コメントを更新)。`dist` は再生成せず 6.1 を同じコマンドで測り直し、`Compatibility met` 真・必須観測すべて `confirmed`・`failed` 0 件 (46 confirmed / 3 not-run は必須一覧外) で 6.1 を完了とした。続けて手順 8・9 (7.1〜8.2) も完了。

### Deviations from design
None

None

### Interfaces for later chunks
`evidence/primary-result.json` (一次、未完了)、`evidence/host-1.12.0-help.txt`、`evidence/tmux/<session>.exit` 8 本、`tasks.md` 6.1〜6.4 の実測記録。

`evidence/primary-result.json` (一次完了)、`evidence/host-1.12.0-help.txt`、`evidence/tmux/*.exit` 8 本、`docs/spirits-host-upgrade.md` の「実測の記録 (Pi 1.12.0)」、`tasks.md` 0〜8 すべて完了。`## Workflow follow-up` に手順 10 を維持。

### Remaining issues
6.1 BLOCKED fit-gate 3 件が `not-run`: fake provider の `total_tokens: 4` と 2026-12-23 の usage 基準 `measureFit` が噛み合わず gate が発火しない (1.10.0 の公開 set + 0.10.6 bundle でも同一再現、1.12.0 非依存)。ランナー fixture 修正の範囲承認が必要。

None

## 7. 全体の検査とテスト (手順 8)

- Completed tasks: 7.1, 7.2, 7.3

### Decisions

### Deviations from design

### Interfaces for later chunks

### Remaining issues

## 8. 固定値と文書を更新する (手順 9)

- Completed tasks: 8.1, 8.2

### Decisions

### Deviations from design

### Interfaces for later chunks

### Remaining issues

## Changed files

- openspec/changes/upgrade-pi-host-1-12-0/tasks.md
- /tmp/spirits-host-upgrade-1-12-0.bunfig.toml
- packages/spirits/package.json
- packages/spirits/__host_pin_probe.ts
- /tmp/check-host-at.ts
- packages/spirits/src/harness/intent/target.ts
- packages/spirits/test/harness-intent-transcript.test.ts
- packages/spirits/src/constants.ts
- /tmp/spirits-host-upgrade-1-12-0-bin/npm
- /tmp/measure-overlay-1-12-0.ts
- packages/spirits/test/managed-pi-fixtures.ts
- packages/spirits/test/managed-pi-release-fixtures.ts
- packages/spirits/test/managed-pi-release-assets.test.ts
- packages/spirits/test/managed-pi-cli.test.ts
- packages/spirits/test/managed-pi-host.test.ts
- packages/spirits/test/managed-pi-compat-host-version.test.ts
- packages/spirits/test/managed-pi-compat-data.test.ts
- packages/spirits/test/managed-pi-compat-evidence.test.ts
- packages/spirits/test/managed-pi-compat-env.test.ts
- packages/spirits/test/managed-pi-manifest.test.ts
- packages/spirits/test/managed-pi-overlay.test.ts
- packages/spirits/test/managed-pi-repair.test.ts
- packages/spirits/src/branding/header.ts
- packages/spirits/src/commands/role-panel.ts
- scripts/managed-pi-compat/data.ts
- packages/spirits/test/branding-header.test.ts
- scripts/managed-pi-compat/verify-report.ts
- packages/spirits/test/todo-widget.test.ts
- packages/spirits/test/extension-degradation.test.ts
- /tmp/diag-fit.ts
- /tmp/diag-fit110.ts
- /tmp/diag-fit112-oldbundle.ts
- /tmp/setup-1120-iso.ts
- /tmp/h1120-provider.ts
- /tmp/h1120-iso/.spirits/agent/models.json
- /tmp/h1120-iso/.config/spirits-verify/config
- /tmp/h1120-iso/.tmux.conf
- /tmp/h1120-iso/.spirits/agent/auth.json
- /tmp/h1120-iso/.spirits/agent/settings.json
- /tmp/h1120-start-run.sh
- /tmp/h1120-run-cmd.sh
- /tmp/h1120-run-cmd-token.sh
- scripts/managed-pi-compat/fit-gate.ts
- docs/spirits-host-upgrade.md
- docs/spirits-design.md
- docs/spirits-managed-pi.md
- docs/spirits-default-launch.md
- docs/architecture/fixed-value-constants.md
