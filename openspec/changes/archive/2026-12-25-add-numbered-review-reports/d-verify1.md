## Deep Verification Report: add-numbered-review-reports

- Verification target: 2bffb50455e50e4ad8279e529339a2ddbbf47b61..2bffb50455e50e4ad8279e529339a2ddbbf47b61 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.yfCrXTfN9t bash scripts/test-clean-env.sh`（`bun run check`、`cd packages/spirits && bun test`、install、tmux-verify）
- strict validation: `openspec validate add-numbered-review-reports --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/add-numbered-review-reports/verify1.md`
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2710 / failure 0、install 171/0、tmux-verify 185/0、check 成功 |
| convention check | success 7 / failure 0（architecture-conventions.test.ts、全9規約を対象） |
| unverified | None（環境による拒否なし。未実施の計画作業は C-1） |
| requirements | as intended 5 / of 9（skill 4 件は実機裏付けなし） |
| scenarios | behaviour confirmed 22 / of 38, tests substantive 22 / of 38 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 0 (with Decision 0 / without 0), price unrealized 0 |
| duplication | new duplication 1（D2 で許容した局所採番） |
| tasks | completed 9 / of 10（チェックは10/10） |

### Seams
None

既存の `input` → `agent_end` → `agent_before_settle` → `agent_settled` に処理を追加した。`node:fs/promises` の readdir と既存の shared 層の排他作成を使い、新しい層・公開型・登録先・外部パッケージはない。D1–D3 の保存経路は `packages/spirits/src/harness/review/html.ts:407-549`。最終回答がない場合、異常終了、settle 前、非 TUI は保存しない。名前なし・store・CLI 不成立では通知だけ、解決成功時は Markdown の成否によらず HTML を処理する。排他作成は競合時も既存内容を変更しないが、同番号を別 run が確保した場合は保存失敗扱いで再採番しない。`harness-review-html.test.ts:704-985` は実ディレクトリで中断、非対話、引数、穴、リンク先不変、新規作成だけ拒否した場合の HTML 更新と通知を検査している。テスト・規約の緩和なし。ARCH-DUP の基数は 0、ARCH-SPIRITS-LAYER の兄弟層依存もない。

### Findings

#### CRITICAL
- **[C-1] タスク 3.1 の対象版ホストでの観測を行わず完了にしている**
  - Location: `openspec/changes/add-numbered-review-reports/tasks.md:22-33`、`openspec/changes/add-numbered-review-reports/apply-summary.md:68,85`
  - Evidence: 完了記録自身が観測5項目を未実施と明記している。`packages/spirits/test/bundled-skills.test.ts:534-565` は指示文の文字列検査で、`harness-review-html.test.ts:768-787` は既定の回答を保存する。どちらもホストから届く引数や生成された表、次回判定を観測しない。3.1 自身は archive・sync・deep verify 作業ではない。
  - Unmet condition: 前回なし・有効な前回指定・無効な指定・3回連続の未解消 Blocker・ホストの展開形式の全てについて対象版での実測記録が必要。
  - Fix target: Implementation
  - Recommendation: 3.1 を未完に戻し、変更版 skill を読み込んだ対象版ホストで隔離した change を使い、5項目の入力と観測結果を記録してから完了にする。対象外・不在・非通常・読取不可を区別し、review2 と review3 の両節と判定を残す。自動テストの追加では代替しない（rule 1）。
- **[C-2] Phase 2 で前回指摘と独立した変更成果物を読めない指示になっている**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:66-73,142-145`
  - Evidence: 69行は更新した計画成果物を独立の調査対象にする一方、72行は step 6 の読み取りを前回指摘確認に必要な場合だけに絞る。前回 Findings が空で、その後 `tasks.md` だけが更新された場合、確認すべき R-n はなく、後者に従うと変更本文を読まずに終了できる。strict だけでは新しいタスクと設計の不一致を拾えない。
  - Unmet condition: 前回の R-n の有無にかかわらず、D9 が選んだ全成果物の本文を審査すること。
  - Fix target: Implementation
  - Recommendation: Phase 2 の step 6 では範囲の基準と D9 で選んだ成果物を必ず読み、その他の資料と steps 7–10 は前回指摘または選定成果物の確認に必要な範囲に限ると明記する（rule 1）。
- **[C-3] 前回の Q の引き継ぎに必要な節の利用を禁止している**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:58,377,398,404-411`
  - Evidence: 58行は前回結果の利用を `## Findings` の項目だけに限定する。`needs decision` の Fix direction にあるのは Q 番号で、質問と選択肢は `## User Decisions` にしかない。未解消 R-2 が Q-1 を参照するとき、377行が求める同一の質問と選択肢を Findings だけから復元できない。
  - Unmet condition: 前回の対象 R-n に必要な Q の本文も引き継ぎに利用できること。
  - Fix target: Implementation
  - Recommendation: 確認対象の ID は前回 Findings だけから取り、未解消・一部解消の指摘が参照する Q に限り前回 User Decisions から質問と選択肢を引き継ぐよう58行を直す（rule 2、D7）。

#### WARNING
- **[W-1] 採番の最大値走査が verify と重複する**
  - Location: `packages/spirits/src/harness/review/html.ts:488-497`、`packages/spirits/src/verify/report-name.ts:52-61`
  - Evidence: どちらも名前から数字を取り、整数変換して最大値に1を加える。D2 が重複の範囲を明示し、保存処理は既存部品を利用している。両系列の挙動が実際に食い違う例は確認していない。
  - Fix target: Implementation
  - Recommendation: D2 どおり局所実装を維持し、採番規則を変更する際は両方の最大値処理を照合する（rule 2）。

#### SPEC
- **[S-1] Phase 2 の対象選択が同期対象外の D9 への参照だけで定義されている**
  - Location: `openspec/changes/add-numbered-review-reports/specs/sprt-opsx-review-change/spec.md:72-79`
  - Evidence: 「変更の成果物 (D9 の選び方)」だけでは、同期先の仕様から対象ファイル、比較対象時刻、順序不明時の扱いを決められない。`SKILL.md:69` はこれらを明示している。
  - Fix target: spec
  - Recommendation: D9 参照を、proposal・design・tasks・specs 配下のうち前回 report より mtime が新しいものに限定し、同時刻など比較不能なら全計画成果物とする規定に置き換える（rule 2）。
  - Ruling: decided

#### SUGGESTION
なし。

### Findings Not Counted
なし。

### Unverified Items
なし。環境が拒否した検査はない。モデル指示の16シナリオ（受け取り5、引き継ぎ5、相切替3、出力3）は本文だけで確認済みとは数えず、計画上の未完了を C-1 に計上した。

### Intent Comparison
- traceable: Anchor 1・2・7 に保存、定数、引数、HTML 関連テストと設計文書更新、3–6 に同梱 skill と本文検査、8 に新 capability が対応する。UI・上書き規則の変更、旧 HTML の移行、他ステップの連番化はない。
- next candidate / out of scope: なし。
- Lines: 30 / 60 行。超過なし。

### Comparison with verify1
実機観測不足の指摘に同意するが、3.1 の明示された完了条件が残るため WARNING ではなく C-1 とした。2巡だけでは3回目の Blocker 維持を確認できない。C-2、C-3 は節単位の要件対応だけでは見えない読み取り制限と出力義務の衝突。S-1 は同期後の仕様単独での判読性、W-1 は許容された重複も計測した差である。harness 22件の結論は一致した。

### Next Steps
FAIL。以下だけを apply で修正し、このレポートを前回指定して再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change add-numbered-review-reports
深い検証のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加をせず、intent.md を変更しない。

## Decisions
- [S-1] `openspec/changes/add-numbered-review-reports/specs/sprt-opsx-review-change/spec.md:72`: D9 の参照だけにせず、proposal.md・design.md・tasks.md・specs/ 配下のうち前回 report より mtime が新しいもの、同時刻など比較不能なら全計画成果物という選定規則を本文に書く（rule 2）。
## Fix implementation
- [C-2] `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:72`: 前回指摘がなくても範囲の基準と D9 選定成果物は必ず読み、その他の資料と steps 7–10 は前回指摘または選定成果物の確認に必要な範囲に限る（rule 1）。
- [C-3] `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:58`: 前回 Findings を確認対象の ID の出所とし、未解消・一部解消の指摘が参照する Q の質問と選択肢だけは前回 User Decisions から引き継げるようにする（rule 2）。
- [C-1] `openspec/changes/add-numbered-review-reports/tasks.md:27-33`: 3.1 を未完に戻し、変更版を読み込んだ対象版ホストで隔離した change を使い、前回なし、有効な @file と指示、対象外・不在・非通常・読取不可、review2 と review3 の両節と Blocker 判定、展開形式の実測を記録してから完了にする。未実測なら未完のまま残す（rule 1）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate add-numbered-review-reports --strict` と隔離 HOME で `bash scripts/test-clean-env.sh` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~