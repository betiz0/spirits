# Tasks

## 1. 変更前の計測

待つグループ: なし

- [x] 1.1 変更前のベースラインを `openspec/changes/speed-up-test-loop/evidence/baseline.md` に記録する。`cd packages/spirits && bun test` の全件 (170 ファイル / 127 秒)、`bun test test/managed-pi-integration.test.ts` 単独 (80.36 秒)、`bun test --parallel=8 --path-ignore-patterns '**/managed-pi-integration.test.ts'` (169 ファイル / 11.57 秒 / 2734 件)、除外なしの単一実行 `bun test --parallel=8` (170 ファイル、所要時間は未計測) を同じ開発機でそれぞれ 1 回実行し、`Bun.version`、`nproc`、cgroup の memory limit と併せて書き出す。全 170 ファイルの件数を、以後の比較の基準値とする。JST の環境では修正前に 1 件失敗するため、各実行の TZ と exit code も書く。検証: `evidence/baseline.md` に 4 つの実行の所要時間・件数・TZ・exit code、基準値、Bun の版が記載されている。
- [x] 1.2 Bun 1.4.0 で入口のフラグが動くか確認する。`npm` の tarball から `bun-linux-x64` 1.4.0 を展開し、`--parallel=2` と `--path-ignore-patterns` を使った最小の `bun test` を 1 回走らせて終了コードを確認する。失敗したらグループ 2 に進まず、利用者に報告する。検証: `evidence/bun-1.4.0.md` に版表示とコマンド、終了コード、かかった秒数が記録されている。

## 2. テスト実行の入口

待つグループ: 1

3.1 より前に行うため、このグループの検証は時刻帯が UTC の環境か `TZ=UTC` で行う。

- [x] 2.1 `scripts/test-loop.ts` を追加する。`--fast` は `packages/spirits` を cwd に `bun test --parallel=<N> --path-ignore-patterns '**/managed-pi-integration.test.ts'` を 1 プロセス、`--all` は同じ並列実行と `bun test test/managed-pi-integration.test.ts` を同時に走らせ、`[parallel]` / `[integration]` の prefix 付きで出力を流す。並列数は `TEST_PARALLEL` が未設定なら `min(nproc, 4)`、1 以上 nproc 以下の整数ならその値とし、それ以外は受け付ける範囲を表示してテストを起動せずにエラー終了する。終了コードは `--all` で両方 0 のときだけ 0、片方でも非ゼロかシグナル終了なら 1 とし、失敗した側と終了コードまたはシグナルを表示する。起動失敗時とシグナルでの終了時は、使った並列数と `TEST_PARALLEL` での下げ方を表示する。import しただけで実行されないよう `import.meta.main` で分け、`tsconfig.scripts.json` の `include` に `scripts/test-loop.ts` を加える。検証: `bun run check` が成功し、`bun scripts/test-loop.ts --fast` が 0 で 1.1 の 169 ファイルの件数以上と使った並列数を表示し、`bun scripts/test-loop.ts --all` が 0 で両プロセスの件数と所要時間を表示する。
- [x] 2.2 ルート `package.json` の scripts に `test:fast` (`bun scripts/test-loop.ts --fast`) と `test:all` (`bun scripts/test-loop.ts --all`) を追加し、`test` を `bun run test:all` に変える。検証: `bun run test:fast` と `bun run test:all` がそれぞれ exit 0 で、`test:all` の出力に 2 つの prefix と件数が現れる。
- [x] 2.3 終了コードの合成と並列数の既定を `packages/spirits/test/test-loop.test.ts` で検証する。純関数 (終了コードの合成、`TEST_PARALLEL` の妥当性判定と既定値) を `scripts/test-loop.ts` から export して import し、`0/0 → 0`、`0/1 → 1`、`1/0 → 1`、片方がシグナル終了 → 1、CPU 数 32 → 既定 4、CPU 数 2 → 既定 2、CPU 数 32 で上書き値 `1`・`8`・`32` → その値、上書き値 `0`・`abc`・`33` → エラー、CPU 数 2 で上書き値 `3` → エラーを確認する。検証: `cd packages/spirits && bun test test/test-loop.test.ts` が成功し、`bun run check` が成功する。
- [x] 2.4 (既定が 8 だったときの計測。既定 4 での測り直しは 7.1) 他のテストが走っていない状態で `TEST_PARALLEL=8 bun run test:all` と `TEST_PARALLEL=16 bun run test:all` を 1 回ずつ実行し、最大メモリ、所要時間、exit code を `evidence/parallelism.md` に記録する。8 で OOM になったら design Decision 2 に従って上限を 4 に下げ、spec・design・2.3 のケースも直して測り直す。16 の失敗は記録だけでよい。検証: `evidence/parallelism.md` に両方の値と採用した上限が記録され、採用した上限での `bun run test:all` が exit 0 である。
- [x] 2.5 `packages/spirits/test/tools.test.ts` の「ツール登録時点では子を起動しない」に専用の一時ディレクトリを使わせる。テストの先頭で `mkdtemp` したパスを `process.env.TMPDIR` に設定し、`finally` で元の値に戻して (未設定だったなら `delete`) ディレクトリを削除する。アサーション、200ms の待ち、タイムアウト、製品コードは変えない。検証: `TZ=UTC bun run test:fast` を 5 回実行し、すべて fail 0 で件数が同じ。
- [x] 2.6 `packages/spirits/test/preload.ts` の作業ディレクトリの後始末を、`process.on("exit")` から `bun:test` の `afterAll` に変える。検証: 空の専用 `TMPDIR` を指定した `TZ=UTC bun run test:fast` が fail 0 で、実行後に `spirits-test-run-*` が 0 個。`cd packages/spirits && bun test test/tools.test.ts` でも 0 個。
- [x] 2.7 `scripts/test-loop.ts` を直す。(a) CPU 数を `availableParallelism()` で取る。(b) SIGINT・SIGTERM・SIGHUP を受けたら起動済みの子へ同じシグナルを送り、終了を待って 128 + シグナル番号で終了する。ハンドラは正常終了時に外す。(c) 件数は出力の最後の一致を使う。(d) 引数の誤りは stack trace を出さず、1 行の表示と exit 2 にする。検証: `taskset -c 0-3 bun run test:fast` が `parallelism=4 cpuCount=4` を表示し、`TEST_PARALLEL=5` を付けるとテストを起動せずに非ゼロで終わる。`bun scripts/test-loop.ts --all` の起動 2 秒後に入口へ SIGTERM を送ると exit 143 で、子の `bun test` が残らない。引数なしは exit 2。Bun 1.4.0 の `taskset -c 0-3` で `availableParallelism()` が 4 を返すことを `evidence/bun-1.4.0.md` に追記する。
- [x] 2.8 `packages/spirits/test/test-loop.test.ts` に入口のプロセス動作のケースを加える。不正な `TEST_PARALLEL` で入口を起動すると、非ゼロで終わり、範囲を表示し、`[parallel]` の行が出ない。起動コマンドを引数で受ける関数を `scripts/test-loop.ts` から export し、短命な子 2 つで、片方の失敗とシグナル終了のそれぞれで他方を待つこと、失敗した側の名前と終了コードまたはシグナルが出力に出ること、停止シグナルが両方の子へ伝わることを確かめる。停止シグナルのケースの子は、シグナルのハンドラを登録してから開始の目印 (`.started`) を書く (逆順だと、登録前に届いたシグナルで子が終わり、まれに失敗するため)。検証: `cd packages/spirits && bun test test/test-loop.test.ts` を 10 回実行してすべて成功し、`bun run check` が成功する。

## 3. タイムゾーンに依存しない時刻判定

待つグループ: 1

- [x] 3.1 `packages/spirits/test/managed-pi-host-artifact.test.ts` の verbose listing を `["tar", "--full-time", "--utc", "-tvzf", artifact.tarballPath]` に変える (env の `LC_ALL: "C"` は残す)。検証: `cd packages/spirits && TZ=Asia/Tokyo bun test test/managed-pi-host-artifact.test.ts` と `TZ=UTC bun test test/managed-pi-host-artifact.test.ts` の両方が成功し、`TZ` を置かない `bun test test/managed-pi-host-artifact.test.ts` も成功する。

## 4. 統合テストの項目別計測

待つグループ: 1

- [x] 4.1 `scripts/managed-pi-compat/runner.ts` の `CompatResult` に任意の `durationMs: number` を追加し、`run()` が check の前後で時刻を取って記録し、`writeResult` の JSON と `renderSummary` の Items にミリ秒を追加する (`notRun` の項目は付けない)。`verifyExistingAgentDir` は指紋の比較を `check` の中で行い、その時間も計測に含める。ミリ秒は Items だけに出し、未確認項目の一覧の表示は変えない。既存の state の語彙・`requiredObservations` の判定・evidence の他のフィールドは変えない。`packages/spirits/test/managed-pi-compat-data.test.ts` に、実行した項目には `durationMs` が付き、`notRun` の項目には付かないことを確かめるケースを加える。検証: `cd packages/spirits && bun test test/managed-pi-compat-data.test.ts test/managed-pi-compat-result.test.ts test/managed-pi-compat-evidence.test.ts test/managed-pi-compat-load.test.ts` が成功し、`bun run check` が成功する。
- [x] 4.2 `packages/spirits/test/managed-pi-integration.test.ts` の compat runner の結果で、実行した項目に `durationMs` が揃っていることを確認し、項目別の内訳 (項目名 / ミリ秒) を 1 行ずつ、続けて項目の合計、互換ランナーのプロセス全体の時間、両者の差 (項目外) を表示する。検証: `cd packages/spirits && bun test test/managed-pi-integration.test.ts` の出力に項目別のミリ秒、合計、プロセス全体の時間、項目外の時間が現れ、テストが成功する。
- [x] 4.3 他のテストが走っていない状態で 4.2 の内訳を測り、80 秒の主因を確定して `evidence/integration-breakdown.md` に書く (上位 5 項目のミリ秒、`rpc.ts` の既定 15 秒による待ちの合計、`run.ts` の `RPC_TIMEOUT_MS` や `PURPOSE_SETTLE_MS` などの明示値による待ちの合計、それ以外)。検証: `evidence/integration-breakdown.md` に上位項目とミリ秒の合計が表で記載され、`scripts/managed-pi-compat/` のタイムアウト値が変更されていない。

## 5. 原因に応じた修正

待つグループ: 4

- [x] 5.1 4.3 で確定した主因が待ち時間の累積 (`rpc.ts` の既定値または `run.ts` の明示値) なら、`scripts/managed-pi-compat/` に終了条件を早く検出する修正を入れる。タイムアウト値は変えない。主因がそれ以外なら、コードを変えず、原因と別の change の候補を `evidence/integration-breakdown.md` に書く。検証: `cd packages/spirits && bun test test/managed-pi-integration.test.ts` が成功し、`evidence/integration-breakdown.md` に修正前後の統合テスト単独の所要時間、または修正しなかった理由と別の change の候補が記録されている。

## 6. CI・clean-env・docs

待つグループ: 2, 3, 5

- [x] 6.1 `.github/workflows/spirits-ci.yml` と `.github/workflows/spirits-release.yml` のテストステップを、リポジトリルートでの `bun run test:all` に切り替える。release の型検査は従来どおり `packages/spirits` での `bun run check` とし、ルートの check に変えない。検証: `rg -n 'bun run test:all' .github/workflows/spirits-ci.yml .github/workflows/spirits-release.yml` が両ファイルでヒットし、`bun run check` が成功する。
- [x] 6.2 `scripts/test-clean-env.sh` の `test` スイートを `bun run test:all` に変え、冒頭の usage コメントに、`test` スイートが全件実行であることと `-- bun run test:fast` の例を書く (suite 一覧は変えない)。検証: `bash scripts/test-clean-env.sh test` が exit 0 で、`bash scripts/test-clean-env.sh -- bun run test:fast` が exit 0、`bash scripts/test-clean-env.sh unknown-suite` が現行どおり `unknown suite` を表示して exit 1。
- [x] 6.3 `AGENTS.md` の Commands に `bun run test:fast` (統合テストを除く) と `bun run test:all` (CI と同じ全件) を追記し、既存の `cd packages/spirits && bun test` の記載を整理する。`CONTRIBUTING.md` の Checks 節、`README.md` の Development 節と `README.ja.md`・`README.zh.md`・`README.de-CH.md` の対応箇所、`packages/spirits/README.md` の検証節、`docs/spirits-host-upgrade.md` の手順 8 も 2 つの入口に合わせる (過去の実行記録は変えない)。検証: `rg -l 'test:all' AGENTS.md CONTRIBUTING.md README.md README.ja.md README.zh.md README.de-CH.md packages/spirits/README.md docs/spirits-host-upgrade.md` が 8 ファイルすべてを表示し、`bun run check` が成功する。

## 7. 最終検証

待つグループ: 2, 3, 5, 6

- [x] 7.1 他のテストが走っていない状態で、`bun run test:all` を既定の並列数 4 で `TZ` を指定せずに 1 回測り直し、`TZ` が未設定であることとシステムの時刻帯、最大メモリ、プロセス数の最大 (`pids.peak`) と上限 (`pids.max`)、所要時間、件数、exit code を `evidence/parallelism.md` に追記する (以前の記録は残す)。以前の 16 の失敗には、サンドボックスのプロセス数の上限 (1228) に当たったと見られることを補足する。検証: 4 が exit 0 で、`pids.events` の `max` がこの実行で増えず、`evidence/parallelism.md` に値と補足が記録されている。
- [x] 7.2 変更後の全件・高速・単独の 3 実行を `TZ=UTC` と `TZ=Asia/Tokyo` でそれぞれ 1 回行う。検証: `openspec/changes/speed-up-test-loop/evidence/after.md` に、並列数 4 での `bun run test:all`、`bun run test:fast`、`bun test test/managed-pi-integration.test.ts` の wall・件数・exit code が両 TZ で記録され、すべて exit 0、`bun run test:all` の件数 (2 プロセスの合計) が 1.1 の基準値以上で、`bun run test:fast` が `bun run test:all` より短い。除外なしの単一実行 (`packages/spirits` での `bun test --parallel=4`) も `TZ=UTC` で測り直して `bun run test:all` と比べ、design Decision 1 の撤回条件に当たれば利用者に報告する。
- [x] 7.3 並列実行の干渉確認として、`bun run test:fast` と `bun run test:all` を既定の並列数で 3 回ずつ実行する。ランダム順は `packages/spirits` で `bun test --parallel=<既定値> --path-ignore-patterns '**/managed-pi-integration.test.ts' --randomize --seed=<seed>` を直接 3 seed (`1`、`42`、`20270101`) で実行する。失敗したら、まず `pids.events` を見てプロセス数の上限に当たったかを確かめ、当たっていれば design Decision 7 に従い「実行環境の資源の上限」と区分して、当たらない環境で測り直す。当たっていなければ同じ seed で並列なしでも実行し、既存の順序依存か並列実行の干渉かを分けて記録する。並列実行の干渉なら design Decision 7 に従ってテスト側を隔離し、3 回の実行をやり直す。`evidence/interference.md` の以前の記録 (並列数 8) は残し、seed 1 の失敗を「Bun ランタイム側の干渉」とした結論を、design Context の実測に基づいて「実行環境の資源の上限」に訂正する。テストの skip や緩和、並列数の引き下げで通さない。単一ファイル実行との差分がないことも 1 ファイルで確認する。検証: `evidence/interference.md` に各回の件数・fail 数・所要時間と seed が表で記録され、`test:fast` と `test:all` の各 3 回がすべて fail 0 で件数が同じであり、ランダム順の失敗があれば原因の区分が書かれている。seed 1 の結論が訂正されている。
- [x] 7.4 `bun run check`、`bash scripts/test-clean-env.sh check test install`、`openspec validate speed-up-test-loop --strict` を実行してすべて 0 にする。検証: 3 つのコマンドの終了コードが 0 で、`evidence/final-gates.md` に各出力の要旨 (件数と fail 0) が記録されている。

## 8. 深い検証の指摘への対応

待つグループ: 2, 4, 5, 7

- [x] 8.1 (C-1) `scripts/test-loop.ts` の停止処理を design Decision 4 の手順に直し、直接の子だけでなく子孫まで止めて、すべて消えてから終了させる。終了コード 128 + シグナル番号と、片方の失敗だけでは他方を止めない規則は変えない。`packages/spirits/test/test-loop.test.ts` に、子が孫を起動するケースを 2 つ加える (SIGTERM で終わる孫、SIGTERM を無視する孫)。どちらも、入口が終わった時点で孫がいないことを確かめる。SIGTERM を無視する孫のケースは SIGKILL まで 5 秒待ち、`bun test` の既定の timeout (5 秒) を超えるため、テストに 30 秒の timeout を明示する。検証: `cd packages/spirits && bun test test/test-loop.test.ts` が 10 回成功し、`bun scripts/test-loop.ts --all` の起動 1 秒後と 3 秒後に入口へ SIGTERM を送ると、どちらも exit 143 で、入口の終了時に子孫が 0 個である。
- [x] 8.2 (W-3) `scripts/test-loop.ts` の起動コマンドの組み立てを、mode・並列数・cwd を受ける純関数にして export し、`main` から呼ぶ。`packages/spirits/test/test-loop.test.ts` で、`fast` が除外パターン付きの 1 コマンド、`all` がそれに統合テスト単独を加えた 2 コマンドになることを確かめる。`3 pass`、`0 fail`、`Ran 3 tests across 2 files.` を出す子で、`reportLine` に `files=2 pass=3 fail=0` と `duration=` が出ることも確かめる。検証: `cd packages/spirits && bun test test/test-loop.test.ts` と `bun run check` が成功する。
- [x] 8.3 (W-1) `packages/spirits/test/managed-pi-integration.test.ts` で、state が `not-run` 以外の全項目の `durationMs` が 0 以上の数値であることを、項目名付きで検証する。check を実行して `not-run` になる `fit gate refuses a conversation that stays over the small window` にも値があることを検証し、コメントを spec の定義に合わせる。検証: `runner.ts` の `durationMs` の記録を一時的に外すと `cd packages/spirits && bun test test/managed-pi-integration.test.ts` が失敗し、戻すと成功する。
- [x] 8.4 (W-2、G-1) `scripts/managed-pi-compat/run.ts` の「公式ホストは拡張コマンドに応答しない」とするコメント 3 か所と、`evidence/integration-breakdown.md` の同じ説明 2 か所を、「公式ホスト 1.12.0 はコマンドの処理が終わってから応答を返す。timeout は応答が無い場合の上限」という内容に直す。`packages/spirits/test/preload.ts` の `afterAll` のコメントを「直列では実行ごとに 1 回、`--parallel` ではファイルごとに 1 回」に直す。`docs/spirits-host-upgrade.md` の手順 6 に従って公式モードを 1 回実行し、`evidence/official-mode.md` にコマンド、所要時間、exit code、state の件数を記録する。検証: `rg -n 'stays silent|silent official|event is not reported' scripts/managed-pi-compat/run.ts` が 0 件で、`evidence/official-mode.md` に exit 0、`compatibilityMet=true`、failed 0 件が記録され、`bun run check` が成功する。
- [x] 8.5 8.1〜8.4 の後に `bun run check`、`bash scripts/test-clean-env.sh check test install`、`openspec validate speed-up-test-loop --strict` を 1 回ずつ、`bun run test:all` を 3 回実行し、結果を `evidence/final-gates.md` に追記する (以前の記録は残す)。検証: すべて exit 0 で、`test:all` の 3 回が fail 0・同じ件数・1.1 の基準値以上であることが `evidence/final-gates.md` に記録されている。

## 9. 全件実行で失敗するテストの待機条件

待つグループ: 8

- [x] 9.1 `packages/spirits/test/test-loop.test.ts` の `a group stop signal reaches a grandchild whose parent already exited` で、`await waitForFile(started);` の直後に `await waitForFile(grandPidFile);` を加える。アサーションは変えない。検証: `cd packages/spirits && bun test test/test-loop.test.ts -t 'grandchild whose parent already exited'` が 10 回成功する。
- [x] 9.2 `packages/spirits/test/child-entry.test.ts` の `中断は進行中のホスト関数に伝わる` で、`waiter` が呼ばれて abort の listener を登録した時点で解決する Promise を作り、`controller.abort()` の前の 60 ms の待ちをその待機に置き換える。アサーションと製品コードは変えない。検証: `cd packages/spirits && bun test test/child-entry.test.ts -t '中断は進行中のホスト関数に伝わる'` が 10 回成功する。
- [x] 9.3 9.1 と 9.2 の後に `bun run check`、`openspec validate speed-up-test-loop --strict` を 1 回ずつ、`bash scripts/test-clean-env.sh test` を 3 回実行し、結果を `evidence/final-gates.md` に追記する (以前の記録は残す)。検証: すべて exit 0 で、3 回とも fail 0・同じ件数・1.1 の基準値以上であることが `evidence/final-gates.md` に記録されている。
