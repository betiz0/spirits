## Deep Verification Report: add-numbered-review-reports

- Verification target: 2bffb50455e50e4ad8279e529339a2ddbbf47b61..2bffb50455e50e4ad8279e529339a2ddbbf47b61 (uncommitted changes: yes)
- Test command: `HOME=/tmp/review-ver-og524S bash scripts/test-clean-env.sh`（check、bun test、install、tmux-verify）
- strict validation: `openspec validate add-numbered-review-reports --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/add-numbered-review-reports/d-verify1.md`)

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success（exit 0） |
| test | success 2710 / failure 0、install 171/0、tmux-verify 185/0、check 成功 |
| convention check | success 7 / failure 0（全9規約、単独でも再実行） |
| unverified | None（環境による拒否なし） |
| requirements | as intended 5 / of 9（モデル指示4件は実機の裏付けなし） |
| scenarios | behaviour confirmed 22 / of 40, tests substantive 22 / of 40 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 0 (with Decision 0 / without 0), price unrealized 0 |
| duplication | new duplication 1（前回 W-1） |
| tasks | completed 9 / of 10（チェック10/10、3.1 の実測は未完） |

### Seams
None

前回も同じ HEAD の未コミット検証のため、前回の対象と指摘位置を基準に再確認した。保存側は前回の結論を維持する。`packages/spirits/src/harness/review/html.ts:407-549` は既存の入力と終了イベントを使い、正常終了した TUI の回答だけを対象にする。名前なし・store・解決失敗では保存せず、対象確定後は排他作成の失敗にかかわらず HTML を処理する。`packages/spirits/test/harness-review-html.test.ts:704-985` は実ファイルで連番・既存内容・リンク先・通知・Markdown だけの作成失敗を確認する。新しい層、外部依存、規約や自動テストの緩和はない。ARCH-DUP の基数は0、ARCH-SPIRITS-LAYER の禁止する兄弟層参照もない。

### Findings

#### CRITICAL
- **[C-1] 未解消：実機観測を本文の文字列検査に置き換えている**
  - Location: `openspec/changes/add-numbered-review-reports/tasks.md:22-27`、`openspec/changes/add-numbered-review-reports/design.md:58`、`openspec/changes/add-numbered-review-reports/apply-summary.md:68,85`、`packages/spirits/test/bundled-skills.test.ts:534-565`
  - Evidence: 現在の3.1は「実機観測は必須としない」として完了している。しかし D5 は対象版ホストから届く入力形式を3.1で確認するとし、intent の完了条件は前回指定時の出力と指定なしの全面審査を求める。本文テストは指示が書かれていることを確認するだけで、保存テストも回答を既定の文字列で与える。apply-summary は5項目とも未実施と記録し、既存の `review.html:416` も展開形式を未確認としている。修正版を使った観測結果は確認できなかった。今回増えた時刻選定2件を含むモデル指示18シナリオは本文だけでは挙動確認に数えていない。
  - Unmet condition: 変更版の指示を対象版ホストで使ったとき、前回結果の受理・拒否、相の切替、未解消指摘の継続が実際の入力と出力で確認されていること。
  - Fix target: Implementation
  - Recommendation: 3.1 に実機確認を戻し、隔離した change で前回なし、有効な `@file` と指示、対象外・不在・非通常・読取不可、3回連続の未解消 Blocker、ホストから届いた `@file` の形式を記録する。review2・review3 の両節、同じ ID と判定を照合し、観測が済むまで未完にする。自動テスト追加では代替しない（rule 1、2）。

#### WARNING
- **[W-1] 未解消：最大値からの採番は D2 で許容した重複のまま**
  - Location: `packages/spirits/src/harness/review/html.ts:488-497`、`packages/spirits/src/verify/report-name.ts:52-61`
  - Evidence: 両方ともディレクトリの名前から数字を取り、整数の最大値に1を加える。D2 の範囲内で、今回新たな食い違いはない。
  - Fix target: Implementation
  - Recommendation: 現状の局所実装を維持し、採番規則の変更時に両系列を照合する（rule 2）。

#### SPEC
残件なし。

- 前回 S-1：解消。`openspec/changes/add-numbered-review-reports/specs/sprt-opsx-review-change/spec.md:86-94` の2シナリオが、前回より新しい proposal・design・tasks・specs 配下の選定、生成物除外、同じ分など順序不明時の全計画成果物への切替を定義した。同期後も D9 を参照せず判断できる。

#### SUGGESTION
なし。

前回の残りの CRITICAL の確認結果：
- C-2：解消。`packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:68-73` は前回 R-n が0件でも基準と選定成果物を step 6 で必ず読む。前回後に tasks だけが更新された例でも読み飛ばせない。
- C-3：解消。同 `SKILL.md:58,368-377,398-411` は未解消・一部解消の R-n が参照する Q に限り前回 User Decisions を利用できる。質問と選択肢を同じまま再掲する指示との矛盾はなくなった。

### Findings Not Counted
なし。

### Unverified Items
なし。環境に拒否された検査はない。実機観測の不足は前回 C-1 の未解消として扱った。

### Intent Comparison
- traceable: Anchor 1・2・7 は連番保存・HTML・引数解析と関連テスト、3–6 は前回入力・相切替・確認表・読取制限、8 は新 capability に対応する。3.1 の検証条件変更だけでは完了条件を満たさない点は C-1 に集約した。
- next candidate / out of scope: なし。HTML の UI、移行、他ステップの保存方式に変更なし。
- Lines: 30 / 60 行。超過なし。

### Comparison with verify1
今回は verify1 の指定がないため省略した。前回の深い検証の判定は引き継がず、今回の残件から判定した。

### Failure Patterns
指定環境と代替実測の混同 | review, apply | モデル指示の文字列検査と対象版での入出力の確認を分け、後者が済むまで観測タスクを閉じない。 | C-1
調査対象と必須読み取りの不一致 | propose, review, apply | 前回指摘が空でも変更成果物を読むことを対象選定と読み取り手順の両方で確かめる。 | C-2
引き継ぎに必要な参照元の除外 | review, apply | 再掲する各項目について元の本文を持つ節まで読み取りが許されているかを確認する。 | C-3

### Next Steps
FAIL。C-1 の観測を完了してから、このレポートを指定して再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change add-numbered-review-reports
深い検証の指摘のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加をせず、intent.md を変更しない。

## Fix implementation
- [C-1] `openspec/changes/add-numbered-review-reports/tasks.md:22-27`: 3.1 を未完に戻し、変更版 skill を読み込んだ対象版ホストと隔離した change で、前回なしの Phase 1、有効な @file と指示の Phase 2、対象外・不在・非通常・読取不可の各拒否、3回連続で未解消の Blocker、実際に届いた @file の形式を観測する。入力、review2 と review3 の Previous Findings・Findings の同じ ID と判定を含む結果を記録してから完了にする。実測できなければ未完で残す。本文検査で代替しない（rule 1、2）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate add-numbered-review-reports --strict` と隔離 HOME で `bash scripts/test-clean-env.sh` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~