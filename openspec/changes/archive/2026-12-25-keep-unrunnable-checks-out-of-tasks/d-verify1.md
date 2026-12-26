## Deep Verification Report: keep-unrunnable-checks-out-of-tasks

- Verification target: 7b7281a84c32e98d99856e66596f74758b293bfd..7b7281a84c32e98d99856e66596f74758b293bfd (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、`bun run check`（隔離 HOME）
- strict validation: `openspec validate keep-unrunnable-checks-out-of-tasks --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/keep-unrunnable-checks-out-of-tasks/verify1.md`
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、終了コード 0 |
| test | 成功 2710 / 失敗 0（169 ファイル、12265 assertions）。`bun run check` も終了コード 0 |
| convention check | 成功 9 / 失敗 0（全テスト内の SHALL 規約） |
| unverified | None |
| requirements | 意図どおり 6 / 11 |
| scenarios | 本文で挙動確認 33 / 40、モデルの判定結果を直接試すテスト 0 / 40。本文の固定テストと挙動試験を区別した |
| out-of-spec changes | 挙動変更 0 / 非変更 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未達 0 |
| duplication | 新規 1（C-1 の未完了タスク判定） |
| tasks | 完了 6 / 6 |

差分は `spec-driven` の 5 ADDED・6 MODIFIED。intent 2/2、review 7/8、deep 24/30。C-1 では 2.2・3.1、チェック有無と再検証、タスク完了確認・機械的停止条件の各例外の計 5 件、C-2 では design 同記の 1 件、S-1 ではレビュー 3.1 の 1 件を確認済みから除いた。明示依頼の例外、実行可能な検証、後工程、通常完了、Workflow work、a〜c 不成立、本文だけでの受理、集計・保存とその拒否時の経路は本文に対応する指示がある。実機でのモデル観測は元依頼の対象外で、行っていない。

`bundled-skills.test.ts` は配布対象の本文を使い、版と節内の規則を検査する。旧観測文の置換は D4、版更新は D5 に対応し、テスト削除・skip・規約緩和はない。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP は全テストで検査。依存・ホスト境界・実行時の入出力、並行処理、移行処理に変更なし。文章の重複は AST 検査の外なので別途照合した。

### Seams
None

### Findings

#### CRITICAL
- **[C-1] Workflow work の末尾が残確認を無条件に CRITICAL に戻す**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:300`、同 `:182–184,253,309–317`
  - Evidence: 実装と挙動を確認し、`command -v podman` が 1、残りが 2.2 の実測だけなら、Workflow work の明記はない。300 行は `Any other unfinished task stays CRITICAL as before.` と命じ、309 行は同じタスクを `neither CRITICAL nor unverified` とする。3.1 の観測手段がない場合も同じ。従来の一律判定と新判定の両方が残り、元依頼が防ぐはずの FAIL を指示し得る。delta の「タスクの完了確認」は明記がなく **かつ a〜c 不成立** の場合に限定済みで、既存不一致ではない。
  - Unmet condition: Workflow work 以外の未完了タスクはチェック状態によらず a〜c の判定を経てから CRITICAL を確定する必要がある。
  - Fix target: Implementation
  - Recommendation: 300 行の無条件の結論を `Unrunnable remaining checks` への参照に置き換え、Workflow work の節では除外対象だけを決める（rule 1）。

- **[C-2] 修正指示が同じ WARNING に必要な design の訂正を禁止する**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:424`、同 `:316,428`、`packages/spirits/test/bundled-skills.test.ts:801,820`
  - Evidence: 例えば実行不能な Podman 実測を tasks と design がともに必須とする場合、316 行は同じ WARNING で design も直すよう求める。424 行の `write only the move` に従うと貼り付ける指示には移動と確認状況しか書けず、428 行が記載外の修正を禁じるため design に必須条件が残る。テストは互いに矛盾する両文を個別に固定して通る。
  - Unmet condition: 同じ確認が design にも残る場合、単一の WARNING から生成した修正指示だけでその古い記述も訂正できなければならない。
  - Fix target: Implementation
  - Recommendation: 424 行で移動と確認状況に加え、該当時だけ同じ項目に design の訂正を含めると明記し、801 行の固定を合わせる。実行指示と intent 変更は禁止のままにする（rule 1）。

#### WARNING
None

#### SPEC
- **[S-1] 3.1 のレビュー例に文面から実行不能と判断できる前提がない**
  - Location: `openspec/changes/keep-unrunnable-checks-out-of-tasks/specs/sprt-opsx-review-change/spec.md:15–19`
  - Evidence: GIVEN は「実機観測 5 項目を求めている」だけ。リポジトリのスクリプトで 5 項目を観測可能と明記したタスクもこの GIVEN を満たす。その場合、同ファイル 7 行の除外規定と `sprt-opsx-review-change/SKILL.md:233` は実行可能、19 行は実行不能とする。観測を求めなくてよいことは、実行できない根拠にはならない。
  - Fix target: spec
  - Recommendation: 3.1 の GIVEN に、観測には人の操作が必要で、apply 内で用意できる手段も実行可能との記載もないことを加える。本文の判定条件は広げない（rule 1）。
  - Ruling: decided

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: 3 本の版 1.2 / 1.10 / 1.20 と既存テストの更新は Anchor 2、タスク 1.1〜3.1、D5。intent の両節は Anchor 4、D2 の文面判定・置換は Anchor 3、深い検証の例外・再判定・移動は Anchor 5、本文受理は Anchor 6。`openspec/config.yaml:52` と `openspec/failure-patterns.md:24` は In scope と 4.1・4.2 に一致し、型名・変更名・日付は不変。5.1 の 3 コマンドは今回すべて成功。Anchor 7 の既存シナリオ名の欠落なし、全要件本文は 500 字以内。
- next candidate / out of scope: なし。過去の change、保存処理、apply、判定の種類、テスト不能時の扱いに変更なし。
- Lines: 22 / 60、超過なし。

### Comparison with verify1
verify1 の 6/6、テスト結果、変更範囲、既存見出し維持には同意する。11/11・40/40 と archive 可には同意しない。C-1 は新設節と既存節、C-2 は判定と貼り付け先の制限を突き合わせて初めて分かる。S-1 は深い検証の例をレビュー側の文面判定の根拠にも使っており、GIVEN 単独では足りない。verify1 独自の指摘なし。

### Next Steps
FAIL: 以下のみ apply で修正し、今回のレポートを渡して再検証する。archive は見送る。

### Fix Instructions
~~~text
/skill:openspec-apply-change keep-unrunnable-checks-out-of-tasks
深い検証のうち以下だけを修正する。記載外の修正・リファクタリング・テスト追加をしない。intent.md は変更しない。

## Decisions
- [S-1] `openspec/changes/keep-unrunnable-checks-out-of-tasks/specs/sprt-opsx-review-change/spec.md:17`: 3.1 の GIVEN に、人の操作が必要で apply 内で用意できる手段も実行可能との記載もないことを明記する（rule 1）。
## Fix implementation
- [C-1] `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:300`: Workflow work 以外を一律 CRITICAL とせず、残る未完了タスクを Unrunnable remaining checks の判定へ渡す（rule 1）。
- [C-2] `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:424`: 移動と確認状況の記載に加え、該当時は同じ WARNING に design の古い記述の訂正も含める。確認実行と intent 変更は禁止のままとし、`packages/spirits/test/bundled-skills.test.ts:801` の固定を合わせる（rule 1）。
## When done
- `openspec validate keep-unrunnable-checks-out-of-tasks --strict`、`cd packages/spirits && bun test`、リポジトリルートで `bun run check` を実行し、項目ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~