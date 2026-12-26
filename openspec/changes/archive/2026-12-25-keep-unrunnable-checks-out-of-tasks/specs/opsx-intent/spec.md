# Spec Delta

## ADDED Requirements

### Requirement: 完了基準から実行不能な確認を除外する

スキルは、apply の run で実行できない確認を `intent.md` の `In scope` と `Completion Criteria` に書いてはならない。(MUST NOT) 対象は、別ホスト・新しいコンテナや VM・実ブラウザの用意、人の操作、後の工程（レビュー・深い検証・archive・リリース）の結果を必要とする確認とする。(MUST) リポジトリのコマンドやスクリプトで apply の run から用意できるもの、成果物に実行できると書かれているものは対象に当たらない。(MUST NOT) 元の依頼がその確認を明示して求めている場合に限り、例外的に書くことができる。(MUST)

#### Scenario: 実装の環境で実行できない確認は完了基準に書かない

- **WHEN** 元の依頼に新しい rootless Podman での実測やスキル本文の変更に対する実機観測 5 項目が含まれ、明示して求められていない
- **THEN** `intent.md` の `In scope` と `Completion Criteria` にその確認は書かれず、apply の run で実行できる確認だけが書かれる

#### Scenario: 元の依頼が明示して求める確認は残す

- **WHEN** 元の依頼が新しいコンテナでの実測を完了条件として明示して求めている
- **THEN** その確認は `intent.md` の `In scope` と `Completion Criteria` に書かれる
