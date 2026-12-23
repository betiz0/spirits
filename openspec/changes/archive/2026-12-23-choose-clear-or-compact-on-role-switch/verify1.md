## Verification Report: choose-clear-or-compact-on-role-switch

検証対象ツリー: `/home/betiz/projects/spirits`(作業ツリー、未コミット)。成果物リビジョンは 2026-12-23 05:55 / 07:53 付の現行版(delta spec は `specs/dual-model-routing/spec.md` 1 本のみ)。

### Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 12/12 タスク完了、delta spec 8 要件 (MODIFIED 6 / ADDED 2) すべてに実装対応を確認 |
| Correctness  | 8/8 要件を実装対応あり、Scenario 37 件中 36 件をテストで確認 (1 件は間接覆盖のみ) |
| Coherence    | design D1-D9 すべて準拠 (逸脱なし)、コードパターンの逸脱なし |

- `openspec validate choose-clear-or-compact-on-role-switch --strict` → exit 0
- `bun run check` → exit 0
- `cd packages/spirits && bun test` → 2656 pass / 0 fail (169 files)
- `bash scripts/test-clean-env.sh check test install` → exit 0 (CI 相当のクリーン環境)
- REMOVED / RENAMED 要件は無し。MODIFIED 6 要件のブロックは baseline (`openspec/specs/dual-model-routing/spec.md`) の同名要件に対し Scenario を 1 つも欠かず (3→7, 4→4, 3→4, 4→5, 2→3, 4→5)、archive 時の spec 欠落無し。

### Completeness

**Task Completion: 12/12** (`taskTrackingConfigured: true`、`progress.remaining = 0`)。完了宣言は独立に再実測した:

| タスク | 実測した検証 | 結果 |
|---|---|---|
| 1.1 | `bun test test/routing-fit.test.ts` 19/0 (基準なし 157 / 基準あり 166 / 比 1 未満下限 177 / 境界前除去 187 / system 含む実射影 200 / compaction 失効 218 / context_edit 失効 233 / 中断・エラー・全ゼロ 245 / 出力込みでだけ超過 257) | pass |
| 1.2 | `docs/spirits-managed-pi.md:264` が usage 基準 + 比 (下限 1・失効・持ち越し) に更新済み、gate 節に chars/4 単独基準の記述残存無し、`fit.ts` に固定言語係数無し (`rg` 0 件) | pass |
| 2.1 | `src/shared/step-confirm-wait.ts` へ移動 (呼び出し側は `commands/register.ts:55` / `routing/register.ts:49`、固定値は `constants.ts` のまま)、`bun test test/routing-integration.test.ts` 含む全 suite pass | pass |
| 3.1 | `constants.ts` に `FIT_CONFIRM_CLEAR` / `FIT_CONFIRM_COMPACT` / `FIT_CONFIRM_DONT_SEND` / `fitConfirmQuestion` / `FIT_BLOCK_CAUSES.userDeclined` / 新 `FIT_GATE_INFLIGHT_NOTICE`、model は `escapeTerminalControlChars` 通過 | pass |
| 4.1 | `rg 'from "\.\./commands' packages/spirits/src/routing` → 0 件、`index.ts:243-255` の遅延 getter、`recordClearBoundary` を `commands/clear.ts:53` へ切出し、`boundaryHandlersWired` / `boundaryCompactionTakenOver` の配線 | pass |
| 4.2 | 確認の 14 テスト (並び順 717/734・3 項目表示 749・時間切れ 766/788/806・Esc 829・明示送らない 850/867・無効時 2 択 884・select throw 900/917・RPC 934・確認中の入力 953)、clock 注入 `{ timeoutMs: 60, slackMs: 20 }` でタイマーモック無し | pass |
| 4.3 | clear 経路の 4 テスト (1275・1316・1342・1360)、境界記録・要約 0 件・apply 待機解放・step/role 不変・`context` ハンドラの除去を実経路で断言 | pass |
| 4.4 | 日本語会話で usage 超えのテスト 1410 (TUI 確認) / 1427 (RPC 先行圧縮)、推算前提の旧 assertions 更新済み | pass |
| 5.1 | 肩代わり 2 回目 1496 (`compactTails` が `["message", "spirits_fit_second_pass"]`、`Already compacted` と entry 解除を実測)、RPC 1543、通常圧縮後は 1 件で拒否 1564、2 回で打ち切り 1606、2 回目失敗 1631 | pass |
| 5.2 | `gateInFlight` → `gateState { inFlight, summaryRatio }` へ拡張 (`router.ts:81-95`)、比付き 213 / 確認中は従来解決 230 / 持ち越し比 1 は比付き 241 | pass |
| 6.1 | 実機確認の証拠 `/tmp/spirits-gate-clear/{evidence.json,judgement.json,gate-clear-check.ts,tmux-run.out}` に `summaryRequests: 0`・`transitionRequests: 1`・`transitionCarriesPreBoundary: false`・`transitionModel: "fake-small"`・`dialogOrderClearFirst: true`。実機 1 回の制限は tasks 6.1 準拠 | pass (WARNING #2 参照) |
| 6.2 | 上記 3 コマンド全て exit 0 を再実行で確認 | pass |

**Spec Coverage**: delta の 8 要件 (MODIFIED 6 / ADDED 2) すべてに実装箇所を特定した。REMVOED/RENAMED は無い。

### Correctness

**Requirement Implementation Mapping** (8/8):

| 要件 | 実装 |
|---|---|
| 振り分け先の収容量に会話を収めるための先行圧縮 (M) | `routing/fit.ts:172-236` `measureFit` (失効判定 `lastInvalidatingPosition`、基準 `calculateContextTokens`、比下限 1、`carriedRatio`)、`routing/register.ts:386-399` 測定、`routing/register.ts:475-515` `FIT_MAX_COMPACTIONS` ループ |
| 圧縮後も収まらないリクエストは送らない (M) | 同上ループの `block(FIT_BLOCK_CAUSES.stillOver, measured)` と `outcome.kind === "error"` 経路 |
| 送らないことを選んだ理由を出す (M) | `constants.ts` `FIT_BLOCK_CAUSES.userDeclined` / `fitBlockNotice`、`routing/register.ts:459-472` (無効時は detail に設定を名指す) |
| 先行圧縮の要約先の解決 (M) | `routing/router.ts:139-160` `gateSummaryModel(..., summaryRatio)`、`routing/router.ts:205-218` `inFlight && summaryRatio !== undefined` のときだけ移動 |
| 自動 compaction の設定を打ち消さない (M) | `routing/register.ts:411-415` (選択肢から compact を除外 + 設定を表示)、`:452-457` (無効時の時間切れは送らない)、`:475` (RPC も拒否) |
| 先行圧縮の在職による入力の拒否 (M) | `routing/register.ts:404` `gateInFlight = true` を確認の await より前に設定、`finally` のみで降ろす (`:517-520`)、`FIT_GATE_INFLIGHT_NOTICE` 共通文 |
| 収容量超過のときに端末で clear・圧縮・送らないの選択を出す (A) | `routing/register.ts:244-270` `fitConfirm` (TUI のみ・`stepConfirmWait` 共用・throw は timeout・Esc は declined)、`constants.ts` `fitConfirmQuestion` |
| clear を選んだときは境界を記録してロールとステップを変えずに送る (A) | `commands/clear.ts:53` `recordClearBoundary`、`routing/register.ts:442-448` (`record()` + `releasePendingApply()` のみ、`endStep` 非呼び、`{action:"continue"}`) |

**Scenario Coverage**: 37 Scenario のうち 36 を実名引用つきテストで確認。1 件のみ间接覆盖 (WARNING #3)。

### Issues by Priority

#### CRITICAL

なし。

#### WARNING

1. **ADDED 要件「収容量超過のときに端末で clear・圧縮・送らないの選択を出す」と実装の分岐が仕様文に無い** — 要件文は「自動 compaction が有効なとき、選択肢は 3 つ … とする (SHALL)」としか書かず、design D5 の「境界契約が未取得の配線 (単体テスト・降格起動・commands 節の失敗) では clear 選択肢を出さない」が仕様に落ちている。実装は `routing/register.ts:411-415` で `boundary === undefined` のとき compact 有効でも 2 択になる。archive 後はこの spec が唯一の正になるので、契約未取得時の 2 択を要件文または Scenario に追記する (`openspec/changes/choose-clear-or-compact-on-role-switch/specs/dual-model-routing/spec.md` の該当 ADDED 要件)。
2. **タスク 6.1 の実機証拠が `/tmp` にしか無く、archive までに失われる** — 証拠は `/tmp/spirits-gate-clear/{evidence.json,judgement.json,gate-clear-check.ts,tmux-run.out}`。リポジトリの慣例は変更ディレクトリ配下に保存している (`docs/spirits-managed-pi.md:216` が `openspec/changes/archive/2026-11-10-add-managed-spirits-commands/evidence/precondition-results.json` を参照)。`openspec/changes/choose-clear-or-compact-on-role-switch/evidence/` へ 4 ファイルをコピーしてコミットする。
3. **Scenario「圧縮はロールと thinking を変えない」の thinking 不変を直接断言するテストが無い** — `packages/spirits/test/routing-fit-gate.test.ts` に `thinking` の出現は 0 件で、ロール不変は 1275 (`routed.model.id === "mid"` / `h.roles.at(-1) === "strong"`) で確認できるが、thinking は `routing-direct-summary-model.test.ts:87,124` の fixture に現れるだけで gate 経路の断言が無い。実装は gate 経路で thinking を触らないため実害は低いが、`routing-fit-gate.test.ts` に「先行圧縮の成立後、会話を送るリクエストの `thinkingLevel` が圧縮前と同じ」を 1 件追加する。

#### SUGGESTION

1. **境界 entry の書き込み元が 2 箇所に残る** — design D5 は記録を `commands/clear.ts` の `recordClearBoundary` に集約したが、`commands/apply-run.ts:542` は今も `pi.appendEntry(CLEAR_ENTRY_TYPE, { at: Date.now() })` を直接書いている (apply-summary 5 chunk 自身も範囲外と記録)。apply 側を `recordClearBoundary` 経由にすると「境界規則の所有者 1 箇所」が完全になる。
2. **テストコメントが旧 Scenario 名を引用している** — `test/routing-fit-gate.test.ts:290` は `spec scenario "圧縮後は送る"`(現行名は「圧縮の成立後は送る」)、`:317` は `"圧縮の成立しなかったことを名指す"`(現行名は「圧縮が成立しなかったことを名指す」)、`:1341` の `"clear 直後の収まる入力"` は delta に存在しない名前。spec 追跡性を保つため現行 Scenario 名へ合わせる。
3. **変更が未コミット** — 実装 12 ファイル・新規 `src/shared/step-confirm-wait.ts`・変更ディレクトリすべてが untracked/unstaged。archive はコミット状態を前提にしないため検証上は問題ないが、同期前にコミットする。

### Coherence

**Design Adherence: 準拠 (逸脱なし)**

- D1: `measureFit(scope: FitMeasureScope): FitMeasurement` が design のシグネチャと一致 (`projection` / `branchEntries` / `dropCount` / `inputText` / `carriedRatio`)。`dropCount` は `system` を除いた会話列に適用し由来 entry との対応を維持 (`fit.ts:126-141`)、基準は host 公開 export `calculateContextTokens` のみで独自の合計処理は無い (`fit.ts:150-157`)。代替案の固定言語係数も無し。
- D2: 比専用の取得口は増やさず `gateInFlight` を `gateState { inFlight, summaryRatio }` へ拡張、非活性値は `undefined` (`router.ts:81-95`、`register.ts:310-312`)。確認待ち受け中は `undefined` のまま (`register.ts:340-344`)。
- D3: `stepConfirmWait` は本体・シグネチャ・固定値を変えず `shared/step-confirm-wait.ts` へ移動。commands / routing の両方が同一経路。
- D4: 確認は gate ハンドラ内の `ctx.ui.select`、TUI のみ、並び順は `phase.stepStartedByInput()`、無効時は圧抜き 2 択 + 設定表示、throw は時間切れ相当、Esc は `userDeclined`、RPC は確認なし。表示 3 項目は `fitConfirmQuestion` に揃う。
- D5: `registerDualModelRouting` の 4 引数目は getter (`RoutingFitDeps.fitBoundary`)。`index.ts` が `boundaryHandlersWired` 之後のみ契約を返し、契約オブジェクトは読むたびに構成。`record` は切出し済み関数だけで `phase.endStep()` を呼ばない。`routing` → `commands` import 0 件。
- D6: 2 回目の条件は `boundaryTakenOver()` の真偽のみ、`FIT_SECOND_PASS_ENTRY_TYPE` は `constants.ts` の 1 箇所、回数は `FIT_MAX_COMPACTIONS = 2`。
- D7: 在職は閾値超過判定直後に立ち `finally` で下りる。新しい状態フラグは追加せず、通知文を「checking the conversation before the next request」へ書き換え。
- D8: `userDeclined` を既存 `block()` の新 cause としてのみ追加、無効時の時間切れは既存 `compactionDisabled`。
- D9: テストは fake host の usage 付き応答と `{ timeoutMs, slackMs }` 注入で駆動、タイマーモック無し。

**Code Pattern Consistency: 逸脱なし** — 新規定数はすべて `constants.ts`、shared 移動モジュールは既存の `shared/change-root-answer.ts` の doc 様式に統一、テストは既存 4 ファイルに拡張、docs の gate 節は実装と同時に更新。`bun run check`(biome + 2 systems の tsc) と `architecture-conventions` 系テストが green で、層規約・命名・ファイル配置の逸脱は検出されなかった。

### Final Assessment

CRITICAL 無し。WARNING 3 件 (仕様に落ちていない選択肢分岐 1、実機証拠の保存場所 1、thinking 不変の直接断言欠落 1) と SUGGESTION 3 件。**タスク 12/12・全 8 要件・37 Scenario 中 36 を実測確認、`bun run check` / `bun test 2656` / `test-clean-env.sh` / `openspec validate --strict` すべて exit 0** のため、archive は可能な状態。ただし WARNING #1 (spec への契約未取得時の追記) と WARNING #2 (`/tmp` の実機証拠を変更ディレクトリへコピー) は archive 前に処理するのが望ましい。