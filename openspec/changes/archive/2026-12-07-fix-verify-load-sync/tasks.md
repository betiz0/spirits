# Tasks

設計は design.md (D1: 登録末尾の `syncActive()` 除去、D2: 回帰テストの置き場所とFakeの形)、要件は specs/verification-report-saving/spec.md を正とする。

## 1. 回帰テスト (赤)

- [x] 1.1 packages/spirits/test/extension-degradation.test.ts にロード窓と開閉のケースを追加する: `getActiveTools`/`setActiveTools` が `restricted` フラグ中だけ throw する FakePi subclass を定義し (design D2)、ファクトリ呼び出し (`spiritsExtension(asExtensionApi(pi))`) 中は true、最初の `session_start` fire までに falseへ戻す。検査: (a) ファクトリが throw しない、(b) `TOOL_NAME_VERIFY_REPORT_SAVE` が登録される、(c) `session_start` を2回 fire しても "verification report saving" を含む通知が0件、(d) 素の非検証入力を1本 fire して `pi.errors` が空、(e) ロード完了後に拡張由来の入力経路 (`source: "extension"`、`openspec` CLI の実呼出を避ける; design D2) で検証ステップを開く入力を fire すると `pi.getActiveTools()` に `TOOL_NAME_VERIFY_REPORT_SAVE` が入る、(f) そのステップが終わると (素の入力または非検証の starter) `pi.getActiveTools()` に `TOOL_NAME_VERIFY_REPORT_SAVE` が入らない。検証: `cd packages/spirits && bun test test/extension-degradation.test.ts` で、2.1 の修正前の状態ではこのケースが (c) で失敗する (誤った劣化通知が出る) ことを確認して赤を記録する。
- [x] 1.2 同じファイルにリロード復元のケースを追加する (design D2): 同じロード制限付きホストで、`spirits_step` 記録 (`STEP_ENTRY_TYPE`、`step: "opsx-verify"`) を持つ branch で `session_start` (`reason: "reload"`) を fire し、次の入力より前に `pi.getActiveTools()` に `TOOL_NAME_VERIFY_REPORT_SAVE` が入ることを検査する (コマンドサーフェースのハンドラが先にステップを復元し、verify の `session_start` ハンドラがその後に同期する)。検証: 同じ `cd packages/spirits && bun test test/extension-degradation.test.ts` が通る。このケースは 2.1 の修正前の状態でも通る (赤ではない。D1 の復元経路を守る)。

## 2. ロード窓中の呼び出し除去

- [x] 2.1 packages/spirits/src/verify/register.ts の登録末尾 (`wired = true` の直後) の `syncActive()` 呼び出しを除去し、コメントを「初期のアクティブ集合同期は `session_start` ハンドラが所有する (リロード時のステップ復元はコマンドサーフェースのハンドラが先に走る)」へ更新する (design D1)。検証: `cd packages/spirits && bun test test/extension-degradation.test.ts` で 1.1 のケースが通る (緑)、かつ `bun test test/verify-report-register.test.ts test/verify-report-nudge.test.ts` が全て通る。あわせて `rg -n "syncActive\(\)" packages/spirits/src/verify/register.ts` の呼び出しが残る全てがイベントハンドラ内にあることを確認する。

## 3. ゲートと実ホスト実測

- [x] 3.1 リポジトリルートで `bun run check` が exit 0 (biome + tsc、ファイル書き換えなし)。
- [x] 3.2 `cd packages/spirits && bun test` 全体が通る。続いて `bash scripts/test-clean-env.sh` で CI 条件を再現し exit 0 を確認する。
- [x] 3.3 実ホスト実測 (intent 完了条件): `bun scripts/build-managed-pi-inputs.ts --version 0.0.0-fix-verify-load-sync --out <fresh temp dir>` で bundle を再生成する (リポジトリの `dist/` は使わない: ビルドスクリプトは outDir の bundle・manifest・両チェックサムの4ファイルを先に削除するため、既存の成果物が上書きされる)。隔離 HOME (子環境から `SPIRITS_*` / `PI_*` を除去) に展開し、その bundle で公式ホストモード起動する。検証 (3項目を分けて記録する): (1) 実測 bundle が読まれた証拠 — capture の TUI ヘッダにビルド時注入の版 `0.0.0-fix-verify-load-sync` が現れること (bundle に埋め込まれる版文字列と同一。ビルドスクリプトの `assertEmbeddedVersion` 参照)。 (2) .pi/skills/interactive-testing.md の手順 (scripts/tmux-verify.sh run、幅を広げてリサイズした後の capture) で取得した画面・記録に "verification report saving is unavailable" が grep で含まれないこと (修正前の実セッションでこの警告が観測済みであることが対照、before)。 (3) `scripts/tmux-verify.sh check` が通ること (後片付けの検査。警告の判定とは独立して記録する)。

## Workflow follow-up

- レビューと深い検証 (d-verify) はユーザーの指示を待つ。承認後に `openspec validate fix-verify-load-sync --strict` を通した状態でアーカイブする (アーカイブは依頼があるまで行わない)。