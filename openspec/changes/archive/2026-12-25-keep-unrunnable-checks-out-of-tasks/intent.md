## Anchor

1. apply の run で実行できない確認がタスクの完了条件に入り、深い検証が同じ FAIL を繰り返す問題を直す。
2. 変更対象は同梱スキル 3 本の SKILL.md（version も上げる）、test/bundled-skills.test.ts、openspec/config.yaml、openspec/failure-patterns.md だけ。
3. レビュー（sprt-opsx-review-change の D2）は apply の run で実行できるかを成果物の文面だけで判定し、該当を Major・mechanical として置換と `## Workflow follow-up` への移動に固定する。
4. 意図（sprt-opsx-intent）は、3 の「当たるもの」を In scope と Completion Criteria に書かない。元の依頼が明示して求めている場合だけ書いてよい。
5. 深い検証（sprt-opsx-verify-deep）は条件 a〜c をすべて満たすタスクを修正先 `Documents only` の WARNING とし、`## Workflow follow-up` への移動を推奨する。
6. 実機観測はあれば証拠に加えてよいが求めない。自動テストの追加を求めない規則は変えない。
7. spec は 3 対象への ADDED 要件が中心で、MODIFIED は今の文と矛盾する要件だけにする。要件文は 500 字以内、既存のシナリオ見出しと名前は消さず変えない。

## In and Out of Scope

- 3 本のスキル本文の規定改訂と version 引き上げ
- test/bundled-skills.test.ts の規定と版固定の更新（新規テストファイルは作らない）
- openspec/config.yaml の rules.tasks への 1 行追加
- openspec/failure-patterns.md の「指定環境と代替実測の混同」行だけの修正
- 検証は `cd packages/spirits && bun test`、`bun run check`、`openspec validate keep-unrunnable-checks-out-of-tasks --strict` の 3 つ

### Out of scope

- モデルを動かす実機観測。この変更自身も、本文の規定と test/bundled-skills.test.ts で確かめる。利用者の決定。
- 判定の種類（FAIL / BLOCKED / UNVERIFIED / PASS WITH WARNINGS / PASS）と、テストを実行できないときの未検証の扱い。
- sprt-opsx-apply、レポートの保存、失敗の型の記録処理、TypeScript の実装。
- 過去の change の成果物。

## Completion Criteria

- 3 本の SKILL.md に 1・2・3 の規則が ADDED 要件として入り、version が上がっている
- `cd packages/spirits && bun test` が通る
- `bun run check` が通る
- `openspec validate keep-unrunnable-checks-out-of-tasks --strict` が通る
- openspec/config.yaml と openspec/failure-patterns.md の指定箇所だけが変わっている

## Open Questions

なし

## Original Request

````
keep-unrunnable-checks-out-of-tasks 実装の環境で実行できない確認がタスクの完了条件に入り、深い検証が同じ FAIL を繰り返す問題を直す。 ## 背景（確認済みの事実） - v0.10.3 の fix-release-dir-commit-cross-device では、タスク 2.2 が新しい rootless Podman での実測を求めた。開発環境自体がコンテナで podman も権限も無く、2 回目以降の深い検証 4 回は CRITICAL が 2.2 だけだった。 - v0.10.4 の add-numbered-review-reports では、タスク 3.1 がスキル本文の変更に実機観測 5 項目を求め、同じ形で差し戻された。 - 原因は 2 つ。レビューの D2 は検証方法が書いてあるかだけを見て、実行できるかを見ない。深い検証は未完了タスクを必ず CRITICAL にし、修正先を apply に固定するので、実行できない確認を終わらせる出口が無い。 ## 決めたこと ### 1. レビュー（sprt-opsx-review-change の D2） - タスクの検証が apply の run の中で実行できるかを見る観点を足す。 - 当たるもの: 別ホスト・新しいコンテナや VM・実ブラウザの用意、人の操作、後の工程（レビュー・深い検証・archive・リリース）の結果を必要とする検証。 - 当たらないもの: リポジトリのコマンドやスクリプトで apply の run から用意できるもの、実行できると成果物に書かれているもの。 - 判断は成果物の文面だけで行い、環境を調べるコマンドは足さない。 - 指摘は Major・mechanical とし、Q にしない。修正方向は 1 つに固定する: 同じ挙動を apply の run で確かめられる検証に置き換え、残りはチェックボックスを付けずに tasks.md 末尾の `## Workflow follow-up` に、未確認の事実として書く。 ### 2. 意図（sprt-opsx-intent） - 1 の「当たるもの」に当たる確認を、In scope と Completion Criteria に書かない。元の依頼が明示して求めている場合だけ書いてよい。 ### 3. 深い検証（sprt-opsx-verify-deep） - 次をすべて満たすタスクは、CRITICAL でも未検証でもなく、修正先 `Documents only` の WARNING にする。 a. 実装が見つかり、関係する差分 spec の挙動は B-2・B-3 で確認できている。 b. 残りが、この環境で実行できない確認だけである。実行できないことを、今回の run のコマンドと結果、または後の工程を待つというタスクの文言で示せる。 c. strict 検証・全テスト・must 規約の検査ではない。これらは今までどおり扱う。 - 推奨は 1 つに固定する: その確認を `## Workflow follow-up` に移し、確かめたことと未確認のことを書く。タスク全体がその確認だけなら、行ごと移す。 - `Fix Instructions` で、その確認の実行を指示しない。 - チェックが `[ ]` でも `[x]` でも同じ扱いにする。再検証モードでも同じ基準で判定する。 - intent.md や design に同じ確認が書かれていても同じ扱いにする。intent.md は変えず、利用者にも聞かない。design の古い記述は同じ WARNING で直す。 - a〜c を 1 つでも満たさなければ、今までどおり CRITICAL にする。 - 停止条件の「未完了タスク」には、`Workflow work` と並ぶ例外として書く。 ### 4. モデルへの指示で実現するシナリオ（レビューと深い検証の両方） - 本文に規定があれば検証済みとして扱う。実機での観測は、あれば証拠に加えてよいが、求めない。 - 自動テストの追加を求めない規則は変えない。 ### 5. このリポジトリの設定 - openspec/config.yaml の rules.tasks に、検証方法は apply の run の中で実行できるものにする、という 1 行を足す。 - openspec/failure-patterns.md の「指定環境と代替実測の混同」の行だけを直す。段階に propose を足し、回避の文を「実装の環境で実行できない確認はタスクの完了条件に入れず、代わりに実行できる確認を書き、残りは未確認の事実として Workflow follow-up に書く。」にする。型の名前・change 名・日付は変えない。 ## spec の書き方 - 対象は opsx-intent、sprt-opsx-review-change、sprt-opsx-verify-deep の 3 つ。 - 1・2・3 の規則は、それぞれの spec に ADDED の要件として書く。 - MODIFIED にするのは、今の文と矛盾する要件だけにする。 - 深い検証: 「タスクの完了確認」「機械的な停止条件」「要件とシナリオの意図確認」「検証レポートの出力」「モデルへの指示で実現するシナリオに自動テストを求めない」 - レビュー: 「モデルへの指示で実現するシナリオに自動テストを求めない」 - MODIFIED では、既存のシナリオ見出しを消さず、名前も変えない。実機観測が無くても受理することは、新しいシナリオとして足す。 - 要件文は 500 字以内にする。「検証レポートの出力」は今 500 字、「意図ファイルの内容」は 489 字なので、後者には足さず ADDED の要件にする。 - シナリオには、上の 2.2 と 3.1 の形を例に使う。 ## Out of scope（intent.md にもこのまま書く） - モデルを動かす実機観測。この変更自身も、本文の規定と test/bundled-skills.test.ts で確かめる。利用者の決定。 - 判定の種類（FAIL / BLOCKED / UNVERIFIED / PASS WITH WARNINGS / PASS）と、テストを実行できないときの未検証の扱い。 - sprt-opsx-apply、レポートの保存、失敗の型の記録処理、TypeScript の実装。 - 過去の change の成果物。 ## タスクの条件 - 変更するのは、同梱スキル 3 本の SKILL.md（version も上げる）、test/bundled-skills.test.ts、openspec/config.yaml、openspec/failure-patterns.md だけにする。 - テストは、変えた規定と版の固定を今の本文に合わせる。新しいテストファイルは作らない。 - 検証は `cd packages/spirits && bun test`、`bun run check`、`openspec validate keep-unrunnable-checks-out-of-tasks --strict` の 3 つにする。 - git 操作、archive、sync、深い検証の実行をタスクに入れない。
````
