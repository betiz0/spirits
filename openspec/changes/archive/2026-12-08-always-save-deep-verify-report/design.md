# Design

## Context

保存手段 `spirits_verify_report_save` の有効窓は、現状 `verify/register.ts` の `stepPrefix()` が `routing` 層の `phase.step()` から直接 derives している。同じ値が (a) ツールを active 集合に入れるか、(b) 保存先のレポート系列、(c) `execute` の受理条件、を兼ねている。深い検証は `STEP_DEFINITIONS` で `continuing: false` なので、`routing` の `agent_settled` ハンドラが先に走り、この層の `agent_settled` を見る頃にはステップが閉じていて、ツールは active 集合から外れる。host は callable な集合（codemode/deferred ＋ active な direct）に無いツールを「Tool ... not found」で弾くため、product 側の拒否理由すら返らない。実測では使用量上限で run が一度 settle した 22 分後に本文が出来て、そのまま disk に残らなかった。

自動保存の材料は `agent_end` が持つ。このイベントは低レベル run の `messages` を運ぶので、run が最後にモデルが返したテキストを spirits は既に知っている。最終アクション可能な境界は `agent_before_settle` で、`agent_settled` は通知専用（run を止められない）。中断された run が `agent_before_settle` を通らないという前提は、タスク 5.1 の RPC 観測で**実測済み**（旧 D4 と最初の spec 差分の「中断した run では自動保存しない」はこの事実に載っていた。D15 が挙動を変え、残るのは事実側のほうが先という関係である）。実測は `evidence/verify-report.json` の `measurements.interruptedDeepRun` で、中断した 1 run だけを切り出した差分は `runs=1, ends=1, settled=1, settles=0, abortedSettles=1`、判定キー `interrupted-run-reached-agent-end-but-no-settle-boundary`。つまり中断 run は `agent_end` に到達し、`agent_settled(aborted)` で終わり、`agent_before_settle` には到達しない。この 2 つの到達点の違いが D15 の形を決めた：settle 境界を通る run はそこで書き、通らない run は `agent_settled(aborted)` で書く。いずれにせよ `agent_end` の候補を run をまたいで保持すると後続の無関係な settle に古い本文を渡すので、候補は**両方の境界で消費する**（D3 の「他の run へ流用しない」が実装上必須である理由がこれで決まった）。本文を流し切った run を response を開いたままにして中断させた実測（タスク 8.9）では、そのテキストは `agent_end` の messages に残っており、`d-verify3.md` は応答とバイト一致になった（`measurements.interruptedDeepRun.byteEqualToAnswer`）。

## Goals / Non-Goals

**Goals:**

- 保存手段の有効化をステップの寿命から切り離し、検証のコンテキストのあいだ見える・呼べる状態に保つ。
- 対象が固定された深い検証のレポートを、モデルの応答可否・判定・**明示保存の失敗・中断**によらず disk に残す（D15）。
- 中断で途中版しか残らなかった検証を、続きの run が次の番号で完成させる（D16、d-verify2 W-1）。
- 自動保存の書き込みを run の終端まで前倒しし、セッションがシグナルで終わってもレポートが失われないようにする（D16、d-verify2 W-3）。
- 退避先を変更ごとに分けて、どの変更のレポートかをパスで言えるようにする（D16、d-verify2 W-2）。
- 保存された本文と画面の本文を一致させたまま、表示の規則（保存先行・モード分担）を保つ。
- `routing` 層との登録順序の依存を減らす（窓の規則が `phase.step()` を読まない）。

**Non-Goals:**

- 既定の検証（`verify<N>.md`）の自動保存、督促の回数と規則の変更。
- レポート本文の生成・注記・整形（D15 のフォールバックも本文は変えない）。
- 中断の救済として run を再開すること、保存回数を数えて再試行する仕組みを持つこと（書き先は変更ディレクトリと 1 か所のみ）。
- 検証の判定規則、採番規則、`openspec` CLI への解決経路の変更。
- 検証の pin を会話から推定すること（従来どおりユーザー入力のみ）。

## Decisions

### D1 有効窓は layer ローカルの「検証コンテキスト」で持つ

`registerVerifyReportSaving` の中に `saveWindow: { series: string } | undefined` を置き、`stepPrefix()` に代えてこれを返す `windowSeries()` を有効化・受理条件の基準にする。開くのは検証の開始入力（`phase.stepStartedByInput()` かつ `VERIFY_REPORT_PREFIXES` に載るステップ）、閉じるのは別のワークフローを開始する入力・`session_start`・`session_tree` のみ。settle・空応答・中断・後続の自然文入力は閉じない。

- 代替 A: 深い検証を `continuing: true` にしてステップ自体を伸ばす。却下。ステップはルーティングの単位（強いモデルの要求、他ステップとの排他、プロンプト節）を運ぶので、検証後の雑談 run まで強いモデルを要求し、`opsx-verify` と同じ督促規則を深い検証に押し付けることになる。
- 代替 B: 窓を set ではなく host の `getActiveTools()` に毎回書きに行く。却下。どの入力で閉じるかの規則が持てず、`--tools` の復元経路と衝突する。

### D2 窓と対象の pin は分けたままにする

pin（`offer` / `autoSelect`）は従来どおり**検証ステップが開いているあいだだけ**動かす。窓が開いたあとの後続入力が対象を固定することはない（spec 検証対象は入力から固定し / 対象を固定できないまま終わった検証を伝える）。保存は `pin.pinned()` の凍結値と `saveWindow.series` を読むので、ステップが閉じた後の run でも保存先は決まっている。

- 代替: 窓に合わせて pin も伸ばす。却下。「後続の入力は対象を固定しない」を壊し、別の変更への保存を自然文で許してしまう。

pin をクリアするのは窓を閉じる入力だけ、という向きを仕様に書く（検証対象は入力から固定し…の「固定済み対象はその検証のコンテキストが閉じるまで動かず」）。step 閉鎖後は pin も窓も動くが、凍結値は窓の閉じる瞬間まで保存先として使える。

### D3 自動保存の本文は run の最後の assistant テキスト

`agent_end` の `messages` を末尾から走査し、最初の assistant メッセージのテキストブロック連結を候補として保持する。空・空白のみなら候補なし。`agent_before_settle` でその候補を保存する。

- 代替 A: run 内で最も長い assistant テキスト。本文の途中に長い進捗報告があるとき取り違える。長いのはレポートだという経験則は model の判断を介さないため機械的には崩れやすい。
- 代替 B: run 中の全 assistant テキストの連結。進捗報告がレポートに入り、本文が画面と一致しない。
- 代替 C: run 中にツールへ渡された本文の再利用。そもそもツールが呼べていないケースを救えない。

本文へ日時・判定・自動保存である旨の行は足さない（画面に出た文字列とファイル内容が一致するほうが検証しやすい）。

ここで決めるのは本文の選択だけで、`agent_end` を購読すること自体の判断は D11 に書く。

### D4 自動保存は `agent_before_settle` で、督促より先に試みる

現在の `agent_before_settle` ハンドラを「義務が残っているか → 自動保存できるか → できなければ督促」という順に読み替える。自動保存に成功したら `continue` は返さない（run を止めない）。host が continue を拒否しても（使用量上限など）保存はすでに終わっているので、今回の実測失敗は自動保存側で救われる。

- 代替: `agent_settled` で保存する。却下。通知はできるが、保存できなかったときの督促（モデルの保存への委譲）ができない。

**D15 で更新した範囲:** 中断 run は `agent_before_settle` を通らない（Context の実測）ので、その run に限って `agent_settled(aborted)` を保存の境界として使う。ここで督促は課さない。run は止まっていて誰の回答も待たないため、督促の相手がおらず、未保存の告知は同じ handler が出す。settle 境界を通る run の順序（自動保存 → 督促）は不変。

**D16 で更新した範囲:** この節の「保存する境界」という言い方は、**書き込みの時刻**としては有効ではない。書き込みは `agent_end` で行い、`agent_before_settle` と `agent_settled(aborted)` はその結果を**伝える**境界になった。督促より先に結果を処理する順序と、成功時に `continue` を返さないことは不変。

### D5 自動保存は「保存を試みていない run」だけ（**成功のみ。失敗は D15**）

> **superseded in part (D15, 2026-12-08 ユーザー決定)**: 「成功・失敗を問わず」のうち失敗の半边を撤回する。目印は `saveWindow.saveAttempted` から `saveWindow.modelSaved`（成功のみ）に変わり、失敗した本文は `saveWindow.failedBody` として run の境界でフォールバック保存される。モデルの保存手段に対する同じ本文の拒否（失敗した本文の再試行）はそのまま残る。

保存が試みられていれば自動保存は行わない。失敗した本文を product が裏でもう一度書くことになり、「失敗した本文の再試行は同じ検証では受け付けない」「保存に失敗した run では督促しない」の既存セマンティクスと二重になる。失敗時の表示（理由と本文）は従来どおりで、開き直しが救済経路のまま。

目印（成功した保存）は検証のコンテキストに持つ（`saveWindow.modelSaved`）。run ごとに持ち替えると、モデルが保存した run の**あと**の run（「続けて」で本文だけ出て保存が無い run）で、保存済みの本文を `d-verify<N+1>.md` としてもう一度書くことになる。spec の「保存された検証では自動保存しない」は検証を主語にしている。目印はツール保存の `onSaved` だけが立て、義務 (`obligation`) とは別に持つ（D13）。失敗半边は D15 がフォールバックで受ける。

### D6 自動保存は 1 つの検証コンテキストにつき高々 1 回。成功したらモデルの保存義務も終わる

自動保存が成功したら義務を満たす。実装は `agent_before_settle` の自動保存が true を返した経路で `obligation.saved = true` を立てる（d-verify1 W-1）。後続の `agent_settled` が義務を消費する事に依存すると、run のあいだにもう一度 settle 境界が来たとき（別の拡張が continue を返す、host が境界を二度引く）保存済みなのに督促が返る。その run では督促も未保存の通知も出さず、検証は保存済みとして扱う。後続 run で本文が改善されても自動保存は増えず、追加のレポートは新しい検証の番号になる。

自動保存の**受理**は義務から読む（D13）。成功時に義務を立てるのは督促側を止めるためで、自動保存自身は義務の有無を見ない。

**D16 で更新した範囲:** 「1 検証に高々 1 回」は **settle の境界で受けた本文**について成り立つ。中断した run が書いた本は `autoSaved` を消費しない（D16）。消費すると、中断で途中版を保存した検証の続きが自動保存されず、d-verify2 W-1 の観察そのものになる。

代替: 自動保存済みの run に 1 度だけ督促してモデルに本文を確認させる。却下。run を 1 本増やすたびに料金と使用量を払い、使用量上限では空応答で終わる（今回の実測失敗と同じ経路）。保存はすでに disk にある。

自動保存済みに重ねてモデルが保存した分は拒否せず、次の番号に書く。保存手段を呼べない・断られる状態を作らないことを優先し、上書きはしないので失われるものはない。再保存しないことはスキルの本文で指示する。

### D7 督促は自動保存ができなかったときだけ（深い検証）

深い検証では自動保存が書けた run は督促しない。既定の検証は自動保存しないので督促規則のまま（系列 `verify` に自動保存が現れないことは spec のシナリオで固定する）。

**D15 で更新した範囲:** 「書けなかった run」の内訳が変わった。書き込み失敗はフォールバックへ落ちるので、督促に落ちるのは自動保存が**適用されなかった** run（本文の欠落、別の系列、対象未固定）だけ。両方の書き先が駄目な場合は督促ではなく、理由を添えた未保存の告知で終わる。2 回試みて失われた本文へ「保存してください」と返るのは同じ失敗のやり直しを頼むことになる。

### D8 通知は新定数で、mode 分担を守る

自動保存の成功・不成功の通知を `constants.ts` に追加する（対話・RPC は `ctx.ui.notify`、`print` / `json` は `writeStderr`）。既存の `VERIFY_REPORT_UNSAVED_NOTICE` 系統と同じ分岐を使い、stdout と JSON イベントストリームの形を変えない。

### D9 system プロンプトの対象節はステップ scope のまま

`registerVerifyTargetPrompt` は検証ステップが開いているあいだだけ対象名を system prompt に載せる（変更しない）。窓が延びた後の run は検証そのものではないので、対象節の代わりはツールガイドラインの案内文が担う。

### D10 対象未固定の深い検証は開始しない

現行仕様の「検証対象は入力から固定し、モデルの申告では動かない」と「検証対象が一意なら確認なしで検証へ進む」が既に決めた規則を維持し、この変更では仕様を追加しない（intent A5）。自動保存は対象が固定された run にしか働かないため、追加する要件はない。保存先は開始時点で決まるので、自動保存に「保存先が無い」ケースは存在しない。未固定のまま終わった検証は窓が開いたまま残り、保存は対象未固定の理由で断られる（保存手段を隠さないことの代償として、拒否理由が開き直し方を案内する）。

### D11 自動保存の材料は `agent_end` の購読で取る（新しい継ぎ目）

`pi.on("agent_end")` を購読し、`AgentEndEvent.messages` から run の最終応答テキストを取って保持する。spirits がホストの公開イベントを購読する継ぎ目が 1 本増える。

- 代替（継ぎ目を追加しない案）: 購読を増やさず、`agent_before_settle` だけで本文を扱う。本文はツール呼び出しに入力されたもの（`verify/tool.ts` の `execute` が受け取る `params.body`）から復元し、新規の状態保持も handler も増えない。却下。その本文が存在するのはツールが呼べた run だけで、この変更が救おうとした run（`Tool ... not found` で弾かれた run、空応答で settle した run）では材料が 0 になる。spec「保存されないまま settle すると自動保存される」「深い検証が空応答で settle したあとも呼べる」の Scenario が代替では満たせない。
- 対価: 増える間接層は `packages/spirits/src/verify/register.ts` の購読 1 本と run 内の本文保持 1 つだけ。ホスト側は公開済みの `AgentEndEvent`（`@earendil-works/pi-coding-agent` の公開型に `messages: AgentMessage[]` があることを installed package で確認）のみを使い、書き込み経路は既存の `verify/save.ts` と `verify/report-name.ts` をそのまま呼ぶので、採番・非上書き・I/O 失敗の規則の実装箇所は増えない（D12）。
- 撤回条件: `agent_end` がホストの公開面から外れるか、`messages` が run の本文を運ばなくなった場合（host 版更新時に `docs/spirits-host-upgrade.md` の互換性ランナーが自動保存の観測キーを `confirmed` にできなくなった場合）は購読を外し、自動保存を持たせない督促だけの仕様に戻す。

### D12 自動保存は既存の保存経路を再利用し、専用の writer を作らない

自動保存の書き込みは `verify/save.ts` の `createReportSaver`（解決 → 採番 → 排他的作成）を、ツール保存と同じ `prefix`・`changeName`・`storeId` で呼ぶ。

- 代替: 自動保存専用の writer を `verify/` に新設する。既存の `verify/save.ts`・`verify/report-name.ts` と同じ責務の関数が増え、`docs/architecture/convention-registry.md` の `ARCH-DUP`（SHALL、`registry:duplication` の baseline 0）に載る群を増やす。却下。
- 対価: 空本文の拒否、採番、競合リトライ、I/O 失敗の理由化が 1 か所のまま、自動保存へ自動的に及ぶ。spec「検証種別ごとの連番でファイル名を決める」「既存のファイルを上書きせず、完全な本文だけを残す」の保証が 2 経路で分岐しない。
- 撤回条件: 自動保存だけが別の保存先規則（別ディレクトリ・別系列・注記行付き）を持つことになったら共有をやめ、専用 writer を分ける。その場合は `ARCH-DUP` の baseline を同じ変更で更新する。

### D13 自動保存の受理は run の候補から決める（義務から切り離す）

`agent_end` で応答テキストと一緒に 2 つの旗を記録し（`SaveWindow.answer` の `AnswerCandidate`）、`agent_before_settle` はその候補と窓だけ見て自動保存を受理する。義務 (`obligation`) は読まない。

- `deep` — その run が終えたとき深い検証のステップが実行中だったか（`stepSeries() === VERIFY_REPORT_AUTO_SAVE_PREFIX`）。routing は継続しないステップを自分の `agent_settled` で閉じるので、`agent_end` の時点ではまだ開いている。
- `attributable` — この run 終端が、直前の settle 境界以降で最初の run 終端か。run 終端ごとに置き換え、settle 境界で消費する。
- 窓側は `series === VERIFY_REPORT_AUTO_SAVE_PREFIX`、`!autoSaved`、`!modelSaved`（D15 で `saveAttempted` から意味が変わった）、および対象が固定されていること。
- 候補の**消費**は書き込みの直後（D16 では `agent_end`）。かつては settle 境界と `agent_settled(aborted)` の両方だった（D15）。書き込みが run 終端へ移ったので候補はそこで消え、後続の無関係な run に本文は渡らない。

**なぜ義務をやめるのか。** 義務があると自動保存が両方向に狂う（d-verify1 W-1・S-1、probe P4・P5・R1）。① 義務は run ではなく通知 (`announceUnpinnedClose`) と保存の試行で消費されるため、窓が開いたまま後続 run に義務が残っていると、無関係な質問への回答が `d-verify<N>.md` に自動保存される。② 逆に義務を持たない検証（`/reload` やツリー移動で引き取った検証。`adoptRestoredStep` は窓を開くが義務は作らない）では、対象を固定して本文を出して settle しても自動保存されず、spec 深い検証のレポートは spirits が自動で保存する の SHALL を満たさない。旗は run の事実なので、どちら側でも正しい方へ落ちる。reload で引き取った検証の run は `deep` が true（`restoreStep` 済みのステップが実行中）なので、除外文なしで SHALL どおり保存される。

**`attributable` は D16 で落ちた。** 書き込みが `agent_end` 自身へ移いたので候補は run 終端で必ず消費され、この旗は常に true になる。防衛は `SaveWindow.pending`（未通知の書き込みを 1 本持つ）が引き継ぎ、書き込みが未通知のあいだにもう 1 本 run が終わっても 2 本目は書かれない。実測した pi 1.8.0 は中断 run でも `agent_settled(aborted)` に到達し（`evidence/verify-report.json` の `interrupted-run-reached-agent-end-but-no-settle-boundary`）ステップが閉じるので、実機では `deep` が主役であることに変わりはない。

- 代替 A: 境界で `phase.step()` を直接読む。却下。routing のハンドラが先に走る順序依存（この層の `agent_settled` を見る頃にはステップが閉じている）がそのまま自動保存の条件になり、run の事実ではなく登録順の事実になる。しかも `attributable` に相当する状態（run 終端が 2 本あること）を表現できない。
- 代替 B: 自動保存も義務に従わせ、reload 後の検証も督促する。却下。D6 のとおり督促は run を 1 本増やす課金で、復元セッションを督促しない規則（`session_start` が義務を消費する）と衝突する。督促は run を見たランタイムの記憶だけ、自動保存だけ run の候補で動く、に分ける。
- 対価: `SaveWindow.answer` が `string | undefined` から `AnswerCandidate` になり、旗 2 つが増える。新しい購読・新しい層・新しい interface は増えず、D11 の購読 1 本のまま。自動保存が `obligation` を書かないのは成功時の `obligation.saved = true` だけ（D6）。
- 撤回条件: `agent_end` が run 終端ごとに 1 度だけ発火することがホストの公開契約で保証され、かつ中断 run のあとにステップが閉じることが保証されるなら（互換性ランナーの `interrupted-run-reached-agent-end-but-no-settle-boundary` がそれを測っている）、`attributable` は落として `deep` だけで足りる。

### D15 深い検証のレポートは常に disk に残す（失敗した本文・中断・書き先のフォールバック）

D4 と D5 は「明示保存を試みた run」と「中断した run」を自動保存の対象外にしていた。2026-12-08 のユーザー決定は対象外をなくす側で、次の 4 条に固定する。

1. 明示保存が**成功**した検証では自動保存しない（D5 の残り半分は不変）。
2. 明示保存が**失敗**した run は、その run の境界でフォールバック保存する。本文はモデルが保存しようとした本文を優先し、それが無いときだけ run の最終応答にする。番号は深い検証の系列の続きで、既存ファイルは上書きしない（D12）。モデルの保存手段に対する「同じ本文の拒否」はフォールバックには適用しない。
3. 中断された run の本文を書く。告知が「中断された run のレポートである」ことを載せ、ファイル本文は応答テキストのままにする。**書き込みの時刻は D16 で `agent_end` へ移り**、`agent_settled(aborted)` は告知の境界になった。
4. 変更ディレクトリへの書き込みが失敗したら、spirits の状態ディレクトリ下の `verify-reports/<変更名>/` へ書き、そのパスを告知に載せる。フォールバックも失敗したら未保存の告知を出す。どの経路も「黙って何も残らない」で終わらない。**下位ディレクトリを分けるのは D16**（d-verify2 W-2: 全変更で 1 系列だと `d-verify1.md` が beta のものか alpha のものか開くまで分からない）。

**なぜ必要か（trace）。** d-verify1 F-2 の probe B は `resolveChangeRoot` を 1 回目だけ失敗させてモデルの保存を落とし、そのまま run を settle させた。結果は変更ディレクトリ空・督促なし・未保存の告知なし・後続 run の自動保存なし（`saveAttempted` が検証単位で立つため）で、検証は「保存されたのか分からない」まま終わる。本文はモデルの手元にあり、画面にも出ている。中断 run 側は `agent_end` に応答を持つが settle 境界を通らない（Context の実測）。よって本文が存在するのに disk に無いという状態が、この 2 経路で実際に起こる。

**単位。** 自動保存の上限は検証のコンテキストに 1 回（D6）のままで、run 単位の見張りは持たない。run あたり高々 1 回を含む。**ただし中断で書いた本は上限を消費しない（D16）**。消費した旧版では、中断で途中版を保存した検証の続きが自動保存されず、完成版が disk に届かなかった（d-verify2 W-1）。

- 代替 A: 失敗時も督促してモデルに保存を再試行させる。却下。同じ本文はモデルの保存手段で拒否されるので再試行できず、本文を書き直させると失敗した本文が失われる。
- 代替 B: `execute` の中で同期的にリトライする。却下。リトライ回数と待時間の状態を持ち、tool 実行中に disk へ二度書く順序が必要になる。境界で 1 度書ければ救える。
- 代替 C: 常時一時ファイルへ書き、成功時に変更ディレクトリへ move する。却下。変更ディレクトリが書けないと同じ理由で落ち、検証ごとのゴミが増える。
- 対価: 書けない変更ディレクトリのとき、レポートが `verify-reports/` に現れる。変更の配下には無いので変更の成果物としては読まれないが、見失いやすい場所でもある。告知がパスと変更側の理由を 1 行に載せる。`register.ts` の `agent_settled` が async になり（host はハンドラの Promise を await する。installed package の `emit` が `await handler(event, ctx)` であることを確認済み）、注入点 `reportFallbackRoot` が 1 つ増える。書き込みは既存の `createReportFile` を呼ぶので採番・非上書き・I/O 失敗の規則の実装箇所は増えない（D12）。
- 撤回条件: フォールバック先が実運用で見つからないレポートを生かし続けているなら（告知を見落とす、状態ディレクトリが消える）、フォールバックを外して未保存の告知に集約し、その場合はモデル側から「失敗した本文の再試行は同じ検証では受け付けない」の仕様を緩めて再試行を許す。中断保存は `agent_settled(aborted)` が `agent_end` の候補より後に届かなくなったら外す（互換性ランナーの `interrupted-*` キーがそれを測る）。

### D16 中断の印・書き込みの `agent_end` 化・変更ごとの退避先

d-verify2 の実測が 3 つの穴を出した。いずれも「深い検証のレポートは常に disk に残す」（D15）の意図に対して足りない部分なので、次の 3 条に固定する。

1. **中断の印。**（立てる条件は D17 の 1 が「中断」から「未完了」に広げ、記録先は D17 の 2 が session に変える。ここには骨格だけを残す。）深い検証の run が終わらなかったとき、応答の有無にかかわらず窓に `awaitingContinuation` を立てる。印の立った窓で次に終わった run は、ステップが閉じていて `candidate.deep` が false でも、その本文を次の番号で自動保存して印を下ろす。その run も中断されたら印を立て直す。中断による保存では `autoSaved` を消費しない。`modelSaved` が立つ run では書かない（D5・D15）。
2. **書き込みを `agent_end` へ前倒しする。** `agent_end` には応答・`modelSaved`・`failedBody`・固定された対象がそろう（保存手段の `execute` は run のあいだに終わる）。そこで `SaveWindow.pending` に結果を持ち、`agent_before_settle` と `agent_settled(aborted)` はそれを**告知する**。同じ本文を二度書かないことで重複を抑える（取り直しは D17 の 3 参照）。
3. **退避先を変更ごとに分ける。** 書き先は `<退避ルート>/<変更名>/`。採番は `createReportFile` がそのディレクトリを見るので、変更ごとに 1 番から始まる。告知は書いたパスをそのまま載せる。

**なぜ必要か（trace）。** W-3 は `evidence/process-exit.json` の 17 ケースで測った。`agent_end` の直後に SIGINT を受けた run（b1・b2）と SIGKILL（b7・b8）は `settled=0` で終わり、ファイルも告知も無かった。同じ時刻に SIGTERM・SIGHUP を受けた b3〜b6 は host が `agent_settled(aborted)` に到達するので保存されている。つまり「中断でも残る」は host が境界に到達した場合にだけ成立し、run 終端から境界までの間が抜け穴だった。書き込みを `agent_end` へ移すとその間が**書き込みの直後**になり、プロセスが死んでもファイルは既に disk にある（compat の `report-file-survived-sigint-at-agent-end` がこれを測る）。W-1 は `evidence/fallback-and-continuation.json` stage C・D・F で、途中版 `d-verify1.md` だけになって完成版が disk に届かないこと、応答ゼロの中断→継続では何も残らず告知も無いことを測った。W-2 は同じ証拠の final で、beta の `d-verify1.md` と alpha の `d-verify2.md` が同じディレクトリに並ぶ。

**代償。** ① 印の立ったあとの**無関係な入力**の応答も保存される。印は窓（検証のコンテキスト）に属し、「別のワークフローを開始する入力・`session_start`・ツリー移動」でしか消えないので、中断のあとに質問を打つと、その回答が `d-verify2.md` になる。ユーザー決定は「余分なファイルが増えることは許容する」なので、この方向を選んだ。② 1 検証の本数が最大 3 本になる（中断・続きの中断・完成）。上書きはしないので失われるものは無い。③ `agent_end` が書き込みを待つので、run の終端に disk 往復 1 回分の遅れが入る（4 MB の本文でも SIGHUP 時に完全な形で書けていることを `evidence/process-exit.json` e2 で確認）。④ 書き込みと告知が分離するので、プロセスが書き込みの直後に死ぬと**ファイルはあるが告知が無い**状態が起こる（spec「書き込みだけ済んで告知の前に終わった run」）。失うものがない側の失敗なので受け入れる。

- 代替 A: W-1 を「続きの run でモデルが保存する」に任せる（旧の挙動）。却下。スキルが保存を命じていても、応答ゼロの中断→継続では disk に何も残らず告知も無いことを実測している（stage E・F）。
- 代替 B: 中断の印を run 単位（次の入力が直後の run だけ）にする。却下。「次の run」を判定する状態が窓以外に無く、`session_start`・ツリー移動との境界が定義できない。
- 代替 C: 退避先のファイル名に変更名を埋める（`alpha-d-verify1.md`）。却下。変更名に `-` が含まれると系列の採番と分離できず、`reportSeriesPattern` の規則を曲げことになる。ディレクトリを分ければ採番規則を変えない。
- 対価: `SaveWindow` に `pending` と `awaitingContinuation`、`AnswerCandidate` から `attributable` の削除。新規の購読・層・interface は増えず、D11 の購読 1 本のまま。書き込みは既存の `createReportFile` を呼ぶので採番・非上書き・I/O 失敗の実装箇所は増えない（D12）。
- 撤回条件: `agent_end` が `agent_settled(aborted)` より後に届く host では前倒しが意味を持たない（その場合は互換性ランナーの kill プローブが `report-file-survived-*` を落とす）。そのときは告知と同時の書き込みへ戻す。`awaitingContinuation` は、無関係な入力の応答が変更ディレクトリに増えて利用者に迷惑になるなら、印を「直後の run 1 本だけ」に狭める（その場合はその限定を spec に書く）。

### D17 未完了の判定を host の verdict に置き、印を session に書き、連番の衝突を取り直す

d-verify3 の W-1・W-2 と、指摘「二つの session が同じ番号を選べば上書きされるか」への実測に対する固定。D16 の 1 条（印は `agent_settled(aborted)` で立つ）と 2 条（`pending` は 1 本）を、この節が置き換える。

1. **未完了の判定式（W-2）。** 「run が終わらなかった」は host の verdict で決める。host は turn の終わりに `_lastActivityOutcome = message.stopReason === "aborted" ? "aborted" : message.stopReason === "error" ? "error" : "completed"` を計算し、それを `agent_before_settle` の `outcome` に載せる（installed package `core/agent-session.js` の `_dispatchTurnEndBoundary` と `emitBoundary({ type: "agent_before_settle", outcome: this._lastActivityOutcome })`）。`agent_settled` が運ぶのは `aborted: boolean` だけで、ここには "error" が無い。よって spirits は次の 2 か所を読み、どちらかが未完了を言えば未完了とする:
   - `agent_end` の末尾 assistant message の `stopReason`（`aborted` / `error`）→ その run の本文が version だと分かる。D16 の書き込みは `agent_end` にあるので、告知の単語はこの時点で決まる。
   - `agent_before_settle` の `outcome`（`aborted` / `error`）→ `agent_end` に見えない run（末尾メッセージが無い、host がイベントを出さない）でも印が立つ。
   - `agent_settled(aborted: true)` は stopReason が `stop` を読んでいても stop に**格上げ**する（後から届く強い事実。`autoSaved` のクレジットも取り戻す）。Ctrl-C → 自動リトライ枯渇はこの式で捕まる: 実測では `agent_settled` が `aborted: false`、画面は `Error: Retry failed after 3 attempts: ECONNRESET`、印も告知も続きの保存も無かった（`evidence/tmux/ctrlc2.json` s1）。
2. **印を session に書く（W-1）。** 印は `pi.appendEntry(VERIFY_CONTINUATION_ENTRY_TYPE, { awaitingContinuation, changeName, series, storeId })` として session に残り、新しい runtime は `session_start` の `reason === "reload"` でだけ branch を遡ってそれを読む（`SessionStartEvent.reason` は `"startup" | "reload" | "new" | "resume" | "fork"`。routing が `spirits_step` でやっているのと同じ「新しい 1 件が答える」規則で、印を下ろすにも `awaitingContinuation: false` を追記する）。読めた場合は窓を開け直し、記録された対象を `pin.restore` で据え、`続きを待っている` を告知する。ただし告知はセッション開始の最中には出さない。TUI は session start のあいだにチャットを組み立て直し、そのときに呼んだ `ui.notify` は画面に残らない（実測 `evidence/tmux/ctrlc3.json` s2: 印は戻り継続の応答も `d-verify2.md` に保存されているのに、告知行は無い）。対話では続きの入力のときに出し、stdout モードではその場で stderr に書く。読めない場合（対象が空・深い検証の系列でない）は**失ったことを告知**する。`reload` 以外で復元しないのは、その会話は一度も検証していないのに、無関係な応答がレポートになるのを防ぐため。
3. **連番の衝突は floor で取り直す。** `createReportFile` は tmp に書いて `link` するので**上書きは起きない**が、取り直しが全くなかったわけではない。実測（8 つの `createReportFile` を同時に開く）では全員が同じ「最高番号 + 1」を読み、7 本が落ちて 8 本目が `EEXIST: file already exists` でリトライ上限を使い切った。この変更では**自分が落とした番号を floor** に覚え、次回 `max(ディレクトリの次の番号, floor + 1)` を取る。同じ名前に二度負けないので W 本の同時保存は高々 W 試行で収束し、上限（`VERIFY_REPORT_LINK_RETRY_MAX` 5 → 32）は「その収束を何本まで支えるか」の意味になる。尽きたらは断る（その旨の理由を返し、上書きはしない）。

**なぜ必要か（trace）。** W-2 は D16 の印が `aborted` 専用だった穴で、Ctrl-C を押して自動リトライに進んだ run が `aborted: false` で settle するため、完成した継続の応答が disk に届かなかった（s1: `files: ["d-verify1.md"]`、`continuedIsAFile: false`、`noticesAfterStop: []`）。W-1 は `/reload` が runtime を差し替える事実そのもので、印が runtime メモリにだけ在った実測が `evidence/tmux/reload-mark.json`（`/reload` 後の `続けて` で `continuedWritten: false`、告知も督促も無い）。3 は今回の指摘に対する実測で、tmp ファイル + `link` の非上書き性は保たれたまま**1 本が失われていた**。レポートを必ず disk に残すというユーザー決定（D15）に対しては、失われる経路そのものなので塞ぐ。

**代償。** ① 印が session に残るので、`/reload` をはさんでも無関係な入力の応答がレポートになる（D16 の代償 ① が reload 後も続く。印が消えるのは別のワークフローを開始する入力・`session_start`・ツリー移動・完了した保存の 4 つ）。② 系列の本数が最大 3 本になる（中断または失敗の版 → 続きの版 → さらに続き）。③ 印の記録は 1 run に 1〜2 件の session entry を追加する（`spirits_step` と同じ重み）。④ 保存手段の呼び出しが衝突すると、高々 32 回のディレクトリ読みと link 試行が発生する。⑤ 復元できない印の告知は、正常な reload では出ない（記録が無い／既に下りている場合は黙る）。

- 代替 A: 未完了を `agent_settled` の `aborted` でだけ判定する（D16 のまま）。却下。Ctrl-C → リトライでそれが `false` になることを実測している（s1）。
- 代替 B: 印を runtime メモリに留め、`/reload` 後は「印を失った」ことを教えてから保存しない。却下。session entry は既にこの層の手段になっており（`spirits_step`）、失う必要が無いものを失う。
- 代替 C: 衝突時に `rename` で上書きする。却下。他の session のレポートを壊す。`link` は保持する。
- 対価: `SaveWindow.pending` は 1 本から配列になり、`AnswerCandidate` に `kind`、`SaveWindow` に `writtenBodies` が増えた。`pin` に `restore`、`constants` に `VERIFY_CONTINUATION_ENTRY_TYPE`・`RUN_OUTCOME_*`・`VERIFY_REPORT_FALLBACK_NAME_MAX`/`VERIFY_REPORT_FALLBACK_UNNAMED`・version 1.9 の告知 3 組。購読は増えず D11 の 1 本のまま、書き込み先を作る実装箇所も増えない（D12）。`/reload` で step が復元される場合は step 由来の窓に印を乗せ、step が無いときだけ記録から窓を開く。
- 撤回条件: host が `stopReason` を `"error"` にしない（リトライ枯渇でも `"stop"` を読む）なら 1 の前者は無意味なので、`agent_before_settle.outcome` だけに縮める（compat の `incomplete-run-*` キーがそれを検出する）。session entry が reload をまたげない host では 2 が効かないので、その場合は「印を失った」告知だけを残す（互換性ランナーの `mark-survived-the-reload` が落ちる）。floor 付き link のリトライが 32 で足りず断る実運用が出るなら、上限を上げる（上書きはどのみち行わない）。

## Risks / Trade-offs

- [中断の印が、無関係な入力の応答をレポートとして保存する] → 意図した代償（D16）。窓が閉じるのは別のワークフローを開始する入力・`session_start`・ツリー移動だけで、退避先ではなく対象変更のディレクトリに次の番号として増える。利用者は告知のパスでそれに気付ける。印は D17 で session に残るので、`/reload` をはさんでもこの代償が続く（復元できたことは告知するので、予期しない 1 本には気付ける）。
- [書き込みを `agent_end` へ前倒しすると督促で続いた run と二重になる] → `pending` が未通知の書き込みを 1 本持ち、同じ run に境界が何回来ても本数を増やさない（`test/verify-report-register.test.ts` の「a settle boundary reached again after a saved report neither nudges nor adds a file」）。前倒しが壊れる理由はコード側に無く、前提は host が `agent_end` のハンドラを await することだけ（installed package の `await handler(event, ctx)`）。
- [窓が開いたままの run で不用意な保存が走ることがある] → 受理が run の候補 (`deep`) と窓の状態 (`pending`) を見るので、検証のステップが開いていた run と続きの run 以外の応答は書かれない（D13・D16）。残るのはモデルが自分で保存を呼ぶ経路だけで、これは保存手段を隠さないこと（intent A3）の代償として受け入れている。書き込みは検証の系列に連番で、既存ファイルは上書きせず、成功時は保存先を 1 回伝えるので、想定外の名前は利用者が目視できる。
- [自動保存の本文が「保存します」だけの短文になる] → 空でなければ書く（model の判断を挟まない）。本文が不適切なときは新しい検証で次の番号に書き直す。1 検証につき 1 本なので影響は 1 ファイル。
- [run に複数の assistant メッセージがある（ツール実行を挟む）] → D3 どおり末尾の assistant メッセージだけを使い、そのメッセージにテキストが無ければ遡らず候補なしとして書かない。複数テキストブロックは連結し、tool_use / tool_result は本文に含めない。ツール実行のあとに本文が無い run は自動保存されないが、その場合は保存手段を後続の run で呼べる（spec「中断した run では自動保存しない」と同じ救済経路）。
- [auto-save と run の continue で二重保存] → 試行済み・保存済み・この窓が既に書いた本文（`writtenBodies`）・1 回上限のフラグで抑止（D5・D6・D16・D17）。`pending` を配列にしたのは、リトライで同じ run が複数回終わったときに**同じ本文なら書かない**が**完成した別本文なら書く**ほうを優先したためで、抑制は本文の同一性で行う。
- [二つの session が同じ変更へ同時に保存して 1 本失われる] → `link` は排他なので上書きは起きないが、取り直しが同じ番号に戻っていた実測を floor で塞ぐ（D17 の 3）。取り直し上限を越えた場合は理由を返して断る。自動保存が断られたときは「disk に無い」旨の告知が出るので、黙って失われる経路は残さない。
- [`agent_end` の購読を増やす] → host の公開イベント 1 本の追加で、既存の `routing` の `agent_settled` 順序への依存は D1 により縮小する。
- [督促が消えて深い検証のレポートの質が下がる誤解] → 自動保存は本文を変えず、画面には同じ本文が出ている。品質は検証の本文側の問題で、保存の保証とは切り分ける。

## Migration Plan

既存の `verify<N>.md` / `d-verify<N>.md` は読むだけで、書き換えはしない。同梱スキル `sprt-opsx-verify-deep` の version を 1.6 → 1.7 に上げ、bundle と manifest を再ビルドする。`README.md` の検証レポートの節と、有効窓・自動保存の記述を同じ変更で更新する。ロールバックは product の revert のみ（保存先フォーマットは不変なのでデータの巻き戻しは不要）。アーカイブ時は RENAMED に加え、この変更が MODIFIED へ挙げた `検証種別ごとの連番でファイル名を決める` と `失敗した本文の再試行は同じ検証では受け付けない` も本仕様へ同期する（タスク 7.2）。

## Open Questions

- リストアした深い検証の自動保存（d-verify1 S-1）は D13 で解決した。spec 側へ「リストア後は自動保存しない」の除外文は入れておらず、実装が SHALL を満たすほうに寄せてある。`/reload` 後に**督促**をしない規則は不変で、そこだけ自動保存と規則が分かれる。
- 既定の検証（`verify` 系列）へ自動保存を広げるか。今回は督促規則を壊さないため対象外。
- 中断した run の境界はタスク 5.1 で実測済み（Context 参照）。`agent_end` を通り `agent_before_settle` を通らないので、中断の告知は `agent_settled(aborted)` が担う（D15）。書き込みは D16 で `agent_end` にあるので、告知より前にプロセスが死んでも本は残る。実測が `agent_end` も出さない host では中断 run の本文は残らないが、その場合は互換性ランナーが `interrupted-*` のキーで検出する。
- プロセスを実際に死なせるプローブ（compat の `verify-report-exit.ts`）は `agent_end` 直後のシグナルだけを扱える。書き込みの**最中**（tmp への write と link の間）に合わせる手段はないので、そこは限界として spec に書く（D16、spec「自動保存は run の終端で書きプロセスの死の限界を認める」）。電源断も同じ扱い。
- 対話モードで Ctrl-C を押す経路は rpc モードの SIGINT とは別の経路（TUI がキーとして受け取る）なので、実機で測って evidence に残す（タスク 9.7）。
- 変更ディレクトリが書けないときにレポートが変更の外へ出る（D15）。これを「変更の一部として読み戻す」仕組みは持たせない。変更を reopen して保存し直すほうが、フォールバックの本文がどこから来たかを追えるため。
- 深い検証の run が `d-verify<N>.md` を自動保存した**直後**、同じ検証の後続 run がモデル自身の保存で `d-verify<N+1>.md` を増やす経路は、実機で観測済み（task 5.1 の `save-worked-after-the-step-closed`、task 5.2 の `laterSaveFound`）。重ねて保存する運用を減らすのはスキル本文の指示（4.1）に依り、製品側は重ね書きを拒否しない（D6）。
