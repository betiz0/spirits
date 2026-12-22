# 検証レポート: run-launcher-on-bundled-bun（指定修正の再検証）

## 判定

**PASS（指定された S-1/S-2、C-1〜C-6、W-3 の修正と指定検証）**

- `openspec validate run-launcher-on-bundled-bun --strict`: valid
- `openspec status --change run-launcher-on-bundled-bun --json`: proposal/specs/design/tasks はすべて `done`、16/16 tasks
- `bun run check`: exit 0（biome、scripts の tsc、packages/spirits の tsc）
- `cd packages/spirits && bun test`: **2586 pass / 0 fail**（169 files、11530 expect() calls）
- ルートの `bash scripts/test-clean-env.sh`: exit 0（test 2586 pass、install 165 pass、tmux-verify 185 pass、全 suite passed）
- `bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`: 全項目 pass
- 実 `spirits-v0.9.14` の sidecar 検証と `sh scripts/self-update-smoke.sh ... 0.9.15-smoke`: exit 0（更新後・再更新後・無 set の既定/隔離初回起動を含む）
- `git diff --check`、`sh -n scripts/install.sh`、`sh -n scripts/self-update-smoke.sh`、`sh -n dist/spirits-linux-x64`: pass

## 項目ごとの変更ファイルと結果

| 項目 | 変更ファイル | 結果 |
| --- | --- | --- |
| S-1 | `scripts/build-binaries.ts` | 外部利用のない型・関数の `export` を除去し、独立した `--bun-tarball` 上書きを削除。期待値は `inputsDir` の配布用 `bun.tgz` だけから生成。ビルドと check は pass |
| S-2 | `openspec/changes/run-launcher-on-bundled-bun/specs/binary-distribution/spec.md` | 形式識別子と埋め込み版を配布メタデータとして許可し、JS 内部・登録内容への依存禁止を維持。strict validate は pass |
| C-1 | `scripts/install.sh`、`packages/spirits/src/managed-pi/bootstrap.ts`、`packages/spirits/bin/bootstrap-helper.ts`、`scripts/install.test.sh`、`packages/spirits/test/managed-pi-default-route.test.ts` | 配置後の明示導入を `prepare --install-current` に統一し、対象リリースの manifest を取得・導入・検証。通常の `prepare` の現行破損拒否は維持。同一 id・異なる拡張版の再配置を含む既存 fixture と installer 165 assertions は pass |
| C-2 | `scripts/build-binaries.ts`、`scripts/test-dotenv-smoke.sh` | 自己更新の platform と配置先の directory/write/search 可否を helper 取得前に判定。offline 早期拒否を維持。無 set・書込不可で release/Bootstrap 要求 0 件、 unsupported platform の既存 installer 案内も確認 |
| C-3 | `scripts/build-binaries.ts` | 確定した欠落・旧 id・旧形式だけを helper 取得対象に制限。不明な記録は runtime が一致すれば既存 JS 検証へ、不一致は実行前に拒否。非リンク・不明な link target は取得を起こさず拒否。malformed/incomplete/non-link の一時プローブは期待どおりで、要求 0 件を確認 |
| C-4 | `scripts/build-binaries.ts`、`packages/spirits/bin/bootstrap-helper.ts`、`scripts/test-dotenv-smoke.sh` | helper の取得・checksum・実行失敗と runtime 拒否で、理由、repair、rollback、状態に応じた install/update、自己更新時の installer 案内を出す。dotenv smoke と old-form/helper-failure の一時プローブは pass |
| C-5 | `.github/workflows/spirits-release.yml`、`scripts/self-update-smoke.sh` | 公開前に実 `spirits-v0.9.14` と sidecar を取得・検証し、対象成果物で既存 smoke を必須実行。旧版の版検査と再更新後の `assert_routes` を追加。ローカルの実 0.9.14 smoke は pass |
| C-6 | `docs/spirits-host-upgrade.md` | §9 に旧形式残存確認と入口・helper の側車・名前・サイズ・全 SHA256 の照合手順を追加。現行表を同一ビルド `0.9.15-smoke` の実測値へ更新。側車検証と表の形式/件数検査は pass |
| W-3 | `packages/spirits/README.md`、`README.md`、`docs/architecture/fixed-value-constants.md` | 欠落/旧形式の Bootstrap 準備と取得不能時の拒否、組み込みスキルが managed extension bundle に収録されること、固定値契約テストの現行照合範囲を訂正 |

## 成果物の照合

`dist` を `0.9.15-smoke` で再生成し、次の実測値を現行表と照合した。

- `spirits-linux-x64`: 115,299 bytes、SHA256 `bb1b97e5b4a1fa7b627e2c955a5d20be4fb330df3d31a792eeebeb5a78b17e7a`
- `spirits-bootstrap-linux-x64`: 161,192,464 bytes、SHA256 `438da17716210be2bd7a50e875d9739b5427ed7da0c3bc92151b9c51ed1bdb33`
- 両方の `.sha256` は `sha256sum -c` で pass。現行表の起動役/Bootstrap 行はそれぞれ 1 件で、新形式を確認

## 範囲と未検証

- `intent.md` は変更していない。W-1、W-2、W-4 は指定どおり未修正のまま。git 操作、OpenSpec の archive/sync も行っていない。
- GitHub Actions 上の `.github/workflows/spirits-release.yml` 自体は実行していない（ワークフローの静的確認と、ローカルの実 0.9.14 smoke は実施済み）。この変更を archive するための独立した deep re-verification は行っていない。
