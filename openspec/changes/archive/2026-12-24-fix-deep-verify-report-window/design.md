# Design

## Context

動機と範囲は proposal.md を参照する。現在の挙動は `packages/spirits/src/verify/register.ts` に集中している: `adoptContinuationRecord` が `session_start` の reason が `reload` のときだけ枝の記録を読む、`writeRunReport` が印の立った窓ではステップが閉じていても応答を次の番号で自動保存する、保存手段の有効化は別のワークフローを始める入力・セッション開始・ツリー移動でのみ外れる。完成したレポートの判定材料は `constants.ts` の既存定数 `VERIFY_REPORT_HEADING_VERDICT`（`"### Verdict"`）で、`digest.ts` が既に同じ見出しで節を切り出している。ホストの `session_start` reason は Pi 1.10.0 の公式 artifact（`dist/core/agent-session-runtime.js` の `switchSession` / `fork` / `newSession`、`dist/core/agent-session.js` の初期 runtime の既定 `startup` と reload の emit）で確認済み: CLI 初回起動（`--continue` / `--session` / `--resume`）はすべて `startup`、プロセス内の `/resume`・`/fork`・`/new` はそれぞれ `resume`・`fork`・`new`。

## Goals / Non-Goals

**Goals:**

- 完成したレポートの保存を契機に深い検証の窓を閉じ、後続の無関係な応答が系列に混ざらないようにする。
- 印の引き取りを現在の枝の記録だけで決め、開き直しの方法に依存させない。
- ステップが閉じた後の自動保存に完成条件を付け、印の寿命を「完成版が書かれたとき」まで伸ばす。

**Non-Goals:**

- 開始コマンドの認識のしかた（先頭の改行・`~~~text`）と修正指示の書式。
- `/tree`・別ワークフロー開始での閉じ方、ロール・モデル、`spirits_verify_target` 節の条件、保存先・代替保存先。
- 検証の途中再開、印の有効期限、新しい設定項目、既存 `d-verify` ファイルの整理。

## Decisions

### Decision 1: 完成の判定はコードフェンス外の `### Verdict` 行で行う

`verify/register.ts` はファイルローカルな判定関数 `completedReport(body)` を置き、その中身は `shared/markdown-sections.ts` の見出し走査（`sections`）への 1 行の委譲にする。フェンスの外にある見出し行のうち、trim した値が `VERIFY_REPORT_HEADING_VERDICT` と一致するものがあるときだけ完成とみなす。走査を呼ぶ関数自身を置くのは両経路（保存手段・自動保存）と 2 か所の境界から同じ基準を引くためで、フェンス（バックティックとチルダ）の扱いを自分で解釈しないのはそれが既に共有走査のものだからである。`digest.ts` の節抽出を再利用しないのは、判定が「見出しの存在」だけで節の内容を要らないため。代替案として本文全体の部分文字列探索を採らなかった: 引用フェンス内の見出しで誤って完成とみなされ、窓が早期に閉じてしまうため。

### Decision 2: 完成の判定はステップが閉じた後の run にだけ適用する

`writeRunReport` の早期 return 条件に「ステップが閉じた run（`candidate.deep` が `false`）かつ本文が失敗した保存本文でない場合に限り、完成でない本文は書かない」を加える。ステップが開いている run の自動保存と、保存手段が失敗した本文の自動保存は現行のまま。同じ完成判定は印と保存機会の消費にも使う: 完成でない本文を書いたときは印を下ろさず、保存手段の成功も後続の完成版の自動保存を止めない（完成版が書くまで印と機会は残る）。代替案としてすべての自動保存に完成条件を付ける案を採らなかった: 中断した run の途中版の保存（仕様「中断した run のレポートも残す」）が壊れるため。この完成条件と run 単位の抑止（`modelSavedThisRun` を `agent_settled` で下ろす）は、無条件の自動保存と検証単位の抑止をうたう既存要件「深い検証のレポートは spirits が自動で保存する」「自動保存する本数を run と検証の窓で数える」、および続きの run が本文を返せば保存されるとする「終わらなかった run を host の verdict で決める」のシナリオと食い違う。そこでも同じ条件を選ぶ（実装側の現行基準を正とし、食い違う文と該当シナリオの GIVEN / WHEN だけを追加 MODIFIED で直す。要件名と既存シナリオ名は変えない）。

### Decision 3: 閉じは host が完了と判定した run の `agent_settled` でのみ行い、完成の書き込みはその run のフラグに残す

`SaveWindow` に `completedReportWritten` を追加し、**終わろうとしている run について**完成した本文がファイルに届いたかだけを覚える。立てるのは保存手段の成功（`saveThroughTool`）と自動保存の `writeRunReport` の書き込みで、両経路とも完成判定を必須とし、run の verdict では判定しない。判定は `agent_settled` が行う: 中断された run ではフラグを評価してから落とし、非中断の run では `agent_before_settle` が残した verdict（`pendingRecordKind`）が `incomplete` でないときだけ、失敗の型の記録（`recordSavedFailurePatterns`）の後で `closeWindow()` を呼ぶ（`setMark(false)` で印を下ろして記録し、`pin.clear()` で対象を外す）。どちらの分岐も末尾でフラグを下ろすので、ある run の事実が次の run を閉じることはない。中断も provider の失敗も完了ではないから、保存が成功していても閉じず、代わりにその run が続きを待つ印を立てる（印の開始は run の未完了判定だけで、過去の保存成功は除外条件にしない）。代替案として `agent_end` / `agent_before_settle` で即時閉じる案を採らなかった: run 終端の表示・保存先の通知・失敗の型の記録がその後に走るため、閉じると表示と記録が止まる。`closeWindow` 自体は別のワークフロー開始時と同一の処理なので、閉じの意味は一元化される。

### Decision 4: 印の引き取りは reason を読まない

`adoptContinuationRecord` の `reason !== "reload"` のガードを外し、現在の枝の最新の記録（既存の `continuationRecordOf`）が「待っている」場合にだけ引き取る。`session_start` ハンドラの `closeWindow(false)`（記録しない閉じ）と `adoptRestoredStep` の順序は変えない。`new` は新規ファイルで記録がないため自然に no-op になる。代替案として許可リスト（`startup`・`resume`・`fork`・`reload`）を書く案を採らなかった: CLI 初回起動とプロセス内の切り替えで reason が分かれても、枝の記録だけが「同じ会話か」を確実に示すため。

### Decision 5: 引き取り通知の文言だけを直す

`verifyReportContinuationRestoredNotice` / `verifyReportContinuationRestoredStderrNotice`（`constants.ts`）の「次の応答がレポートとして保存される」を「完成したレポートが保存される」に直す。遅延告知（次の入力で出す）の仕組みは変えない。`SKILL.md` の「The mark crosses /reload」段落を、枝の記録に基づく引き取りと、ステップが閉じた後の自動保存の完成条件に合わせる。代替案として、引き取り通知の出し方そのもの（即時告知への変更や、遅延告知の仕組みの変更）まで直す案を採らなかった: 引き取りの判定と保存の経路は Decision 2〜4 で確定しているため、今回は文言の不一致だけを直す。

## Risks / Trade-offs

- [完成の判定を逃す（`## Verdict` やフェンス内引用のみ）] → 窓が閉じず印が残る安全側の失敗。次の run で完成版が書かれれば閉じる。保存自体は止まらない。
- [`/fork` で分岐した両枝に印が残り、両枝で継続が保存される] → 記録は枝ローカルで、fork は枝をコピーするため。枝に記録があれば引き取る一貫した基準を優先し、この変更では抑止しない。
- [引き取りを広げたことで、開き直した別会話の応答が完成したレポートとして保存される] → 完成条件（`### Verdict` の見出し）で無関係な応答の多くは弾かれる。`restoredNotice` が次の入力で理由を伝える。
- [完成フラグが run をまたいで残る] → フラグは終わろうとしている run の事実だけで、中断・非中断どちらの `agent_settled` も評価後に下ろす。だから保存が成功しても中断・provider 失敗で終わった run は窓を閉めず、続きが同じ変更の次の番号を引ける（保存成功で閉じる方を採ると、その run が続きの保存機会と印を失う）。

## Migration Plan

移行作業はない。既存のセッション記録は引き取りの判定（枝の最新記録）がそのまま効き、既存の `d-verify` ファイルには触れない。ロールバックはこの変更のコード差分の revert のみで、記録形式は変わらない。
