# Design

## Context

- 会話境界は `commands/clear.ts` が持つ: `/spirits-clear` は `spirits_clear` custom entry を 1 本追記するだけで、`context` ハンドルが分支の射影から境界前のメッセージ数を数えて毎リクエスト落とし、`session_before_compact` が消した会話を要約に持ち戻らない。同じ層に既にある仕組みで、塊の文脈区切りはこれを使う (intent A-4)。
- システムプロンプトの節は `harness/intent/prompt.ts` の形が既存: `before_agent_start` で `event.systemPromptOptions.sections[<節名>]` に本文を入れる。階段は step 名で判定している (`opsx-propose` 限定)。今回は同じ機構で step 名ではなくオーケストレータの状態で門掛けする (intent A-6)。
- 拡張からスキルを起動する唯一の公開経路は `pi.sendUserMessage(text, { expandPromptTemplates: true })`。これは `prompt()` 経由で input ハンドラを通過し (`source: "extension"`)、`/skill:<name>` を展開する。routing の phase はこの input でステップを開く (開始コマンド判定は `getCommands()` に実在する starter だけ)。registered command の入力 (`/spirits-apply` 自体) は input を通らない (intent A-5)。
- 層規則は正本 `docs/architecture/convention-registry.md` の `ARCH-SPIRITS-LAYER` が決める (import 先の許可は同エントリを参照し、写しはここに置かない)。openspec CLI の runner は `verify/change-root.ts` にあるが兄弟層なので import しない。
- 再利用する既存の部品: change 一覧の読取は `commands/change-completion.ts` (同じ `commands` 層)、所在解決は entry が既に持つ `resolveChangeRoot` (`ManagedCommandsDeps` の既存フィールド)、run の最終 assistant テキストは `shared/run-answer.ts`、change 内の通常ファイル読み書きは `shared/regular-file.ts`、プロンプト節の形は `harness/intent/prompt.ts`。
- `STEP_DEFINITIONS` は `dual-model-routing` spec の表と `test/constants-steps.test.ts` が mirror する。`openspecPromptSources()` は各ステップの「最初の `/skill:` starter」を prompt template の本文元にする (`constants.ts`)。
- tasks.md の実物は `## 1. 見出し` グループと `- [ ] 1.1 …` ラベルの形 (archive の実例どおり)。チェック状態が完了の唯一の正 (spec `spirits-apply` / 塊は tasks.md のグループ 1 つ)。
- `/opsx-apply` と OpenSpec の apply スキルは何もしないまま残す (intent「やらないこと」)。
- ホストのイベント意味は現行固定版 `PINNED_PI.version` (Pi 1.8.0) での既存 usage と揃える: 中断 run は `agent_end` と `agent_settled(aborted: true)` に届き `agent_before_settle` を通らない。境界の `outcome` は最終 assistant メッセージの host の読みで、provider リトライ枯渇は `error` を言い `aborted` は false のまま (`RUN_OUTCOME_ABORTED`/`RUN_OUTCOME_ERROR`)。

## Goals / Non-Goals

**Goals:**

- 1 コマンドで「区切り → 塊 → 要約 → 次塊」のループを最後まで進め、中断・再起動後は進行ログから組み直せる。
- 塊の文脈は (a) 境界で落ちる会話、(b) 節として注入される change 本文・要約・追加の指示、(c) スキル起動行の塊タスク、の 3 つだけで決まる。
- routing の step 機構をそのまま使い、opsx-apply の設定 (role/thinking) と振り分けが既存と同じ経路で効く。

**Non-Goals:**

- 塊の自動並列実行、複数 change の同時 apply。
- 進行ログの履歴 UI・編集 UI (`intent.html` のような読み書き面は作らない)。
- 会話の圧縮そのものや `context` ハンドルの改修 (既存 clear 機構の再利用だけ)。
- 完了判定を要約から行うこと (常に tasks.md)。

## Decisions

### 1. 配置: 登録済みの `commands/` 直下に `apply-*` モジュール + entry 注入

コマンド本体・塊組み立て・進行ログ・節注入は `packages/spirits/src/commands/` の直下に `apply-run.ts` / `apply-chunk.ts` / `apply-log.ts` / `apply-prompt.ts` / `apply-resolve.ts` として置く。新しいディレクトリは作らない (`registry:layer-members` に載っていない経路を足すと、その有無を検査が確かめないため新しい継ぎ目がレビューに上がらない)。開くステップの状態 (実行中ブロックの有無) は `commands/apply-run.ts` が持つ小さな状態オブジェクトを new し、entry (`src/index.ts`) がコマンド登録と `before_agent_start` 節の登録の両方にそれを渡す。`harness/intent/prompt.ts` 相当を harness に置くと routing の step 情報が届かず、かといって routing に置くと host UI 面 (registerCommand) を触る階層が崩れる。

**継ぎ目を足さない案**: `commands/` の既存モジュール (`change-completion.ts` の隣) に 1 ファイルで置く。対価は、塊・ログ・節・run が 1 モジュールに寄り、フェイク host の既存テストがそのまま使えること。
**採った理由と対価**: 5 モジュールを 1 ファイルに寄すと 4 つの状態 (塊の選択・ログ・節・run) が渾然となり、run の待機と節の門掛けの切り分けが失れる。一方でサブディレクトリは登録表に新しい経路を足す継ぎ目になるので、`commands/` 直下に 5 モジュールを並べる (対価はファイル名が `apply-` 接頭辞で揃うことと、`change-completion.ts` の隣に同じ層のモジュールが増えること)。`registry:layer-members` は変えない。
**撤回条件**: モジュール間の実質的な import が 2 方向以上になり、テストが 1 モジュール単位で成立しなくなったら、境界そのものを問い直す。そのときは新しいレイヤを登録してレビューに上げる (サブディレクトリの追加では解決しない)。

**中間ディレクトリも所属表で確かめる**: 層の検査は最深の登録先の手前にある未登録ディレクトリも報告する (`commands/apply/` を作れば、親の `commands` が登録済みでも中間の `apply` を報告する)。この検査があるので Decision 1 の「サブディレクトリは継ぎ目」が機械確かめされ、新しい階層を足すときは検査と正本 `docs/architecture/convention-registry.md` の両方に一覧が要る (task 10.4)。

### 2. 塊起動: `sendUserMessage` + starter 追加、既存 step `opsx-apply` を再利用

各塊は `pi.sendUserMessage(`/skill:sprt-opsx-apply ${changeName}\n\n<塊のタスク>`, { expandPromptTemplates: true })` で起動する。`STEP_DEFINITIONS.opsx-apply.starters` に `/skill:sprt-opsx-apply` を**末尾に追加**するので、phase.handleInput がその input を見て `opsx-apply` ステップを開き、`/spirits-role opsx-apply …` の設定 (role・thinking) がそのまま効く (spec `dual-model-routing` / 拡張から渡した開始コマンドも同じステップを開く)。末尾追加が重要で、`openspecPromptSources()` は最初の skill starter を読むため、先頭にすると `/opsx-apply` の同梱 prompt template の本文が乗り変わる (`test/constants-steps.test.ts` と supply 系テストで固定)。差分の `dual-model-routing` 要件は、表を同じ要件内のシナリオへ移して本文を規範文だけにし、`openspec validate add-spirits-apply --strict` の終了コード 0 と warning 0 件を完了条件とする (既存の 4 シナリオと、追加した 1 シナリオはそのまま)。

塊の生命は 5 段階に分け、それぞれを独立に定義して潰さない。(1) **送出**: `pi.sendUserMessage(`/skill:sprt-opsx-apply ${changeName}\n\n<塊のタスク>`, { expandPromptTemplates: true })` で pending (`{ text, change, group }`) を作る。(2) **起動確認**: 送った起動文そのものを pending に保持し、`before_agent_start` の user メッセージが**展開後の起動文とその塊のタスク行**と対応したときだけ起動を確認する (step 名・時間順・他の run の終端だけでは確認しない)。一致しない送出は pending として保持せず、他の run の終端で解くこともしない (無関係な run がその塊の記録を稼げる)。送出が失敗したときは待機を作らない。(3) **回答取得**: `agent_end` の `messages` から `shared/run-answer.ts` で候補を更新するだけ (1 塊に end が複数あり得る。ここで終端にしない)。(4) **終端**: 最後の settle 境界をブロックの終端にする。成否は既存 `verify/register.ts` と同じ読みで、中断 run は `agent_before_settle` を通らず `agent_settled.aborted === true` で知り、それ以外は境界の `outcome` (`error`/`aborted`) が話す。(5) **分岐**: 中断・エラーでは全部チェックしていても次を送らない。進むか止まるかの分岐は spec の判定表 (全完了 / 未完了 / 中断では止まる) に置き、ここで使う判定は**その run で塊が始まったか否か**だけにする。routing が渡す `RoutingPhaseHooks.onStepChange` の runId と `agent_settled` の突合せはしない (`createRoutingPhase()` は routing の中で作られ、hook は entry から通らない)。

**起動前チェック**: `getCommands()` の `skill:sprt-opsx-apply` が `source: "skill"` で書き出し先の下のファイルであるときだけ塊を出す (`harness/intent/prompt.ts` の `resolveIntentSkill` と同じ読み方)。同名の利用者版だけでは起動せず通知する。スキル名の通常の優先順位は変えない (spec / 同名の利用者版だけでは起動しない)。

**継ぎ目を足さない案**: 起動確認を作らず、送った順で settle を拾う (コード 1 箇所減)。run を始めない入力と待ちだけが残る場合が区別できず別 run の終端を拾うため不採用。**対価**: `verify/register.ts` が既に agent_end 候補 + settle 終端 + aborted/outcome を同じ形で読んでおり、節ハンドラと同じ `before_agent_start` を増やすだけ。**撤回条件**: 展開の形が変わって起動行が読み取れなくなったら routing の step record (`RoutingPhaseHooks.onStepChange`) を entry から通す案へ切り替える (その場合は entry から hook を通す手順を先に決める)。

**却下案**: `ctx.ui.setEditorText` (Enter が要って自動ループが壊れる) / 新規 step 名 `sprt-opsx-apply` (`/spirits-role` の new role setting item 追加になり intent「やらないこと」に反する)。

### 3. 節のゲートは「orchestrator が実行中」という状態であって step 名ではない

節注入の gate は「このセッションに `/spirits-apply` のオーケストレーションがあり、いま塊が走っている or 待機中」であって step 名ではない (`opsx-apply` を見ると通常の `/opsx-apply` や OpenSpec apply スキル利用中にまで節が入り、既存の挙動を変える — intent「やらないこと」)。状態は orchestrator インスタンスの `{ phase: "running"|"waiting", change, … }`。`before_agent_start` はその参照を entry 経由で受け取り、**同じ change を続ける run** (自前の pending 起動、または待機中の継続) にだけ節を入れる。他のステップが始まった場合は状態を捨てて節も止める。同じ step 名 `opsx-apply` の別入口 (通常の `/opsx-apply`・`/skill:openspec-apply-change`) も**別の開始**として数え、節注入も待機も終える。継続は同じセッション・分岐に限る (分岐移動 `session_tree` とセッション切替 `session_start` では状態を捨てる — `verify/register.ts` と同じ close 形)。

**対価**: 状態 1 個で「実行中・待機中」の両方を表し、run との対応は Decision 2 の起動確認に寄せる。**撤回条件**: 節が別の change や別ステップの run に漏れた場合は、gate を run 単位の照合へ強める。

順序は spec のとおり固定分 (intent.md・proposal・design・specs) → 可変分 (tasks.md 該当グループ・要約列・追加の指示)。各文書の読み取り失敗はその分だけ除外 (`harness/intent/prompt.ts` と同じ失敗ポリシー)。読み取りは選択済み change ディレクトリの内側に限る。末端だけでなく経路の中間部分も change の内側であることを確かめ、change を通る symlink は開かない (`shared/regular-file.ts`)。節を渡すのは (2) で起動を確認した run だけとする。

### 4. 進行ログは JSON Lines 1 ファイル: `<changeRoot>/spirits-apply-log.jsonl`

塊ごとに 1 行追記し、受理した新しい追加の指示は**最初の塊を起動する前**に 1 行 (`kind: "instructions"`) 追記する。1 行 = `{ kind, change, group?, tasks?:[ラベル], doneInChunk?, doneOutside?, files?:[パス], blocked?:[{label, kind:"依存"|"理由", ref?, text?}], summary?:{ decisions, deviations, interfaces, leftovers }, extraInstructions?, ts }`。`files` は成功した `edit` / `write` の `tool_result` から集めたもの、`blocked.text` は `5.5 停止 <理由>` の本文 (項目あたり上限まで)、`blocked.ref` は `5.5 停止 依存 6.3` の `6.3`。読み直しは全行を走って最終行の種類と独立に最新状態を組み立てる。再開時の追加の指示は「引数にあれば置き換え、無ければログ中の直近の値」(spec の再実行シナリオ)。

書き込み・読み出しは `shared/regular-file.ts` を使い、リンクを追わない。置き場が change ディレクトリ内の通常ファイルでないと確認できない場合は更新せず通知する (切れた symlink や他所を指すリンクへ書き込まない)。会話で塊を片付けた継続 run も、同じ schema の 1 行を追記してから次の塊へ進む (Decision 7)。待機中の継続応答も未完了の回から差分を行として追記する。

追記は task 1.3 で `shared/regular-file.ts` に足す追記関数で行い、既存行を切り詰めない。末尾の行が改行で終わらなければ行区切りを補い、壊れた末尾と次の追記を別行にする (不完全な末尾は読みなおしでは無視される)。読み直しは全行を走って最新の指示・要約を最終行の種類と独立に復元し、次の塊の選択は現在の CLI のチェック状態から行う (ログ末尾で選ばない)。**再開の保証は記録成立後**: 必要な追記 (最初の塊を起動する前の `kind: "instructions"` を含む) が書けなければ通知して次の送出を止める。

**却下案**: Markdown (機械読みなおしの約束が弱く、見出し解釈で壊れる) / JSON 配列全体の書き直し (追記の途中で壊れたら全履歴が消える)。**継ぎ目を足さない案**: change ディレクトリ内の新規ファイルを避け、custom entry で塊結果を持つ (`VERIFY_CONTINUATION_ENTRY_TYPE` の形) — 別セッション・コマンド打ち直しの再開 (intent A-8) が change 単位で読めなくなるので不採用。**対価**: 追記のみなので途中で壊れても履歴が消えない。既存の `shared/regular-file.ts` の開き方をそのまま広げる。**撤回条件**: UI・編集面が要ること、同一 change への多重起動が実害になったときは形式ごと問い直す (排他は追加しない — intent「やらないこと」)。

### 5. 変更ファイルとタスク完了の算出

- タスク完了: 塊が終わるたびに `openspec instructions apply --change <name> --json` を読み、応答が返す追跡タスクの完了状態 (`done`) と `sourcePath` / `line` を Markdown の `## 番号.` グループへ対応付けて、塊内 (対象グループ) と塊外 (それ以外) を分ける。CLI が呼べない、または未完了タスクがどのグループにも入らない場合は**全部完了とせず停止**して理由を知らせる (intent A-3「塊が終わるたびに openspec CLI で読み直し」)。チェックを付けるのはスキル自身の行い (spec 塊は同梱スキル sprt-opsx-apply の起動で実行する)。各追跡タスクは `done` / `sourcePath` / `line` とラベルが揃って確定できるものだけを数え、いずれかが欠けた応答は「読めない」場合と同じ扱いにして停止する。
- 編集・作成ファイル: 塊 run 中の `tool_result` で、`isError` が偽かつツール名が編集系 (`edit` / `write` の set は定数で持つ) の呼び出しから `input` のパスを収集する。`tool_execution_end` は `args` を持たないため使わない。bash 経由の書き出しまは追わない (手掛かりでなく一覧のため。誤りが許される場面は spec が「手掛かり」として定義済み)。
- 完了判定の入力は CLI が読み取る tasks.md のチェック状態だけであり、上記 2 つ (編集ファイルとモデル分) は要約への記入材料にとどまる。数えるのは `sourcePath` が選択済み change の tasks.md 内のものだけとし、他の源は数えない。
- 結果は三級: `done` (対象グループが全部チェック済み)/ `waiting` (申告なしの未完成)/ `blocked` (CLI が読めない・未完了タスクを見出しへ対応付けられない)。全部チェック済みに古い申告が残るだけなら `done` として進め、申告はログにそのまま写す。

**対価**: 完了根拠を CLI の追跡タスクと対応付けに固定することで、モデルの申告・要約が完了判定へ入る余地を無くす (spec / 完了判定はコードと tasks.md)。**継ぎ目を足さない案**: 塊の終わりで CLI を呼ばずログの差分だけで進める案は、塊の外で手で入れた完了を拾えず A-3 の読み直し要求に反する。**撤回条件**: 応答形 (`done` / `sourcePath` / `line`) の壊れが起きたら停止 + 通知 (完了扱いしない) を既定へ格上げする。

### 6. モデル分の受け取り: final message の見出し塊と上限までの切り出し

同梱スキル `sprt-opsx-apply` の SKILL.md に、最後のメッセージへ「決めたこと / design から外れた点 / 後の塊が使うインターフェース / 残った課題 / (未完了があれば) 申告行」を書くよう指示する。申告行は 2 形だけとする: 後ろのタスクが先に必要なときは `<label> 停止 依存 <ラベル>`、それ以外は `<label> 停止 <理由>` (上限までの短文)。また、スキル本文には「本文は渡し済みで、コードは必要な所だけ読む」と書く。ハーネスは run 終了後、分支の最終 assistant メッセージから同じ見出しの塊を抜き出し、項目あたり上限 (定数。1 項目につき文字数で切る) を超えたら切って要約に写す。申告行は先頭がタスクラベルで、次が `停止`、残りが `依存 <ラベル>` か理由本文のものだけを受け取り、解釈に失敗したら「申告なし」扱いで、進行は spec の判定どおり (全完了かで自動、そうじゃなければ待機)。塊ウィンドウ内の複数 `agent_end` は終端まで蓄積するので、完了・編集が 2 つの応答に分かれても両方が要約に残る。

**継ぎ目を足さない案**: 申告を申告ツールの追加で受けると新しい tool 面が増えるので不採用。**対価**: 見出し塊と 2 形の申告行は `harness/intent/prompt.ts` が既にやっている本文注入と同じ形。**撤回条件**: 決め打ちの形がモデルに守られず壊れる事例が続いたら、ツール形への置き換えを別途議論する。

### 7. 待機と解除

オーケストレーションは `input` で結果を返すハンドラを持たない (`handled` を返すと run を始めないため、自分の塊の起動も利用者の入力も飲み込む)。解除は次の 2 つに固定し、いずれも既存の登録ハンドラからの連絡で、新しい拡張点は作らない。(a) routing が**別の開始を受理した**観測 — 自前の starter 以外の starter と一致する入力。同じ step 名 `opsx-apply` でも通常の `/opsx-apply`・`/skill:openspec-apply-change` が受理されたら orchestration を終える (spec / 他のステップの run には節を入れない)。(b) 手動の `/spirits-clear` のハンドラが orchestrator に連絡する。もう 1 つ、解除ではなく前置の gate として `/spirits-apply` の再投入がある — **対象解決の前に**断って知らせるだけで、待機も実行もそのまま残す (解除と読むと「状態を変えない」に反する。spec 再投入は対象解決の前に断られる)。この gate は最初の await より前に置き、既に開始があれば一覧も所在も読まない。

**開始の予約**: `/spirits-apply` は最初の await より前に orchestration を 1 件だけ予約する。手動開始は routing の受理後に、await の間に予約が無いことを確かめてから境界を記入し、予約があれば待機へ切り替える ( await 前に始まった run に節を渡さない)。自前送出の除外は pending に保存した起動文との対応で行い、同じ文を手で打ち始めた開始は自前として除外しない。

**知らせの届け先**: 進行・停止・終了の知らせは対話では通知 UI、それ以外のモード (print / JSON) では stdout の形式を変えない場所 (stderr) に書く (`verify/register.ts` と同じ)。

待機を解かない入力 (自然言語の返答など) が **run を始めてから終わったら** Decision 5 の読み直しを行い、待機塊が片付いていれば要約の 1 行を追記してから次塊へ進む (spec / 会話での解決から続く)。run を始めなかった入力は待たない。他ステップ開始で状態ごと終了 (進行ログは残るので再実行で続けられる)、`/spirits-intent-apply` など step を開かない入力は解除に含めない (Open Questions だった項目をここで確定)。継続は同じセッション・分岐に限る (Decision 3)。
セッション終了 (`session_shutdown`)・`/reload`・分岐移動 (`session_tree`)・セッション切替では進行中のループを止めて状態を捨てる。再開はコマンド打ち直しで logs から (完了条件「起動し直して同じコマンド」の根拠)。

### 8. change 解決と openspec CLI

一覧は `commands/change-completion.ts` が既に持つ `pi.exec("openspec", ["list", "--json"], { cwd, timeout: OPENSPEC_CLI_TIMEOUT_MS })`・失敗分類・JSON 読取を同じ `commands` 層から再利用し、自動採用 (1 件) と選択候補 (複数)、`%` の絞り込みと呼ぶ側の完全一致判定だけを追加する。一覧の再実装はしない (`ARCH-DUP`)。

語の分類は `%` 補完と同じ文字級 `[A-Za-z0-9._-]` (`CHANGE_COMPLETION_WORD_CHARS`) を共用し、定数を新設しない。狭いフィルタ `CHANGE_COMPLETION_NAME` は補完の一覧に無意味な名前を出さないための安全フィルタで、補完側に残し、このコマンドの完全一致とは分離する (`Fix_v2` は候補だが一覧から外れる — intent A-2 のとおり)。

pi への登録名は `spirits-apply` (スラッシュ無し。利用者の入力は `/spirits-apply`。既存の `COMMAND_SPIRITS_CLEAR = "spirits-clear"` と同じ形)。所在は `ManagedCommandsDeps.resolveChangeRoot` の既存フィールドをそのまま使い、新規の deps フィールドは追加しない (`commands/intent-apply.ts` と同じ受け取り)。

一覧読取は全件を返す側を使い、分類用の語彙と補完の安全フィルタは別々に保つ (補完の一覧から落ちる名前も apply では候補になる)。選択 UI は安全な表示ラベルと内部名を分け、採用するのは選択で確定した内部名だけとする。

**継ぎ目を足さない案**: apply 専用の一覧読取を足さず change-completion のものを export して共用する (`ARCH-DUP`. 層は跨がない)。**対価**: 失敗分類を補完と共用でき、選択 (複数時の `ctx.ui.select`。無い・取消では実行しない) と完全一致判定だけを呼び側に残す。**撤回条件**: apply と補完で読む結果が食い違う変化が出たら共用をやめ、読みを分ける。

### 9. タスクグループが無い change では実行しない

tasks.md に `## 番号.` グループが 1 つもない change は塊を作れないので、断って理由を知らせる (intent 未決事項の決定: 全タスク 1 塊への縮約は「ブロックの読み直し」規則を曖昧にする)。

## Risks / Trade-offs

- 同一 change を複数セッションで同時に apply すると進行ログが競う → 起動時に「走っているオーケストレーションが無い + 進行ログ最終行が未完了塊で待機中」だけを引き継ぎ、書込みは追記のみ (last-writer-wins per line)。多重起動検出はしない (範囲外)。
- 塊 run の途中でプロセスが終わると、その塊は未完了のままログに追記されず会話だけ進む → 再開時に tasks.md と log から再構築され、次の塊組み立ては again そのグループを塊にする (未完了グループが先頭に残るため自然に一致)。
- `/spirits-role opsx-apply` の設定は通常 apply と共有なので、塊の role だけ別にする手段はない (intent「やらないこと」の帰結。必要なら step 分割を別途議論)。
- `sendUserMessage` の input が steer/follow-up 扱いになるのは agent 実行中だけ。実行中にコマンドを打った場合は「実行中なので待つか、次の idle で」と案内して断る (開始条件は idle。予約とチェックは最初の await より前で、非 idle の投入は対象解決に入らない)。
- tasks.md を利用者が手で編集してラベルが消えると判定が壊れる → ラベルを持たない行はタスクとして数えない既存 parse 規則に含め、検証セクションで確認する。
- 完了状態を CLI の応答から読むため、`instructions apply` の応答形 (追跡タスク・`done`・`sourcePath`・`line`) に依存する → 応答が読めない・ラベルが対応付けられない場合は停止して知らせる (完了扱いしない)。フェイク host の固定応答で両方をテストする。
- 会話解決の継続 run がどの塊のものかの判定を誤ると、待機中の塊へ間違った行を追記する → pending の起動確認 (Decision 2) と同じ change 判定 (Decision 3) だけで決め、本文内容では判定しない。

## Migration Plan

新コマンド・新同梱スキルの追加のみ。既存コマンド (`/opsx-apply`) と OpenSpec apply スキルは不変。無効化は既存 `SPIRITS_BUNDLED_SKILLS=0` で足りる (同梱版が読み込まれない → コマンドは断る)。ロールバックは starter 追加と登録の削除。

## Open Questions

なし。かつての論点のうち、待機解除の範囲 (`/spirits-intent-apply` を含めるか) と run の識別は Decision 2 と Decision 7 で、グループが 1 つもない change の扱いは Decision 9 で、実行中の投入は Risks で確定した。
