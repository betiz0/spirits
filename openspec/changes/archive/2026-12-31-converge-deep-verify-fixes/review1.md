## Collection Log

- OpenSpec: `2.5.0`
- Change: `converge-deep-verify-fixes`
- Schema: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- changeRoot: `openspec/changes/converge-deep-verify-fixes/`
- `skip_specs` / `retire_capabilities`: ともに未設定
- `openspec/config.yaml`: rules あり
- 前回レポートの指定なし。Phase 1 として全面レビューを実施。
- `openspec status`：全成果物が `done`。依存関係は proposal → specs・design → tasks。
- `openspec instructions`：4 成果物すべて取得成功。
- `openspec validate converge-deep-verify-fixes --strict`：exit 0。
- `openspec list --json`：他の active change なし。
- 規約正本：`docs/architecture/convention-registry.md`
- 読み取り対象：
  - change 内の `.openspec.yaml`、`intent.md`、`intent.html`、`proposal.md`、`design.md`、`tasks.md`、`specs/sprt-opsx-verify-deep/spec.md`
  - `openspec/config.yaml`
  - `openspec/specs/sprt-opsx-verify-deep/spec.md`
  - `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`
  - `packages/spirits/test/bundled-skills.test.ts`
  - `packages/spirits/package.json`
- 存在しない現行 spec：なし。
- 既存実装検索：`packages/spirits/src`、`packages/spirits/test` に対して `suite-run.log`、`fails before`、`Out of reverification scope`、`structure of the cause`、`regression test` を検索。
- 更新順：`git log` に対象履歴なし。`ls -l` では intent・proposal → design・tasks → delta spec。最後に更新された delta と先行成果物を照合した。

## validate Result

no report

## Intent Comparison

- **traceable from the original request**：Anchor 1〜10、In scope、Completion Criteria は原依頼から追跡可能。metadata.version の 1.22 は現行 1.21 の更新として整合する。
- **needs decision**：なし。awamoride の記録は未確認だが、原依頼に基づくことを design が明示している。構造的修正時の自動テスト除外は原依頼と現行要件から決められる。
- **out of scope**：proposal が回帰テストの対象を `decided` SPEC にも広げている。R-1。
- **Next candidates**：なし。
- **Lines**：30 / 60 行。上限以内。

## Seams

None

既存の SKILL.md と確認テストを変更する計画であり、新しい境界、公開型、拡張点、外部依存、ホスト変更はない。

## Findings

### [R-1] Major | A6・E2

- Target: `proposal.md` — What Changes 1
- Problem: 回帰テストの対象を原依頼にない `decided` SPEC にまで広げている。
- Evidence: 「直す項目（CRITICAL・decided SPEC・`Documents only` WARNING）に、修正前に失敗し修正後に通る回帰テストを含める」
- Compared with: `intent.md` Anchor 2、design Decision 1、delta「修正指示と次の手順」は CRITICAL を対象としている。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 回帰テストを義務付ける対象を CRITICAL に限定する（rule 1・5）。対象を広げるなら利用者が intent.html で intent.md を修正して再レビューする。

### [R-2] Major | A4・E1

- Target: `proposal.md` — Modified Capabilities
- Problem: 変更すると記載した6要件のうち3要件が delta に存在しない。
- Evidence: 「モデルへの指示で実現するシナリオに自動テストを求めない」「タスクの完了確認」「テストの実行と失敗の記録」
- Compared with: `design.md` Goals と delta はいずれも別の3要件だけを変更する。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: Modified Capabilities の変更対象を実際の3要件に合わせ、残り3要件は既存のまま参照する（rule 1）。

Capability 自体の delta は存在するため、archive 時の capability 欠落ではなく、変更範囲の不整合として扱う。

### [R-3] Blocker | B5

- Target: `specs/sprt-opsx-verify-deep/spec.md:7–23` — 修正指示と次の手順
- Problem: テスト不足の WARNING を修正対象に含めるシナリオと、修正対象を限定する MUST が矛盾する。
- Evidence: 「直す項目は CRITICAL、`decided` の SPEC、`Documents only` の WARNING に限り」と「その WARNING は直す項目に載り、`## Not Fixing` には載らない」
- Compared with: `intent.md` Anchor 4、design Decision 1。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: CRITICAL を検査するテスト不足の WARNING を限定規則の明示的な例外とし、該当 CRITICAL と一緒に直して Not Fixing には載せない（rule 1）。

### [R-4] Blocker | B5・D3

- Target: `specs/sprt-opsx-verify-deep/spec.md:31–51` — 修正指示の文の形、`tasks.md` 1.5
- Problem: 未検証だけが残った場合に、suite-run.log の作成指示を出せない。
- Evidence: 「直す項目も利用者の判断が要る項目も無い場合は、文を作らず」と「全体テストまたは検査が未検証である」場合の When done 出力要求。
- Compared with: 現行 spec:161–163 は CRITICAL・SPEC がない UNVERIFIED を認める。現行 SKILL.md:438 は修正項目と判断事項がなければ文を作らない。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 文を省略する条件に「未検証もない」を加え、未検証だけの場合にも既存の When done を含む文を出すことを delta・design・tasks に反映する（rule 1）。

### [R-5] Blocker | A6・C4・D3

- Target: `design.md` — Decision 4、`tasks.md` 1.5
- Problem: 原依頼が求める指紋計算コマンドの掲載を、コマンドへの言及だけで代替している。
- Evidence: 「コマンドは『Phase B-1 の指紋の計算コマンド』として参照し、実体は B-1 の 1 か所に置く」「B-1 の指紋計算コマンドへの言及が含まれる」
- Compared with: `intent.md` Anchor 7、delta:51 は出力する文に計算コマンドそのものを要求する。現行 SKILL.md:144–148 にコマンドが存在する。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: SKILL.md 内では B-1 のコマンドを再利用し、生成する When done には対象 change 名を入れた実行可能なコマンドそのものを載せるよう指示する。タスクの確認条件も掲載指示に合わせる（rule 1）。

### [R-6] Blocker | B5・C3・E3

- Target: `specs/sprt-opsx-verify-deep/spec.md:55–95` — 再検証モードで判定に数える範囲、`design.md` — Risks
- Problem: 未解消 CRITICAL の原因を統合する新規則と、未変更箇所・基点不明時の新指摘を一律に計上外とする既存シナリオが競合する。
- Evidence: 「その指摘は `### Findings Not Counted` に載り」と「その CRITICAL に統合され、判定に数えられる」。design は「別原因の新指摘は従来どおり範囲外配置する」としている。
- Compared with: Anchor 6、現行 SKILL.md:248–256。変更済みファイルの新指摘は従来から計上対象である。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 原因指摘の統合を未変更箇所・基点不明時の計上外規則より優先させ、既存シナリオの条件にも明記する。別原因の指摘は変更有無と停止条件による既存の判定を維持し、tasks 1.4 も手順6だけに限定しない（rule 1・2）。

### [R-7] Major | B4・D3

- Target: `specs/sprt-opsx-verify-deep/spec.md:55,97–100`、`tasks.md` 1.3
- Problem: 構造的修正の発動条件に、今回も未解消または悪化であることが明記されていない。
- Evidence: 「前回レポートでも未解消か悪化だった CRITICAL がある」「その CRITICAL の推奨を書く」
- Compared with: Anchor 5、design Decision 2 は今回と前回の両方を条件にしている。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 前回と今回の双方で同じ CRITICAL が未解消または悪化であることを要件・シナリオ・タスクに明記する（rule 1）。

### [R-8] Blocker | B5・C4

- Target: `specs/sprt-opsx-verify-deep/spec.md:25–27,55,97–100`、`design.md` — Decision 2
- Problem: 構造的修正の一覧を無条件に回帰テスト対象とするため、モデルへの指示文によるシナリオなどの対象外規則と衝突する。
- Evidence: 「一覧が回帰テストの対象とされる」と「回帰テストは直す項目に含まれず」
- Compared with: Anchor 4、現行 spec:452 はモデルへの指示で実現するシナリオに自動テストを求めることを禁止している。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 構造的修正でも入力と経路の一覧は作り、回帰テストの対象には Decision 1 と同じ除外条件を適用する。自動テスト不能の場合だけ理由を書く（rule 1・2）。

### [R-9] Blocker | B6

- Target: `specs/sprt-opsx-verify-deep/spec.md:7,55` — MODIFIED Requirements
- Problem: 既存要件本文の短縮で、今回変更しない出力制約が archive 後の spec から失われる。
- Evidence: absent (searched: delta の「修正指示と次の手順」「再検証モードで判定に数える範囲」の要件本文)
- Compared with: 現行 spec:387–388 の「1 本の文」「ID だけ」「項目だけ」、:468 の「同じ行に置き理由」「`file:line`」が delta 本文では省略されている。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 現行要件のうち今回変更しない制約を保ち、4点の変更に必要な部分だけを変更する。既存の見出しと全シナリオを維持する（rule 1・2）。

### [R-10] Blocker | D2・D3

- Target: `tasks.md` 1.1・2.1
- Problem: metadata.version を 1.22 に更新すると、既存テスト2件が 1.21 を要求して失敗する。
- Evidence: `packages/spirits/test/bundled-skills.test.ts:633,879` の両方に `expect(content).toContain('version: "1.21"');` がある。期待値更新は absent (searched: tasks.md 全文)。
- Compared with: tasks 1.1 は 1.22 への更新、2.1 と3.3 は失敗0を要求している。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 2.1 に既存2件の期待値を 1.22 に追従させる作業を含め、既存の検査を弱めずに新規の本文確認を追加する（rule 1・4）。

### [R-11] Major | D2

- Target: `tasks.md` 1.6
- Problem: git 操作を禁止しているのに検証方法が `git diff HEAD` に依存している。
- Evidence: `git diff HEAD -- packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`
- Compared with: `intent.md` Anchor 9・Out of scope、proposal の「守ること」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 編集前に読み取った対象節・見出し・欄と編集後の本文を比較する確認に置き換え、git コマンドに依存しないようにする（rule 1）。

### [R-12] Minor | A3

- Target: `proposal.md` — What Changes
- Problem: 既存の修正対象と再検証時の計上範囲を変えることが **BREAKING** として識別されていない。
- Evidence: absent (searched: proposal.md 全文の `BREAKING`)
- Compared with: 現行 spec:387,468 と delta:21–23,92–95。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 原依頼で指定済みの、既存の修正対象・計上範囲が変わる項目に **BREAKING** を明記する（rule 2）。

## Findings Not Counted

なし。

## User Decisions

None

## Viewpoint Check

| Viewpoint | Result |
|---|---|
| A1・A2・A5 | no problem |
| B1・B2・B3・B7・B8・B9・B10・B11・B12・B13 | no problem |
| C1・C2・C5 | no problem |
| D1・D4・D5・D6・D7 | no problem |
| F1・F2・F3・F4・F5・F6 | no problem |

E1〜E3 は R-1・R-2・R-6 に集約した。

## Summary

- **Blocker:** R-3、R-4、R-5、R-6、R-8、R-9、R-10（7件）
- Major: R-1、R-2、R-7、R-11（4件）
- Minor: R-12（1件）
- Findings Not Counted: 0件
- needs decision: なし
- Seams: 0件
- validate: exit 0
- **Implementation start: NO**
- Unconfirmed items: awamoride の過去9回の検証記録は未確認。今回の判定は原依頼とリポジトリ内の成果物・既存実装の照合に基づく。レビューの制約に従い、実装・テスト実行はしていない。

最大の問題は、**変更したい規則を追加した一方で、それと矛盾する既存規則が残っていること**。strict 検証は成功しているが、このままでは未検証だけが残る場合の修正指示や、未変更箇所で発見した原因の扱いが一意に決まらない。

## Fix Instructions

```text
/opsx-update converge-deep-verify-fixes
レビュー指摘のうち以下だけを変更の成果物に反映する。下にない変更をしない。intent.md を変更しない。

## Fix artifacts
- [R-1] proposal.md What Changes 1: 回帰テストの義務付けを CRITICAL に限定し、decided SPEC への拡張を取り除く（rule 1・5）。
- [R-2] proposal.md Modified Capabilities: 変更対象を delta の3要件に合わせる。「モデルへの指示で実現するシナリオに自動テストを求めない」「タスクの完了確認」「テストの実行と失敗の記録」は変更せず既存要件として参照する（rule 1）。
- [R-3] delta「修正指示と次の手順」: CRITICAL を検査するテスト不足の WARNING を修正対象の限定規則の例外とし、その CRITICAL と一緒に直して Not Fixing に載せない（rule 1）。
- [R-4] delta「修正指示の文の形」、design Decision 4、tasks 1.5: 修正項目・判断事項・未検証のすべてがない場合にだけ文を省略する。未検証だけでも既存の When done を含む文を出す（rule 1）。
- [R-5] design Decision 4、tasks 1.5: SKILL.md 内では B-1 の指紋計算コマンドを再利用し、生成する When done には対象 change 名を入れた実行可能なコマンドそのものを掲載する。確認条件も単なる言及ではなく掲載指示の確認にする（rule 1）。
- [R-6] delta「再検証モードで判定に数える範囲」、design Risks、tasks 1.4: 未解消 CRITICAL の原因指摘の統合を未変更箇所・基点不明時の計上外規則より優先する。既存シナリオにも例外を反映する。別原因の新指摘は変更有無・停止条件による既存判定を維持する。Reverification Mode の手順6だけでなく競合する冒頭・手順も対象とする（rule 1・2）。
- [R-7] delta「再検証モードで判定に数える範囲」、tasks 1.3: 構造的修正の条件を、同じ CRITICAL が前回と今回の双方で未解消または悪化と明記する（rule 1）。
- [R-8] delta、design Decision 2、tasks 1.3: 構造的修正でも入力と経路の一覧は作り、回帰テストには Decision 1 と同じ除外条件を適用する。自動テスト不能の場合だけ理由を書く（rule 1・2）。
- [R-9] delta の MODIFIED Requirements: 現行要件の「1 本の文」「ID だけ」「項目だけ」「同じ行に置き理由」「file:line」など今回変更しない制約を復元する。既存の見出しと全シナリオを維持する（rule 1・2）。
- [R-10] tasks 2.1: bundled-skills.test.ts:633,879 の既存 version 期待値を 1.22 に追従させる作業を含める。既存検査を弱めずに本文確認テストを追加する（rule 1・4）。
- [R-11] tasks 1.6: git diff HEAD を使わず、編集前に読み取った対象節・見出し・欄と編集後の本文を比較する確認にする（rule 1）。
- [R-12] proposal.md What Changes: 既存の修正対象・計上範囲が変わる項目に **BREAKING** を明記する（rule 2）。

## When done
- 範囲の基準は intent.md とする。基準から辿れない変更は足さず、次の候補として報告する。
- openspec validate converge-deep-verify-fixes --strict を実行し、項目ごとに変更したファイルと結果を報告する。
- git 操作、openspec archive、openspec sync をしない。
```