## Anchor

1. rlm は同じ REPL 内で直列に動く。初回レビューと深い検証の読むだけの観点を複数の子エージェントに分けて同時に見させる。
2. `rlm(prompt, { parallel: true })` を足す。値は真偽値だけを受け付け、それ以外は既存の引数検証どおり例外にする。
3. `parallel: true` は同じ REPL で同時に 4 つまで動き、5 つ目からは空きを待つ。4 は固定値で設定は作らない。
4. 未指定または false は今までどおり 1 つずつ動き、`parallel: true` の呼び出しとは互いに待ち合わせない。
5. 1 つの子が失敗してもほかの子は止めない。親セルの中断と timeout は動いている子すべてと待機中の呼び出しに届く。
6. 実行時間上限、深度、モデルの決め方、rlm_usage の記録は変えない。子のツール呼び出し回数の上限は全 rlm で 50 から 100 に上げる。
7. tsrepl のツール説明に、`parallel` は読むだけの子に使うこと、同時に動く数、指定しなければ直列であることを書く。
8. 2 つのスキルに共通の規則: tsrepl のツール説明に `parallel` の案内があるときだけ観点を分け、無い環境では今までどおり 1 人で全観点を見る。
9. 親が準備を終えてから 1 つのセルで `Promise.allSettled` を使い、`rlm(prompt, { parallel: true, maxDepth: 1 })` で子を起動する。
10. 子へ渡すのは SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た観点別情報とし、観点の本文は prompt に写さない。
11. 子の禁止はファイルの作成と変更、テストの実行、担当外の観点の指摘。子が返すのは観点ごとの場所、問題 1 文、根拠、確信の度合いとし、問題が無い観点は「問題なし」、重大度・ID・直し方は書かせない。
12. 親は子の指摘の根拠を自分で開いて確かめてから採り、重複の整理、重大度、判定、レポートを行う。例外・打ち切り・途中結果の観点は親が自分で見て、子を起動し直さない。
13. sprt-opsx-review-change は Phase 1 だけを「A・B」「C・D」「F」の 3 つに分け、Pre-collection、E、Intent の照合、Phase 2 は親が見る。
14. sprt-opsx-verify-deep は通常モードだけを「B-2・B-3」「B-4・B-5」「B-7」の 3 つに分ける。順序は Phase A、B-0、B-1、子の起動、残りとし、B-1 のテストは親が 1 回だけ行い子の稼働中は走らせない。B-6、Intent の照合、Phase C、判定、レポートの保存は親が行い、子には verify と d-verify のレポートを読ませない。再検証モードは変えない。
15. spec は rlm の「引数の検証」「rlm の制約の案内」「rlm 呼び出しの直列化」「子のツール呼び出し回数上限」を MODIFIED、`parallel` の同時実行を ADDED にする。2 スキルは観点の分担を ADDED、今の文と矛盾する要件だけ MODIFIED にする。MODIFIED では既存シナリオを消さず名前も変えず、上限の数値だけ 100 と 101 に合わせ、要件文は 500 字以内にする。

## In and Out of Scope

- 変更するのは `packages/spirits/src/rlm/` の depth.ts、hostfn.ts、guidance.ts、2 つのスキルの SKILL.md（version も上げる）、既存の rlm-*.test.ts と bundled-skills.test.ts、および指定のドキュメント群で rlm の直列と 50 回に触れている文のみ。
- 新しいテストファイル、層、拡張点は作らない。
- 検証は `cd packages/spirits && bun test`、`bun run check`、`openspec validate parallelize-review-viewpoints --strict` の 3 つにする。
- git 操作、archive、sync、深い検証の実行はタスクに入れない。

### Out of scope

- 書き込みをする子の同時実行と、`/spirits-apply` の並列化
- `rlm.spawn` / `rlm.collect` のような、結果を後から受け取る仕組み
- 子の書き込みを機械的に止める仕組み、子へのツールの追加、同時に動く数の設定
- 重大度、判定、レポートの形と保存、失敗の型の記録
- sprt-opsx-intent と sprt-opsx-apply
- モデルを動かす実機観測。スキルの規則は、本文の規定と test/bundled-skills.test.ts で確かめる
- docs/decisions/ の文書と、過去の change の成果物

## Completion Criteria

- `cd packages/spirits && bun test` が既存テストと更新後の rlm-*.test.ts・bundled-skills.test.ts すべてを通る。
- `bun run check` が 0 で終わる。
- `openspec validate parallelize-review-viewpoints --strict` が 0 で終わる。
- 既存 rlm テストが `parallel` の引数検証、同時実行 4 と 5 つ目の待機、直列呼び出しとの非干渉、1 子失敗時の継続、中断と timeout の伝播、ツール呼び出し上限 100／101 を確認する。
- 2 つの SKILL.md の本文と version、および指定ドキュメント群の直列・50 回の記述が、新しい規則と上限に一致する。

## Open Questions

- なし

## Original Request

````
/opsx-propose parallelize-review-viewpoints 初回のレビューと深い検証で、読むだけの観点を複数の子エージェントに分けて同時に見させる。 ## 背景(確認済みの事実) - rlm は同じ REPL の中で 1 つずつ動く。`Promise.all` で並べても直列になる。 - sprt-opsx-review-change と sprt-opsx-verify-deep は、全観点を 1 つのモデルが順に見る。 - 子ごとに専用の tsrepl プロセスがあるので、同時に動かしても変数は混ざらない。 - `test/tools.test.ts` は、一時ディレクトリにある tsrepl 子のディレクトリ数を数える。子エージェントの起動や終了がテストと重なると失敗しうる。 ## 決めたこと ### 1. rlm - `rlm(prompt, { parallel: true })` を足す。値は真偽値だけを受け付け、それ以外は今の引数検証と同じく例外にする。 - `parallel: true` の呼び出しは、同じ REPL で同時に 4 つまで動く。5 つ目からは空きを待つ。4 は固定値とし、設定は作らない。 - 指定が無い、または false の呼び出しは、今までどおり 1 つずつ動く。`parallel: true` の呼び出しとは互いに待ち合わせない。 - 1 つの子が失敗しても、ほかの子は止めない。親セルの中断と timeout は、動いている子すべてと待機中の呼び出しに届く。 - 実行時間の上限、深度、モデルの決め方、rlm_usage の記録は変えない。 - 子のツール呼び出し回数の上限を、すべての rlm で 50 から 100 に上げる。 - ツール説明に、`parallel` は読むだけの子に使うこと、同時に動く数、指定しなければ直列であることを書く。 ### 2. 2 つのスキルに共通の規則 - tsrepl のツール説明に `parallel` の案内があるときだけ、観点を分ける。無い環境では、今までどおり 1 人で全観点を見る。 - 親が準備を終えてから、1 つのセルで `Promise.allSettled` を使い、`rlm(prompt, { parallel: true, maxDepth: 1 })` で子を起動する。 - 子へ渡すもの: SKILL.md の絶対パスと読む節の名前、change の場所、範囲の基準のファイル、準備で得た情報(基点と HEAD、変更ファイルの一覧、規約の正本の場所など、その観点に要るもの)。観点の本文は prompt に写さない。 - 子への禁止: ファイルの作成と変更、テストの実行、担当外の観点の指摘。 - 子が返すもの: 観点ごとに、場所、問題 1 文、根拠、確信の度合い。問題が無い観点は「問題なし」と返す。重大度、指摘の ID、直し方は書かせない。 - 親は、子の指摘の根拠を自分で開いて確かめてから採る。重複の整理、重大度、判定、レポートは親が行う。 - 子が例外、打ち切り、途中結果で終わった観点は、親が自分で見る。子を起動し直さない。 ### 3. sprt-opsx-review-change - 分けるのは Phase 1 だけ。子は「A・B」「C・D」「F」の 3 つ。 - Pre-collection、E、Intent の照合は親が見る。 - Phase 2 は変えない。 ### 4. sprt-opsx-verify-deep - 分けるのは通常モードだけ。子は「B-2・B-3」「B-4・B-5」「B-7」の 3 つ。 - 順序は、Phase A、B-0、B-1、子の起動、残りとする。B-1 のテストは親が 1 回だけ行い、子が動いている間はテストを走らせない。 - B-6、Intent の照合、Phase C、判定、レポートの保存は親が行う。 - 子には、verify と d-verify のレポートを読ませない。 - 再検証モードは変えない。 ## spec の書き方 - rlm: 「引数の検証」「rlm の制約の案内」「rlm 呼び出しの直列化」「子のツール呼び出し回数上限」を MODIFIED にし、`parallel` の同時実行を ADDED の要件にする。 - sprt-opsx-review-change と sprt-opsx-verify-deep: 観点の分担を ADDED の要件にする。MODIFIED は、今の文と矛盾する要件だけにする。 - MODIFIED では、既存のシナリオを消さず、名前も変えない。上限の数値だけを 100 と 101 に合わせる。 - 要件文は 500 字以内にする。 ## Out of scope(intent.md にもこのまま書く) - 書き込みをする子の同時実行と、`/spirits-apply` の並列化 - `rlm.spawn` / `rlm.collect` のような、結果を後から受け取る仕組み - 子の書き込みを機械的に止める仕組み、子へのツールの追加、同時に動く数の設定 - 重大度、判定、レポートの形と保存、失敗の型の記録 - sprt-opsx-intent と sprt-opsx-apply - モデルを動かす実機観測。スキルの規則は、本文の規定と test/bundled-skills.test.ts で確かめる - docs/decisions/ の文書と、過去の change の成果物 ## タスクの条件 - 変更するのは次だけにする。 - `packages/spirits/src/rlm/` の depth.ts、hostfn.ts、guidance.ts - 2 つのスキルの SKILL.md(version も上げる) - 既存の rlm-*.test.ts と bundled-skills.test.ts - README.md、README.ja.md、README.zh.md、README.de-CH.md、packages/spirits/README.md、docs/spirits-design.md、docs/spirits-m3-rlm.md のうち、rlm の直列と 50 回に触れている文 - 新しいテストファイル、層、拡張点は作らない。 - 検証は `cd packages/spirits && bun test`、`bun run check`、`openspec validate parallelize-review-viewpoints --strict` の 3 つにする。 - git 操作、archive、sync、深い検証の実行をタスクに入れない。
````
