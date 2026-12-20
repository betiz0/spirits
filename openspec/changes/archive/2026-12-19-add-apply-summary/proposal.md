# Proposal

## Why

`/spirits-apply` は全タスクを終えると `spirits-apply: every task in this change is complete.` の 1 行だけを出す。何を実装したかを知るには、塊ごとの最後のメッセージを遡る必要がある。進行ログ `spirits-apply-log.jsonl` は完了タスク・編集ファイル・4 つの見出しの文を塊ごとに残しているが、そのログはまとめとして読まれていない。加えて、見出しの文はログへ書く時点で 320 字に切られており、切れた文は復元できない。

## What Changes

- 全タスク完了時に、進行ログと openspec CLI の応答から `apply-summary.md` を機械的に組み立てて change ディレクトリへ書く。LLM には書かせない (Anchor 1, 2)。
- 最終 CLI 状態で完了しているがログに記録が無いタスクも、最終状態のグループ対応で所属グループへ掲載する。
- 型の不正なログ行は無視し、有効なログ行だけからまとめを作る。
- 同じとき、TUI ではモデルの文脈に入らない要点ブロックを 1 回出す。TUI 以外のモードではブロックを出さず、`apply-summary.md` は書く (Anchor 3)。
- 進行ログがある全タスク完了済みの change に `/spirits-apply` を打つと、進行ログからまとめを作り直して `apply-summary.md` を書き、ブロックを出す。進行ログが無い完了済み change では通知だけにする (Anchor 4, 6)。
- **BREAKING**: 進行ログの見出しの文を全文で保存する。次の塊のシステムプロンプトの節へその項目を渡すときだけ 320 字に切る。停止の申告の理由の上限は変えない。進行ログの行のキーと、書き済みのログは変えない (Anchor 5)。
- 進行ログが無い change では、今までどおり完了の通知だけにする (Anchor 6)。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `spirits-apply`: 全タスク完了時のまとめファイルと要点ブロック、進行ログの見出し文の全文保存と次塊の節での 320 字切り詰めを定める。

## Impact

- 影響コード: `packages/spirits/src/commands/apply-log.ts`（見出し文の全文保存と停止理由の上限維持）、`packages/spirits/src/commands/apply-run.ts`（summaryText での節用320字切り詰め、完了・再投入時の書き出し、レンダラ登録）、`packages/spirits/src/commands/apply-chunk.ts`（root.path の読み取り）、`packages/spirits/src/commands/apply-summary.ts`（まとめの組み立て・ブロック描画）、`packages/spirits/src/commands/apply-prompt.ts`（受け取った要約の pass-through 維持）、`packages/spirits/src/constants.ts`（固定値）、`docs/spirits-design.md` §4.9（設計記述）。
- ホストの公開面への依存: `@earendil-works/pi-coding-agent` の `ExtensionAPI`（`appendEntry` / `registerEntryRenderer`）、`CustomEntry` / `EntryRenderOptions` / `Theme` / `getMarkdownTheme`、`@earendil-works/pi-tui` の `Box` / `Markdown` / `Text`。既存のレビュー要点・意図表示と同じ公開 exports のみで、新しい host API は使わない。
- 固定値・配布物への影響: `src/constants.ts` に `apply-summary.md` のファイル名・entry 型・ブロックとファイル固有の見出しの固定値を足す (4 つの見出しは既存の `APPLY_SUMMARY_HEADINGS` を再利用する)。配布物の形・版・Artifact は変えない。
