## Deep Verification Report: speed-up-test-loop

- Verification target: 2acaf2c80afbaaf48dc92a4b293654cf86359287..2acaf2c80afbaaf48dc92a4b293654cf86359287 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.4R2pxACze7 bash scripts/test-clean-env.sh check test install tmux-verify`（Bun 1.5.0、test は `bun run test:all`）
- strict validation: `openspec validate speed-up-test-loop --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: openspec/changes/speed-up-test-loop/d-verify1.md)

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 全件成功 2754 / 失敗 0（並列 2752、統合 2）。追加の単独検証は成功 1 / 失敗 2（C-1、C-2）。check 成功、install 171/0、tmux-verify 185/0 |
| convention check | 成功 10 / 失敗 0 |
| unverified | None |
| requirements | 意図どおり 6 / 7 |
| scenarios | 挙動確認 20 / 21、実質的な検証 21 / 21（前回からの実測と今回の停止順序の制御を含む） |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 1（Decision あり 1 / なし 0）、対価未達 0 |
| duplication | 新規 5（前回から継続） |
| tasks | チェック済み 27 / 30、達成 26 / 30（8.1 未達、9.1〜9.3 未完了） |

CRITICAL 3、WARNING 5、SPEC 0。前回も同じ HEAD の未コミット状態で、前回との差分だけは分離できない。前回の指摘箇所と対象ファイルを照合し、変更のない部分は前回の結論を引き継いだ。9.1〜9.3 は未完了タスクとして判定対象。前回の SPEC はなし。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | ローカル・CI・clean-env 共通のテスト起動モジュール | boundary | `scripts/test-loop.ts:29–59,367–444` | Decision 1–4 | ARCH-SRC-DEV、ARCH-CYCLE | C-1 |

設定検査・コマンド構築・終了判定を共用する。観測タイマーはモジュール内部の変更。製品層・ホスト・依存・規約の変更なし。ARCH-DUP は dev を除くため下記の重複は別途照合した。

### Findings

#### CRITICAL
- **[C-1] 未解消：観測の間に親を失った子孫を残して入口が終了する**
  - Location: `scripts/test-loop.ts:321–357,367–391`、`packages/spirits/test/test-loop.test.ts:312–375`、`openspec/changes/speed-up-test-loop/tasks.md:66`
  - Evidence: 12 秒の打ち切りはなくなり、既存 2 ケースは exit 直後に検査するようになった。しかし `trackProcesses` は 25 ms ごとの PPid 観測であり、孤児の引き取りはない。`stopEverything` は再走査より先に記録済みの親へシグナルを送り、記録済みの生存数が 0 なら再走査しない。追加テストは親を 50 ms 生かすので通常は観測が間に合う。隔離 HOME で `bun test test/test-loop.test.ts -t 'grandchild whose parent already exited'` の wrapper だけを `child.started` 出現直後に SIGSTOP で 110 ms 停止し、SIGCONT で再開して観測できない順序を作った。wrapper 402908 の子 402914 は Z、孫 402931 は同じグループで PPid 70、状態 S。テスト自身のグループ SIGINT に対する exit 130 は通過し、373 行の生存判定が expected false / received true で失敗。孫は失敗後も S で、検証側で対象を確認して停止した。通常の単独再実行は 1 pass。観測間隔を短くしてもこの順序は消えない。
  - Unmet condition: 「入口を止めるとテストも止まる」と Decision 4 が求める、観測前に孤児になったプロセスを含めて入口の終了時に実行中のテスト子孫がゼロという条件が成立しない。
  - Fix target: Implementation
  - Recommendation: 規則 2。Decision 4 と実装を、起動前から入口が孤児の引き取り先になる方式に置換する。引き取った子の回収を含め、再探索と生存確認を停止完了まで続ける。PID と開始時刻の照合、5 秒後の SIGKILL、128 + 番号、片側失敗時の他方の継続を保つ。回帰対象は初回観測前・観測間・停止処理中の親終了、停止中の新しい子孫、通常終了とシグナル無視、入口単独およびグループへの SIGINT・SIGTERM・SIGHUP。入口終了後の猶予なしで確認する。
- **[C-2] 9.1・9.2 未完了：開始前に PID を読む、または中断する**
  - Location: `openspec/changes/speed-up-test-loop/tasks.md:76–77`、`packages/spirits/test/test-loop.test.ts:328,335–338,364–367`、`packages/spirits/test/child-entry.test.ts:473–501`
  - Evidence: 親が書く `child.started` は孫自身の `grand.pid` 作成を保証しない。単独実行で停止順序を操作する前に 366 行が `ENOENT: ... /tmp/test-loop-grand-orphan-BV7F2e/grand.pid` で失敗（0 pass / 1 fail）。C-1 の生存判定には到達していない。中断テストも listener 登録を待たず 60 ms 後に abort するコードのまま。今回は全件で後者は成功したが、両タスクは未チェックで修正もない。
  - Unmet condition: Decision 7 の開始条件を、別プロセスの目印や経過時間ではなく対象自身の準備完了で判定していない。
  - Fix target: Implementation
  - Recommendation: 規則 2。9.1 の `waitForFile(grandPidFile)` と 9.2 の abort listener 登録後に解決する Promise を使い、既存の期待値を保つ。各テストを準備が先行しない順序で検証し、各 10 回実行する。
- **[C-3] 9.3 未完了：修正後の反復検証と記録がない**
  - Location: `openspec/changes/speed-up-test-loop/tasks.md:78`、`openspec/changes/speed-up-test-loop/evidence/final-gates.md:16–33`
  - Evidence: 記録は 8.5 の 2753 件で終わる。今回の 2754 件の全件成功 1 回は 9.1・9.2 修正後の 3 回ではない。コマンドは実行可能で、全件と strict が対象のため実行不能な残件の例外にも該当しない。
  - Unmet condition: 修正後に同一件数・失敗ゼロを 3 回確認した記録がない。
  - Fix target: Implementation
  - Recommendation: 規則 2。修正後に 9.3 指定の検査を実行し、各回の件数・失敗数・終了コードを既存記録の末尾に追記してから完了にする。反復対象は C-1・C-2 の回帰ケースを含む全件とする。

#### WARNING
- **[W-1] 未解消：計測行の接頭辞が二重**
  - Location: `scripts/test-loop.ts:175–176`、`packages/spirits/test/managed-pi-integration.test.ts:173–178`
  - Evidence: 今回も `[integration] [integration] compat items total: 1059 ms` と出力された。
  - Fix target: Implementation
  - Recommendation: 規則 4。入口だけで接頭辞を付ける。
- **[W-2] 未解消：統合ファイル名を二重管理**
  - Location: `scripts/test-loop.ts:21–22,97–101`
  - Evidence: 単独パスと除外パターンに同じファイル名が別々に残る。
  - Fix target: Implementation
  - Recommendation: 規則 4。単独パスの basename から除外パターンを作る。
- **[W-3] 未解消：要求と待機に同じ ID を重記**
  - Location: `scripts/managed-pi-compat/run.ts:1816–1856,1934–1949,2065–2077,2127–2131`
  - Evidence: role・model・clear の 9 段で要求と完了判定に同じ ID を別々に渡している。現在の値は一致する。
  - Fix target: Implementation
  - Recommendation: 規則 4。既存の `boundaryCommand` の組み立てを各段で共用する。
- **[W-4] 未解消：件数抽出を繰り返す**
  - Location: `scripts/test-loop.ts:216–220`
  - Evidence: pass・fail・files の各値を結果と表示で 2 回ずつ検索する。
  - Fix target: Implementation
  - Recommendation: 規則 4。各値を一度求めて両方に使う。
- **[W-5] 未解消：孫の停止テストの起動・観測が重複**
  - Location: `packages/spirits/test/test-loop.test.ts:223–248,279–304,342–375`
  - Evidence: 事後待機は解消したが、wrapper の作成、起動、準備待ち、停止、終了判定が別々に残る。
  - Fix target: Implementation
  - Recommendation: 規則 4。異なるシグナル動作を残して共通の起動・観測部分をテスト内で共有する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: Anchor 1–3 に入口、package scripts、tsconfig、並列数、停止処理と回帰テスト、TMPDIR 隔離、preload 後始末が対応。停止保証だけは C-1、反復安定性は C-2・C-3。既存の削除・skip・期待値緩和なし。今回の 2754 件は基準 2736 件以上。
- traceable: Anchor 4 に `tar --utc`、Anchor 5 に互換ランナーの成功・例外時の計測、未実行との区別、計測後の終了条件変更が対応。今回の項目合計 1059 ms、プロセス 4721 ms、項目外 3662 ms。Anchor 6 に CI・release・clean-env と手順書 8 件が対応。時刻帯別実測、下限版、公式モードは変更のない範囲の前回結論を継承。
- next candidate / out of scope: 該当なし。別変更 `speed-up-check-and-build` の計画資料は実装差分に含めない。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
verify1 のパス指定がないため省略。指定された `d-verify1.md` は前回の深い検証として比較した。

### Failure Patterns
観測間の親終了による子孫の追跡漏れ | propose, review, apply | 親子関係を観測する前に親が終了する順序を作り、入口の終了直後に未観測の子孫も残らないことを確かめる。 | C-1

### Next Steps
- FAIL: archive 不可。C-1〜C-3 を apply で修正し、本レポートを指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change speed-up-test-loop
深い検証の指摘のうち以下だけを修正する。以下にない修正・リファクタリング・テスト追加はしない。intent.md は変更しない。

## Fix implementation
- [C-1] `scripts/test-loop.ts:321–357,367–391`、`design.md` Decision 4：PPid の定期観測では、観測前に親を失った子孫を追えない。子の起動前から入口を孤児の引き取り先にし、引き取った子の回収を含め、SIGKILL 後も再探索と終了確認を続ける方式に置き換える。PID と開始時刻の照合、5 秒の猶予、128 + 番号、片側失敗時に他方を待つ挙動は維持する（規則 2）。`packages/spirits/test/test-loop.test.ts:196–375` で初回観測前・観測間・停止中の親終了、停止中の新しい子孫、通常終了とシグナル無視、入口単独・グループへの SIGINT・SIGTERM・SIGHUP を回帰対象にする。特に wrapper の観測を孫の生成前から親終了まで止めてグループ SIGINT を送り、exit 130 直後の孫生存が修正前は失敗、修正後は成功することを確認する。準備完了と親の終了を確認してから判定し、入口終了後の猶予は設けない。
- [C-2] `packages/spirits/test/test-loop.test.ts:364–367`、`packages/spirits/test/child-entry.test.ts:473–501`：9.1 は started の直後に grandPidFile も待ち、9.2 は waiter の abort listener 登録後に解決する Promise で abort 前の 60 ms を置き換える（規則 2）。孫の PID 作成と waiter 開始が遅れる順序で修正前の失敗と修正後の成功を確認し、既存のアサーションを変えず両ケースを各 10 回実行して tasks.md:76–77 を更新する。
- [C-3] `openspec/changes/speed-up-test-loop/tasks.md:78`：修正後に `bun run check`、`openspec validate speed-up-test-loop --strict`、隔離 HOME で `bash scripts/test-clean-env.sh test` を 3 回（check と strict は各 1 回）実行する。C-1・C-2 の回帰を含む各回が同一件数・2736 件以上・失敗 0・exit 0 であることを確認し、`evidence/final-gates.md:33` の後に結果を追記して 9.3 を完了する（規則 2）。

## Not Fixing
- Next candidates: W-1, W-2, W-3, W-4, W-5

## When done
- 上記の `openspec validate speed-up-test-loop --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test install tmux-verify` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~