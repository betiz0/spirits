# Spec Delta

## ADDED Requirements

### Requirement: use() の fresh による再読み込み
`use(spec, options?)` は第 2 引数を受け付ける。`options.fresh` が `true` のときだけ、指定子が指すモジュール本体と、そのモジュールが相対 import で直接または間接に参照する依存先を、呼び出し時点のファイル内容で読み直して返さなければならない。(SHALL) ただし `node_modules` 配下のモジュールが import する先は、Requirement「fresh と import 許可範囲」のとおり読み直さない。読み込みが終わった後にモジュールの関数が実行する動的 import も対象に含めず、`fresh` なしと同じキャッシュを使う。この再読み込みは後段フェーズの機能を import・参照せずに実装しなければならない。(MUST)

#### Scenario: fresh で編集後の本体が返る
- **WHEN** cwd に `export const v = 1` の `m.ts` を置き、`await use("./m.ts", { fresh: true })` で読み、`m.ts` を `export const v = 2` に編集してから再度 `await use("./m.ts", { fresh: true })` を実行する
- **THEN** 2 回目の value は `2` になる

#### Scenario: fresh で相対 import の依存先も編集後が返る
- **WHEN** cwd に `dep.ts`(`export const dep = 1`)と、`dep.ts` を相対 import して `export const v = dep` する `main.ts` を置き、`await use("./main.ts", { fresh: true })` で読む。両方を `2` に編集してから再度 `await use("./main.ts", { fresh: true })` を実行する
- **THEN** 2 回目の value は `2` になる

#### Scenario: 通常の読み込みの後に fresh で編集後が返る
- **WHEN** cwd に `export const v = 1` の `m.ts` を置いて `await use("./m.ts")` で読み、`export const v = 2` に編集してから `await use("./m.ts", { fresh: true })` を実行する
- **THEN** 2 回目の `v` は `2` になる

#### Scenario: 間接の依存先も編集後が返る
- **WHEN** `main.ts` が `a.ts` を、`a.ts` が `b.ts` を相対 import し、`b.ts` の値 `1` を `main.ts` が `v` として公開する。`await use("./main.ts")` で読み、`b.ts` だけを `2` に編集してから `await use("./main.ts", { fresh: true })` を実行する
- **THEN** 2 回目の `v` は `2` になる

#### Scenario: 読み込みに失敗した後も修正後の内容が返る
- **WHEN** `m.ts` を構文エラーのある内容にして `await use("./m.ts", { fresh: true })` を実行し、`export const v = 3` に直してから再度 `await use("./m.ts", { fresh: true })` を実行する
- **THEN** 1 回目は error に `./m.ts` が含まれ、2 回目の `v` は `3` になる

### Requirement: fresh なしの use() の挙動の維持
`options.fresh` が無い、または `true` でないときの `use()` は、従来どおりモジュールキャッシュを使い回さなければならない。(MUST) `fresh` の結果は、このキャッシュを置き換えてはならない。(MUST) この `use()` は、呼び出したセルの終了後に読み込みが終わる場合も、セルの終了後に呼ばれた場合も、従来どおりモジュールを返さなければならない。(MUST)

#### Scenario: オプションなしはキャッシュを使い回す
- **WHEN** cwd の `m.ts` を `await use("./m.ts")` で読み、`m.ts` を編集してから再度 `await use("./m.ts")` を実行する
- **THEN** 2 回目の value は 1 回目と同じになる

#### Scenario: fresh が true でないときはキャッシュを使い回す
- **WHEN** cwd の `m.ts` を `await use("./m.ts", { fresh: false })` で読み、`m.ts` を編集してから再度 `await use("./m.ts", { fresh: false })` を実行する
- **THEN** 2 回目の value は 1 回目と同じになる

#### Scenario: fresh は通常のキャッシュを置き換えない
- **WHEN** `v` が `1` の `m.ts` を `await use("./m.ts")` で読み、`2` に編集して `await use("./m.ts", { fresh: true })` で読んだ後に、`await use("./m.ts")` を実行する
- **THEN** 最後の `v` は `1` になる

#### Scenario: 待たずに終えたセルの通常の読み込みが完了する
- **WHEN** トップレベルで 150ms 待ってから `export const v = 1` を公開する `slow.ts` を置き、セル `use("./slow.ts").then((m) => { globalThis.bg = "loaded " + m.v }); return "started"` を実行する。読み込みが終わった後に、次のセル `return globalThis.bg` を実行する
- **THEN** 2 つ目の value は `"loaded 1"` になり、未処理の失敗の注記は付かない

#### Scenario: セルの終了後に呼んだ通常の use() がモジュールを返す
- **WHEN** セルの終了後に発火するタイマーの中で `globalThis.late = "ok " + (await use("./m.ts")).v` を実行するセルを走らせ(`m.ts` の `v` は `1`)、タイマーの処理が終わった後に、次のセル `return globalThis.late` を実行する
- **THEN** 2 つ目の value は `"ok 1"` になる

### Requirement: fresh と並行する import
1 つのセルで複数の `use()` が並行しても、`fresh: true` の呼び出しはそれぞれ編集後の本体と依存先を返し、`fresh` なしの呼び出しは従来のキャッシュを返さなければならない。(SHALL) cwd 相対の `use()` は、先に始まった `fresh: true` の読み込みが終わるまで待ってよい。`fresh: true` の呼び出しが無い間は、`use()` どうしを待たせてはならない。(MUST) 終わらない読み込みがあっても、それを始めたセルが終了または打ち切られた後は、後続の `use()` を待たせてはならない。(MUST)

#### Scenario: 並行する fresh がどちらも編集後を返す
- **WHEN** それぞれ別の依存先を相対 import する `a.ts` と `b.ts` を `use()` で読み、両方の依存先を `1` から `2` に編集してから、1 つのセルで `await Promise.all([use("./a.ts", { fresh: true }), use("./b.ts", { fresh: true }), use("./a.ts")])` を実行する
- **THEN** 値は順に `2`、`2`、`1` になる

#### Scenario: 終わらない fresh が次のセルを止めない
- **WHEN** トップレベルで `await new Promise(() => {})` する `hang.ts` を、timeout 500 のセルで `await use("./hang.ts", { fresh: true })` して打ち切られた後に、次のセルで `await use("./m.ts", { fresh: true })` を timeout 5000 で実行する
- **THEN** 2 つ目のセルは timeout にならず、`m.ts` の現在の値を返す

### Requirement: fresh と既存の REPL 状態
`fresh: true` の再読み込みは、セル間で保持される `globalThis` と `_` を初期化してはならない。(SHALL)

#### Scenario: fresh の前後で globalThis が残る
- **WHEN** `globalThis.kept = 7` を代入するセルを実行し、続けて `await use("./m.ts", { fresh: true })` を実行してから `return kept` を実行する
- **THEN** value は `7` になる

#### Scenario: fresh の前後で `_` が残る
- **WHEN** セル `return 5` を実行し、続けてセル `await use("./m.ts", { fresh: true }); return _` を実行する
- **THEN** 2 つ目の value は `5` になる

### Requirement: fresh と import 許可範囲
`fresh` は既存の `use()` の許可判定が通った指定子にだけ作用し、許可範囲を広げてはならない。(SHALL) 依存先をたどる範囲は、その指定子を `fresh` なしで import したときに解決される範囲と同じでなければならない。(MUST) bare 指定子で参照する `node_modules` のパッケージは、その内部の相対 import も含めて読み直さず、読み込み済みのものを使い回さなければならない。(MUST) `node_modules` 配下のモジュールが import する先は、`use()` に渡した指定子自体が `node_modules` 内を指す場合も読み直さない。`node:` / `bun:` の組込に `fresh: true` を指定したときは、組込を再評価せず、`fresh` なしのときと同じ結果を返さなければならない。(SHALL)

#### Scenario: cwd 外の指定子に fresh を付けても拒否される
- **WHEN** セル `await use("../outside.ts", { fresh: true })` を実行する
- **THEN** import は行われず、error に拒否理由が含まれる

#### Scenario: node: の組込に fresh を付けても通常の結果が返る
- **WHEN** セル `const fs = await use("node:fs", { fresh: true }); return typeof fs.readFileSync` を実行する
- **THEN** value は `"function"` になる

#### Scenario: bare 指定子のパッケージは使い回される
- **WHEN** cwd の `node_modules/p/index.js` が、評価されるたびに回数を数える `./state.js` を相対 import する。`p` を import する `main.ts` を `await use("./main.ts", { fresh: true })` で 2 回読み、続けて `await use("./node_modules/p/state.js")` を `fresh` なしで実行する
- **THEN** `state.js` の評価回数は `1` のままになる

#### Scenario: node_modules 内を直接 fresh で読んでも依存先は読み直されない
- **WHEN** cwd の `node_modules/p/index.js` が `./dep.js` の値 `1` を `v` として公開する。`await use("./node_modules/p/index.js")` で読み、`dep.js` を `2` に編集してから `await use("./node_modules/p/index.js", { fresh: true })` を実行する
- **THEN** 2 回目の `v` は `1` のままになる

### Requirement: ツール説明の fresh の案内
システムは、tsrepl のツール説明で、ファイルを編集した後に古い結果を見ないために `fresh: true` を使うことを示さなければならない。(SHALL) 案内の例は `await use("./m.ts", { fresh: true })` の形で示さなければならない。(MUST)

#### Scenario: 説明に fresh: true が含まれる
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明に `await use("./m.ts", { fresh: true })` が含まれ、ファイルを編集した後に使う旨と、`fresh` なしでは編集前の結果のままになる旨が含まれる
