## Deep Verification Report: speed-up-test-loop

- Verification target: 2acaf2c80afbaaf48dc92a4b293654cf86359287..2acaf2c80afbaaf48dc92a4b293654cf86359287 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.Vlez5ioER3 bash scripts/test-clean-env.sh check test install tmux-verify`（test は `bun run test:all`、Bun 1.5.0）
- strict validation: `openspec validate speed-up-test-loop --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 成功 2753 / 失敗 0（並列 2751、統合 2）。別途 install 171/0、tmux-verify 185/0、check 成功 |
| convention check | 成功 10 / 失敗 0 |
| unverified | None |
| requirements | 意図どおり 6 / 7 |
| scenarios | 挙動確認 20 / 21、実質的な検証 20 / 21（実測・実行記録を含む） |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 1（Decision あり 1 / なし 0）、対価未達 0 |
| duplication | 新規 5 |
| tasks | チェック済み 27 / 27、達成 26 / 27（8.1 未達） |

CRITICAL 1、WARNING 5、SPEC 0。全件テストは通ったが、端末の Ctrl-C 相当の停止で入口より後まで生存する子孫を確認した。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | ローカル・CI・clean-env が共有するテスト起動モジュールとその型・関数 | boundary | `scripts/test-loop.ts:29–59,355–429` | Decision 1、2、3、4 | ARCH-SRC-DEV、ARCH-CYCLE | C-1 |

呼び出し元が共通の並列数検査・コマンド構築・終了判定を使う。外部パッケージ、製品層、ホストへの変更なし。実リポジトリで層・所属・解決・ホスト境界・循環・重複・複雑度の検査を通過。ARCH-DUP は dev ファイルを除くため、以下の重複は差分から別途確認した。

### Findings

#### CRITICAL
- **[C-1] 端末からの中断で親子関係が失われ、入口が生存中の子孫を残して終了する**
  - Location: `scripts/test-loop.ts:308–345,355–375`、`packages/spirits/test/test-loop.test.ts:244–248,300–304`、`openspec/changes/speed-up-test-loop/tasks.md:66`
  - Evidence: 隔離 HOME で `bun scripts/test-loop.ts --all` を独立したプロセスグループで起動し、約 5 ms 間隔で `/proc` の親と開始 tick を記録。起動 500 ms 後にグループへ SIGINT を送り、入口 PID 345584 が約 531 ms で 130 終了した直後、停止前の 345584 → 345588 → 345597 → 345716 の末尾 `tsc` は同じ開始 tick 51236575、PPid 70、状態 R だった。50 ms 後には消えた。別の 850 ms の試行でも `bun` が R で残った。入口だけに SIGTERM を送った 1 秒・3 秒の試行は 143、残存なし。グループ停止では入口が最初の走査をする前に中間の親も終了できる。以後、既知の PID の子だけを探しても親を失った未記録のプロセスは見つからない。さらに 5 秒後は再探索をやめ、12 秒後は生存中でも待機を打ち切る。既存の孫テストは入口終了後に最大 10 秒待つため、この順序違反を検出しない。
  - Unmet condition: Decision 4、タスク 8.1 と「入口を止めるとテストも止まる」が求めるのは、停止要求後にいずれ消えることではなく、入口の終了時に実行中のテスト子孫がゼロであること。
  - Fix target: Implementation
  - Recommendation: 規則 2。起動時から入口が孤児になった子孫を引き取れるようにし、停止時の親子関係だけに依存しない。入口配下の同一プロセスだけを追跡し、5 秒後の SIGKILL 以降も再探索・終了確認を続け、生存中に時間だけで抜けない。既存 2 ケースは入口終了直後に判定し、グループ中断で中間の親が先に消えるケースを加える。通常の片側失敗では他方を止めない。

#### WARNING
- **[W-1] 計測行の接頭辞が二重になる**
  - Location: `scripts/test-loop.ts:175–176`、`packages/spirits/test/managed-pi-integration.test.ts:173–178`
  - Evidence: 今回の全件出力は `[integration] [integration] compat items total: 933 ms`。入口とテストが同じラベルを付ける。
  - Fix target: Implementation
  - Recommendation: 規則 4。計測行から固定の接頭辞を外し、入口だけで付ける。
- **[W-2] 統合ファイル名を除外と単独実行で二重管理している**
  - Location: `scripts/test-loop.ts:21–22,97–101`
  - Evidence: 同じファイル名を別の文字列に記述。現状の起動引数は両モードとも正しい。
  - Fix target: Implementation
  - Recommendation: 規則 4。単独パスの basename から除外パターンを作る。
- **[W-3] 要求と待機に同じ ID を別々に書いている**
  - Location: `scripts/managed-pi-compat/run.ts:1816–1856,1934–1949,2065–2077,2127–2131`
  - Evidence: role、model、clear の 9 段で同じ ID を二度渡す。現状は一致しており、同ファイルの boundaryCommand は一度の指定で両方に渡している。
  - Fix target: Implementation
  - Recommendation: 規則 4。既存の boundaryCommand の組み立てを共用できる位置に移して各段から呼ぶ。
- **[W-4] 件数抽出を表示と結果で繰り返している**
  - Location: `scripts/test-loop.ts:216–220`
  - Evidence: 同じ出力に対し pass、fail、files の最終一致を各 2 回検索する。
  - Fix target: Implementation
  - Recommendation: 規則 4。各値を一度求めて結果と表示で共有する。
- **[W-5] 孫の停止テストの起動・観測手順が重複している**
  - Location: `packages/spirits/test/test-loop.test.ts:223–248,279–304`
  - Evidence: ラッパー生成、起動、開始待ち、停止、終了判定が二組あり、両方に同じ事後待機が入った。判定自体の修正は C-1 に含める。
  - Fix target: Implementation
  - Recommendation: 規則 4。異なる孫の振る舞いを残し、同じ起動・観測部分をテスト内で共用する。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: Anchor 1–3 は `package.json`、`tsconfig.scripts.json`、起動モジュール、テスト、TMPDIR 隔離と preload 後始末。`packages/spirits` を cwd にし、同じ bunfig の preload を読み、除外は並列側だけ。2 つのコマンドを生成してから両終了を待ち、片側の非ゼロ・シグナルを失敗にする。CPU 割当・範囲外拒否・下限版は純関数、実プロセスのテスト、`evidence/bun-1.4.0.md` で照合。停止のみ C-1。
- traceable: Anchor 4 は tar の `--utc`、Anchor 5 は `runner.ts` の成功・例外計測と `notRun` の区別、統合テストと `run.ts` の早期終了。`evidence/integration-breakdown.md` で既定 15 秒由来は 0、明示待ち約 76 秒。今回の fit gate は not-run でも 93 ms、項目計 933 ms、プロセス 4540 ms、項目外 3607 ms。公式記録は confirmed 46、not-run 3、failed 0。既存の期待値、タイムアウト値、互換判定の緩和なし。
- traceable: Anchor 6 は両 workflow、clean-env、手順書 8 件。各 workflow はルートで全件を 1 回実行。`evidence/baseline.md` は 2736 件・125.755 秒、`after.md` は UTC/JST で全件 16.990/17.020 秒、単独 4.517/4.518 秒。`interference.md` の既定 4 での反復と 3 seed、`final-gates.md` の最終 3 回を照合。今回の全件も 2753 件で基準以上、skip なし。
- next candidate / out of scope: 該当なし。別変更 `speed-up-check-and-build` の計画資料は対象実装に含めていない。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
パス指定がないため比較を省略。既存の verify1 は参照していない。

### Next Steps
- FAIL: C-1 だけを apply で修正し、このレポートを指定して再検証する。現時点では archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change speed-up-test-loop
深い検証の指摘のうち以下だけを修正する。以下にない修正・リファクタリング・テスト追加はしない。intent.md は変更しない。

## Fix implementation
- [C-1] `scripts/test-loop.ts:308–345,355–375`：停止時の PPid 走査より前に親が終了すると子孫を見失う。入口の起動時から孤児化したテスト子孫を引き取れるようにし、入口配下のプロセスの同一性を確認して追跡する。5 秒後の SIGKILL 以降も再探索・終了確認を続け、実行中の子孫を残したまま 12 秒で打ち切らない。SIGINT・SIGTERM・SIGHUP の 128 + 番号、通常の片側失敗では他方を待つ動作を保つ（規則 2、Decision 4）。`packages/spirits/test/test-loop.test.ts:244–248,300–304` は入口終了後に追加で待たず生存を判定する。回帰テストでは独立したプロセスグループで入口と子を起動し、孫が停止シグナルを無視する状態で入口の停止処理より先に中間の親が終了する順序を作り、グループ SIGINT で入口の exit 130 時点に孫が残らないことを検証する。修正前の失敗と修正後の成功を確認する。

## Not Fixing
- Next candidates: W-1, W-2, W-3, W-4, W-5

## When done
- `openspec validate speed-up-test-loop --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test install tmux-verify` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~