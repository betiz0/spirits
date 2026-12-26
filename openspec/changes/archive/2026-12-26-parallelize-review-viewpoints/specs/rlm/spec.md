# Spec Delta

## ADDED Requirements

### Requirement: parallel: true の同時実行
システムは、`parallel: true` を指定した `rlm` 呼び出しを同じ REPL で同時に最大 4 つまで実行し、5 つ目以降は空きが出るまで待機させなければならない。(SHALL) 1 つの子が失敗してもほかの子を止めてはならず、親セルの中断と timeout は動いている子すべてと待機中の呼び出しに届かなければならない。(SHALL) 実行時間の上限、深度上限、モデルの決め方、`rlm_usage` の記録規則は変えない。(MUST)

#### Scenario: 4 つまでの同時実行
- **WHEN** 同じセルで 4 つの `rlm(prompt, { parallel: true })` を `Promise.allSettled` で呼ぶ
- **THEN** 4 つの子セッションが同時に動き、4 つの回答が呼び出し順に返る

#### Scenario: 5 つ目以降の待機
- **WHEN** 同じ REPL で 5 つの `rlm(prompt, { parallel: true })` が同時に呼ばれる
- **THEN** 同時に動く子セッションは最大 4 つであり、5 つ目は空きが出てから生成される

#### Scenario: 直列呼び出しとの非待ち合わせ
- **WHEN** `parallel: true` の子が実行中に同じ REPL から `parallel` 未指定の `rlm` を呼び、またその逆の順序で呼ぶ
- **THEN** いずれも相手の完了を待たずに実行される

#### Scenario: 1 つの子の失敗
- **WHEN** 同時に動いた 4 つの `parallel: true` 呼び出しのうち 1 つが失敗する
- **THEN** ほかの 3 つは止められずに完了し、失敗した呼び出しだけが例外を返す

#### Scenario: 親の中断と timeout の伝播
- **WHEN** `parallel: true` の子が動き 5 つ目の呼び出しが待機している状態で、親セルの中断シグナルが abort されるかセルの timeout が発火する
- **THEN** 動いている子すべてと待機中の呼び出しに中断が伝わる

#### Scenario: 上限と記録の不変
- **WHEN** `parallel: true` の呼び出しが実行時間の上限または深度上限に達する
- **THEN** 呼び出しごとに 1 件の `rlm_usage` が記録され、例外と記録の規則は直列呼び出しと同じである

## MODIFIED Requirements

### Requirement: rlm ホスト関数の公開と戻り値
システムは、tsrepl のセルから `rlm(prompt, opts?)` を呼び出せるようにしなければならない。(SHALL)
`rlm` は `Promise<string>` を返し、子エージェントの最終アシスタントメッセージのテキストを返さなければならない。(SHALL)
呼び出し側のセルは `await rlm(...)` で子の完了を待てなければならない。(SHALL)
`opts` は省略可能で、`maxDepth`(数値)と `parallel`(真偽値)だけを受け付けなければならない。(SHALL)
`rlm` は tsrepl が後段フェーズ向けに提供するホスト関数の登録口を経由して公開し、REPL コアのホスト関数登録方式を変更してはならない。(MUST)

#### Scenario: 子の最終回答を返す
- **WHEN** 子セッションが最終アシスタントメッセージとして文字列 `"5"` を返す状態で、セル `return await rlm("2+3は?")` を実行する
- **THEN** 結果の value は文字列 `"5"` になり、error は返らない

#### Scenario: セルからの await
- **WHEN** セル `const a = await rlm("x"); return typeof a` を実行する
- **THEN** value は `"string"` になる

#### Scenario: REPL コアの互換
- **WHEN** `rlm` 登録後の tsrepl で、`rlm` を使わない既存のセル(`globalThis.x = 1` の後に `return x`)を実行する
- **THEN** value は `1` になり、M1 の tsrepl の振る舞いが変わらない

### Requirement: 引数の検証
システムは、`rlm` の引数が次のいずれかに当たる場合、子を生成せずに、不正な引数とその理由を含む例外をセル内に投げなければならない。(SHALL)
- `prompt` が文字列でない、または空もしくは空白のみである
- `opts` が省略されておらず、オブジェクトでない(`null` と配列を含む)
- `opts` が `maxDepth` と `parallel` 以外のキーを持つ
- `opts.maxDepth` が指定されていて、有限の非負整数でない
- `opts.parallel` がキーとして指定されていて、真偽値でない(明示的な `undefined` を含む)

#### Scenario: prompt が文字列でない
- **WHEN** セル `await rlm(42)` を実行する
- **THEN** 子セッションは生成されず、error に prompt が文字列でない旨が含まれる

#### Scenario: prompt が空
- **WHEN** セル `await rlm("   ")` を実行する
- **THEN** 子セッションは生成されず、error に prompt が空である旨が含まれる

#### Scenario: 未知のオプション
- **WHEN** セル `await rlm("x", { model: "other" })` を実行する
- **THEN** 子セッションは生成されず、error に未知のキー `model` が含まれる

#### Scenario: opts がオブジェクトでない
- **WHEN** セル `await rlm("x", null)` を実行する
- **THEN** 子セッションは生成されず、error に opts がオブジェクトでない旨が含まれる

#### Scenario: maxDepth が不正
- **WHEN** `opts.maxDepth` に `NaN`、`-1`、`1.5`、`"2"` をそれぞれ指定して `await rlm("x", { maxDepth: <値> })` を実行する
- **THEN** いずれも子セッションは生成されず、error に `maxDepth` が有限の非負整数でない旨が含まれる

#### Scenario: parallel が真偽値でない
- **WHEN** `opts.parallel` に `1`、`"true"`、`null`、明示的な `undefined` をそれぞれ指定して `await rlm("x", { parallel: <値> })` を実行する
- **THEN** いずれも子セッションは生成されず、error に `parallel` が真偽値でない旨が含まれる

#### Scenario: parallel が真偽値
- **WHEN** `opts.parallel` に `true` または `false` を指定して `await rlm("x", { parallel: <値> })` を実行する
- **THEN** 引数検証は通り、子セッションが生成される

### Requirement: rlm の制約の案内
システムは、`rlm` を登録した tsrepl のツール説明に、`rlm` の制約を含めなければならない。(SHALL) 含める内容は次のとおり。
- `parallel` は読むだけの子に使うこと、同時に動く数は 4 つまでで 5 つ目からは空きを待つこと、指定しなければ直列に実行されること
- 直列呼び出しが待ち時間を合計すること
- 1 回の呼び出しの実行時間に上限があることと、実際に適用される上限の値(既定または設定値)、上限を超えると例外になること。セル全体の timeout を指定した場合はそれも子の実行時間に適用されること
- 深度上限の値と、そのセッションの深度
- 子のツール呼び出し回数の上限

#### Scenario: ルートセッションの制約の案内
- **WHEN** `rlm` を登録したルートセッション(深度 0、上限 2)の tsrepl のツール説明を取得する
- **THEN** 説明に `timeout`、直列に実行される旨、`parallel` は読むだけの子に使う旨、同時数 `4`、深度上限 `2`、ツール呼び出し回数の上限 `100`、実行時間の上限 `600000` が含まれる

### Requirement: rlm 呼び出しの直列化
システムは、同じ tsrepl(同じ REPL)から呼ばれた `rlm` のうち、`parallel: true` が指定されていない呼び出しを 1 つずつ直列に実行し、`parallel: true` の呼び出しとは互いに待ち合わせないものとしなければならない。(SHALL) `parallel: true` の呼び出しは同じ REPL で同時に 4 つまで動かし、5 つ目以降は空きを待たなければならない。(SHALL) 待機中の呼び出しが親セルの中断シグナルの abort で打ち切られた場合、子を生成せずに終了しなければならない。(SHALL) 直列化は REPL ごとに行い、異なる深度のセッションの `rlm` を互いに待ち合わせてはならない。(MUST)

#### Scenario: 並行呼び出しの直列化
- **WHEN** セル `return await Promise.all([rlm("a"), rlm("b")])` を実行する
- **THEN** 1 つ目の子の完了後に 2 つ目の子が生成され、子セッションが同時に 2 つ動く瞬間は無く、value は 2 つの子の回答を呼び出し順に並べた配列になる

#### Scenario: 待機中の呼び出しの打ち切り
- **WHEN** 1 つ目の子の実行中に、2 つ目の `rlm` が待機している状態で親セルの中断シグナルが abort される
- **THEN** 2 つ目の子セッションは生成されない

#### Scenario: 深度間の非待ち合わせ
- **WHEN** 深度 0 の `rlm` が生成した子の実行中に、その子(深度 1)の tsrepl が `rlm` を呼ぶ
- **THEN** 子の `rlm` は深度 0 の呼び出しの完了を待たずに実行される

### Requirement: 子のツール呼び出し回数上限
システムは、1 回の `rlm` 呼び出しあたりの子セッションのツール呼び出し回数に上限(既定 100)を設け、上限を超える回数目の呼び出しが始まった時点で子を打ち切らなければならない。(SHALL)
打ち切り時、`rlm` は上限超過の旨と打ち切り時点で得られた子の部分的なアシスタントテキストを、途中結果サマリとして返さなければならない。(SHALL)

#### Scenario: 上限超過での打ち切り
- **WHEN** 子が 101 回目のツール呼び出しを開始する状態で、`await rlm("x")` を実行する
- **THEN** 子は打ち切られ、戻り値に上限 `100` を超えた旨と部分的なテキストが含まれる

#### Scenario: 上限ちょうどでの完了
- **WHEN** 子がツール呼び出しをちょうど 100 回行って最終回答 `"done"` で完了する
- **THEN** 子は打ち切られず、`rlm` は `"done"` を返す

#### Scenario: 上限内での完了
- **WHEN** 子のツール呼び出し回数が 3 回で完了する
- **THEN** 子は打ち切られず、`rlm` は子の最終回答を返す
