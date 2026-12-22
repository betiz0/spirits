# 検証レポート: run-launcher-on-bundled-bun（C-3 / C-5 修正）

## 判定

**PASS（指定された C-3 / C-5 の修正と依頼されたローカル検証）**

- 修正は C-3 と C-5 に限定した。W-1、W-2、W-4、W-5 は Not Fixing のまま未修正。
- `intent.md` と `tasks.md` は変更していない。実施前後で SHA256 が一致する。
- テストファイルの追加・変更はしていない。攻撃入力の確認は一時プローブで実施し、使用後削除した。
- Git 操作、`openspec archive`、`openspec sync` は行っていない。

## 項目ごとの変更ファイルと結果

| 項目 | 変更ファイル | 実装と結果 |
| --- | --- | --- |
| C-3 | `scripts/build-binaries.ts` | 旧 id を `releases/` 直下の正規 set id 1 段に限定し、多階層リンクを拒否した。同一 id の旧形式は、旧インストーラの2形状（Bun 記録なし、Bun 記録ありで空設定記録なし）に全体一致する場合だけ `old` とした。キーの個別非検出を旧判定に使わず、不確かな記録は runtime の実測 digest が一致すれば既存 JS 検証へ、不一致なら無通信で拒否する。 |
| C-5 | `.github/workflows/spirits-release.yml` | sidecar 検証後の旧版直接 `--version` 実行と重複した版検査の3行を削除した。既存 `scripts/self-update-smoke.sh` のコピー、`chmod 755`、0.9.14 版確認をそのまま使用する。smoke 自体は変更していない。 |

検証用に `bun scripts/build-binaries.ts --version 0.9.15-smoke --inputs dist` を実行し、`dist` の生成入口・Bootstrap・sidecar を再生成した。生成入口の `sh -n` と起動役/Bootstrap の `sha256sum -c` は pass。

## C-3 の攻撃入力と正規旧形式

一時プローブで生成入口をローカル fixture に初回導入し、現行状態の複製に対して以下を実行した。

| 入力 | 結果 |
| --- | --- |
| エスケープされた現行キーへ変更し、Bun を改変 | exit 1、release/Bootstrap 要求 0 |
| `installed.json` に末尾コンマを追加し、Bun を改変 | exit 1、release/Bootstrap 要求 0 |
| `current` を `releases/pi-npm-1.10.0/other` の多階層リンクへ変更 | exit 1、release/Bootstrap 要求 0 |
| 正規旧形式（Bun/空設定の記録とファイルを除去し、保存 manifest から Bun member を除去） | exit 0、要求 8、Bun と空設定の digest が復元 |

既存の dotenv smoke と実 0.9.14 からの self-update smoke も別途 pass した。

## 依頼された検証

| コマンド／確認 | 結果 |
| --- | --- |
| `openspec validate run-launcher-on-bundled-bun --strict` | valid |
| `bun run check` | pass（biome、scripts の tsc、packages/spirits の tsc） |
| `cd packages/spirits && bun test` | 2586 pass / 0 fail、11530 expect() calls、169 files |
| ルートで `bash scripts/test-clean-env.sh` | all suites passed。test 2586 pass、installer 165 pass、tmux-verify 185 pass |
| `bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64` | 全項目 pass |
| 実 0.9.14 の sidecar 検証後、実行ビットを `0644` にした旧版のコピーを入力した self-update smoke | exit 0。旧版版確認、更新、再更新、既定/隔離の初回起動、Pi 1.10.0・Bun 1.5.0 を確認 |
| `openspec status --change run-launcher-on-bundled-bun --json` | proposal/specs/design/tasks はすべて done、16/16 tasks |

self-update smoke には、公開済み実 0.9.14 からコピーした一時旧版 `/tmp/spirits-c5-old/spirits-linux-x64`（mode 0644）を使用し、側車の `sha256sum -c` が pass したことを確認した。実行後、一時プローブと一時旧版は削除した。

## 未検証の範囲

GitHub Actions のホステッド runner 上で workflow 自体を実行していない。workflow は静的に確認し、取得直後に実行ビットのない旧版を入力する条件を再現したローカルの real 0.9.14 smoke で検証した。指定外の W-1、W-2、W-4、W-5 の深い検証は実施していない。
