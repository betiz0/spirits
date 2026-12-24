## Verification Report: fix-deep-verify-report-window

### Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 13/13 tasks done; 3 requirements (ADDED 1 / MODIFIED 2) all implemented, 1 removal confirmed (baseline found, behavior gone) |
| Correctness  | 3/3 requirements mapped to `verify/register.ts` + `constants.ts`; 23/24 ADDED+MODIFIED scenarios covered by tests, 1 partially covered |
| Coherence    | Design Decisions 1-5 すべて追従、コードパターン逸脱なし。ただし README の挙動記述が変更前に残る |

検証対象: `openspec/changes/fix-deep-verify-report-window`（実装は未コミットの作業ツリー: `packages/spirits/src/verify/register.ts`、`src/constants.ts`、`src/harness/bundled-skills/sprt-opsx-verify-report-deep` 系 SKILL.md、テスト 3 ファイル）。

### 再実行して確認した事項（タスクの自己申告に留めない）

| 検証 | 結果 |
|------|------|
| `bun run check`（root） | exit 0（biome / tsc scripts / tsc spirits） |
| `cd packages/spirits && bun test` | 2674 pass / 0 fail（169 files） |
| `bash scripts/test-clean-env.sh check test install` | exit 0（`all suites passed with no spirits or pi variables`、install 171 passed） |
| `openspec validate fix-deep-verify-report-window --strict` | exit 0（`Change 'fix-deep-verify-report-window' is valid`） |
| tasks の検証コマンド（`-t "continuation"` 等 6 セレクタ） | すべて exit 0 かつ実際にテストが一致（一致数 7/9/7/2/6/1、0 件の黙合格納なし） |
| tasks 5.3 実機証拠 | `evidence/integration-window-evidence.json` の `allHolds: true`、claims 9/9 true。process A で中断 → `d-verify1.md`、process B は `run-fdv.ts:234` の `launch(["--continue"])` で印を引き取り `d-verify2.md`、修正指示の run は保存手段なし（`fix-run-has-no-save-tool`、`fix-instruction-wrote-no-d-verify3`）、告知は `from here only a completed report will be saved` |

### Completeness

**Task Completion**: 13/13（`progress.remaining = 0`）。5.1 / 5.2 / 5.4 は本検証で再実行して再現、5.3 は変更ディレクトリの `evidence/`（`integration-window-evidence.json` + 駆動スクリプト `run-fdv.ts` + `build-bundle.ts`）に証拠あり。

**Spec Coverage**（delta: MODIFIED 2 / ADDED 1 / REMOVED 1 / RENAMED 0）

- MODIFIED「検証のコンテキストのあいだ保存手段を有効にする」: 基準 7 シナリオを全維持し 2 追加。実装は `register.ts:1188`（`agent_settled` 非中断で `completedReportWritten` を見て `closeWindow()`）、`register.ts:221`（完成判定）、`register.ts:1321`（保存手段経由の完成保存）。
- MODIFIED「終わらなかった run は続きを待つ印を残す」: 基準 8 シナリオを全維持し 2 追加。実装は `register.ts:786` の早期 return に `(!candidate.deep && failedBody === undefined && !completedReport(body))` を追加（ステップが開いている run と保存失敗本文は条件外 = Decision 2 と一致）。
- ADDED「続きを待つ印はセッションに残り、会話を開き直しても引き取る」: `adoptContinuationRecord(ctx)` から reason ガードを削除（`register.ts:653-656`）、`session_start` の `closeWindow(false)` → `adoptRestoredStep()` → 引き取りの順序は不変（`register.ts:1212-1214`）。`new` は記録ゼロで no-op。
- REMOVED「続きを待つ印はセッションに残り /reload をまたぐ」: 基準は `openspec/specs/verification-report-saving/spec.md:818`（5 シナリオ、うち「reload 以外の開始では印を引き取らない」）で読み出し可能。該当挙動は消滅を確認 — `src/verify/` に `reason !== "reload"` は残らず（`SessionStartReason` import も削除）、テストは startup / resume / fork で逆方向（引き取る）を主張（`verify-report-register.test.ts:1810` ループ）。旧挙動を今も実装している経路は無い。

MODIFIED 2 要件のシナリオ名集合を main spec と機械比較し、dropped 0（archive 時のシナリオ消失リスクなし）。`openspec validate --strict` exit 0 もこれと整合（メモに残っていた 5.4 の BLOCKED は解消済み）。

### Correctness

**Requirement Implementation Mapping**

| 要件 | 実装 | 判定 |
|------|------|------|
| 検証のコンテキストのあいだ保存手段を有効にする（完成したら閉じる） | `register.ts:294-302`（`completedReportWritten`）、`register.ts:1163-1167`（中断でフラグ解除）、`register.ts:1184-1188`（失敗の型の記録の後で閉じる）、`register.ts:583-589`（`closeWindow` が保存手段取消・`pin.clear()`・印の記録 Down を一元化） | 一致。デフォルト検証を閉じないため保存手段側は `prefix === VERIFY_REPORT_AUTO_SAVE_PREFIX` で限定（`register.ts:1321`）し、自動保存側は `candidate.kind === "settled"` 限定（`register.ts:805-810`）— 「その run が中断されずに終わった」条件と符合 |
| 終わらなかった run は続きを待つ印を残す（続きの自動保存に完成条件） | `register.ts:215-222`（`sections` でフェンス外の `### Verdict`）、`register.ts:783-788` | 一致。`digest.ts` と同一見出し・共有走査でフェンス規則を複製していない |
| 続きを待つ印はセッションに残り、会話を開き直しても引き取る | `register.ts:641-700`、`constants.ts:1379-1395`（通知文言） | 一致。引き取れない記録は `continuation was lost` を告知し保存しない（テスト 1916） |

**Scenario Coverage**（24 シナリオ中 23 をテストで確認）

- 完成系: `verify-report-register.test.ts:1438`（保存手段 → 閉じる／以降増えない）、`:1467`（自動保存 → 閉じる／開き直しは次番号）、`:1500`（未完成本文は閉じない）、`:1525`（中断 run は閉じない）、`:1543`（閉じる前に失敗の型を記録）
- 続きの条件: `:1341`（フェンス内引用は完成ではない＝無関係回答は保存せず印は立つ）、`:1375`（完成版は次番号で印を下ろす）、`:1401`（保存失敗本文は見出し条件の対象外）、`:1310`（続きも中断なら印が残る）
- 引き取り: `:1755`（reload）、`:1810` ループ（startup / resume / fork）、`:1857`（new は no-op）、`:1876`（新旧文言の切替 assert）、`:1916`（引き取れない印）
- 既存の保持系（既定/深い検証の開封、別ワークフローで外れる、空応答、注記なし）は既存テストがそのまま維持（2674/0）

### Coherence

**Design Adherence**: Decision 1（`sections` + `VERIFY_REPORT_HEADING_VERDICT`、`digest.ts` の節抽出は再利用しない）/ Decision 2（条件は閉じた step の answer だけ、失敗本文と open step は例外）/ Decision 3（`completedReportWritten`、中断で解除、`recordSavedFailurePatterns` の後で `closeWindow()`）/ Decision 4（reason を読まない、`closeWindow(false)` と `adoptRestoredStep` の順序不変）/ Decision 5（対話・stderr 通知の文言と SKILL.md）— すべて実装が追従。`proposal.md` が不変と書いた `routing/phase.ts`、`verify/pin.ts`、`verify/prompt.ts`、`verify/save.ts`、`verify/change-root.ts` は差分ゼロ（`git diff --stat` で確認）。新規定数・依存・設定項目もゼロ。

**Code Pattern Consistency**: `verify → shared/markdown-sections` は既存の層規則内（architecture 規約テスト含むスイート通過）、JSDoc の仕様参照は同ファイルの書式どおり、SKILL.md の `version` を 1.18 → 1.19 に更新し `bundled-skills.test.ts` の assert も更新済み。逸脱なし。

### Issues by Priority

**CRITICAL（archive 前に必須）**: なし。

**WARNING（対応推奨）**

1. `README.md:137` が削除した挙動を今も書いている。`a runtime ... takes it back on a `session_start` whose reason is `reload``、`No other start takes it back (a new session, a resume, a fork never ran that verification)`、`an unrelated question typed while the mark stands gets its answer saved as a report too` は、ADDED 要件「reason 非依存の引き取り」と MODIFIED 要件「完成したレポートでない本文は保存しない」と正面から矛盾し、REMOVED 要件の基準挙動をそのまま主張している。完成版の保存で深い検証が閉じる規則にも触れていない。
   推奨: `README.md:137` を書き換え、(a) 枝の最新記録による引き取り（`/reload`・`--continue`・`--session`・`/resume`・`/fork` を問わない）、(b) 続きの自動保存は `### Verdict`（フェンス外）を持つ本文だけ、(c) 完成版が書かれて中断せずに終われば窓が閉じ、以後の応答は系列に混ざらない、の 3 点を反映する。
2. ADDED シナリオ「別のワークフローに進めば印も消える」の THEN がテストで未検証。実装は `register.ts:1032`（別ワークフローの入力）と `register.ts:1222`（`session_tree`）で `closeWindow()` の既定 `keepsRecord = true` から `setMark(false)` の記録を書く（`register.ts:583-585`）が、既存テスト（`verify-report-register.test.ts:227`、`:244`）は保存手段が外れることだけを見ており、「印を下ろしたことがセッションに記録される」「より古い記録が新しい runtime で引き取られない」を assert していない。
   推奨: `/opsx-apply` 入力または `session_tree` のあとに `VERIFY_CONTINUATION_ENTRY_TYPE` の最新記録が `awaitingContinuation: false` であることを確認するテストと、その記録を新しい runtime に `session_start` させて保存手段が出ないことを確認するテストを 1 本ずつ追加する。

**SUGGESTION**

1. `packages/spirits/test/verify-report-register.test.ts:1750-1754` のコメントが旧基準（`session_start` の reason が `reload` のときに読む、design Decision 17）のままで、reason 非依存になった実装とずれている。コメントを引き取り基準（現在の枝の最新記録）に合わせる。
2. 「閉じるのは run 終端の表示・保存先の通知が済んだ後」を自動保存経路で assert する単体テストが無い（`register.ts:1188` の閉じは失敗の型の順序のみ `:1543` でテスト、表示・通知の順序は `evidence/integration-window-evidence.json` の `noticesB` と claims に依存）。閉じる run で `the verification report was saved automatically to ...` が 1 回出たうえで保存手段が外れることを見るテストを 1 本追加すると、単体で回帰を守れる。

### Final Assessment

No critical issues. 2 warning(s) to consider. Ready for archive (with noted improvements). 2 suggestion(s) to consider.

- 適用したすべてのチェック（Task Completion / Spec Coverage / Requirement Implementation Mapping / Scenario Coverage / Design Adherence / Code Pattern Consistency）は実行済みで、Not verified は 0 件。
- archive 前に定量確認済みのリスク: MODIFIED 2 要件から基準シナリオの欠落 0、`openspec validate --strict` exit 0、`bun run check` exit 0、`bun test` 2674/0、`test-clean-env.sh check test install` exit 0。
- 残る実質的な作業はドキュメント 1 箇所（README）と、ADDED の 1 シナリオに対する記録アサートの追加。
