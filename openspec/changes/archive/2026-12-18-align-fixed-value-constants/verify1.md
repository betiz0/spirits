# Verification Report: align-fixed-value-constants

検証方式: spec-driven の 4 成果物 (proposal / delta specs / design / tasks) を全文読了後、全検査をこの run で再実行して証跡を得た (記憶や previous run の証跡は使わない)。

## Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 29/29 tasks done、3/3 ADDED 要件に実装対応 (REMOVED/RENAMED なし) |
| Correctness  | 3/3 要件マッピング確認、7/7 シナリオカバー (うち 2 つはこの run で実演検証) |
| Coherence    | design D1–D7 準拠、SUGGESTION 3 件、層・循環・重複の基準は不変 |

## Completeness

- **Task Completion**: `openspec instructions apply` が 29/29 complete / remaining 0、tasks.md の全チェックボックスが `[x]`。
- **Spec Coverage**: delta specs (`specs/fixed-value-constants/spec.md`) は ADDED 3 要件のみ、REMOVED/RENAMED なし。3 要件すべてに実装証跡あり:
  1. 「import できない複製は一致を検査する」→ `packages/spirits/test/fixed-value-contract.test.ts` (新規、3 test)。
  2. 「置き換えは外部から観測する値を変えない」→ 置き換えのみ差分 (diff 上の非コメント行で日本語文言の変更 0 行、`as any`/`@ts-ignore` 追加 0) + 下記テスト全 pass。
  3. 「寄せない対象を理由付きで公開する」→ `docs/architecture/fixed-value-constants.md` (新規)。

## Correctness

**Requirement Implementation Mapping** (3/3):

| 要件 | 実装証跡 |
|------|----------|
| 複製の一致検査 | `test/fixed-value-contract.test.ts:60-91` — install.sh / self-update-smoke.sh / spirits-release.yml から配布物名・タグ前置語を抽出し `RELEASE_ARTIFACT_NAME` / `RELEASE_TAG_PREFIX` と比較、読み取り専用、抽出 0 件は失敗 (`expectCopies`) |
| 値不変 | tasks の検索検査 34 項目をこの run で再実行し全 pass(下記)。`update-run.test.ts` / `update-routing.test.ts` は 1.5 基準と同じ期待値 (`/repos/betiz0/spirits/releases`、`spirits-linux-x64`、`spirits-v0.3.0`) で pass |
| 除外文書 | `docs/architecture/fixed-value-constants.md` — utf8 / radix / capture index / pi.on イベント名 / "error" 内訳 4 種 / stopReason / 内部状態語 / 字句 1 文字進行 / dev 既定アドレス / openspec 綴り 3 事実 / compat 固有語彙 / fixture を理由付きで列挙。「規約 ID を持たない」「汎用のリテラル検査は無い」「正本は変更しない」の 3 行あり |

**Scenario Coverage** (7/7、この run での実行証跡付き):

- Req1-S1 値が揃っている: contract test 3 pass。
- Req1-S2 写しがズレた: install.sh の `TAG_PREFIX` を一時 `spirits-x` に書き換えて実行 → exit 1、失敗メッセージが `scripts/install.sh: TAG_PREFIX="" drifted from RELEASE_TAG_PREFIX: actual ["spirits-x"], expected ["spirits-v"]` を出力 (ファイル・実値・定義の期待値をすべて報告)。復元後 sha256 一致・再実行 pass。
- Req1-S3 検査は写し側を変えない: 通常実行前後の 3 ファイル sha256 が一致。
- Req2-S1 更新の流れで同じ値: update-run / update-routing pass (偽 HTTP サーバ、期待パス・配布物名・タグは 1.5 基準と同一)。
- Req2-S2 型検査 0 件: `bun run check` exit 0 (biome + tsc scripts + tsc spirits)。
- Req3-S1 除外の一覧が読める: 上表の全カテゴリが文書に理由付きで存在。
- Req3-S2 除外を増やす: 4.11 で compat 語彙を同文書へ追記済み、`git diff --name-only docs/architecture/convention-registry.md` は空。

**この run で再実行した統合検査**:

- tasks 1.1–6.1 の検索検査 34/34 pass (`2147483647` は `repl/cell.ts:34` のみ、`"settings.json"`・`"spirits-v"`・`"spirits-linux-x64"` は src/scripts 内で `constants.ts` の定義のみ、`"spirits_verify_report_save"` は fixture 1 件のみ、`.outcome ==="` / `.source === "extension"` / 数値リテラル群は 0 件、repl 配下に `constants.ts` の import なし)。
- 対象テスト 67 pass / 0 fail (fixed-value-contract、theme-assets-contract、update-run、update-routing、config、architecture-conventions)。
- `bash scripts/test-clean-env.sh check test`: **2408 pass / 0 fail** (161 files、clean env)。
- `bash scripts/install.test.sh`: 132 pass / 0 fail。
- `openspec validate align-fixed-value-constants --strict`: exit 0。

## Coherence

**Design Adherence** (D1–D7 すべて準拠、逸脱なし):

- D1: 新定義は `constants.ts` のみ (L2311–2368、18 定数を単位・根拠コメント付きで追加)。src に新ファイルなし。
- D2: `repl/**` は `constants.ts` を import せず (rg 0 件)。`config.ts:57` が `./repl/cell.ts` から `MAX_TIMEOUT` を import、`minutes * MS_PER_MINUTE` 経由。repl 内の単位換算は `repl/protocol.ts:51` の `BYTES_PER_KIBI = 2 ** 10` に寄せ、`child-entry.ts:463` が読む。
- D3: `types/host.ts` に `InputSource` / `SlashCommandSource` alias (照合 3 行)、`constants.ts` の型注釈 4 行 (`AgentActivityOutcome` ×2・`InputSource`・`SlashCommandSource`)、`COMMAND_SOURCE_EXTENSION` 新設。`as any` / `@ts-ignore` の追加は差分に 0 件。
- D4: 多義語は非置換。`routing/resolve.ts:121` の `stopReason` リテラルは除外文書どおり残留。union-home の比較命名 (`rlm/spawn.ts` の `RLM_OUTCOME_*`、`repl/metrics.ts` の `CELL_OUTCOME_*`) は除外文書に明記済み。
- D5: 契約テストは新規 1 ファイル、照合 2 語、読み取り専用、抽出 0 件失敗、先頭コメントに 3 ファイルと行の形と `theme-assets-contract.test.ts` との責務差を列挙。
- D6: 除外文書は正本とは別ファイル、正本 diff 空、規約 ID なし。
- D7: 汎用リテラル検査は追加せず (`biome.json` / `package.json` / `tsconfig.scripts.json` 等は未変更)。

**Code Pattern Consistency**: 新規テストは `theme-assets-contract.test.ts` と同型 (findRepoRoot + readFileSync + captures)。文書は `docs/architecture/` 配置、定数命名は既存の SCREAMING_SNAKE 規則どおり。逸脱なし。

## Issues

### CRITICAL

なし。

### WARNING

なし。

### SUGGESTION

1. **proposal の Impact リストと差分フットプリントの微差**: proposal の「src 側の置換」は `commands/register.ts` を挙げるが同ファイルは未変更 (3.3 が `"model"`/`"role"`/`"thinking"` を除外と定めており、該当リテラル検査は 0 件で取りこぼしなし)。逆に unlisted の `repl/metrics.ts`・`repl/supervisor.ts`・`rlm/hostfn.ts`・`rlm/spawn.ts`・`commands/settings-store.ts`・compat 3 ファイルが変更されている (いずれも tasks 4.10/4.11 と除外文書に記録済みの union-home 命名・compat import 化)。proposal.md の Impact を実測に合わせて更新するか、archive 時にこの差を前提として読み替えること。
2. **task 1.1 の検査文の時間性**: 「`rg '^import' constants.ts` が 0 件のまま」は 1.2 の型注釈導入後、`import type { ... } from "./types/host.ts"` の 1 行により最終状態では 1 件 (型のみ辺で値の辺は増えず、`registry:cycles: []` の検査は pass)。design D1 の「import を持たない葉」は値レベルでは維持されているが、文面を再実行すると 1 になるため、design/context の記述に「型のみ import を除く」の注記があると次の読者に誤解させない。
3. **実装はまだ未コミット** (38 files modified + 2 untracked)。検証は作業ツリーの状態に対するもの。コミット時は `git add` を明示パスで行うこと。

## Final Assessment

No critical issues or warnings. 3 suggestion(s) to consider. Ready for archive (with noted improvements). 全適用可能検査 (Task Completion、Spec Coverage、Requirement Implementation Mapping、Scenario Coverage、Design Adherence、Code Pattern Consistency) をこの run で実行し、skipped なし。