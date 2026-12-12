# Design

## Context

動機は proposal.md の Why を参照。現状の材料と、この設計が前提としていないことをここに書く。

- 意図の層は既に `packages/spirits/src/harness/intent/` にある。`prompt.ts` は propose の run に節を足し、`transcript.ts` は run の終わり (`agent_before_settle`) に対象の `intent.md` を解決して TUI へ出す。対象の解決は 2 段 (run のあいだの top-level read / write / edit の観測が主、入力の第一引数を `openspec status --change <name> --json` の `changeRoot` から引くのが補助) で、状態は実行識別子 `runId` を鍵にした `StepRun` に乗っている (`openspec/specs/opsx-intent/spec.md` の 意図表示の対象の解決・意図表示の頻度)。
- 層の許可は `docs/architecture/convention-registry.md` の `registry:layers` が正で、`harness` も `commands` も `verify` を import できない兄弟層である。`verify/change-root.ts` の CLI 解決を両方から使うには entry (`index.ts`) からの注入が要る。既存の前例は `transcript.ts` への `parseCommandInput` / `parseChangeRoot` の注入 (show-intent-after-propose の Decision 5)。
- コマンドの置き場 `commands/register.ts` は `registerManagedCommands` の中に `/spirits-role` と `/spirits-clear` を持つ。`openspec/specs/managed-commands/spec.md` の「ホストを問わず登録する専用コマンド」は登録すべきコマンドを挙げるだけで網羅リストではないため、`/spirits-intent-apply` を足してもその要件は変わらない (変更するのは `opsx-intent` 側)。
- ホストの事実 (pinned host の型と dist を读本セッションで確認): `RegisteredCommand.handler` は `(args: string, ctx: ExtensionCommandContext)` (`dist/core/extensions/types.d.ts:1213`)。`ExtensionUIContext` は `setEditorText` / `getEditorText` / `notify` を持つ (`同:155,157`)。`agent_before_settle` は `BoundaryState.outcome: AgentActivityOutcome = "completed" | "aborted" | "error"` を運ぶ (`types.d.ts:772` と `:806-819`)。`_lastActivityOutcome` は `agent-session.js:547-548` で assistant message の `stopReason` から決まり、`:1645` の `agent_before_settle` に載る (ハンドラが 1 つも無いと `:1640` で境界自体が飛ぶ)。`agent_settled` は `{ type, aborted }` だけで、`_emitAgentSettled` (`:741-747`) が `_agentRunAbortRequested` を渡す (`types.d.ts:820-825`)。型コメントは「自動リトライ・compaction・queued continuation が走らないと確定した後」で、`aborted` に error の区別は無い — provider の自動リトライが枯れた run は `aborted: false` で通る (同じ事実に `constants.ts` の改版標識のコメントと verify 層の実測が当たっている)。
- ホストの事実 (コマンドの引数の切り出し、`dist/core/agent-session.js:1791-1795`): 拡張コマンドは `/name rest` を **最初のスペース 1 個**で割り、`commandName = text.slice(1, spaceIndex)`、`args = text.slice(spaceIndex + 1)`。コマンド名は `args` に入らない。利用者が `/spirits-intent-apply add-foo` から始まる貼り付け文を送ると、ハンドラが受け取る文字列の 1 行目は `add-foo` で、2 行目以降は改行を保ったまま届く。解析はこの形で受け、その形でテストする (tasks 7.1)。貼り付け用の文の 1 行目にコマンド名を置くのは、host にコマンドとして認識させるためである (spec 貼り付け用の文の形)。
- 依頼の前提 (Pi 1.8.0 で利用者が確認済み): プロンプトテンプレート (`/opsx-update` 等) は引数の改行を空白に置くため複数行の全文は渡せない。拡張コマンドのハンドラには改行が残る。実装時に実機でもう一度確認する (Risks)。
- このセッションで実測したこと: (1) `with { type: "text" }` の `.js` import は実行時にも `bun build --target=bun` の結果にもソース文字列として入る (関数本体がバンドルの文字列に出る)。(2) 同じ specifier の text import と module import を 1 ファイルに混ぜると `bun build` が `No matching export in "paste.js" for import "buildPasteText"` で失敗する (tsc は通る)。(3) sibling の `.d.ts` に既定エクスポート = string と名前付きエクスポート = 実関数を書けば、`allowJs` なしの NodeNext / `verbatimModuleSyntax` / `erasableSyntaxOnly` の設定で tsc は 0 件で通る。ambient の `declare module "*.js"` は実ファイルのある specifier の名前付き import を壊すので使わない。(4) change のディレクトリに `intent.html` を置いても `openspec validate --strict` と `openspec status --change <name> --json` は従来どおり exit 0 で、`changeRoot` も変わらない (openspec はそのファイルを読まない)。(5) archive した change 名に対する `openspec status --change <name> --json` は exit 1 の `change_error` で、`changeRoot` は返らない。

## Goals / Non-Goals

**Goals:**

- 意図の往復 (読む → 編集する → `intent.md` に戻す) を LLM なしで成立させ、意図を書き換える唯一の mechanically 検証された経路を `/spirits-intent-apply` に集約する。
- 正本は `intent.md` で、`intent.html` はその作った時点の写しである。HTML を作るのは (a) propose の run が中断でもエラーでもなく確定して終わった後と、(b) apply が `intent.md` を書き換えた後の 2 回で、条件は別々に持つ (spec 意図編集 HTML の作成 と `/spirits-intent-apply` の成功時の挙動)。
- 意図の知識 (`intent.md` の 5 項目の形、行数の数え方、change の解決) を 1 箇所に保ったまま、ブラウザ側と spirits 側で共有する。
- 新しい挙動を既存の縮退規約の下に置く (HTML 層の購読が失敗しても中核と既存の意図の節・表示は生きる)。逆方向は階層を置いて、意図表示の対象の観測が行われない run では HTML も作らない (Decision 2)。

**Non-Goals:**

- レビュー結果の HTML 化と localhost 配信、そのための共通の描画層・配信層を作ること。
- HTML から spirits への能動的な書き戻し (WebSocket、ファイル監視、クリップボード読み取り) とブラウザ側の状態保持。
- 既存の更新手順 (`.pi/prompts/opsx-update.md`、`.pi/skills/openspec-update-change`)、propose 後の `intent.md` 表示、レビュー・深い検証のスキルの変更。
- `--store` の識別子を HTML と貼り付けの往復で運ぶこと (貼り付け用の文は change 名だけを持つ。store は spirits 側の CLI 解決に任せる)。

## Decisions

### Decision 1: run の終わりは `agent_before_settle` で結果を記録し、`agent_settled` で 1 回書く

選択肢:
- (a) `agent_before_settle` だけで書き、`event.outcome === "completed"` を条件にする。
- (b) `agent_settled` だけで書き、`event.aborted === false` を条件にする。
- (c) `agent_end` を購読する。
- (d) adopt: `agent_before_settle` では `outcome` を run ごとに記録するだけにして (書き込み先の候補は解かない)、`agent_settled` で `event.aborted === false` と記録した `outcome === "completed"` を確かめてから対象を解いて 1 回書く。記録は書いて捨てるので書き込みは 1 run に 1 回になる。

理由: 依頼の「run の終了が確定し、中断やエラーでないことを確かめた後」の 2 つの半分は、1 つのイベントに揃っていない。`agent_before_settle` は中断とエラーを区別できる唯一の境界だが、名前のとおり settle の前で、その後ろに compaction や queued continuation が控えている。`agent_settled` は「それらが走らないと確定した後」に走るが、載せるのは `aborted` だけで、provider の自動リトライが枯れたエラーの run は `aborted: false` で通る (上の実測)。よって (a) は「終わりが確定する」に、(b) は「エラーでない」に、それぞれ届かない。(c) は `messages` しか持たず、その後に走って `intent.md` が変わる可能性が残る。(d) は 2 つの境界の取り交集をそのまま実装する: Escape 中断では `agent_before_settle` が飛んでこない (show-intent-after-propose の Risks に記録済み) ので記録自体が無く、エラーで終わった run は記録が `error` を持つので settled が来ても書かない。gate はエラーのためにあり、記録と実行を分けることで「確定した後に 1 回だけ」が成立する。

対価と撤回条件:
- 足さない案で失う挙動: 購読を足さない (HTML を作らない) と、ブラウザで意図を読む往復の前半が消える。(a) に寄せると continuation の後に古い HTML が残る窓が開き、エラーの run を書き分けられない。(b) に寄せるとエラーで終わった run の HTML が出来て、意図していない中間状態をブラウザに読ませる。
- 外せる条件: host が `agent_settled` に outcome を載せれば (b) へ移れて 1 件で足りる。逆に `agent_before_settle` が settle 後に出る境界になれば 1 件に寄せられる。どちらも spec の「終わりが確定する」の意味は変えずに実装だけ変わる。
- その他の対価: この層が host の boundary event を 2 つ購読する (`agent_before_settle` と `agent_settled`)。購読数を持つ縮退テストの期待値が動く (tasks 6.2)。意図表示の購読が一部だけ拒否されたホストでは追跡器が公開されないため、この層は購読を持って対象を決められない (Decision 2、d-verify1 C-1)。

### Decision 2: 観測の購読は既存の表示 1 本のまま共有し、run ごとの対象解決だけを `harness/intent/target.ts` に抽出する

`transcript.ts` は既に「run のあいだに観測した最後の `*/intent.md`」と「入力の第一引数からの補助解決」を持っている。HTML も同じ候補を必要とする。

購読の置き場所: `input` と `tool_call` の購読は `transcript.ts` の既存の 1 本だけを使い、そこで集めたものを共有する。entry (`index.ts` の `optional` の内側) が追跡器を 1 つ作り、それを `registerIntentTranscript` と `registerIntentHtml` の両方に注入する。`transcript.ts` の `input` ハンドラは `tracker.noteInput(event)` を、`tool_call` ハンドラは `tracker.observe(event, cwd)` を呼び、HTML 層は観測の購読を持たず追跡器を読むだけにする。表示の「1 run 1 回」の flag は追跡器の外に `transcript.ts` が持つ (毎回上書きする HTML はその flag を読まない)。

選択肢:
- (a) 上記のとおり、既存の購読が追跡器に書き、HTML は同じ追跡器を読む (adopt)。
- (b) `html.ts` にも `input` / `tool_call` を購読させて観測を複製する。
- (c) HTML 層は表示が append した `spirits_intent_transcript` entry を session 記録から読み戻してパスを得る。

理由: (b) は「最後に観測したパス」が 2 つできて、表示と HTML が違う `intent.md` を指しうる。(c) は動作ではなく session 記録の形に結合し、表示が 1 回きりの挙動と HTML の「毎回上書き」が食い違う (同じ change の 2 回目の propose で、記録に残っているのは 1 回目の表示である)。同じ購読を共有する (a) は、表示の層が縮退した run では HTML も作らないことを引き受ける形になる: 追跡器に何も入らないので対象が決まらない。これは意図的な縮退の階層で、HTML は表示より上位の機能 (表示が生きる run でだけ働く) だと宣言する。

共有だけでは縮退の宣言は実現しない (d-verify1 C-1)。表示の `input` / `tool_call` の購読は `agent_before_settle` より先に取るから、ホストが最初の `agent_before_settle` の購読だけを拒否すると、表示は持たずに観測は生きている追跡器が残る。entry は `registerIntentTranscript` が戻った後で追跡器を公開し (一部の購読だけが残ったままの公開はしない)、受け取った側は追跡器を undefined として持てる形にする。購読の件数と順序は変えないまま、対象が名指せない状態になる。層としては同じ `harness/intent` 内の移動なので ARCH-LAYER は動かない。

対価と撤回条件:
- 足さない案で失う挙動: 抽出せずに `transcript.ts` へ HTML 書き込みまで入れると、表示の購読・表示の 1 回 flag・HTML の毎回上書き・apply 側の再生成が 1 ファイルに混ざり、表示層の購読失敗が HTML と apply の再生成まで同じファイルを巻き込む。HTML 側に購読を足す (b) と、表示と HTML が違う `intent.md` を指す窓が開く。
- 外せる条件: 表示が 1 回きりの制約を捨てて毎回出す形になれば (c) の session 記録の読み戻しで足りるので抽出は不要に戻る。表示と HTML を同じ層として同時に切ることが許されるなら (購読失敗時の通知が 1 本でよくなる)、抽出をやめて 1 ファイルにまとめてよい。
- その他の対価: 既存の `transcript.ts` に手が入り、`registerIntentTranscript` の引数が増える (既存テストの配線が変わる)。縮退の階層 (表示の購読が無い run では HTML も出ない) は spec 意図編集 HTML の best-effort に書き、テストする (tasks 5.2)。表示の購読が部分的だけ残る配線での検査は tasks 11.1。

### Decision 3: 対象は「CLI が指す `intent.md` であること」で確定する

候補 (追跡器の解) をそのまま信じず、`changeRoot` と照合する。判定は `basename(candidate) === "intent.md"` かつ `resolveChangeRoot(basename(dirname(candidate)))` の `changeRoot` が `dirname(candidate)` と一致すること (both `path.resolve`)。

選択肢:
- (a) CLI の `changeRoot` との一致を見る (adopt)。
- (b) 候補のパスが `openspec/changes/<name>/intent.md` の形かどうかだけ見る。
- (c) propose の入力の第一引数を正とし、観測値は捨てる。

理由: (a) は「その change が実際にどこにあるか」を CLI に聞く既存の方針 (`change-root.ts` のヘッダ、change-completion の Decision 2: root 探索・store 宣言・config ポインタは openspec の規則で、第 2 の実装を作らない) そのまま、書き込み先の決定に使う。(b) は archive された `intent.md` を通す: archive ディレクトリは `openspec/changes/archive/<日付>-<name>/intent.md` で形の判定を通るが、CLI はその change を解決できない (実測 (5): exit 1)。そこへ `intent.html` を書くと、アーカイブ済み change に生成物を足すことになり、`opsx-update` への誘導も無意味になる。(c) は新しい change を取り逃がす (入力に change 名が無い依頼で propose が名前を付ける)。

書き込みの確定ごとに CLI を聞く。CLI の答えを run をまたいで保持せず、追跡器にも HTML 層にもキャッシュを置かず、共有の仕組みも作らない。memo は「同じ run で 2 回聞かない」ための状態を 1 個増やし、run をまたいだ古い `changeRoot` を次の run に渡す失敗の経路になる。CLI が change を解決できたときでも、返った `changeRoot` が観測したディレクトリと違えば書かない。`openspec status` が通るのに別の場所を指す形 (store 宣言や config ポインタで change が移った) がこれで落ちる。

対価と撤回条件:
- 足さない案で失う挙動: 一致の判定を外すと形の検査だけ (b) になり、archive 済みと移設後の change に生成物を足す。意図表示はすでに「置き場は CLI に聞く」方針を持っているので、HTML だけがそれを守らないと表示と HTML で違う change を指す。
- 外せる条件: `verify/change-root.ts` が shared へ移って注入そのものが不要になり、かつ openspec が run のあいだに change の置き場を動かせないことが保証できるなら、解決を 1 回に絞ってよい。
- その他の対価: 書き込みの確定ごとに CLI プロセスを 1 回起動する。`--store` を使うプロジェクトでは CLI の解決が HTML を書けるかを決めるが、貼り付けの往復には store を持たせない (Non-Goals)。CLI が居ない環境では HTML は一切出ない (意図表示の補助解決と同じ縮退)。store を明示的に選ぶ運用で HTML が出ないことが分かったら、貼り付けの文に store を載せる判断に変わる (その場合は spec の「貼り付け用の文の形」を変える)。

### Decision 4: `intent.html` は生成時に埋め込むだけの日観測ファイルで、ブラウザは spirits に何も書き戻さない

`intent.html` は script 要素を 2 つだけ持つ。1 つ目は `<script type="application/json">` で、生成時のデータ (4 欄の初期値・依頼の原文・改版標識・見出し・行数上限) を 1 個の JSON として載せ、ブラウザは `textContent` で読む。2 つ目は `<script type="module">` で、`paste.js` のソースと UI の組み立て (欄の生成、行数のカウント、貼り付け用の文の表示とコピー) を同じ要素に入れる。CSS は 1 個の `<style>` にインライン化し、他の外部リソースは 0 にする。データは `JSON.stringify` したうえで `<` を `\u003c` にエスケープして埋める (先頭の `<` を潰すので内容に `</script>` があっても要素が閉じない)。閉じタグ `</script>` はこの 2 要素のものだけになるので、検査もその 2 要素に合わせる (閉じタグの数が 2 であることと、埋め込んだ JSON を `JSON.parse` すると元の本文が復元することを見る)。inline module 内の `export` 宣言は他から import されないだけで構文として通るので、`paste.js` はそのまま載せて同じ要素内の UI から関数を呼ぶ (ブラウザ側の実測は follow-up、Risks に置く)。ブラウザ側は 4 つの編集欄・追加の依頼・行数カウント・貼り付け用の文の生成だけをする。

選択肢:
- (a) JSON を 1 つの `<script type="application/json">` に載せて `textContent` で読み、動作と UI は 1 つの `<script type="module">` に寄せる (adopt)。
- (b) 各欄を `<textarea>` に HTML entity エスケープで埋める。
- (c) 各欄を `data-*` 属性に入れる。
- (d) 動作のコードと UI を別々の script 要素に分ける。

理由: (a) はエスケープが 1 種類 (JSON 文字列内の `<`) で済み、改行・末尾の空白・フェンスの内容をそのまま往復できる。閉じる要素が 2 つに決まっていると、閉じタグの検査が「`</script>` が 1 組だけ」という誤った主張にならない (R-2)。(b) は `</textarea>` と ampersand の規則が加わり、value の復元でブラウザ側の正規化 (`\r\n` の扱い) を受ける。(c) は属性値の改行と大きさの扱いが読みづらい。(d) は要素が増えて、同じ `paste.js` の関数を呼ぶために module の scope を跨ぐ (element の id lookup か window への露出) 必要が出る。
ブラウザは `file://` で開かれる。`navigator.clipboard.writeText` は secure context が要るので使えない場合があり、そのときはテキスト欄を全選択する (依頼どおり)。
`intent.md` の本文に含まれる相対リンクや、`intent.html` から別のファイルへ向かうリンクを経由する構成 (リンク先の存在、`file://` での解決、リンクを通った編集) は保証しない: HTML は `intent.md` の内容をテキストとして表示するだけで、リンクの解決も検出もしない。

対価と撤回条件:
- 足さない案で失う挙動: 埋め込みそのものを足さない (HTML を作らない、または意図のパスだけを表示する) と、ブラウザで意図を読み、編集した結果を `intent.md` に戻す往復が消える。ブラウザへ `intent.md` のパスだけを渡す形では、編集した全文をその場に保てない (編集が disk に無いので貼り付けの文が組めない)。
- 外せる条件: localhost 配信 (Live reload) を作ればこの埋め込み方は捨てて fetch 経由に変わり、「1 ファイルで外部参照 0」の要件ごと書き直すことになる (Non-Goals の先回りをしないことが前提)。
- textarea に代入した値はブラウザが改行を正規化する (CRLF は LF になって返る)。生成時の本文と欄の値をそのまま比べる実装では、CRLF の `intent.md` から作ったページが誰の手も入っていないのに「変更あり」になり、編集していない欄の改行を変えた書き戻し文が組めた (d-verify2 C-3)。未編集の判定はブラウザの正規化をまたいで取り、未編集の欄は disk のバイト (埋め込みデータの `initial`) をそのまま書き戻す。表示と組み立ての入力はこの 2 つのどちらかである。
- **無編集の判定と、貼り付けた後の改行の保持は別の問題である** (d-verify3 W-3)。無編集の判定は上の実測 (textarea への代入で起きる改行正規化) をまたいで取る (tasks 12.2) ので、CR を含む `intent.md` から作ったページでも誰の手も入っていない欄は「変更なし」に戻り、その欄は disk のバイトのまま組み立て文へ入る。保証しないのはその後の転送の方で、組み立て後の文は表示用の textarea とターミナルの入力欄を通る間に CR を失う (spec 貼り付け用の文の受け渡し)。だから CR を含む意図は、編集していない欄まで LF に変えて書き戻され得る。改行の混在する意図 (CR だけ・CRLF まじり) のバイト往復は規定しない。spec「変更がなければ文を作らない」の前提 (GIVEN) が `intent.md` の改行が LF のときに限られるのはこの転送側の話で、無編集の判定のスコープではない。そういう意図を改訂するなら `intent.md` を直接編集する (Decision 8 の案内と同じ行き先)。
- その他の対価: HTML は生成時のスナップショットで、`intent.md` が後から変わると中のデータは古くなる (SHA-256 で検出して apply を断る)。

### Decision 5: 貼り付け用の文の組み立ては `harness/intent/paste.js` に置き、使う側を text import と module import に分ける

`paste.js` はブラウザで動く素の JavaScript の純関数群 (組み立て、フェンス長の決定、行数カウント) にする。`html.ts` は `import pasteSource from "./paste.js" with { type: "text" }` でソースを取り込んで UI のコードと同じ `<script type="module">` に載せ、テスト (`test/harness-intent-paste.test.ts`) は `import { buildPasteText } from "../src/harness/intent/paste.js"` で実関数を実行する。型は sibling の `paste.d.ts` に既定エクスポート = string と名前付きエクスポート = 実関数を宣言する。

選択肢:
- (a) 上記の通り、1 ファイルを text import (src) と module import (test) で分け持つ (adopt。実測 (1)(2)(3))。
- (b) 組み立てを TS に書き、`bun build` などで単独バンドルしてそれを埋め込む。
- (c) 組み立てを HTML 側と TS 側の 2 箇所に書き分ける。
- (d) ambient の `declare module "*.js"` で型を足す。

理由: 依頼は「同じファイルを HTML への埋め込みと bun test の両方で使う」を要求する。(b) はビルド段を 1 つ増やし、バンドルの生成物を git に置くかビルド依存にするかの判断をさらに誘う。製品ビルドは既に `Bun.build({ target: "bun" })` なので、text import の方が段が少ない。(c) は仕様の形が 2 つに割れる (最も危険な drift)。(d) は実ファイルのある specifier の名前付き import を壊す (メモリに記録済みの実測)。(a) の制約として、text import と module import を 1 ファイルに混ぜられないので、配布物の実体を確認するテストは `paste.js` をモジュールとして import しないファイルに置く (テスト側も 2 ファイルに分かれる)。

対価と撤回条件:
- 足さない案で失う挙動: 組み立てを TS 側に書いて HTML へ文字列として埋め込み、テストは生成した HTML を読む形 (b)(c) にすると、貼り付けの形の実装が JS と TS に 2 つ割れるか、HTML を生成しないと 1 行目の形式が検査できない。`declare module "*.js"` (d) は実ファイルのある specifier の名前付き import を壊す。
- 外せる条件: Bun の text loader が将来 `.js` に対して違う意味になったり、混在の制限が外れたりしたら `.js` を `.ts` に直して module import に統一できる。その場合も「配布物に関数の本体が入っていることを本文で確かめる」テストは残す (埋め込みの実測は仕様側の保証である 意図編集 HTML の単一ファイル化 と貼り付け用の文の組み立てを支える)。
- その他の対価: `src` に素の `.js` が 1 ファイル増え、それは `tsconfig.json` の `include` (`src/**/*.ts`) にも biome の `files.includes` (`scripts/**`) も入らない (型は sibling の `.d.ts`、挙動は bun test が正)。(text import と module import を 1 ファイルに混ぜられないので、配布物の実体を確認するテストは `paste.js` をモジュールとして import しないファイルに置く — 継ぎ目 2)。

### Decision 6: `intent.md` の解析は spirits 側 (生成時) に置き、ブラウザ側は再シリアライズだけする

`intent.md` の 5 項目の切り出し、SHA-256 の計算、編集欄の初期値の決定は `harness/intent/html.ts` (TypeScript、`node:crypto`) が行う。ブラウザ側は受け取った 4 欄と追加の依頼から、見出しをテンプレートで固定して 5 項目の全文を組み直すだけで、Markdown のパースはしない。

選択肢:
- (a) 解析は TS、再シリアライズは JS (adopt)。
- (b) 原文全文をブラウザに渡し、切り出しもブラウザでやらせる。

理由: (b) は同じ Markdown の読み方を TS と JS の 2 箇所に持つことになり、「やること・やらないこと を 1 欄として扱う」のような規則がどちらかで欠ける。見出しをテンプレート側 (JS) に置くのは依頼の明示 (見出しは編集した値と切り離す) で、値だけを送ればよいため (a) で十分な情報が行き渡る。

見出しの走査はフェンスの中を見ない。フェンスと数えるのはバッククォート 3 つ以上の行で開いたブロックだけで、生成側 (`html.ts` の 5 項目の切り出し) と apply 側 (見出し 5 つの順序の判定) で同じ規則を使う。この規則は 2 実装にしない: 切り出しとフェンスの判定は `shared/intent-document.ts` の 1 本を両層が読む (d-verify2 W-3)。依頼の原文にコードブロックを含む `intent.md` は実際にあり、フェンスの中を見る実装だとコードブロックに書いた `## Anchor` が節の切り出しと順序の判定を壊す (Q-3)。

対価と撤回条件:
- 足さない案で失う挙動: 解析をブラウザに渡す (b) と、5 項目の切り出し方が TS と JS で二重化し、「原文は編集欄にしない」のような規則がどちらかで欠ける。フェンスの中を見る実装にすると、意図の中身の見え方 (どの行が節か) が内容によって変わる。
- 外せる条件: 節の形 (5 つの語句と順) を定義 1 個に寄せて TS と JS が同じ定義を読む形にできれば、語句を変えるときの 2 箇所修正は消える。
- その他の対価: `intent.md` の節の形を知るコードは `shared/intent-document.ts` (spirits 側) と `paste.js` (ブラウザ側) に 1 つずつある。ブラウザに載る `paste.js` は何も import できないので後者は共有できず、写しであることは実測で固定する (`test/managed-pi-build-inputs.test.ts` はバンドルに関数の本体があることを見る)。spirits 側が 2 つでなかったことは d-verify2 W-3 の修正 (Decision 11)。残った `paste.js` 側の写しは Open Questions の次の候補に上げる (この change では採らない)。

### Decision 7: 改訂の受け入れは `commands/register.ts` の既存のコマンド表面に置き、change 解決は entry が注入する

`/spirits-intent-apply` は `registerManagedCommands` の中に登録する (新しい層は作らない)。change ディレクトリの解決は `verify/change-root.ts` の `createOpenspecChangeRootResolver` を entry で作り、`registerManagedCommands` の option として渡す。runner は session の working directory に束縛する (entry が持つ `sessionCwd` を読むクロージャを作り、`pi.exec` を通す。`OpenspecRunner` は cwd を引数に取らないため、cwd の束縛は runner を作る側でやる)。

選択肢:
- (a) entry が resolver を作り注入する (adopt)。
- (b) commands 層で `pi.exec("openspec", ["status", ...])` を直接叩き JSON を読む (`change-completion.ts` の先行例)。
- (c) 新しい `intent-apply` 層を作る。

理由: 依頼は「change のディレクトリは `change-root.ts` で解決する」と「新しい層は作らない」を明示する。(b) は同じ知識 (changeRoot の読み方、CLI 名、timeout、失敗理由の文) を commands 側に再度書くことになり、`unusable()` の文面まで重複する。`commands` は `verify` を import できないので、(a) は注入を要るが重複は生まれない。

対価と撤回条件:
- 足さない案で失う挙動: 注入を外して commands 側に CLI の読み方を書く (b) と、changeRoot の読み方・CLI 名・timeout・失敗理由の文が 2 箇所に割れて `unusable()` の文面がずれる。apply を新しい層にする (c) は依頼の「新しい層は作らない」に反し、登録一覧が `registerManagedCommands` とその層に割れる。
- 外せる条件: `verify/change-root.ts` が shared へ移れば注入は外せる (`registry:layers` が commands → shared を通すので、注入の理由そのものが消える)。resolver ごと注入することが重く感じられたら、注入する関数を `Promise<{kind:"ok";changeRoot}|{kind:"error";reason}>` を返す無名の関数に緩める。
- その他の対価: `registerManagedCommands` の option が増える (既存の呼び出し側 = entry だけ)。HTML の再生成も同じ注入経路を使う (Decision 11)。

### Decision 8: 依頼の原文の不変は「disk の節をそのまま前方に保つ + 有効なフェンスの追記 1 個だけ」で判定する (正規化はしない)

disk の `intent.md` の依頼の原文の節の内容 (見出し行の下から次の見出しまたはファイル末尾まで) を `D`、受け取った全文の同じ節の内容を `P` とする。`P` は `D` とちょうど一致するか、`D` の直後から **有効なフェンスブロック 1 個**だけが続く形でなければならない。フェンスブロックはバッククォート 3 つ以上で開閉し、開き行の語 (info string) は何でもよいが閉じ行には語を置かず、フェンスの外 (ラベル行と前後の空白) は貼り付けのテンプレートが生成した文字列と一致する。この形以外 (1 文字でも違う、フェンスが 2 つ以上、フェンスの外に文字が足されている) は「原文が変わった」として何も書かない。

選択肢:
- (a) 上記の一致 (adopt)。
- (b) フェンスと前後の空行を除いた内側の本文で比べる。
- (c) 空白・タブ・行末を正規化してから比べる。

理由: HTML は依頼の原文を編集不能にし、追記は「追加の依頼」のフェンス 1 個として後ろに足すだけなので (Decision 4・6)、正規の経路では `P` の前方が `D` とバイトで一致する。(b) はフェンスを除くことで逆に緩くなる: フェンスの中へ文字を紛れ込ませても内側が一致して通り、disk に何が書かれるか読みにくい。(c) は正規化の仕組みそのものを作る判断で、TUI・エディタ・ブラウザのどれで行末やタブが変換されても「意図しない内容で上書きしない」側に倒す方が安全である。だから正規化は作らず、エディタがタブや行末を変えたことで不一致になったときは `intent.md` を直接編集するよう案内する文を返す (Q-2 の回答)。判定は改版標識 (SHA-256) が通った後 = HTML が disk と同じ時点だと分かってから走るので、比較対象は必ず同じ時点のファイルである。フェンスの中の `##` 行を見出しとして数えない規則は Decision 6 と共通で、これがないと追加の依頼に `## Anchor` と書いたときに節の順序の判定が壊れる (Q-3)。

対価と撤回条件:
- 足さない案で失う挙動: この判定が無いと、貼り付けの全文が 4 欄の編集なのか依頼の原文 (範囲の基準) の書換えなのかが区別できず、レビューと深い検証が基準を失う。正規化をする (c) と、変換された内容が disk にそのまま載る。
- 外せる条件: 実機で host のペースト経路が行末やタブを変換することが確認され、HTML 経由が実用に耐えなくなったら、比較をやめて依頼の原文の節を apply の対象から外す (その節は disk の値を常に使う) 形へ寄せる。その場合は spec の 改訂の判定 と 貼り付け用の文の形 を変える。
- 実測済み (d-verify1 C-5、固定版 Pi TUI の公開 `Editor`): 貼り付けはターミナルの入力欄でタブを空白に、CRLF を LF に変える。生成した 28 行の貼り付け用の文を直接渡すと成功する原文が、`Editor` を通すと変換されて `INTENT_APPLY_EDIT_DIRECTLY_REASON` で拒否された (書込み 0)。この変換も不一致の 1 つの例として扱う。規則は Q-2 のまま (**貼り付けた依頼の原文が disk の内容と一致しないとき (エディタがタブや CR を変えた場合を含む) は何も書かず、`intent.md` を直接編集するよう案内する**ことで、**disk の原文にタブや CR があることだけを理由には拒否しない**) (spec 改訂の判定)。タブや CR を保った貼り付け文が disk と一致すれば、そのまま改訂を通す。ほかの 4 節のタブと CR は貼り付けで空白と LF に変わる (spec 貼り付け用の文の受け渡し)。
- d-verify2 C-5 の指摘 (受信文がバイト一致すれば disk の原文のタブ・CR を受け付けてしまう) に対しては、disk 側の原文を取り出した直後にタブ・CR を見て書き込み前に拒否する形を入れたが、上の Q-2 の規則に戻す決定をした (tasks 12.13)。ターミナルを通さない組み立て文にまで拒否を広げない。実装側の disk 判定 (定数 `INTENT_APPLY_REQUEST_UNEDITABLE_REASON` とそのテスト) は tasks 12.13 の時点では規則と逆向きに残っていたが、d-verify3 C-1 (tasks 13.1) で削除して差は解消した。書き込みの可否は受け取った依頼の原文の既存部分のバイト一致と追記の形だけで決まり、タブや CR を保った貼り付け文は disk と一致して改訂を通り、ターミナルが空白と LF に変えた文は不一致で直接編集の案内になる (定数も削除したので、disk の原文が持つ文字だけで拒否する経路はない)。
- 転送層を可逆なエンコードに変える案と、原文を転送せず照合済みの disk の値へ戻す案は採用しない。不一致の案内 1 行で足りる程度にまれで、エンコードの取り違えは原文そのものを壊す方向に失敗する。上の「外せる条件」に移るのは、HTML 経由が実用に耐えない程度にタブ・CR を含む意図が普通になったときである。
- 単独利用の規則 (d-verify2 X-1): このコマンドは 1 人が 1 change を編集する前提で書かれている。改版標識の照合から `intent.md` の書き込みまでを原子的にする仕組み (ロック・PID ファイル・セッション間の状態) は持たないので、同じ時点の `intent.md` を読んだ 2 セッションは両方が判定を通り、後勝ちになる (負けた側の編集は通知なしに disk から消える)。改版標識が守るのは「ページを作った後に disk が動いた」場合だけで、この窓は守らない。排他を入れるなら同時編集を要求として掲げる別の扱いにし、(1) 書き込みの排他を取り、(2) 排他の中で改版標識を再照合する、という形で行う。今回の範囲は前提の宣言に留め、実装側は書き込み箇所のコメントに同じ前提を置く。
- その他の対価: 貼り付けのテンプレートのラベル行と空白の形が判定の一部になるので、`paste.js` の出力形式を変えたら apply 側の判定も同時に変わる (両方を見るテストを tasks 3.2 と 8.2 に置く)。

### Decision 9: ファイル書き込みは `bundled-skills` の `writeFileIfChanged` と共通化しない

`intent.html` の書き込みは `harness/intent/html.ts` に自前の 1 回書き込みを持つ。

選択肢:
- (a) 意図側に別の書き込みを書く (adopt)。
- (b) `harness/bundled-skills/index.ts` の `writeFileIfChanged` を export して共有する。

理由: 2 つは求めているものが逆である。同梱スキル側は「内容が変わらなければ一切の write syscall を出さない」冪等書き込みで、読み戻しと比較、temp ファイル名、リネーム、途中失敗でも version ディレクトリを pi に渡さない縮退まで含んだ決まりである (`harness/bundled-skills/index.ts` のヘッダと Decision 6)。意図側は「毎回上書きし、失敗しても run を失敗させず、何も通知しない」。共有するなら同梱ツリーの決まり (version dir・stale 掃除・成否の扱い) を知らない呼び出しが同じ関数にぶら下がり、スキル側の改変が意図の書き込みに波及する。呼び出し側は 1 つずつなので、共通化による削減は重複 1 個分しかない。

対価と撤回条件:
- 足さない案で失う挙動: 同梱スキル側の冪等書き込みを共有する (b) と、意図の「毎回上書きし、失敗しても run を失敗させず通知しない」が version dir・stale 掃除・成否の決まりに縛られ、スキル側の改変が意図の書き込みに波及する。
- 外せる条件: 3 つ目の呼び出しが増えるなら `harness/` の中か `shared` へ書き込み primitive を出す判断をしてよい。内容が変わったかどうかの判定が意図側でも必要になったら (例: 同じ内容なら通知しない) 同じ関数に寄せる。
- その他の対価: 書き込みの形が 2 種類並ぶ (同梱側は temp + rename の冪等書き込み、意図側は 1 回書き込み)。
- 書き込みの途中で起きた I/O の失敗では、既存の内容を保証しない。意図側の 1 回書き込みは宛先を開いてから書くので、開いた後に失敗する (容量不足・ディスクエラー) と既存の `intent.html` は空か途中の内容になり、apply の `intent.md` の書き込みも同じ形である。一時ファイルへ完全に書いてから置換する案 (d-verify1 C-6 の推奨) は採用しない: 同梱スキル側の temp + rename は version ディレクトリ・stale 掃除・成否の決まりまで抱えた書き込みであり、それを意図側へ持ってくると Decision 9 が避けたはずの波及 (スキル側の改変が意図の書き込みに移る) をそのまま招く。開く前の失敗 (読み取り専用のディレクトリなど) では何も変わらないので、spec の best-effort はその場合に限定されている。
- その代償として、apply の `intent.md` 書き込みの失敗理由の文は「何も変わっていない」とは言わない。利用者は `intent.md` の中身を確かめてから直す (d-verify1 C-6)。

### Decision 10: 行数のカウント規則は HTML 側 JS に写し、60 と数え方は `constants.ts` の共有定数から HTML に渡す

`intent.md` の行数上限 (60 行、見出し行と空行を除く、依頼の原文は数えない) は既存の要件で、スキル・レビュー・深い検証が同じ数え方を使う。HTML 側も同じ数え方をするので、上限値と数え方の根 (4 項目の名前と原文を除く規則) を spirits 側で決めた値として HTML の埋め込みデータに載せる。

選択肢:
- (a) 上限と節の名前を埋め込みデータとして渡し、JS は純粋な関数で数える (adopt)。
- (b) JS に 60 と節名を書く。

理由: 同じ数が 2 箇所に現れるのは避けたい (constants-discipline の Layer 2 相当)。JS 側は定数を受け取る引数にしておくと、テストで上限を変えたケースも書ける。

対価と撤回条件:
- 足さない案で失う挙動: HTML 側に数え方を渡さない (b) と、60 と 4 項目の名前が JS にハードコードされ、spec の「意図の行数上限と同じ数え方」が実装レベルで保たれなくなる (上限を変えるときに 2 箇所が変わる)。
- 外せる条件: スキル・レビュー・深い検証・HTML が 1 つの定義を読む数え方に出来れば、埋め込みデータの数え方の項目は消える。
- 数え外すのは空行だけにする。4 つの欄に渡るのは切り出した本文で見出し行そのものなので、欄の中に残る構造はなく、`#` で始まる行もすべて本文として数える (d-verify2 C-2: `#123` のような issue 参照が見出し扱いで落ちて 61 行の意図が `60 / 60` と出て警告しなかった)。これで d-verify1 C-2 のフェンス状態の追跡 (` ``` ` 3 つ以上の行で開閉し、中の `#` 行を数える) は行数カウントでは結果を変えなくなるので、`paste.js` の側から外した (見出しの切り出しと apply の判定がフェンスの中を見ない規則は Decision 6 のまま)。文書との対応は「除外される見出し = 欄に入らない節の見出し」で取れており、スキル (4 項目の見出し行と空行を除く) ・spec 行数の警告・HTML のカウントが同じ数になる。
- その他の対価: 埋め込みデータの形が 1 増える。レビューと深い検証が数え方を共用しない現状 (スキル本文に文章として書かれている) では、HTML だけが機械的に読める規則を持つという非対称が残る。

### Decision 11: apply の実装は `commands/intent-apply.ts` に置き、HTML の再生成は entry が注入する

`/spirits-intent-apply` の登録だけを `commands/register.ts` に置くと、ハンドラ 1 本に解析・解決・照合・書き込み・再生成・通知が並ぶ。貼り付けの解析と apply は `commands/intent-apply.ts` (新規・同じ層の別ファイル) へ出す。apply は HTML を組み立てる `renderHtml` を option として受け取る: `harness/intent/html.ts` は `harness` 層なので `commands` 層から import してはならず (`docs/architecture/convention-registry.md` の `registry:layers`)、entry (`index.ts`) が `renderIntentHtml` を読んで apply にも HTML 層にも渡す。change 解決 (`resolveChangeRoot`) と同じ注入経路なので、commands 層が兄弟層を知ることは無い (Q-5 の回答)。

選択肢:
- (a) 上記 (adopt)。
- (b) apply を `commands/register.ts` の中に書く。
- (c) `commands` から `harness/intent/html.ts` を直接 import する。
- (d) apply を新しい層 (`src/intent-apply/`) にする。

理由: (b) は `registerManagedCommands` が 3 つ目のコマンドと apply の 5 段の手順を持つファイルになり、`/spirits-role` の settings の書き込みと同じ画面で読まされる。(c) は ARCH-LAYER を破る (既存の規約テストが落ちる)。依頼の「新しい層は作らない」に (d) は反する。ファイル分割は層を増やさず、テストも純関数の解析 (7.1) と副作用を持つ apply (8.2) に分けられる。

対価と撤回条件:
- 足さない案で失う挙動: 抽出しない (b) と、apply の手順は `registerManagedCommands` を通した登録経由でしか呼べず、失敗時に fs が不変であることを見るケースが配線込みの 1 本に束縛される。注入しない (c) と、層の規約と `registry:layer-members` のベースラインを失う。
- 外せる条件: HTML 生成が shared へ移れば `renderHtml` の注入は外せる (`verify/change-root.ts` が shared へ移れば resolver の注入が外せるのと同じ条件 — 継ぎ目 7)。
- その他の対価: `registerManagedCommands` の option が `resolveChangeRoot` と `renderIntentHtml` の 2 つ増える (呼び出し側は entry だけ)。
- 意図の「形」の知識は注入しない (d-verify2 S-1・S-2・W-3)。実装の途中では節の読み取り (`readIntentSections`) と改版標識のダイジェスト (`sha256Of`) も entry 経由で渡したが、前者は判断が記録されていない 3 本目の注入であり、後者は登録時に受けた値が apply へ運ばれない効かない契約だった。どちらも `harness` を通さず置ける形の情報なので、`packages/spirits/src/shared/intent-document.ts` (`parseIntentSections`・`IntentSection`・フェンス規則・`sha256Of`) と `packages/spirits/src/shared/change-root-answer.ts` (change ディレクトリの応答型) に寄せて、`harness` と `commands` が同じ定義を読む形にした。対価は `packages/spirits/src/shared/` という新しいディレクトリで、層は 13 のまま `registry:layer-members` に登録している。撤回条件: 節の形が apply 側だけ違う読み方をする (ページと apply で `intent.md` の切り出し方が別物になる) ことが必要になったら `harness` へ戻し、そのときは注入を Decision として記録し直す。

### Decision 12: apply は `intent.md` を先に書き、HTML の作り直しだけの失敗は成功と区別して通知する

順序は (1) `intent.md` の書き込み、(2) `intent.html` の作り直し、(3) 通知。(2) が失敗しても (1) を戻さない。意図の正本は `intent.md` で HTML はその写しなので、失いたくないのは正本である。(2) に失敗したときは「`intent.md` は保存済みで、`intent.html` は作り直しに失敗し、その内容や有無は保証しない」と、成功時の通知 (書き換えた旨と次の手順) とは違う文を 1 件出す。同じ文を成功時にも使えば、利用者はブラウザのページを新しい意図としてそのまま読む (旧版が残っていれば貼り直しが改版標識の不一致で止まるが、その保証はないのでページが読める状態だとすら限らない — 書き込み先を開いた後の失敗は空や途中の内容になり得るし、初めてならページ自体が無い。Decision 9)。

選択肢:
- (a) 上記 (adopt)。
- (b) HTML が作れなければ `intent.md` も戻す (全部-or-なし)。
- (c) どちらにせよ「適用した」の 1 文だけ出す。

理由: (b) は利用者が編集した意図を disk に残さない。ページの保証できない状態 (内容も有無も) より編集内容の消失の方が大きく、ページは propose か次の成功した apply で作り直せば戻せる。(c) は作り直しの失敗を隠して `opsx-update` への誘導に進ませ、利用者は disk のページを新しい意図として読む。

対価と撤回条件:
- 足さない案で失う挙動: 区別しない (c) と、利用者はブラウザで古い意図を正しいものとして読む。戻す (b) と、編集した全文を貼り直すところからやり直しになる。
- 外せる条件: HTML を disk に置かない配信 (localhost) を作れば作り直しは画面の再描画になるので、部分失敗の区別は消える (Non-Goals)。
- その他の対価: 通知文が 1 本増える (`INTENT_APPLY_HTML_FAILED_NOTICE`)。

### 継ぎ目と撤回条件 (追加する境界の判断記録)

1. **モジュール `harness/intent/html.ts`** — seam-less 代替: `transcript.ts` の中に書き込む (Decision 2 の 足さない案)。対価: HTML 生成のテストが file:// の 1 ファイル生成に閉じ、apply からの再生成 (`renderHtml`) が同じ入口を持つ。撤回条件: 表示と HTML が同じ状態を全部共有する (1 回だけ・毎回上書きの差が消える) ようなら統合する。
2. **モジュール `harness/intent/paste.js` と sibling `.d.ts`** — seam-less 代替: 組み立てを TS 側に書き HTML へ文字列として埋め込み、テストは HTML を生成して中身を見る (Decision 5 の (b)(c))。対価: 同じ関数をブラウザと bun test が実行する (形の実装が 2 つに割れない)。撤回条件: Bun の text loader が `.js` をソースとして埋め込まなくなるか、混在 import の制限が外れて 1 ファイルで両方できるようになったら `.ts` に寄せる。
3. **モジュール `harness/intent/target.ts` (観測と解決の抽出)** — seam-less 代替: 観測を複製する (Decision 2 の (b))。対価: 表示と HTML が必ず同じ `intent.md` を指す。撤回条件: HTML が表示の entry を信頼してよくなるなら (Decision 2 の (c)) 抽出は不要に戻る。
4. **イベント購読 `agent_before_settle` (結果の記録) と `agent_settled` (確定後の 1 回書き込み)** — 中核メカニズムなので取り外せない。host の boundary event 2 つに縛られる (Decision 1)。追加後は `agent_before_settle` が intent transcript → intent html → verify の 3 件、`agent_settled` が routing → intent html → commands → verify の 4 件になる (縮退テストの期待値は tasks 6.2。順は d-verify1 W-2 で実際の登録順に直した)。host が `agent_settled` に outcome を載せたら 1 件に寄せる。
5. **拡張コマンド `/spirits-intent-apply`** — seam-less 代替: プロンプトテンプレート (`/opsx-update` の流用) で全文を渡す。実際にはそれは成立しない (テンプレートが改行を空白に置く = 依頼の前提)。対価: LLM を通さない書き換え経路。撤回条件: host がテンプレートの引数に複数行を運ぶ仕組みを公開したらコマンドは不要になる (そのとき spec の 貼り付け用の文の形 も変わる)。
6. **ブラウザへのデータ受け渡し (JSON のエスケープ埋め込み) と貼り付け用の文 (テキストのプロトコル)** — seam-less 代替: コマンドへは `intent.md` のパスだけを渡す。対価: 編集内容をその場に保てず、パス渡しでは「編集した全文」を運べない (編集が disk に無い)。撤回条件: localhost 配信を作り、HTML が spirits と双方向に通信するなら、このプロトコルは捨てて HTTP の request body に置き換えられる (Non-Goals の先回りをしないことが前提)。
7. **注入点 (`resolveChangeRoot`、対象追跡器、`renderIntentHtml`)** — seam-less 代替: 兄弟層を直接 import する。ARCH-LAYER に反する。撤回条件: `verify/change-root.ts` が shared へ移れば resolver の注入は外せる (show-intent-after-propose の継ぎ目 2 と同じ条件)。
8. **`commands/intent-apply.ts` と apply への `renderIntentHtml` の注入** — seam-less 代替: apply を `commands/register.ts` に書くか、commands から `harness/intent/html.ts` を直接 import する (Decision 11 の (b)(c))。対価: 解析と apply の手順が単独でテストでき、`commands` → `harness` の import が 0 のまま層の規約が保たれる。撤回条件: HTML 生成が shared へ移れば注入は外せる。
9. **モジュール `shared/intent-document.ts` と `shared/change-root-answer.ts`** — seam-less 代替: 同じ定義を `harness` と `commands` に 1 つずつ書く (d-verify2 W-3 が数えた 6 組のうち フェンス規則・節型・ハッシュ・応答型 の 4 組はこの形だった) か、注入で運ぶ (S-1・S-2 が指摘した 3 本目の注入と効かない option)。対価: 兄弟層が 1 つの定義を読むので、節の形を変えるとページと apply が同時に変わる (「片方だけ直して refuse される」ずれは構造的に起きない)。`src` に新しいディレクトリが増えるので `registry:layer-members` の所属表がこの変更の一部である。撤回条件: 意図の形が `harness` だけの知識になると決まったら `harness` へ戻し、apply には注入で運ぶ (その場合は注入の判断を Decision 11 に書く)。

## Risks / Trade-offs

- [TUI への複数行ペーストが 1 回の送信として扱われるか未確認] → 実機 follow-up で確認する (`scripts/tmux-verify.sh` で貼り付け相当の複数行入力を送り、`/spirits-intent-apply` のハンドラに全文が届くことを観測する)。pi が editor で改行を submit とみなす場合は、HTML 側の出力を 1 行形式 (`\n` をエスケープ) にする判断に変わる。その場合は spec の「貼り付け用の文の形」を変える。
- [意図の本文が HTML として disk に残り、`intent.md` と二重になる] → HTML は生成時点のスナップショットで改版標識を持つ。SHA-256 が合わなければ apply は断るので、二重性が `intent.md` を汚すことはない。git 管理の下に置くかは Open Questions。
- [`intent.md` の内容が HTML に埋め込まれる (機密の懸念)] → 既存の `intent.md` と同じ露出 (spec は伏せ字を対象外)。外部参照 0 でネットワークに出さず、`file://` で開く。エスケープにより内容が HTML のスクリプトとして解釈されることも抑える。
- [`paste.js` が biome と tsc の走査対象に入らない] → 型は sibling の `.d.ts`、挙動は `test/harness-intent-paste.test.ts`、配布物への実体はバンドル検査で固定する。走査の空白自体は実態としてここに書く (biome の `files.includes` は `scripts/**` のみ)。
- [Bun の text loader の挙動変更に依存する] → 「配布物に関数の本体が入っていることを本文で確かめる」テストが、呼び出し行ではなく本体を見るので、意味が変わればそのテストが先に落ちる (Dependency の更新ではなく仕様の見直しを促す形)。
- [書き込みの確定ごとに CLI を呼ぶ] → 意図表示の補助解決と同じ timeout 定数と縮退 (不在・非 0 終了・timeout は対象なし)。対話モードのみなので、非対話のバッチ実行ではかからない。run をまたいだ結果は保持しない (Decision 3)。
- [inline module 内の `export` 宣言をブラウザが受け付けるか未確認] → 生成した `intent.html` を実機で開いて貼り付け用の文が作れることを確認する follow-up で測る (仕様上、inline module の export は他から import されないだけで、同じ要素内のコードから呼べる)。落ちる場合は UI 側を IIFE に包んで paste の関数をローカル名で呼ぶ形に直す (script 要素が 2 つという構造は変えない)。
- [意図表示の購読が無い run では HTML も作らない] → Decision 2 の縮退の階層。利用者に見えるのは「HTML が出ていない」状態で、通知は既存の縮退の 1 本だけ (HTML 専用の追加通知は出さない)。spec 意図編集 HTML の best-effort に書き、購読の無い run で HTML が無いことをテストする (tasks 5.2)。
- [行数の数え方がスキル側 (文章) と HTML 側 (コード) でズレる] → 数え方は spec の要件 (意図編集 HTML の行数の警告) が「意図の行数上限と同じ数え方」と名指しし、60 ちょうどと 61 のケースをテストで固定する。レビューと深い検証のスキル本文は変更しない (Non-Goals)。
- [apply の成功後に `opsx-update` が入力欄に入るだけで送信されない] → 意図的な設計 (送信は利用者)。通知文にその旨を 1 行入れる。
- [apply で `intent.md` を書く競合 (他セッションが同時に同じ change を編集)] → 改版標識の照合から書き込みまでは原子的でないので、同じ時点の `intent.md` を読んだ 2 セッションは両方が照合を通り、後勝ちになる。負けた側は改版標識の不一致を見ずに自分の編集が disk から消える (改版標識が守るのは「ページを作った後に disk が動いた」場合だけで、この窓は守らない)。意図の編集は 1 人 1 change が前提で、ロックは持たない (Decision 8)。
- [change ディレクトリに生成物 `intent.html` が増える] → openspec は読まない (実測 (4))。git の untracked に出る問題は Open Questions に移す。

## Migration Plan

- データの移行は無い。`intent.html` は意図そのもののファイルではなく生成物で、既存の change には作られない (正常完了した次の propose が対象になったときに初めて出る)。
- `intent.md` の形は変わらない。既存の change の `intent.md` に HTML が無いだけで、apply は HTML から来た文だけを扱う。
- ロールバックの入口は 2 つある。entry の `optional("intent html", ...)` の登録を外して止まるのは propose の後の HTML の自動生成だけである。`/spirits-intent-apply` は `registerManagedCommands` が登録するので生き残り、以前にコピーした貼り付け文はそのまま `intent.md` を書き換えられる。書き戻しの入口まで止めるにはコマンドの登録も外し、spec の `/spirits-intent-apply` の 3 つの要件 (`受け取り`・`改訂の判定`・`成功時の挙動`) も一緒に下ろす。片方だけ落とすと要件と実装が食い違う。すでに書かれた `intent.html` は change ディレクトリに残る (openspec は読まない)。消すなら利用者がファイルを消す。
- 同梱スキル `sprt-opsx-intent` は、`metadata.version` を上げても新しいディレクトリには書き下ろされない。`<agentDir>/bundled-skills/` のツリーの名前は spirits のリリース版 (`resolveSpiritsVersion()` = build 時に埋める `SPIRITS_VERSION`) で決まり、スキルの version は本文の一部として manifest の digest に効くだけである。同じ spirits 版のまま本文だけ変えた SKILL.md は、`writeFileIfChanged` が現在の版のツリーの中でそのファイルを書き換える (内容が変わらなければ書かない)。stale 掃除も既存の規則のまま。
- `intent.html` が archive で change と一緒に移動するのは openspec CLI が change ディレクトリごと移す性質に従うだけで、spirits の保証ではない (spec には書かず、proposal の Impact に事実として書くだけ)。

## Open Questions

- `intent.html` を git の untracked に出したままにするか、`.gitignore` に `openspec/changes/**/intent.html` を足すか。足す場合は「生成物を変えない」方針と、archive された change に HTML を残したくない意図の両方を決める必要がある。
- 同じ change の HTML を開いたまま 2 回 apply したとき、2 回目は SHA-256 不一致で止まる以外に利用者を誘導する文を書くか (現状の設計では「HTML が古い」の通知だけ)。
- 行数の警告を HTML 上の表示に留めるか、run の終わりの通知文にも一行目を足すか (intent.md の未決事項)。
- 次の候補 (d-verify2 W-3 の残り 1 件、Decision 6 の対価): `paste.js` のフェンス規則の写し。spirits 側は `shared/intent-document.ts` の `fenceOpening` / `closesFence` に 1 本化済みだが、ブラウザに載る `paste.js` は何も import できないため同じ規則を自前に持つ。次回の変更では、規則 1 個だけのブラウザ側モジュールを build 時に両側へ貼る形にするか、写しを残して実測 (バンドル内の本体検査) で固定し続けるかを決める。この change では採らない。
