## Deep Verification Report: speed-up-test-loop

- Verification target: 2acaf2c80afbaaf48dc92a4b293654cf86359287..2acaf2c80afbaaf48dc92a4b293654cf86359287 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.iHP6bDZzln bash scripts/test-clean-env.sh check test install tmux-verify`（Bun 1.5.0）
- strict validation: `openspec validate speed-up-test-loop --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: openspec/changes/speed-up-test-loop/d-verify2.md)

### Verdict
PASS WITH WARNINGS

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 成功 2761 / 失敗 0（並列 2759、統合 2）。check 成功、install 171/0、tmux-verify 185/0、全体 exit 0 |
| convention check | 成功 10 / 失敗 0（全件に含む） |
| unverified | None |
| requirements | 意図どおり 7 / 7 |
| scenarios | 挙動確認 21 / 21、実質的な検証 21 / 21（変更のない部分は前回の実測を含む） |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 2（Decision あり 2 / なし 0）、対価未達 0 |
| duplication | 新規 5（前回から継続） |
| tasks | 完了 30 / 30 |

CRITICAL 0、WARNING 5、SPEC 0。前回も同じ HEAD の未コミット状態で、前回以降だけの差分は分離できない。ベースからの差分と未追跡ファイルを読み、前回の対象・指摘箇所を候補として再検証した。変更のない部分は前回結論を継承した。前回の SPEC はなし。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | ローカル、CI、clean-env の共通起動モジュール | boundary | `scripts/test-loop.ts:68–110,416–492` | Decision 1–4 | ARCH-SRC-DEV、ARCH-CYCLE | None |
| N-2 | Bun FFI から Linux libc の prctl・waitpid を呼ぶ境界 | external dependency | `scripts/test-loop.ts:14,26–30,324–366` | Decision 4 | None | X-1 |

N-1 は並列数・コマンド・終了判定を共用する。N-2 は観測前に孤児になった子孫の引き取りと回収に使う。Linux x86_64 glibc は既存の対象環境（`README.md:24`）。パッケージ追加、製品層への依存追加、規約の緩和はない。ARCH-DUP の対象外の dev ファイルは別途照合した。

### Findings

#### CRITICAL
None

前回の指摘の解消確認：

- **C-1 解消**。`scripts/test-loop.ts:347–365,384–406,416–439` で子の起動前に入口を孤児の引き取り先にし、停止時に入口配下を再探索する。PID と開始時刻を照合し、直接の子は Bun、引き取った子は waitpid で回収する。5 秒後は SIGKILL に切り替え、直接の子の終了後に再走査する。`packages/spirits/test/test-loop.test.ts:322–405` は孫の起動を許す前に入口を SIGSTOP し、親の終了を確認してグループ SIGINT、SIGCONT の順に送る。exit 130 直後の孫不在を含め今回成功（5186.92 ms）。同ファイル 206–320、407–572 の通常終了、無視、停止中の生成、入口単独・グループ宛ての 3 信号も成功した。別に隔離 HOME の `bash scripts/test-clean-env.sh -- bun scripts/test-loop.ts --all` へ起動約 1 秒後・3 秒後に SIGTERM を送った。どちらも exit 143、終了直後に `/proc` で追跡済みの PID と開始時刻が一致した子孫はそれぞれ 0/35、0/112。片側の異常終了だけでは他方を止めないテストも成功した。
- **C-2 解消**。`packages/spirits/test/test-loop.test.ts:386–390` で started に続いて grandPidFile を待ってから読む。`packages/spirits/test/child-entry.test.ts:473–507` で waiter が abort listener を登録した後に Promise を解決し、それを待って中断する。残る 60 ms は中断後で、開始条件には使わない。両テストが今回成功し、既存の生存・中断の期待値も維持された。
- **C-3 解消**。`openspec/changes/speed-up-test-loop/tasks.md:76–78` は 3 件とも完了。`evidence/final-gates.md:35–75` に 9.3 の反復結果が追記され、PID 照合後の最終 3 回も各 2761 件、失敗 0、exit 0。check・strict の成功記録があり、今回の独立実行の件数とも一致する。

#### WARNING
- **[W-1] 未解消：計測行の接頭辞が二重**
  - Location: `scripts/test-loop.ts:181–182`、`packages/spirits/test/managed-pi-integration.test.ts:173–178`
  - Evidence: 今回も `[integration] [integration] compat items total: 846 ms` と表示された。
  - Fix target: Implementation
  - Recommendation: 規則 4。接頭辞は入口だけで付ける。
- **[W-2] 未解消：統合ファイル名の二重管理**
  - Location: `scripts/test-loop.ts:22–23,99–108`
  - Evidence: 除外パターンと単独実行パスが同じファイル名を独立に持つ。現在の対象は一致している。
  - Fix target: Implementation
  - Recommendation: 規則 4。単独パスの basename から除外パターンを作る。
- **[W-3] 未解消：要求と待機で同じ ID を重記**
  - Location: `scripts/managed-pi-compat/run.ts:1816–1855,1934–1949,2065–2076`
  - Evidence: role・model・clear の 9 段で要求と完了判定に同じ ID を別々に渡す。現在の値は一致する。
  - Fix target: Implementation
  - Recommendation: 規則 4。各段で既存の `boundaryCommand` の組み立てを共用する。
- **[W-4] 未解消：件数抽出を繰り返す**
  - Location: `scripts/test-loop.ts:222–226`
  - Evidence: pass・fail・files を結果と表示でそれぞれ 2 回検索する。
  - Fix target: Implementation
  - Recommendation: 規則 4。各値を一度抽出して結果と表示で共用する。
- **[W-5] 未解消：停止テストの起動・観測が重複**
  - Location: `packages/spirits/test/test-loop.test.ts:233–258,289–314,357–399,439–469,534–568`
  - Evidence: 6 通りの信号検証は共用されたが、各ケースで wrapper の作成・起動と終了結果の取得を繰り返す。
  - Fix target: Implementation
  - Recommendation: 規則 4。ケース固有の準備・信号順序を残し、wrapper の起動と終了結果の取得をテスト内で共用する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 孤児の引き取りを禁止した環境でも起動が続く** (reference: WARNING / reason: Rare composition)
  - Location: `scripts/test-loop.ts:332–350,417–418`
  - Reason: libc の読み込み不能や `prctl` を拒否する特殊な実行制限では、設定成功を確認せずにテストを起動する。標準の Linux glibc 環境で今回の孤児回帰は成功し、当該制限は通常利用・指定シナリオにない。規則 3。Decision 4 の実行前提に `PR_SET_CHILD_SUBREAPER` を許可する環境と明記する。

### Unverified Items
None

### Intent Comparison
- traceable: Anchor 1–3 に `scripts/test-loop.ts`、package scripts、tsconfig、停止と開始待ちの回帰、TMPDIR 隔離、preload の後始末が対応する。全件 2761 件は基準 2736 件以上。既存テストの削除・skip・期待値緩和なし。
- traceable: Anchor 4 は `tar --utc`、Anchor 5 は互換ランナーの項目計測、実行しない項目との区別、計測後の終了条件変更。今回の項目合計 846 ms、プロセス 4442 ms、項目外 3596 ms。タイムアウト値の短縮なし。時刻帯別の測定、下限版と公式モードは前回結論を継承した。
- traceable: Anchor 6 に CI・release、clean-env、手順書 8 件が対応。両 workflow と clean-env は全件入口を使用する。
- next candidate / out of scope: 該当なし。別変更 `speed-up-check-and-build` の計画資料と OpenSpec の記録は実装差分に含めない。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
verify1 のパス指定がないため省略。`d-verify2.md` は前回の深い検証として比較した。

### Failure Patterns
観測間の親終了による子孫の追跡漏れ | propose, review, apply | 観測前に親を失う順序を再現し、引き取った子孫が入口の終了直後に残らないことを確認する。 | C-1
準備完了前の読み取りと中断 | review, apply | 経過時間や別プロセスの目印ではなく、対象自身の PID 公開やリスナー登録を待ってから操作する。 | C-2
修正後の反復検証と記録の欠落 | apply | 最終修正後に指定回数の全件検査を行い、各回の件数・失敗数・終了コードを記録してから完了にする。 | C-3

### Next Steps
- PASS WITH WARNINGS: archive 可。前回の CRITICAL 3 件は解消し、残る W-1〜W-5 は実装上の改善推奨に限られる。

### Fix Instructions
修正必須の項目、利用者判断、未検証の検査はないため、貼り付け用の修正指示は作成しない。