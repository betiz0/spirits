# architecture-conventions Specification

## Purpose

リポジトリの層間依存方向、spirits の層構造、spirits とホストの境界、値の依存グラフの非循環、および重複の増加を、規約正本と検査によって強制する。ホストとは固定した公開パッケージの `exports` に載る specifier 経由でのみ出会わせ、非公開 subpath と型の再宣言を禁じる。検査と規約正本は spirits 単独のルート構成に置き、検査が前提の欠落で黙って通らないことを保つ。

## Requirements
### Requirement: 層間依存の許可向きのみを受け付ける
システムは、リポジトリの層間の import(型のみの import を含む)が、規約正本の許可表と各公開パッケージの `package.json` から決まる許可の向きだけであることを検査しなければならない。(SHALL)
走査対象は、リポジトリルートの `tsconfig.json` と `packages/spirits/tsconfig.json` が対象に含めるファイルのうち、`.d.ts` と `.json` を除いたものとする。(SHALL)
層の判定は src(走査対象のうち dev ファイル以外。dev ファイルの定義は「src は dev ファイルを import しない」による)を起点とする import だけを対象にし、dev ファイルを起点とする import は判定対象にしない。(SHALL)
層間でない import(同一層内の import)は判定対象にしない。(SHALL)
外部パッケージ(`node:` `bun:` と、`@earendil-works/*` でも相対でもない specifier)の import は判定対象にしない。(SHALL)

#### Scenario: 許可された向きの import は通る
- **WHEN** `packages/spirits/src/rlm/` のファイルが `packages/spirits/src/repl/` のファイルを import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: 許可されていない向きの import は失敗する
- **WHEN** `packages/spirits/src/repl/` のファイルが `packages/spirits/src/harness/` のファイルを import している
- **THEN** 検査は失敗し、失敗メッセージに規約 ID と import 元・先のパスを含める

#### Scenario: 型のみの import も判定に含める
- **WHEN** `import type` で、許可表に載っていない向きの層を import している
- **THEN** 検査は失敗し、その import が型の依存であることを区別して報告する

#### Scenario: 外部パッケージの import は判定しない
- **WHEN** ファイルが `node:fs` や `typebox` を import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: dev ファイルを起点とする import は層を判定しない
- **WHEN** `packages/coding-agent/test/` のファイルが、`packages/coding-agent/package.json` の `dependencies` `optionalDependencies` `peerDependencies` に宣言のない workspace パッケージを import している
- **THEN** 検査はその import を層の違反として報告しない

### Requirement: 走査対象外の解決先も層と dev の判定を受ける
システムは、src を起点とする import の解決先が走査対象に含まれないファイル(`.json` や tsconfig の範囲外のファイル)であっても、解決先に対して層と dev ファイルの判定を行わなければならない。(SHALL)

#### Scenario: 走査対象外のファイルへの import も判定する
- **WHEN** `packages/spirits/src/repl/cell.ts` が `../harness/data.json` を import している、または `packages/spirits/src/` のファイルが tsconfig の範囲外の `packages/spirits/test/fixtures/` のファイルを import している
- **THEN** 検査は解決先に対して層の許可と dev ファイルの判定を行い、前者は `ARCH-REPL` など層の規約 ID、後者は `ARCH-SRC-DEV` で報告する

### Requirement: import を値の依存と型の依存に分類する
システムは、型位置の `import("x")`、`import type`、`export type … from` を型の依存として分類しなければならない。(SHALL)
システムは、それ以外の import を値の依存として分類しなければならない。これには、全指定子が inline の `type` である import、`export … from`、引数が文字列リテラルまたは置換のないテンプレートリテラルの動的 `import()` を含む。(SHALL)
引数が文字列リテラルでも置換のないテンプレートリテラルでもない動的 `import()` は、依存の辺にしてはならない。(MUST)
同じ import 元と同じ指定子に対して値の辺と型の辺が両方ある場合、システムは値の辺を失ってはならない。(MUST)

#### Scenario: 全指定子が inline の type である import は値の依存になる
- **WHEN** `import { type A, type B } from "./x.ts"` がある
- **THEN** その import は値の依存として記録され、循環の検査の対象になる

#### Scenario: 文字列リテラルの動的 import は値の依存になる
- **WHEN** `await import("./x.lazy.ts")` がある
- **THEN** その import は値の依存として記録され、層の許可表で照合される

#### Scenario: 置換のないテンプレートの動的 import は値の依存になる
- **WHEN** `` await import(`./x.lazy.ts`) `` がある
- **THEN** その import は値の依存として記録され、層の許可表で照合される

#### Scenario: 非リテラルの動的 import は辺にならない
- **WHEN** `await import(path)` の引数が変数である
- **THEN** 検査はその import を依存の辺として扱わず、違反として報告しない

#### Scenario: 型の import と値の import が同じ指定子にあるとき値の辺は残る
- **WHEN** `a.ts` が `import { value } from "./b.ts"` と `import type { T } from "./b.ts"` の両方を持ち、`b.ts` が `a.ts` を値として import している
- **THEN** `a.ts` から `b.ts` への値の辺は残り、値の循環として検査される

### Requirement: 公開パッケージの許可向きは package.json から導出する
システムは、公開パッケージ(`private` でないパッケージ)の許可向きを手書きの表にせず、そのパッケージの `package.json` の `dependencies` `optionalDependencies` `peerDependencies` に宣言された workspace 依存から検査時に導出しなければならない。(SHALL)
`package.json` の依存追加は、正本を編集することなく新しい向きを許可しなければならない。(SHALL)
正本の `registry:layers` は、公開パッケージ(`private` でないパッケージ)の層を許可表のキーに持ってはならない。(MUST)
公開パッケージの `package.json` が private なワークスペースパッケージを `dependencies` `optionalDependencies` `peerDependencies` に宣言しても、その向きを許可してはならない。(MUST)

#### Scenario: 依存追加が新しい向きを自動的に許可する
- **WHEN** 公開パッケージ A の `package.json` の `dependencies` に workspace パッケージ B が追加され、A の src が B を import している
- **THEN** A から B への import は、正本の編集なしに通る

#### Scenario: 未宣言の向きは失敗する
- **WHEN** 公開パッケージ A の `package.json` に宣言のない workspace パッケージ B を、A の src が import している
- **THEN** 検査は失敗し、その import を A から B への違反として報告する

#### Scenario: 公開パッケージが private パッケージを宣言しても許可されない
- **WHEN** 公開パッケージ `packages/app` の `package.json` の `dependencies` に、`private: true` の workspace パッケージ `packages/spirits` が宣言されており、`packages/app/src/` が `packages/spirits` を import している
- **THEN** 検査は失敗し、その import を `packages/app` から `packages/spirits` への違反として報告する

#### Scenario: 正本で公開パッケージの許可向きを書くと失敗する
- **WHEN** 規約正本の `registry:layers` に公開パッケージ `packages/app` のキーがあり、許可する層が並んでいる
- **THEN** 検査は失敗し、公開パッケージの許可は `package.json` から導出するよう報告する

### Requirement: ビルド対象外のディレクトリを例外層とする
システムは、公開パッケージの `tsconfig.build.json` の `exclude` の要素のうち、`src/` 配下を指し、glob を含まず、実在するディレクトリだけを、そのパッケージの例外層としなければならない。(SHALL)
例外層は、そのパッケージの `package.json` から導出した向き、同じパッケージの例外層以外の部分、および規約正本の許可表に載った向きへ依存できなければならない。(SHALL)
例外層以外の部分は、規約正本の例外層の許可を受けてはならない。(MUST)

#### Scenario: 例外層は正本に載った未宣言パッケージを import できる
- **WHEN** `packages/coding-agent/src/experimental/` のファイルが、`packages/coding-agent/package.json` に宣言が無く、正本の例外層の許可表に載っている `@earendil-works/pi-server` を import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: 例外層以外から未宣言パッケージを import すると失敗する
- **WHEN** `packages/coding-agent/src/core/` のファイルが `@earendil-works/pi-server` を import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: 例外層は同じパッケージの通常部分を import できる
- **WHEN** `packages/coding-agent/src/experimental/` のファイルが `packages/coding-agent/src/core/` のファイルを import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: ディレクトリでない exclude の要素は例外層にならない
- **WHEN** `tsconfig.build.json` の `exclude` が `node_modules`、`dist`、`src/**/*.d.ts` を含む
- **THEN** これらは例外層にならず、そのパッケージの src は通常の層として判定される

### Requirement: repl は後段の層へ依存しない
システムは、`packages/spirits/src/repl/` が `rlm/` `harness/` `todo/` `update/` とエントリ(`packages/spirits/src/index.ts`)を import すること(型のみの import と動的 import を含む)を検出して失敗しなければならない。(SHALL)

#### Scenario: repl が後段を import すると失敗する
- **WHEN** `packages/spirits/src/repl/cell.ts` が `packages/spirits/src/harness/memory.ts` を import している
- **THEN** 検査は失敗し、規約 ID と import 元・先のパスを報告する

#### Scenario: repl が動的 import で後段を参照すると失敗する
- **WHEN** `packages/spirits/src/repl/` のファイルが `await import("../harness/memory.ts")` を持つ
- **THEN** 検査は失敗し、規約 ID と import 元・先のパスを報告する

#### Scenario: repl 内で完結する変更は通る
- **WHEN** `packages/spirits/src/repl/` のファイルが `packages/spirits/src/repl/` 内のファイルと `@earendil-works/pi-coding-agent` だけを import している
- **THEN** 検査はその変更を違反として報告しない

### Requirement: どの層にも属さない src のファイルは失敗する
システムは、spirits の層と private パッケージの層への所属を、規約正本に登録されたパスだけで決めなければならない。(SHALL)
システムは、src のファイルのうち、公開パッケージ、例外層、規約正本に登録された層のいずれにも属さないものを、未知の層として報告して失敗しなければならない。(SHALL)
システムは、未登録のファイルを既存の層(`spirits:shared` など)に割り当ててはならない。(MUST)

#### Scenario: spirits の未登録ディレクトリは失敗する
- **WHEN** `packages/spirits/src/` に、規約正本に登録されていないディレクトリ `foo/` が追加され、その中に `.ts` ファイルがある
- **THEN** 検査は失敗し、そのファイルを未知の層として規約 ID とパスを付けて報告する

#### Scenario: 正本に無い private パッケージは失敗する
- **WHEN** `package.json` に `"private": true` を持つパッケージ `packages/newpkg/` が追加され、規約正本にその層が登録されていない
- **THEN** 検査は失敗し、そのパッケージの src のファイルを未知の層として報告する

#### Scenario: 登録済みのパスに属するファイルは通る
- **WHEN** `packages/spirits/src/config.ts` が規約正本で `spirits:shared` に登録されている
- **THEN** 検査はそのファイルを未知の層として報告しない

### Requirement: src は dev ファイルを import しない
システムは、src(走査対象のうち dev ファイル以外)が dev ファイルを import すること(型のみの import を含む)を検出して失敗しなければならない。(SHALL)
dev ファイルとは、`packages/*/test/` と `packages/*/examples/` 配下、`packages/*/*.config.ts`、`packages/ai/scripts/` 配下、リポジトリルートの `scripts/` 配下とルート直下のファイルをいう。(SHALL)
dev ファイルから src への import は判定対象にしない。(SHALL)
dev 判定と層判定は走査対象とその解決先だけを対象とする。`packages/` 配下以外では root の `scripts/` とルート直下のファイルのみ dev であり、それ以外のパス(`docs/` など)は走査対象にならないため判定しない。(SHALL)

#### Scenario: src から dev ファイルへの値の import は失敗する
- **WHEN** `packages/spirits/src/` のファイルが `packages/spirits/test/support.ts` を import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: src から dev ファイルへの型のみの import も失敗する
- **WHEN** `packages/spirits/src/` のファイルが `import type` で `packages/spirits/test/support.ts` を import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: dev ファイルから src への import は判定しない
- **WHEN** `packages/spirits/test/` のファイルが `packages/spirits/src/` のファイルを import している
- **THEN** 検査はその import を違反として報告しない

### Requirement: 値の依存グラフの循環を禁止する
システムは、層の値依存グラフ(src を起点とする値の辺から作る)が非循環であることを検査しなければならない。(SHALL)
システムは、ファイル単位の値依存グラフ(走査対象の全ファイルの値の辺から作る)の強連結成分(互いに到達できるファイルの集合のうち、2 ファイル以上のもの、または自己 import を持つもの)を循環とし、規約正本の許可リストの要素とファイル集合が完全に一致する循環だけを通さなければならない。(SHALL)
システムは、許可リストの要素のうち、対応する循環が存在しないものがあるとき失敗しなければならない。(SHALL)

#### Scenario: 新規の循環は失敗する
- **WHEN** ファイル `a.ts` と `b.ts` が互いを値として import し、そのファイル集合が許可リストに無い
- **THEN** 検査は失敗し、その循環のファイル集合を報告する

#### Scenario: 許可リストにある循環は通る
- **WHEN** 値の依存の循環のファイル集合が、規約正本の許可リストの 1 要素と完全に一致する
- **THEN** 検査はその循環を違反として報告しない

#### Scenario: 許可済みの循環にファイルが加わると失敗する
- **WHEN** 許可リストの `{A, B, C}` の循環に、`D` が加わって `{A, B, C, D}` の循環になった
- **THEN** 検査は失敗し、許可リストに無い循環として `{A, B, C, D}` を報告する

#### Scenario: 解消された循環が許可リストに残っていると失敗する
- **WHEN** 許可リストの `{A, B, C}` の循環が解消され、許可リストの要素が残っている
- **THEN** 検査は失敗し、対応する循環が無い要素を正本から削除するよう報告する

#### Scenario: 層の循環は失敗する
- **WHEN** 層 X が層 Y を、層 Y が層 X を、それぞれ値として import している
- **THEN** 検査は失敗し、層の閉路を報告する

### Requirement: 重複の増加を ratchet する
システムは、src の関数宣言・メソッド・アロー関数・関数式の本体と、変数宣言の初期化子のうち、空白の連続を 1 つの空白にして前後を除いた本文が 60 文字以上で、元の記述が 10 行以上のものを集め、本文が一致するものが 2 件以上ある群の件数を数えなければならない。(SHALL)
システムは、その件数が規約正本の基数と一致しないとき失敗しなければならない。(SHALL)
dev ファイルは数えてはならない。(MUST)

#### Scenario: 基数を超えると失敗する
- **WHEN** 重複ハッシュ群の件数が基数 61 を超えて 62 になった
- **THEN** 検査は失敗し、基数 61 と現在の件数 62、および現在の全群のファイルの場所を報告する

#### Scenario: 基数を下回ると失敗する
- **WHEN** 重複ハッシュ群の件数が基数 61 を下回って 55 になった
- **THEN** 検査は失敗し、正本の基数を 55 に下げるよう報告する

#### Scenario: 基数と一致すれば通る
- **WHEN** 重複ハッシュ群の件数が基数と一致している
- **THEN** 検査は失敗しない

#### Scenario: dev ファイルの重複は数えない
- **WHEN** `packages/spirits/test/` に、同じ本文で 10 行以上の関数が 2 つある
- **THEN** 重複ハッシュ群の件数は増えない

### Requirement: 規約本文は正本 1 か所に置く
システムは、規約の内容・例外・根拠を規約正本の 1 か所にのみ保持し、検査とその他の文書からは規約 ID で参照しなければならない。(MUST)
検査は private パッケージ・例外層・spirits の層の許可表、private パッケージと spirits の層の所属表、bin の許可リスト、循環の許可リスト、重複の基数を規約正本から読み、検査側にそれらの複製を持ってはならない。(MUST)
検査が報告する規約 ID は、すべて規約正本に存在しなければならない。(MUST)

#### Scenario: 正本の許可表の変更が判定に反映される
- **WHEN** 規約正本の許可表から層 X から層 Y への許可を削除し、検査のコードは変更しない
- **THEN** 次の実行で、X から Y への import が違反として報告される

#### Scenario: 報告する規約 ID は正本に存在する
- **WHEN** 検査が違反を報告する
- **THEN** 報告に含まれる規約 ID は、規約正本の規約の節の見出しに存在する

#### Scenario: 各規約が必要な項目を持つ
- **WHEN** 規約正本の各規約の節を確認する
- **THEN** 各節が規約 ID、強度、内容、例外、判定方法、根拠を持つ

### Requirement: 検査は前提が欠けたまま通過しない
システムは、規約正本が無いとき、必須のブロックが無いとき、ブロックが JSON として不正なとき、値の型が正しくないとき(基数が非負整数でない、許可表の値が文字列の配列でない)、許可表と所属表が互いに無い層を参照しているとき、許可表のキーが既知の層でないとき、または許可表のキーが公開パッケージの層であるとき、失敗しなければならない。(SHALL)
システムは、TypeScript の解析器が起動できないとき、または走査したファイルが 0 件のとき、失敗しなければならない。(SHALL)

#### Scenario: 正本が無ければ失敗する
- **WHEN** 規約正本のファイルが存在しない
- **THEN** 検査は失敗し、正本が無い旨を報告する

#### Scenario: 基数が整数でなければ失敗する
- **WHEN** 規約正本の `registry:duplication` の `baseline` が `"abc"` である
- **THEN** 検査は重複の検査を通過させずに失敗する

#### Scenario: 許可表のキーが未知の層なら失敗する
- **WHEN** 規約正本の `registry:layers` に `spirits:typo` のキーがある
- **THEN** 検査は失敗し、未知の層であることを報告する

#### Scenario: 走査したファイルが 0 件なら失敗する
- **WHEN** 走査対象のファイルが 1 つも得られない
- **THEN** 検査は層の違反が 0 件であっても失敗する

### Requirement: 検査は自身の検出能力をフィクスチャで検証する
システムは、各規約について、違反を含むフィクスチャを検査が違反と判定すること、および違反を含まないフィクスチャを通すことを、検査自身のテストで確認しなければならない。(SHALL)
この確認は、公開パッケージの許可向きの導出、src から dev ファイルへの import、import の分類、正本の不備、および作業ディレクトリへの非依存を含まなければならない。(SHALL)
フィクスチャは、型検査(`bun run check`)と実リポジトリの走査の対象に含めてはならない。(MUST)

#### Scenario: 違反を含むフィクスチャは該当する規約 ID で失敗する
- **WHEN** 層の許可表に載っていない向きの import を含むフィクスチャを検査に与える
- **THEN** 検査はその層の規約 ID の違反を報告する

#### Scenario: 違反を含まないフィクスチャは通る
- **WHEN** 許可された向きの import だけを含むフィクスチャを検査に与える
- **THEN** 検査は違反を報告しない

#### Scenario: 作業ディレクトリに依存しない
- **WHEN** 検査をリポジトリルート以外の作業ディレクトリから実行する
- **THEN** 検査は同じリポジトリルートを見つけ、`packages/spirits` から実行した場合と同じ結果を返す

### Requirement: 正本の変更だけでも検査が実行される
システムは、Spirits CI が、規約正本のディレクトリ `docs/architecture/` 配下の変更だけを含む push と pull request でも、検査を含むテストのステップを実行するようにしなければならない。(SHALL)

#### Scenario: 正本だけを変える pull request で検査が走る
- **WHEN** pull request が `docs/architecture/convention-registry.md` だけを変更している
- **THEN** Spirits CI が起動し、`bun test` が実行される

### Requirement: spirits とホストの境界を強制する
システムは、`packages/spirits/src/` がホストを、固定したホスト公開パッケージの `exports` に載る specifier だけで import することを検査しなければならない。(SHALL) 許可する subpath は `@earendil-works/pi-coding-agent` の `.` と `./rpc-entry`、`@earendil-works/pi-tui` の `.` に限る。(MUST) `@earendil-works/pi-coding-agent/rpc-entry` は型宣言を持たないため、型位置の import には使ってはならない。(MUST NOT)
システムは、`packages/spirits/bin/` がホストを import しないことを検査しなければならない。(MUST)
システムは、`exports` に載らない subpath を全面的に違反として報告しなければならない。(MUST)

#### Scenario: src の deep import は失敗する
- **WHEN** `packages/spirits/src/` 内のファイルが `@earendil-works/pi-coding-agent/core/session` を import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: bin のホスト import は失敗する
- **WHEN** `packages/spirits/bin/` のファイルが `@earendil-works/pi-coding-agent` を import している
- **THEN** 検査は失敗し、起動役がホストを内包しないという境界違反として報告する

#### Scenario: bare specifier は通る
- **WHEN** `packages/spirits/src/repl/cell.ts` が `@earendil-works/pi-coding-agent` を bare specifier で import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: exports に載る subpath は違反にしない
- **WHEN** 検査が `@earendil-works/pi-coding-agent/rpc-entry` の specifier を評価する
- **THEN** 検査はその import を違反として報告しない (型検査は型宣言が無いため別途失敗する)

#### Scenario: exports に無い subpath は失敗する
- **WHEN** `packages/spirits/src/` が公開パッケージの `exports` に無い subpath を import している
- **THEN** 検査は失敗し、その specifier を違反として報告する

### Requirement: ホストの非公開 subpath を再宣言しない
システムは、`packages/spirits/src/` と `packages/spirits/bin/` で、ホストの非公開 subpath を ambient module として再宣言してはならない。(MUST)

#### Scenario: ambient 宣言は失敗する
- **WHEN** `packages/spirits` の `.d.ts` が `@earendil-works/pi-coding-agent/core/...` を `declare module` で再宣言している
- **THEN** 検査は失敗し、その宣言を違反として報告する

### Requirement: 内部 import は root の tsconfig と固定ホストパッケージで解決し、解決できないものは失敗とする
システムは、内部 specifier(`@earendil-works/*` と相対 specifier)を、リポジトリの `tsconfig.json` と、固定したホスト公開パッケージの公開 export で解決しなければならない。(SHALL)
システムは、`packages/spirits` にホスト型の再宣言 (型ミラー) を置いてはならない。(MUST) ホストの型は固定した devDependency の実型だけを使わなければならない。(MUST)
システムは、リポジトリ内のファイルにもホスト公開パッケージにも解決できない内部 specifier を、違反として報告しなければならない。(SHALL)
解決できない import を黙って取り除いてはならない。(MUST)

#### Scenario: ホストへの import は固定ホスト公開パッケージに解決される
- **WHEN** `packages/spirits/src/repl/cell.ts` が `@earendil-works/pi-coding-agent` を import している
- **THEN** その import は固定ホスト公開パッケージへの依存として扱われる

#### Scenario: 未解決の import は失敗する
- **WHEN** `./missing.ts` や `@earendil-works/pi-nonexistent` が、リポジトリ内にもホスト公開パッケージにも解決できない
- **THEN** 検査は失敗し、その import を規約 ID と場所を付けて報告する

#### Scenario: 型ミラーを置かない
- **WHEN** `packages/spirits/src/types/` を調べる
- **THEN** ホスト API の再宣言 (型ミラー) が無い

### Requirement: ツールの prompt 方針は spirits の宣言だけから作る
システムは、ツールの prompt 方針 (`promptSnippet` / `promptGuidelines`) を、spirits が `ToolDefinition` で宣言した値だけから作らなければならない。(SHALL) ホストの `AgentTool` が同じ名前のフィールドを持つかに依存してはならない。(MUST) ホストの `AgentTool` から prompt 方針を読み取ってはならない。(MUST)

#### Scenario: 宣言から prompt を作る
- **WHEN** spirits のツールを登録し、システムプロンプトを組み立てる
- **THEN** snippet と guidelines は spirits の `ToolDefinition` 宣言から使われる

#### Scenario: AgentTool のフィールドに依存しない
- **WHEN** ホストの `AgentTool` に `promptSnippet` / `promptGuidelines` が無い
- **THEN** spirits のツール登録とシステムプロンプトは変わらず動く

### Requirement: 検査と規約正本は spirits のルート構成に置く
システムは、検査と規約正本を、spirits 単独のルート構成(`package.json`、`tsconfig.json`、`biome.json`、`packages/spirits/test/`、`docs/architecture/convention-registry.md`)に置かなければならない。(SHALL)
検査は `packages/spirits/` 内で、spirits 側のテストランナーによって実行されなければならない。(SHALL)

#### Scenario: spirits 側のランナーで検査が動く
- **WHEN** `packages/spirits` で `bun test test/architecture-conventions.test.ts` を実行する
- **THEN** 検査は `docs/architecture/convention-registry.md` を正本として読み、リポジトリ内に `packages/coding-agent` などの Pi のパッケージが無い状態で成功する

#### Scenario: 正本が欠けると失敗する
- **WHEN** `docs/architecture/convention-registry.md` が無い状態で同じ検査を実行する
- **THEN** 検査は通過せず、正本が見つからない旨を報告する

### Requirement: spirits の層は許可表に載った層とホスト公開パッケージへのみ依存する
システムは、spirits の各層(`repl` `shared` `rlm` `harness` `todo` `update` `routing` `commands` `managed-pi` `guard` `entry` `bin`)が、規約正本の許可表に載った層へのみ import することを検査しなければならない。(SHALL)
`rlm` `harness` `todo` は互いに依存できない層として表に載せなければならない。(SHALL)
`spirits:commands` はホスト公開パッケージ `@earendil-works/pi-tui` への import を許可された層として表に載せなければならない。(SHALL) `spirits:routing` はホスト公開パッケージのうち `@earendil-works/pi-coding-agent` のみへ依存できることを表は保つ。(MUST)
エントリ層(`packages/spirits/src/index.ts`)へ import できる層は `bin` だけでなければならない。(SHALL)

#### Scenario: 許可表に載った向きは通る
- **WHEN** `packages/spirits/src/rlm/` が `packages/spirits/src/repl/` へ import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: commands から pi-tui は通る
- **WHEN** `packages/spirits/src/commands/` のファイルが `@earendil-works/pi-tui` を bare specifier で import している
- **THEN** 検査はその import を違反として報告しない

#### Scenario: routing から pi-tui は失敗する
- **WHEN** `packages/spirits/src/routing/` のファイルが `@earendil-works/pi-tui` を import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: 兄弟層への依存は失敗する
- **WHEN** `packages/spirits/src/harness/` が `packages/spirits/src/todo/` へ import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: 兄弟層への依存は先の層が前段でも失敗する
- **WHEN** `packages/spirits/src/harness/` が `packages/spirits/src/rlm/` へ import している
- **THEN** 検査は失敗し、その import を違反として報告する

#### Scenario: エントリ経由の間接依存の入口は失敗する
- **WHEN** `packages/spirits/src/rlm/spawn.ts` が `packages/spirits/src/index.ts` を import している
- **THEN** 検査は失敗し、その import を違反として報告する

### Requirement: 関数の認知的複雑度の増加を ratchet する

システムは、`packages/spirits/src` 配下の `.ts` の関数について、しきい値 15 を超える認知的複雑度の件数と最大値を数え、しきい値・件数・最大値の 3 値を規約正本の `registry:complexity` に置かなければならない。(SHALL) 件数または最大値が正本の値と一致しないとき失敗しなければならない。(SHALL) 超過時は規約 ID `ARCH-COMPLEXITY`、正本の値と現在の値、および 15 を超える全関数の場所と値を報告し、下回時は `ARCH-DUP` と同じく正本の値を下げるよう報告しなければならない。(SHALL)

#### Scenario: 件数が正本を超えると失敗する
- **WHEN** `registry:complexity` の件数が 59 で、15 を超える関数が 60 件に増えた
- **THEN** 検査は `ARCH-COMPLEXITY`、正本の件数 59 と現在の件数 60、および 15 を超える全関数の場所と値を含めて失敗する

#### Scenario: 最大値が正本を超えると失敗する
- **WHEN** `registry:complexity` の最大値が 54 で、件数は 59 のまま最大値が 55 になった
- **THEN** 検査は `ARCH-COMPLEXITY`、正本の最大値 54 と現在の最大値 55、および 15 を超える全関数の場所と値を含めて失敗する

#### Scenario: 件数または最大値が正本を下回ると失敗する
- **WHEN** 15 を超える関数が 55 件に減った、または最大値が 40 に下がった
- **THEN** 検査は `ARCH-DUP` と同じく `registry:complexity` の該当する値を下げるよう報告して失敗する

#### Scenario: 正本の 3 値と一致すれば通る
- **WHEN** しきい値 15、件数 59、最大値 54 が `registry:complexity` にあり、実測も同じである
- **THEN** 検査は `ARCH-COMPLEXITY` の違反を報告しない

#### Scenario: 正本の registry:complexity が無いか値の型が正しくないと失敗する
- **WHEN** `registry:complexity` が無い、または `threshold` / `count` / `max` の値の型が正しくない
- **THEN** 検査は実測値と照合せず、正本の形式の誤りとして失敗する

#### Scenario: Biome が計測を完了できないときは計測の失敗として失敗する
- **WHEN** Biome が終了コード 0 以外で終わる、または想定した形で診断を読めない
- **THEN** 検査は 0 件と数えず「正本の値を下げる」と報告せず、計測の失敗として失敗する

### Requirement: 正本の値を上げる条件を例外として記録する

規約正本の `ARCH-COMPLEXITY` の「例外」には、件数・最大値を上げてよいのは 1 回直しても収まらず、その理由を change の `design.md` に書いたときだけであることを書かなければならない。(SHALL) この条件は規約の運用上の例外とし、検査は設計書の有無や内容を機械的に検証してはならない。(MUST NOT)

#### Scenario: 値を上げる条件が正本の例外に書かれている
- **WHEN** 規約正本の `ARCH-COMPLEXITY` の節を読む
- **THEN** 「例外」に、1 回直しても収まらず理由を change の `design.md` に書いた場合に限り値を上げてよいことが記載されている

### Requirement: 認知的複雑度だけを測る

システムは、認知的複雑度だけをしきい値 15 で測り、整形とほかの lint 規則の結果を報告してはならない。(SHALL) 計測対象は `packages/spirits/src` 配下の `.ts` に限る。(MUST) ルートの `biome.json` と依存は変更してはならない。(MUST NOT)

#### Scenario: ほかの lint 規則や整形の結果は報告されない
- **WHEN** 対象ファイルを計測する
- **THEN** 認知的複雑度以外の診断や整形の差分は報告されない

#### Scenario: ルート設定と依存を変えずに計測できる
- **WHEN** `packages/spirits` のテストから複雑度の検査を実行する
- **THEN** ルートの `biome.json` と `bun.lock` は変更されず、追加の依存も必要としない

### Requirement: 全件テストに含まれ既存の規約検査とは独立に動く

システムは、複雑度の検査を `cd packages/spirits && bun test` に含めなければならない。(SHALL) 複雑度は既存の規約検査とは独立に動く別の入口で測り、既存フィクスチャの正本は書き換えてはならない。(MUST NOT) deep verify は全件テストの同じ結果をそのまま使う。(SHALL)

#### Scenario: apply の全件テストで増加に気づいて直せる
- **WHEN** 変更によって 15 を超える関数が 1 件増え、`cd packages/spirits && bun test` を実行した
- **THEN** `ARCH-COMPLEXITY` の失敗が全件テストに現れ、deep verify も追加の検査なしに同じ失敗を記録する

#### Scenario: 既存の規約検査とフィクスチャの正本は変わらない
- **WHEN** 複雑度の検査を追加した後に既存のアーキテクチャ規約検査を実行する
- **THEN** 既存の規約検査の入口と既存フィクスチャの正本は変更されず、同じ結果を返す

### Requirement: 検査自身の検出能力を 1 つずつのフィクスチャで検証する

システムは、複雑度の検査自身のテストを、15 を超える関数を含む違反フィクスチャ 1 つと、含まない違反なしフィクスチャ 1 つで構成しなければならない。(SHALL)

#### Scenario: 違反を含むフィクスチャは ARCH-COMPLEXITY で失敗する
- **WHEN** しきい値 15 を超える関数を含むフィクスチャを複雑度の検査に与える
- **THEN** 検査は `ARCH-COMPLEXITY` の違反を報告する

#### Scenario: 違反を含まないフィクスチャは通る
- **WHEN** しきい値 15 を超える関数を含まないフィクスチャを複雑度の検査に与える
- **THEN** 検査は違反を報告しない
