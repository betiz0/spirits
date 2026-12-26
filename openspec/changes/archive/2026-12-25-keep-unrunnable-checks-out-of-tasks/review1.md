## Collection Log

- OpenSpec: `2.4.1`
- change: `keep-unrunnable-checks-out-of-tasks`
- Review: Phase 1（前回レポートの指定なし）
- schemaName: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- changeRoot: `openspec/changes/keep-unrunnable-checks-out-of-tasks`
- `skip_specs` / `retire_capabilities`: ともに未設定
- `openspec/config.yaml`: rules あり。4 成果物の `openspec instructions` を取得済み。
- `openspec status`: proposal、specs、design、tasks はすべて done。実装タスクは 0/6。
- `openspec list --json`: アクティブな変更は本件のみ。競合なし。
- 規約正本: `docs/architecture/convention-registry.md`

読み取り対象:

- change 配下の `.openspec.yaml`、`intent.md`、`intent.html`、`proposal.md`、`design.md`、`tasks.md`、delta spec 3 件。
- `openspec/specs/{opsx-intent,sprt-opsx-review-change,sprt-opsx-verify-deep}/spec.md`。存在しない現行 spec はなし。
- `openspec/config.yaml`、`openspec/failure-patterns.md`、規約正本。
- `packages/spirits/src/harness/bundled-skills/` の対象 SKILL.md 3 本、`packages/spirits/test/bundled-skills.test.ts`。
- `packages/spirits/src/constants.ts` の関連箇所。

既存実装の検索:

- 範囲: `packages/spirits/src`、`packages/spirits/test`、`openspec/failure-patterns.md`
- 検索語: `Workflow work`、`Documents only`、`unrunnable`、`real system`、`reverification scope`、`incomplete task`、`Workflow follow-up`、`version:`、`rules.tasks` など。
- 同じ責務を持つ既存の判定規則と版固定テストを確認した。

更新順: `git log` に対象履歴がないため `ls -l` で確認。

`intent.md` → proposal → opsx-intent delta → review delta → verify-deep delta → design → tasks → `intent.html`

## validate Result

指摘なし。終了コード 0。

```text
Change 'keep-unrunnable-checks-out-of-tasks' is valid
```

ADDED 5 件、MODIFIED 6 件。現行要件名との衝突、既存シナリオ見出しの欠落なし。要件文は最長 496 字。

## Intent Comparison

| 比較対象 | 結果 |
|---|---|
| Original Request → Anchor 1〜7 | すべて追跡可能 |
| Original Request → In scope | すべて追跡可能 |
| Original Request → Completion Criteria | すべて追跡可能 |
| intent.md → proposal の変更項目 5 件 | すべて追跡可能 |
| Out of scope | proposal に抵触なし。tasks の検証コマンドに逸脱あり（R-5） |

- needs decision: なし
- Next candidates: なし
- Lines: 22 / 60 行。上限以内。

## Seams

None

既存スキルの本文、既存テスト、既存設定の変更のみ。新しいモジュール境界、公開型、拡張点、外部依存、ホストソース変更はない。

## Findings

### [R-1] Blocker | B4, B5, B6, E3

- Target: `specs/sprt-opsx-verify-deep/spec.md` — 「実行不能な確認だけが残るタスクの WARNING 化」「タスクの完了確認」「機械的な停止条件」
- Problem: 新しい WARNING の対象が、既存の CRITICAL 規則にも該当し、今回解消するはずの FAIL が残る。
- Evidence:
  - 「a〜c を 1 つでも満たさなければ CRITICAL」
  - 「明記の無い未完了のタスクは CRITICAL のままとする」
  - 「未完了のチェックボックスが残っている」→「CRITICAL」
- Compared with: 同じ delta の「実行不能な確認だけのタスクは停止条件の例外」、intent.md Anchor 5。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 通常の完了済みタスクと既存の `Workflow work` を無条件の CRITICAL 規則から外し、a〜c を満たす残確認を WARNING とする優先関係を要件文と既存シナリオ本文に明記する。既存シナリオ名は維持する（rule 1）。

具体例として、タスク 2.2 が未チェックで、Podman を実行できない証拠が揃っていても、本文に `deep verify` や `archive` の明記はない。現状の delta では WARNING と CRITICAL の両方が成立する。

### [R-2] Blocker | B4, B5, E3

- Target: `specs/sprt-opsx-verify-deep/spec.md:9–19` — 3.1・2.2 の WARNING シナリオ
- Problem: どちらの具体例も、WARNING に必要な条件 b の証拠を満たしていない。
- Evidence:
  - 3.1: 「今回の run のコマンドと結果にその観測が無い」
  - 2.2: 「タスクの文言が別環境での実行を待つことを示している」
- Compared with: 同要件の「今回の run のコマンドと結果、または後の工程を待つというタスクの文言」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 両シナリオの GIVEN を、今回の run のコマンドと結果によって実行不能が確認できた条件に直す。未実施や別環境待ちの記載だけでは WARNING にしない（rule 1）。

観測していないことは、観測できないことの証拠ではない。実行可能な確認まで WARNING に落とせるため Blocker とした。

### [R-3] Major | B5, E3

- Target: `specs/sprt-opsx-verify-deep/spec.md` — 「実行不能な確認の移動の推奨」
- Problem: 再検証時の WARNING 分類と、既存の再検証対象外の指摘を集計しない規則との関係が不明確。
- Evidence: 「再検証モードでも同じ基準で判定」「同じ WARNING として報告される」
- Compared with: `openspec/specs/sprt-opsx-verify-deep/spec.md:446–478`「再検証モードで判定に数える範囲」。未変更箇所の新しい WARNING は `Out of reverification scope` として集計対象外。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: a〜c による重要度の判定と再検証の集計範囲を区別し、前回指摘の再判定には同じ基準を適用しつつ、未変更箇所の新指摘には既存の集計範囲を適用すると明記する（rule 2）。

既存の再検証範囲を変更する依頼ではないため、集計対象を拡大する必要はない。

### [R-4] Major | B5, E3

- Target: `specs/opsx-intent/spec.md` — 「完了基準から実行不能な確認を除外する」
- Problem: レビュー側にある実行可能な確認の除外条件が意図側になく、同じ確認の扱いが一致しない。
- Evidence: 「別ホスト・新しいコンテナや VM・実ブラウザの用意」
- Compared with: `specs/sprt-opsx-review-change/spec.md` の「リポジトリのコマンドやスクリプトで apply の run から用意できるもの、成果物に実行できると書かれているものは当たらない」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 意図側の ADDED 要件にもレビュー側と同じ除外条件を記載する（rule 1）。

例えば、リポジトリのスクリプトで新しいコンテナを用意できる場合に、意図側だけが完了基準から除外することを防ぐ。

### [R-5] Major | D2, D5, E3

- Target: `tasks.md` — 4.1、4.2
- Problem: 4.1 は依頼にない第4の検証コマンドを要求し、4.2 はプロジェクト規則が要求する確認コマンドを明記していない。
- Evidence:
  - 4.1: `openspec instructions tasks --change keep-unrunnable-checks-out-of-tasks --json`
  - 4.2: 「型の名前・change 名・日付と他の行が変わらないことを確認する」
- Compared with: `intent.md` In scope の「検証は…の 3 つ」、`openspec/config.yaml` の tasks 規則。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 4.1 と 4.2 を指定箇所の編集結果の確認と、許可済みの `openspec validate keep-unrunnable-checks-out-of-tasks --strict` を組み合わせた完了条件に直し、追加コマンドを除く（rule 1）。

strict 単独では変更行の内容までは保証できないため、編集結果の確認も残す。

### [R-6] Major | C1, C5, E3

- Target: `design.md` — D1、Risks / Trade-offs
- Problem: 深い検証の判定方法を、レビューと同じ文面だけの判定として選択している。
- Evidence: 「レビュー D2 と深い検証の両方で、成果物の文面だけから apply の run 内で実行できるかを判定する」
- Compared with: D1 末尾の「実行できない事実の立証は深い検証側で今回の run のコマンドと結果」、深い検証 delta の条件 b。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 文面だけで判定するのはレビュー D2 とし、深い検証は条件 a〜c、特に b の証拠に従うと D1 と Risks を統一する（rule 1）。

### [R-7] Major | A3

- Target: `proposal.md` — What Changes
- Problem: 既存の検証受理条件と停止条件を変更する項目に BREAKING 表示がない。
- Evidence: absent (searched: `proposal.md` の What Changes 全項目における `BREAKING`)
- Compared with: 現行の「タスクの完了確認」「機械的な停止条件」「モデルへの指示で実現するシナリオに自動テストを求めない」と対応する MODIFIED。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 既存の CRITICAL 判定と実機観測を伴う受理条件を変更する項目に **BREAKING** を明記する（rule 2）。

判定変更自体は Original Request で明示的に決定済みのため、利用者への再確認は不要。

### [R-8] Minor | C5, D3

- Target: `design.md` — Context、D5、`tasks.md` — 1.1
- Problem: 意図スキルにも既存の版固定アサーションがある前提になっている。
- Evidence: 「test/bundled-skills.test.ts が本文の規定と frontmatter の version を固定している」
- Compared with: `packages/spirits/test/bundled-skills.test.ts:324–345`。意図スキルの既存ケースは表示制御、本文、行数を確認するが、版は固定していない。レビューと深い検証の版固定は同ファイルの 428、594 行にある。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 意図スキルは既存ケースに `version: "1.2"` のアサーションを追加し、残る2本は既存の版固定を更新すると区別する（rule 2）。

### [R-9] Minor | B4, E3

- Target: レビュー・深い検証の delta — 実機観測を証拠に加える規定
- Problem: 実機観測を証拠に加えることが、任意と必須の両方で書かれている。
- Evidence: 「実機の観測はあれば証拠に加える。(SHALL)」「実機の観測を証拠に加えて」
- Compared with: `intent.md` Anchor 6「実機観測はあれば証拠に加えてよいが求めない」、両 delta の「加えてよい」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: レポート要件と両スキルの既存シナリオ本文を、観測結果の追加は任意、本文規定だけで受理する表現に統一する。シナリオ名は保持する（rule 1）。

## Findings Not Counted

なし。

## User Decisions

None

今回の指摘はすべて Original Request、既存仕様、プロジェクト規則から修正方向を決定できる。

## Viewpoint Check

指摘なしの観点:

| 分類 | 観点 |
|---|---|
| A. proposal | A1、A2、A4、A5、A6 |
| B. specs | B1、B2、B3、B7、B8、B9、B10、B11、B12、B13 |
| C. design | C2、C3、C4 |
| D. tasks | D1、D4、D6、D7 |
| E. Generation Path | E1、E2 |
| F. Abstraction and Duplication | F1、F2、F3、F4、F5、F6 |

補足:

- MODIFIED 6 件の現行要件名と既存シナリオ見出しはすべて保持されている。
- 新しい capability、REMOVED、RENAMED はない。
- 3 本のスキルに関連する規則を記載するのは、別々のスキル実行時に必要な指示であり、新しい共通実装を要求する重複ではない。
- 規約正本の依存方向、循環依存、ホスト境界、重複検査に抵触する計画はない。

## Summary

- Blocker: **2 件** — R-1、R-2
- Major: 5 件 — R-3、R-4、R-5、R-6、R-7
- Minor: 2 件 — R-8、R-9
- Findings Not Counted: 0 件
- needs decision: なし
- Seams: 0 件
- validate: 成功
- **Implementation start: NO**
- Unconfirmed items: 判定を変え得る未確認事項なし。実装前の読み取り専用レビューのため、実装テスト・実機観測は実行していない。

主な停止理由は、**実行不能な確認を WARNING にする新規則と既存の CRITICAL 規則が競合し、具体例も実行不能の証拠を満たしていないこと**。この2件は変更の目的そのものに関わる。

## Fix Instructions

```text
/opsx-update keep-unrunnable-checks-out-of-tasks

レビュー指摘のうち以下だけを変更成果物に反映する。記載のない変更は行わない。intent.md は変更しない。

## Fix artifacts

- [R-1] specs/sprt-opsx-verify-deep/spec.md: WARNING と CRITICAL の競合を解消する。通常の完了済みタスクと既存の Workflow work を無条件の CRITICAL 規則から外し、a〜c を満たす残確認は WARNING とする優先関係を要件文と既存シナリオ本文に明記する。既存シナリオ名は維持する（rule 1）。

- [R-2] specs/sprt-opsx-verify-deep/spec.md: 3.1 と 2.2 の WARNING シナリオの GIVEN を、今回の run のコマンドと結果で実行不能が確認できた条件に直す。未実施や別環境待ちの記載だけでは WARNING にしない（rule 1）。

- [R-3] specs/sprt-opsx-verify-deep/spec.md: a〜c による重要度判定と再検証の集計範囲を区別する。前回指摘の再判定には同じ基準を適用し、未変更箇所の新指摘には既存の再検証集計範囲を適用する（rule 2）。

- [R-4] specs/opsx-intent/spec.md: リポジトリのコマンドやスクリプトで apply の run から用意できる確認、成果物に実行可能と書かれた確認を除外対象にしないと明記する（rule 1）。

- [R-5] tasks.md 4.1、4.2: 追加の openspec instructions コマンドを除き、両タスクの完了条件を指定箇所の編集結果の確認と openspec validate keep-unrunnable-checks-out-of-tasks --strict の組み合わせにする。依頼の3コマンド以外を追加しない（rule 1）。

- [R-6] design.md D1、Risks: 成果物の文面だけで判定するのはレビュー D2 とし、深い検証は条件 a〜c、特に b の証拠によって判定すると統一する（rule 1）。

- [R-7] proposal.md What Changes: 既存の CRITICAL 判定と実機観測を伴う受理条件を変更する項目に **BREAKING** を明記する（rule 2）。

- [R-8] design.md Context、D5、tasks.md 1.1: 意図スキルは既存テストケースに version: "1.2" の固定を追加する。レビューと深い検証は既存の版固定を更新すると区別する（rule 2）。

- [R-9] レビュー・深い検証の delta: 実機観測の証拠への追加は任意、本文規定だけで受理するとレポート要件と既存シナリオ本文を統一する。既存シナリオ名は変更しない（rule 1）。

## When done

- 範囲の基準は intent.md とする。範囲外の項目は追加せず、次の候補として報告する。
- openspec validate keep-unrunnable-checks-out-of-tasks --strict を実行し、指摘ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
```