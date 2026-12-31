## Deep Verification Report: converge-deep-verify-fixes

- Verification target: 1dab7056ba006bda8eb54a9f8ac730f93a477088..1dab7056ba006bda8eb54a9f8ac730f93a477088 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.ovd8vovQ8g bash scripts/test-clean-env.sh check test`（`cd packages/spirits && bun test`、Bun 1.5.0）
- strict validation: `openspec validate converge-deep-verify-fixes --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: openspec/changes/converge-deep-verify-fixes/d-verify3.md)

### Verdict
PASS WITH WARNINGS

前回の C-1、C-2 は解消。W-1～W-4 は未解消。前回も未コミットで差分の基点を復元できないため、全差分を読み、前回の対象と指摘箇所を候補にした。その他の未変更箇所は前回の結論を引き継ぎ、今回の実行結果と再判定から集計した。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 成功 2736 / 失敗 0（170ファイル）。check、tsc --noEmit とも成功 |
| convention check | 成功 10 / 失敗 0。全件内で ARCH-DUP、ARCH-COMPLEXITY を含む必須規約を検査 |
| unverified | None |
| requirements | 意図どおり 3 / 3 |
| scenarios | 挙動確認 19 / 19、指示本文による実質検証 19 / 19 |
| out-of-spec changes | 挙動変更 0 / 非挙動 1 |
| seams | 追加 0（Decision あり 0 / なし 0）、効果未達 0 |
| duplication | 新規 1（W-3） |
| tasks | 完了 10 / 10 |

### Seams
None

### Findings

#### CRITICAL
今回の計上はなし。

- **[C-1] 解消（今回の全件実行）**。`packages/spirits/test/child-entry.test.ts:670,680` の親 Bun 選択と子 PID の検査は期待値を変えずに通過。隔離 HOME で全件失敗ゼロを確認した。前回の終了コード 1 の原因や再発防止までは今回の成功から断定しない。
- **[C-2] 解消**。`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:248,252,254,256` は振り分け前に、ファイルの変更有無と基点の取得可否を問わず未解消 CRITICAL の原因を統合する。修正したファイルで原因を発見しても別件に分離されない。手順3・4・6は冒頭を参照し、別原因と機械的停止条件の扱いを維持している。

#### WARNING
- **[W-1] 未解消：規則4の例外である旨が明示されていない**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:49,252,438`
  - Evidence: 構造的修正と回帰テストの指示はあるが、Anchor 8 と Decision 2 が求める規則4との関係を明記していない。具体的な指示が無視された証拠はない。
  - Fix target: Implementation
  - Recommendation: 252・438行の各指示に規則4の例外と明記し、Deciding Rules は変えない（規則1）。
- **[W-2] 未解消：When done の検査が本文中の参照から始まる**
  - Location: `packages/spirits/test/bundled-skills.test.ts:84-89,976`
  - Evidence: `section` は `indexOf` の最初の一致を使う。メモリ上で455行の見出しを除いても438行の参照から展開指示までを抽出できる。見出しの欠落を検出できない。
  - Fix target: Implementation
  - Recommendation: 開始文字列を `\n## When done\n` にする（規則4）。
- **[W-3] 未解消：テスト除外条件の二重管理**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:252,438`
  - Evidence: 除外3種と理由を書く条件が両方に列挙されている。現在は一致するが、一方だけ更新すると通常時と再検証時で対象がずれる。
  - Fix target: Implementation
  - Recommendation: 252行は一覧にも Fix Instructions の除外・理由記載規則を適用するという参照にする（規則2、Decision 2）。
- **[W-4] 未解消：対象外ファイルに空行が残る**
  - Location: `packages/spirits/src/repl/supervisor.ts:816`
  - Evidence: `child.stderr?.resume()` 直後の空行追加だけが基点との差。要件との対応も実行時の影響もない。
  - Fix target: Implementation
  - Recommendation: この空行だけを提出差分から外す（規則1）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: 版1.22と期待値2件は In scope。`SKILL.md:438` の修正項目、関連 WARNING、除外は Anchor 2～4、同252行の連続未解消時の構造記述と入力・経路一覧は5、248～256行の原因統合は6、438・457行の未検証だけでも貼付文を作り、B-1のコマンドを展開して前後一致時だけ記録する指示は7に対応。Deciding Rules と見出し・欄は不変。`bundled-skills.test.ts:947` 以降の本文検査は全件内で成功。検査の削除・緩和、依存追加なし。
- next candidate / out of scope: 対応のない挙動変更なし。空行は W-4。OpenSpec の作業記録と Bun キャッシュは製品変更に含めていない。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
verify1 の指定がないため省略した。

### Failure Patterns
全件実行時だけの子プロセス起動失敗 | apply | 子プロセスを使う検査は隔離環境の全件実行で確認し、失敗時に終了理由を記録する。 | C-1
原因統合より先に行う計上先の振り分け | propose, review, apply | 変更有無や基点の取得可否で分ける前に未解消指摘への原因統合を適用する。 | C-2

### Next Steps
archive 可。前回の修正対象外だった実装上の WARNING 4件は残るが、今回の停止条件には該当しない。

### Fix Instructions
直す項目も利用者の判断が必要な項目もないため、貼付文は作成しない。