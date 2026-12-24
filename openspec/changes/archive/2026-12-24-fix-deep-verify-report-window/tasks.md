# Tasks

## 1. 完成の判定と続きの自動保存への条件付け

- [x] 1.1 `packages/spirits/src/verify/register.ts` に、`packages/spirits/src/shared/markdown-sections.ts` の見出し走査（`sections` でフェンス外の `### Verdict` 行の存在を判定）による完成判定を追加し、`writeRunReport` の早期 return 条件に「ステップが閉じた run かつ失敗した保存本文でない場合、完成でない本文は書かない」を加える。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts -t "continuation"` が通る。
- [x] 1.2 `test/verify-report-register.test.ts` の続きの応答に使っている見出しの無い本文（例: `# Completed after the reload`）を `### Verdict` 見出し付きの本文に直し、無関係な回答（見出しなし）では何も書かれず印が残るテストと、完成したレポートでは次の番号で書かれて印が下りるテストを追加する。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts` が通る。
- [x] 1.3 ステップが開いている run の自動保存と、保存手段が失敗した本文の自動保存が完成条件を受けていないことを既存テストで確認し、必要なら回帰テストを足す（条件付けを受けるのはステップが閉じた run の応答だけ）。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts -t "auto-save"` が通る。

## 2. 完成したレポートの保存で閉じる

- [x] 2.1 `SaveWindow` に `completedReportWritten` を追加し、**終わろうとしている run について**完成した本文がファイルへ届いたかだけを覚える（保存手段・自動保存の両経路で完成判定を必須とし、run の verdict では判定しない）。閉じるのは `agent_settled` の非中断側だけで、`agent_before_settle` の verdict（`pendingRecordKind`）が `incomplete` でないとき、失敗の型の記録の後に `closeWindow()` を呼ぶ。中断側と非中断側のどちらも評価後にフラグを下ろすので、ある run の保存が次の run を閉じない。中断・provider 失敗で終わった run は閉じず、その保存の有無にかかわらず印を立てる（印の開始は run の未完了判定だけで、過去の保存成功は除外条件にしない）。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts -t "completed"` が通る。
- [x] 2.2 完成したレポートの保存手段での保存と自動保存での保存のあとに保存手段が外れて `d-verify` が増えず、完成していない本文の保存では閉じない、というテストを追加する。加えて (a) 保存が成功しても中断・provider 失敗で終わった run は閉じず、同じ画面と開き直し後の続きが元の変更の次の番号に入ることを確認し、(b) 未完成な本文の保存（保存手段の成功と失敗本文の代替保存の両経路）が印と後続の完成版の保存機会を消費しないことを、次の完成応答が保存されて印が下りるところまで確認する。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts` が通る。

## 3. 印の引き取りを reason 非依存にする

- [x] 3.1 `adoptContinuationRecord` の `reason !== "reload"` ガードを外し、現在の枝の最新記録だけで引き取るようにする。`session_start` の `closeWindow(false)` と `adoptRestoredStep` の順序は変えない。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts -t "reload"` が通る。
- [x] 3.2 `startup`・`resume`・`fork` の各 reason で印が引き取られ保存手段が有効になるテストに置き換え・追加する。引き取った runtime でも無関係な応答は保存されず、完成したレポートだけが次の番号に入ることを同じテストで確認する。`new` は新規ファイルで記録がないため no-op であることを確認する。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts -t "waiting mark"` が通る。
- [x] 3.3 `constants.ts` の引き取り通知（対話用と stderr 用）を「完成したレポートが保存される」意味に直し、新文言を assert するテスト（例: "the restored notices say only a completed report will be saved"）を追加する。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts -t "completed report will be saved"` が通る。

## 4. スキル文言の更新

- [x] 4.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` と `README.md` の保存と印の説明を新しい動きに合わせ、`test/verify-report-register.test.ts` の旧基準のコメント（冒頭と reload の見出し注释）も直す。書くのは (a) 枝の最新記録による引き取り（開始理由を問わない）、(b) 続きの自動保存はフェンス外の `### Verdict` を持つ本文だけ、(c) 完了と判定された run が完成版を書いたときだけ閉じ、中断・エラーでは印が残る、の 3 条件。モデル指示用の自動テストは追加しない。検証: `rg -n "not taken over on a start other than|No other start takes it back|whose reason is" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md README.md` がヒットせず、`rg -o "The mark is not tied to|only when it is a \*\*completed report\*\*|the deep verification closes" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が 3 行を返す。

## 5. 統合確認

- [x] 5.1 `bun run check`（リポジトリ root）を通す。
- [x] 5.2 `cd packages/spirits && bun test` を通し、`bash scripts/test-clean-env.sh check test install` を通す。
- [x] 5.3 fake provider と隔離 HOME で、中断 → 終了 → **実際の `spirits --continue`（起動役バイナリ。ホスト CLI 直接起動にしない）** → 続けて保存 → 修正指示を送る、の 1 回の実機確認を行い、`d-verify` の連番、保存手段の外れ方、修正指示の run で `d-verify` が増えないことを確認する。起動コマンド（実行ファイルと引数）を証拠 JSON に残す。
- [x] 5.4 `openspec validate fix-deep-verify-report-window --strict` が exit 0 になることを確認する。

## 6. 再検証修正(d-verify2 の C-1・C-2・S-1・W-4)

- [x] 6.1 [S-1] spec のシナリオ「完成したレポートが保存されると閉じる」の WHEN を「その run が host の verdict で完了と判定された」に直す。検証: `openspec validate fix-deep-verify-report-window --strict` が exit 0。
- [x] 6.2 [C-1] 待機開始を run の未完了判定だけにする（`owesContinuation` を廃止し、過去の保存成功を除外条件にしない）。初回草稿保存→中断・エラー→同一画面と復元後の次番号を検査するテストを追加し、完了後の失敗を検査する既存テストを完成見出しと最終イベントで閉じた状態の前提に直す。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts` が通る。
- [x] 6.3 [C-2] 明示保存による応答の自動保存抑止を当該 run に限る（`agent_end` で応答候補へ引き継ぎ、後続 run へ持ち越さない）。待機中にその run がツールで保存した完成版を二重に書かず、後続 run の同文応答が 1 本だけ増えるテストを追加する。検証: 同上。
- [x] 6.4 [W-4] SKILL.md の無条件の応答保存を開いたステップ限定とし、SKILL.md と README の完成版保存による印解除に host 完了の条件を足す（失敗本文の例外は保つ）。検証: `rg -n "only when the host called that run completed" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md README.md` が 2 ファイルからヒットし、`rg -n "while that verification's step is still open" packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が 1 行を返す。

## 7. 再検証修正(d-verify3 の C-2・W-5)

- [x] 7.1 [C-2] `agent_end` での `modelSavedThisRun` の解除を `agent_settled`（中断・正常双方）へ移し、自動リトライの `agent_end` でも明示保存済みの run の応答が抑止されるようにする。error と再試行成功の `agent_end` を settle なしで連続させ、同一 run は 1 本、別 run の同文応答が次の番号になることを検査する。検証: `cd packages/spirits && bun test test/verify-report-register.test.ts` が通る。
- [x] 7.2 [W-5] design.md Decision 3 と tasks.md 2.1 の廃止済み `owesContinuation` に関する括弧書きを削除し、印の開始は run の未完了判定だけで過去の保存成功が除外条件でないことを残す。検証: `rg -n "owesContinuation" openspec/changes/fix-deep-verify-report-window/design.md` がヒットせず、tasks.md の該当行は 6.2 と 7.2 自身だけになる（7.2 自身が検索に掛かるため、検証対象は Decision 3 とタスク 2.1 に旧関数名が残らないことに限定する）。
