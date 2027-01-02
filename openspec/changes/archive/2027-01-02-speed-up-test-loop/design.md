# Design

## Context

依頼時の実測 (Bun 1.5.0、32 スレッド、cgroup memory 1.07 GiB の環境):

- `cd packages/spirits && bun test` は全 170 ファイルで 127 秒。
- `test/managed-pi-integration.test.ts` の `install, update, launch, and the compatibility runner complete on a fixture set` だけ単独で 80.36 秒 (`user 1.71s` / `sys 0.61s` で wall 80s → 待ち時間が支配的)。
- 残りの 169 ファイルは `bun test --parallel=8 --path-ignore-patterns '**/managed-pi-integration.test.ts'` で 11.57 秒、2734 件すべて成功 (1 回のみの計測)。`--parallel=32` は同じ環境で OOM によりプロセスが killed された。
- `test/managed-pi-host-artifact.test.ts` は `TZ=Asia/Tokyo` で `1970-01-01 00:00:00` が `09:00:00` になって失敗し、`tar --utc` を付けると UTC 表示になって成功する (GNU tar 1.35)。
- `bun test --help` の `--parallel` / `--path-ignore-patterns` / `--timings` は Bun 1.4.0 と 1.5.0 の両方に存在することを確認した (`engines.bun` は `>=1.4.0`、CI は 1.5.0)。

tasks 1.1 以降の実測 (Bun 1.5.0、32 スレッド、cgroup の memory limit なし。詳細は `evidence/`):

- 所要時間と件数の傾向は依頼時と同じ (`evidence/baseline.md`)。memory limit が無いため、32 worker でも OOM は起きなかった。
- `test:all` のプロセスツリーの最大 RSS は、8 worker で約 2.5 GiB、16 worker で約 3.9 GiB (`evidence/parallelism.md`)。
- サンドボックス (podman) 内のサービスはプロセス数の上限が 1228 で、8 worker・ランダム順 seed 1 の失敗はこの上限への到達が原因だった。上限の無いホストでは同じ seed が 4 回とも成功し (最大 1242)、ホストで上限を 1228 にすると 13 件失敗した。4 worker は上限 1228 でも seed 1 (最大 737) と `test:all` (最大 628、17.4 秒) が成功した。
- `test/tools.test.ts` の「ツール登録時点では子を起動しない」は、全 worker が共有する `tmpdir()` の `spirits-repl-child-*` の数を前後で比べるため、並列実行中に他のファイルの影響で失敗することがある (7 回中 3 回)。専用の `TMPDIR` で単独実行すると 8 回中 8 回成功した。
- `test/preload.ts` の `process.on("exit")` による後始末は `bun test` で働かず、`spirits-test-run-*` が直列では 1 回に 1 個、並列ではファイルごとに残る。

制約:

- `package.json` の `engines.bun` は `>=1.4.0`。下限版で動くフラグだけを使う。
- ホストの公開面 (`@earendil-works/pi-coding-agent` など) は使わない。固定値 (`PINNED_PI`) と配布物も変えない。
- `scripts/test-clean-env.sh` は suite 名と `-- <cmd>` の振る舞いを保つ。

## Goals / Non-Goals

**Goals:**

- 高速な入口 (統合テスト除外) と全件の入口 (統合テストを別プロセスで並列) を 1 つのスクリプトに持つ。
- 全件実行は 2 プロセスの終了コードを合成し、片方の失敗を全体の失敗にする。
- `tar` の時刻判定を UTC にして、`TZ` の差をなくす。
- 並列実行で他のファイルに影響されるテストを隔離し、実行後に作業ディレクトリを残さない。
- 互換ランナーの項目別計測で 80 秒の内訳を観測できるようにする。
- CI・clean-env・手順書 8 件 (tasks 6.3 に列挙) を新しい入口に揃え、CI は必ず全件を実行する。

**Non-Goals:**

- テストの削除・skip・アサーションの緩和・根拠のないタイムアウト短縮。
- 統合テストの検証内容そのものの削減。
- 製品コード・配布物・インストール手順の変更。
- 計測で原因が確定する前の、タイムアウト待ちを減らす修正の見込み実装。
- 80 秒の主因が待ち時間の累積以外だった場合の修正 (別の change で扱う)。

## Decisions

### Decision 1: 入口は `scripts/test-loop.ts` の 1 つにし、`--fast` と `--all` で分岐する

Bun で動く TypeScript のスクリプト 1 つが、`packages/spirits` を cwd にして `bun test` を spawn する。`--fast` は統合テストを除外した並列実行 1 プロセス、`--all` は統合テストを除外した並列実行と統合テスト単独の 2 プロセスを同時に走らせ、stdout / stderr に `[parallel]` / `[integration]` の prefix を付けて流し、両方の終了を待つ。

ルートの `package.json` scripts は `test:fast` (`bun scripts/test-loop.ts --fast`) と `test:all` (`bun scripts/test-loop.ts --all`) を追加し、`test` は `bun run test:all` を指す。CI と clean-env は `bun run test:all` を呼ぶ。

- 代替案 (却下): shell の script を 2 つ作る。終了コードの合成・出力の prefix・env の引き継ぎを shell で書くと検証可能な純関数ができず、既存の `scripts/*.ts` と書き方が分裂する。
- 代替案 (却下): CI の workflow に直接 `bun test` を書く。ローカルと CI で入口が違い、clean-env と `AGENTS.md` の記載が 3 通りになる。
- 代替案 (却下): 起動層を作らず、統合テストも含めて `bun test --parallel=<N>` を 1 回で走らせる (除外なし)。依頼が別プロセスでの同時実行を指定しており、統合テストが worker を 1 つ約 80 秒占有するため採らない。所要時間は未計測で、tasks 1.1 で測る。
- 対価: 起動層が 1 つ増える。代わりに、終了コードの合成、並列数の検証、CI 2 workflow・`scripts/test-clean-env.sh`・ローカルの起動方法が 1 か所にまとまる。
- 撤回条件: 単一実行の所要時間が `test:all` 以下になったら、起動層をやめて `package.json` の scripts だけにする。

### Decision 2: 並列数の既定は `min(nproc, 4)`、`TEST_PARALLEL` で変更する

既定値は CPU 数と固定値 4 の小さい方とする。呼び出し側は `TEST_PARALLEL=<N>` (1 以上、利用できる CPU 数以下の整数) で変更でき、5 以上も指定できる (どちらも利用者の決定)。5 以上では資源の上限に当たりうるため、失敗したら既定に戻して確かめる。値が範囲外・非整数ならスクリプトはテストを起動せずにエラー終了し、受け付ける範囲を表示する。使った並列数は常に出力に表示する。

根拠は、開発に使うサンドボックスのプロセス数の上限 (サービスごとに 1228) に対する余裕である。8 worker は実行順によって 1242 まで使い、上限に当たると子プロセスの起動が `EAGAIN` や `SIGABRT` で失敗する。4 worker は同じ実行順でも 737 で収まる。代わりに `test:all` は約 11.5 秒から約 17.4 秒に延びる。

CPU 数は `node:os` の `availableParallelism()` で取る。プロセスに割り当てられた CPU の数を返し、`nproc` と一致する (`taskset -c 0-3` で 4)。検証で決定 (利用者未確認)。撤回条件: Bun 1.4.0 で割り当てを反映しないと分かったら、取得方法を選び直す (tasks 2.7)。

- 代替案 (却下): `cpus().length`。機械の総数を返し、割り当ての制限を反映しないため (`taskset -c 0-3` で 32)。

変数名に `SPIRITS_` / `PI_` を付けないのは、`scripts/test-clean-env.sh` がこの 2 つの接頭辞の変数をすべて消し、clean-env 経由で上書きが効かなくなるため。

- 代替案 (却下): `nproc` をそのまま使う。32 スレッド / 1.07 GiB の環境で OOM するため。
- 代替案 (却下): 既定を 8 のままにする。速いが、サンドボックスのプロセス数の上限に対する余裕がなく、実行順によって失敗するため。
- 代替案 (却下): 上書きも 4 までに制限する。資源に余裕のある環境で速くする手段がなくなるため (利用者の決定)。
- 代替案 (却下): CI だけ 16、ローカルだけ 8 のように固定値を分ける。入口の設定が増え、CI とローカルの結果が異なって見える。
- 代替案 (却下): cgroup などの利用可能メモリから自動で計算する。worker ごとの必要量が未計測で、計算と環境ごとの分岐が増えるため。
- 実測: 既定が 8 だったときに `test:all` を 8 と 16 で測った (tasks 2.4)。既定 4 での測り直しは tasks 7.1 で行い、どちらも `evidence/parallelism.md` に記録する。
- 撤回条件: 4 worker でも対象環境 (開発機、サンドボックス、CI、clean-env) のどれかで資源の上限に当たったら、既定値を選び直す。

### Decision 3: 除外は `--path-ignore-patterns '**/managed-pi-integration.test.ts'` で行う

Bun 1.4.0 と 1.5.0 の両方でフラグが存在し、除外のパターンは 1 ファイルだけなので管理コストは低い。`--files-from` の一覧生成は、テストファイルの追加時にリストの更新漏れが起きるため採らない。

- 代替案 (却下): `--files-from` で明示的にリストを作る。リストの正本が増え、アーキテクチャ規約の検査対象でもない。

### Decision 4: 全件実行は 2 プロセスを同時に走らせて終了コードを合成する

`--all` は `bun test --parallel=<N> --path-ignore-patterns '**/managed-pi-integration.test.ts'` と `bun test test/managed-pi-integration.test.ts` を `Promise.all` で待ち、`exitCode = parallel === 0 && integration === 0 ? 0 : 1` を返す。片方が失敗しても他方を kill せず待つ (待たないと失敗した側の出力が途中で切れる)。シグナルで終了した側も失敗として扱い、側の名前とシグナルを表示する。統合テスト単独のタイムアウトは設けない (各テストの既存の timeout 120 秒で止まるため、二重に設けない)。

- 代替案 (却下): 直列に 2 つ走らせる。所要時間が足算になり、統合テスト 80 秒がそのままループに加算される。

入口自体が SIGINT・SIGTERM・SIGHUP を受けたときは、起動済みの子とその子孫へ同じシグナルを送り、すべての終了を待ってから 128 + シグナル番号で終了する。ハンドラは正常終了時に外す。対応しないと、入口だけが終わって 2 つの `bun test` が親 PID 1 で走り続ける (SIGTERM で実測)。片方の失敗だけでは他方を止めない、という上の規則は変えない。検証で決定 (利用者未確認)。

子孫まで止めるのは、`bun test` がシグナルで終わっても、テストが起動したプロセス (互換ランナー、fake host、セルの子など) は止まらないためである (起動 1〜1.5 秒後の SIGTERM で 4〜5 個が残り、消えるまで 4.2〜5.0 秒。Bun 1.5.0 で実測)。手順は次のとおり。検証で決定 (利用者未確認)。

1. 子を起動する前に、入口が `prctl(PR_SET_CHILD_SUBREAPER)` で孤児の引き取り手になる。親が先に終わっても子孫は init ではなく入口に引き取られるので、`/proc` を入口からたどれば観測前に親を失った子孫にも辿り着ける。
2. 停止時に `/proc/<pid>/stat` を走査し、入口から辿れる直接の子・子孫・引き取った孤児を、開始時刻とともに記録する。そして同じシグナルを送る。
3. 記録したプロセスがすべて消えるまで、入口と記録済みで生きている子孫を起点に再探索し、新しく現れたものも記録して送る。5 秒たっても残るものには SIGKILL を送る。PID の再利用を避けるため、送る前に開始時刻を照合する。SIGKILL の後も再探索と終了確認を続け、直接の子の終了後にも最後の走査を行って信号ハンドラが作った最後の子孫を取りこぼさない。同期ループの間は SIGTERM に反応しない子があり (`settings-writer-child.ts` の `hold` で約 4.9 秒。試作で実測)、シグナルの送信だけでは足りない。
4. 引き取った子 (直接の子ではないもの) は `waitpid` で回収する。回収しないと、止めた子孫が zombie として `/proc` に残り、終了確認が永久に終わらない。

- 代替案 (却下): 子を別のプロセスグループにして一括で止める。`--parallel` の worker が自分のグループを作るため、グループへの送信では 2 個が約 5 秒残った (実測)。端末の Ctrl-C の伝わり方も変わる。
- 代替案 (却下): 直接の子だけを止める。テストのプロセスが入口の終了後も残り、spec の「すべて止めてから」を満たさないため。
- 撤回条件 (子孫の停止): Bun が停止時に子孫まで止めるようになったとき。
- 撤回条件: Decision 1 の撤回条件に当たり、起動層をやめたとき。

### Decision 5: 時刻判定は `tar --full-time --utc -tvzf` にする

`test/managed-pi-host-artifact.test.ts` の verbose listing だけ `--utc` を追加し、`1970-01-01 00:00:00` の期待は変えない。`TZ` を test の env に足す案は、`process.env` のコピーに隠れて設定箇所に気づかない人が増えるため採らない。

- 代替案 (却下): `env: { ...process.env, LC_ALL: "C", TZ: "UTC" }`。失敗を隠すうえ、`TZ` の効きは tar の版に依存する。

### Decision 6: 項目別計測は `CompatResult` に `durationMs` を足し、summary に節を追加する

`createCompatRunner` の `run()` が check の前後で `Date.now()` を取り、`CompatResult` にオプショナルな `durationMs` を入れる。`writeResult` の JSON と `renderSummary` の Items にミリ秒を追加し、統合テストの `test/managed-pi-integration.test.ts` は `result.results` の `durationMs` を読んで出力に加える (既存の state の判定は変えない)。`notRun` も `durationMs: 0` を入れるのではなく、check を実行しなかった項目は `durationMs` なしで出す。

`not-run` には、check を実行せずに `notRun()` で記録したものと、check を実行した結果として観測できなかったものがある。時間を付けないのは前者だけとし、後者には付ける。80 秒の内訳の上位 5 項目はすべて後者で、時間を消すと主因が見えなくなるため。検証で決定 (利用者未確認)。

- 代替案 (却下): state が `not-run` の項目すべてから時間を消す。待ち時間の主因が内訳から消えるため。
- 撤回条件: ランナーが 2 種類の `not-run` を別の state に分けたとき。

`verifyExistingAgentDir` は、指紋の比較を `recordRun` の外で済ませてから結果だけを渡している。このままではこの項目がほぼ 0 ミリ秒になるため、比較を `check` の中で行う。ミリ秒は summary の Items だけに出し、`issueLine` を共用する未確認項目の一覧の表示は変えない。

統合テストは、項目別のミリ秒に加えて、項目の合計、互換ランナーのプロセス全体の時間、両者の差 (項目外) を分けて表示する。runner の準備や終了処理は `run()` の外にあり、項目の合計とプロセス全体の時間は一致しないため。

- 代替案 (却下): 統合テストの外側で `time` を取る。項目別の内訳にならず、仮説 (タイムアウト待ちの累積) を否定できない。

### Decision 7: ファイル間の干渉は `--isolate` と複数の実行で確認する

`--parallel` は `--isolate` を意味する (Bun 1.4.0 / 1.5.0 の help に記載)。既定で各ファイルは新しい global で走るが、同じ staging path の競合 (`tmpdir()` 接頭辞) や、テスト間の順序依存は残る。確認は次の 3 つを 1 組にして行う: (a) 既定で 3 回実行して結果が同じ、(b) `--randomize` で seed を 3 つ変けて実行して結果が同じ、(c) 並列な `bun test` の単一ファイル実行と `--parallel` 実行で、対象ファイルの pass/fail が同じ。

ランダム順で失敗したら、同じ seed で並列なしでも実行し、既存の順序依存か並列実行の干渉かを分けて記録する。その前に、失敗した実行の cgroup の `pids.max` と `pids.events` を見て、プロセス数の上限に当たっていれば「実行環境の資源の上限」と区分する。この場合はテストを隔離せず、上限に当たらない環境で同じ seed を測り直す。加えて、CI が使う `test:all` を 3 回実行し、統合テストと並列側が同時に走る負荷でも結果が同じことを確認する。

共有資源による干渉が見つかったら、テスト側の隔離で直す。skip、アサーションの緩和、並列数の引き下げでは通さない (既定 4 は資源の余裕のための決定で、共有資源の干渉を隠すためのものではない。Decision 2)。`test/tools.test.ts` は、対象のテストの間だけ `process.env.TMPDIR` を専用の一時ディレクトリに向け、終了時に元へ戻す (`tmpdir()` は呼び出しごとに `TMPDIR` を読むため、製品コードは変えない)。`test/preload.ts` の後始末は `process.on("exit")` から `bun:test` の `afterAll` に変える。最小の例では、並列・直列の両方で `afterAll` だけが削除できた。検証で決定 (利用者未確認)。

別プロセスやホスト関数の開始を前提にするテストは、固定時間ではなく、前提そのもの (pid ファイルの出現、ホスト関数の呼び出し) を待つ。孫の pid を待たない `test/test-loop.test.ts` のケースと、60 ms の固定待ちを使う `test/child-entry.test.ts` の中断のケースが全件実行で失敗したため。検証で決定 (利用者未確認)。

- 代替案 (却下): 固定の待ち時間を延ばす。負荷によって再び失敗するため。
- 撤回条件: 対象のテストが別プロセスの開始を前提にしなくなったとき。

- 代替案 (却下): 干渉の修正を別の change に送る。高速な入口が不安定なまま CI を切り替えることになるため。
- 撤回条件: テストランナーが worker ごとに一時ディレクトリを分けるようになったとき。

- 代替案 (却下): 1 回の成功だけで干渉がないとみなす。順序依存は 1 回では見えない。

### Decision 8: 計測は修正より先、修正は確定した原因に対してだけ行う

タスク順は (1) 入口と `--utc`、(2) 項目別計測、(3) 実測した内訳の読み合わせ、(4) 原因に応じた修正、(5) CI・clean-env・docs、(6) 修正後の測り直しと最終検証。

待ち時間の確認対象は、`scripts/managed-pi-compat/rpc.ts` の既定 15 秒だけでなく、`run.ts` が明示する `RPC_TIMEOUT_MS` (60 秒) や `PURPOSE_SETTLE_MS` (1.5 秒) なども含める。この change で直すのは、主因がこれらの待ち時間の累積だった場合だけとする。その場合もタイムアウト値は短縮せず、終了条件を早く検出する。主因がそれ以外なら、コードを変えずに計測結果と別の change の候補を記録する。

終了条件の早期検出は公式モードの測定にも効く。公式ホスト 1.12.0 は、拡張コマンドの処理を待った後に `handled` の応答を返す (`dist/core/agent-session.js` の `prompt`)。そのため、応答を終了条件にしてもコマンドの完了前に次の段へ進まない。timeout は応答が無い場合の上限として残す。公式モードの実測は tasks 8.4 で `evidence/official-mode.md` に記録する。

- 代替案 (却下): 原因によらずこの change で直す。作業量が計測まで見積もれず、change の大きさに上限がなくなる。
- 代替案 (却下): 先に 15 秒を短くする。検証内容を変えずに速くなる保証がなく、失敗した item が `limited` や `failed` になるリスクを先に抱える。

## Risks / Trade-offs

- [Risk] `--parallel` の既定 4 でもメモリが足りない環境がある → Mitigation: `TEST_PARALLEL` で下げられるようにし、`test-loop.ts` が起動失敗時とシグナルでの終了時に、使った並列数と上書き方法を表示する。
- [Risk] 並列実行でテスト間の干渉が増える → Mitigation: Decision 7 の 3 点確認を apply のタスクにし、失敗した group を特定できるようにする。 見つかった干渉はテスト側の隔離で直す。
- [Risk] 統合テストを別プロセスにしても 80 秒が消えるわけでなく、全件実行は統合テストの分を待つ → Mitigation: 項目別計測で内訳を出し、主因が待ち時間の累積ならこの change で直す。それ以外は別の change で扱う (Decision 8)。
- [Risk] 同時実行の負荷で、統合テスト (単独で約 80 秒) が 120 秒の timeout に達する → Mitigation: `test:all` を 3 回測り、失敗したら timeout を延ばさず既定の並列数を下げる。
- [Risk] 入口だけが止められ、テストのプロセスが残る (CI の中断、`timeout`) → Mitigation: 停止シグナルを子と子孫へ伝え、すべての終了を待つ。5 秒たっても残るものは SIGKILL で止める (Decision 4)。
- [Risk] `CompatResult` の `durationMs` が既存の JSON 読むテストや evidence の判定に影響する → Mitigation: オプショナルな追加フィールドにし、`requiredObservations` の判定と state の語彙は変えない。該当テストを実行して確認する。
- [Risk] 下限版 Bun 1.4.0 で `--parallel` が動かない (help にあるだけでは実行に失敗しうる) → Mitigation: apply で 1.4.0 の binary を用意して同一コマンドを実測し、動かなければグループ 2 に進まず、利用者に報告する (tasks 1.2)。
- [Trade-off] 全件実行は 2 プロセスを待つので、統合テストが遅いままだとループの体感は高速入口の所要時間から大きく増える → Mitigation: 開発中は既定を `test:fast` として使う。

## Migration Plan

1. `scripts/test-loop.ts` を追加して `tsconfig.scripts.json` の `include` に載せ、`package.json` に `test:fast` / `test:all` を入れる (`test` は `test:all` へ)。
2. `test/managed-pi-host-artifact.test.ts` の `tar` に `--utc` を足し、`test/tools.test.ts` の一時ディレクトリを専用にし、`test/preload.ts` の後始末を `afterAll` に変える。
3. `scripts/managed-pi-compat/runner.ts` に `durationMs` を足し、`run.ts` / summary / JSON に反映する。
4. CI の 2 workflow と `scripts/test-clean-env.sh` を `test:all` に切り替え、`AGENTS.md`、`CONTRIBUTING.md`、`README.md`、`README.ja.md`、`README.zh.md`、`README.de-CH.md`、`packages/spirits/README.md`、`docs/spirits-host-upgrade.md` の手順を 2 つの入口に合わせる。
5. 変更前 (127 秒 / 80.36 秒 / 11.57 秒。tasks 1.1 で測り直す) と変更後の数値、件数を `openspec/changes/speed-up-test-loop/evidence/` に記録する。
6. roll back: 入口のスクリプトと scripts の entries を消し、CI・clean-env・手順書 8 件を `bun test` に戻す。`tar --utc`、テストの隔離と後始末、`durationMs` は単独で残しても振る舞いは変わらない。

## Open Questions

なし
