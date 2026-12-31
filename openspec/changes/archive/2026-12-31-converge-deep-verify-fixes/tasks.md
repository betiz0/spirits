# Tasks

## 1. SKILL.md の本文変更（4 点と metadata.version）

待つグループ: なし

- [x] 1.1 SKILL.md の metadata.version を 1.21 から 1.22 に上げる。検証: `rg -n 'version: "1.22"' packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が 1 行出る
- [x] 1.2 変更 1（回帰テストの容認）を `### Fix Instructions` に書く。CRITICAL の項目に修正前に失敗し修正後に通る回帰テストを含めること、定型文「下に無い修正・リファクタ・テストの追加をしない」は残して項目に書いたテストは禁止の対象外とすること、その CRITICAL を検査するテストの不足が WARNING にあれば一緒に直すこと、対象外（文書だけの修正・モデルへの指示文で実現するシナリオ・自動テストにできないもの）と最後の場合の理由記載を既存の文の置き換えで書く。検証: `rg -n 'test addition not listed below|fails before|passes after' packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が該当行を出し、`### Fix Instructions` の段落に含まれる
- [x] 1.3 変更 2（繰り返し未解消 CRITICAL の構造記述）を `## Reverification Mode` に書く。前回と今回の双方で未解消か悪化だった CRITICAL には反例ごとの修正を書かず、原因の構造・置き換え方・維持する挙動・同じ条件を破り得る入力と経路の一覧を書き、一覧を回帰テストの対象にすること、一覧へのテスト追加には対象外（文書だけの修正・モデルへの指示文で実現するシナリオ・自動テストにできないもの）が適用され自動テストにできない場合だけ理由を書くこと、必要なら design.md の Decision を直し範囲の基準を超えないことを既存の文の置き換えで書く。検証: `rg -n 'structure of the cause|regression tests' packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が `## Reverification Mode` の節に該当行を出す
- [x] 1.4 変更 3（原因指摘の統合）を `## Reverification Mode` の冒頭の計上範囲の段落、手順 3 と 6 に書く。未解消の CRITICAL の原因に当たる新しい指摘は、未変更箇所でも基点が取れない場合でも `Out of reverification scope` にせずその CRITICAL に統合して判定に数えることを、既存の文の置き換えで書く。別原因の新指摘は変更有無と機械的な停止条件による既存の計上規則を維持する。検証: `rg -n 'Out of reverification scope' packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` の該当行に統合の文言が含まれる
- [x] 1.5 変更 4（未検証時の suite-run.log 指示）を `### Fix Instructions` の `## When done` に書く。全体テストか検査が未検証の場合、suite-run.log の作成と、Phase B-1 の指紋の計算コマンドを当該 change 名を入れた実行可能な形で掲載することを書く。直す項目も判断事項も無くても未検証が残る場合は When done を含む文を出し、文を省略できるのは直す項目・判断事項・未検証のいずれも無い場合だけにする。ほかの変更をすべて終えてから実行し、実行の前後で指紋が一致したときだけ 1 行目に指紋、続けてコマンドと結果を書くことを既存の文の置き換えで書く。検証: `rg -n 'suite-run.log' packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` が `## When done` の近辺に該当行を出し、指紋の計算コマンド本体（`change=<change>` の跡を当該 change 名で置き換えた形）が含まれる
- [x] 1.6 「決め方の規則」（`## Deciding Rules`）とレポートの見出し・欄（`## Output Format` の見出し構造）が変わっていないことを確認する。変更 1・2 の例外は規則 4 の本体ではなく Fix Instructions と Reverification Mode の側に書く。検証: タスク 1.2〜1.5 の編集前に控えた `## Deciding Rules` 節と `## Output Format` の見出し行の抜粋と、編集後の SKILL.md の同じ箇所を突き合わせ、一致することを確認する（git コマンドは使わない）

## 2. bundled-skills.test.ts への確認テスト追加

待つグループ: 1

- [x] 2.1 `packages/spirits/test/bundled-skills.test.ts` に、4 点の規則（回帰テストの容認と対象外、構造記述、原因指摘の統合、When done の suite-run.log 指示）が sprt-opsx-verify-deep の SKILL.md 本文にあることの確認テスト 1 本を追加し、既存 2 件の version 期待値（`version: "1.21"` → `version: "1.22"`）を追従させる。検証: `cd packages/spirits && bun test test/bundled-skills.test.ts` が失敗 0 で、追加したテストと更新した version 期待値のテストが実行される

## 3. 統合検証

待つグループ: 1, 2

- [x] 3.1 `openspec validate converge-deep-verify-fixes --strict` が成功する。検証: 同コマンドの exit code 0
- [x] 3.2 型検査が通る。検証: `cd packages/spirits && bun run check`（`tsc --noEmit`）の exit code 0
- [x] 3.3 全体テストが通る。検証: `cd packages/spirits && bun test` が失敗 0（bundled-skills.test.ts の新規テストを含む）
