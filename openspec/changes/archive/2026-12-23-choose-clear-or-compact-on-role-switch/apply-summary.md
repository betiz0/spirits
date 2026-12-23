# Apply summary

- Change: choose-clear-or-compact-on-role-switch
- Progress: 12/12

## 1. usage 基準の測定

- Completed tasks: 1.1, 1.2

### Decisions
- 比の分母は「基準応答まで(その応答自身を含む)の文字数推算」とした。usage の totalTokens は応答込みのコンテキスト量で、`tokens = 基準量 + 以降×比` と整合するため。
- 分母 0 の退行ケースは比 1(host の `estimateContextTokens` と同じ形)。`tokens` は `Math.ceil` で切り上げ(安全側)。
- 基準応答が圧縮前にあっても比 1 超なら `carriedRatio` は上書き(設計 D1 の「失効後も必ず適用」は基準なし分岐の指示と解釈)。

### Deviations from design
なし。

### Interfaces for later chunks
- `packages/spirits/src/routing/fit.ts`: `measureFit(scope: FitMeasureScope): FitMeasurement`(`FitMeasureScope = { projection, branchEntries, dropCount, inputText?, carriedRatio? }`、`FitMeasurement = { tokens, ratio }`)。後続 chunk は `register.ts`/`router.ts` の呼び出しを `estimateConversationTokens` からこれへ切り替える(`estimateConversationTokens` は現行のまま残置)。

### Remaining issues
なし。検証: `bun test test/routing-fit.test.ts` 19/0、関連 4 ファイル 87/0、`bun run check` exit 0、docs gate 節に chars/4 単独基準の残存無し(`rg` 確認済み)。

## 2. stepConfirmWait の共用

- Completed tasks: 2.1

### Decisions
移した関数には共有先としての module doc を追加した(`shared/change-root-answer.ts` の既存様式に倣い、なぜ shared にあるかを明記)。関数本体・シグネチャ・doc comment・固定値 (`STEP_CONFIRM_TIMEOUT_MS` / `STEP_CONFIRM_TIMEOUT_SLACK_MS` は `constants.ts` のまま) は一切変えていない。

### Deviations from design
なし。D3 どおり `commands/register.ts` からの function 移動だけで、`commands` の `shared` import は層許可表 (`spirits:commands → spirits:shared`) 内、`shared → constants.ts` は同一層のため baseline 更新不要。

### Interfaces for later chunks
- `packages/spirits/src/shared/step-confirm-wait.ts`: `export function stepConfirmWait(clock?: { timeoutMs: number; slackMs: number }): { timeout: number; signal: AbortSignal; timedOut(): boolean; stop(): void }`。gate の確認 (4.2) はこのパスから import して使う。clock 注入 (`timeoutMs`/`slackMs`) は D9 のテスト駆動にそのまま使える。

### Remaining issues
なし。検証: `bun test test/routing-integration.test.ts` 29 pass / 0 fail、`bun run check` exit 0、追加ファイルの確認として `bun test test/architecture-conventions.test.ts` 7 pass / 0 fail。

## 3. 確認の固定値

- Completed tasks: 3.1

### Decisions
選択肢ラベルと確認文は gate 周辺の既存 UI 文面 (`fitBlockNotice`、`FIT_GATE_INFLIGHT_NOTICE`、ステップ開始確認の `continue`/`cancel`) に合わせ英語とした: `FIT_CONFIRM_CLEAR = "clear"` / `FIT_CONFIRM_COMPACT = "compact"` / `FIT_CONFIRM_DONT_SEND = "don't send"`。確認文は `fitConfirmQuestion({ model, threshold, estimate, compactionDisabled })` とし、無効時はその旨を含めた 2 択用の文を出す。並び順はタスク 4.2 の register 側决定的ため定数には置かない。

### Deviations from design
なし。`FIT_BLOCK_CAUSES.userDeclined` は design D8 の文言どおり "you chose not to send"。新 `FIT_GATE_INFLIGHT_NOTICE` は D7 の「次のリクエストの前に会話を確認しています」趣旨 ("is checking the conversation before the next request") で、確認中・圧縮中どちらでも通じる。

### Interfaces for later chunks
- `packages/spirits/src/constants.ts`: `FIT_CONFIRM_CLEAR` / `FIT_CONFIRM_COMPACT` / `FIT_CONFIRM_DONT_SEND` (string)、`interface FitConfirmFields { model; threshold; estimate; compactionDisabled }`、`fitConfirmQuestion(fields): string` (model は内部で `escapeTerminalControlChars` 済み)、`FIT_BLOCK_CAUSES.userDeclined`、更新された `FIT_GATE_INFLIGHT_NOTICE`。4.2 は `shared/step-confirm-wait.ts` の `stepConfirmWait` とこれらを import して確認を実装する。

### Remaining issues
なし。検証: `bun run check` exit 0、既存 `bun test test/routing-fit-gate.test.ts` 31 pass / 0 fail (通知文言への依存が無いことを実測で確認)。

## 4. clear 境界と選択確認

- Completed tasks: 4.1, 4.2, 4.3, 4.4

### Decisions
- 第4引数は `RoutingFitDeps { fitBoundary?: () => FitBoundary | undefined; confirmClock? }` のオブジェクトにした。タスク 4.2 のテスト用 clock も「既存の routing 登録引数」から必要ため、getter 単体ではなく injection まとめ入れとした。
- 境界 handlers の登録完了報告は commands deps の `boundaryHandlersWired` / `boundaryCompactionTakenOver` コールバックにし、`index.ts` がフラグ保持と契約 getter を構成した(登録順が routing→commands でも遅延取得が成立)。
- 無効時の明示「送らない」の理由は `userDeclined` + detail に `FIT_BLOCK_CAUSES.compactionDisabled` の文言を流用(新定数なし)。

### Deviations from design
なし。

### Interfaces for later chunks
- `routing/register.ts`: `FitBoundary { record(); dropCount(sessionManager); releasePendingApply(); boundaryTakenOver() }`、`RoutingFitDeps { fitBoundary?; confirmClock? }`(`registerDualModelRouting` の 4 引数目)
- `commands/clear.ts`: `recordClearBoundary(appendEntry)`
- `commands/register.ts` deps: `boundaryHandlersWired?: () => void`、`boundaryCompactionTakenOver?: (takenOver: boolean) => void`
- 5.1 は `fit.fitBoundary?.().boundaryTakenOver()` と `FIT_SECOND_PASS_ENTRY_TYPE` を消費、5.2 は `gateInFlight`(確認前から立つ)を `gateState` へ拡張

### Remaining issues
なし。検証: `bun test test/routing-fit-gate.test.ts` 51/0(4.2 確認 14 件・4.3 clear 経路 4 件・4.4 usage 超え 2 件を含む)、`bun test` 2648/0、`bun run check` exit 0、`rg "from \"../commands" packages/spirits/src/routing` 0 件、`openspec validate ... --strict` exit 0。既存の `/spirits-clear` テスト(managed-commands-clear 15/0)はそのまま通過。

## 5. 圧縮の測り直しと 2 回目

- Completed tasks: 5.1, 5.2

### Decisions
- 2 回目の圧縮の条件は注入契約の `boundaryTakenOver()` の真偽だけ（新しい在職フラグは不作）、回数は `FIT_MAX_COMPACTIONS = 2` に集約。
- fake host の圧縮模擬は「末尾が compaction なら hook 発火前に `Already compacted`」「通常の要約はブランチを `afterSummary` へ縮め compaction 記録を末尾に置く」。fake の射影は compaction を要約メッセージとして返す（pi の `createCompactionSummaryMessage` 相当。role は user 扱い）。

### Deviations from design
なし。

### Interfaces for later chunks
- `packages/spirits/src/constants.ts`: `FIT_SECOND_PASS_ENTRY_TYPE = "spirits_fit_second_pass"`、`FIT_MAX_COMPACTIONS = 2`
- `routing/router.ts`: `export interface GateState { inFlight: boolean; summaryRatio: number | undefined }`、`RouterDeps.gateState?: () => GateState`（`gateInFlight` は廃止。`register.ts` が先行圧縮中だけ比を渡す）
- `test/routing-fit-gate.test.ts`: `wiredHarness({ hostCompaction: { afterSummary, keepFrom(branch, call), failCall? } })`、`h.compactTails`、`h.compactDirectly()`

### Remaining issues
なし。検証: `bun test test/routing-fit-gate.test.ts` 56/0（背景2 の肩代わり形・host の `Already compacted` と entry による解除・通常の圧縮後 1 件で拒否・2 回目後も超過で block(打切 2)・2 回目失敗・RPC 再圧縮を含む）、`bun test test/routing-direct-summary-model.test.ts` 11/0、関連 5 ファイル 122/0、`bun test` 2656/0、`bun run check` exit 0、`openspec validate ... --strict` exit 0。なお `commands/apply-run.ts` は今も `CLEAR_ENTRY_TYPE` を直接書いており本 chunk の範囲外。

## 6. 実機確認と統合検証

- Completed tasks: 6.1, 6.2

### Decisions
- 実機確認は 1 セッション 1 scenario で実施: `/model spirits/auto` → pre-turn×2 (fake-small) → `/spirits-clear` → lock strong → fill×2 (fake-strong, usage 60,000) → lock normal → `/opsx-propose` で確認画面 → Enter (clear)。判定制は fake provider の要求記録。
- clear 選択で記録された新境界により送信は切替入力のみ (`transitionCarriesFillMarker=false`、PRE 本文なし) — 境界記録の証明を兼ねる。応答モデル `fake-small` = 入力が始めた step (opsx-propose) のロール対象。
- 待機は turn 毎の ack エコー、workRoot への `cd` + `openspec/` 事前作成、`sendCommand` の Enter 再送でシーケンス確定 (テスト駆動側の措置)。

### Deviations from design
なし。唯一の失敗行「選択肢の並び順」は検証コードの ANSI スライス欠陥で、保存 capture 上 `→ clear / compact / don't send`・`28000`・`compat-fake/fake-small`・`60214` を再照合済み。実機確認は 1 回のみ。

### Interfaces for later chunks
- 证据: `/tmp/spirits-gate-clear/evidence.json`・`judgement.json`・`gate-clear-check.ts` (駆動スクリプト)・`tmux-run.out`
- 本 chunk でのソース変更なし。tasks.md の 6.1・6.2 を `[x]` 化

### Remaining issues
なし。検証結果: 実機 (要約 0 件・会話要求 1 件・PRE 本文なし・fake-small 応答・tmux-verify run/check exit 0)、`bun run check` exit 0、`bun test` 2656/0、`bash scripts/test-clean-env.sh check test install` exit 0、`openspec validate --strict` exit 0。

## Changed files

- packages/spirits/src/routing/fit.ts
- packages/spirits/test/routing-fit.test.ts
- docs/spirits-managed-pi.md
- openspec/changes/choose-clear-or-compact-on-role-switch/tasks.md
- packages/spirits/src/shared/step-confirm-wait.ts
- packages/spirits/src/commands/register.ts
- packages/spirits/src/constants.ts
- packages/spirits/src/commands/clear.ts
- packages/spirits/src/routing/register.ts
- packages/spirits/src/index.ts
- packages/spirits/test/routing-fit-gate.test.ts
- packages/spirits/test/routing-integration.test.ts
- packages/spirits/src/routing/router.ts
- packages/spirits/test/routing-direct-summary-model.test.ts
- /tmp/gate-clear-build.ts
- /tmp/gate-clear-check.ts
- /tmp/gate-dbg.ts
