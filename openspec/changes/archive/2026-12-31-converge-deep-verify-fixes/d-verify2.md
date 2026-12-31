## Deep Verification Report: converge-deep-verify-fixes

- Verification target: 1dab7056ba006bda8eb54a9f8ac730f93a477088..1dab7056ba006bda8eb54a9f8ac730f93a477088 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、`bash scripts/test-clean-env.sh check test`（隔離 HOME、Bun 1.5.0）
- strict validation: `openspec validate converge-deep-verify-fixes --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/converge-deep-verify-fixes/d-verify1.md`)

### Verdict
FAIL

前回の C-2 と S-1〜S-3 は解消。C-1 は前回と同じ実行経路で失敗が3件から4件に増え、W-1 は未解消。前回も未コミットのため、前回の検証対象と指摘位置を候補にし、それ以外の未変更箇所の結論のみ引き継いだ。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 直接実行 2736 成功 / 0 失敗、clean-env 2732 成功 / 4 失敗（各170ファイル）。単独では bundled-skills 43/43、child-entry 31/31 成功。パッケージ型検査と clean-env の check は成功 |
| convention check | 成功 10 / 失敗 0。全件内の architecture-conventions と complexity-ratchet で確認 |
| unverified | None |
| requirements | 意図どおり 3 / 3 |
| scenarios | 挙動確認 19 / 19、指示本文での実質検証 19 / 19（5＋5＋9）。実機生成の自動テスト件数ではない |
| out-of-spec changes | 挙動変更 0 / 非挙動 1（X-1） |
| seams | 追加 0（Decision あり 0 / なし 0）、効果未達 0 |
| duplication | 新規 0。指紋計算の重複を解消 |
| tasks | チェック済み 10 / 10。3.3 は直接実行で成功したが clean-env で失敗 |

### Seams
None

### Findings

#### CRITICAL
- **[C-1] 悪化：clean-env の全件実行で子プロセス関連4件が失敗**（既存障害の可能性あり）
  - Location: `packages/spirits/test/child-entry.test.ts:643,657,670,680`
  - Evidence: `HOME=/tmp/tmp.8C13bKis4y bash scripts/test-clean-env.sh check test` は exit 1。通常の親 Bun（643、今回追加で失敗）、managed の `set-bun`（657）、空文字指定時の親 Bun（670）は実行パスの代わりに「セル用の子プロセスを起動できなかった」「終了コード 不明」を返した。終了後の子の再作成（680）は最初の PID が `NaN`。同じ HOME で `bash scripts/test-clean-env.sh -- bun test ./packages/spirits/test/child-entry.test.ts` は全31件成功。前回と違い今回の出力には SIGABRT の明示がなく、原因の同一性は断定できない。
  - Unmet condition: 前回の確認条件である隔離 HOME・clean-env での全件失敗ゼロを満たさない。単独実行や直接実行の成功では、この失敗を取り消せない。
  - Fix target: Implementation
  - Recommendation: 既存4ケースを含む全件実行で子の起動失敗時の終了理由と資源使用状況を採取し、失敗を生む実行環境の条件を特定して復旧する。セル実装、テスト、期待値は変更しない（規則1）。
  - Needs confirmation: [needs confirmation] 原因の特定には失敗時の子の標準エラーとプロセス・メモリ制限の同時記録が必要。失敗自体は確認済み。

前回 **C-2 は解消**。`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:145,438,455-458` は未検証のみでも文を作り、B-1 の単一定義から生成時に change 名入りの全文を展開する。計算内の読み取りだけを許し、他の git 操作・archive・sync は禁止。前後一致時のみ記録する。`packages/spirits/test/bundled-skills.test.ts:975-987` は展開指示、例外の限定、ログ形式、コマンド再掲の禁止を確認しており、検査の弱体化なし。

#### WARNING
- **[W-1] 未解消：規則4との優先関係の明示がない**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:252,438`
  - Evidence: 回帰テストと、連続して未解消・悪化した場合の構造的な修正の具体的指示はある。Anchor 8、Decision 2 が求める規則4の例外という明示はない。前回の Not Fixing 対象で、挙動上の破綻は確認されていない。
  - Fix target: Implementation
  - Recommendation: 該当する2文に規則4の例外である旨だけを補い、Deciding Rules は変更しない（規則1）。

#### SPEC
今回の計上はなし。以下の場所は `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md`。

- **S-1 解消**（7,21–23行）：限定列挙の例外を当該 CRITICAL の検査に不足するテストの WARNING だけに限定し、同時に直すシナリオと一致した。
- **S-2 解消**（31,49–51行）：未検証時の指紋計算内の読み取りのみ許可し、前後一致時の先頭行は指紋だけ、後続にコマンド・結果とした。
- **S-3 解消**（55行）：計上対象、停止条件、原因統合を除く新指摘の欄と理由が明記され、基点がない場合も候補外に同じ優先順を適用する。SKILL.md:248–256 の計上と統合の指示に一致する。

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 仕様に関連しない空行** (reference: WARNING / reason: Out of reverification scope)
  - Location: `packages/spirits/src/repl/supervisor.ts:816`
  - Reason: 前回未コミットで差分基点がなく、前回指摘の対象位置外。`child.stderr?.resume()` の後の空行1行のみで、起動処理の変更や C-1 の原因ではない。今回の提出差分からこの空行だけを外す（規則1）。

### Unverified Items
None

### Intent Comparison
- traceable: `SKILL.md:7` と版の期待値2件は In scope、248–256行は Anchor 5・6、438行は2–4・7、457行は7・9、本文テストはタスク2.1に対応。Deciding Rules、出力の見出し・欄、依存と登録経路は不変。
- next candidate / out of scope: 挙動変更なし。X-1 は書式だけの差分。未追跡の `.bun/install/cache` は Bun のキャッシュで製品実装に含めていない。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
今回 verify1 のパスは渡されていないため比較を省略した。

### Failure Patterns
全件実行時だけの子プロセス起動失敗 | apply | 子プロセスを使う検査は単体成功で済ませず隔離環境の全件実行で終了理由と結果を確認する。 | C-1
必須コマンドと一律禁止の競合 | propose, review, apply | 貼付文の必須操作を禁止事項と突き合わせ、必要な読み取りだけを例外としコマンドは単一定義から展開する。 | C-2

### Next Steps
FAIL。archive 不可。C-1 の実行条件を確認してから、このレポートを指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change converge-deep-verify-fixes
深い検証の指摘のうち、以下だけを直す。下に無い修正・リファクタ・テストの追加をしない。intent.md を変えない。

## Fix implementation
- [C-1] `packages/spirits/test/child-entry.test.ts:643,657,670,680`: 隔離 HOME での clean-env 全件実行で4件失敗。既存4ケースを含む全件実行で失敗時の子の終了理由・標準エラーと資源使用状況を照合し、起動失敗を生む環境条件を特定して復旧する。セル実装・テスト・期待値は変えず、再現が続けばその結果を報告する（規則1）。
## Not Fixing
- Next candidates: W-1, X-1
## When done
- `openspec validate converge-deep-verify-fixes --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~