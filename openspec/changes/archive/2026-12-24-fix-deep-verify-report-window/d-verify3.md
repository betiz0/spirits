## Deep Verification Report: fix-deep-verify-report-window

- Verification target: 8d8f0c2e95f21942ccbb4ca3b983430183b6e770..8d8f0c2e95f21942ccbb4ca3b983430183b6e770 (uncommitted changes: yes)
- Test command: 隔離 HOME で `cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install`
- strict validation: `openspec validate fix-deep-verify-report-window --strict` (success、exit 0)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-deep-verify-report-window/d-verify2.md`)

### Verdict
FAIL / BLOCKED

前回の C-1、W-4、S-1 は解消。C-2 は単一の `agent_end` では直ったが、自動リトライ中に明示保存の抑止が切れる。W-1、W-2、W-3 の一部と S-2 も残る。archive 不可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 2683 成功 / 0 失敗（169 ファイル）。clean-env でも 2683 成功 / 0 失敗、check 成功、install 171 成功 / 0 失敗 |
| convention check | 7 成功 / 0 失敗（SHALL 9 規約） |
| unverified | None |
| requirements | 通常経路は意図どおり 3 / 3、旧要件の削除・置換を確認。複数終端の組合せは C-2 |
| scenarios | 通常経路の挙動確認 24 / 24、期待全体の実質検査 19 / 24 |
| out-of-spec changes | 動作変更 0 / 動作変更なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未実現 0 |
| duplication | 新規重複 0 群（ARCH-DUP） |
| tasks | チェック済み 17 / 17。6.3 の実装はあるが抑止期間が不足 |
| findings | CRITICAL 1 / WARNING 4 / SPEC 1（要判断） |

### Seams
None

Decision 1〜5 は既存の共有走査、窓、イベント、枝の記録、通知を使用。`sections` は既存の verify → shared 依存内。新たな公開型、購読、外部依存、ホスト変更なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の判定や許可表の緩和なし。

### Findings
前回も同じ HEAD の未コミット状態で、前回時点との厳密な差分は取れない。HEAD からの差分と未追跡成果物を確認し、前回対象・指摘位置と修正記録で特定できる範囲を再判定した。それ以外は前回の結論を継承。以下 `src/` と `test/` は `packages/spirits/` 相対、計画文書は対象変更相対。

- **C-1 解消**。`src/verify/register.ts:785–791,1185–1200,1273–1281` は保存歴を見ず、未完了なら保存判定の前に待機を開始する。`test/verify-report-register.test.ts:1691–1717,1761–1793,1829–1855` は初回草稿→中断→同画面・startup、および草稿→error→同画面で true 記録と次番号の内容を確認する。
- **C-2 一部解消・未解決**。`test/verify-report-register.test.ts:1488–1546` は同一終端での二重保存を防ぎ、中断確定後の別 run の同文を 1 本だけ保存する。確定前に再度終端が来る経路は下記。
- **W-1、W-2 未解決、W-3 一部解消・未解決**。W-3 の明示保存側は `test/verify-report-register.test.ts:2048–2065` で完成見出し、最終イベント、ツール解除、後続エラー時の記録なしを検査するようになった。
- **W-4 解消**。`src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:452–454` と `README.md:137` は開いたステップと失敗本文の例外、host 完了時のみの解除を明記。
- **S-1 解消**。`specs/verification-report-saving/spec.md:44` の WHEN は host 完了を要求し、error かつ aborted:false を除外。**S-2 未解決**。変更範囲の判断が残っている。

#### CRITICAL
- **[C-2] 同じ run の自動リトライ中に明示保存の抑止が切れる**
  - Location: `src/verify/register.ts:802–815,1132–1156,1168–1227,1349–1372`、`test/verify-report-register.test.ts:1488–1546`、`openspec/specs/verification-report-saving/spec.md:601–604,617,624–627`
  - Evidence: 待機中に完成本文 B をツールで保存し、その後の応答が再試行可能な error になる。最初の `agent_end` は `modelSaved: true` で書かないが、1151 行で既に false に戻す。Pi 1.10.0 の `@earendil-works/pi-coding-agent/dist/core/agent-session.js:979–980,1556–1578,1647–1652` は settle 前に `agent.continue()` を呼ぶ。`@earendil-works/pi-agent-core/dist/agent-loop.js:157,212` から再度 `agent_end` が届く。再試行が B を返すと、待機中で完成見出しがあり、ツール保存は `writtenBodies` に入っていないため次番号にも B を書く。初回の開いたステップなら再試行が保存先だけを返してもその文字列を書き得る。現行テストは両終端の間に必ず `agent_settled` を置くため、この差を検出しない。
  - Unmet condition: 明示保存済みの run の応答抑止は、最後の `agent_settled` までの全 `agent_end` で有効で、次の run にだけ持ち越さない必要がある。
  - Fix target: Implementation
  - Recommendation: rule 1。`modelSavedThisRun` の解除を `agent_end` から中断・正常の両方が通る `agent_settled` へ移す。既存の同文テストで明示保存後に error と再試行成功の `agent_end` を settle なしで連続させ、本数と後続 run の保存を確認する。

#### WARNING
- **[W-1] 別ワークフローで解除した印の非復元を未検査**
  - Location: `test/verify-report-register.test.ts:245–269,2075–2181`、`src/verify/register.ts:467–481,576–601,668–670`
  - Evidence: 実装は最新の false を優先する。離脱直後の無効化と true からの復元は検査するが、両記録のある枝を読み戻していない。
  - Fix target: Implementation
  - Recommendation: rule 4。既存の離脱ケースで false の追記と、同じ枝を使った新 runtime での非復元を確認する。
- **[W-2] 復元後の明示保存先と閉じる順序の検査が部分的**
  - Location: `test/verify-report-register.test.ts:143–149,1761–1793,1857–1899,2075–2181`
  - Evidence: 復元先の resolver は固定ディレクトリを返し、自動保存を検査する。復元したツールの対象名と、終端表示・通知時点でのツール有効状態は直接検査しない。
  - Fix target: Implementation
  - Recommendation: rule 4。既存の復元ケースで明示保存の解決対象名と次番号を、完了ケースで表示・通知時と最終イベント後の有効状態を比較する。
- **[W-3] 自動保存側の完了後エラー検査がまだ開いた状態から始まる**
  - Location: `test/verify-report-register.test.ts:2020–2037`
  - Evidence: `# The finished report` は完成見出しを含まず、`settleBoundary` だけで最終イベントを発火しない。エラーで印が立っても後続本文に完成見出しがないので本数だけの検査は通る。
  - Fix target: Implementation
  - Recommendation: rule 1。自動保存側も完成見出し、完了境界、最終イベントを経てから後続エラーで true 記録も追加ファイルもないことを確認する。
- **[W-5] 廃止した判定関数が設計とタスクに残る**
  - Location: `design.md:33`、`tasks.md:11,34`
  - Evidence: Decision 3 と 2.1 が `owesContinuation` の条件を説明する一方、6.2 と実装は関数を廃止している。
  - Fix target: Documents only
  - Recommendation: rule 2。Decision 3 と 2.1 の旧関数についての括弧書きを削除し、直前の「保存の有無にかかわらず未完了なら印を立てる」を残す。

#### SPEC
- **[S-2] 置換対象外の自動保存規定と続きの条件が矛盾する**
  - Location: `intent.md:20`、`specs/verification-report-saving/spec.md:54,78–81`、`openspec/specs/verification-report-saving/spec.md:589,617–622,802–806`
  - Evidence: 中断・リトライ枯渇後に次の run が単に本文を返すと保存する旧規定が残り、無関係な応答に保存と不保存の両方を要求する。「モデルの保存が成功した検証」全体での禁止も、草稿保存後の別 run に完成版を保存する条件と食い違う。strict 成功でもこれらは同期されない。intent は変更を 3 要件に限定している。
  - Fix target: spec
  - Question: 既存の自動保存規定の矛盾箇所だけを直せるよう、3 要件の限定を緩めますか。
  - Options: 1. 矛盾箇所だけ追加（推奨）: 利用者が範囲を変更後、現行の該当要件を MODIFIED に加え、応答の完成条件と明示保存の抑止・本数を数える単位を揃える。動作追加なし。2. Out of scope: 現行の 3 要件と実装範囲を維持するが、重複規定の矛盾と archive の障害が残る。
  - Ruling: needs user decision

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
なし。過去の suite-run.log による代替なし。

### Intent Comparison
- traceable: `register.ts` の待機・復元・完成判定・終了は Anchor 1〜5、通知、README、同梱スキルは In scope、テストは完了条件に対応。変更した期待値は旧 resume 否定と見出しなしの継続応答など、仕様変更で説明できる。規約・テストの不当な緩和なし。
- next candidate / out of scope: 対応のない動作変更なし。開始認識、既定検証、ロール、保存先、記録形式に変更なし。実機確認は既存の `evidence/integration-window-evidence.json:2–47` と実行手順を照合し、指定の launcher 経路を再実行していない。
- Lines: 25 行 / 上限 60 行、超過なし。
- 9 件の開始・閉じ・離脱、10 件の待機・中断・空応答・フェンス判定、5 件の枝記録・復元・通知を追跡。W-1〜W-3 の 5 シナリオは部分検査。C-2 は通常の単一終端とは別の組合せ。

### Comparison with verify1
verify1 の指定なしのため省略。指定の `d-verify2.md` は前回の深い検証として比較した。

### Failure Patterns
保存成功と処理完了の混同 | review, apply | 草稿の書き込みに成功しても中断・エラーで待機を開始し次回復元できることを確認する。 | C-1
明示保存と自動保存の抑止期間のずれ | review, apply | 同じ処理の複数の終端通知と次の処理を分けて明示保存済みの応答が重複しないことを確認する。 | C-2

### Next Steps
- FAIL: C-2 と W-5 を修正し、このレポートを指定して再検証する。
- BLOCKED: S-2 の回答を下記の貼り付け文の後に記す。範囲の変更は利用者の判断を待つ。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-deep-verify-report-window
深い検証のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加をせず、intent.md は変更しない。

## Fix implementation
- [C-2] packages/spirits/src/verify/register.ts:1149–1151,1168–1227: 明示保存済みの run で自動リトライの途中に抑止を解除しない。modelSavedThisRun の解除を agent_end から中断・正常双方の agent_settled に移す。test/verify-report-register.test.ts:1488–1546 で error と再試行成功の agent_end を settle なしで連続させ、同一 run は 1 本、別 run の保存は可能と検査する（rule 1）。
## Fix documents
- [W-5] design.md:33、tasks.md:11: 廃止した owesContinuation に関する括弧書きを削除し、保存歴にかかわらず未完了なら待機する説明を残す（rule 2）。
## Items needing a user decision
- [S-2] 3 要件の限定を緩めますか。1. 矛盾箇所だけ追加（推奨）: 利用者が範囲を変更後、現行仕様の自動保存・本数・リトライ後の完成条件と抑止の単位のみを揃える。2. Out of scope: 3 要件と実装範囲を維持し、重複規定の矛盾と archive の障害を残す。
- この文章の後に回答があれば従い、未回答なら反映しない。
## Not Fixing
- W-1、W-2、W-3
## When done
- openspec validate fix-deep-verify-report-window --strict、cd packages/spirits && bun test、ルートで bash scripts/test-clean-env.sh check test install を実行し、各項目の変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~