## Deep Verification Report: fix-deep-verify-report-window

- Verification target: 8d8f0c2e95f21942ccbb4ca3b983430183b6e770..8d8f0c2e95f21942ccbb4ca3b983430183b6e770 (uncommitted changes: yes)
- Test command: 隔離 HOME で `cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install`
- strict validation: `openspec validate fix-deep-verify-report-window --strict` (success、exit 0)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-deep-verify-report-window/d-verify3.md`)

### Verdict
BLOCKED

前回の修正指定 C-2 と W-5 は解消。修正対象外だった W-1〜W-3 は未解決。S-2 の仕様変更範囲が未決定のため archive 不可。実装の CRITICAL は残っていない。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 2684 成功 / 0 失敗（169 ファイル）。clean-env でも 2684 成功 / 0 失敗、check 成功、install 171 成功 / 0 失敗 |
| convention check | 7 成功 / 0 失敗（SHALL 9 規約） |
| unverified | None |
| requirements | 動作は意図どおり 3 / 3。旧要件の削除・置換あり。同期後の整合性は S-2 |
| scenarios | 挙動確認 24 / 24、期待全体の実質検査 19 / 24 |
| out-of-spec changes | 動作変更 0 / 動作変更なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未実現 0 |
| duplication | 新規重複 0 群（ARCH-DUP） |
| tasks | 完了 19 / 19 |
| findings | CRITICAL 0 / WARNING 4 / SPEC 1（要判断） |

### Seams
None

Decision 1〜5 は既存の共有走査、保存窓、イベント、枝記録、通知を利用。今回の修正は既存のイベント間でフラグの解除を移しただけで、新しい購読・公開型・依存方向・外部依存・ホスト変更はない。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP に検査や許可表の緩和なし。

### Findings
前回も同じ HEAD の未コミット状態で、前回の作業ツリーとの差分は厳密には取れない。HEAD との差分、未追跡成果物、前回の指摘位置と tasks 7.1〜7.2 を照合した。前回から変更を特定できない部分は前回の結論を継承した。以下 `src/` と `test/` は `packages/spirits/` 相対、計画文書は対象変更相対。

- **C-2 解消**。`src/verify/register.ts:1134–1159,1171–1177,1379` は明示保存成功を各 `agent_end` の応答候補に写し、`agent_settled` の中断・正常分岐の前で解除する。`808` 行で再試行中も自動保存を止める。`test/verify-report-register.test.ts:1517–1551` は途中版 1 本から明示保存後に error と成功の終端を settle なしで連続させ、合計 2 本を確認。中断確定後の別 run で同文が 3 本目になりツールが外れることも確認する。通常完了側は同 1488–1511。両方とも実行成功。
- **W-5 解消**。`design.md:33` と `tasks.md:11` から旧関数の条件が消え、保存歴にかかわらず未完了なら待機する説明になった。`src/verify/register.ts:794,1208,1289` と一致する。新設の検証文の問題は W-6。
- **W-1、W-2、W-3、S-2 未解決**。下記のとおり。悪化なし。

#### CRITICAL
なし。

#### WARNING
- **[W-1] 別ワークフローで解除した印が復元されないことを未検査**
  - Location: `test/verify-report-register.test.ts:245–269,2117–2216`、`src/verify/register.ts:469–483,578–604,670–672`
  - Evidence: 実装は最新の false で復元を止める。テストは離脱直後の無効化と true 単独からの復元までで、true の後に false がある枝を新 runtime に渡していない。
  - Fix target: Implementation
  - Recommendation: rule 4。既存の離脱ケースで false の追記を確認し、その枝で再起動してツールが戻らないことを検査する。
- **[W-2] 復元後の明示保存先と閉じる順序の検査が部分的**
  - Location: `test/verify-report-register.test.ts:143–149,1764–1834,1900–1940,2117–2216`
  - Evidence: 復元時の resolver は固定ディレクトリを返し、応答の自動保存を検査する。復元後の明示保存で渡す対象名や、終端表示・通知時点のツール有効状態を検査していない。
  - Fix target: Implementation
  - Recommendation: rule 4。既存の復元ケースで明示保存の対象名と次番号を、完了ケースで表示・通知時と最終イベント後のツール状態を比較する。
- **[W-3] 自動保存後のエラー検査が閉じた窓から始まらない**
  - Location: `test/verify-report-register.test.ts:2060–2081`
  - Evidence: `# The finished report` は完成見出しを含まず、`settleBoundary` 後に `agent_settled` もない。後続応答にも見出しがないため、誤って待機を開始してもファイル数は変わらない。
  - Fix target: Implementation
  - Recommendation: rule 1。完成見出し付き応答、完了境界、最終イベントを経てから、後続エラーで待機記録もファイルも増えないことを検査する。
- **[W-6] 追加した検証文が自身を検索対象に含めている**
  - Location: `tasks.md:34,41`
  - Evidence: 7.2 は `tasks.md` で旧関数名が 6.2 にだけ残るとするが、7.2 自身にも旧関数名と検索例があり、該当行は 34、41 の 2 行。設計と 2.1 の修正自体は完了している。
  - Fix target: Documents only
  - Recommendation: rule 4。7.2 の検証対象を「Decision 3 とタスク 2.1 に旧関数名がないこと」に限定する。

#### SPEC
- **[S-2] 同期対象外の自動保存規定と続きの保存条件が矛盾する**
  - Location: `intent.md:20`、`specs/verification-report-saving/spec.md:54,78–81`、`openspec/specs/verification-report-saving/spec.md:589,617–622,802–806`
  - Evidence: 中断または自動リトライ枯渇後、次の入力に「どの続きですか」と答えると、現行のシナリオは次番号への保存を要求し、delta は保存を禁止する。現行の「モデルの保存が成功した検証」全体での自動保存禁止も、草稿の明示保存後に別 run の完成版を保存する動作と合わない。strict は通るがこれらの要件は置換されない。Original Request は矛盾時の変更を許す一方、In scope は 3 要件に限定している。
  - Fix target: spec
  - Question: 3 要件の限定を、既存の自動保存規定の矛盾箇所に限って緩めますか。
  - Options: 1. 矛盾箇所だけ追加（推奨）: 利用者が範囲を変更した後、該当要件を MODIFIED に加え、続きの完成条件と明示保存の抑止・本数の単位を揃える。動作追加なし。2. Out of scope: 3 要件と現状の動作を維持するが、重複規定の矛盾と archive の障害は残る。
  - Ruling: needs user decision

#### SUGGESTION
なし。

### Findings Not Counted
なし（0 件）。

### Unverified Items
なし。過去の実行ログによる代替なし。

### Intent Comparison
- traceable: 開始・終了・離脱 9 件、待機・中断・空応答・完成判定 10 件、枝の復元・通知 5 件。`src/verify/register.ts:230–232,670–699,779–837,1134–1227` は Anchor 1〜5 に対応する。今回の抑止期間の修正は同じ run の再試行を重複保存せず、次の run の保存機会を残す。W-1〜W-3 に関係する 5 シナリオは部分検査。通知、同梱スキル、README、テストの期待変更は In scope と完了条件に対応し、不当な緩和なし。
- next candidate / out of scope: 対応のない動作変更なし。開始認識、ロール、既定検証、保存先、記録形式は変更なし。5.3 は `evidence/integration-window-evidence.json:2–47` の launcher、`--continue`、11 件の確認結果と `evidence/run-fdv.ts` を照合した。指定の一度限りの実機確認は再実行していない。
- Lines: 25 行 / 上限 60 行、超過なし。

### Comparison with verify1
verify1 の指定なしのため省略。指定の `d-verify3.md` は前回の深い検証として比較した。

### Failure Patterns
明示保存と自動保存の抑止期間のずれ | review, apply | 再試行で終端通知が複数回届いても確定まで抑止を維持し、確定後の別処理で同文を保存できることを確認する。 | C-2

### Next Steps
- BLOCKED: S-2 の回答を下記の貼り付け文の後に記す。範囲を広げる場合は利用者が先に範囲を更新する。修正後にこのレポートを指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change fix-deep-verify-report-window
深い検証のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加をせず、intent.md は変更しない。

## Fix documents
- [W-6] tasks.md:41: 7.2 自身が検索に掛かるため、検証対象を Decision 3 とタスク 2.1 に旧関数名が残らないことに限定する（rule 4）。
## Items needing a user decision
- [S-2] 3 要件の限定を緩めますか。1. 矛盾箇所だけ追加（推奨）: 利用者が範囲を変更後、現行の自動保存・本数・リトライ後の完成条件と抑止の単位だけを揃える。2. Out of scope: 3 要件と現状の動作を維持し、重複規定の矛盾と archive の障害を残す。
- この文章の後に回答があれば従い、未回答なら反映しない。
## Not Fixing
- W-1、W-2、W-3
## When done
- openspec validate fix-deep-verify-report-window --strict、cd packages/spirits && bun test、ルートで bash scripts/test-clean-env.sh check test install を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~