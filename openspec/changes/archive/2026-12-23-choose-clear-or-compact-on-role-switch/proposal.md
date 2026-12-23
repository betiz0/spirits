# Proposal

## Why

収容量 gate の測定は文字数÷4 の推算で、日本語の会話は実際の半分ほどにしか見積もられない。しかも `/spirits-clear` 済みの会話では最初の圧縮が `boundaryCompactionResult` の肩代わりになり実量が縮まないため、2026-12-12 の実セッションで provider の `context_length_exceeded` が観測されており、原因はこの形で gate が「収まった」と誤判して送ったことと推定される。閾値を越えたと判定された入力の現行動作は利用者が選択できず、自動圧縮または拒否のいずれかになるため、「消して送る」という最も自然な回避をその場で行えない。

## What Changes

- 測定の基準を usage に変える。(A2, A3, A4)
  - 最新の clear 境界より後の会話だけを数え、その範囲の最後の compaction と context_edit より後にある有効な応答の usage を基準に、それより後のメッセージを推算で足す。
  - 推算には「usage ÷ 同じ範囲の文字数÷4 の推算」の比を掛ける (比は 1 未満にしない。固定の係数や設定は増やさない)。
  - 圧縮後の再測定と先行圧縮の要約先解決の判定には、圧縮前に得た比を使う。有効な usage が無ければ今の文字数÷4 のまま。
- **BREAKING** 対話端末で、閾値超過の gate 対象入力に確認画面を出す。(A5, A6) 応答するモデル・閾値・測った量を示し、入力がステップを始めたときは clear、圧縮、送らない、それ以外は圧縮、clear、送らないの順。時間切れは圧縮して送り、Esc は送らない。待ち時間と時間切れ/Esc の区別は既存のステップ開始確認の仕組み (`stepConfirmWait`) を `shared/` へ移して共用する。RPC では確認を出さず自動圧縮のまま。
- clear して送る経路を新設する。(A8) `/spirits-clear` と同じ境界を記録し、待機中の `/spirits-apply` があれば同じく解く。ロールとステップは変えず、gate からの圧縮はない。境界の記録と境界より後の範囲の取得は `index.ts` から routing へ渡す (routing から commands を import しない)。
- 圧縮して送るは圧縮後に測り直し、肩代わりの圧縮でまだ閾値を越えているときだけ続けてもう 1 回圧縮して測り直す。圧縮は最大 2 回。(A9) 越えたまま・失敗時は今の拒否の経路を使い、RPC の自動圧縮も同じ動きにする。
- 送らないは今の拒否の経路に「利用者が選んだ」理由を足して使う。(A10)
- 自動 compaction 無効時は選択肢を clear と送らないの 2 つにし、時間切れは送らない。RPC は今の拒否のまま。(A11)
- 確認中に届いた入力は今の `gateInFlight` を確認の前に立てて同じ経路で断る。通知文は確認中と圧縮中のどちらでも通じる文にし、新しいフラグは作らない。(A12)

## Capabilities

### New Capabilities

- なし。

### Modified Capabilities

- `dual-model-routing`: 先行圧縮の測定を usage 基準へ変更し、対話端末での clear / 圧縮 / 送らない の選択確認を追加する (**BREAKING**: 対話端末の閾値超過入力の動作が自動圧縮で送信から選択になる)。変える既存要件は「振り分け先の収容量に会話を収めるための先行圧縮」「送らないことを選んだ理由を出す」「先行圧縮の要約先の解決」「自動 compaction の設定を打ち消さない」「先行圧縮の在職による入力の拒否」の 5 件に加え、2 回目の圧縮との矛盾解消のため「圧縮後も収まらないリクエストは送らない」も 1 回の圧縮を前提とした文言から最大 2 回の前提へ変更する。これ以外の要件は文言が矛盾する場合だけ変える。確認画面は新要件として同 capability に追加する。

## Impact

- 実装: `packages/spirits/src/routing/fit.ts` (usage 基準の測定と比)、`routing/register.ts` (確認画面、2 回の圧縮、clear 経路、`gateInFlight` を確認前に立てる)、`routing/router.ts` (`gateSummaryModel` の判定を比付き推算に)、`commands/register.ts` (`stepConfirmWait` を `shared/` へ移す)、`constants.ts` (確認の選択肢・通知文)、`index.ts` (境界の記録・境界より後の範囲取得・肩代わり発生事実の注入)。
- テスト: `test/routing-fit.test.ts`、`test/routing-fit-gate.test.ts`、`test/routing-direct-summary-model.test.ts` に追加・置換 (肩代わりで縮まない形を必ず 1 件)。
- 文書: `docs/spirits-managed-pi.md` の gate の節と `fit.ts` の「chars/4 は過大に出る」説明の実態化。
- ホストの公開面への依存 (使う exports): 既存の `registerVirtualModel` / `input` / `session_before_compact` / `context` / `ctx.compact()` / `ctx.ui.select` (timeout と signal 付き) / `ctx.ui.notify` / `ctx.sessionManager.buildSessionProjection()` / `getBranch()` / `pi.appendEntry` に加え、assistant メッセージの `usage` 射影 (ホストの公開型 `AssistantMessage.usage`) を読み、基準トークンはホストの公開 export `calculateContextTokens` から得る。新しい host export は要求しない。
- 固定値・配布物への影響: `constants.ts` に追加する (2 回目圧縮用の custom entry 型 `FIT_SECOND_PASS_ENTRY_TYPE`、`FIT_BLOCK_CAUSES.userDeclined`、確認の選択肢ラベルと確認文の定型、`FIT_GATE_INFLIGHT_NOTICE` の新文面)。配布物側は新しい設定項目、互換ランナーの項目、Pi 本体の変更は行わない。
