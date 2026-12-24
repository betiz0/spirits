## Deep Verification Report: fix-deep-verify-report-window

- Verification target: 8d8f0c2e95f21942ccbb4ca3b983430183b6e770..8d8f0c2e95f21942ccbb4ca3b983430183b6e770 (uncommitted changes: yes)
- Test command: 隔離 HOME で `cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh check test install`
- strict validation: `openspec validate fix-deep-verify-report-window --strict` (success、exit 0)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/fix-deep-verify-report-window/d-verify5.md`)

### Verdict
PASS WITH WARNINGS

前回の archive を止めた S-2 は選択肢 1 の反映で解消。前回の修正対象外だった W-1〜W-3 は未解決で、いずれもテストの不足。悪化なし。archive に進める。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功 |
| test | 2,684 成功 / 0 失敗（169 ファイル）。clean-env でも check 成功、テスト 2,684 成功 / 0 失敗、install 171 成功 / 0 失敗 |
| convention check | 7 成功 / 0 失敗（SHALL 9 規約） |
| unverified | None |
| requirements | 意図どおり 6 / 6（MODIFIED 5、ADDED 1。旧要件 1 は置換） |
| scenarios | 挙動確認 35 / 35、期待全体の実質検査 28 / 35 |
| out-of-spec changes | 動作変更 0 / 動作変更なし 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未実現 0 |
| duplication | 新規重複 0 群（ARCH-DUP） |
| tasks | 完了 19 / 19 |
| findings | CRITICAL 0 / WARNING 3 / SPEC 0 |

### Seams
None

Decision 1〜5 は既存の `sections`、保存の窓、イベント、セッション記録、通知を利用。公開型、購読、層間依存方向、外部依存、ホスト変更の追加なし。正本は `git show HEAD:docs/architecture/convention-registry.md` と一致。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は全件テストに含まれ、`bun test test/architecture-conventions.test.ts` でも確認した。

### Findings
前回も同じ HEAD の未コミット状態で、当時の作業ツリーそのものとの差分は取得できない。HEAD 差分、未追跡成果物、前回の指摘位置と引用を照合し、前回からの変更を特定できない部分は前回の結論を継承した。以下、`src/` と `test/` は `packages/spirits/` 相対、計画文書は対象変更相対。

**S-2 解消**。`intent.md:20` が矛盾する 3 要件の該当箇所を含め、`proposal.md` の Modified Capabilities と `design.md` の Decision 2 も同じ範囲になった。`specs/verification-report-saving/spec.md:107–133,135–146,148–172` を現行仕様の 588–627 行および 802–806 行、実装と照合した。

- 続きの「どの続きですか」は保存せず、失敗した保存本文は完成条件の対象外。中断後とリトライ枯渇後の次番号の条件はいずれも完成したレポートになった（`src/verify/register.ts:779–836`、`test/verify-report-register.test.ts:1342–1450,2001–2033`）。
- 明示保存の抑止は同じ run の再試行までで、別 run には及ばない。窓の重複判定は自動保存の本文だけを数える（`src/verify/register.ts:808–817,1153,1177,1379`、`test/verify-report-register.test.ts:1488–1592`）。
- MODIFIED 5 要件の既存シナリオ名を主仕様と比較し、欠落 0。元の 24 シナリオに自動保存 5、本数 2、host 判定 4 が加わった。元の実質検査 19 件に、新たな 11 件のうち 9 件を加算した。

#### CRITICAL
なし。

#### WARNING
- **[W-1] 未解決：別ワークフローへの移行で解除した印が再起動後に戻らないことは未検査**
  - Location: `test/verify-report-register.test.ts:245–269,2117–2216`、`src/verify/register.ts:469–483,578–604,670–672`
  - Evidence: 最新の false で復元を止める実装だが、離脱テストは直後の無効化まで。復元テストは true 一件の枝で、古い true と新しい false を同時に渡していない。
  - Fix target: Implementation
  - Recommendation: rule 4。離脱ケースで false の追記を確かめ、その枝で再起動して保存手段が戻らないことを検査する。
- **[W-2] 未解決：復元後の明示保存先と完了時の閉鎖順序は部分検査**
  - Location: `test/verify-report-register.test.ts:143–149,1764–1834,1900–1940,2117–2216`、`src/verify/register.ts:691–698,1218–1235`
  - Evidence: 復元テストは固定ディレクトリを返す resolver と応答の自動保存を使う。明示保存時の対象名や表示・通知時点のツール状態を識別できない。実装は対象を復元し、失敗の型の記録を待ってから閉じる。
  - Fix target: Implementation
  - Recommendation: rule 4。既存の復元ケースで明示保存先の対象名と次番号を、完了ケースで表示・通知時と最終イベント後のツール状態を検査する。
- **[W-3] 未解決：自動保存後のエラー検査が閉じた検証から始まっていない**
  - Location: `test/verify-report-register.test.ts:143–149,2060–2081`
  - Evidence: `# The finished report` に `### Verdict` がなく、`settleBoundary` は `agent_before_settle` しか送らない。後続応答にも完成見出しがないので、誤って待機していても本数は変わらない。
  - Fix target: Implementation
  - Recommendation: rule 1。完成見出し付き応答を自動保存し、完了境界と `agent_settled` を経てから、後続エラーで待機記録もファイルも増えないことを検査する。

#### SPEC
なし。前回の S-2 は解消し、追加判断は不要。

#### SUGGESTION
なし。

### Findings Not Counted
- **[X-1] ロード完了後の有効化シナリオが settle 後の有効状態を無条件に記述している** (reference: WARNING / reason: Out of reverification scope)
  - Location: `openspec/specs/verification-report-saving/spec.md:583–586`
  - Reason: 前回の指摘対象外で、今回の追加 3 要件にも含まれない主仕様のシナリオ。完成版を保存した深い検証では settle で無効になる。次回この規定を扱う際は、WHEN を完成版を保存せずに settle する例に限定する（rule 1）。
- **[X-2] 判定別の自動保存と自動リトライ同文抑止の直接検査が不足** (reference: WARNING / reason: Out of reverification scope)
  - Location: `specs/verification-report-saving/spec.md:115–118,143–146`、`test/verify-report-register.test.ts:835–855,1517–1555,1703`
  - Reason: 両シナリオは主仕様から変更なく、前回の指摘位置外。PASS の応答保存、FAIL の明示保存、明示保存後の再試行では、失敗判定の応答だけの保存や明示保存なしの同文重複判定を直接検査できない。既存の応答保存ケースで失敗判定の同文を明示保存なしで連続して渡し、本文と 1 本だけの保存を検査する（rule 4）。

### Unverified Items
なし。今回の実行結果を使用し、過去ログによる代替なし。

### Intent Comparison
- traceable: Anchor 1〜5 に、枝からの復元、完成条件、明示保存と自動保存の抑止単位、完了時の閉鎖を対応付けた。通知定数、同梱スキル、README、テスト期待値の変更は Decision 1〜5 とタスク 1〜7 に対応する。旧 reason 制限のテスト置換と完成見出しの追加は仕様変更に沿い、説明のない緩和はない。5.3 は `evidence/integration-window-evidence.json:2–47` と `evidence/run-fdv.ts` で起動役の `--continue`、11 項目の成立、修正指示後も 2 本であることを確認。一度限りの実機確認は再実行していない。
- next candidate / out of scope: 対応のない動作変更なし。開始認識、既定検証、ロール、保存先、記録形式に変更なし。
- Lines: 25 行 / 上限 60 行、超過なし。

### Comparison with verify1
指定がないため省略。`d-verify5.md` は前回の深い検証として比較した。

### Failure Patterns
None

### Next Steps
- PASS WITH WARNINGS: archive に進める。前回の判断待ちは解消し、必須の追加修正はない。

### Fix Instructions
修正指示・判断待ちともになし。W-1〜W-3 は引き続き修正対象外。