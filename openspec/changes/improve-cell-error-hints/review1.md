## Collection Log

- 対象: `improve-cell-error-hints`
- レビュー: Phase 1（前回レポートの指定なし）。A・B、C・D、F を並列レビューし、根拠を親側で照合した。
- OpenSpec: `2.5.0`
- schemaName: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- changeRoot: `openspec/changes/improve-cell-error-hints/`
- `skip_specs` / `retire_capabilities`: ともに未設定
- `openspec/config.yaml`: rules あり
- `openspec status`: 全4成果物が `done`。proposal → specs・design → tasks の依存関係。
- `openspec instructions`: proposal、specs、design、tasks の全件取得成功。各 instruction・rules を適用。
- `openspec validate improve-cell-error-hints --strict`: 終了コード0。
- `openspec list`: 他の進行中の変更は `speed-up-check-and-build`。`tsrepl` の競合なし。
- 規約正本: `docs/architecture/convention-registry.md`。全10規約（SHALL）、判定方法、依存許可表を確認。
- 読み取り対象:
  - change 内の `.openspec.yaml`、`intent.md`、`intent.html`、`proposal.md`、`design.md`、`tasks.md`、`specs/tsrepl/spec.md`
  - `openspec/config.yaml`、`openspec/specs/tsrepl/spec.md`
  - `packages/spirits/src/repl/{format,context,cell,registry}.ts`、`packages/spirits/src/tools.ts` の関連実装・依存関係
  - `packages/spirits/test/{format,context,cell,rlm-cell}.test.ts` の関連箇所
  - `docs/spirits-m1-repl.md`、`scripts/build-managed-pi-inputs.ts`、`packages/spirits/test/managed-pi-compat-guard.test.ts` の関連箇所
- 存在しない現行 spec: なし。
- 既存実装の検索: `packages/spirits/src`、`packages/spirits/test`、`scripts` で `suggestFix`、`MISSING_GLOBALS`、`isProxy`、`getOwnPropertyDescriptor`、`Levenshtein`、`editDistance`、`tsrepl_cell`、対象3分類のエラー文、`buildExtensionBundle` を検索。既存の未定義名抽出・専用提案・ログ記録・子の埋め込み処理を確認。
- 更新順: `git log` に対象成果物の履歴なし。`ls -l` では intent（13:34）→ proposal・specs・design（13:44、相互の順序不明）→ tasks（13:45）。
- ファイル変更、テスト、archive、sync は実行していない。

## validate Result

no report

```text
Change 'improve-cell-error-hints' is valid
```

## Intent Comparison

- **Original Request → intent.md: traceable from the original request**
  - A1〜A6、In scope、Completion Criteria は、3分類の改善、安全性、出力制限、既存機構の利用、効果測定に対応している。
  - セル内局所変数の型推論を対象外とすることは、安全に確信できる場合だけ提示する制約と整合する。
- **intent.md → proposal.md: traceable from the original request**
  - What Changes の5項目はいずれも intent に対応する。
  - 汎用提案の抑止は **BREAKING** と明記されており、依頼の「確信が持てないときは何も出さない」に根拠がある。
- needs decision: なし。
- out of scope: なし。
- Next candidates: なし。
- Lines: **16 / 60行**。上限以内。

## Seams

| # | Seam | Kind | Source (place in an artifact) | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | `packages/spirits/src/repl/hints.ts` | boundary | proposal Impact、design Decision 4、tasks 2.1 | None | ARCH-REPL、ARCH-LAYER、ARCH-CYCLE | R-1 |

`ReplContext` の検査口は既存クラスの拡張であり、独立した抽象型や差し替え口の新設ではない。`node:util` は既存ランタイムの組み込みであり、新しい外部依存には数えない。

## Findings

### [R-1] Blocker | F2

- Target: `design.md` Decisions 1・4、`tasks.md` 2.1
- Problem: 新しい `hints.ts` のモジュール境界を設ける判断が記録されていない。
- Evidence: N-1。Decision 4 の「これらの値は `repl/hints.ts` の file-local 定数にする」は配置指定であり、モジュール分離自体の判断は absent (searched: Decisions 1〜7)。
- Compared with: `packages/spirits/src/repl/format.ts` の既存 `suggestFix`、`missingName`。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 新規 `hints.ts` を設けず、既存の `format.ts` 内にヒント生成と定数を置く。関連する成果物とテスト配置を統一する（rule 4）。

### [R-2] Blocker | B5・C5・E2

- Target: `design.md` Decisions 3・5、`specs/tsrepl/spec.md`「型とキー名の安全な提示」、`tasks.md` 2.1・3.2
- Problem: セル内の局所変数が同名の永続変数を隠している場合、別の変数の型を確信できる情報として提示してしまう。
- Evidence: 「安全に読めた対象が `undefined` または関数でないことを確認して `typeof` の型だけを示す」。参照先の同一性を確認する条件は absent (searched: Decisions 2・3・5、型とキー名の各 Scenario)。
- Compared with: 現行 `tsrepl` spec「永続コンテキスト」、`intent.md` A4・A5、Out of scope。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 失敗した識別子が永続側の対象を指すと確認できない場合は型・キーの提案を抑止する。局所変数の型推論を追加せず、同名の局所変数があるケースを抑止シナリオと実セル検証に加える（rule 1）。

例えば、先行セルと失敗セルが次の場合である。

```ts
globalThis.note = "secret-value"
```

```ts
const note = 1
return note()
```

永続側も局所側も非関数だが、失敗した対象は `number` である。永続側の検査だけでは誤って `string` を提示できてしまう。通常のセル利用で発生し、依頼の誤ヒント禁止に直接反するため Blocker とする。

### [R-3] Major | B4

- Target: `specs/tsrepl/spec.md`「近い候補がない」「それ以外の未定義の識別子」
- Problem: 候補がない場合に行の抜粋を残すかどうかが要件とシナリオで一致しない。
- Evidence: 2か所の「元のエラー本文と行番号だけが残る」。
- Compared with: 同ファイル「セル失敗時の安全なヒント」の「元のエラー本文、行番号、行の抜粋は維持する」および `intent.md` Completion Criteria。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 両シナリオとも、提案のみを省き、元のエラー本文・行番号・行の抜粋を維持する記述に統一する（rule 1）。

### [R-4] Major | B4・B5・D3

- Target: `specs/tsrepl/spec.md`「長い名前と多数の候補」「型とキー名の安全な提示」、`tasks.md` 2.1・3.1
- Problem: 上限を超えた場合と、キー候補の最良距離が同率の場合の抑止を具体的に検証できない。
- Evidence: 「長い名前の永続変数が多数」「提案は240文字以内で候補は3件以内」。キー提示の具体例は `read` / `write` の2件のみ。
- Compared with: `design.md` Decisions 4・5 の80文字、240文字、3件超での一意性条件。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 上限内と超過時の出力を区別する具体例、および4件以上のキーで最良候補が同率になる例をシナリオと対応する検証に追加する（rule 2）。

### [R-5] Major | D2

- Target: `tasks.md` 1.1
- Problem: 変更前の実ログがない環境では、ベースライン取得を apply 内で完了できない。
- Evidence: 「既存のセッションログを読み取り専用で集計し」「ベースラインを一時JSONに保存する」。合成メタデータによる代替は4.3だけにある。
- Compared with: `intent.md` Open Questions、`tasks.md` 4.3・Workflow follow-up。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 1.1 も実ログがない場合は合成メタデータで集計結果と再現性を検証し、変更前の実測値が未取得である事実を Workflow follow-up に残す（rule 4）。

### [R-6] Major | D3

- Target: `tasks.md` 3.2
- Problem: 型・キーの正常な提示と、3分類の元の位置情報の維持を実セル経路で確認する条件が不足している。
- Evidence: 3.2 の検証は「永続変数からの候補、値の漏えい防止、getter / Proxy の副作用の抑止、エラー後のコンテキスト維持」。
- Compared with: delta spec「元のエラー位置を維持する」「型だけを示す」「使えるキー名を示す」「undefined の対象を示す」。現行 `packages/spirits/test/cell.test.ts:94–97` の位置確認は `null` 参照であり、対象3分類の検証ではない。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 3.2 の `cell.test.ts` に、各分類の実セルで期待する名前・型・キーと元メッセージ、変換後の行番号・抜粋を確認する条件を明記する（rule 4）。

### [R-7] Major | C5・D4・E3

- Target: `design.md` Decision 7、`tasks.md` 1.1・4.3・Workflow follow-up
- Problem: 変更前後の標本を区別する条件がなく、同じログを再集計しても効果を比較できない。
- Evidence: 「同じセッション集合・同じ期間・同じ集計クエリ」「トップレベルの `customType === "tsrepl_cell"` と `data.outcome` だけを読み」。
- Compared with: `intent.md` A6・Completion Criteria、現行 `tsrepl` spec「セル実行ログの実行フィールド」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 変更前版と変更後版で取得した重複しないログ集合を入力として区別し、同じ抽出条件・集計式で比較する手順を残す。実測できない側は未確認とする（rule 1）。

同じログ集合・同じ期間を2回集計すれば、同じ結果になる。再現性の確認には使えるが、変更の効果測定にはならない。

### [R-8] Major | F4

- Target: `tasks.md` 2.1・3.1、`design.md` Decisions 1・3
- Problem: 新しい3分類のパースと既存の未定義名抽出の責任分担が明示されず、同じエラー解析を二重に実装する余地がある。
- Evidence: 2.1「3分類の anchored パース」、3.1「既存の `suggestFix` と `MISSING_GLOBALS` を維持しつつ拡張する」。
- Compared with: `packages/spirits/src/repl/format.ts:207–229,240–248` の `MISSING_REFERENCE`、`MISSING_CALL`、`missingName`、`suggestFix`。
- Confidence: estimated（既存処理を再利用する実装も可能だが、計画上の共有箇所が未指定）
- Ruling: mechanical
- Fix direction: 既存の未定義名抽出を専用提案と近似候補提示の共通処理として拡張し、同じ分類を別のパターンで再解析しないことを明記する（rule 1）。

### [R-9] Major | D4

- Target: `design.md` Migration Plan、`tasks.md` 4.1
- Problem: 同一版での拡張バンドルと埋め込み子本体の再構築について、対応する検証箇所がタスクから特定できない。
- Evidence: 「拡張バンドルと子用の埋め込み本体を同じ版で再構築」。対応する確認の明記は absent (searched: tasks 4.1〜4.3)。
- Compared with: `scripts/build-managed-pi-inputs.ts:401–444` の `buildExtensionBundle`、`packages/spirits/test/managed-pi-compat-guard.test.ts:198` の既存呼び出し。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 4.1 に既存のバンドル構築を通るテストを対応付け、親と埋め込み子の同一版での再構築確認を明記する。新しいビルド経路は追加しない（rule 4）。

## Findings Not Counted

なし。

## User Decisions

None

## Viewpoint Check

以下は問題なし。

- **A:** A1、A2、A3、A4、A5、A6
- **B:** B1、B2、B3、B6、B7、B8、B9、B10、B11、B12、B13
- **C:** C1、C2、C3、C4
- **D:** D1、D5、D6、D7
- **E:** E1
- **F:** F1、F3、F5、F6

archive 関連では、既存2要件の見出し一致、全既存シナリオの維持、追加5要件の名前の非衝突を確認した。REMOVED・RENAMED・capability の廃止はない。

## Summary

| 項目 | 結果 |
|---|---|
| Blocker | 2件: R-1、R-2 |
| Major | 7件: R-3〜R-9 |
| Minor | 0件 |
| Findings Not Counted | 0件 |
| needs decision | なし |
| Seams | 1件: N-1（ユーザー判断対象なし） |
| validate | PASS |
| **Implementation start** | **NO** |

実装開始を止める理由は、**新規モジュールの設計判断がないこと**と、**同名の局所変数に対して誤った型を提示できること**の2点。いずれもユーザー判断を追加せずに修正できる。

Unconfirmed items:

- 読み取り専用レビューのため、Bun での実セル動作、Proxy の trap、実ログの有無、変更後の効果は未実測。
- 成果物に記載された過去ログの実例調査と `types.isProxy` の実測は、今回独立に再実行していない。
- 成果物の分単位で同時刻の更新順は不明。内容の比較で判定した。

## Fix Instructions

```text
/opsx-update improve-cell-error-hints
レビュー指摘のうち、以下だけを change の成果物へ反映してください。記載のない変更は行わず、intent.md は変更しないでください。

## Fix artifacts
- [R-1] proposal.md、design.md、tasks.md: hints.ts の新規モジュール境界に設計判断がない。新規モジュールを設けず既存 format.ts 内にヒント生成と定数を置く。テストも既存 format.test.ts に集約し、同じファイルを編集するタスクは同一グループにまとめ、依存順と待つグループを整合させる（rule 4）。
- [R-2] design.md Decisions 3・5、specs/tsrepl/spec.md「型とキー名の安全な提示」、tasks.md: 同名の局所変数と永続変数を区別できないと誤った型を提示する。失敗した参照先が永続側の対象だと確認できない場合は型・キーを提示しない。局所変数の型推論は追加せず、永続 note が文字列、局所 note が数値で note() が失敗する場合の抑止シナリオと実セル検証を追加する（rule 1）。
- [R-3] specs/tsrepl/spec.md「近い候補がない」「それ以外の未定義の識別子」: 提案のみを省き、元のエラー本文・行番号・行の抜粋を維持する記述へ統一する（rule 1）。
- [R-4] specs/tsrepl/spec.md、tasks.md: 候補名80文字、提案240文字、最大3件の上限内と超過時の期待結果を具体化し、4件以上のキーで最良候補が同率の場合のキー一覧抑止をシナリオと検証に加える（rule 2）。
- [R-5] tasks.md 1.1: 変更前の実ログがない場合も合成メタデータで集計と再現性を確認できるようにし、実測値が未取得である事実を Workflow follow-up に残す（rule 4）。
- [R-6] tasks.md 3.2: cell.test.ts で3分類の実セルを通し、期待する名前・型・キー、元メッセージ、変換後の行番号・抜粋を検証することを明記する（rule 4）。
- [R-7] design.md Decision 7、tasks.md 1.1・4.3・Workflow follow-up: 同じログの再集計では効果を比較できない。変更前版と変更後版で取得した重複しないログ集合を区別し、同一の抽出条件・集計式で比較する手順を残す。実測できない側は未確認とし、ログ形式を変更しない（rule 1）。
- [R-8] design.md Decisions 1・3、tasks.md: 既存 format.ts の未定義名抽出を専用提案と近似候補提示で共有し、同じ分類のパースを重複実装しないことを明記する（rule 1）。
- [R-9] tasks.md 4.1: Migration Plan の同一版での再構築確認を、既存 buildExtensionBundle を通る managed-pi-compat-guard.test.ts の検証に対応付ける。新しいビルド経路は追加しない（rule 4）。

## When done
- スコープの基準は intent.md とする。基準から到達できない変更は追加せず、次の候補として報告する。
- openspec validate improve-cell-error-hints --strict を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
```