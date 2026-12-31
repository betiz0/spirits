# Intent

## Anchor

1. 深い検証（sprt-opsx-verify-deep）と修正の往復が収束しない問題を直す。変更は SKILL.md の文言だけとし、src の実装コードは変えない。
2. Fix Instructions の CRITICAL には、修正前に失敗し修正後に通る回帰テストを含める。
3. 定型文の禁止は「下に無い修正・リファクタ・テストの追加をしない」のままにし、項目に書いたテストは認める。
4. その CRITICAL を検査するテストの不足が WARNING にあれば一緒に直す。文書だけの修正、モデルへの指示文で実現するシナリオ、自動テストにできないものは除き、最後の場合は理由を書く。
5. 再検証で未解消か悪化の CRITICAL が前回のレポートでも未解消か悪化だった場合は、反例ごとの修正を書かず、原因の構造・置き換え方・維持する挙動・同じ条件を破り得る入力と経路の一覧を書き、一覧を回帰テストの対象にする。必要なら design.md の Decision も直すが、範囲の基準は超えない。
6. 未解消の CRITICAL の原因に当たる新しい指摘は Out of reverification scope にせず、その CRITICAL に統合する。
7. 全体テストか検査が未検証なら、When done に suite-run.log の作成と Phase B-1 の指紋の計算コマンドを載せる。ほかの変更をすべて終えてから実行し、実行の前後で指紋が一致したときだけ、1 行目に指紋、続けてコマンドと結果を書かせる。
8. 「決め方の規則」の節は変えない（sprt-opsx-review-change と同文）。変更 1 と 2 は規則 4 の例外として、Fix Instructions と Reverification Mode の側に書く。
9. レポートの見出しや欄を増やさない。既存の文を置き換えられる所は置き換え、本文の増加を抑える。新しい設定・コマンド・ツールを足さない。git 操作・archive・sync をしない。
10. 検証は openspec validate converge-deep-verify-fixes --strict、tsc --noEmit、bun test で行う。

## In and Out of Scope

In scope:
- packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md の本文変更（metadata.version を 1.22 に上げる）
- openspec/specs/sprt-opsx-verify-deep/spec.md への delta spec（上の 4 点と食い違う要件だけを MODIFIED にする）
- packages/spirits/test/bundled-skills.test.ts に、4 点の規則が SKILL.md 本文にあることの確認テストを追加
- 変更 1 と 2 は規則 4 の例外として Fix Instructions と Reverification Mode の側に書く

Out of scope:
- src の実装コードの変更
- 「決め方の規則」の節の変更
- レポートの見出しや欄の追加
- 新しい設定・コマンド・ツールの追加
- git 操作・archive・sync
- 変更 3 と 4 を「決め方の規則」や他の節に書くこと（Fix Instructions と Reverification Mode、When done の側にのみ書く）

## Completion Criteria

- `openspec validate converge-deep-verify-fixes --strict` が成功する。
- `tsc --noEmit` が成功する。
- `bun test` が成功する（bundled-skills.test.ts の新規確認テストを含む）。
- SKILL.md の metadata.version が 1.22 に上がっている。
- delta spec に、4 点と食い違う要件だけが MODIFIED として載っている。
- 「決め方の規則」の節とレポートの見出し・欄の構成が変わっていない。

## Open Questions

- 要求が背景として挙げる awamoride の記録（/home/betiz/projects/awamoride/openspec/changes/add-models-json/d-verify1.md〜d-verify9.md）は、このマシンから読めない。提案の背景と design の根拠を要求の記述だけで書いてよいか。
- 変更 2 の回帰テストの一覧を「対象」に含めるとき、B-3 の「モデルへの指示で実現するシナリオに自動テストを求めない」との関係をどこまで書くか。

## Original Request

```
converge-deep-verify-fixes 深い検証（sprt-opsx-verify-deep）と修正の往復が収束し
ない問題を直す変更を提案する。
この run では提案の成果物だけを作り、実装はしない。
## 背景
awamoride の add-models-json では、深い検証を9回行っても PASS しなかった。修正指示がテスト追加を禁じ、最小の修正が続き、構造的な原因（X-5）は計上外になり、
全体テストは毎回未検証だった。
記録: /home/betiz/projects/awamoride/openspec/changes
/add-models-json/d-verify1.md〜d-verify9.md
## 変更内容（SKILL.md の文言だけ。src の実装コードは変えない）
1. Fix Instructions の CRITICAL には、修正前に失敗し修正後に通る回帰テストを含める。
定型文の禁止は「下に無い修正・リファクタ・テストの
追加をしない」とし、項目に書いたテストは認める。
その CRITICAL を検査するテストの不足が WARNING にあれば、一緒に直す。
文書だけの修正、モデルへの指示文で実現するシナリオ
、自動テストにできないものは除き、最後の場合は理由を
書く。
2. 再検証で未解消か悪化の CRITICAL が、前回のレポートでも未解消か悪化だった場合は、反例
ごとの修正を書かない。
原因の構造、置き換え方、維持する挙動、同じ条件を破
り得る入力と経路の一覧を書き、一覧を回帰テストの対象
にする。
必要なら design.md の Decision も直す。範囲の基準は超えない。
3. 未解消の CRITICAL の原因に当たる新しい指摘は、Out of reverification scope にせず、その CRITICAL に統合する。
4. 全体テストか検査が未検証なら、When done に suite-run.log の作成を入れ、Phase B-1 の指紋の計算コマンドを載せる。
ほかの変更をすべて終えてから実行し、実行の前後で指
紋が一致したときだけ、1行目に指紋、続けてコマンドと結
果を書かせる。
## 対象
- packages/spirits/src/harness/bundled-skills/sprt-op
sx-verify-deep/SKILL.md（metadata.version も上げる）
- openspec/specs/sprt-opsx-verify-deep/spec.md への delta spec（上の4点と食い違う要件だけを MODIFIED にする）
- packages/spirits/test/bundled-skills.test.ts（4点の
規則が本文にあることの確認だけを足す）
## 守ること
- 「決め方の規則」の節は変えない（sprt-opsx-review-ch
ange と同文）。1と2は規則4の例外として、
Fix Instructions と Reverification Mode の側に書く。
- レポートの見出しや欄を増やさない。既存の文を置き換
えられる所は置き換え、本文の増加を抑える。
- 新しい設定、コマンド、ツールを足さない。git 操作、archive、sync をしない。
- 検証は openspec validate converge-deep-verify-fixes --strict、tsc --noEmit、bun test で行う。
```
