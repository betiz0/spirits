# Spec Delta

## ADDED Requirements

### Requirement: セル失敗時の安全なヒント
システムは、指定した3分類について、確信できる場合だけ名前・型・キー名のヒントを `提案:` に追加しなければならない。(SHALL) 値、セルコード、ログ本文を出してはならない。(MUST) getter / Proxy を評価して副作用を起こしてはならない。(MUST) 確信できない場合は対象分類の `提案:` 行を出さず、元のエラーだけを返す。(SHALL) 既存の `console` と未提供グローバル専用の提案は維持する。(SHALL) 元のエラー本文、行番号、行の抜粋は維持する。(SHALL)

#### Scenario: 元のエラー位置を維持する
- **WHEN** 2行のセルで指定した3分類のいずれかが発生する
- **THEN** error に例外の種類と元のメッセージ、行番号、その行の抜粋が含まれ、REPL 実装ファイルのパスは含まれない

#### Scenario: getter と Proxy は評価しない
- **WHEN** ヒントの検査対象に accessor プロパティまたは Proxy が含まれる
- **THEN** 検査による getter / Proxy の trap は発生せず、値は出ず、対象分類の `提案:` も出ない

### Requirement: 未定義名の近い候補
システムは、`ReferenceError` の `X is not defined` について、永続 `globalThis` の自己プロパティ名と現在のコンテキストに公開されている登録済みホスト関数名から、有効な識別子で近い名前を最大3件まで示さなければならない。(SHALL) 確信できる候補があるときは汎用の代入案内を候補名へ置き換え、値は読まない。(MUST) 近いと確信できない、または最良候補が一意でない場合は候補を示さない。(SHALL)

#### Scenario: 永続変数の近い名前
- **GIVEN** `globalThis.userName = "secret-value"` が残っている
- **WHEN** セル `return userNam` を実行する
- **THEN** error の提案に `userName` が含まれ、`secret-value` は含まれず、候補は3件以内である

#### Scenario: ホスト関数の近い名前
- **WHEN** セル `return prin` を実行する
- **THEN** error の提案にホスト関数 `print` が含まれる

#### Scenario: 曖昧な最良候補
- **GIVEN** `globalThis.abce` と `globalThis.abcf` が残っている
- **WHEN** セル `return abcd` を実行する
- **THEN** 最良候補が一意でないため、対象の `提案:` は出ない

#### Scenario: 未公開のホスト関数
- **GIVEN** コンテキスト作成後にホスト関数 `late` を登録している
- **WHEN** セル `return lat` を実行する
- **THEN** `late` は候補にならず、対象の `提案:` は出ない

#### Scenario: 近い候補がない
- **WHEN** セル `return notDefinedAnywhere` を実行する
- **THEN** 対象分類の `提案:` は出ず、元のエラー本文と行番号だけが残る

### Requirement: 型とキー名の安全な提示
システムは、`TypeError` の `is not a function` と `undefined is not an object` について、単純な識別子・ドットパスで安全に判明した対象の型、または自己データプロパティのキー名を最大3件まで示さなければならない。(SHALL) accessor / Proxy / 複雑な式では型やキーを推定しない。(MUST) 値を出さない。(MUST) 3件超で近いキーの最良候補が一意でない場合はキー一覧を示さない。(SHALL)

#### Scenario: 型だけを示す
- **GIVEN** `globalThis.note = "secret-value"` が残っている
- **WHEN** セル `return note()` を実行する
- **THEN** error の提案に `note` と型 `string` が含まれ、`secret-value` は含まれない

#### Scenario: 使えるキー名を示す
- **GIVEN** `globalThis.config = { read: () => 1, write: () => 2 }` が残っている
- **WHEN** セル `return config.readFileSync()` を実行する
- **THEN** error の提案に `config` とキー `read` / `write` が含まれ、関数の本文や値は含まれず、キーは3件以内である

#### Scenario: undefined の対象を示す
- **GIVEN** `globalThis.fs = undefined` が残っている
- **WHEN** セル `return fs.readFileSync` を実行する
- **THEN** error の提案に `fs` と型 `undefined` が含まれ、値は含まれない

### Requirement: ヒントの長さと候補数の抑止
システムは、1つの `提案:` を240文字以内、候補リストを3件以内に収めなければならない。(MUST) 名前を切り詰めて別名に見せてはならない。(MUST) 上限内に収まらない場合も対象分類の `提案:` を出さない。(SHALL)

#### Scenario: 長い名前と多数の候補
- **GIVEN** 長い名前の永続変数が多数残っている
- **WHEN** 近い名前を求めるセルを実行する
- **THEN** 提案は240文字以内で候補は3件以内であり、切り詰めた名前を正しい名前として提示しない

#### Scenario: 不確実な式
- **WHEN** 式が単純なドットパスでない、または安全なメタデータが得られない
- **THEN** 対象分類の `提案:` は出ず、元のエラー本文と行番号は残る

### Requirement: ヒント生成の後段非依存
このヒント生成を行う REPL コアは、後段フェーズ機能（rlm、memory、skills、TODO、配布基盤など）へ依存してはならない。(MUST)

#### Scenario: 層の import を検査する
- **WHEN** `packages/spirits/src/repl/` の import 指定子を列挙する
- **THEN** rlm / memory / skills / TODO / 配布基盤への import は存在しない

## MODIFIED Requirements

### Requirement: 実行時エラーの整形
システムは、実行時例外について、例外の種類とメッセージ、行番号、その行の抜粋を含めなければならない。(SHALL) 「セル失敗時の安全なヒント」が対象とする分類では、確信できる場合だけ提案 1 文を付け、確信できない場合は提案を omit しなければならない。(MUST) それ以外の実行時例外は従来どおり提案 1 文を含めなければならない。(SHALL)
行番号と抜粋は、セルを JavaScript へ変換した後のコードを基準とする。変換で空行や型宣言が除かれるため、元のセルの行番号とは一致しない場合がある。
error には REPL 実装ファイルのパスやスタックフレームを含めてはならない。(MUST)
エラー後もコンテキストを維持しなければならない。(SHALL)

#### Scenario: 実行時例外
- **WHEN** セル `globalThis.a = 1` を実行した後、1 行目が `const o: any = null;`、2 行目が `return o.x` のセルを実行し、続けて別セル `return a` を実行する
- **THEN** 2 つ目の error に `TypeError`、行番号 `2`、`return o.x` を含む抜粋、提案 1 文が含まれ、`packages/spirits/src` を含むパスは含まれない。3 つ目の value は `1` になる

### Requirement: 未提供のホストグローバルへの参照の提案
システムは、セルが `process`、`Bun`、`require` を参照して `ReferenceError` になったとき、error の提案 1 文で代わりの手段を示さなければならない。(SHALL) 代わりの手段は `await use("node:...")` とし、コマンドの実行が要る `Bun` では、`sh()` がルートのセッションでだけ使えることを添えて示す。提案はルートと `rlm` の子のどちらのセッションでも同じとする。
この場合の提案に、`globalThis` への代入を勧める文を含めてはならない。(MUST) それ以外の識別子については、「セル失敗時の安全なヒント」の要件に従い、確信できる候補があるときだけ候補を示し、確信できない場合は `提案:` を omit する。専用の `console` / 未提供グローバル提案は維持する。

#### Scenario: process の参照
- **WHEN** セル `return process.env.HOME` を実行する
- **THEN** error に `process` と `use("node:` が含まれ、`globalThis.process =` は含まれない

#### Scenario: Bun の参照
- **WHEN** セル `return Bun.version` を実行する
- **THEN** error に `use("node:` と `sh(` とルートのセッションに限る旨が含まれ、`globalThis.Bun =` は含まれない

#### Scenario: 子セッションでも同じ提案
- **WHEN** `rlm` が生成する子セッションの tsrepl でセル `return process.env.HOME` を実行する
- **THEN** error はルートのセッションで同じセルを実行したときと同じ提案を含み、`globalThis.process =` は含まれない

#### Scenario: require の参照
- **WHEN** セル `const fs = require("fs"); return 1` を実行する
- **THEN** error に `await use("node:` が含まれ、`globalThis.require =` は含まれない

#### Scenario: それ以外の未定義の識別子
- **WHEN** セル `return notDefinedAnywhere` を実行する
- **THEN** 近い候補がない場合、対象の `提案:` は出ず、元のエラー本文と行番号だけが残る
