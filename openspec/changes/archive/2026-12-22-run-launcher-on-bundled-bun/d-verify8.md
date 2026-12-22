# 検証レポート: run-launcher-on-bundled-bun（C-3 修正）

## 判定

**PASS（指定された C-3 の修正、回帰検査、および依頼された検証）**

## 今回の変更ファイル

| ファイル | 変更内容 |
| --- | --- |
| `scripts/build-binaries.ts` | `installed.json` の旧形式判定を、JSON を一般解析する処理ではなく、旧 writer の確定した3形状だけを識別する1つの anchored ERE に修正した。 |
| `scripts/test-dotenv-smoke.sh` | 既存の生成入口用 smoke に、3旧形状の helper 再導入、現行形式の runtime 改変、不正状態の無通信拒否を永続的な assertion として追加した。新規テストファイルは作っていない。 |

`dist/spirits-linux-x64` と Bootstrap asset は直接編集せず、指定のビルドコマンドで再生成した。`intent.md`、`proposal.md`、`specs/`、`design.md`、`tasks.md`、および `packages/spirits/test/managed-pi-fixtures.ts` は編集していない。新規の JSON パーサー、PATH Bun、製品 helper、設定、module も追加していない。git の変更操作（add/commit/reset 等）、`openspec archive`、`openspec sync` は実施していない。git は読み取り専用の status/diff 確認だけに使用した。

## C-3 の実装と回帰検査

- 既存の `tr '\t\r\n' '   '` 正規化を維持し、照合を `LC_ALL=C tr ... | LC_ALL=C grep -aEq` にした。正規表現の空白には `[[:space:]]` を使っていない。
- 1つの anchored ERE で、両 digest なし、`bunSha256` のみ、`bunfigSha256` のみだけを `old` にする。両 digest の現行形、余分・欠落・重複キー、末尾コンマ、エスケープされたキー、先頭・末尾や区切りの余分なバイトは `old` にしない。
- 一致しなかった場合は `old` にせず、既存の Bun と空設定の digest 検査へ流す。helper 取得は欠落、旧 set id、確定した旧形状に限定した。
- `stripBunFromInstalledSet()` が生成する `bunfigSha256` のみの形状も、3番目の移行対象として smoke で実 helper による再導入を確認した。
- smoke は、正規の3旧形状それぞれで再導入成功と再導入後 state の両 digest 記録を検査する。現行形で Bun または空設定を改変した場合、および末尾コンマ、エスケープキー、余分・欠落・重複キー、NUL の先頭・末尾・区切り、垂直タブ、改ページを改変 Bun と組み合わせた場合に、リクエスト0件、起動役 JS/Pi 不起動、runtime marker 不生成を検査する。

## 指定された検証結果

| 検証 | 結果 |
| --- | --- |
| `bun scripts/build-binaries.ts --version 0.9.15-smoke --inputs dist` | exit 0。起動役、Bootstrap、checksum、テーマ資産を生成。 |
| `sh -n dist/spirits-linux-x64` | pass。`bash -n scripts/test-dotenv-smoke.sh` も pass。 |
| `openspec validate run-launcher-on-bundled-bun --strict` | `Change 'run-launcher-on-bundled-bun' is valid`。 |
| `bun run check` | pass。biome、scripts の `tsc`、packages/spirits の `tsc` をすべて通過。 |
| `cd packages/spirits && bun test` | 2586 pass / 0 fail、11530 `expect()` calls、169 files。 |
| `bash scripts/test-clean-env.sh` | all suites passed。test 2586 pass、installer 165 pass、tmux-verify 185 pass。 |
| `sh scripts/install.test.sh` | 165 passed / 0 failed。 |
| `bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64` | 全項目 pass。C-3 の正常移行3件と不正入力・現行 runtime 改変の無通信拒否を確認。 |
| `openspec status --change run-launcher-on-bundled-bun --json` | proposal/specs/design/tasks はすべて done、16/16 tasks。 |

## 実在の spirits-v0.9.14 からの更新

公開 Release `https://github.com/betiz0/spirits/releases/tag/spirits-v0.9.14` から `spirits-linux-x64` と `.sha256` を改めて取得し、`sha256sum -c` と旧版表示 `spirits 0.9.14 (Bun 1.4.2)` を確認した。旧版 SHA256 は `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`。

一時旧版 `/tmp/spirits-c3-old-0.9.14/spirits-linux-x64` を `<old-bin>` として、次を exit 0 で実行した。

`sh scripts/self-update-smoke.sh /tmp/spirits-c3-old-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`

更新、再更新、既定/隔離経路、無 set の既定・隔離初回起動を確認し、managed set は Pi 1.10.0・Bun 1.5.0、最終版表示は `spirits 0.9.15-smoke (Bun 1.5.0)`。一時旧版と一時 HOME は検証後に削除した。

## 未検証の範囲

依頼された検証項目はすべて実施済み。GitHub Actions のホステッド runner 上の workflow 実行と、指定外の対話 TUI マトリクスは実施していない。
