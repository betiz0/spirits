# Design

## Context

セルは Pi プロセス内の `node:vm` で走っている (`packages/spirits/src/repl/cell.ts` の `Repl#evaluate`)。`Repl#evaluate` は同期 throw と、`raceTermination` で待機した返り値 Promise の reject を拾うが、セルが誰にも待機されずに残した非同期処理は cell の外で発火し、そのまま Pi プロセスに届く。

ホスト Pi 1.6.0 は `uncaughtException` を `prependListener` で登録し、端末を復旧してクラッシュ記録を書き、`process.exit(1)` する (`unhandledRejection` の登録は dist 中に存在しない)。同じイベントに拡張がハンドラを足しても、別のリスナーとして走るだけでホストの終了は取り消せない。**したがって Pi と同じプロセスに留まったままでは、セルの失敗で Pi を巻き込まないことを保証できない。** 実行の所有者をプロセスで分ける。

`Repl` はすでに AsyncLocalStorage でセルを区別し、`print` / `out` の出力先を所属セルへ振り分けている (`repl/cell.ts`)。同じ文脈は `uncaughtException` のハンドラからも読める (下表)。帰属はこの既存の仕組みに乗せる。

固定版の実行環境 (`process.execPath` = `~/.spirits/managed-pi/releases/pi-1.6.0/pi/pi`、内蔵 Bun 1.4.4、Linux x64) で、一時ディレクトリの `.ts` をそのバイナリ (`BUN_BE_BUN=1`) で実行して測った事実:

| 実測 | 結果 |
| --- | --- |
| `process.execPath` + `BUN_BE_BUN=1` + `stdio: ["ipc","pipe","pipe"]` で `.ts` を起動し、`send` / `message` で往復 | 動作する。起動から初回応答まで 7ms (初回 `send` は `connect` を待たずともキューされて届いた)。子の RSS は hello 時点 17.5MB、初回セル後 20MB |
| 子に `process.on("uncaughtException")` と `process.on("unhandledRejection")` を置く | `spawn("./no-such.sh")` の `ENOENT ... posix_spawn` (11/24 と同じ相対パス事例)、`setTimeout` 内の throw、存在しないパスへの `fs.createReadStream` の `ENOENT` はいずれも捕捉され、子は生存し、`globalThis.marker = 7` が次のセルで読めた |
| **発生元帰属**: 前のセルが残した spawn ENOENT・stream ENOENT・タイマーの throw が、**別のセルの待機中に**発火した | ハンドラ内の AsyncLocalStorage はいずれも**発生元のセル**を指した (別セルの待機中でも `store` は前のセル)。`unhandledRejection` では `store` は `null` (帰属できない) |
| 未処理の Promise 拒否の検出遅延 | 生成から約 0.1〜0.3ms (次の microtask ドレイン)。1 回分の `setImmediate` が終わるより前に届く。`Promise.reject(...); return 3` の値 `3` は確定していた |
| **成否確定の待機の中で確定前の失敗を捕捉できるか** (Bun 1.4.4 単体、固定版の内蔵版と同じ。子を `fork` + ipc で起動し、`message` ハンドラの中で AsyncLocalStorage の文脈を付けてセルを vm で実行。各条件 5 回) | 待機が 1 回分の `setImmediate` だけのとき、`setTimeout(() => { throw new Error("from-cell") }, 0); return 9` の throw は **5 回とも待機の後に届いた** (`store` は発生元のセルを指す)。待機を **`setTimeout(…, 0)` 1 回の後に `setImmediate` 1 回** へ変えると **5 回とも待機の中で捕捉できた**。`Promise.reject(new Error("boom")); return 3` の拒否はどちらの待機でも中で捕捉できた (`store` は `null`) |
| **同期問い合わせ**: `stdio` の追加エントリ (実体は socketpair) に `fs.writeSync` で要求を書き、`fs.readSync` で応答を待つ | 往復 0.0118〜0.02ms/回 (500〜1000 回)。`goal()` は `typeof === "string"` の同期値を返し、`goal(42)` は同期で throw し、Promise を返す関数は呼び出し ID を受けて IPC 側で settle した |
| **見張り**: 親だけが書き込み端を持つチャネルを Worker が blocking read する | 見張り Worker **無し**で親を `SIGKILL` すると子は生き残った (孤児)。Worker **有り**では親の死亡から約 2ms で EOF を受け、子が自分に `SIGKILL` を送って消えた。親が後から起動した `/bin/sh` は socketpair の fd を引き継がない。`new Worker` は data: URL と blob: URL で動き、コード文字列を直接渡す形は動かない |
| `await Promise.resolve(); while (true) {}` の子を `SIGKILL` | 親 (Pi 側) は生存。`kill` から終了まで 2ms、`exit` は `code: null, signal: "SIGKILL"`。進行中の要求は終了イベントで失敗にできる |
| 親から `disconnect()` だけ行う | 子は `disconnect` を受けて自発終了 (`code: 0`)。孤児にならない |
| 子の中の `process.chdir("/")` と `process.env` への書き込み | 親の cwd と環境変数は変わらない (`parentCwd` は元のまま、`PROBE_X` は unset) |
| Bun の Worker 内の `process.chdir("/")` | **親の cwd が `/` に変わった** (共有プロセスである証拠)。見張り Worker は chdir しない |
| **`.env` と preload**: 子の cwd に `.env` と preload 付き `bunfig.toml` を置く | 両方効く (`process.env` に値が入り、preload が実行される)。`--no-env-file` は `.env` を止めるが **preload は止めない**。`--no-config` も preload を止めない。**中立の cwd では両方とも起きず、上位ディレクトリの探索も起きない** |
| **`run -` (標準入力から本文)** | 本文 0KB で初回出力 10〜13ms / RSS 22MB。256KB で 23.7MB、1MB で 26.8MB、4MB で 35.3MB。repl 中核だけの bundle は **22.6KB** で、`run -` から起動して初回出力 17.8ms / RSS 24.8MB。同じ中核を実ソース (0.7KB) で読ませる形は 17.2ms / 26.7MB |
| 同一の拡張 bundle を `BUN_BE_BUN=1` で読み込む (環境変数で子モードに切り替える案) | 読み込み自体は成功するが 189〜220ms かかり、RSS は 107〜111MB。専用入口の 7ms / 18MB と比較して子 1 つあたり約 5.5 倍 |
| **ビルド時定数への本文埋め込み** (`SPIRITS_VERSION` と同じ口) | 引用符・バッククォート・改行・日本語を含む 20,055 文字の文字列を `define` で埋めると、出力バンドルは 19.7KB になり、プレースホルダ識別子の残りは 0。実行時に元の文字列がそのまま復元できる |

制約: `repl/` 層は他層を import しない (`ARCH-REPL`)。ホストのソース差分は 0 件。ホストのクラッシュ方針は書き換えない。配布は単一バイナリ + 拡張 bundle の 1 資産で、manifest と sha256 とインストーラは「拡張 bundle 1 点」を前提にしている。`scripts/build-managed-pi-inputs.ts` はビルド後のバンドルに `SPIRITS_VERSION` の識別子が残っていれば失敗させるので、**子として埋め込む本文に `SPIRITS_VERSION` を含めない** (version 解決を子に読み込まない)。

## Goals / Non-Goals

**Goals:**

- セルの失敗で Pi プロセスを終わらせない。子を失っても同じ Pi セッションで次のセルを実行できる。
- 捕捉できた逃走は子を殺さず、`globalThis` を保ち、**発生元のセル**に帰属する。別セルの成否を巻き込まない。
- 親が異常終了しても孤児を残さない。
- セルから見えたホスト関数の呼び方 (同期・Promise・例外・登録名) を変えない。
- 配布アセットとリリース手順を増やさない。
- 記録は観測した事実に限る。

**Non-Goals:**

- セキュリティ隔離。子は同じユーザー権限で走り、vm も境界ではない (現行の設計どおり)。
- ワーカーによる分離 (`process.chdir` が親に及ぶことを実測で確認。`bun:ffi` と OOM はプロセスを共有する)。
- Pi 側の例外ハンドラの追加、`crashes.json` の代替、ホストの終了方針の変更。
- 子の起動時間と RSS の合否判定 (観測値として残すだけ)。
- `use()` の値の保護ビューや `setTimeout` ラッパ (プロセス分離で不要になる)。

## Decisions

### D1 実行場所: tsrepl ツールごとの専用子プロセス

セル実行を子プロセスへ移し、Pi 側はツール登録・ホスト関数の実体・`appendEntry` を持つ。**代替 A: 同一プロセス内でプロセスのハンドラを足して握る** — ホストの `process.exit(1)` を止められず、未処理拒否は進行中のセルへ誤帰属し、セル終了後に届いた逃走はそのままホストを殺す (前案で Reject した理由)。**代替 B: ワーカー** — `process.chdir` が親の cwd を変えることを実測。実験的な終了処理、`bun:ffi` と OOM の共有も避けられない。**代替 C: 現在の構造のまま文書で注意する** — 11/24 の再発は防げるが、巻き込み自体は残る。
対価: 子 1 つあたり RSS 約 25MB (repl 中核の本文で実測 24.8MB)、初回起動 約 18ms、ホスト関数の問い合わせ往復 0.02ms。**撤回条件:** 子が起動できない実行形態 (書き込み禁止・exec 制限など) が実運用で確認できたら、その形態では子を起動せず従来経路に縮退させ、spec 側も「子は起動できること」を前提に書き換える。

### D2 子の起動と終了の経路

親は `process.execPath` (固定版では pi バイナリ) を `BUN_BE_BUN=1` 付きで起動し、本文は標準入力から渡す。stdio の配置は `["pipe"(本文), "pipe"(stdout), "pipe"(stderr), "pipe"(同期要求), "pipe"(同期応答), "pipe"(見張り), "ipc"]` で、子は fd3 に要求を書き、fd4 から応答を readSync し、fd5 を見張り Worker が読む。`ipc` は配列の末尾に置く (実測で位置を問わず `process.send` / `process.on("message")` が双方向動く。stdin は本文が使うので 0 番地には置けない)。子は起動直後に自分の `process.env.BUN_BE_BUN` を消す。
起動は最初のセル実行時。`close()` は持っている子を止めるだけで、監督そのものの終了ではない — 閉じた後にセルが来たら新しい子で走る。終了の購読は `session_shutdown` だけにする。実測でホストは `session_before_switch` / `session_before_fork` を**取り消せる**イベントとして置いており (`SessionBeforeSwitchResult.cancel` / `SessionBeforeForkResult.cancel`)、遷移が成立したときには `teardownCurrent` が `session_shutdown` を reason `new` / `resume` / `fork` で発火する。つまり切り替え前・フォーク前の時点でも子を閉じなくても、遷移が成立した後には必ず `session_shutdown` が届く。遷移前に閉じると、ユーザーが取りやめたときに会話は続くのに `globalThis` と `_` だけを失う。実装でこの 2 つを購読していたのは誤りであり、`session_shutdown` のみに直す (タスク 2.5)。終了は 3 経路で、どれも冪等にする。(1) `session_shutdown` (quit / reload / new / resume / fork) で親から接続を絶つ、(2) 子は接続切断を受けて自発終了する (実測 `code: 0`)、(3) `rlm` が作る子セッションの tsrepl (`rlm/hostfn.ts` の `childTool`) は `rlm` 呼び出しの `finally` で閉じる — 子セッションは拡張ランタイムではないため `session_shutdown` を受けない。**代替 A: PATH の `bun` を使う** — 実行者の Bun 版に依存して固定版 1.4.4 の実測が意味を失う。**代替 B: Bun を第 2 バイナリとして同梱する** — 配布物とインストール検証が増える。**代替 C: ファイルパスで起動する** — 子をファイルとして置くことになり、D3 の「配布を増やさない」に反する。**代替 D: `Bun.spawn` の `ipc` を使う** — `child_process` の `stdio: "ipc"` で往復できた (実測) ので、素性が既知の Node API を採る。
**撤回条件:** 固定版の次版で `BUN_BE_BUN` の挙動が変わり、初回応答や IPC が壊れたら、互換ランナーの判定が落ちるので、その版に合わせた起動方法へ設計を打ち返す。

### D3 子の本文: 単独 bundle にしてから拡張 bundle へ埋め込む

子の入口 (`repl/child-entry.ts`) は `repl/` の中核だけを import するので、単独で bundle 化できる (`repl/` のホスト依存は `import type` のみで実測済。repl 中核の bundle は 22.6KB)。`scripts/build-managed-pi-inputs.ts` は (1) 子の入口を bundle 化し、(2) その本文を拡張 bundle のビルドに**ビルド時定数**として渡す (`SPIRITS_VERSION` と同じ口。`declare const SPIRITS_TSREPL_CHILD_BODY: string | undefined` を repl ローカルに置き、未定義なら開発用としてディスクの入口を読む)。子は `run -` の標準入力でそれを受け取る。実行経路は 1 本で、違いは本文の取得元だけ。定数名は `SPIRITS_TSREPL_CHILD_BODY` (`repl/child-source.ts` が `typeof` で読む)。開発・テスト実行では定数が無いので、子の入口ファイルを**絶対パスで import する 1 行**を返す。入口ファイルのテキストをそのまま流すと解けない: 標準入力から読んだ本文には自分のディレクトリがなく、子は中立なディレクトリで始まる (D4) ので、`./cell.ts` が中立ディレクトリ相対になってしまう (実測で `ERR_MODULE_NOT_FOUND`)。絶対 specifier なら入口の相対 import は入口の隣で解ける。
**代替 A: 拡張 bundle とは別の第 2 アセットとして配布する** (前案) — manifest、`.sha256`、インストーラの展開、設置後検証 (`managed-pi/verify.ts`)、`managed-pi-compat` の入力、リリース workflow の添付一覧、self-update smoke まで同一変更で広げる必要があり、レビューで「ビルドしても届かない経路」として Blocker になった。**代替 B: 生成ファイルを `with { type: "text" }` で import する** (同梱スキルの .md と同じ loader 経路) — 埋め込みという目的は同じだが、`src/index.ts` を 10 以上のテストが import しているため生成物をリポジトリに置くことになり、実体とズレた生成物が残る。ビルドスクリプトには「バンドルに `with { type: "text" }` が残っていたら失敗」という既存のアサーションもある。**代替 C: 同じ拡張 bundle を環境変数で子モードに切り替える** — 実測 189〜220ms / 107〜111MB。
対価: ビルドが 2 段階になる。埋め込む本文のバイト数をビルドログに記録し、退行は「子のコードが `repl/` の外を import しないこと」(既存の `ARCH-REPL` 検査) で防ぐ。埋め込み本文に `SPIRITS_VERSION` が入らないこと、相対 import が残っていないこと、ホストパッケージを runtime import に変えていないことも検査する (`assertSelfContainedChildBody`)。子はどこにも属さないディレクトリで本文だけから始まるので、解決できない import は起動して初めて分かる。実装は 41,770 バイト (0.8.5 時点)、拡張 bundle 全体で 486KB。
**撤回条件:** 子のコードが標準入力で渡せない形 (複数ファイル、ネイティブ資源) になったら第 2 アセットへ戻す。そのときは manifest・インストーラ・設置後検証・リリース添付を同一変更で更新する。

### D4 中立 cwd: セッションの `.env` と preload を子に適用しない

子は**中立のディレクトリ**を cwd として起動し、`--no-env-file` を添える。中立のディレクトリは親が起動時に作る (`mkdtemp(join(tmpdir(), "spirits-repl-child-"))`)。`.env` もビルド設定も置かない場所であり、managed 構成・開発実行・テストのいずれでも同じ規則になる。子は起動後、最初のセルの前に、Pi から受け取るセッションの cwd へ `chdir` する。子は閉じるときにそのディレクトリを消す (失敗しても無視)。
実測: 子の cwd に `.env` と preload 付き `bunfig.toml` を置くと両方が効く。`--no-env-file` は `.env` を止めるが preload は止めず、`--no-config` も止めない。中立 cwd は両方を止め、上位ディレクトリを探索することも無い。
**代替 A: セッションの cwd のまま起動する** — ユーザーのプロジェクトの preload と環境変数をセル実行ごとに読み込む。**代替 B: managed set の配下に固定ディレクトリを置く** — manifest に載らない資源を managed set に置くことになり、設置後検証とセット切替の整合を増やす。**代替 C: `<agentDir>` 配下** — 新しい常設ディレクトリを仕様と検証に追加する。tmpdir は `repl/spill.ts` がすでに使っている置き場所と同じ規則で、子の生存期間しか存在しない。
**撤回条件:** `os.tmpdir()` が使えない実行形態 (tmpdir が読み取り専用など) が出たら、`<agentDir>` 配下へ移し、常設ディレクトリとして検証対象に追加する。

### D5 失敗の帰属: 発生元を AsyncLocalStorage で引く

子は `uncaughtException` / `unhandledRejection` を受け、**発生元のセルに帰属**させる。

- 各セルは既存の AsyncLocalStorage の文脈の中で実行する (`repl/cell.ts` はすでに同じ仕組みで `print` / `out` の所属を決めている)。ハンドラ内で `store` を引けば、**別のセルが待機していても**発生元を引けることを実測で確認した。
- `store` が取れる失敗 (`uncaughtException` 全般) は発生元が確定できるので、そのセルが結果を返す前ならそのセルの error (待機を終らせる)、返った後なら後着として次に返す結果へ 1 回注記する。
- `store` が取れない失敗 (`unhandledRejection` は `store` が `null` であることを実測、文脈の外で起きた例外) は**どのセルの成否も変えない**。観測の時点で組み立て中の結果があればその結果に、無ければ次に返す結果に「発生元不明」として 1 回注記する。
- 成否の確定は値の確定後に置く待機の後。`_` は成否が確定して成功のときだけ更新する (現行実装は Promise が解決した直後に `_` を入れており、`Promise.reject(...); return 3` で `_` を壊す)。**待機は `setTimeout(…, 0)` を 1 回、その後に `setImmediate` を 1 回** とする (spec には待ち方を書かず、design に置く。D8 の kill 判定の猶予 1000ms とは別物)。
  根拠は実測時間ではなくイベントループの順序にある。セルが待機を置くより前に登録した 0ms のタイマーは、待機として登録するタイマーより先に発火する。だから `setTimeout(…, 0)` の throw は成否の確定前に入ってそのセルの error になり、0ms より大きい遅延のタイマーは設計上は後着になって次の結果に注記される。未処理の Promise 拒否は microtask ドレインで検出されるので同じ待機の中に入る。1 回分の `setImmediate` だけの待機では 0ms タイマーの throw を 5 回とも取りこぼした (上の実測表)。
- 後着を載せたセルの `tsrepl_cell` に `phase: late` で記録し、発生元セルのエントリは書き換えない (確定済みのエントリを遡って直さない)。`phase` は**記録を載せるセルとの関係**で決める (`running` / `assembling` / `late`)。同じセルの実行中に届いた未処理の拒否は `late` ではなく `running` である (d-verify3 W-2。定義は要件 `セル実行ログの子実行のフィールド` に置き、`repl/metrics.ts` のコメントはそれに従う)。
- **保留している注記は、注記を載せる結果が捕捉による error でも捨てない**。発生元がそのセルと特定できた失敗は注記の列表には入らず捕捉の記録へ入るので、注記列表を消さなくても二重の記述にはならない (実装は error の組み立て時に注記列表を空にしていた。d-verify3 C-2)。
- **注記の文面は発生元を断定しない**。発生元を特定できた失敗にだけ発生元を書き、特定できない失敗は種別と「発生元を特定できない」旨だけを示す (実装は特定できない失敗でも「前のセルで逃げた」と書いていた。d-verify3 C-3)。

**代替 A: 観測時点で帰属する** — 実行中のセルが失敗を受け取る。待機構造は単純だが、A のタイマーの失敗で無関係な B が落ちる。**代替 B: 捕捉したら常に子を殺す** — 確実に分離できるが、`use()` で読み込んだ状態と `_` を毎回失い、「同一セッションで状態が続く」価値を壊す。**代替 C: 帰属せず全部注記だけ** — 実行者が自分のセルの失敗に気づかない。`exit` だけを待つセル (11/24 の事例) は永久に待つ。
**撤回条件 (帰属):** 発生元が引けない `uncaughtException` が実運用で頻出し、注記だけでは追跡できないなら、ホスト関数呼び出し単位の実行 ID を入れて帰属を手動で保つ。
**撤回条件 (成否確定の待機):** 内蔵 Bun の更新でタイマーと `setImmediate` の順序が変わり、セルが登録した 0ms のタイマーが待機のタイマーより後に走るようになったら、この待機では確定前の失敗を捉えられない。その場合は「結果の確定前に入った失敗もそのセルの失敗にする」要求を同期直後の失敗に限定して 0ms タイマーを後着に戻し、待機構造を作り直す。版上げ時に同じ順序を実測する手順を `docs/spirits-host-upgrade.md` に置く (タスク 4.3)。

### D6 同期問い合わせの pipe: 同期のホスト関数を守る

`out` / `print` / `use` 以外の登録関数は、子側の呼び出し口が**毎回**親へ問い合わせる。要求は fd3 へ `fs.writeSync`、応答は fd4 を `fs.readSync` で待つ (実測 0.0118〜0.02ms/回)。
**読み手は非対称にする。** Pi 側は同期要求の pipe を**ストリームのイベントで非同期に読み、`readSync` を使わない** (親が同期で読むと、親自身のセル待機とホスト関数の実行を止めることになる)。1 件の要求と応答は**長さ付きの枠** (長さ前置 1 と JSON 本文 1) で区切り、**子は 1 件が揃うまで `fs.readSync` を繰り返す** (pipe は要求の途中で切れてもよい。枠が揃えば 1 件の呼び出しとして処理し、揃わなければ続きを読む)。親も応答を 1 枠にまとめて書く。親は callable を実行し、戻り値が Promise でなければ値か例外をその場で応答に載せるので、子側の呼び出しは同期で値を返し同期で throw する。Promise なら呼び出し ID だけを即答し、子側は Promise を返して完了を IPC (`send` / `message`) で受け取る。越えられるのは構造的複製可能な値だけで、関数・クラスインスタンス・`Symbol` は catch できる例外にする (引数・戻り値の双方)。
`undefined` は構造的複製では運べる値だが JSON では運べない (キーは消え、配列の枠は `null` になる)。`goal()` と `goal(undefined)` の区別は arity なので枠の数自体は保たれるが、値まで変えないために、**要求・応答・`settle` のどれでも** `undefined` の**位置の一覧** (`undefinedPaths`) を添え、受け取った側が読む前にその位置へ `undefined` を戻す (`carryValue` / `readCarriedValue`)。パスは `.` で繋いだ文字列ではなく**区間の配列** (`["0", "items", "1"]`) にする。キーに `.` を含む object が同じ場所を指してしまうためで、文字列パス実装は検討しても採用しない。
方向を引数側に絞らない。親が `{ details: undefined }` をホスト関数の戻り値や `settle` に載せても同じ JSON を通るので、要求だけ保っても戻り値側でキーが消える (d-verify2 C-1、d-verify3 W-1)。入れ子を運ぶのは互換の範囲を狭めないためである。`{ timeout: undefined }` のような引数は構造複製ではそのまま通るので、越えられない値だけを例外にするというこの変更の互換宣言に照らすと、入れ子の `undefined` を理由に呼び出しを落とすのは見当違いになる。最上位の位置だけ戻す (`undefinedArgs`) 実装は、検証で `{v: undefined, a: [undefined]}` が `{a: [null]}` になると確認したため棄す。枠だけ残して `null` に見えればよいという手も、`args[0] === undefined` を読む関数の意味を変えるので採らない。
**代替 A: 全部 Promise 化する** — 実装は一本で済むが、`goal()` の同期の取得と設定、`goal()` と `goal(undefined)` の区別、同期 try/catch を壊す (現行仕様の要求)。**代替 B: セッション起動時に全関数名と値を子へ預ける** — `goal()` は Pi 側の状態なので設定値を反映できず、実行中に登録される名前にも従えない。**代替 C: 共有メモリ / SharedArrayBuffer** — 値の複製が載せられない。
対価と限界: readSync の間、子のイベントループは止まる。同期で返る呼び出し専用であり、進行中にできることは無い。だから**長い処理は必ず Promise 経路**に乗せる (`tool()` / `sh()` / `rlm()` / `note()` はすべて Promise)。
**撤回条件:** 同期で返る callable が Pi 側で長くなる (数百 ms) ことが実運用で確認できたら、その関数だけを Promise 経路へ寄せる設計に打ち返す。

### D7 見張り Worker: 親が異常終了しても孤児を残さない

子は見張り用の Worker を 1 本持つ (ソースは data: URL または blob: URL で渡す。コード文字列を直接渡す形は実測で動かない)。Worker は fd5 を blocking read し、EOF を受けたら `process.kill(process.pid, "SIGKILL")` する。書き込み端は親だけが持つ。親が `SIGKILL` で死ねば fd も閉じられ、実測では親の死亡から約 2ms で子が消えた。親が後から起動した別プロセス (`/bin/sh`) は socketpair の fd を継承しないことも実測しており、書き込み端が他所に取り残されて EOF が来ないことはない。通常の終了 (D2 の 3 経路) は見張りに依存しない。
**代替 A: `session_shutdown` と接続切断だけで終わる** — 親が `SIGKILL` されると切断の通知は届かず、子は生き残る (実測で CHILD_ALIVE)。**代替 B: Pi を外部の監督プロセス経由で起動する** — 孤児の問題は一括して解決するが、起動役・クラッシュ記録・端末復旧の方針まで巻き込む変更になる。**代替 C: メインスレッドで読む** — `await` の後の同期ループで読めなくなる。まさに子殺しが必要になる場面で動かない。
**撤回条件:** 見張りの fd が何らかの経路で継承されて EOF が来ない事例が出たら、親側で子の pid を監視する方式 (pidfd 等) に変える。

### D8 打ち切り、猶予、子の殺し分け

打ち切り (timeout / 呼び出し元の中断) は子へ要求として送り、子は待機を終らせて error を返す。その応答を **1000ms** 待つ (`CHILD_SHUTDOWN_GRACE_MS` は**使う場所である `repl/supervisor.ts` の局所定数**。`shared` の `constants.ts` に置くと `repl/` からの import が `ARCH-REPL` に反する)。猶予内に次の要求を受け付けない子だけを `SIGKILL` し、失われたセルは再実行しない。猶予は IPC 往復 1ms 未満、`SIGKILL` 反映 2ms に対し、待機明けの直列化とホスト関数の完了を許す長さ。既に終了した子 (自発終了・シグナル死) は殺さず、**観測**として記録する。

実装で決めた 4 点をここに置く。

- **親の打ち切りは子の timeout より遅く発火させる** (`PARENT_CUTOFF_MARGIN_MS = 250`)。同じ値で両方にタイマーを掛けると、同じセルが timeout_cell になったり aborted になったりがスケジューリング順になる (実測でなった)。子を殺さない方 (自分の timeout を持てる方) を先に勝たせ、親の cutoff はそれを動かせない子への受け止めに落とす。
- **親が打ち切りを要求した後のセルの答えは、打ち切りの error で返す**。子が猶予の内に答えても、それは呼び出し元が止めるよう頼んだ後の値なので捨て、`cutoffMessage` を返す (`outcome` は `timeout_cell` / `aborted`、状態は失っていない)。子ども自身の timeout が返した `timeout_cell` はそのまま通す。
- **喪失の帰属は、そのセルが実行されていた子 1 つに限定する**。`close()` は子の終了を待たずに戻る (`disconnect` 後の `kill` は猶予の後)。そのため古い子の `exit` が、新しい子を向いて始まったセルの後から届く。判定は **閉じて解放した子だけを、そのセルがその子に対して実行していた場合に帰属させる** (解放集合と `RunningCell.child` の同一性)。未解放の子の終了は常に帰属先になる。
  解放済みの子の除外は、セルがまだ子へ実行を送っていない窓でも効かせる必要がある。実装は `cell.child !== undefined` を条件に足していたため、閉じた旧子の `exit` が**新しい子の起動を待っていたセル**を `REPLStateLostError` にした (d-verify3 C-1 の再現: 新しい子に cell が送られて走っているのに `stateLost: true` が返る)。`d-verify2` C-2 で追加した検査は子が ready になった後の窓しか通しておらず、ready 前の窓 (実測 20〜30ms) を通さない。
  起動中の子自身の死は `#startChild` の起動失敗経路が `ChildStartupFailure` にしてセルを error で返すので、喪失の帰属では扱わない (要件 `子の起動と終了の時期` の「起動に失敗した場合」で扱う)。
- **セルの中断はそのセルが起こしたホスト関数呼び出しも終わらせる** (`RunningCell.cut`)。セルの待機で切れた呼び出し (rgm・tool・sh) がそのまま走り続けると、誰も待っていない実行がセッションの終わりまで残る。親の `toolContext.signal` と `cut` を `AbortSignal.any` で合わせてスコープに渡す。子の自前 timeout にも伝搬させる必要があるので、`#onCellReport` は `timeout_cell` / `aborted` の報告でも `cut` を発火させる (呼び出し元は何も abort していないので)。
**代替 A: 打ち切り要求と同時に即 SIGKILL** — 応答できる子まで殺して `globalThis` と `_` を失わせる。**代替 B: 殺さない** — 応答不能の子を生かし続け、次のセルが動かなくなる (現行の既知の制約そのまま)。

同期 watchdog の打ち切り文案の提案も同時に直す (タスク 4.2)。現行文案は「処理を `await` を含む単位へ分割する (`await null` で区切る)」を勧めるが、変更後はこれが逆効果になる。`await` を挟んだ瞬間から同期 watchdog の効かない区間に入り、そこでのループは打ち切れずに子の強制終了と REPL 状態の喪失で終わるため、状態を保ったまま打ち切れていたはずの処理を失わせる。提案は「セルを分ける」「1 セルの入力を小さくする」に限る (既存の 3 項目とセル全体の timeout との区別は変えない)。

### D9 整形は子、喪失時の結果は親

セルの value は任意の JS 値で、構造的複製で越えられる保証がない。よって**通常の結果の整形と出力上限は子の中で行う** (`repl/format.ts` と `repl/spill.ts` を子から使う)。親へ渡るのは整形済みの結果テキスト、`isError`、`ResultDetails` (repl 側の型。`tools.ts` の `TsreplDetails` はその別名) の文字列と真偽、`CellMetrics`、捕捉情報に限る。`_` と `globalThis` は子に留まる。本文が上限を超えたときの全文ファイルは子の側から同じファイルシステムへ書く (親と子で `os.tmpdir()` は同じ)。
**ただし子を失ったときの結果は親が組み立てる。** 死んだ子 (あるいは応答しない子) は自分の喪失を整形して返せないから、文案・`outcome`・記録は `supervisor.ts` 側で生成する。親は子の返したテキストをそのままツールの結果に使うので、`出力上限` と `ツールパラメータと結果` の既存の要件は意味を変えない。
**代替: value ごと親へ送って親で整形する** — 複製できない value で毎セル落ちるか、`String(value)` に落として型を失うかのどちらかになる。

### D10 既存ホスト関数の適合と、親側のスコープ

| ホスト関数 | 引数 | 戻り値 | 判定 |
| --- | --- | --- | --- |
| `tool()` | プレーンな object | `executeTool` のテキストと `structuredContent` (JSON 相当) | 適合 (Promise 経路) |
| `sh()` | `{command, ...options}` | 同上 (`output` と `exit_code`) | 適合 (Promise 経路) |
| `rlm()` | 文字列と省略指定 | `string` (回答文または通知) | 適合 (Promise 経路) |
| `goal()` | なし / 文字列 | `string`。同期で throw する | 同期経路 (実測で同期の値と同期の throw を確認) |
| `note()` | 文字列 | `Promise<string>` | 適合 (Promise 経路) |
| `print` / `out` / `use` | 各種 | 子の内部に留まり、越えない | 境界の外 (子で完結) |

`HostFnScope.toolContext` は `ExtensionToolContext` そのものではなく、セルが必要とする 4 項目 (`cwd` / `signal` / `tools` / `executeTool`) に狭めた `CellToolContext` とする。狭める理由は、子が本物のホストツールコンテキストを作れないためで、広い型を掲げたまま子を走らせると、子側は偽の値で埋めるしかない。Pi 側の完全な文脈が要るホスト関数 (`goal()` は `sessionManager.getBranch()` を読む) は `piToolContext(scope)` で元の広さに読み戻す。読み戻しが効くのは親側でセルが走る場合だけで、子で走る場合は親がその関数を代理実行する (D6)。この型と読み戻し口は本変更で新規に公開する面であり、ここで判断を記録する。

子の `HostFnScope` には `print` と `setValue` があるが、Pi 側のスコープでは**使わない** (現行の親側ホスト関数 `createBuiltinHostFns` はセルが子で走るため子から呼ばれず、Pi 側で再造作されることもない)。親がスコープを作るときは `print` を捨て、`setValue` も無視する。出力と `_` の所属は子の中で決まる。
`AbortSignal` は越えないので、親は中断を打ち切り要求として子に伝え、進行中のホスト関数はそのセルの signal で中断する。`tool()` / `sh()` の `toolCalls` レコードは**親が記録する** (呼び出し開始と結果観測の両方を知っているのは親であり、子を失った後も 1 件のセル記録を組み立てられるため)。`recordToolCall` の既存の規則 (`tsrepl_cell` の `toolCalls`) は変えない。
**代替: 既存ホスト関数をそのまま子へ預ける** — `tool()` の実行コンテキスト (`ctx.executeTool`) も `goal()` のセッション状態も Pi 側にしかない。

### D11 記録は観測事実のみ、記録先はツール単位

`tsrepl_cell` に `captures` (`{kind, phase, attributed}` の配列)、`childExit` (`{code, signal}` または null)、`pendingHostFns` (子を失ったときに進行中だった呼び出しの `{name, tool}` **全部**。親は呼び出し ID で追跡している)、`stateLost` を増やす。`outcome` との対応は、子の自発終了とシグナル死が `error`、timeout 後の kill が `timeout_cell`、中断後の kill が `aborted` で、いずれも `stateLost` は真。列挙そのものは増やさない (集計と互換ランナーの意味を固定する)。
`pendingHostFns` は「完了を観測できなかった」という事実だけで、失敗でも取り消し済みでもない。進行中の呼び出しはそのセルの signal で中断するが、中断が効いて副作用が rollback されたかは観測できない。
後着は注記を載せたセルのエントリに `phase: late` で記録し、発生元セルのエントリは書き換えない。例外メッセージ本文・コード・value・printed・結果テキストは書かない (既存の「中身を含めない」方針を、既存フィールドと追加フィールドを列挙する形に直す)。プロセス共有の recorder や新エントリ型は作らず、`appendEntry` を渡された tsrepl が自分のセッションへ書く。`rlm` の子セッションの tsrepl はもともと記録口を持たない (変更しない)。
`CellMetrics` の既定値を並べて作る関数は 1 箇所に置く (`repl/metrics.ts`)。子の実行・喪失・打ち切りの 3 経路がそれぞれ全フィールドを書くと、フィールドを増やしたときに 1 か所が漏れて記録に `undefined` が載る (d-verify3 W-4。各経路は差分だけ書く)。
**代替: 単数の `pendingHostFn`** — 同時に進行できる呼び出しを 1 件しか残せず、どちらが取り残されたか復元できない。

### D12 性能は観測値

子の初回応答と RSS、埋め込む本文のバイト数は互換ランナーの**記録に載せるだけ**で、数値による合否は設けない (測定対象と採取時点が実測値と完全に揃わないため、閾値は根拠なく通るか必要以上に落とす)。退行は既存の規約検査 (子のコードが `repl/` の外を import しない) と、本文バイト数の記録で検出する。
Pi を外から `SIGKILL` する観測は `runStagedRpcProbe` の `externalKillWhen` / `killedAt` を共通口として使う (殺した相手の graceful exit を待たない扱いは、殺された相手がセルを待機させている限り永久に終わらないため)。今は使い手が 1 項目でも、同じ形の観測 (親を殺す・子は生きねばならない) を増やすときに殺し方を再発明させない場所として置く。

同じ理由で、RPC の tool 結果から本文テキストを取り出す処理も 1 箇所に寄せる。`run.ts` の `toolResultText` は `type === "text"` の枠だけを `""` で繋ぎ、`cell-child.ts` の `observedCells` は型を見ずに全枠を `"\n"` で繋ぐ。セルの失敗テキストは 1 つの文字列としてマーカー照合するので、結合の区切りが 2 つあれば同じ結果が違う本文に読める。取り出しは判断と同じ側 (`cell-child.ts`) に置き、区切りはマーカー照合の側に合わせて 1 つにする (タスク 5.6)。

ランナー内部の規則も、同じ理由でここに置く。(1) fixture モードは本物のセルを実行しないので、子プロセスを観測する 5 項目は `not-run` にする (偽の実行で `confirmed` にしない。`managed-pi-integration.test.ts` がその集合を見ている)。(2) ランナーが tool として登録する tsrepl の子は `main()` の `finally` で `closeProbeTsreplTool` 閉じる — 閉じないと待機中のセルが残る。(3) RPC 記録の `at` (読み取り時刻) はセルの応答時間 (`tool_execution_start` → `end`) を採取するためにある。

観測の置き場所は項目名で引ける: `tsrepl cell child observations` (初回応答・温まった子の応答・RSS・埋め込み本文バイト数)、`no orphan cell child when the host is killed` (ホストを `SIGKILL` してからの子の消失まで)、`tsrepl cell cut short by timeout loses its state`、`tsrepl cell child survives an escaped failure`、`cell child ignores the project .env and preload`。初回応答と RSS は同一セッションの 1 番目と 2 番目のセルで測るので、1 番目の数に子の起動が入る (2 番目が温まった子の値)。
2026-12-01 の実測 (公式 Pi 1.6.0 / 内蔵 Bun 1.4.4、本変更のブンドル、d-verify3 の差し戻し項目の実装後): 初回 32ms、温まった子 3ms、RSS 36,057,088 バイト、埋め込み本文 43,642 バイト (`Buffer.byteLength` で測った値。ビルドログと同じ意味)、ホスト死からの子消失 35ms。切断の前後では同じセッションの子が 3068439 → 3068454 と入れ替わり、3 セルに 3 回の呼び出し開始で失われたセルの再実行は無かった。
**数値は 1 回の採取値であり合否には使わない。** 同じ実装の前の採取は初回 31ms / 温 2ms / RSS 36,048,896 バイト / 消失 7ms、その前は 33ms / 1ms / 35,786,752 バイト / 31ms で、本文バイト数は埋め込むコードが変わって 43,665 → 43,642 に動いた。読むたびにここへ書き戻し、次版のホストでこの表を見直す (`docs/spirits-host-upgrade.md`)。
**代替: RSS と起動時間の閾値で失敗させる** — 固定版や機械の差異で不安定な CI を作る。数値が要るなら実測値を持つこの表を更新する。

## Risks / Trade-offs

- [Risk] 子を失うと `globalThis` と `_` が消える → Mitigation: error 文案に REPL 状態喪失と `reset: true` を明記し、自動再実行しない。状態が要る処理は `sh()` か `tool()` に寄せる案内をツール説明に書く。
- [Risk] 発生元を証明できない失敗 (`unhandledRejection`) は注記だけになり、見落とし得る → Mitigation: 注記を種別と「発生元不明」で明示し、`captures` に `attributed: false` を残す。本文は error と違い結果に載らないため、追跡はセッションログで行う。
- [Risk] 同期問い合わせ(readSync)の最中に子が発行できるものが無くなる → Mitigation: 長い処理は Promise 経路に限定する。同期で返る callable は状態参照だけという前提を D6 に書く。
- [Risk] 1 子あたり RSS 約 25MB が常時乗る → Mitigation: ルート 1 子 + `rlm` の実行中の分だけ (`rlm` は直列)。`session_shutdown` で解放する。互換ランナーで RSS を観測値として記録する (D12)。
- [Risk] 中継でホスト関数の例外と中断の意味がずれる → Mitigation: 同期応答・呼び出し ID・settle・中断を protocol で区別し、`tool()` / `sh()` の既存規則 (構造化結果は例外にしない) を保つテストを両側に書く。
- [Risk] `process.chdir` / 環境変数の子閉じ込めに依存していた運用が壊れる → Mitigation: **BREAKING** として spec とツール説明に書き、`sh()` / `tool()` は Pi 側の cwd を使うことを例で示す。
- [Risk] 見張り Worker が EOF を受け取れず孤児が残る (fd の意図しない継承) → Mitigation: 書き込み端は親だけが持ち、親が後から起動する子プロセスが継承しないことを実測で確認した。互換ランナーで「親を `SIGKILL` した後に子が消える」を観測し続ける (D7 の撤回条件)。
- [Risk] 中立 cwd にしたことで、`.env` を読んでほしかった運用が壊れる → Mitigation: `.env` はセルの中から明示的に読ませる (`use("node:fs")` で読む)。spec の Scenario で「読み込まない」ことを要求として固定する (D4)。
- [Trade-off] 打ち切りの猶予 1000ms を待つ。短くすると応答直後のセルを殺す可能性が上がり、長くすると応答不能な子を生かす時間が伸びる。
- [Trade-off] 後着は 1 回注記するだけで本文は残さない → 正確な再現情報は同じセルの error とセッションログに残る前提。
