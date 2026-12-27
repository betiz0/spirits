## Collection Log

- 対象: `upgrade-pi-host-1-12-0`
- OpenSpec: `2.4.1`
- schemaName: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- changeRoot: `openspec/changes/upgrade-pi-host-1-12-0/`
- `skip_specs`: 未設定
- `retire_capabilities`: 未設定
- `openspec/config.yaml`: rules あり
- 前回レビューの指定なし。Phase 1 として全面レビューを実施。既存の `review1.md` は参照していない。
- `openspec status --change upgrade-pi-host-1-12-0 --json`: 全成果物が `done`。依存順は proposal → specs / design → tasks。
- `openspec instructions` を proposal、specs、design、tasks の全件で取得。
- `openspec validate upgrade-pi-host-1-12-0 --strict`: exit 0。
- `openspec list --json`: active change は本件のみ。同一 capability の競合なし。
- 規約正本: `docs/architecture/convention-registry.md`。全9規約は SHALL。依存許可表、所属表、循環の許可リスト、重複の基数を確認。
- A・B、C・D、F を並列レビューし、指摘の根拠を親側で再確認した。

**確認した成果物・仕様**

- `.openspec.yaml`、`intent.md`、`proposal.md`、`design.md`、`tasks.md`、`specs/opsx-intent/spec.md`
- `openspec/specs/{opsx-intent,host-upgrade,managed-pi,managed-pi-compatibility}/spec.md`
- 存在しない現行 spec: なし。

**確認した既存実装・手順**

- `docs/spirits-host-upgrade.md`
- `packages/spirits/src/{constants.ts,harness/intent/target.ts,branding/header.ts,commands/role-panel.ts}`
- `packages/spirits/test/harness-intent-transcript.test.ts`
- `packages/spirits/test/managed-pi-*.ts`
- `scripts/managed-pi-compat/{data,verify-report}.ts`
- `scripts/self-update-smoke.sh`、`scripts/test-clean-env.sh`

既存責務の検索は `packages/spirits`、`scripts`、`bunfig.toml` を対象に、`observedPath`、`AT_PREFIX`、`minimumReleaseAgeExcludes`、`managedSetId`、`readAndCreateOverlay`、`intent.md`、`opsx-propose`、`1.5.0` を使用した。

**成果物の更新順**

対象 change のコミット履歴がないため `ls -l` で確認。

| 成果物 | 更新日時 |
|---|---|
| intent.md | 12/26 07:33 |
| proposal.md | 12/26 10:09 |
| design.md | 12/26 10:10 |
| specs/opsx-intent/spec.md | 12/26 10:10 |
| tasks.md | 12/26 10:12 |

design と delta spec の前後関係は分単位では判別できないため、内容で照合した。

## validate Result

no report

```text
Change 'upgrade-pi-host-1-12-0' is valid
```

ERROR 0 件、WARNING 0 件、INFO 0 件。

## Intent Comparison

### Original Request → intent.md

| 項目 | 判定 |
|---|---|
| A1: 1.10.0 → 1.12.0 の直接更新 | traceable |
| A2: 1.11.0 を踏まず対象版を固定 | traceable |
| A3: 48時間の門の今回限りの例外 | traceable |
| A4: 手順書に従った更新と両版の変更記録 | traceable |
| A5: `/tmp` の設定写しと8パッケージ限定の除外 | traceable |
| A6: `@` の保持と既存テスト2件の更新 | traceable |
| In scope・Completion Criteria | traceable |

門の例外は現行 `host-upgrade` の通常の選定条件とは異なるが、原依頼で明示的に決定済みである。恒久規則の変更は求めない。

### intent.md → proposal.md

What Changes の全項目が A1〜A6 または Out of scope に対応する。範囲の追加なし。

- needs decision: なし。
- out of scope: なし。
- Next candidates: なし。
- Lines: **23 / 60 行**。上限内。

## Seams

None

既存のホスト依存の版更新、既存関数の変更、既存の導入手順を使う一時的な設定変更である。新しい公開型、依存方向、登録点、外部サービス、モジュール境界は追加しない。

## Findings

### [R-1] Major | D2・E3

- Target: `tasks.md` §8.2 固定値と文書を更新する
- Problem: `1.5.0` の検索結果に対する合格条件が、据え置く Bun の固定値と独立したテスト期待値を許容しておらず、達成できない。
- Evidence: 「fixture リテラルと『1.5.0 で観測した』と明記した歴史的注記だけが許される (それ以外は 0 件)」。
- Compared with:
  - `tasks.md` 3.1: `bunVersion` は据え置き。
  - `packages/spirits/src/constants.ts:966`: `bunVersion: "1.5.0"`
  - `packages/spirits/test/managed-pi-manifest.test.ts:69`: `expect(PINNED_PI.bunVersion).toBe("1.5.0")`
  - `packages/spirits/test/bun-gate.test.ts:29`: 現行 Bun 版の正常系。
  - `docs/spirits-host-upgrade.md` 手順9にも同じ古い検索条件が残る。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 8.2 の第2検索では、据え置く現行 Bun 版に由来する固定値・テスト・注記を許容し、旧 Pi 版の残存と区別する。今回の更新に必要な範囲で手順9の判定文も一致させる (rule 1)。

実装自体は可能であり、問題は完了判定にあるため Major とする。

### [R-2] Major | D4・E1

- Target: `tasks.md` §1.3・§8.1
- Problem: 型パッケージの export 差分を調べる作業はあるが、design が決定した手順書への記録が完了条件にない。
- Evidence: 1.3 は「export 差分 (追加・削除) をこの行に記録する」。8.1 の記録対象には型 export 差分が absent (searched: `tasks.md` §8.1 の記録対象・完了確認)。
- Compared with:
  - `design.md` D6: 「利用者に見える挙動と型の export 差分、推移依存の移動を手順書の『実測の記録 (Pi 1.12.0)』へ並べる」
  - `docs/spirits-host-upgrade.md` の既存 `実測の記録 (Pi 1.10.0)` にも型 export 差分の記録がある。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 8.1 の記録対象と完了確認に、1.3 で取得した両型パッケージの export の追加・削除を含める (rule 2)。

### [R-3] Minor | C5

- Target: `design.md` §Risks / Trade-offs — file tools の `@` 保持
- Problem: 公式互換性ランナーで意図表示の `@` 付きパスへの影響を確認できると読めるが、該当する観測項目がない。
- Evidence: 「公式モードの互換性ランナー (一次) で影響を確認する」。
- Compared with:
  - absent (searched: `scripts/managed-pi-compat/**/*.ts` の `intent.md`、`opsx-propose`)。
  - `packages/spirits/test/harness-intent-transcript.test.ts` では実際の `createReadTool` と意図表示を照合している。
  - `tasks.md` 2.2 がこの実測を担当する。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: `@` 保持の確認先を 2.2 の実 artifact と既存テストに限定し、公式互換性ランナーは既存観測項目の回帰確認と明記する (rule 1)。

既存の 2.2 で必要な検証を実行できるため、検証自体の欠落ではなく説明上の不整合として Minor とする。

### [R-4] Minor | B10

- Target: `specs/opsx-intent/spec.md` §観測パスの @ とホーム表記の扱い
- Problem: `~` 単体の展開を、意図表示の対象としては外部から観測できないまま delta spec の要件に含めている。
- Evidence: 「先頭が `~` 単体または `~/` のときだけ、その部分をホームディレクトリへ展開しなければならない。」
- Compared with:
  - 現行 `opsx-intent` の「意図表示の対象の解決」は `*/intent.md` に限定している。
  - `packages/spirits/src/harness/intent/target.ts:217` 以降では、展開後にファイル名とパスの構成要素を検査している。
  - `openspec/config.yaml` は spec に外部から観測可能な振る舞いだけを書くよう要求している。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: delta spec のホーム展開は `~/…/intent.md` の解決結果で規定し、`~` 単体の展開保証は design D3 と既存テストの更新タスク 2.2 に残す (rule 2)。

`~` 単体の処理やテストを削除する指摘ではない。

## Findings Not Counted

なし。

## User Decisions

None

## Viewpoint Check

| 観点 | 結果 |
|---|---|
| A1〜A6 | no problem |
| B1〜B9 | no problem |
| B10 | R-4 |
| B11〜B13 | no problem |
| C1〜C4 | no problem |
| C5 | R-3 |
| D1 | no problem |
| D2 | R-1 |
| D3 | no problem |
| D4 | R-2 |
| D5〜D7 | no problem |
| E1 | R-2 |
| E2 | no problem |
| E3 | R-1 |
| F1〜F6 | no problem |

特に以下を確認した。

- `opsx-intent` は既存 capability であり、ADDED 要件名は現行 spec と重複しない。
- 既存 Requirement の置換・削除はなく、archive 時に既存 Scenario を失う記述はない。
- 手順10はチェックボックス外の `Workflow follow-up` にある。
- 門の例外は原依頼の8パッケージと手順2に限定されている。
- 公式 artifact の未確認事項は、対象版の変更を伴う未決定事項ではなく、適用時の確認事項として区別されている。
- 新しい抽象化、重複実装、規約の変更は計画されていない。

## Summary

| 項目 | 結果 |
|---|---|
| Blocker | 0 件 |
| Major | 2 件（R-1、R-2） |
| Minor | 2 件（R-3、R-4） |
| Findings Not Counted | 0 件 |
| needs decision | 0 件 |
| Seams | 0 件 |
| validate --strict | exit 0 |
| **Implementation start** | **YES** |

**`/opsx-apply` を開始可能。** ただし R-1 はそのままでは文書更新の完了判定を満たせないため、適用前に機械的修正4件を反映することを推奨する。

Unconfirmed items:

- Bun の一時 config による8パッケージ限定の除外が実際の導入で成立するか。
- Pi 1.12.0 の公式 artifact における `@` 保持。
- 対象版の型 export、CLI 語彙、推移依存、配布物の実測値。
- 公式互換性ランナー、tmux、自己更新 smoke の実行結果。

いずれも適用時に確認する事項であり、本レビューでは実行していない。

## Fix Instructions

```text
/opsx-update upgrade-pi-host-1-12-0
レビュー指摘のうち、以下だけを change の成果物へ反映する。列挙していない変更は行わない。intent.md は変更しない。

## Fix artifacts
- [R-1] tasks.md 8.2: 第2検索の合格条件が据え置く Bun 1.5.0 の固定値と独立したテスト期待値を許容していない。現行 Bun 版に由来する固定値・テスト・注記を許容し、旧 Pi 版の残存と区別する。今回の更新に必要な範囲で手順9の判定文も一致させる作業を明記する (rule 1)。
- [R-2] tasks.md 8.1: design D6 が決定した型 export 差分の手順書への記録が不足している。1.3 で取得した両型パッケージの export の追加・削除を、8.1 の記録対象と完了確認に含める (rule 2)。
- [R-3] design.md Risks / Trade-offs: 公式互換性ランナーに意図表示の @ 付きパスの観測項目はない。@ 保持の確認先を 2.2 の実 artifact と既存テストに限定し、公式互換性ランナーは既存観測項目の回帰確認と明記する。観測項目は追加しない (rule 1)。
- [R-4] specs/opsx-intent/spec.md: ~ 単体の展開は意図表示から観測できない。delta spec のホーム展開は ~/…/intent.md の解決結果で規定し、~ 単体の展開保証は design D3 と既存テストの更新タスク 2.2 に残す (rule 2)。

## When done
- 範囲の基準は intent.md とする。基準から到達できない内容は追加せず、次の候補として報告する。
- openspec validate upgrade-pi-host-1-12-0 --strict を実行し、各指摘について変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
```