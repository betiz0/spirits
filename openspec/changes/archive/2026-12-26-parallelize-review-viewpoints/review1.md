## Collection Log

- OpenSpec: `2.4.1`
- Change: `parallelize-review-viewpoints`
- Schema: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- changeRoot: `openspec/changes/parallelize-review-viewpoints/`
- `skip_specs` / `retire_capabilities`: ともに未設定
- `openspec/config.yaml`: rules あり
- 前回レポート指定なし。Phase 1 の全面レビューを実施。
- `openspec status --change parallelize-review-viewpoints --json`: 全成果物 `done`。proposal → specs・design → tasks の依存関係を確認。
- `openspec instructions`: proposal、specs、design、tasks の全件取得成功。
- `openspec validate parallelize-review-viewpoints --strict`: 終了コード 0。
- `openspec list --json`: active change は対象のみ。競合なし。
- 規約正本: `docs/architecture/convention-registry.md`。9 件の規約と依存方向の許可表を確認。
- 更新順: `intent.md` → `proposal.md` → rlm delta → review delta → verify-deep delta → `design.md` → `tasks.md`。Git 履歴がないため mtime で確認。

**読み取り対象**

- change 内の `.openspec.yaml`、`intent.md`、`intent.html`、`proposal.md`、`design.md`、`tasks.md`、全3件の delta spec。
- `openspec/specs/{rlm,sprt-opsx-review-change,sprt-opsx-verify-deep}/spec.md`。不存在の現行 spec なし。
- `openspec/config.yaml`、`docs/architecture/convention-registry.md`。
- `packages/spirits/src/rlm/{depth,hostfn,guidance,spawn}.ts`。
- `packages/spirits/src/repl/{protocol,supervisor,child-entry}.ts` の引数転送・呼び出し経路。
- 対象2スキルの `SKILL.md`、既存 `rlm-*.test.ts` 6件、`bundled-skills.test.ts`、`pi-runtime/bundled-skills.test.ts`、`tools.test.ts`。
- 指定ドキュメント7件の関連記述。

**既存実装の検索**

`packages/spirits/src/`、関連テスト、指定ドキュメントを対象に、`waitTurn`、`Semaphore`、`MAX_PARALLEL`、`parallel: true`、`Promise.allSettled`、`RLM_MAX_TOOL_CALLS`、`50`、`51`、直列化の各言語表記、`decodeArgs`、`undefinedPaths` を検索した。

## validate Result

報告なし。

```text
Change 'parallelize-review-viewpoints' is valid
```

ERROR 0 / WARNING 0 / INFO 0

## Intent Comparison

| 照合 | 結果 |
|---|---|
| Original Request → Anchor 1–15 | 追跡可能 |
| Original Request → In scope | 追跡可能 |
| Original Request → Completion Criteria | 追跡可能 |
| intent.md → proposal の変更項目 | 全項目を追跡可能 |
| Out of scope との矛盾 | なし |
| needs decision | なし |

- Next candidates: なし。
- Lines: **32 / 60 行**。上限以内。
- Anchor 15 の MODIFIED 対象については、現行 spec に追加で修正が必要な要件がある。R-1 に記載する。

## Seams

None

`parallel` は既存の `rlm` オプションの拡張であり、実装の差し替え口ではない。並列スロットも既存 `hostfn.ts` 内に閉じる。新しい公開型、層、モジュール境界、外部依存、ホスト差分は計画されていない。

## Findings

### [R-1] Blocker | B6・E3

- Target: `specs/rlm/spec.md` — MODIFIED Requirements
- Problem: `parallel` を受理する変更と、現行 spec の `maxDepth` だけを受理する公開契約が archive 後に矛盾する。
- Evidence: 現行の `### Requirement: rlm ホスト関数の公開と戻り値` に「`opts` は省略可能で、`maxDepth`(数値)だけを受け付けなければならない。(SHALL)」。この要件の MODIFIED は absent (searched: `specs/rlm/spec.md`)。
- Compared with: `openspec/specs/rlm/spec.md`、delta の「引数の検証」、`intent.md` Anchor 2。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 「rlm ホスト関数の公開と戻り値」を既存シナリオ3件ごと MODIFIED に追加し、受理するオプションに真偽値の `parallel` を含める。既決の公開動作に合わせるだけで変更範囲は増えない。(rule 1)

### [R-2] Blocker | C5・B5

- Target: `design.md` — Decision 3、`specs/rlm/spec.md` — 引数の検証、`tasks.md` — 2.1
- Problem: 設計の検証条件では、明示的に指定された `parallel: undefined` が真偽値でないにもかかわらず受理される。
- Evidence: `parallel !== undefined && typeof opts.parallel !== "boolean"`
- Compared with: `intent.md` Anchor 2 の「値は真偽値だけを受け付け」、`packages/spirits/src/repl/protocol.ts` の `encodeArgs` / `decodeArgs`。現行転送経路は `undefined` を持つキーと省略を区別して保持する。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: キーの有無と値の型を分けて判定し、明示的な `undefined` は拒否する。既存の不正値シナリオとタスク2.1の確認対象に `undefined` を含める。(rule 1)

### [R-3] Major | D3・A5

- Target: `tasks.md` — 1.1、4.1、4.2
- Problem: 上限変更とスキルの版更新によって必ず不一致になる既存テストの更新対象が不足している。
- Evidence:
  - `test/rlm-depth.test.ts:6` — `expect(RLM_MAX_TOOL_CALLS).toBe(50)`
  - 同35–37行 — `budget boundary 50 ok 51 exceeded`
  - `test/bundled-skills.test.ts:455,633` — `version: "1.10"`、`version: "1.20"`
  - タスク1.1の更新先は `test/rlm-spawn.test.ts` のみ。4.1、4.2の検証記述は本文確認ケースの追加のみ。
- Compared with: `design.md` Decision 4、5、`intent.md` Completion Criteria。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 1.1 に `rlm-depth.test.ts` の定数値・100/101境界の更新を含め、4.1、4.2 に既存の版番号 assertion の更新を明記する。既存の検査は削除・緩和しない。(rule 2)

実装自体は可能だが、記載どおりに進めると既存テストが失敗するため Major とする。

### [R-4] Major | D3・E3

- Target: `design.md` — Decision 5、`tasks.md` — 4.2、4.3
- Problem: 深い検証で B-4 と B-7 を子へ渡す際、既存の担当節に含まれる親専用の処理をどう除外するかが定まっていない。
- Evidence:
  - 現行 B-4: `also compare the diff's changes to intent.md's items`
  - 現行 B-7: `When the repository has a means of detecting duplication ... use it.`
  - 設計: 「Intent 照合」「B-1 のテストは親が 1 回だけ実行」
- Compared with: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` — B-4、B-7、`intent.md` Anchor 11、14。現行の重複検査は `ARCH-DUP` としてテストに含まれる。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 分担時は B-4 の Intent 照合を親へ残し、B-7 の子には親が B-1 で取得した検査結果を渡して再実行させないと明記する。単独実行と再検証の手順は維持する。(rule 1)

### [R-5] Major | D2・D6

- Target: `tasks.md` — 1.1、2.1–2.3、3.1、4.1–4.3、5.1–5.2
- Problem: 個別の `bun test` コマンドと独立したドキュメント作業グループが、指定された検証方法および実行中の CLI のタスク作成規則に一致しない。
- Evidence:
  - `intent.md`: 「検証は … の 3 つにする」
  - タスク1.1等: `bun test test/rlm-spawn.test.ts` などの追加コマンド。
  - タスク5.1、5.2: 「該当行を確認する」
  - tasks instruction: `Each task group MUST land the tests and documentation its own work calls for.`
- Compared with: `openspec/config.yaml` の tasks rules、`openspec instructions tasks`、`intent.md` In and Out of Scope。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 個別テストは確認対象のケース名で示し、実行コマンドは指定の3種類に限定する。ドキュメント更新を対応する上限変更・並列化のグループに移し、対象の記述と確認結果を明記して最後のグループは統合確認だけにする。(rule 1)

### [R-6] Minor | C3・E3

- Target: `design.md` — Risks / Trade-offs
- Problem: レート制限対策の説明が、ツール呼び出し上限を100回へ変更する決定と矛盾する。
- Evidence: 「実行時間上限とツール呼び出し上限は据え置く」
- Compared with: Decision 4 の `RLM_MAX_TOOL_CALLS` 50→100、`intent.md` Anchor 6。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 据え置くのは実行時間上限であり、ツール呼び出し上限は100回に引き上げると修正する。(rule 1)

### [R-7] Minor | A3

- Target: `proposal.md` — What Changes
- Problem: 既存の打ち切り動作が変わることに **BREAKING** の表示がない。
- Evidence: 「すべての `rlm` で 50 から 100 に上げ」
- Compared with: 現行 `openspec/specs/rlm/spec.md` — 子のツール呼び出し回数上限。従来は51回目で途中結果を返すが、変更後は継続する。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 既に原依頼で決定している上限変更に **BREAKING** を付け、従来51回目で打ち切られた呼び出しが継続することを明記する。(rule 1)

## Findings Not Counted

なし。

## User Decisions

None

## Viewpoint Check

| 区分 | 問題なし |
|---|---|
| A. proposal | A1、A2、A4、A6 |
| B. specs | B1、B2、B3、B4、B7、B8、B9、B10、B11、B12、B13 |
| C. design | C1、C2、C4 |
| D. tasks | D1、D4、D5、D7 |
| E. 生成経路 | E1、E2 |
| F. 抽象化・重複 | F1、F2、F3、F4、F5、F6 |

補足:

- B6: 記載済みの MODIFIED 4 要件は現行見出しと一致し、既存シナリオの欠落なし。R-1 は別の現行要件との矛盾。
- B11、B12: 競合する active change と同名の既存 ADDED 要件なし。
- F4: 子生成、深度、モデル解決、使用量記録、上限判定を既存実装で処理する設計。並列実行数を制限する同一責務の既存実装は見つからなかった。
- F5: `rlm` と `harness` の兄弟層間に新たな import はなく、`ARCH-SPIRITS-LAYER` に適合する。

## Summary

| 項目 | 結果 |
|---|---|
| Blocker | 2件 — R-1、R-2 |
| Major | 3件 — R-3、R-4、R-5 |
| Minor | 2件 — R-6、R-7 |
| Findings Not Counted | 0件 |
| needs decision | なし |
| Seams | 0件 |
| validate | PASS |
| **Implementation start** | **NO** |

**未確認事項:** 判定を変えうる収集漏れなし。実装、テスト、実機モデルの観測は読み取り専用レビューのため実行していない。

現行 spec の公開契約と `parallel: undefined` の扱いを修正するまで、`/opsx-apply` は開始不可。利用者の追加判断は不要。

## Fix Instructions

```text
/opsx-update parallelize-review-viewpoints

レビュー指摘のうち、以下だけを change の成果物に反映してください。
記載のない変更は行わず、intent.md は変更しないでください。

## Fix artifacts

- [R-1] specs/rlm/spec.md: 現行の「rlm ホスト関数の公開と戻り値」が maxDepth だけを受理するため、parallel の追加と矛盾する。この要件を既存シナリオ3件ごと MODIFIED に追加し、真偽値の parallel を受理する公開契約へ合わせる。(rule 1)
- [R-2] design.md Decision 3、specs/rlm/spec.md、tasks.md 2.1: parallel: undefined が受理される設計になっている。キーの省略と明示的な undefined を区別し、後者を拒否する。不正値シナリオと検証対象にも含める。(rule 1)
- [R-3] tasks.md 1.1、4.1、4.2: rlm-depth.test.ts の上限値・100/101境界、および bundled-skills.test.ts の既存版番号 assertion の更新を明記する。既存検査を削除・緩和しない。(rule 2)
- [R-4] design.md Decision 5、tasks.md 4.2、4.3: 深い検証の分担時は B-4 の Intent 照合を親へ残し、B-7 の子には親が B-1 で取得した検査結果を渡し、テストや重複検査を再実行させない。単独実行・再検証は変更しない。(rule 1)
- [R-5] tasks.md: 個別テストの検証対象はケース名で示し、実行コマンドは原依頼が指定した3種類に限定する。ドキュメント更新を対応する実装グループに移し、確認対象の記述を明示する。最後のグループは統合確認だけとする。(rule 1)
- [R-6] design.md Risks / Trade-offs: 据え置くのは実行時間上限であり、ツール呼び出し上限は100回に引き上げると修正する。(rule 1)
- [R-7] proposal.md What Changes: 全 rlm の上限変更に **BREAKING** を付け、従来51回目で打ち切られた呼び出しが継続することを明記する。(rule 1)

## When done

- 範囲の基準は intent.md。基準から辿れない変更を追加せず、次の候補として報告する。
- openspec validate parallelize-review-viewpoints --strict を実行し、指摘ごとに変更したファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
```