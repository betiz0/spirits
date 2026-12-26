## Verification Report: keep-unrunnable-checks-out-of-tasks

### Summary
| Dimension    | Status           |
|--------------|------------------|
| Completeness | 6/6 tasks, 11 reqs (5 ADDED, 6 MODIFIED) |
| Correctness  | 11/11 reqs covered, 40/40 scenarios covered |
| Coherence    | D1〜D5 準拠 / パターン不一致 0件 |

### 完了確認の根拠
- `openspec status --change "keep-unrunnable-checks-out-of-tasks" --json`: `schemaName: spec-driven`、planning artifacts 4 件すべて `done`、`isComplete: true`。
- `openspec instructions apply --change "keep-unrunnable-checks-out-of-tasks" --json`: `taskTrackingConfigured: true`、`progress: 6/6 complete, 0 remaining`、`unavailableTrackingFiles` なし。
- `cd packages/spirits && bun test`: 2710 pass / 0 fail (12265 expect() calls)。
- `bun run check`: biome / `tsc -p tsconfig.scripts.json --noEmit` / `cd packages/spirits && bun run check` すべて終了コード 0。
- `openspec validate keep-unrunnable-checks-out-of-tasks --strict`: 終了コード 0。
- 実装差分は intent.md Anchor 2 / design.md D1 の 6 ファイルのみ: `openspec/config.yaml`、`openspec/failure-patterns.md`、`packages/spirits/src/harness/bundled-skills/{sprt-opsx-intent,sprt-opsx-review-change,sprt-opsx-verify-deep}/SKILL.md`、`packages/spirits/test/bundled-skills.test.ts`。

### Completeness / Task Completion
- 6 件すべて完了。各タスクの検証方法（`cd packages/spirits && bun test`、`bun run check`、`openspec validate ... --strict`、指定箇所の差分確認）が実行可能で、実測結果が一致する。
- 版固定 (`1.2` / `1.10` / `1.20`) と新規定のアサーションは `packages/spirits/test/bundled-skills.test.ts:323`, `:346`, `:413`, `:455`, `:499`, `:528`, `:633`, `:759`, `:801` に存在する。

### Completeness / Spec Coverage
- REMOVED / RENAMED 要件は 0 件。
- ADDED 5 件、MODIFIED 6 件のすべてについて本文規定を確認した。
  - `opsx-intent`: `完了基準から実行不能な確認を除外する` → `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md:52`, `:56`
  - `sprt-opsx-review-change`: `タスクの検証の実行可能性の判定`・`実行できない確認の指摘の扱い`・`モデルへの指示で実現するシナリオに自動テストを求めない` → `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:230`〜`:235`
  - `sprt-opsx-verify-deep`: `実行不能な確認だけが残るタスクの WARNING 化`・`実行不能な確認の移動の推奨` → `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:308`〜`:318`, `:181`〜`:183`, `:250`, `:424`
  - `sprt-opsx-verify-deep`: 既存 5 要件の MODIFIED → `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:142`, `:159`, `:180`, `:238`, `:357`
  - 設定・記録: `openspec/config.yaml:52`、`openspec/failure-patterns.md:24`

### Correctness / Requirement Implementation Mapping
- 11/11 要件が該当する SKILL.md 本文（モデルへの指示）に反映されており、意図と一致する。実機観測を求めない D4 に従い、本文規定と `packages/spirits/test/bundled-skills.test.ts` を証拠として受理した。

### Correctness / Scenario Coverage
- 40/40 シナリオが本文規定で満たされている。2.2 の `command -v podman` 終了コード 1 と 3.1 の実機観測 5 項目は `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:318` の例に、置換と `## Workflow follow-up` への移動は `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:234` に対応する。
- MODIFIED 6 要件の既存シナリオ見出しはすべて維持され、名称変更はない（main spec との照合で欠落 0 件）。要件文はいずれも 500 字以内（最大は `検証レポートの出力` の 497 字で design.md D3 の記載と一致）。

### Coherence / Design Adherence
- D1（レビューは文面のみ、深い検証は a〜c の証拠）、D2（`Documents only` WARNING と 1 つの推奨、strict・全テスト・`must` 規約の例外）、D3（500 字制限と矛盾箇所のみ MODIFIED）、D4（本文規定のみで受理）、D5（版引き上げと既存テストの版固定更新）すべて準拠。
- intent.md Anchor 1〜7、In and Out of Scope、Completion Criteria と差分の対象範囲が一致する。

### Coherence / Code Pattern Consistency
- 3 本の SKILL.md は既存の英文ルール形式と frontmatter 形式を維持。`packages/spirits/test/bundled-skills.test.ts` は既存の `section()` による文字列固定パターンに合わせ、新規テストファイルは作っていない。`openspec/config.yaml` は `rules.tasks` への 1 行追加、`openspec/failure-patterns.md` は 1 行の段階と回避文のみの変更で区切り形式を維持。

### Issues by Priority

1. **CRITICAL** (Must fix before archive): なし
2. **WARNING** (Should fix): なし
3. **SUGGESTION** (Nice to fix): なし

### Final Assessment
All checks passed. Ready for archive.
