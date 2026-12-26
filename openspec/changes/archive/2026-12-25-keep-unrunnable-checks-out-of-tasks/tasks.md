# Tasks

## 1. 意図スキルの本文と検証

- [x] 1.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-intent/SKILL.md` の `metadata.version` を `1.1` から `1.2` に上げ、`In and Out of Scope` と `Completion Criteria` に apply の run で実行できない確認を書かない規則（元の依頼が明示して求める場合の例外を含む）を追加し、同内容のアサーションと `version: "1.2"` の固定を `packages/spirits/test/bundled-skills.test.ts` の既存ケースに追加して `cd packages/spirits && bun test` が通ることを確認する

## 2. レビュースキルの本文と検証

- [x] 2.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md` の `metadata.version` を `1.9` から `1.10` に上げ、D2 に apply の run での実行可能性判定（当たるもの・当たらないもの、成果物の文面のみで環境コマンドを足さない、Major・mechanical で Q にしない、実行可能な検証への置換と `## Workflow follow-up` への移動）と本文規定のみの受理を追加し、`packages/spirits/test/bundled-skills.test.ts` の版固定 `version: "1.9"` と D2 のアサーションを合わせて `cd packages/spirits && bun test` が通ることを確認する

## 3. 深い検証スキルの本文と検証

- [x] 3.1 `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md` の `metadata.version` を `1.19` から `1.20` に上げ、a〜c を満たすタスクの `Documents only` WARNING 化、`Workflow work` と並ぶ停止条件の例外、`## Workflow follow-up` への移動の推奨と `Fix Instructions` での実行指示の禁止、`[ ]` / `[x]` と再検証モード、intent.md と design の同じ扱い、B-2・B-3・レポート集計・自動テスト要求の本文規定のみの受理を追加し、`packages/spirits/test/bundled-skills.test.ts` の版固定 `version: "1.19"` と新規定のアサーションを合わせて `cd packages/spirits && bun test` が通ることを確認する

## 4. リポジトリ設定

- [x] 4.1 `openspec/config.yaml` の `rules.tasks` に、検証方法は apply の run の中で実行できるものにするという 1 行を追加し、指定箇所の編集結果を確認して `openspec validate keep-unrunnable-checks-out-of-tasks --strict` が終了コード 0 になることを確認する
- [x] 4.2 `openspec/failure-patterns.md` の「指定環境と代替実測の混同」行だけを、段階に `propose` を足し、回避の文を「実装の環境で実行できない確認はタスクの完了条件に入れず、代わりに実行できる確認を書き、残りは未確認の事実として Workflow follow-up に書く。」に変えて修正し、型の名前・change 名・日付と他の行が変わらないことを確認したうえで `openspec validate keep-unrunnable-checks-out-of-tasks --strict` が終了コード 0 になることを確認する

## 5. 統合検証

- [x] 5.1 `cd packages/spirits && bun test`、`bun run check`、`openspec validate keep-unrunnable-checks-out-of-tasks --strict` の 3 つを実行し、いずれも終了コード 0 になることを確認する
