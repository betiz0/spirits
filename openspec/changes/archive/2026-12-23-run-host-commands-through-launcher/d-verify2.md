## Deep Verification Report: run-host-commands-through-launcher

- Verification target: b38d4389d9e483c424746374675c11ccb56bc4e1..b38d4389d9e483c424746374675c11ccb56bc4e1 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.kj6ZeoJ1t2 bash scripts/test-clean-env.sh check test`（`bun run check`、`cd packages/spirits && bun test`）
- strict validation: `openspec validate run-host-commands-through-launcher --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/run-host-commands-through-launcher/d-verify1.md`)

### Verdict
PASS WITH WARNINGS

前回の修正対象 S-1、W-1、W-2 は解消。前回 `Not Fixing` の W-3 は未解消だが、実装の誤りではなく検査範囲の不足。archive 可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功（exit 0） |
| test | 成功 2619 / 失敗 0（169 ファイル、11715 assertions、check も exit 0） |
| convention check | 成功 9 / 失敗 0（規約 ID 単位） |
| unverified | None |
| requirements | 意図どおり 4 / 4 |
| scenarios | 動作確認 32 / 32、結果を検証するテスト・文書照合 30 / 32（再検証範囲外の前回結論を含む） |
| out-of-spec changes | 挙動変更あり 0 / なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、効果未達 0 |
| duplication | 新規重複 0 |
| tasks | 完了 11 / 11 |

前回も未コミットで修正前のツリーを単独で復元できないため、main との merge-base からの差分と未追跡成果物を読み、前回の対象・指摘箇所を再検証した。その他は前回の結論を引き継いだ。今回のテスト結果はログ代替ではなく実行結果。開始時と判定前の fingerprint はともに `0f5b367191cd24aec9467b8009ee08ef36b1b06aa3ac90a73ebec4ba218d013b`。

### Seams
None

D1・D2 は既存の host plan と options に `loadBundle` を通すだけで、新しい起動経路や依存方向を作っていない。未指定と false の両方が使われる。規約正本は基点と全文一致。`packages/spirits/test/architecture-conventions.test.ts:21–46` の実リポジトリ検査で、SHALL の ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP を検証した。例外・許可表・基数の変更なし。

### Findings

#### CRITICAL
None（前回も 0 件）

#### WARNING
- **[W-3] 未解消：ホスト非内包と追加拡張の同時利用を結果まで確認する検査がない**
  - Location: `openspec/changes/run-host-commands-through-launcher/specs/binary-distribution/spec.md:16–18,32–34`、`scripts/build-binaries.ts:176–210`、`packages/spirits/test/update-routing.test.ts:254–269`、`scripts/managed-pi-compat/run.ts:810–821`
  - Evidence: ビルドは host を外部指定して残存 import を検査するが、取り込み済みソースの有無は検査しない。通常起動のテストが確認するのは `-e` と bundle パスで、互換ランナーも host を直接起動するため、`spirits -- -e <拡張パス>` を経た両ツールの登録までは確認できない。前回から悪化なし。
  - Fix target: Implementation
  - Recommendation: 今回は追加検査を行わず、次の配布経路検査の更新時に、生成入力一覧で host 非内包を、起動役経由の既存の追加拡張観測で両ツールの登録を確認する（規則 1）。

前回の文書指摘の再判定（集計外の解消済み項目）:

- **[W-1] 解消**。`README.md:61,181`、`README.de-CH.md:61,177`、`README.zh.md:61,175`、`README.ja.md:61,175` の全 8 箇所で、既定値は通常の `spirits install <source>` のグローバル登録先に限定された。バックアップやローカル登録を否定せず、`spirits -- update ...` の bundle 付き起動と 7 語の bundle なし起動を区別している。
- **[W-2] 解消**。`docs/spirits-default-launch.md:21` は `-e <bundle> list` を prompt、`list -e <bundle>` をオプションエラーと区別。`docs/spirits-host-upgrade.md:335–339` は追加漏れで bundle が付き、削除漏れで通常入力から bundle が抜けると説明し、廃止済みコマンドが実行されるとはしていない。実測表に差分なし。

#### SPEC
未解消なし。**[S-1] 解消**。`openspec/changes/run-host-commands-through-launcher/specs/managed-pi/spec.md:25` と `openspec/changes/run-host-commands-through-launcher/specs/binary-distribution/spec.md:42` はともに「コマンド語を理由に」起動役が拒否することだけを禁じ、成功・失敗のどちらも host の終了コードを返すと明記した。既存見出しは維持。`packages/spirits/src/managed-pi/launch.ts:228–245` → `default-route.ts:213–223` → `packages/spirits/bin/startup.ts:51–54` は spawn の結果を返すので、失敗する `install` でも非ゼロを返せる。Anchor 4 と矛盾しない。

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: Anchor 1–3 とタスク 1.1–1.2 に対し `packages/spirits/bin/bootstrap.ts:111–148,319–331` は予約語を優先し、先頭が 7 語なら途中の `--` も含めて argv を複製する。`packages/spirits/test/update-routing.test.ts:201–269` は分類と実際に組み立てた spawn 配列、MCP の区切り、remove の exit 1、通常 4 形の bundle 維持を検査。差し替えたのは外部起動などで分類・配列生成ではない。
- Anchor 4、D2・D5 に対し既定経路の検証・導入・初回バックアップ・環境・cwd・stdio・エラー伝播は共通。`launch.ts:234` だけで拡張引数を切り替える。新たな並行処理・資源管理・データ移行なし。3.2 は `apply-summary.md` §3 の隔離 HOME での登録・一覧・削除・`.pi` 非作成の記録を確認し、1 回の指定どおり繰り返していない。
- Anchor 5、D3・D4、1.3–1.4 に対し `src/update/classify.ts`、`guards.ts`、`src/constants.ts`、`bin/bootstrap.ts` で旧拒否だけを削除し、update の案内は維持。`host.ts`、`layout.ts` は説明更新。拒否テストの置換は要求どおりで、検査の緩和なし。文書差分は 2.1–2.4 に対応し、`docs/spirits-design.md:411,419` も新分類と一致。managed-pi 12、binary-distribution 10、host-upgrade 10 シナリオのうち W-3 の 2 件はテスト数から除外した。
- next candidate 0 / out of scope 0。Lines: 30 行、上限 60 行以内。

### Comparison with verify1
今回は前回の深い検証レポートのみ指定されたため、通常の verify1 との比較は省略した。

### Failure Patterns
None

### Next Steps
PASS WITH WARNINGS: archive 可。前回指定の修正は完了している。W-3 は今回の修正対象に含めない。

### Fix Instructions
修正対象・ユーザー判断事項ともになし。