# Design

## Context

動機は proposal.md (Why) と intent.md に示す。ここには実装方針を縛る現状事実だけを書く。

- gate の測定は `routing/fit.ts` の `estimateConversationTokens` が射影メッセージと未送信本文を host の `estimateTokens`(chars/4)で足すだけで、境界より前の entry も射影に残るため、実送信量(拡張の `context` ハンドラが境界前を落としたあとの量)と意味がずれている。
- 境界より前の会話を落としているのは `commands/register.ts` の `context` ハンドラで、除去数は `commands/clear.ts` の `clearedMessageCount(sessionManager)` が射影から数えている。routing は layering 上 `commands` を import できない (`index.ts` だけが両層を接続する)。
- 1 回目の圧縮が `boundaryCompactionResult` に肩代わりされるとき、Pi の `prepareCompaction` はブランチ末尾の compaction を見て 2 回目を `Already compacted` で返す。文脈に載らない custom entry を 1 件はさむと 2 回目が通常の要約になるのは模擬で確認済み (Pi 1.10.0 観測)。
- 確認の待ち時間と時間切れ/Esc の区別は `commands/register.ts` の `stepConfirmWait` (host の countdown より slack 先に取り消す AbortSignal) が既に同じ問題解いている。
- Pi 1.10.0 の要約先解決は要約本文の文字列化より前で行われる (`agent-session.js` の `_getSummarizationRequestAuth` が `convertToLlm(this.messages)` で物理モデルを決め、送信用の要約本文はその後 `compaction/compaction.js` が組み立てる)。よって `gateSummaryModel` (`routing/router.ts`) に渡る `direct` リクエストは決定前のメッセージ列であり、ここで測れるのは渡されたメッセージ列の文字数推算だけなので、比を外から与えないと過小推算に留まる。
- ステップ開始確認は物理モデルセッション (`isPhysicalSelection`) でしか出ないので、gate (振り分け用モデルのセッション) と二重の確認にはならない。

## Goals / Non-Goals

**Goals:**

- 測定を usage 基準に変え、圧縮後の再測定と要約先解決まで 1 つの比で結ぶ。
- 確認画面の選択 (clear / 圧縮 / 送らない) を既存の gate ハンドラの枠内で実装し、在職・巻き戻し・拒否の既存不変条件を保つ。
- routing と commands の依存方向を変えないまま、clear 境界の記録と範囲取得を配線する。

**Non-Goals:**

- `/spirits-clear` と `boundaryCompactionResult` の規則自体は変えない (意図の「やらないこと」)。
- 収まっているときの clear 提案、新しい設定項目、print / JSON と拡張送信への適用。

## Decisions

### D1: 測定は `{ tokens, ratio }` を返す純関数として `fit.ts` に置く

`measureFit(scope: { projection, branchEntries, dropCount, inputText, carriedRatio? })` の形で測り、`{ tokens, ratio }` を返す。入力は clear 境界による先頭除去 (`dropCount` 件) を施した範囲の射影とブランチの位置情報で、`projection` は `ctx.sessionManager.buildSessionProjection()` の射影 (メッセージと各 entry の由来)、`branchEntries` は `getBranch()` の entries の順列である (いずれもホスト公開面)。

`dropCount` は `commands/clear.ts` の `clearedMessageCount` と揃う `system` ロールを除いたメッセージの数であり、射影全体 (`projection.messages`。今の gate 測定が読んでいる列) は `system` メッセージを含む。`dropCount` をその列へ直接適用すると境界位置がずれ、由来 entry との対応も崩れる。除去は `system` を除いた会話列に対して順に `dropCount` 件を適用し、各メッセージと由来 entry の対応を維持する。測定対象は除去後の会話で、`system` を含む実射影で境界前の応答とその usage が残らないことを (`system` を含めた射影を渡したテストで) 検証する。

1. 失効判定: 基準応答がブランチ上の最後の compaction または context_edit entry より前にある entry を由来とるとき、その usage は失効として基準にしない。判定は固定ホスト Pi 1.10.0 の `core/compaction/compaction.js` が射影の entries とブランチ位置を照合するのと同じ形で行う (`context_edit` はメッセージ列に現れないので、メッセージ列だけでは判定できない)。
2. 範囲内の最後の compaction / context_edit より後にある有効な assistant 応答 (中断・エラー・コンテキスト量ゼロを除く) のうち最新の 1 件を基準に選ぶ。基準のトークンはホストの公開 export `calculateContextTokens(usage)` から取る (`totalTokens` を優先し、無ければ入力 + 出力 + cacheRead + cacheWrite の合計)。独自の合計処理は作らない。`totalTokens` が無いときに出力を落とすと実際より小さく測って素通りする不具合が残るため、この関数との一致が要求である。照合は公開型 `AssistantMessage.usage` に対して行い、型は `tsc --noEmit` と `bun test` が担保する。
3. 基準応答までのメッセージを chars/4 で推算し、`ratio = 基準トークン ÷ その推算` (下限 1) を求める。
4. 基準応答より後のメッセージと未送信本文は chars/4 推算に `ratio` を掛けて足す。`tokens` と `ratio` を返す。
5. `carriedRatio` は初回測定と圧縮後の再測定を区別する引数である。初回測定は持ち越しを持たず、有効な基準が無ければ `ratio = 1`、`tokens` は今の chars/4 合計のままとする。圧縮後の再測定は持ち越した比を必ず適用するので、圧縮で usage が失効して基準無しの分岐に落ちても、文字数推算だけの過小測定に戻らない。

替代案: 日本語向け固定係数 (意図が明示的に禁止)、full re-estimate (usage の利点を捨てる)、独自の合計処理 (host の基準とずれ、`totalTokens` 欠落時に出力を落として素通りを招くので却下)。基準を 1 件に絞る理由: 複数応答の平均は compaction 時点の切り分けが複雑になり、最新 1 件が「今の枠に実際に載った直近の実測」だから。

### D2: 比は gate のローカル状態として保ち、要約先には既存の gate 状態取得の拡張で渡す

`routing/register.ts` の gate ハンドラは圧縮前に得た `ratio` をローカル状態に保ち、圧縮後の再測定 (D1 と同じ関数、`carriedRatio` 引数で渡す) に使う。要約先解決には新しい取得口を増やさず、`createRoutingRoute` の既存依存 `gateInFlight` を単一の gate 状態取得 `gateState: () => { inFlight: boolean; summaryRatio: number | undefined }` へ拡張して `gateSummaryModel` に渡す。`inFlight` は入力拒否用で確認の前に立つ (D7)。`summaryRatio` は実際の先行圧縮中だけ数値を渡し、非活性値は `undefined` とする。非活性を 1 にすると確認の待ち受けと、持ち越し比が 1 の実際の圧縮中が同じ状態になり、比 1 の圧縮中の `direct` 要約が比付き判定を通せなくなる。`undefined` を非活性値にすれば確認の待ち受け中に届く `direct` 要約は従来の解決先のまま保たれ、比 1 の圧縮中の `direct` 要約も同じ判定を通り、`routing/router.ts` の `request.reason === "direct"` による判別条件が確認中へ拡大しない。区別のための新しいフラグは作らない (D7)。

継ぎ目の費用: 既存の `gateInFlight` 1 本の署名と配線 (routing/register.ts → createRoutingRoute) の変更だけで、インタフェースは増えない。重複削減: 比専用の取得口を増やさず、同じ事実の状態取得を 2 つ作らない。撤去条件: host が `direct` 要約に gate 由来の標識を付けて公開するようになれば、比の取得口も reason 判別も不要になり、ホスト更新の変更で一緒に撤去できる。代替案: 要約依頼から usage を復元する (リクエストに usage は載らないので不可能)、`gateInFlight` と別に `gateRatio: () => number` を足す (同じ事実の状態取得が 2 本に二重化し、素の比では要約先判定を確認中まで拡大するか時期の分割が増えるので却下)。

### D3: `stepConfirmWait` を `shared/step-confirm-wait.ts` へ移す

シグネチャ (`{ timeout, signal, timedOut(), stop() }`) と固定値 (`STEP_CONFIRM_TIMEOUT_MS` / `STEP_CONFIRM_TIMEOUT_SLACK_MS`) は変えず、`commands/register.ts` からの function を移すだけにする。gate 確認が同じ「時間切れと Esc の区別」を要求するため、2 箇所で実装を分岐させない。

継ぎ目の費用: commands 側の import 経路の変更のみで、既存の呼び出しの振る舞いは不変。固定値は `constants.ts` のまま。重複を避ける範囲は「待ち時間と時間切れ/Esc の区別」だけで、選択肢の表示文言と判定は共有しない。撤去条件: host の `select` が閉じ方 (時間切れか Esc か) を返すようになれば、共用機構は不要になり両箇所が host 側へ戻せる。

替代案: gate 専用タイマー (同じ区別ロジックの二重実装になる)。

### D4: 確認は gate ハンドラ内の `ctx.ui.select`。RPC と収まっている入力は素通り

`routing/register.ts` の 3 つ目の `input` ハンドラで、閾値超過後:

- TUI のみ確認を出す。選択肢ラベルは `constants.ts` に置き、並び順は入力がステップを始めたか (`phase.stepStartedByInput()`) で決める: 始めたなら clear、圧縮、送らない / それ以外は圧縮、clear、送らない。自動 compaction 無効時は圧抜きの 2 択で、確認の表示にその設定も示す。
- 待ち受けは D3 の機構。時間切れは自動 compaction 有効時だけ圧縮へ進み、無効時は送らない (原因は既存の `compactionDisabled` で、利用者の選択にしない)。`select` が throw した場合 (出せない端末) は時間切れと同じ動作にする — 素通しは今の不具合そのものなので却下。Esc (`answer === undefined` かつ非時間切れ) は「送らない」で、利用者の選択 (原因 `userDeclined`) として扱う。
- RPC (`ctx.mode !== EXTENSION_MODE_TUI`) は確認を出さず、自動圧縮 → (初回が境界の肩代わりで測り直しても越えたままなら) 2 回目 → 拒否の経路へ直進する。

確認の表示内容は応答する物理モデル (`modelKey(target)`)、閾値 (`contextWindow - reserve`)、測った量 (`tokens`)。モデルキーは画面に出す全経路と同じく escapeTerminalControlChars を通す。

### D5: 境界操作の契約は `index.ts` から routing へ遅延取得させる

`registerDualModelRouting` の 4 引数目 (または `RoutingSettingsSource` の拡張) に `fitBoundary: () => { record(): void; dropCount(sessionManager): number; releasePendingApply(): void; boundaryTakenOver(): boolean } | undefined` を増やす。登録時に固定のオブジェクトを渡すのではなく遅延取得とする: `index.ts` では routing が commands より先に登録されるため、routing 登録の時点では commands 登録の成败が読めない。routing は契約を必要とするたび (clear 選択肢を出すかの判断、測定、2 回目の圧縮の判断) にこの getter を呼び、`undefined` を返されれば利用不可として扱う。

- `dropCount(sessionManager)` は現在の `ctx.sessionManager` を引数に受ける。`commands/clear.ts` の `clearedMessageCount` は sessionManager が必須で、gate は `input` ハンドラの ctx からしか持たないため、除去数取得に現在の sessionManager を渡す (カウントの意味と射影への適用は D1 と同じ)。
- `releasePendingApply` は `index.ts` の optional な chunked apply が存在するときだけ `apply.release()` を呼び、無ければ何もしない。
- 可用性: commands 層の境界処理 (`context` ハンドラの除去と `session_before_compact` の肩代わり) の登録が成功したときだけ、`index.ts` の getter が契約を返す。getter が `undefined` を返す配線 (単体テスト・降格起動・commands 節の失敗) では clear 選択肢を出さない。記録だけ成功して会話が除去されない不整合を防ぐため、境界の除去と肩代わりが登録済みの場合だけを clear 可能とする。
- 現行の境界記録は `/spirits-clear` コマンドのハンドラ内に直接書かれている (`commands/register.ts` の `pi.appendEntry(CLEAR_ENTRY_TYPE, ...)`)。記録部分だけを `commands/clear.ts` へ切り出して既存コマンドと gate で共用し、ステップ終了 (`phase.endStep()`)・通知・バッジ描画・待機解放は記録処理から分離してコマンドハンドラ側に残す。既存コマンドの動作は変えない。`record()` はその切り出した記録関数 (同じ `CLEAR_ENTRY_TYPE` の書き込み) を `index.ts` 経由で呼ぶだけで、`phase.endStep()` は呼ばない (`/spirits-clear` はステップを終了するが、gate の clear はロールとステップを変えない)。routing 側に書き込みを複製しない。
- `boundaryTakenOver()` が今回の圧縮の肩代わり結果 (D6) を同じ契約へ渡す方法である。commands 層の `session_before_compact` ハンドラ (現行の `commands/register.ts` の `boundaryCompactionResult(event, ctx.sessionManager)`) が `undefined` でない結果を返したときにその事実を契約の裏側の状態へ記録し、通常の圧縮 (`undefined` 返却) のときは false を記録して、発生事実は圧縮ごとに直前のもので上書きされる。gate は 2 回目の圧縮の判断時にそれを読み、前回の圧縮の肩代わりの事実は次の判断へ残らない。另経路のチャネルは作らない。

継ぎ目の費用: `registerDualModelRouting` の 4 引数目 (オブジェクトではなく getter) と `index.ts` の配線 1 本。重複削減: 境界の記録・除去数・解放は既存の commands 層の実体を `index.ts` 経由で呼び、第二の実装を置かない。撤去条件: 境界処理が shared 層へ移って両層から直接依存できるようになれば、注入は不要になる。代替案: `commands` を import (層規約違反)、境界 entry を routing が直接書く (custom type の所有者が二重化する)、routing 登録時に固定オブジェクトを注入する (登録順が routing → commands なので commands 登録の成败と実行中の肩代わりの発生事実を表せず却下)。

### D6: 2 回目の圧縮は初回の肩代わりが判ったときだけ走り、前にはさむ entry は gate 専用の custom entry

2 回目の条件は「1 回目が会話境界の肩代わりであり、測り直しても閾値を越えている」ことである (意図 anchor 9)。肩代わりの識別は routing 側では行わない。`/spirits-clear` と同じ `session_before_compact` 処理 (commands/clear.ts の `boundaryCompactionResult`) が肩代わり結果を返した事実だけを肩代わりと判定し、その発生事実を D5 の遅延取得契約の `boundaryTakenOver()` 経由で gate に渡す (commands 層のハンドラが肩代わり結果を返したときに契約の状態へ記録し、通常の圧縮のときはその圧縮の時点で false に上書きされるため、前回の圧縮から発生事実が残らない)。通常の要約による圧縮の後に越えている場合は 2 回目を行わず、拒否経路へ落とす。

肩代わり後は 2 回目の `ctx.compact()` を Pi が `Already compacted` で断るので、実行の直前に `pi.appendEntry(FIT_SECOND_PASS_ENTRY_TYPE, ...)` で custom entry を 1 件積む。custom entry はモデルの文脈に載らない (clear entry と同じ仕組み) ので送信内容は変わらず、Pi の「末尾が compaction」判定だけを外す。entry 型名は `constants.ts` の 1 箇所に置く。代替案: 2 回目を送って失敗を待つ (意味のある圧縮ができない)、`/compact` の API を另経路で叩く (host の同じ判定を通る)。

### D7: 入力拒否用の在職は確認の前に立てる。フラグは増やさない

現状の `gateInFlight = true` の代入位置を「閾値超過と判定した直後 (確認の await より前)」へ移す。下ろすのは既存の `finally` のまま。入力拒否用の在職は確認前から維持するが、D2 で拡張した gate 状態取得は実際の先行圧縮が始まるまで `summaryRatio` に `undefined` を返すので、確認の待ち受け中に届く `direct` 要約は従来の解決先になる。確認中・圧縮中のどちらで届いても同じ `FIT_GATE_INFLIGHT_NOTICE` が通じるよう、通知文を「次のリクエストの前に会話を確認しています」の趣旨に書き換える。新しい状態フラグは作らない (意図の指示)。替代案: 確認専用の在職フラグを追加して入力拒否の在職はそのままにする (入力を拒否する条件が 2 つのフラグに二重化し、意図 Anchor 12 の「新しいフラグは作らない」に抵触するので却下)。

### D8: 送らないは既存の `block()` に新しい cause を足すだけ

`FIT_BLOCK_CAUSES` に `userDeclined` ("you chose not to send") を追加し、Esc と「送らない」選択の 2 経路 (いずれも利用者の選択) から同じ `block()` を呼ぶ。自動 compaction 無効時の時間切れと RPC 拒否は既存の `compactionDisabled` を使い、無効時の理由にはその設定も示す。巻き戻し (`phase.undoInput(token)`)、本文の追記復元、通知 1 件は既存の経路をそのまま使う。代替案: 無効時時間切れも `userDeclined` に寄せる (答えていないのに利用者の選択と名指すので却下)、確認専用の拒否経路 (巻き戻しと通知の実装が二重化する)。

### D9: テストは fake host の usage 付き応答で測定の全分岐を駆動し、確認の待受は既存の待機機構の注入で走らせる

`test/routing-fit.test.ts` に usage 基準の測定 (基準なし / 基準あり / 比 1 未満下限 / 境界前除去 / compaction・context_edit による失効 / 出力を含めたときだけ超過する形)、`test/routing-fit-gate.test.ts` に確認画面の分岐 (並び順、時間切れ、Esc、送らないの明示選択、無効時 2 択と設定表示、表示する 3 項目、RPC 素通り、背景 2 の肩代わり形、通常圧縮後の超過では 2 回目を行わない、2 回目の失敗、RPC の肩代わり後の再圧縮、確認中の入力拒否) と clear の分岐 (host 送信前圧縮の発火、`/spirits-clear` 直後の収容内入力)、`test/routing-direct-summary-model.test.ts` に比付き判定と確認中の `direct` の従来解決を追加する。

確認の待受は fake host の `ui.select` と、D3 で移した `stepConfirmWait` の clock 引数注入で駆動し、タイマーのモックは作らない。選択理由: 待機機構を共用するので、`test/routing-integration.test.ts` の既存ステップ開始確認が持つ `{ timeoutMs, slackMs }` 注入と同じ形で、時間切れと Esc の区別を実測済みの実経路ごと検証でき、fake timer で区別ロジックをもう一度検証する必要が無い。

## Risks / Trade-offs

- [Pi の「2 回目の compaction」判定と custom entry による回避はホスト版の観測] → 回避策は fake host で契約化し、実機確認は clear 選択の 1 経路に絞る (意図のタスク方針)。ホスト更新時の再確認は `docs/spirits-host-upgrade.md` の観測扱いに委ね、契約テストを host 文言に結び付けない (現状の `FIT_BLOCK_CAUSES` と同じ姿勢)。
- [基準 usage が古い compaction 直後の 1 件だけだと比が会话语種に合わなくなる] → 比の下限 1 と「基準が無ければ chars/4」で安全側へ振る。gate は元々安全側優先。
- [確認の待ち受けが step 開始確認と同じ slot を使う] → 自動 compaction 無効時の時間切れ=送らないは意図の明示。待機中の入力は D7 の在職で断るので取りこぼしはない。
- [`Usage` の形が provider で異なる] → 基準トークンは host の公開 export `calculateContextTokens` から取り、独自の合計を作らない。`totalTokens` が無ければその関数の合計経路に落ち、有効な基準が無い provider は基準なし (= chars/4) に落ちる。
- [clear 選択で境界を積むと実行中ステップの会話が消える] → 既存の `/spirits-clear` は会話を除去し、`phase.endStep()` でステップも終了する。gate の clear は endStep を呼ばず、会話だけを切る。意図が「ロールとステップは変えない」と明記したので、会話の切断は利用者の選択の結果であり仕様どおり。

## Migration Plan

設定・データ移行は無い。拡張 bundle の更新でそのまま有効になり、`/reload` で切り替わる。動作が合わない場合は前の bundle へ戻す (自己更新経路は既存のまま)。
