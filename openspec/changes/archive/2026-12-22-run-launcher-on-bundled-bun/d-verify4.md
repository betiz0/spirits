# 検証レポート: run-launcher-on-bundled-bun（C-3 / C-5 修正）

## 判定

**PASS（指定された C-3 / C-5 の修正と依頼されたローカル検証）**

- 変更は C-3 と C-5 に限定した。W-1、W-2、W-4、W-5 は Not Fixing のまま未修正。
- `intent.md` と `tasks.md` は変更していない（実施前後で SHA256 が一致）。
- テストファイルの追加・変更はしていない。攻撃入力の確認は一時プローブで実施し、使用後削除した。
- Git 操作、`openspec archive`、`openspec sync` は行っていない。

## 項目ごとの変更ファイルと結果

| 項目 | 変更ファイル | 実装と結果 |
| --- | --- | --- |
| C-3 | `scripts/build-binaries.ts` | `current` の旧 id を `releases/` 直下の正規 set id 1 段に限定し、多階層リンクを拒否。同一 id の旧形式は、旧インストーラの2形状（Bun 記録なし、Bun 記録ありで空設定記録なし）に全体一致する場合だけ `old` とした。キーの個別非検出を旧判定に使わず、エスケープされたキー・末尾コンマなどの不確かな記録は runtime の実測 digest が一致すれば既存 JS 検証へ、不一致なら無通信で拒否する経路を維持した。 |
| C-5 | `.github/workflows/spirits-release.yml` | sidecar 検証後の旧版直接 `--version` 実行と重複した版検査の3行を削除。既存 `scripts/self-update-smoke.sh` のコピー、`chmod 755`、0.9.14 版確認をそのまま使用する構成を維持した。smoke 自体は変更していない。 |

検証用に `bun scripts/build-binaries.ts --version 0.9.15-smoke --inputs dist` を実行し、`dist` の生成入口・Bootstrap・sidecar を再生成した。生成入口の `sh -n` と起動役/Bootstrap の `sha256sum -c` は pass。

## C-3 の攻撃入力と正規旧形式

一時プローブで生成入口をローカル fixture に初回導入し、現行状態の複製に対して以下を実行した。

| 入力 | 結果 |
| --- | --- |
| 現行 `bunSha256` を `