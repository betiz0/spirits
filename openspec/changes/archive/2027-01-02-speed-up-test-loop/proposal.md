# Proposal

## Why

実装→テストのループが長い。`packages/spirits` の `bun test` は全 170 ファイルで 127 秒かかり、そのうち約 80 秒が `test/managed-pi-integration.test.ts` 1 ファイルに集中している。また `test/managed-pi-host-artifact.test.ts` は `tar --full-time -tvzf` の表示がローカル時刻になるため、JST の環境で 1 件失敗する。ループのたびに全件を直列で待つのと、TZ の差で結果が揺れるのが、テストを回す頻度を下げている原因になっている。

## What Changes

- 統合テストを除く高速な実行と、全件実行の 2 つの入口を追加する。高速な実行は `bun test --parallel=<N>` で 169 ファイルを並列に走らせ、`test/managed-pi-integration.test.ts` を除外する（依頼時に `TZ=UTC` で 1 回だけ計測した値は 12.5 秒、2734 件成功）。
- 全件実行の入口は、統合テストを別プロセスとして同時に起動し、もう一方（並列の 169 ファイル）と待ち合わせて、どちらかが失敗したら全体を非ゼロ終了させる。成功時は両者の出力と件数・所要時間を表示する。
- `test/managed-pi-host-artifact.test.ts` の `tar` 呼び出しに `--utc` を追加し、`1970-01-01 00:00:00` を UTC で判定するようにする（`TZ` の環境変数では隠さない）。
- 並列実行で他のファイルに影響されるテスト（`test/tools.test.ts`）に専用の一時ディレクトリを使わせ、`test/preload.ts` の作業ディレクトリが実行後に残らないようにする。アサーションは変えない。
- 互換ランナー `scripts/managed-pi-compat/` に項目別の計測を加え、統合テストの 80 秒がどの項目（または待ち時間）で使われているかを観測できるようにする。計測は修正より先に行い、原因が確定するまで修正方法を見込まない。この change で直すのは主因が待ち時間の累積だった場合だけとし、それ以外は計測結果を記録して別の change で扱う。
- CI（`spirits-ci.yml`、`spirits-release.yml`）、`scripts/test-clean-env.sh`、`AGENTS.md`、`CONTRIBUTING.md`、`README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`、`packages/spirits/README.md`、`docs/spirits-host-upgrade.md` のテスト手順を、新しい 2 つの入口に合わせる。CI は必ず全件実行の入口で統合テストを含む全件を走らせる。
- 変更前と変更後の所要時間・件数を `openspec/changes/speed-up-test-loop/evidence/` に記録する。

## Capabilities

### New Capabilities

- `test-execution`: 実装→テストのループで使うテスト実行の入口（高速な実行と全件実行）、その終了コードの決め方、TZ によらない時刻判定、CI と clean-env での全件実行を定める。

### Modified Capabilities

なし。既存 capability の要件は変更しない（`architecture-conventions` の「正本の変更だけでも検査が実行される」は、CI がテストのステップを実行するという既存の要求のまま維持される）。

## Impact

- `scripts/test-loop.ts` と `package.json` の scripts: 新しいテスト入口を追加する。
- `tsconfig.scripts.json`: `include` に `scripts/test-loop.ts` を追加し、型検査の対象にする。
- `.github/workflows/spirits-ci.yml`、`.github/workflows/spirits-release.yml`: `bun test` のステップを全件実行の入口に置き換える。
- `scripts/test-clean-env.sh`: `test` スイートの呼び出しを全件実行の入口に合わせる。
- `AGENTS.md`、`CONTRIBUTING.md`、`README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`、`packages/spirits/README.md`、`docs/spirits-host-upgrade.md`: テスト手順の記載を 2 つの入口に合わせる。
- `packages/spirits/test/managed-pi-host-artifact.test.ts`: `tar` の `--utc` を追加する。
- `packages/spirits/test/tools.test.ts`: 子ディレクトリを数えるテストに専用の一時ディレクトリを使わせる。
- `packages/spirits/test/child-entry.test.ts`: 中断のテストの固定待ちを、ホスト関数の開始を待つ形に変える。アサーションは変えない。
- `packages/spirits/test/preload.ts`: 作業ディレクトリの後始末を、`bun test` で確実に働く方法に変える。
- `scripts/managed-pi-compat/`: 項目別計測を追加する（既存の result JSON の書式は壊さない）。
- ホストの公開面: `@earendil-works/pi-coding-agent`、`./rpc-entry`、`@earendil-works/pi-tui` のいずれも使わず、deep import も行わない。この change はホストの公開面に変更しない。
- 固定値・配布物: `src/managed-pi/host.ts`、`src/constants.ts` の `PINNED_PI`、`dist` の生成物、インストール手順には影響しない。テストの並列数と除外パターンはテスト実行設定の固定値として扱う。
