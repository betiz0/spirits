# Proposal

## Why

深い検証（sprt-opsx-verify-deep）と修正の往復が収束しない。awamoride の add-models-json では検証を 9 回繰り返しても PASS しなかった。原因は、修正指示がテスト追加を禁じ最小修正だけが続くこと、構造的な原因が `Out of reverification scope` で計上外になること、全体テストの未検証が続くことの 3 つで、いずれも SKILL.md の指示文の問題である（A1, A3, A5, A6）。

## What Changes

SKILL.md `sprt-opsx-verify-deep` の文言だけを変える（src の実装コードは変えない。A1）。下記 1〜4 は、既存の SKILL.md の指示文の挙動（生成される Fix Instructions の文の形、再検証モードの計上範囲と CRITICAL の扱い）を変える **BREAKING** 変更である。

1. Fix Instructions の直す項目のうち CRITICAL に、修正前に失敗し修正後に通る回帰テストを含める。定型文の禁止は「下に無い修正・リファクタ・テストの追加をしない」のままとし、項目に書いたテストは禁止の対象外であることを明示する（A2, A3）。その CRITICAL を検査するテストの不足が WARNING にあったら一緒に直す。文書だけの修正、モデルへの指示文で実現するシナリオ、自動テストにできないものは対象外とし、最後の場合だけ理由を書く（A4）。
2. 再検証モードで、未解消か悪化の CRITICAL が前回レポートでも未解消か悪化だった場合、反例ごとの修正を書かず、原因の構造・置き換え方・維持する挙動・同じ条件を破り得る入力と経路の一覧を書き、一覧を回帰テストの対象にする。必要なら design.md の Decision も直す（範囲の基準は超えない。A5）。
3. 未解消の CRITICAL の原因に当たる新しい指摘は `Out of reverification scope` の `Findings Not Counted` にせず、その CRITICAL に統合する（A6）。
4. 全体テストか検査が未検証なら、Fix Instructions の `## When done` に suite-run.log の作成と Phase B-1 の指紋の計算コマンドを載せる。ほかの変更をすべて終えてから実行し、実行の前後で指紋が一致したときだけ、1 行目に指紋、続けてコマンドと結果を書かせる（A7）。

守ること: 「決め方の規則」の節は変えない（sprt-opsx-review-change と同文）。変更 1 と 2 は規則 4 の例外として Fix Instructions と Reverification Mode の側に書く（A8）。レポートの見出しや欄を増やさない。既存の文を置き換えられる所は置き換え、本文の増加を抑える。新しい設定・コマンド・ツールを足さない。git 操作・archive・sync をしない（A9）。検証は `openspec validate converge-deep-verify-fixes --strict`、`tsc --noEmit`、`bun test`（A10）。

## Capabilities

### New Capabilities

- なし

### Modified Capabilities

- `sprt-opsx-verify-deep`: Fix Instructions の直す項目と定型文の禁止（「修正指示と次の手順」「修正指示の文の形」）、再検証モードで判定に数える範囲と未解消 CRITICAL の扱い（「再検証モードで判定に数える範囲」）の要件を変更する。

## Impact

- 対象ファイル:
  - `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md`（metadata.version を 1.21 → 1.22 に上げる。A1）
  - `openspec/specs/sprt-opsx-verify-deep/spec.md` への delta spec（4 点と食い違う要件だけを MODIFIED。A1）
  - `packages/spirits/test/bundled-skills.test.ts`（4 点の規則が SKILL.md 本文にあることの確認だけを追加。A1）
- ホストの公開面への依存（使う exports）: 変更なし。同梱スキルは extension bundle のファイルとして配布されるだけで、実行時に新たな API を使わない。
- 固定値・配布物への影響: なし。SKILL.md は bundle に含まれる文書であり、バイナリやインストーラは変わらない。
- 依存の追加・削除: なし。
