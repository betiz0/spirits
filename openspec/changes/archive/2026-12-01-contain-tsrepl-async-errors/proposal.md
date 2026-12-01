# Proposal

## Why

セルが開始した非同期処理の失敗は、セルの失敗にはならずにセッション全体 (Pi プロセス) を終わらせる。`crashes.json` に残る 2026-11-24 の終了は、セルが `use("node:child_process")` で cwd に無いスクリプトを `spawn` し、`exit` だけを待って `error` を購読しなかった事例で、ENOENT は `ChildProcess` の `error` イベントとしてセルの `await` の外に出て、ホストの `uncaughtException` ハンドラが端末を復旧して `exit(1)` した。

ホスト Pi 1.6.0 は `uncaughtException` を `prependListener` で登録し、そこで `process.exit(1)` する。同じイベントに拡張がハンドラを足してもホストの終了は取り消せないので、**Pi と同じプロセスにいるままでは「セルの失敗で Pi を巻き込まない」を保証できない**。前案のように未処理の Promise 拒否をプロセス単位で握ると、セルと無関係な障害を進行中のセルの失敗に誤帰属し、逆にセル由来の逃走でもセル終了後に届いたものはホストを死なせる。帰属を正確にするには実行の所有者を分けるしかないため、セル実行を専用子プロセスへ移す。

子は Pi が起動するプロセスなので、起動の作法も決めなければならない。固定版で実測したところ、子プロセスの cwd に `.env` と preload 付きのビルド設定を置くと、その値が `process.env` に入り、preload まで実行される。ユーザーのプロジェクトディレクトリをそのまま子の cwd にすると、セル実行のたびにプロジェクトの起動フックを走らせることになる。子はそのような副作用なしに起動できることを、この変更の要求に入れる。

## What Changes

- tsrepl のセル実行 (vm コンテキスト、`globalThis` と `_`、`use()`、`print` / `out`、結果整形) を、**tsrepl ツールインスタンスごとの専用子プロセス**へ移す。Pi 側はツール登録、ホスト関数の実体、`appendEntry` を保ち、セルからの要求を IPC と同期チャネルで仲介して子を監督する。**障害の分離であり、モデル生成コードからの隔離 (セキュリティ境界) ではない** (vm と同じユーザー権限で走る)。
- **1 層目 (子は生存)**: 子の中に `uncaughtException` のハンドラを置き、各セルを実行の発生源をたどれる文脈の中で走らせて、失敗を**発生元のセルに帰属**させる。発生元のセルが結果を返す前に届いた失敗はそのセルの error、返った後に届いた失敗は後着とし、次に返す結果 (実行中のセルがあればその結果) に 1 回だけ注記する。実行中の別セルの成否は変えず、発生元セルの記録も書き換えない。発生元を証明できない失敗 (`unhandledRejection`、どのセルの文脈でもない例外) はどのセルの成否も変えず、注記だけを添える。子は生存して永続コンテキストを保持し、error 文案で `reset: true` を案内する。
- **2 層目 (子は失う)**: 子の終了の観測、シグナル死、および打ち切り (timeout / 呼び出し元の中断) 要求後に 1000ms の猶予内に次の要求を受け付けない場合の `SIGKILL`。そのセルは「失敗 / REPL 状態喪失 / Pi セッション継続」で返し、自動再実行はしない。打ち切りを受理した子は殺さない。これにより、現行仕様が既知の制約としていた **`await` の後の同期ループによる応答不能を解除する**。
- **同期実行の watchdog の打ち切り文案の提案を変える**: `await` を挟む (`await null` で区切る) 案内は出さない。変更後は最初の `await` より後ろの同期処理に watchdog が掛からず、そこでのループは子の強制終了と REPL 状態の喪失で終わるため、提案は「セルを分ける」「1 セルの入力を小さくする」に限る。既存の 3 項目 (打ち切った旨、部分実行で不整合になり得る旨、`reset: true`) とセル全体の timeout との区別は保つ。
- **孤児を残さない**: 子の中に見張り用の Worker を 1 本置き、親だけが書き込み端を持つチャネルを blocking read させて、親の終了 (EOF) を受けると自分のプロセスを `SIGKILL` する。通常の終了は `session_shutdown` と接続切断のままとする。
- **BREAKING** `use("node:process")` 経由の `process.chdir()` と `process.env` の変更は子にだけ及び、Pi プロセスの cwd と環境変数は変わらない。`tool()` / `sh()` が使う cwd は Pi 側のまま。`use()` の相対指定は子の作業ディレクトリを基準とし、子は起動時にセッションの cwd へ移動するため、セルが chdir しない限り従来と同じ基準になる。
- **セルから見えたホスト関数の呼び方は変えない**。`out` / `print` / `use` は子で完結し、それ以外は Pi 側で実行するが、同期で返る関数は同期で返り、同期で失敗する関数は同期で失敗し、Promise を返す関数は Promise を返す。`goal()` の同期の取得と設定、`goal()` と `goal(undefined)` の区別、任意の関数の登録、ルートと `rlm` の子で異なる公開名は従来どおり。互換性の変化は、構造的複製で越えられない値を渡した呼び出しが catch できる例外になる点だけとする。
- **配布物は増やさない**。子の入口を単独の bundle にビルドし、その本文を拡張 bundle に文字列として埋め込む。子は `process.execPath` を `BUN_BE_BUN=1` と `run -` で起動し、本文は標準入力から渡す。リリースの添付一覧、manifest、インストーラ、設置後検証、self-update smoke、互換ランナーの入力は変えない。
- 記録は観測した事実に限る。捕捉した種別・時点・発生元の特定可否、子の終了码とシグナル、子を失ったときに進行中だったホスト関数 (呼び出しごとに全部)、REPL 状態を失ったかだけを、そのツールのセッションへ記録する。喪失時の結果の文章と記録は親が組み立てる。プロセス全体の記録口は置かない。
- Pi プロセス側の例外ハンドラは追加しない。前案が予定した `asyncguard.ts`、`emitters.ts`、`setTimeout` ラッパ、`use()` の保護ビュー、2 つ目のセル解決関数、`raceTermination` の 4 番目の競合、`tsrepl_async_error` エントリは**作らない**。
- 対象外: ワーカーによる分離 (`process.chdir` が Pi の cwd を変えることを固定版で実測。Bun の Worker は終了処理が実験的で、`bun:ffi` と OOM はプロセスを共有する)、セキュリティ隔離、`sh()` / bash ツール自体の実行経路の変更、子の起動時間と RSS の合否判定 (観測値として残す)。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `tsrepl`: セル実行を tsrepl ツールごとの専用子プロセスで行い、子の中で捕捉した非同期エラーを発生元のセルに帰属し、子を失った場合も Pi セッションを継続する。子はセッションの `.env` と preload を適用せずに起動し、親が異常終了しても孤児として残らない。`await` 後の同期ループの既知の制約を解除し、`process.chdir` / `process.env` の変更が子に留まる。同期実行の watchdog の打ち切り文案は `await` を挟む案内をやめ、セルを分ける提案に変える。

## Impact

- **コード**: `packages/spirits/src/repl/` (通信契約 `protocol.ts`、子の入口 `child-entry.ts`、子の本文の取得元 `child-source.ts`、親側の監督 `supervisor.ts`、既存の `Repl` はそのまま子の内部で使う)、`packages/spirits/src/tools.ts` (子の遅延起動と `session_shutdown` の登録、説明文)、`packages/spirits/src/rlm/hostfn.ts` (`rlm` 呼び出しの終端で子セッションの tsrepl の子を終了する)、`packages/spirits/src/repl/metrics.ts` (記録フィールド)、`packages/spirits/src/repl/format.ts` (捕捉と後着の文案)。`repl/` 層は他層を import しない (`ARCH-REPL`) ので、アセットの所在や managed の構成を知らないままにできる。
- **ホストの公開面への依存**: 既存のまま (`@earendil-works/pi-coding-agent` の `registerTool` / `ctx.executeTool` / `pi.appendEntry`) に加え、拡張のライフサイクルイベント `session_shutdown` を使う。ホストの公式ドキュメントに従い、ツール定義の生成時点では子を起動せず、`session_shutdown` でセッション単位の資源を閉じる。ホストのソースへの差分は 0 件を維持し、ホストのクラッシュ方針 (`<agentDir>/crashes.json` と `exit(1)`) は書き換えない。
- **固定値・配布物への影響**: **追加の配布アセットは無い**。`scripts/build-managed-pi-inputs.ts` が子の入口を先に bundle 化し、その本文を拡張 bundle のビルドにビルド時定数として渡す (`SPIRITS_VERSION` と同じ口)。manifest、`.sha256`、インストーラ、設置後検証、`scripts/managed-pi-compat` の入力、リリースの添付一覧は変えない。埋め込む本文のバイト数をビルドログに記録する。`PINNED_PI` とホストの artifact は変えない。依存追加はしない (`bun.lock` 不変)。
- **検証**: 偽の spawn と偽の実行コンテキストを使う単体テスト (通信契約、発生元による帰属と捕捉の時点分類 (実行中 / 結果の確定前 / 後着)、子の喪失と起動失敗、仲介の境界) と、隔離した Pi プロセスを**外から**観測する互換ランナー項目 (Pi の生存と次のセルの実行、`await` 後ループの切り捨て、親を `SIGKILL` した後に子が消えること、`.env` と preload が効かないこと、子の起動と RSS の観測) を分けて用意する。`bun run check`、`cd packages/spirits && bun test`、`bash scripts/test-clean-env.sh` を通す。固定版 pi 1.6.0 での実測は design.md の表に記録する。
