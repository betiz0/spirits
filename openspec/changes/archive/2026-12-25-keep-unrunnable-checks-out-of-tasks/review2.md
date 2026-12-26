## Collection Log

- 対象: `keep-unrunnable-checks-out-of-tasks`
- OpenSpec: `2.4.1`
- schemaName: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- `skip_specs` / `retire_capabilities`: ともに未設定
- `openspec/config.yaml`: rules あり
- 前回結果: `review1.md` を対象ディレクトリ内の読み取り可能な通常ファイルとして確認。Phase 2 を適用。
- `openspec status`、全4種の `instructions`、`validate --strict`、`list --json` を実行。計画成果物はすべて `done`。他の active change なし。
- 規約正本: `docs/architecture/convention-registry.md`。今回は規約変更がなく、再調査対象外。
- 読み取り対象:
  - `.openspec.yaml`、`openspec/config.yaml`
  - `intent.md`、`review1.md` の Findings
  - `proposal.md`、`design.md`、`tasks.md`
  - `opsx-intent`、`sprt-opsx-review-change`、`sprt-opsx-verify-deep` の各 delta と対応する現行 spec
  - `packages/spirits/test/bundled-skills.test.ts` の該当ケースと対象3スキルの版
- 存在しない現行 spec: なし
- 検索: 対象3スキルと既存テストで `version`、`sprt-opsx-intent` を確認。
- 更新順（`ls -l`）: `review1.md` 14:07 → delta 3本・`tasks.md` 14:19 → `proposal.md`・`design.md` 14:20。計画6ファイルすべてが確認対象。

## validate Result

no report

```text
Change 'keep-unrunnable-checks-out-of-tasks' is valid
```

終了コード: `0`

## Intent Comparison

- Original Request → intent.md: Anchor、In scope、Completion Criteria はすべて追跡可能。
- intent.md → proposal.md: 全変更項目が追跡可能。Out of scope との抵触なし。
- needs decision: なし
- Next candidates: なし
- Lines: 22 / 60 行。上限以内。

## Previous Findings

| ID | One-line summary | Confirmation |
|---|---|---|
| R-1 | WARNING と既存 CRITICAL 規則の競合 | 解消 |
| R-2 | 2.2・3.1 の実行不能を示す証拠不足 | 解消 |
| R-3 | 再検証時の重要度判定と集計範囲の混同 | 解消 |
| R-4 | 意図側の実行可能な確認の除外条件不足 | 解消 |
| R-5 | 4.1・4.2 の検証コマンドの不整合 | 解消 |
| R-6 | レビューと深い検証の証拠基準の混同 | 一部解消 |
| R-7 | BREAKING 表示の欠落 | 解消 |
| R-8 | 意図スキルの既存版固定に関する誤認 | 解消 |
| R-9 | 実機観測の証拠追加が任意と必須で混在 | 一部解消 |

**前回の Blocker 2件は両方とも解消。**

R-1 は通常の完了済みタスク、`Workflow work`、a〜c を満たす残確認の優先関係が明記された。R-2 は両シナリオの GIVEN に今回の run の実行結果が追加された。

## Seams

None

既存スキルの本文、版固定、設定の変更に限定され、新しい境界・抽象型・拡張点・外部依存はない。

## Findings

### [R-6] Major | C1, C5, E3

- Target: `design.md` — Risks / Trade-offs 第2項
- Problem: D1 は修正されたが、リスク軽減策では条件 b の証拠をコマンドと結果だけに限定している。
- Evidence: 「条件 b で今回の run のコマンドと結果による実行不能の立証を必須とし」
- Compared with: D1、`specs/sprt-opsx-verify-deep/spec.md` の「今回の run のコマンドと結果、または後の工程を待つというタスクの文言」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: Risks の条件 b も D1 と同じ二種類の証拠に統一する（rule 1）。

後工程待ちをタスクの文言だけで立証できる場合が、リスク軽減策から漏れている。判定基準自体は delta と D1 で確定しているため、実装開始を妨げない。

### [R-9] Minor | B4, E3

- Target: `design.md` — D4
- Problem: 両 delta は修正されたが、設計の選択肢には観測結果が存在する場合の証拠追加を必須と読める表現が残っている。
- Evidence: 「実機観測はあれば証拠に加えるが求めない」
- Compared with: `intent.md` Anchor 6、両 delta の「証拠に加えてよい」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: D4 も実機観測の証拠追加は任意であり、本文規定だけで受理する表現に統一する（rule 1）。

### [R-10] Minor | C5, E3

- Target: `design.md` — D3
- Problem: 修正後の「検証レポートの出力」の要件文字数が設計記載と一致しない。
- Evidence: 「496 字に収める」
- Compared with: `specs/sprt-opsx-verify-deep/spec.md` の該当要件文は実測497字。現行 spec は同じ計測方法で500字。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: D3 の文字数を実測の497字に合わせる（rule 2）。

500字制限には違反していない。

## Findings Not Counted

なし。

## User Decisions

None

## Viewpoint Check

Phase 2 の対象範囲で問題なし:

- A1〜A6
- B1〜B3、B5〜B13
- C2〜C4
- D1〜D7
- E1、E2
- F1〜F6（新規の継ぎ目・依存・規約変更なし。規約正本の全面再確認は対象外）

MODIFIED 6件の既存シナリオ見出しはすべて保持されている。ADDED 5件の同名衝突はなく、要件文もすべて500字以内。

## Summary

| 項目 | 結果 |
|---|---|
| Blocker | 0件 |
| Major | 1件（R-6） |
| Minor | 2件（R-9、R-10） |
| Findings Not Counted | 0件 |
| needs decision | 0件 |
| Seams | 0件 |
| strict validation | PASS |
| **Implementation start** | **YES** |

- Unconfirmed items: 今回の解消確認で判定を変え得る未確認事項なし。

前回9件のうち7件は解消、2件は一部解消。残件はいずれも `design.md` の記述調整であり、`/opsx-apply` を開始できる。

## Fix Instructions

```text
/opsx-update keep-unrunnable-checks-out-of-tasks

レビュー指摘のうち、以下だけを成果物に反映してください。記載のない変更は行わず、intent.md は変更しないでください。

## Fix artifacts

- [R-6] design.md Risks / Trade-offs 第2項: 条件 b の証拠をコマンドと結果だけに限定している。D1 と同じ「今回の run のコマンドと結果、または後の工程を待つというタスクの文言」に統一する（rule 1）。
- [R-9] design.md D4: 「実機観測はあれば証拠に加えるが求めない」を「実機観測はあれば証拠に加えてよいが求めない」に直し、証拠追加が任意であることを明確にする（rule 1）。
- [R-10] design.md D3: 「検証レポートの出力」の要件文字数を496字から実測の497字に修正する（rule 2）。

## When done

- スコープ基準は intent.md。基準から到達できない変更は追加せず、次の候補として報告する。
- openspec validate keep-unrunnable-checks-out-of-tasks --strict を実行し、項目ごとの変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
```