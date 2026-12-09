# Design

## Context

動機は proposal.md の Why を参照。現状: `opsx-intent` は propose の run に意図の節を足し (`packages/spirits/src/harness/intent/prompt.ts`、docs/spirits-design.md の「同梱スキル」「プロンプト」の項)、`intent.md` はモデルが read / write / edit ツールで書くが、host 側の観測と表示はない。表示の材料はすべて既存の公開面にある:

- routing の phase は `step()` と `stepStartedByInput()` を公開する。`harness/intent/prompt.ts` は既に `StepPhase` という読み取り専用構造 interface で phase を注入されている (harness と routing は兄弟層なので型 import ではなく構造 interface)。
- `index.ts` は routing の後に `optional("intent before propose", ...)` で intent 節を登録している。registration 失敗は他層を落とさない (extension-degradation の既存ケース)。
- entry 型定数は `constants.ts` に集約済み (`spirits_step`、`spirits_guard`、`tsrepl_cell`)。
- openspec CLI を `pi.exec` で呼ぶ先行例は commands 層の `change-completion.ts` (timeout 定数は shared の `OPENSPEC_CLI_TIMEOUT_MS`)。兄弟層なのでコードは借用せず、同じ形を harness/intent に実装する。

ホスト挙動の検証対象: リポジトリの linked artifact (1.6.0 の型と bundle) と、pin された 1.8.0 host (`~/.spirits/managed-pi/current`、compiled binary)。1.8.0 binary には `agent_before_settle`、`parentToolCallId`、`entry_appended`、`registerEntryRenderer`、`appendCustomEntry`、`getMarkdownTheme` のすべてが存在する (文字列確認)。意味の詳細 (以下の Decision) は 1.6.0 artifact の bundle と型で確認した。

## Goals / Non-Goals

- Goal: 観測・解決・描画を `harness/intent` に閉じる。他層の変更は index.ts の登録と constants.ts の定数のみ。
- Goal: 非 TUI の run が、この機能が新規に entry を追加もその entry への `entry_appended` も出さないことを host version に依らず保つ (Decision 4 の gate)。既存の挙動 (`spirits_step` など) が生む `entry_appended` は対象でなく、従来どおり残る。TUI で保存された entry は session 記録への残存を許容する (RPC `get_entries` / HTML export から見え、rollback 後も残る) — これは受け入れた trade-off であり欠陥ではない。
- Non-Goal: 非 TUI セッションへの entry の永続化、renderer の UX 調整 (展開・検索)、表示を切る設定キー、`intent.md` の内容や節・スキルへの変更。

## Decisions

### Decision 1: 検出 seam は host の 3 イベント。session の読み戻しも bash の解析もしない

選択肢:
- (a) `tool_call` (観測) + `input` (ステップ開始と第一引数) + `agent_before_settle` (表示) を adopt。
- (b) run 後に session entry / ファイルを読み戻して判定する。
- (c) モデル自身の bash 呼び出し (`openspec status ... --json`) の command と tool_result を解析する。

理由: (a) は host が実行前に配る実行観測面そのもの。`tool_call` は `input` を持つ (read / write / edit は `path`)、`input` はスキル展開前の生テキストと `streamingBehavior` を持つ、`agent_before_settle` は「entry を append してよい」run の終わり境界として host が文書化する。(b) は (a) が配る同じ事実を後から逆読みする形で、entry の順序と帰属の曖昧さが増える。(c) はクォート・フラグ・cwd に依存し壊れやすく、依頼の「bash / tsrepl 経由は対象外」ともずれる。

### Decision 2: 観測はトップレベルの read / write / edit のみ、最後の観測値、ステップ単位でリセット

- ネストされたツール呼び出しは `parentToolCallId` を持つ (1.6.0 の agent-session bundle: ネスト呼び出しも `tool_call` を emit する)。これを除外するのが「bash / tsrepl 経由で読まれた intent.md は表示しない」の具現化。
- パス一致は `input.path` の basename が `intent.md` かつ少なくとも 1 つのディレクトリ成分があるもの (依頼の glob `*/intent.md` reading。裸の `intent.md` は一致させない)。区切り文字は host の path 関数で正規化し、相対パスは session cwd (`ctx.cwd`) に対して解決してから照合する。照合前に、先頭 `@` などホストが受理するパス表記を Pi のツールと同じ除き方ではぎ取り、他のホスト対応表記 (`~/` など) も同じ方針で揃える。ホスト内部には依存しない (d-verify1 C-2: 元の実装は `path.resolve(cwd, raw)` を直接行うため `@openspec/...` がリテラルのディレクトリになり、Pi の read tool が読めるファイルを主の読みが失敗し何も出なかった)。
- 観測バッファと「表示済み」状態は「すべての input」でリセットするものではなく、承認された propose ステップインスタンスに紐づける。「表示済み」は受理済みステップインスタンスの識別子 `runId` で対象と表示を照合し、木移動では他のステップに属する候補を破棄する。`/reload` と木移動は session 記録から復元するが、その照合は記録の位置ではなく `runId` で行う。`begin` (真の開始) だけが新しい `runId` を採番し、`spiritsStepEntry` は `{ step, runId }` を返し、`restoreStep` / `followStepRecord` / `restore` は採番し直さず**記録された `runId` を adopt する**。記録が `runId` を載せない場合 (この識別子より前に書かれた session) は `spiritsStepEntry` がその step 記録 entry の永続 `id` から `legacy:<entry.id>` を導き、それを adopt する (d-verify3 C-2)。`undoInput` は訂正記録を出すかを**実行名と実行識別子の両方**で判定し、戻したインスタンスの `runId` をその記録に書く (d-verify3 C-1)。展示 entry も同じ `runId` を保存し、reload 後の表示済み判定は「branch 上に最新ステップ記録と同じ `runId` の entry が有るか」で行う (継ぎ目 5、Decision 4・5)。旧設計は「表示済み」を session 記録 (branch 上の最新の `spirits_step` エントリより後ろに展示エントリが在るか、`ctx.sessionManager.getBranch()` で読む。routing が `spiritsStepEntry` に使うのと同じ源) から導き、step-start undo、`/reload`、木移動をまたいでも再表示されないとしていたが、d-verify1 C-1 が反証した: (1) 別ステップの開始の undo は直前のステップ記録を branch の末尾に書き直す (`undoInput` の `changed` 経路) ため、展示エントリが「最新のステップ記録の後」でなくなり、同じ propose が再表示される。(2) 同名の別 propose の undo は `changed` が false で訂正記録を書かず、この層の `namedChange` が後のものに留まるため、先の run の継続が表示を後の change へ向ける。(3) `followStepRecord` は phase を復元するが、この層の `observed` は単一変数のままで、別の枝の未観測地点で settle すると古い観測パスが出る。この 3 遷移の回帰テストは実 `createRoutingPhase` で通す (同じ fake branch を新しいインスタンスに渡すだけでは不十分)。d-verify2 C-1 は 3 遷移が個別に通った後も残っていた**連続**の反例で、`StepRun.shown` は runtime 内の変数なので reload で消え、その後に残る位置判定だけでは「同じ propose の記録の書き直し」と「新しい propose の開始」が `step | entry | step` という同じ並びになってしまう。手順は propose 開始 → settle で entry → 別ステップ開始 → `undoInput` → 新しい runtime に `restoreStep` → 追加入力で同じ `intent.md` を再観測 → settle で、2 件目の entry が出る (実 `FakePi` と実 `createRoutingPhase` で再現済み)。`runId` を記録に載せるのはこの 2 つを区別するためで、インスタンスの識別子を持てるのは routing だけである (Decision 5)。`runId` を使わない代替案は (i) 表示済み判定を「branch 全体に同じ `path` の entry が有るか」に落とす (harness/intent 内で完結するが「1 回」が propose 単位でなくなり、パス表記の形に依存し、誤って別 change を観測したケースを防げない)、(ii) 保証を runtime 内に限定して undo・reload をまたぐ再表示を仕様で受理する (意図の「1 回だけ」が狭まる) のいずれかであり、頻度の要件 (spec `意図表示の頻度`「1 つの `opsx-propose` ステップにつき表示を最初の 1 回だけ」、および tasks 2.1 の検証項「step-start undo・`/reload`・木移動をまたいでも同じ propose が再表示されないこと」) をそのまま保つには識別子を記録に載せるほかなく、それを採る ((i) は「1 回」の単位を、(ii) は spec の頻度の要件と tasks 2.1 の検証項そのものを書き換える判断になる)。代替案「settle のたびにリセット」は依頼の「次の propose 開始でリセット」に反するため採らない。

d-verify3 の 2 件は、この識別子が**全経路で安定していない**ことの見落としである。

- **同名の実行を取り消したときに記録が更新されない (C-1)**: `changed` が実行名だけを見ていたため、running の propose のうえで別の `opsx-propose` を開始確認で中止すると (managed-commands の「中止すれば入力前に戻る」が `undoInput` を呼ぶ)、phase は元の propose に戻るが branch の最新記録は中止した実行の識別子を指したままになる。`/reload` はその記録を復元するため、新しい runtime は表示済みの実行を別実行と誤り、同じ `intent.md` を 2 度目出す。実 `registerDualModelRouting` + `registerManagedCommands` + `registerIntentTranscript` で再現した (開始確認のダイアログは物理モデル選択中かつステップにロールか thinking の設定があるときに出るが、`undoInput` は fit gate の拒否経路も呼ぶ)。修正は `changed` に識別子の比較を足すことで、`opsx-explore` のような別名の取り消しは元から記録を書いており挙動を変えない。代替案「同名の取り消しを頻度の例外として受理する」は spec の頻度の要件と tasks 2.1 の検証項そのものを書き換えるため採らない。
- **識別子の無い旧記録が復元ごとに新しい識別子になる (C-2)**: `restoreStep` は識別子が無いと新しい UUID を採番していたため、この変更より前の `spirits_step` を持つセッションでは reload のたびに未表示と誤まった。`spiritsStepEntry` が記録 entry の永続 `id` から導くのは、識別子を採番ではなく**記録に既に在る安定したキーの導出**にするためで、「`begin` だけが採番する」という不変条件と「旧 session は影響しない」を保つ (Migration Plan)。導いた値は照合専用のキーであり、描画には出ない (Decision 4)。代替案「旧記録は path キーで照合する」は同じ記録の書き直しと別 change の誤観測を区別できず、上の (i) と同じ欠点を持つため採らない。代替案「旧記録は保証対象外」は頻度の要件を旧セッションで満たさないため採らない。

### Decision 3: 補助の解決は settle 時に既存の解析を再利用する (entry 経由で注入)、CLI 呼び出しは harness に残す

選択肢:
- (a) settle 時、主の観測が無いときだけ `pi.exec` で呼び、第一引数の分割と changeRoot の判定は既存の解析を再利用する (adopt)。
- (b) ステップ開始時に呼ぶ。
- (c) モデルの status 呼び出しの tool_result から changeRoot を解析する。

理由: (a) は既存 change と「run のあいだに作られて除外経路で書かれた」change の両方を拾う。ステップ開始時 (b) では新 change はまだ無く取り逃がす。コストは主の観測がある通常の経路ではかからない。(c) は Decision 1 と同じ理由で採らない。

- 第一引数の分割は routing の `parseCommandInput` (製品単一の command-line 分割) を再利用する。harness は兄弟層の routing を直接 import できないため entry が注入する (Decision 5 参照)。starters は shared の `STEP_DEFINITIONS` (`/opsx-propose` と `/skill:openspec-propose`) から従来どおり引く。
- changeRoot の JSON 判定は verify の `parseChangeRoot(stdout)` を再利用し entry が注入する。JSON 判定は自前では書かない。「第一引数が change 名か」の判定は従来どおり CLI に委ねる: exit 0 で `changeRoot` が返れば change 名、存在しない change は exit 1 と error status (openspec 2.3.0 で実測)。root 探索も store の扱いも自前では書かない (change-completion の Decision 2 と同じ思想: CLI の規則を正とする)。
- CLI の呼び出し自体は harness に残す: `pi.exec("openspec", ["status", "--change", <引数>, "--json"], { cwd, timeout: OPENSPEC_CLI_TIMEOUT_MS })`。commands/change-completion.ts の先行例に揃える。失敗・不在・timeout・changeRoot 無し・`intent.md` 不在はすべて「対象なし」。CLI 名は layer ごとの file-local 定数ではなく `constants.ts` の共有定数 (`OPENSPEC_CLI_TIMEOUT_MS` と同じ置き場) とする (d-verify1 W-2: completion と transcript の別定義を統合)。
- bash / tsrepl の除外は観測 (Decision 2) にのみ適用し、この名前指定の補助には適用しない: `intent.md` が bash / tsrepl 経由でしか触られていなくても、第一引数が change 名なら補助は表示してよい (intent.md A-6「独立した名前指定の補助は可」)。
- 主のパスはあるが読めないときは補助にフォールバックせず何もしない (依頼の「観測できないときは何もしない」の字面)。

### Decision 4: 表示は `pi.appendEntry` + `pi.registerEntryRenderer`、TUI モードでだけ append

- entry data は `{ path, content, runId }` の self-contained snapshot。`runId` は表示済み判定専用の照合子で、描画には使わない (画面に出るのは全文とパスだけ、spec の表示要件は不変)。session 再開口時の replay は host が renderer 付き custom entry に対して行う挙動 (1.6.0 の interactive-mode bundle) で、content を保持することでファイルの変化と関係なく同じ描画になる。
- mode gate: `ctx.mode === EXTENSION_MODE_TUI` のときだけ append。RPC は session の全 event を client へ forward する (1.6.0 の rpc-mode bundle: `entry_appended` も含む) ため、RPC で append すればその run の出力が変わる。gate を置くことで forward 挙動に依らず「この機能が新規に entry を追加も、その entry への `entry_appended` も出さない」が構成的に成り立つ (1.8.0 でも同じ結論)。既存の挙動 (`spirits_step` など) が生む `entry_appended` と、その entry の data へのフィールド追加はこの禁止の対象でない (d-verify1 S-1、d-verify3 S-1)。d-verify3 S-1 の判定: 表示 entry 自体は gate で構成的に増えないが、`runId` を載せた `spirits_step` は RPC でも書かれ、host は `pi.appendEntry` を `entry_appended` (payload は entry そのもの) として client へ forward するため、**追加フィールドは RPC client に見える** (pinned host の `docs/json.md` の event 一覧、`dist/core/agent-session.js` の appendEntry から `entry_appended` の emit、`dist/modes/rpc/rpc-mode.js` の全 event forward)。これを塞ぐのではなく、spec の保証を「意図表示が追加する entry とその `entry_appended`」に限定して受理する (利用者の判断 A)。代替案「非 TUI では `runId` を載せない」は、表示済み判定が読む記録がモードによって分岐し、RPC で始めたセッションを TUI で復元する経路が識別子を失うため採らない。代替案「全モードで append して client に無視させる」は依頼に反するため採らない。不変量の範囲は「run 自身が append しない」ことに限定する (Q-1): TUI で保存された entry は RPC の `get_entries` / `get_tree` と HTML export から見え、rollback 後も残る。これは受け入れた trade-off であり欠陥ではない (Risks 参照)。
- 境界での追加は handler 内の直接 `pi.appendEntry` (appendCustomEntry + `entry_appended` emit)。代替案「handler の結果 `{ entries: [draft] }` で境界に commitさせる」は host が許す別経路だが、依頼が `pi.appendEntry` と明示し、他の全層が直接 append する形で揃うため採らない。`continue` は設定しない (provider request を増やさない)。
- 登録順: `registerEntryRenderer` を `agent_before_settle` の購読より前に置く。renderer の登録に失敗したら settle を購読しない (append せず、描画できない entry を出さない)。登録失敗は notice のみで、非 TUI では新しい利用者向け通知を出さない (`optional()` の失敗経路と同じ)。
- renderer: `getMarkdownTheme()` (host の公開 export) と呼出側が渡す theme で、パスの 1 行見出し + `Markdown` component (pi-tui の公開 export) に全文。`expanded` は無視 (依頼は「全体を」)。renderer は throw しない (host は失敗を error box で出すが、それに依存しない)。
- entry 型定数は `constants.ts` (`spirits_step` / `spirits_guard` と同じ置き場、constants-discipline の Layer 2)。代替案「harness/intent 内の file-local 定数」は既存の全 entry 型の先行例に反するため採らない。「harness/intent に閉じる」は挙動層の制約 (他層の logic を触らない) と読む。

### Decision 5: 置き場と登録は `harness/intent/transcript.ts` (新規) + index.ts の routing 後、解析関数は entry が注入

- phase は local な構造 interface `{ step(); runId(); stepStartedByInput() }` で注入 (prompt.ts の `StepPhase` と同じ形。兄弟層の型 import は ARCH-LAYER 違反)。`runId()` は受理済みステップインスタンスの識別子を返し、この層は `runs` の鍵をオブジェクト識別子からこの `runId` に置き換える (reload で失われるオブジェクト鍵では C-1 を防げない)。
- 「観測と描画は harness/intent に閉じる」は**ステップ記録の 1 フィールドについて緩和する**: 「同じステップ記録の書き直し」と「新しい propose の開始」を reload 後に区別できる情報は routing の受理済みインスタンスにしかなく、harness 側だけの情報では C-1 を決着できない (d-verify2 C-1)。書き手は `routing/register.ts` の `onStepChange` (`{ step, runId }` を append) で、intent 層は記録を読むだけである。
- 第一引数の分割 `parseCommandInput` (routing) と changeRoot の解析 `parseChangeRoot` (verify) も同じく entry から注入する。harness は兄弟層を直接 import できず、entry がそれらをつなぐ唯一の合成点だから (index.ts のコメントの既有用語)。
- cwd は注入しない。settle handler は `ctx.cwd` (host の `ExtensionContext.cwd`、「Current working directory」) を直接読む。当初案は index.ts の `sessionCwd` reader の注入だったが、`ctx.cwd` を直接読めるため注入を外して seam を減らす (レビュー R-7 / Q-5)。`ctx.cwd` と session cwd の間に乖離が生じたら実装側で対処する。
- 登録は `optional(...)` で prompt.ts の登録の直後 (routing の後に registered でなければ input handler の順序が phase の更新後でなくなる)。registration 失敗は notice のみ、他層は動く (既存の degradation 規約)。
- 代替案「routing または commands 層に置く」は依頼の「harness/intent に閉じる」と層規約に反するため採らない。代替案「`parseCommandInput` / `parseChangeRoot` を shared へ移して直接 import」は注入を消せるが routing / verify / convention registry に及ぶ層横断リファクタになるため、注入点が既知のパターンであることから採らない (撤回条件は下の seam 2)。

### 継ぎ目と撤回条件 (F2 判断の記録)

この変更が追加する継ぎ目と、seam-less の代替・対価・撤回条件:

1. **モジュール境界 `harness/intent/transcript.ts`** — seam-less 代替案: `prompt.ts` へ統合。対価: 観測・表示をプロンプト注入から分離して保つ。撤回条件: 表示ロジックが小さく prompt.ts と状態を全て共有するなら統合を検討できる。
2. **解析関数の注入 (entry → transcript: `parseCommandInput`, `parseChangeRoot`)** — seam-less 代替案: transcript 内に解析を書き写す (レビュー R-8 で重複として排斥)、または shared へ移す (層横断リファクタ)。対価: 層規約を破らずに解析の単一情報源を再利用する。撤回条件: `parseCommandInput` / `parseChangeRoot` が shared へ移れば注入は外せる。
3. **3 イベント購読 (input / tool_call / agent_before_settle)** — 中核メカニズムで取り外せない seam。外せば機能喪失なので撤回条件は持たない。
4. **永続 entry `spirits_intent_transcript` + renderer** — 中核メカニズムで取り外せない seam。永続化の trade-off は Decision 4 と Risks に記録。
5. **ステップ記録の実行識別子 (`spirits_step` の `{ step, runId }`)** — `routing/phase.ts` が採番し (`begin` のみ)、`spiritsStepEntry` / `stepEntryDisposition` / `restoreStep` / `followStepRecord` / `restore` が読み戻し、`routing/register.ts` が書き、展示 entry が保持する。表示がこの記録 shape に依存する形で routing と知識を共有する。この継ぎ目の完全性は 3 条件で決まる: (a) 採番は `begin` の 1 箇所、(b) 取り消しの訂正記録は戻した実行の識別子を運ぶ (実行名が同じでも) — d-verify3 C-1、(c) 識別子を載せない旧記録は記録 entry の永続 `id` から導く — d-verify3 C-2。seam-less 代替案: Decision 2 の (i) path キーまたは (ii) 保証を runtime 内に限定。対価: reload をまたいで「1 回だけ」を保証する (d-verify2 C-1 と d-verify3 C-1・C-2 の除去)。この識別子は `entry_appended` の payload に乗って RPC client にも見える (Decision 4 の d-verify3 S-1)。撤回条件: 表示済み判定を path 単位に落とす、または undo・reload をまたぐ再表示を仕様で受理するなら削除できる。

### Decision 6: 表示は同梱スキルの有効さに依存させない

`SPIRITS_BUNDLED_SKILLS=0` では節もスキルも無いが、表示は file の有無だけで動く (spec のシナリオ)。代替案「prompt.ts と同じ gate」は、依頼の trigger がステップと settle のみであることと、表示の目的 (file 内容の画面確認) が誰が書いたかに依らないことから採らない。

## Risks / Trade-offs

- [settle 時の CLI 呼び出しが run の終わりを遅らける] → 主の観測が無い fallback 経路だけで発火する。`OPENSPEC_CLI_TIMEOUT_MS` が上限であり、失敗は「対象なし」に落とすだけ。
- [entry が session file に残り、再開口のたびに replay され、RPC / HTML export から見え、rollback 後も残る] → renderer 付き custom entry の host の transcript 挙動。content は行数上限のある `intent.md` で bounded。Q-1 で受け入れた意図した trade-off として Decision 4 に記録。
- [`intent.md` の依頼原文が機密を含むことがある。entry はそれを session file に映す] → 既存の `intent.md` と同じ露出 (spec は伏せ字を対象外と定義)。session file は利用者ローカルのデータ。
- [Escape 中断の run は `agent_before_settle` が来ない] → その run は表示しない (best-effort)。ステップが continuing なので次の settle で chance は残る。
- [第一引数が description 途中の kebab 語で、偶然既存 change 名と衝突する] → その change の実在する `intent.md` を出すだけなので害は小さい。trade-off として容認。
- [表示が `spirits_step` の記録 shape (`{ step, runId }`) に依存し、routing と暗黙の共有を持つ] → 読み手 (`spiritsStepEntry`) と書き手 (`routing/register.ts`) と照合子 (`transcript.ts`) は同一変更内で同時に変わる。共有は識別子の綴りだけで、`runId` の採番は `begin` の 1 箇所に閉じ、reload・木移動・snapshot 復元・undo の 4 経路すべてを通す回帰テスト (tasks 8.1) が結合を固定する。
- [識別子が安定しない経路 (入力の取り消し、識別子の無い旧記録) が残ると「1 回だけ」が黙って破れる] → 訂正記録の条件と旧記録の導出を routing の中に置き、同名中止→reload (tasks 9.1) と旧記録の 2 度復元 (tasks 9.2) を実 phase を通す回帰テストで固定する。「同じ実行に対して識別子が 2 つになることを許さない」は仕様の頻度要件に書いた (d-verify3 C-1・C-2)。
- [`runId` が既存 `spirits_step` の `entry_appended` に乗って RPC client に見える] → 意図表示に由来する entry と event は TUI gate で増えない。記録のフィールド追加は spec の禁止対象外と明記し、rpc モードでも `spirits_step` が従来どおり書かれることをテストで固定する (tasks 9.3)。client への可視性は受け入れた trade-off で、表示の目的 (端末での確認) とは別の問題である。
- [host version が `entry_appended` / RPC forward を変えても] → gate により非 TUI の run の出力は構造的に不変。API は 1.8.0 binary で存在確認済み。compat runner が pin host を監視する。
- [他 extension が拒否した読みが観測されるか (Q-3・検証済み — 設計は変えない)] → `tool_call` は `{ block: true }` で block できるが、組み込みの保護は `.env` / `node_modules/` への**書き込み**と**危険な bash コマンド**のみで、`intent.md` の読みは既定では block しない (host 1.8.0 `docs/extensions.md`:24,975,3327-3329)。block された呼び出しは実行と `tool_result` をスキップし `tool_execution_end` (error result) のみ飛ぶ (:369)。settle 時の表示は extension 自身の fs 読みで tool_call の gate を通らないため block の影響を受けない。propose の流れは `intent.md` を書き込むため成功し、「観測されたが拒否された」の実務上のリスクはほぼ無いので現行設計をそのまま接受する。残る不確実性: 先行 handler の `block` が**後続の** `tool_call` handler を止めるか (dispatch-stop) は 1.8.0 doc に明記がなく compiled ELF から実読できない。サードパーティの blocker が在る場合にのみ「拒否された呼び出しをこの層が観測するか」に影響する narrow な edge case。

## Migration Plan

- データの移行は無い。挙動は additive (新 entry 型)。旧 session の `spirits_step` は `runId` を載せないまま残り、**新しい propose を開始するまで**識別子は読み取り側がその記録 entry の永続 `id` から導く (`legacy:<entry.id>`)。採番し直さないため、識別子を載せない記録でも reload のたびに再表示しない (d-verify3 C-2)。session file の書き換えと migration tool は持たない。
- rollback は index.ts の registration を外すことだけ (`optional()` の失敗経路と同じ影響範囲)。ただし rollback は旧 session に保存済みの `spirits_intent_transcript` entry を消さない (session file に残り、`get_entries` / HTML export から見える)。除去が必要なら session データのクリーンアップとして別途扱う。