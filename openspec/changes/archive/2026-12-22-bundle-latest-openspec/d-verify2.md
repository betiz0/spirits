## Fix Report: bundle-latest-openspec (深い検証 d-verify1 の限定修正)

- 対象: d-verify1 の指摘のうち C-1 / C-2 / C-3 / C-4 / W-4 のみ。記載のない修正・リファクタリング・テスト追加なし。intent.md は対象 change に存在せず、変更していない。git 操作、openspec archive / sync は未実行。

### 各項目の実施内容と変更ファイル

- [C-1] `packages/spirits/src/update/download.ts`: `checksumEntryFor` を行全体のパースに変更。正規表現 `CHECKSUM_ENTRY_PATTERN` が digest・区切り・任意のバイナリ印 `*` の後の残り全体をファイル名として読み、basename が一致する entry だけを対象とする。別名 (末尾に語が続く名前) は読み飛ばし、対象 entry が無ければ従来どおり archive 要求前に失敗する。検証: 直接実行で `hash  openspec-linux-x64.tar.gz backup` のみを受理しないこと、別名行が先にあっても後続の正しい entry を返すこと、`*` 印・ディレクトリ前置・LF/CRLF を従来どおり読むことを確認。
- [C-2] `packages/spirits/src/update/openspec-artifact.ts`: `autoFetchMayReplace` を `lstat` で通常ファイル確認後、`access(targetPath, fsConstants.X_OK)` で実行ユーザーの実行可否を判定するよう変更。mode 0641 (所有者に実行ビット無し) は false、0744 は true、未配置 (ENOENT) は true のまま。手動 `spirits openspec install` はこのゲートを通らない契約を維持。
- [C-3] `packages/spirits/bin/bootstrap.ts`: `autoFetchOpenspec` の `installOpenspecArtifact` 呼び出しに `timeoutMs: resolveIdleTimeoutMs(options.env)` を追加。取得失敗は従来どおり警告のみで終了コードを変えない。
- [C-4] `packages/spirits/test/openspec-artifact.test.ts`: 検査「a failed rename over an existing executable CLI keeps that file」を追加。実行可能な既存 CLI を配置し、最初の fetch 応答後 (staging 作成後) に配置先親ディレクトリだけを書込不可 (0o555) にして実 rename を EACCES で失敗させ、失敗理由 (`EACCES` を含むメッセージ、`Could not extract` を含まないこと) と既存内容の不変を確認、finally で 0o755 に戻す。
- [W-4] `docs/spirits-design.md` (OpenSpec 導入の節): 自動取得の対応有無の基準を「インストーラは配置した起動役、自己更新は実行中の起動役」と書き分け、旧起動役の初回更新が 0 取得で既存 CLI を保つ説明を実行中本体基準に修正。

### 検証結果

- `openspec validate bundle-latest-openspec --strict`: 終了 0 (Change 'bundle-latest-openspec' is valid)
- `bun run check` (リポジトリルート): 終了 0 (biome 32 files / tsc scripts / tsc spirits に報告無し)
- 隔離 HOME `bash scripts/test-clean-env.sh check test install tmux-verify`: 終了 0。test 2614 pass / 0 fail (新規検査 1 件増)、install 171 passed / 0 failed、tmux-verify 185 passed / 0 failed、summary「all suites passed」
- `dist` を現ツリーで再生成 (`bun scripts/build-binaries.ts --version 0.9.15-smoke`) 後、隔離 HOME で `bash scripts/test-clean-env.sh -- sh scripts/self-update-smoke.sh /tmp/old-0914/spirits dist/spirits-linux-x64 0.9.15-smoke`: 終了 0。旧 0.9.14 からの初回更新は OpenSpec 0 requests・ファイル不変、2 回目の更新で fixture release の実行ファイルへ置換、Pi 1.10.0 / Bun 1.5.0 の起動確認まで全通過
- 対象 suite 個別 (`bun test test/openspec-artifact.test.ts test/update-download.test.ts test/managed-pi-bootstrap.test.ts`): 57 pass / 0 fail

### 判定

PASS (指摘 5 項目を実装・文書に反映し、上記 suite すべて終了 0)
