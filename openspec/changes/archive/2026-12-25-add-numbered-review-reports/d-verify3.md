## Deep Verification Report: add-numbered-review-reports

- Verification target: 2bffb50455e50e4ad8279e529339a2ddbbf47b61..2bffb50455e50e4ad8279e529339a2ddbbf47b61 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.Ez24AOsaTJ bash scripts/test-clean-env.sh`（check、test、install、tmux-verify）
- strict validation: `openspec validate add-numbered-review-reports --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/add-numbered-review-reports/d-verify1.md`)

### Verdict
PASS WITH WARNINGS

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2710 / failure 0、install 171/0、tmux-verify 185/0、bun run check 成功 |
| convention check | success 7 / failure 0（architecture-conventions.test.ts、全9規約） |
| unverified | None |
| requirements | as intended 9 / of 9（うち4件は指示本文で照合） |
| scenarios | behaviour confirmed 22 / of 40, tests substantive 22 / of 40。残る18件は指示本文を照合し、ユーザー指定で実機観測対象外。実測数に含めない。 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 0 (with Decision 0 / without 0), price unrealized 0 |
| duplication | new duplication 1（W-1） |
| tasks | completed 10 / of 10 |

### Seams
None

D1–D3 は既存の settle 処理と shared の排他作成を使う。D4–D9 は既存 skill の指示変更。新規の登録先、公開型、層、外部依存はない。規約正本は base と同一。テストの削除・緩和、規約検査の緩和はない。

### Findings

#### CRITICAL
なし。前回の3件は次のとおり解消。

- **[C-1] 解消（完了条件の変更）**。`openspec/changes/add-numbered-review-reports/tasks.md:22-27` は本文の規定と同梱テストの成功を条件とし、実機観測を必須としていない。今回のユーザー指示と一致する。`packages/spirits/test/bundled-skills.test.ts:534-565` を含む同ファイル39件が成功。前回未実施の観測を実施済みとは扱っていない。
- **[C-2] 解消**。`packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:66-73,142-145` は、前回 R-n がゼロでも基準と選定された全成果物を step 6 で読むよう明記した。前回以降に tasks.md だけが更新された例でも読み飛ばせない。steps 7–10 は前回指摘または選定成果物の確認に必要な場合に限る。
- **[C-3] 解消**。同 `SKILL.md:58,368-377,398-411` は、前回 Findings に加えて一部解消・未解消の R-n が参照する User Decisions の Q を利用できる。R-2 が Q-1 を参照する場合に質問と選択肢を保持でき、同じ ID と重大度で次回の判定にも残る。

#### WARNING
- **[W-1] 採番の最大値走査が verify と重複する（未解消、前回 Not Fixing）**
  - Location: `packages/spirits/src/harness/review/html.ts:488-497`、`packages/spirits/src/verify/report-name.ts:52-61`
  - Evidence: 両方がディレクトリの名前から数字を抽出し、整数の最大値に1を足す。D2 で意図的に限定した重複で、ARCH-SPIRITS-LAYER に反する兄弟層依存を避けている。ARCH-DUP の基数0の検査も成功した。
  - Fix target: Implementation
  - Recommendation: 現行の局所実装を維持し、番号の扱いを変更するときに両処理を照合する（rule 2）。

#### SPEC
なし。**[S-1] 解消**。`openspec/changes/add-numbered-review-reports/specs/sprt-opsx-review-change/spec.md:72-94` に2シナリオを追加し、proposal・design・tasks・specs 配下と前回 report の mtime を比較し、新しいものだけを選ぶこと、同じ分で順序不明または比較不能なら全計画成果物とすること、生成物の除外を明記した。同期後も D9 を参照せずに判断でき、`SKILL.md:69` と一致する。

#### SUGGESTION
なし。

### Findings Not Counted
- **[X-1] D5 に旧タスクの実機観測予定が残る** (reference: WARNING / reason: Out of reverification scope)
  - Location: `openspec/changes/add-numbered-review-reports/design.md:58`
  - Reason: 前回も未コミットで、前回指摘の修正対象は tasks.md、skill、delta であり、D5 自体の変更を特定できない。現行 tasks.md:27 は観測不要なので、次の文書整理時に「3.1 の実機観測で確かめる」を削除し、展開形式は未観測との事実だけを残す（rule 1）。

### Unverified Items
なし。環境による拒否はない。前回結果の受け取り5件、引き継ぎ5件、相切替5件、出力3件は今回指定の範囲で本文を確認した。実機の生成結果やホストの展開形式を同梱テストから推定していない。

### Intent Comparison
- traceable: Anchor 1・2・7 に保存処理・定数・引数解析・関連テストと設計文書、3–6 に前回結果の検査・相切替・再掲と同梱テスト、8 に新 capability が対応する。
- 前回も同じ HEAD 上の未コミット差分なので、指摘箇所以外は前回結論を引き継いだ。`packages/spirits/src/harness/review/html.ts:407-549` では正常終了した TUI の回答だけを保存し、名前なし・store・解決不能では書かない。最大番号の次を排他作成し、競合や作成失敗でも HTML 処理を続ける。`packages/spirits/test/harness-review-html.test.ts:704-985` を含む50件が成功。欠番、既存内容、リンク先、通知回数、作成失敗時の HTML 更新も確認した。
- next candidate / out of scope: 該当する挙動変更なし。
- Lines: 30 / 60 行。超過なし。

### Comparison with verify1
今回は verify1 の指定がないため省略した。指定された d-verify1 の5件を再判定し、CRITICAL 0、SPEC 0、WARNING 1。

### Failure Patterns
指定環境と代替実測の混同 | review, apply | 実測が完了条件にある場合は本文検査で代替せず指定環境での記録か明示的な条件変更を確認する。 | C-1
調査対象と必須読み取りの不一致 | propose, review, apply | 前回指摘が空でも選定された全成果物を読むことを対象選定と読み取り手順の双方で確認する。 | C-2
引き継ぎに必要な参照元の除外 | review, apply | 再掲に必要な質問と選択肢まで元の節から取得できることを確認する。 | C-3

### Next Steps
PASS WITH WARNINGS。archive 可能。W-1 は前回どおり修正対象外。

### Fix Instructions
修正必須項目およびユーザー判断が必要な項目はない。