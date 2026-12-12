## 検証レポート: show-verify-report-at-run-end

スキーマ `spec-driven`（repo-local、root `/home/betiz/projects/spirits`）。成果物は proposal / specs / design / tasks の 4 点が揃い、`openspec validate show-verify-report-at-run-end --strict` は「有効」（本検証で再実行）。仕様差分は MODIFIED 1 件 + ADDED 2 件で、REMOVED / RENAMED はなし（したがって削除・改名チェックは対象外、正確性チェックは適用対象）。

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 18/18 タスク完了・残 0、要件 3 件（MODIFIED 1 / ADDED 2）すべてに実装対応 |
| 正確性 | 要件 3/3 に対応実装、シナリオ 20 件 중 実装+テスト/実測でカバー 18・未カバー 1（警告）・一部 1（提案） |
| 一貫性 | design Decision 1-9 に準拠、軽微な逸脱 3 件（提案）。本仕様側の未更新の文 1 件（警告） |

未検証のチェックはなし（タスク追跡あり・仕様差分あり・design ありで、全部実行できた）。

### 実行した検証と結果

- `bun run check`（ルート）: biome / `tsc -p tsconfig.scripts.json` / `packages/spirits` の `tsc --noEmit` とも報告 0 件
- `bash scripts/test-clean-env.sh check test`: **2022 pass / 0 fail**（141 ファイル、PI_*・SPIRITS_* なしの環境）
- 対象 10 ファイルの明示実行: 226 pass / 0 fail（`verify-report-transcript` / `-register` / `-save` / `-tool` / `-pin` / `-nudge` / `constants-verify-report` / `architecture-conventions` / `bundled-skills` / `extension-degradation`）
- tasks 5.1 の `rg "TUI はツール結果行に全文"` → 0 件、tasks 5.3 の `rg "shows the same saved body on the tool result line"` → 0 件、`saved-body-display-modes`（`scripts/managed-pi-compat/verify-report.ts:1229-1230`）は「ツール行は host 既定の `FALLBACK_PREVIEW_LINES`(10) プレビュー、全文は run 終端の entry」と申告
- 互換ランナーの実測（`evidence/managed-pi-compat-result.md` / `evidence/verify-report.json`）: confirmed 46 / failed 0 / not-run 3（既存の既知 3 件: agent dir write-back・settings write・direct execute probe）、`all-holds: true`

### 完全性

**タスクの完了**: `taskTrackingConfigured: true`、`progress` は 18/18・remaining 0、`unavailableTrackingFiles` なし。全項目に実際の成果物が対応している（1.1-1.2 = `docs/architecture/convention-registry.md` の `registry:layers` に `host:pi-tui` と本文・例外文の更新＋`packages/spirits/test/architecture-conventions.test.ts:88-98` と fixtures、2.1 = `packages/spirits/src/constants.ts:1451,1459`、3.1-3.2 = `verify/register.ts:229,554,950,1085-1096,1146-1157`、4.1-4.6 = `verify/transcript.ts` と `test/verify-report-transcript.test.ts`、5.1-5.3 = SKILL.md 1.14 / `docs/spirits-design.md:227-228` / compat 申告、6.1-6.4 = 上記の実行結果と `evidence/tmux/`）。

**仕様範囲**: MODIFIED「レポートを先に保存し保存済み本文をモード分担で表示する」→ `packages/spirits/src/verify/transcript.ts:73-92`（`agent_before_settle` で保存受受を取り、disk から読み戻し、TUI 限定で `appendEntry`）と `verify/register.ts:229`（`pendingDisplay`）・`1085-1096`（保存ツールだけが受受を書く）・`950`（`agent_settled` が成果を問わず消す）。ADDED「検証レポートの画面表示は保存規則に依存しない」→ `verify/tool.ts` は無変更、自動保存・フォールバックは素の `save` を使い受受を書かない（`register.ts:1079-1084` のコメントと実装）、登録は try/catch（`register.ts:1144-1158`）で読み戻し失敗は entry なし・run は成功。ADDED「検証レポートの画面表示はホストの公開面だけを使う」→ import は公開 entry point のみ（`transcript.ts:24-39`）、`renderResult` は repo 中に存在せず（`rg` はコメント 2 件だけ）、層の許可は正本・本文・検査・fixture が同一変更で揃っている。

### 正確性（要件実装マッピングとシナリオ）

MODIFIED の 17 シナリオと ADDED の 3 シナリオ、計 20 件の対応:

- 保存成功時に画面レポートを保存済み本文から作る / TUI は全文を表示する → `transcript.ts:80-91`（読み戻し）、`transcript.ts:118-133`（`Box` + `Text(保存先)` + `Markdown(本文)`、`expanded` 無視）、テスト「a saved report is read back off the disk…」「the renderer draws the destination over the whole body, closed」、実測 `evidence/tmux/01-default-verify.txt`・`02-deep-verify.txt`（末尾マーカーがブロックに出る＝10 行プレビューでは出ない行）
- RPC と JSON は全文を運ぶ / print は保存のみ行う → 変更なしのツール結果経路＋`transcript.ts:77` の mode gate、テスト「rpc / print / json appends no report entry」、compat の `saved-body-on-tool-result-event`（all-holds true）
- 自動保存 / 中断 / 保存失敗（フォールバック含む）で出さない → 受受が書かれないことで gate（`register.ts:1079-1092`）、テスト「an auto-saved run appends no block」「an interrupted run appends no block」（`agent_settled(aborted)` 経路と `outcome: aborted` 経路の両方）「a run whose save failed appends no block, fallback save included」＋`verify-report-register.test.ts` の対応 3 件、実測 `evidence/tmux/03`・`04`
- 1 run 高々 1 ブロック / 督促で続いた run だけ / ステップ閉鎖後の run / 中断 run の保存を次の run に出さない → 受受の即消費（`register.ts:1150-1154`）と `agent_settled` の消去（`950`）、テスト「a run that saves twice keeps its last destination」「one run that reaches the boundary twice appends one block」「the run a save nudge continued is the one that shows」「the run that saves after the deep verification's step closed gets its block」「a stopped run's save does not surface at the next run's boundary」
- 既定の検証も同じ表示規則 / 読み戻せないときは何も出さない / TUI 以外で entry が増えない → テスト「the default verification's report is shown by the same rule」「a report that cannot be read back shows nothing and fails nothing」「rpc / print / json appends no report entry」
- 表示の失敗は保存を変えない → テスト「a runtime that refuses renderers keeps the save layer and gains no subscription」＋既存の保存系スイート無変更 pass（4.6）
- 層の検査が通る / ツール結果行の表示は変えない → `architecture-conventions.test.ts:88-98`＋`evidence/tmux/01` のツール行 10 行観測

**警告**

1. **シナリオはカバーされていません: 「別ブロックはモデルのコンテキストに入らない」**（delta `specs/verification-report-saving/spec.md:66-70`）。実装は custom entry の追記（`transcript.ts:91`）で、host が LLM コンテキストへ投影しない性質に依存するが、新しい entry 型 `spirits_verify_report_transcript`（`constants.ts:1451`）に対してその性質を直接確かめた検査がない。同種のことを実 pi のセッションへ問い合わせて実証する型がプロジェクトに既にある。
   推奨: `packages/spirits/test/verify-report-transcript.test.ts` に `packages/spirits/test/harness-intent-transcript.test.ts:771-790` と同じ形のケースを追加する（`./pi-runtime/session-manager.ts` の `SessionManager` と `sessionEntryToContextMessages` を使い、保存成功→`agent_before_settle` で格納された entry を `sessionEntryToContextMessages(stored[0])` が `[]` と返すことを Assert）。意図表示側が `runId` を data に持つ形のままなので、data が `{ path, content }` の新 entry では改めて確認が必要。

**提案**

2. **シナリオ「会話を再開すると記録から描画される」は一部カバー**: `transcript.ts:71` の登録はセッション開始ごとにあり、記録側の entry も残る（`verify-report-transcript.test.ts:247-261` が `displayedOn(branch)` を 1 と見る）が、復元した entry をレンダラーが実際に描く所は通っていない。意図表示側も同じ型の実証をしており、実害は小さい。
   推奨: 「a reload does not repeat the run before it」の復元 entry（`restored-*`）へ `rendererOf(second.pi)` を 1 回通し、`検証レポート` と本文が出ることを 1 行で Assert する。
3. **`boundaryWasAborted` が host の型を捨てている**（`transcript.ts:99-105`）: host の `AgentBeforeSettleEvent` は `BoundaryState` 経由で `outcome: AgentActivityOutcome` を持つ（`node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:806-819`）ので、`unknown` への cast は不要。同じ層の `verify/register.ts:1020` は `event.outcome === RUN_OUTCOME_ABORTED` を型付きで読んでいる。
   推奨: `if (path === undefined || event.outcome === RUN_OUTCOME_ABORTED) return undefined;` に置き、`boundaryWasAborted` と `RUN_OUTCOME_ABORTED` の `unknown` 経路を消す（挙動は不変、テストの `outcome: "aborted"` ケースもそのまま通る）。

### 一貫性

**設計の遵守**: Decision 1（entry 表示、`renderResult` 追加なし）・2（disk から読み戻し、画面だけ制御文字を無害化しファイルは変えない `transcript.ts:129`）・3（`pendingDisplay` 受受。`runId` 鍵・Map は残存なし）・4（`agent_before_settle` だけ。`agent_settled(aborted)` への配線なし）・5（重複排除は消費で決める。Set・セッション記録走査なし）が実装で確認できた。意図表示が持つ `shown` Set・記録走査・`entry.data.runId`・`routing` への型依存は `transcript.ts` に一切なく、design Decision 3 の「置き換えで消えるもの」と一致。Decision 6（失敗時の本文表示はモデル側手順のまま）は SKILL.md の diff が表示の所在の文と `version: "1.14"` のみで、手順文が無変更なこと、Decision 7（固定値を `constants.ts:1451,1459` に置き `INTENT_TRANSCRIPT_ENTRY_TYPE` と並べる位置）も一致。Decision 8（`verify/` に置き `harness/intent` を import しない）・9（規約正本と検査を同一変更で更新、fixture も更新）は層検査の pass で裏付き。Risks の「上限は設けない」どおり上限なしで、`evidence/tmux/README.md` が Open Question（数百行のスクロールバック圧）を実測未了として明記している。

**コードパターンの一貫性**: 新規 `verify/transcript.ts` は `harness/intent/transcript.ts` と同じ型（先頭の設計説明コメント、renderer を購読より先に登録、mode gate、`Box`+`Text`+`Markdown`、例外で `undefined`、画面境界の無害化）で、定数・テスト命名・コメント文体も同じ層の既存コードに沿っている。逸脱は上記 3 の型捨て cast のみ。

**警告**

4. **本仕様の別の要件が新しい表示元と食い違う**: `openspec/specs/verification-report-saving/spec.md:407`（「レポート本文は保存の先にチャットへ出さない」）は「画面の検証レポートはツール結果から作り」と言うが、本変更の MODIFIED 要求と design Decision 2 は画面レポートを「run の終端で保存先ファイルを disk から読み戻して作る」へ移した。本変更の仕様差分はこの要件を触っていないため、アーカイブして本仕様へ同期すると同じ capability 内に相反する 2 文が残る。
   推奨: delta に同要件の MODIFIED ブロックを追加し、当該文を「画面の検証レポートは保存先ファイルから作り、チャットへ先行する全文出力を前提にしてはならない」へ置き（既存 2 シナリオはそのまま保持）、`openspec validate show-verify-report-at-run-end --strict` を再実行する。

**提案**

5. **proposal が design の切替後の実装と 2 点ずれている**（挙動に影響なし、アーカイブ記録に残る点のみ）: `openspec/changes/show-verify-report-at-run-end/proposal.md:38` は使う host 公開面として `sessionManager.getBranch` を挙げるが、案 B（tasks 3.2）で記録走査は消え、本変更のコードは呼ばない（`verify/` 内の `getBranch` は既存の `register.ts:580` の継続記録だけ）。同 `proposal.md:26-28` の Modified Capabilities は MODIFIED 1 件しか述べず、delta が ADDED する 2 要件（保存規則非依存・公開面のみ）に書いていない。
   推奨: 該当 2 行をdelta・実装に合わせて更新する（`getBranch` を Impact から落とすか「既存の継続記録の読み取り」と明記し、ADDED 2 要件を追記）。
6. **実装がまだ未コミット**: 変更のコード（`verify/transcript.ts`、`test/verify-report-transcript.test.ts`、fixture、計 12 ファイルの変更＋4 項目の untracked）が作業ツリーにあり、`evidence/managed-pi-compat-result.md` の計測 bundle は commit `4e8be556` 基準・`clean=false`（untracked 4）で記録されている。アーカイブ前に本変更のファイルをコミットすれば、計測対象が特定の commit として再現できる。
   推奨: コミットメッセージ `feat(spirits): 検証レポートを run 終端のブロックで全文表示` で本変更のファイルだけを stage してコミットする（`git add` は対象パスを明示）。

### 最終評価

重大な問題はありません。考慮すべき警告は 2 つあります（① 新 entry 型の LLM コンテキスト非投影の検査缺失、② 本仕様 `spec.md:407` の表示元の文が新しい規則と矛盾）。検討すべき提案が 4 件あります（復元 entry の描画テスト、`event.outcome` の型付き読み、proposal の 2 か所の追随、実装のコミット）。アーカイブの準備ができました（改善点が指摘されています）。

なお tasks の Workflow follow-up どおり、深い検証（`d-verify<N>.md`）を通してからアーカイブしてください。このレポートは既定の検証（`/opsx-verify`）として実行した結果です。