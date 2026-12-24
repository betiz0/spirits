# Proposal

## Why

深い検証のレポート保存は、会話を途中で止めると正しく終わらない。続きを待つ印はセッション記録に残るのに、引き取りは `reload` のときしか走らず、`spirits --continue` / `--session` / `/resume` / `/fork` で開き直した会話では保存手段が出ず、通知も出ない。一方、保存できた後も検証の窓が開いたまま残り、続きの run の応答は内容を問わず完成版として保存されるため、修正の報告や無関係な回答が `d-verify<N>.md` として増える（実例: `openspec/changes/archive/2026-12-22-run-launcher-on-bundled-bun/` の `d-verify2.md`・`4`・`5`・`8`・`10`）。

## What Changes

- **完成したら閉じる (BREAKING)**: 完成したレポート（本文のコードフェンスの外に `### Verdict` の見出しがあるもの）が保存手段または自動保存で書かれ、その run が host の verdict で完了と判定されて終わったら、深い検証を閉じる。閉じる処理は別のワークフローを始めたときと同じもの（保存手段を外す、対象を外す、印を下ろして記録する）を使い、run 終端の表示・保存先の通知・失敗の型の記録の後に行う。いま「run の settle では閉じない」という無条件の規則に例外が増えるため、完了した run が完成版を書いた時点以降、保存手段は見えなくなる。
- **印の引き取り (BREAKING)**: `session_start` で reason で分けず、現在の枝の最新の `spirits_verify_continuation` 記録が「待っている」場合に引き取る。引き取り後の動き（窓の再開、対象の据え付け、遅延した通知）は今の `/reload` と同じ。これまでは `reload` 以外の開始では引き取らなかったため、`--continue` / `--session` / `/resume` / `/fork` で開き直した会話でも保存手段が出る。
- **続きの応答の自動保存に条件 (BREAKING)**: 検証ステップが閉じた後の run では、本文が完成したレポートのときだけ自動保存し、印を下ろす。それ以外では保存せず印を残す。中断・エラーで終わった続きの run にも同じ条件を使う。検証ステップが開いている run の自動保存と、保存手段の失敗した本文の自動保存は変えない。完成していない本文を保存した場合は閉じず、その保存は印と後続の完成版の保存機会を消費しない（保存手段の成功も失敗本文の代替保存も同じ）。保存が成功しても、その run が中断・エラーで終われば閉じずに印を立てる。
- **文言 (BREAKING)**: 引き取りの通知（対話用と stderr 用）を「次の応答がレポートとして保存される」から「完成したレポートが保存される」意味に直す。同梱スキル `sprt-opsx-verify-deep` の保存と印の説明を新しい動きに合わせ、`metadata.version` を 1.18 から 1.19 に上げる。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `verification-report-saving`: 「検証のコンテキストのあいだ保存手段を有効にする」（完成したら閉じる）、「終わらなかった run は続きを待つ印を残す」（続きの自動保存に完成条件）、「続きを待つ印はセッションに残り /reload をまたぐ」を削除し、新要件「続きを待つ印はセッションに残り、会話を開き直しても引き取る」で置き換える（reason 非依存の引き取り）。これらと文言が矛盾する既存要件も MODIFIED に加える：「深い検証のレポートは spirits が自動で保存する」（続きの run は完成したレポートだけ、保存手段の成功の抑止は当該 run だけ）、「自動保存する本数を run と検証の窓で数える」（同じ検証の窓が二度書かない対象を自動保存の本文に限る）、「終わらなかった run を host の verdict で決める」（続きの run の完成版が次の番号へ入るシナリオの WHEN）。これらの既存シナリオの名前は変えない。

## Impact

- 影響コード: `packages/spirits/src/verify/register.ts`（印の引き取り、完成の判定、run の verdict による閉じ）、`packages/spirits/src/constants.ts`（引き取り通知の文言、`VERIFY_REPORT_HEADING_VERDICT` の利用）、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`（保存と印の説明）。`routing/phase.ts`、`verify/pin.ts`、`verify/prompt.ts`、`verify/save.ts`、`verify/change-root.ts` は変えない。
- テスト: `packages/spirits/test/verify-report-register.test.ts` の既存の形に足すか置き換える。続きの応答に見出しの無い本文を使っている既存テストは見出し付きの本文に直す。
- ホストの公開面への依存（使う exports）: 変更なし。`session_start` / `session_tree` / `agent_end` / `agent_before_settle` / `agent_settled` の既存のイベントと `ctx.sessionManager.getBranch()` / `pi.appendEntry` / `pi.getActiveTools` / `pi.setActiveTools` のみを使う。ホストへの差分は 0 件のまま。
- 固定値・配布物への影響: 新しい定数・設定項目・依存は追加しない。`VERIFY_REPORT_HEADING_VERDICT`（既存）の利用のみ。ただし配布 bundle の中身は変わる: 引き取り通知の 2 定数（`verifyReportContinuationRestoredNotice` / 同 `StderrNotice`）の文言と、同梱スキル `sprt-opsx-verify-deep` の本文・`metadata.version`（1.18 → 1.19）。モデル向けの説明文なので、自動テストは増やさない。
