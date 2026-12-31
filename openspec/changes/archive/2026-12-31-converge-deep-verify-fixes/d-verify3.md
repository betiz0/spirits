## Deep Verification Report: converge-deep-verify-fixes

- Verification target: 1dab7056ba006bda8eb54a9f8ac730f93a477088..1dab7056ba006bda8eb54a9f8ac730f93a477088 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.N0hZXQxudz bash scripts/test-clean-env.sh check test`（全件は `cd packages/spirits && bun test`、Bun 1.5.0）
- strict validation: `openspec validate converge-deep-verify-fixes --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: normal

### Verdict
FAIL

全件テストで2件失敗した。また、変更済みファイルで見つかった原因を未解消の CRITICAL に統合する指示が抜けている。CRITICAL 2件、WARNING 4件、SPEC 0件。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 成功 2734 / 失敗 2、170ファイル、exit 1。check は成功 |
| convention check | 成功 10 / 失敗 0。全件内の層・所属・境界・解決・循環・重複・複雑度を含む |
| unverified | None |
| requirements | 意図どおり 2 / 3 |
| scenarios | 挙動確認 19 / 19、指示本文による実質検証 19 / 19。原因統合の明記されたシナリオは未変更箇所のみで、要件全体との差は C-2 |
| out-of-spec changes | 挙動変更 0 / 非挙動 1 |
| seams | 追加 0（Decision あり 0 / なし 0）、効果未達 0 |
| duplication | 新規 2（原因統合とテスト除外） |
| tasks | チェック済み 10 / 10。3.3 の成功は今回再現せず |

### Seams
None

### Findings

#### CRITICAL
- **[C-1] 全件実行でセル用子プロセス関連の2件が失敗**（既存障害の可能性あり）
  - Location: `packages/spirits/test/child-entry.test.ts:670,680`
  - Evidence: 空文字の cell Bun 環境変数で親の `/usr/local/bin/bun` を期待したケースは「セル用の子プロセスを起動できなかった」「終了コード 1」。子の終了と再作成のケースは最初の PID が `NaN` で、終了確認まで到達しなかった。直前の通常起動と managed 起動は成功。`packages/spirits/src/repl/supervisor.ts:815` は標準エラーを読み流すため、今回の出力から子の診断内容は分からない。
  - Unmet condition: タスク3.3の全件失敗ゼロを満たさない。
  - Fix target: Implementation
  - Recommendation: 既存ケースと期待値を保ち、隔離 HOME の全件実行で失敗時の子の終了理由・標準エラーと同時刻の資源状況を外部から照合し、確認できた実行環境の問題を解消する。セル実装の変更は今回の対象外（規則1）。
  - Needs confirmation: [needs confirmation] 原因は未確定。終了コード1と PID 取得失敗が同一原因か、資源不足かは再実行の成功だけでは判断できない。
- **[C-2] 変更済みファイルの原因指摘が統合対象から漏れる**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:248,252,254,256`
  - Evidence: 248行は変更ファイルの新指摘を先に計上し、残る「Anything else」にだけ統合例外を置く。手順3・6も未変更箇所、手順4の例外も基点不明時の候補外に限定される。例えば修正したファイルに未解消 C-1 の原因となる分岐を新発見しても、通常の変更ファイルの指摘として別件にでき、C-1 の修正指示に原因が入らない。`openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:55` と `design.md:51` は場所を限定しない。
  - Unmet condition: 計上先の振り分けより先に、未解消 CRITICAL との因果関係に基づいて統合する規則がない。
  - Fix target: Implementation
  - Recommendation: Reverification Mode 冒頭に、変更有無・基点の有無を問わず原因を先に当該 CRITICAL に統合して数える規則を一度だけ置く。手順3・4・6はその規則を参照し、別原因の計上と停止条件は維持する（規則1、Anchor 6、Decision 3）。

#### WARNING
- **[W-1] 規則4に対する例外の明示がない**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:49,252,438`
  - Evidence: 回帰テストと構造的修正の具体的な指示はあるが、`design.md:47` と Anchor 8 が求める例外の明示がない。具体的指示が無視された事実までは確認していない。
  - Fix target: Implementation
  - Recommendation: 252・438行の該当指示に規則4の例外である旨を添え、Deciding Rules は変えない（規則1）。
- **[W-2] When done の本文検査が段落内の参照から始まる**
  - Location: `packages/spirits/test/bundled-skills.test.ts:84-89,975-977`
  - Evidence: `section` は最初の一致を使う。実際の見出し455行をメモリ上で除いても、438行の文中の `## When done` に一致し、展開指示が検査範囲に残った。既存検査の弱体化ではなく、今回追加した検査の範囲の問題。
  - Fix target: Implementation
  - Recommendation: 976行の開始文字列を改行で挟んだ `\n## When done\n` に限定する（規則4）。
- **[W-3] 回帰テストの除外条件を二重に管理している**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:252,438`
  - Evidence: 3除外と理由記載の条件を通常時と構造的修正時の両方で列挙している。現在は一致するが、片方だけ更新すると同じシナリオでテスト要否が変わる。
  - Fix target: Implementation
  - Recommendation: 252行では Fix Instructions の除外と理由記載の規則を一覧にも適用すると参照する（規則2、Decision 2）。
- **[W-4] 対象外のソースに空行が残っている**
  - Location: `packages/spirits/src/repl/supervisor.ts:816`
  - Evidence: 基点との差分は `child.stderr?.resume()` の後の空行1行のみ。要件・タスクとの対応はなく、動作には影響しない。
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
- traceable: `SKILL.md:7` と版期待値2件は In scope の1.22化、248–256行は Anchor 5・6、438行は2–4・7、457行は7、`bundled-skills.test.ts:947` 以降は4規則の本文確認に対応。指紋計算は145行から生成時に展開し、未検証だけでも貼付文を作る。Deciding Rules と出力の見出し・欄は不変。テスト削除、除外拡大、規約変更はない。
- next candidate / out of scope: 対応のない挙動変更なし。ソースの空行は W-4。`openspec/` の記録と `.bun/install/cache` は製品実装に含めていない。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
verify1 の指定がないため比較を省略した。

### Next Steps
FAIL。archive 不可。以下の2件だけを apply で扱い、今回のレポートを指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change converge-deep-verify-fixes
深い検証の指摘のうち、以下だけを直す。下に無い修正・リファクタ・テストの追加をしない。intent.md を変えない。

## Fix implementation
- [C-1] `packages/spirits/test/child-entry.test.ts:670,680`: 隔離 HOME の全件で子の終了コード1と PID 取得失敗を観測。既存ケースを含む全件実行時に子の終了理由・標準エラーと同時刻の資源状況を外部から照合し、確認できた実行環境の問題を解消する。セル実装・テスト・期待値は変更しない。原因を確認できなければ未確定と報告する（規則1）。
- [C-2] `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:248,252,254,256`: 変更済み箇所の原因統合が抜ける。冒頭に変更有無・基点の有無を問わず未解消 CRITICAL の原因を先に当該 CRITICAL に統合して数える規則を一度だけ置き、手順3・4・6から参照する。別原因の計上と機械的停止条件は維持する（規則1、Anchor 6）。
## Not Fixing
- Next candidates: W-1, W-2, W-3, W-4
## When done
- `openspec validate converge-deep-verify-fixes --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~