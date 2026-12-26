# Design

## Context

同梱スキル 3 本（`sprt-opsx-intent`、`sprt-opsx-review-change`、`sprt-opsx-verify-deep`）は、`packages/spirits/src/harness/bundled-skills/` に SKILL.md として置かれ、`packages/spirits/test/bundled-skills.test.ts` が本文の規定を固定し、レビューと深い検証の既存ケースは frontmatter の version も固定している。意図スキルの既存ケースは版を固定していないため、`version: "1.2"` のアサーションを追加する。 motivation は proposal.md - Why にあり、ここでは制約だけを記す。

- 変更対象は 3 本の SKILL.md、test/bundled-skills.test.ts、openspec/config.yaml、openspec/failure-patterns.md の 6 ファイルに限定される（intent.md Anchor 2）。
- `openspec/specs/` の現行要件文は ADDED なら 500 字以内、MODIFIED は全シナリオ見出しを保持する必要がある。「検証レポートの出力」は現行 500 字、「意図ファイルの内容」は 489 字。
- 製品アーキテクチャの一次根拠は `docs/spirits-design.md`、同梱スキルの扱いは `docs/architecture/convention-registry.md`。本変更は新規の層・interface・拡張点・外部依存を追加せず、ホストartifact の公開 exports にも触れないため、ホスト版の実測に依存する決定は無い。

## Goals / Non-Goals

**Goals:**
- apply の run で実行できない確認が、intent の完了基準・レビューの指摘・深い検証の停止条件のいずれにも植え付けられないようにする。
- 既に実行不能な確認だけが残ったタスクに、apply へ差し戻さず文書側で閉じる出口を与える。

**Non-Goals:**
- 判定の種類（FAIL / BLOCKED / UNVERIFIED / PASS WITH WARNINGS / PASS）と、テストを実行できないときの未検証の扱いの変更。
- `sprt-opsx-apply`、レポート保存、失敗の型の記録処理、TypeScript 実装、過去の change の成果物。
- モデルを動かす実機観測。本変更自身は本文の規定と `test/bundled-skills.test.ts` で確かめる。

## Decisions

### D1. レビュー D2 は文面だけで判定し、深い検証は条件 a〜c の証拠で判定する

- 選択肢: (a) レビュー D2 は成果物の文面だけから apply の run 内で実行できるかを判定し、深い検証は条件 a〜c、特に b の「今回の run のコマンドと結果、または後の工程を待つというタスクの文言」で実行不能を立証する。(b) レビューと深い検証の両方で成果物の文面だけで実行不能とみなし、深い検証でも実行不能の証拠を要求しない。
- 理由: (a) を採る。レビューは読み取り専用で、環境コマンドを足すと同じ change がホストごとに別の判定を受け、v0.10.3・v0.10.4 のような差し戻しの繰り返しが再発する。「別ホスト・新コンテナ/VM・実ブラウザ・人の操作・後の工程の結果」を当たるものとして列挙し、「apply の run から用意できるもの」「実行できると書かれているもの」を当たらないものとして列挙して、文面だけで線を引く。深い検証では、a で実装と B-2・B-3、b で今回の run のコマンドと結果などの証拠、c で例外外であることを確かめてから WARNING とし、未実施や別環境待ちの記載だけでは WARNING にしない。

### D2. 実行不能な残確認だけのタスクは `Documents only` の WARNING にする

- 選択肢: (a) a〜c を満たすタスクを CRITICAL でも未検証でもなく、修正先 `Documents only` の WARNING にし、`## Workflow follow-up` への移動だけを推奨する。(b) `UNVERIFIED` に留めて別環境での実行を待つ。(c) タスクをチェック済みとして通過させる。
- 理由: (a) を採る。(b) は判定の種類と未検証の扱いを変えるため Out of scope に抵触し、(c) は実行していない確認を完了と偽る。(a) なら `Fix Instructions` で確認の実行を指示せず、`[ ]` / `[x]` と再検証モードでも同じ基準で扱える。a〜c の a で「実装と B-2・B-3 による差分 spec の挙動確認」を必須にし、c で strict 検証・全テスト・`must` 規約を例外から外すことで、実装不良の隠蔽を防ぐ。

### D3. 既存要件の 500 字制限を守り、CONFLICT する文だけ MODIFIED にする

- 選択肢: (a) 矛盾する 5 件（深い検証）と 1 件（レビュー）だけ MODIFIED にし、意図の新規則と 2 件の実行可能性規則は ADDED にする。(b) 「意図ファイルの内容」（489 字）にも新規則を追記する。(c) 既存要件を大幅に書き換えて統合する。
- 理由: (a) を採る。(b) は 500 字制限に反し、(c) は「既存のシナリオ見出しを消さず名前も変えない」という条件と、MODIFIED を矛盾箇所だけに絞る条件に反する。「検証レポートの出力」は現行 500 字なので、冒頭の「スキルは検証結果をレポート出力する。(SHALL) 節は」を「スキルは … を含むレポートを出力する。(MUST)」にまとめ、本文規定だけで数える文を入れても 497 字に収める。

### D4. モデルへの指示で実現するシナリオは本文規定だけで受理する

- 選択肢: (a) 本文に規定があれば検証済みとし、実機観測はあれば証拠に加えてよいが求めない。(b) 実機観測を必須とし、観測不能なときだけ Findings Not Counted に回す。
- 理由: (a) を採る。本変更自身が実機観測を Out of scope としているため、(b) では自分のスキル要件を満たせない。自動テストの追加を求めない既存規則はそのまま維持する。

### D5. 既存テストの版固定を更新し、意図スキルには版固定を追加する

- 選択肢: (a) 3 本の SKILL.md の frontmatter version をマイナー 1 段階上げ（`sprt-opsx-intent`: `1.1` → `1.2`、`sprt-opsx-review-change`: `1.9` → `1.10`、`sprt-opsx-verify-deep`: `1.19` → `1.20`）、test/bundled-skills.test.ts の既存の版固定（レビュー `version: "1.9"`、深い検証 `version: "1.19"`）を新しい値に更新し、意図スキルの既存ケースには `version: "1.2"` のアサーションを追加する。(b) version を据え置く。
- 理由: (a) を採る。配布されるスキル本文が変わるため、版固定を上げないと既存テストと配布物の対応が壊れる。新規テストファイルは作らず、既存の `bun test` ケースに規定と版の固定を追記する。

## Risks / Trade-offs

- [Risk] 実行不能な確認の線引きが甘く、2.2 / 3.1 と同じ差し戻しが続く → Mitigation: レビュー D2 は当たるもの・当たらないものの列挙で文面だけ判定し、深い検証は条件 a〜c、特に b の今回の run のコマンドと結果による証拠で判定する。2.2・3.1 のシナリオもその証拠を GIVEN に固定する。
- [Risk] 実行可能な確認まで実行不能として除外され、実装不良が見逃される → Mitigation: 深い検証の条件 a で実装と B-2・B-3 の確認を、条件 b で今回の run のコマンドと結果、または後の工程を待つというタスクの文言による実行不能の立証を必須とし、条件 c で strict 検証・全テスト・`must` 規約を対象外にする。
- [Risk] 本文更新後に既存テストの文字列固定がずれる → Mitigation: 検証を `cd packages/spirits && bun test`、`bun run check`、`openspec validate keep-unrunnable-checks-out-of-tasks --strict` の 3 つに固定し、タスクの完了条件に置く。

## Migration Plan

不要。設定とスキル本文のみの変更で、データ移行や後方互換処理は発生しない。

## Open Questions

なし
