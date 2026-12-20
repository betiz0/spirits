# Tasks

## 1. 進行ログの全文保存と節での切り詰め

- [x] 1.1 `commands/apply-log.ts` の `toSummary` から `capItem` を外して見出しの文を全文で書き、`parseBlockedLine` の停止理由の上限はそのまま残す。検証: `bun test test/spirits-apply-log.test.ts` の既存ケースが通ることと、320 字を超える見出しの文が全文でログ行に残る新ケース。
- [x] 1.2 `commands/apply-run.ts` の `summaryText` で見出しの文を結合する前に `capItem` を通し、`apply-prompt.ts` は受け取った文をそのまま節に置く。検証: `bun test test/spirits-apply-log.test.ts` と `test/spirits-apply-run.test.ts`。log test で320字を超える見出しが全文でログ行に残ること、apply-run test で通常継続とログから組み直した再開のそれぞれが4見出しとも節では320字に切られることを確認する。apply-prompt.ts の pass-through を維持する既存ケースも通すこと。

## 2. まとめの材料と固定値

- [x] 2.1 `commands/apply-chunk.ts` に `readProjectRoot` を足し、apply instructions の応答の `root.path` を読めるようにする。検証: `bun test test/spirits-apply-chunk.test.ts` に `root.path` を読むケースと、読めない応答で `undefined` になるケースを足し、通ること。
- [x] 2.2 `constants.ts` に `apply-summary.md` のファイル名、summary entry 型、ブロックとファイル固有の英語見出しの固定値を足し、4 つの見出しのキー・表示名・順序の mapping を `APPLY_SUMMARY_HEADINGS` から派生する一箇所へ集約する。検証: `bun test test/spirits-apply-log.test.ts test/spirits-apply-run.test.ts test/spirits-apply-summary.test.ts` と `bun run check` が通ること。

## 3. まとめの組み立て

- [x] 3.1 `commands/apply-summary.ts` を足し、進行ログの行と CLI 応答から `apply-summary.md` の本文とブロック本文を作る関数を実装する。change 名・進捗・グループごとの完了タスク・4見出し（同一グループの行は空行区切りで結合）・変更ファイル一覧（`root.path` 配下の絶対パスを相対化し、相対パスと `root.path` 外の絶対パスはそのまま残して重複除去）を含め、最終 CLI 状態で完了しているがログに `doneOutside` が無いタスクも最終 `groupOf` で所属グループへ掲載し、ラベルとパスは重複除去する。検証: 新規 `test/spirits-apply-summary.test.ts` に、最後のログ以降に手動でチェックしたタスクがログに無くても最終グループへ1回掲載されるケース、および既存の `doneOutside`・相対化・重複除去のケースが通ること。
- [x] 3.2 進行ログの `files`・`doneInChunk`・`doneOutside`・`summary` の形状を検証し、型の不正な行は skip して有効な行から summary を作る。検証: `test/spirits-apply-summary.test.ts` に、`files: [42]` のような不正な行と有効な行が混在するケースを足し、不正な行を無視して有効な内容が残ることを確認して通すこと。
- [x] 3.3 同じグループの2行がそれぞれ4見出しを持つ場合に、ファイルの各見出しが空行区切りで両方の文を保持する結合を実装し、`test/spirits-apply-summary.test.ts` にそのケースと assertion を足して通すこと。

## 4. 完了時の書き出しとブロック

- [x] 4.1 `commands/apply-run.ts` の完了分岐 (`advance` の done) で、進行ログがあるときだけ `apply-summary.md` を作る。ファイルが不在なら `createRegularFileAtomically`、既存の通常ファイルなら `replaceRegularFileAtomically` を使い、TUI では summary entry を1回だけ append する。ログが無ければ通知だけにする。検証: `test/spirits-apply-run.test.ts` に、完了時・待機からの完了・ログが無い場合に加え、TUI 以外の `rpc`・`print`・`json` のそれぞれで entry が増えずファイルが書かれるケースを足して通すこと。
- [x] 4.2 `commands/apply-summary.ts` にレンダラを実装し、`createApplyOrchestrator` で登録する。ブロックは change 名・進捗・変更ファイル数・グループごとの Deviations from design と Remaining issues・`apply-summary.md` の場所を持ち、空・`None`・`なし` だけのラインを結合前に除く。表示する change 名・見出し・本文・パスは `escapeTerminalControlChars` を通す。検証: `test/spirits-apply-summary.test.ts` に、制御文字を含むログとパス、1行に複数の `None`/`なし` があるケース、および summary entry が次のリクエストの会話に現れないケースを足して通すこと。
- [x] 4.3 `docs/spirits-design.md` §4.9 に、最終 CLI 状態の完了の掲載、ライン単位の no-op filtering、不正なログ行の扱いを追記する。検証: `rg -n 'apply-summary\.md|要点ブロック|doneOutside|Remaining issues' docs/spirits-design.md` で変更箇所を確認し、記述が spec の要件と一致することを目視で確認する。

## 5. 完了済み change への再投入

- [x] 5.1 `start()` の done 分岐で、進行ログがあるときだけまとめを作り直す。`apply-summary.md` が不在なら `createRegularFileAtomically`、既存の通常ファイルなら `replaceRegularFileAtomically` を使い、TUI では書き込み成功後にブロックを出す。進行ログが無ければ通知だけにする。検証: `test/spirits-apply-run.test.ts` に、全タスク完了済みでまとめファイルが無い初回再投入、既存ファイルの再生成、ログが無い完了済み change の再投入、既存ファイルの atomic replace 失敗（failpoint）、および最後のログ以降に利用者が別のタスクをチェックした再投入のケースを足し、初回生成・再生成が成功し、失敗時は元の内容と entry 件数が変わらないことと、手動完了が最終グループへ掲載されることを確認して通すこと。

## 6. 統合検証

- [x] 6.1 repo root でコード修正後に `bun run check` を実行し、違反 0 を確認する。必要なら `docs/architecture/convention-registry.md` の baselines を再記録する。
- [x] 6.2 コード修正後に `bash scripts/test-clean-env.sh check test` を実行し、全テストが通ることを確認する。
