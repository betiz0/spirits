## Verification Report: add-complexity-ratchet

### Summary
| Dimension    | Status           |
|--------------|------------------|
| Completeness | 6/6 tasks, 5/5 ADDED reqs (0 MODIFIED, 0 REMOVED, 0 RENAMED) |
| Correctness  | 5/5 reqs covered, 13/13 scenarios covered |
| Coherence    | Followed (6/6 decisions, pattern consistent) |

検証コマンドと結果:
- `bun run check`: exit 0
- `cd packages/spirits && bun test`: 2735 pass / 0 fail (170 files)、うち `test/complexity-ratchet.test.ts` 8 pass
- `openspec validate add-complexity-ratchet --strict`: exit 0
- 直接計測 (`bunx biome lint --config-path=.../biome-complexity.json --max-diagnostics=none --colors=off packages/spirits/src`): exit 0、130 ファイル・59 warnings・最大 54、`noExcessiveCognitiveComplexity` 以外 0 件

### Issues by Priority

1. **CRITICAL** (Must fix before archive): なし

2. **WARNING** (Should fix): なし

3. **SUGGESTION** (Nice to fix): なし

### 確認内容

**Completeness**
- **Task Completion**: `progress` 6/6、`remaining: 0`。タスク 1.1〜3.2 すべて完了。
- **Spec Coverage**: `specs/architecture-conventions/spec.md` の ADDED 要件 5 件すべてに実装あり。REMOVED / RENAMED なし。

**Correctness**
- **Requirement Implementation Mapping**:
  - 認知的複雑度の ratchet: `packages/spirits/test/architecture/complexity.ts:66-104` (正本検証)、`:204-229` (3 値比較と報告)、`docs/architecture/convention-registry.md:85-87` (`{ "threshold": 15, "count": 59, "max": 54 }`)。
  - 値を上げる例外: `docs/architecture/convention-registry.md:169` に「1 回直しても収まらず、その理由を change の `design.md` に書いたときだけ」を記載。`complexity.ts` は設計書を機械検証していない。
  - 複雑度のみ計測: `packages/spirits/test/architecture/biome-complexity.json:1-17`、`complexity.ts:171-197`。ルート `biome.json` と `bun.lock` は無変更。
  - 全件テストへの組み込みと独立入口: `packages/spirits/test/complexity-ratchet.test.ts`、`complexity.ts:204`。`checkArchitectureConventions` (`packages/spirits/test/architecture/check.ts`) と既存フィクスチャ正本は無変更。
  - 2 フィクスチャによる検出能力検証: `packages/spirits/test/fixtures/architecture/complexity-above/packages/spirits/src/complex.ts` (1 件・最大 39)、`complexity-clean/packages/spirits/src/complex.ts` (0 件)。
- **Scenario Coverage**: 13/13。超過(件数/最大値)、下回、一致、不正正本、計測失敗、例外記載、他規則・整形非報告、設定・依存無変更、全件テスト、既存検査不変、両フィクスチャの挙動を `complexity-ratchet.test.ts:37-120` と実計測で確認。

**Coherence**
- **Design Adherence**: Decision 1〜6 すべて準拠。`extractBlocks(markdown, blockNames)` の公開と再利用 (`packages/spirits/test/architecture/registry.ts:45-55`)、`REGISTRY_BLOCKS` / `REPORTABLE_RULE_IDS` 不変、専用設定の `--config-path` 絶対パス・`--max-diagnostics=none`・既定 reporter、stderr のカテゴリ/`(max: 15)` 厳照合、超過と下回の独立判定、2 フィクスチャのみ。
- **Code Pattern Consistency**: 既存 `test/architecture/check.ts` と同じ `Violation` / `REGISTRY:` 接頭辞 / 構造失敗は ruleId なしの形、タブindent・`.ts` 拡張子付き import・erasable TypeScript・トップレベル import に整合。`biome check --error-on-warnings .`、`tsc` ともに通過。

### Final Assessment
All checks passed. Ready for archive.
