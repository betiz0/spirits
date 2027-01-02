# tsrepl Specification

## Purpose
上流 pi の拡張として動作し、モデルが TypeScript のセルを実行して状態をセッション内で保持できる永続 REPL ツールを提供する。本機能は spirits の code-as-action 実行面の中核であり、後段フェーズはこの上に機能を追加する。

## Requirements
### Requirement: 永続コンテキスト
システムは、同一セッション内で先行セルが `globalThis` に設定した値(`globalThis.x = …` または宣言なしの代入 `x = …`)を、後続セルから参照できる永続コンテキストを維持しなければならない。(SHALL)
セル内の `const` / `let` / `function` / `class` 宣言はそのセル内でのみ有効とし、後続セルへ持ち越してはならない。(SHALL)
tsrepl のツール説明は、セルをまたいで値を残すには `globalThis` へ代入する必要があることをモデルに示さなければならない。(SHALL)

#### Scenario: globalThis への代入の永続
- **WHEN** セル `globalThis.x = 1` を実行した後に別セルで `return x` を実行する
- **THEN** 後続セルの value は `1` になる

#### Scenario: 宣言なし代入の永続
- **WHEN** セル `y = 2` を実行した後に別セルで `return y` を実行する
- **THEN** 後続セルの value は `2` になる

#### Scenario: 宣言はセル内に閉じる
- **WHEN** セル `const z = 1` を実行した後に別セルで `return typeof z` を実行する
- **THEN** 後続セルの value は `"undefined"` で、error は返らない

#### Scenario: ツール説明での案内
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、セルをまたいで値を残すには `globalThis` へ代入する旨が含まれる

### Requirement: セルの戻り値
システムは、セル内で `return <式>` または `out(<式>)` により明示された値を結果の value として返さなければならない。どちらも無いセルは value を undefined としなければならない。(SHALL)
最終式の自動捕捉は行わない。

#### Scenario: return による値返却
- **WHEN** セル `return 40 + 2` を実行する
- **THEN** 結果の value は `42` になる

#### Scenario: out による値返却
- **WHEN** `return` を持たないセル `out(40 + 2)` を実行する
- **THEN** 結果の value は `42` になる

#### Scenario: 無返却セル
- **WHEN** return も out も無いセル `const y = 1` を実行する
- **THEN** 結果の value は undefined で、error は返らない

### Requirement: トップレベル await
システムは、セル内のトップレベル await を待機してから結果を返さなければならない。同じセルにトップレベル await と `return` が両方あっても実行できなければならない。(SHALL)

#### Scenario: await と return を含むセル
- **WHEN** セル `const v = await Promise.resolve(7);` と `return v` の 2 行を実行する
- **THEN** 結果の value は `7` になる

### Requirement: 構文エラーの非実行
システムは、トランスパイルに失敗したセルのコードを一切実行してはならない。そのセルの error には、セル内の原因行番号と、その行の抜粋を含めなければならない。(SHALL)

#### Scenario: 構文エラー
- **WHEN** 1 行目が `globalThis.ran = 1`、2 行目が `const y = ;` のセルを実行し、続けて別セル `return typeof ran` を実行する
- **THEN** 1 つ目の error に行番号 `2` と `const y = ;` が含まれ、2 つ目の value は `"undefined"` になる

### Requirement: 実行時エラーの整形
システムは、実行時例外について、例外の種類とメッセージ、行番号、その行の抜粋、次に試すべき修正の提案 1 文を含む error を返さなければならない。(SHALL)
行番号と抜粋は、セルを JavaScript へ変換した後のコードを基準とする。変換で空行や型宣言が除かれるため、元のセルの行番号とは一致しない場合がある。
error には REPL 実装ファイルのパスやスタックフレームを含めてはならない。(MUST)
エラー後もコンテキストを維持しなければならない。(SHALL)

#### Scenario: 実行時例外
- **WHEN** セル `globalThis.a = 1` を実行した後、1 行目が `const o: any = null;`、2 行目が `return o.x` のセルを実行し、続けて別セル `return a` を実行する
- **THEN** 2 つ目の error に `TypeError`、行番号 `2`、`return o.x` を含む抜粋、提案 1 文が含まれ、`packages/spirits/src` を含むパスは含まれない。3 つ目の value は `1` になる

### Requirement: timeout
システムは、セルの実行が timeout を超えた場合、セルの待機を打ち切って error を返さなければならない。error には、timeout で打ち切った旨、部分実行によりコンテキストが不整合になり得る旨、`reset: true` で初期化できる旨を含めなければならない。(SHALL)
timeout は省略可能とし、省略した場合はセル全体の打ち切りを行わない。指定した値は 500ms 未満なら 500ms に、2147483647ms を超えるなら 2147483647ms にクランプしなければならない。(SHALL)
中断を保証するのは、最初の `await` より前の同期実行(同期実行の watchdog の要件に従う)と、`await` で待機している状態に限る。`await` の後に始まる同期ループは待機で打ち切れないが、セルを実行する子は応答を返さない限りで `SIGKILL` され、失われた状態はセルの error に示される。同じ子が生き続けた場合、打ち切ったセルの非同期処理は後着として扱われる。

#### Scenario: 同期ループの打ち切り
- **WHEN** timeout 500 でセル `while (true) {}` を実行する
- **THEN** error が返り、打ち切った旨、不整合になり得る旨、`reset: true` の案内が含まれる

#### Scenario: 待機中の打ち切り
- **WHEN** timeout 500 でセル `await new Promise((r) => setTimeout(r, 60000))` を実行する
- **THEN** 60000ms を待たずに error が返り、打ち切った旨、不整合になり得る旨、`reset: true` の案内が含まれる

#### Scenario: 下限へのクランプ
- **WHEN** timeout 0 で、300ms 待ってから `return 1` するセルを実行する
- **THEN** timeout は 500ms として扱われ、結果の value は `1` になる

#### Scenario: 上限へのクランプ
- **WHEN** timeout に 2147483647 より大きい値を指定して、300ms 待ってから `return 1` するセルを実行する
- **THEN** 値を拒否せず error にはならず、適用される timeout は 2147483647ms になる

#### Scenario: 未指定では打ち切らない
- **WHEN** timeout を指定せず、1500ms 待ってから `return 1` するセルを実行する
- **THEN** error にはならずに value が `1` になる

#### Scenario: 未指定でも呼び出し元の中断で打ち切る
- **WHEN** timeout を指定せず、60000ms 待機するセルの実行中に呼び出し元の中断シグナルが abort される
- **THEN** 待機を待たずに error が返り、呼び出し元の中断で打ち切った旨が含まれる

#### Scenario: 待機で切れない同期ループは子の終了で切る
- **WHEN** timeout 500 で、`await` の後に `while (true) {}` を続けるセルを実行する
- **THEN** error が返り、子が強制終了された旨と REPL 状態を失った旨が含まれ、続けて実行した別セルは新しい子で成功する

#### Scenario: ツール説明での timeout の案内
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、timeout が既定なしである旨、指定時の上限 `2147483647`、同期実行に既定 30000ms の watchdog が掛かる旨が含まれる

### Requirement: reset
システムは、reset が true のセルについて、セルの実行前に永続コンテキストを再生成し、先行セルが残した値を破棄しなければならない。(SHALL)
再生成後のコンテキストでも、ホスト関数(M1 の組込関数と登録済みの関数)と、許可したグローバルを利用できなければならない。(SHALL)

#### Scenario: reset で値を消去
- **WHEN** セル `globalThis.x = 1` を実行した後、reset:true でセル `return typeof x` を実行する
- **THEN** value は `"undefined"` になる

#### Scenario: reset 後のホスト関数
- **WHEN** reset:true でセル `print("ok"); return typeof use` を実行する
- **THEN** printed は `ok`、value は `"function"` になる

### Requirement: コンテキストのグローバル
システムは、セルのコンテキストに、ECMAScript の組込オブジェクトとホスト関数に加えて、`setTimeout` / `clearTimeout` / `fetch` / `URL` / `TextEncoder` / `TextDecoder` / `structuredClone` だけを提供しなければならない。(SHALL)
`process` / `Bun` / `require` / `console` を含め、それ以外のホストのグローバルを提供してはならない。(MUST)
セルの実行結果として `globalThis` に置かれる値(直前の value の保持の要件の `_` を含む)は、ホストのグローバルではない。

#### Scenario: 許可したグローバル
- **WHEN** セル `return [setTimeout, clearTimeout, fetch, URL, TextEncoder, TextDecoder, structuredClone].map((f) => typeof f).join(",")` を実行する
- **THEN** value はすべて `function` を並べた文字列になる

#### Scenario: 提供しないグローバル
- **WHEN** セル `return [typeof process, typeof Bun, typeof require].join(",")` を実行する
- **THEN** value は `"undefined,undefined,undefined"` になる

#### Scenario: Transpiler が注入し得る識別子
- **WHEN** セル `return [typeof __dirname, typeof __filename, typeof module, typeof exports].join(",")` を実行する
- **THEN** value は `"undefined,undefined,undefined,undefined"` になる

### Requirement: print 出力の捕捉
システムは、セル内で呼ばれた `print(...args)` の出力を捕捉し、結果の printed として返さなければならない。(SHALL)
各引数のうち文字列はそのまま、それ以外は循環参照・関数・undefined を含めて例外を出さずに文字列化し、半角スペースで連結して 1 行としなければならない。(SHALL)
`console` を参照したセルは実行時エラーとし、その error には `print` を使う提案を含めなければならない。(SHALL)

#### Scenario: print 捕捉
- **WHEN** セル `print("a", 1)` を実行する
- **THEN** printed は `a 1` になる

#### Scenario: 循環参照の print
- **WHEN** セル `const o: any = {}; o.self = o; print(o)` を実行する
- **THEN** error は返らず、printed に循環参照を示す表記が含まれる

#### Scenario: console の参照
- **WHEN** セル `console.log("x")` を実行する
- **THEN** error に `ReferenceError` と、`print` を使う提案が含まれる

### Requirement: セルの直列実行と出力の分離
システムは、tsrepl の呼び出しを 1 つずつ直列に実行しなければならない。(SHALL)
システムは、実行を終えたセル(timeout で打ち切ったセルを含む)の非同期処理が後から `print` / `out` を呼んでも、その出力や値を他のセルの結果に含めてはならない。(SHALL) 後着の非同期エラーの注記は、その例外の出力や値ではなく、発生したという事実だけを示す。

#### Scenario: 同じターンでの 2 回の呼び出し
- **WHEN** 同じアシスタントメッセージで tsrepl が 2 回呼ばれ、1 つ目のセルが `await new Promise((r) => setTimeout(r, 100)); print("A")`、2 つ目のセルが `print("B")` である
- **THEN** 2 つ目は 1 つ目の完了後に始まり、1 つ目の printed は `A` だけ、2 つ目の printed は `B` だけになる

#### Scenario: 打ち切ったセルからの後着出力
- **WHEN** timeout 500 でセル `await new Promise((r) => setTimeout(r, 1000)); print("late")` を実行して打ち切られた直後に、セル `await new Promise((r) => setTimeout(r, 1000)); print("now")` を実行する
- **THEN** 2 つ目の printed は `now` だけで、`late` は含まれない

### Requirement: 出力上限
システムは、整形後の結果テキスト全体(成功時は value と printed、失敗時は error)が 51200 文字(JavaScript 文字列の長さ)を超えた場合、先頭 30720 文字と末尾 20480 文字を残して中間を切り捨て、切り捨てた文字数を明記しなければならない。51200 文字以下のテキストは変更してはならない。(SHALL)
システムは切り捨てたときの全文を一時ファイルに保存し、結果テキストにそのパスを書かなければならない。保存できなかった場合もセルの結果は成功・失敗のままとし、パスの代わりに保存できなかった旨を書く。(SHALL)
システムは上限を変更する手段を提供しない。(SHALL)

#### Scenario: 上限ちょうど
- **WHEN** 整形後の結果テキストがちょうど 51200 文字になるセルを実行する
- **THEN** 結果テキストは切り捨てられず、切り捨ての表記も含まれない

#### Scenario: 上限超過
- **WHEN** セル `print("x".repeat(120000))` を実行する
- **THEN** 結果テキストは元のテキストの先頭 30720 文字と末尾 20480 文字を含み、切り捨てた文字数(元の長さ − 51200)が明記される

#### Scenario: 切り捨てた全文の一時ファイル
- **WHEN** 上限超過のセルを実行する
- **THEN** 結果テキストに切り捨ての表記と一時ファイルのパスが含まれ、そのファイルには切り捨て前の結果テキスト全体が入っている

#### Scenario: 全文を保存できない
- **WHEN** 一時ファイルを書けない状態で上限超過のセルを実行する
- **THEN** セルは成功し、切り捨ての表記が含まれ、パスの代わりに保存できなかった旨が含まれる

#### Scenario: error の上限超過
- **WHEN** セル `throw new Error("e".repeat(120000))` を実行する
- **THEN** error のテキストも同じ規則で切り捨てられ、切り捨てた文字数が明記される

#### Scenario: ツール説明での出力上限の案内
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、出力上限 `51200` 文字と、切り捨て時に全文がファイルへ保存される旨が含まれる

### Requirement: use() の import 許可判定
システムは、`use(spec)` について次の指定子だけを許可し、許可した場合に限りモジュールを import して返さなければならない。(SHALL)
- `node:` で始まる組込モジュール
- `bun:` で始まる組込モジュール
- `./` または `../` で始まり、セッションの cwd を基準に解決したパスが cwd 配下に収まるもの

それ以外の指定子(ベア指定子、絶対パス、cwd の外へ出る相対パス、`http:` / `https:` / `file:` / `data:` などの URL)は import せずに拒否し、拒否理由を含む例外をセル内に投げなければならない。リモート URL の拒否理由には、M1 では未対応である旨を含めなければならない。(SHALL)

#### Scenario: 組込モジュールの許可
- **WHEN** セル `const fs = await use("node:fs"); return typeof fs.readFileSync` を実行する
- **THEN** value は `"function"` になる

#### Scenario: cwd 相対パスの許可
- **WHEN** cwd に `export const v = 1` を書いた `m.ts` があり、セル `return (await use("./m.ts")).v` を実行する
- **THEN** value は `1` になる

#### Scenario: リモート URL の拒否
- **WHEN** セル `await use("https://example.com/m.ts")` を実行する
- **THEN** ネットワークへのアクセスは行われず、error に M1 では未対応である旨が含まれる

#### Scenario: ベア指定子の拒否
- **WHEN** セル `await use("typebox")` を実行する
- **THEN** import は行われず、error に拒否理由が含まれる

#### Scenario: cwd 外のパスの拒否
- **WHEN** セル `await use("../outside.ts")` を実行する
- **THEN** import は行われず、error に拒否理由が含まれる

#### Scenario: 存在しないモジュール
- **WHEN** cwd に `no-such.ts` が無い状態でセル `await use("./no-such.ts")` を実行する
- **THEN** error に `./no-such.ts` が含まれる

#### Scenario: 名前に timeout を含む存在しないモジュール
- **WHEN** cwd に `timeout-utils.ts` が無い状態でセル `await use("./timeout-utils.ts")` を実行する
- **THEN** error に `./timeout-utils.ts` が含まれ、timeout 打ち切りのメッセージは含まれない

#### Scenario: ドット始まりの cwd 内相対パスの許可
- **WHEN** cwd 配下に `..cache/m.ts`(ディレクトリ名が `..` で始まる)があり、セル `return (await use("./..cache/m.ts")).v` を実行する
- **THEN** value は `1` になる

### Requirement: tool() によるツール呼び出し
システムは、`tool(name, args)` を、ホストのツール実行経路(引数検証・フック・権限チェックを含む)で実行しなければならない。呼び出せるのは、上流 pi が他のツールから呼び出せるとするツール(有効な direct ツール、codemode ツール、deferred ツール)から tsrepl 自身を除いたものとする。(SHALL)
結果がエラー扱いのとき、そのツールが outputSchema を宣言していて結果に構造化結果が含まれる場合は、セルには例外を投げず、構造化結果を返さなければならない。(SHALL)
エラー扱いでない結果に構造化結果が含まれる場合は構造化結果を、含まれない場合はテキスト内容を 1 つの文字列にして返さなければならない。(SHALL)
構造化結果を含まない失敗、outputSchema を宣言しないツールの失敗、存在しないツール、呼び出せないツール、tsrepl 自身の指定、引数不正、拒否は、ツールのエラーテキストを含む例外としてセル内に投げ、セル内で catch できなければならない。(SHALL)

#### Scenario: テキスト結果のツール
- **WHEN** 呼び出し可能なツール `echo` が `{ text: "hi" }` に対してテキスト `hi` を返す環境で、セル `return await tool("echo", { text: "hi" })` を実行する
- **THEN** value は `"hi"` になる

#### Scenario: 構造化結果のツール
- **WHEN** 呼び出し可能なツール `count` が構造化結果 `{ n: 1 }` を返す環境で、セル `return (await tool("count", {})).n` を実行する
- **THEN** value は `1` になる

#### Scenario: エラー扱いの構造化結果
- **WHEN** outputSchema を宣言した呼び出し可能なツール `sh` が `isError` 真で構造化結果 `{ output: "boom", exit_code: 1 }` を返す環境で、セル `const r = await tool("sh", {}); return r.exit_code` を実行する
- **THEN** error は返らず、value は `1` になる

#### Scenario: 宣言の無いツールのエラー扱いの構造化結果
- **WHEN** outputSchema を宣言しない呼び出し可能なツール `undeclared` が `isError` 真で構造化結果 `{ exit_code: 1 }` とテキスト `undeclared failed` を返す環境で、セル `await tool("undeclared", {})` を実行する
- **THEN** 結果は error になり、`undeclared failed` が含まれる

#### Scenario: エラー扱いで構造化結果が無い
- **WHEN** 呼び出し可能なツール `plain` が `isError` 真でテキスト `plain failed` のみ返す環境で、セル `await tool("plain", {})` を実行する
- **THEN** 結果は error になり、`plain failed` が含まれる

#### Scenario: 存在しないツールの catch
- **WHEN** セル `try { await tool("no_such_tool", {}) } catch (e) { return String(e) }` を実行する
- **THEN** value は `no_such_tool` を含むエラー文になる

#### Scenario: 未捕捉のツールエラー
- **WHEN** セル `await tool("no_such_tool", {})` を実行する
- **THEN** 結果は error になり、`no_such_tool` が含まれる

#### Scenario: tsrepl 自身の呼び出し
- **WHEN** セル `await tool("tsrepl", { code: "return 1" })` を実行する
- **THEN** 入れ子の tsrepl は実行されず、error に tsrepl を tool() から呼べない旨が含まれる

#### Scenario: ツール説明での非ゼロ終了の案内
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、非ゼロ終了などのエラー扱いでも構造化結果が返る旨と、終了コードを確認する必要がある旨が含まれる

### Requirement: 後段フェーズ機能への非依存
tsrepl は M1 で定義したホスト関数(`out`/`print`/`use`/`tool`)と登録口のみに依存し、後段フェーズの機能(rlm、goal/note/skill CRUD、配布基盤、Phase 2 機能)を import・参照してはならない。(MUST)
システムは、後段フェーズがホスト関数を登録できる登録口を提供しなければならない。登録エントリは、セルごとの実行状態(中断シグナル、ツール実行コンテキスト、出力先)を受け取って関数を返す形とし、M1 コアは登録された関数の中身を知らずにコンテキストへ公開できなければならない。(SHALL)
既に登録された名前、および M1 の組込関数(`out`/`print`/`use`/`tool`)と同じ名前の登録は、登録時に例外としなければならない。(SHALL)
コンテキスト生成後に登録された関数は、次にコンテキストを生成したとき(reset 時)から利用可能にしなければならない。(SHALL)

#### Scenario: 後段機能の非参照
- **WHEN** `packages/spirits/src/repl/` と `packages/spirits/src/tools.ts` の import 指定子を列挙する
- **THEN** rlm / goal / note / skill / 配布基盤 / Phase 2 のモジュールへの import が存在しない

#### Scenario: ホスト関数の追加登録
- **WHEN** コンテキスト生成前に、呼ぶと `"hi"` を返す関数を名前 `hello` で登録し、セル `return hello()` を実行する
- **THEN** value は `"hi"` になり、REPL コアのコードは変更していない

#### Scenario: 組込名との重複登録
- **WHEN** 名前 `print` で関数を登録する
- **THEN** 登録時に例外が投げられる

#### Scenario: 同名の二重登録
- **WHEN** 名前 `hello` で 2 回登録する
- **THEN** 2 回目の登録で例外が投げられる

#### Scenario: コンテキスト生成後の登録
- **WHEN** コンテキスト生成後に名前 `late` で登録し、セル `return typeof late` を実行してから、reset:true でセル `return typeof late` を実行する
- **THEN** 1 つ目の value は `"undefined"`、2 つ目の value は `"function"` になる

### Requirement: ツールパラメータと結果
システムは tsrepl ツールをモデルから直接呼び出せる形で登録し、code(必須)、timeout(省略可、既定なし。クランプと同期実行の watchdog はそれぞれの要件に従う)、reset(既定 false)、description(省略可、開発時ログ用)を受け付けなければならない。(SHALL)
結果は、成功時に value と printed を、失敗時に error のみを整形済みテキストとして返さなければならない。失敗時は、ツール結果をエラーとして扱わせなければならない。結果テキストを切り捨てたときは、切り捨ての表記と全文のパスを結果に含める。(SHALL)
value は、循環参照・関数・undefined を含む値も例外を出さずに文字列化しなければならない。(SHALL)

#### Scenario: ツール登録と実行
- **WHEN** pi にパッケージを拡張ロードし、tsrepl を `{ code: "print(1); return 2" }` で呼ぶ
- **THEN** 結果テキストに printed の `1` と value の `2` が含まれ、ツール結果はエラーとして扱われない

#### Scenario: timeout を省略した実行
- **WHEN** pi にパッケージを拡張ロードし、tsrepl を `{ code: "return 1" }`(timeout なし)で呼ぶ
- **THEN** 結果テキストに value の `1` が含まれ、打ち切りの表記は含まれない

#### Scenario: 失敗時の結果
- **WHEN** tsrepl を `{ code: "throw new Error('boom')" }` で呼ぶ
- **THEN** 結果テキストは error だけで `boom` を含み、ツール結果はエラーとして扱われる

#### Scenario: 循環参照を含む value
- **WHEN** セル `const o: any = { n: 1 }; o.self = o; return o` を実行する
- **THEN** error は返らず、value のテキストに `n` と循環参照を示す表記が含まれる

### Requirement: 同期実行の watchdog
システムは、セルの最初の `await` より前の同期実行に対して、セル全体の timeout とは別に同期実行の watchdog を適用しなければならない。同期実行の watchdog は既定 30000ms とし、セル全体の timeout を指定した場合はその値と 30000ms の小さい方とする。(SHALL)
同期実行の watchdog による打ち切りは、セル全体の timeout による打ち切りと区別できる error とし、同期実行が上限を超えた旨と、セルを分けることまたは 1 セルの入力を小さくすることの提案を含めなければならない。この error にも、timeout の要件が定める 3 項目(打ち切った旨、部分実行によりコンテキストが不整合になり得る旨、`reset: true` で初期化できる旨)を含めなければならない。(SHALL)
この error に `await` を挟む案内を含めてはならない。(MUST) 最初の `await` より後ろの同期処理は watchdog で切れず、子の強制終了と REPL 状態の喪失で終わる。

#### Scenario: watchdog は指定 timeout に追従する
- **WHEN** timeout 1000 でセル `while (true) {}` を実行する
- **THEN** 1000ms までに打ち切られ、error に同期実行の上限を超えた旨と、セルを分けることまたは 1 セルの入力を小さくすることの提案が含まれる

#### Scenario: timeout 未指定でも watchdog が掛かる
- **WHEN** timeout を指定せずにセル `while (true) {}` を実行する
- **THEN** 30000ms までに打ち切られ、error に同期実行の上限を超えた旨と、`reset: true` の案内が含まれる

#### Scenario: 大きい timeout でも watchdog は 30000ms
- **WHEN** timeout 120000 でセル `while (true) {}` を実行する
- **THEN** 120000ms を待たず 30000ms までに打ち切られ、同期実行の上限を超えた旨が error に含まれる

#### Scenario: 同期 watchdog の文案に await を使った案内を出さない
- **WHEN** timeout 1000 でセル `while (true) {}` を実行する
- **THEN** error に `await null` と「`await` を含む単位へ分割」のいずれも含まれず、セルを分けることの提案が含まれる

### Requirement: 直前の value の保持
システムは、value を返して成功したセルの値を、永続コンテキストの `globalThis._` に設定しなければならない。(SHALL)
value を返さないセル、および error になったセルは `_` を変えてはならない。コンテキストの再生成は `_` も消さなければならない。(SHALL)

#### Scenario: 直前の value を読む
- **WHEN** セル `return 40 + 2` の後に別セル `return _` を実行する
- **THEN** 後続セルの value は `42` になる

#### Scenario: 計算の間にも使う
- **WHEN** セル `return [1, 2, 3]` の後に別セル `return _.length` を実行する
- **THEN** 後続セルの value は `3` になる

#### Scenario: value 無しセルは変えない
- **WHEN** セル `return 7` の後に別セル `print("side")` を実行し、続けて別セル `return _` を実行する
- **THEN** printed は `side` で、3 つ目の value は `7` のままになる

#### Scenario: error セルは変えない
- **WHEN** セル `return 7` の後に別セル `throw new Error("x")` を実行し、続けて別セル `return _` を実行する
- **THEN** 2 つ目のセルは error になり、3 つ目の value は `7` のままになる

#### Scenario: reset で消える
- **WHEN** セル `return 7` を実行した後、reset:true でセル `return typeof _` を実行する
- **THEN** value は `"undefined"` になる

### Requirement: 未提供のホストグローバルへの参照の提案
システムは、セルが `process`、`Bun`、`require` を参照して `ReferenceError` になったとき、error の提案 1 文で代わりの手段を示さなければならない。(SHALL) 代わりの手段は `await use("node:...")` とし、コマンドの実行が要る `Bun` では、`sh()` がルートのセッションでだけ使えることを添えて示す。提案はルートと `rlm` の子のどちらのセッションでも同じとする。
この場合の提案に、`globalThis` への代入を勧める文を含めてはならない。(MUST) それ以外の識別子の `ReferenceError` の提案は変えない。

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
- **THEN** error の提案に `globalThis` への代入が含まれる

### Requirement: ツール説明の use() の書き方
システムは、tsrepl のツール説明で、`use()` が Promise を返し `await` して使うことを、`await use("node:...")` の形の例で示さなければならない。(SHALL) 説明に載せる `use()` の例は、指定子の種類(`node:`、`bun:`、相対パス)を問わず、すべて `await` を付けた形でなければならない。(MUST) ツール説明は、セルに `process`、`Bun`、`require` が無いことも示さなければならない。(SHALL)

#### Scenario: await 付きの例
- **WHEN** 登録された tsrepl ツールの説明を取得する
- **THEN** 説明に `await use("node:` が含まれ、指定子を書いた例 `use("` の出現はすべて直前が `await ` である

#### Scenario: 無いグローバルの明示
- **WHEN** 登録された tsrepl ツールの説明を取得する
- **THEN** 説明に `process`、`Bun`、`require` が含まれる

### Requirement: ツール一覧と規則への掲載
システムは、tsrepl ツールに 1 行の promptSnippet を宣言し、モデルへ渡すシステムプロンプトのツール一覧に tsrepl を掲載しなければならない。(SHALL)
システムは、tsrepl ツールに promptGuidelines として次の 4 項目だけを宣言し、システムプロンプトの規則に追加しなければならない。(SHALL)

- ファイルを読むときは read、作成・書き換えるときは edit / write を使う。sed -i、ヒアドキュメント、スクリプトでファイルを書き換えない
- bash は 1 回の起動で終わり出力を自分で読むコマンドに使う(&& での連結、head / tail / wc / grep / rg / sort / uniq / cut / tr / cat / nl / column だけで絞り込むパイプ、sed -n の範囲表示、複数のファイルを引数で渡す形を含む)
- 出力をコードで扱う処理(値の抽出・集計・分岐・繰り返し・待機)と使い捨てのコードは tsrepl で TypeScript として書く。bash にシェルの制御構文、awk / jq / xargs、node -e などのインラインコードを書かない。process や Bun が必要で tsrepl に書けないときだけ、一時ディレクトリの .ts を bun で実行してよい
- python(python3、pip、uv、pytest を含む)は、対象プロジェクトの実行も含めて一切実行しない。JSON の読み取りと集計は tsrepl、ファイルの書き換えは edit を使う

promptSnippet はどのセッションの tsrepl でも宣言する。promptGuidelines は、`rlm` が生成する子セッションの tsrepl では空とし、それ以外のセッションの tsrepl では上記 4 項目を宣言する。(SHALL)

#### Scenario: ツール一覧への掲載
- **WHEN** 登録された tsrepl ツールの promptSnippet を取得する
- **THEN** 空ではなく、改行を含まない 1 行である

#### Scenario: 規則への掲載
- **WHEN** 登録された tsrepl ツールの promptGuidelines を取得する
- **THEN** 項目数は 4 で、ファイルの読み書きを read / edit / write に向ける基準、bash を単発で出力を自分で読む用途に限定する基準、出力をコードで扱う処理と使い捨てコードを tsrepl の TypeScript で書く基準、python を例外なく実行しない基準が含まれる

#### Scenario: 規則のフィルタ一覧はガードと一致する
- **WHEN** 登録された tsrepl ツールの promptGuidelines の bash の項目と、ガードが 3 段以上のパイプで許可するフィルタの一覧を比較する
- **THEN** 項目に列挙されたフィルタはガードの許可フィルタと同じ集合である

#### Scenario: 子の tsrepl は規則を宣言しない
- **WHEN** `rlm` が生成する子セッションの tsrepl の promptSnippet と promptGuidelines を取得する
- **THEN** promptSnippet は親と同じく空でなく、promptGuidelines は空である

### Requirement: セル実行ログの記録
システムは、`pi` の `appendEntry` を渡されて作られた tsrepl ツールについて、セルを 1 回実行するごとに、カスタムエントリ `tsrepl_cell` をセッションへ 1 件記録しなければならない。LLM のコンテキストへは送ってはならない。(SHALL)
記録に失敗してもセルの結果を変えてはならない。(MUST) `appendEntry` を渡されない tsrepl(`rlm` の子セッションを含む)は記録しない。

#### Scenario: 成功セルの記録
- **WHEN** `appendEntry` を渡された tsrepl で、セル `return 1` を実行する
- **THEN** `tsrepl_cell` エントリが 1 件追加され、`outcome` が `ok`、`timeoutMs` が null、`toolCalls` が空、`underscoreSet` が真になる

#### Scenario: 記録に失敗してもセルは成功する
- **WHEN** `appendEntry` が例外を投げる状態でセル `return 1` を実行する
- **THEN** セルの結果は成功で、value は `1` になる

#### Scenario: appendEntry の無い tsrepl
- **WHEN** `appendEntry` を渡さずに作った tsrepl でセルを実行する
- **THEN** `tsrepl_cell` エントリは記録されない

### Requirement: セル実行ログに中身を含めない
システムは、`tsrepl_cell` エントリに、セルのコード、value、printed、結果テキスト、`tool()` の引数、捕捉した例外のメッセージ本文、子が終了した理由の文言を含めてはならない。(MUST)
記録してよいのはメタデータに限る。既存のフィールド (実行時間、outcome、ツール呼び出しの名前と結果の分類、文字数など) と、この変更で追加するフィールド (捕捉の種別・時点・帰属・件数、子の終了コードとシグナル、進行中のホスト関数の名前、状態喪失) は記録してよいが、それ以外にプログラムの内容を推測できる値を含めてはならない。(MUST)

#### Scenario: 中身を記録しない
- **WHEN** セル `print("secret-token"); return "secret-value"` を実行する
- **THEN** エントリのどのフィールドにも `secret-token` と `secret-value` は含まれない

#### Scenario: 例外の本文を記録しない
- **WHEN** 未処理の Promise 拒否 `new Error("secret-token")` を出すセルを実行する
- **THEN** エントリのどのフィールドにも `secret-token` は含まれず、捕捉の種別・時点・帰属・件数だけが記録される

### Requirement: セル実行ログの実行フィールド
システムは、`tsrepl_cell` エントリに次のフィールドを持たせなければならない。(SHALL)
- `outcome`: `ok` / `error` / `timeout_cell` / `timeout_sync` / `aborted` のいずれか
- `durationMs`: セルの実行開始から結果が確定するまでの経過時間
- `timeoutMs`: クランプ後の timeout。省略したときは null
- `reset`: `reset: true` が指定されたか
- `codeChars`、`valueChars`、`printedChars`、`outputChars`: セルのコード、value、printed、整形後の結果テキスト全体の文字数

#### Scenario: 打ち切りの区別
- **WHEN** timeout 500 でセル `while (true) {}` を実行し、別に timeout 500 でセル `await new Promise((r) => setTimeout(r, 60000))` を実行する
- **THEN** 記録の `outcome` は 1 件目が `timeout_sync`、2 件目が `timeout_cell` になる

#### Scenario: timeout の記録
- **WHEN** timeout 1e12 を指定したセルと、timeout を省略したセルを実行する
- **THEN** `timeoutMs` は 1 件目が 2147483647、2 件目が null になる

### Requirement: セル実行ログの出力と tool() のフィールド
システムは、`tsrepl_cell` エントリに次のフィールドを持たせなければならない。(SHALL)
- `truncated` と `spill`: 出力を切り捨てたか、全文の保存結果(`saved` / `failed` / null)
- `underscoreSet`: セルの値を `_` に設定したか
- `toolCalls`: セル内の `tool()` と `sh()` の呼び出しごとの `{ name, isError, structured, exitCode, threw }`。`sh()` の呼び出しは `name` を `bash` として記録する。`exitCode` は構造化結果に整数の `exit_code` があるときだけ、それ以外は null。`threw` は呼び出しが例外を投げたか

#### Scenario: tool() 呼び出しの記録
- **WHEN** outputSchema を宣言したツール `sh` が `isError` 真で `{ exit_code: 2 }` を返す環境で、セル `await tool("sh", {}); await tool("no_such_tool", {})` を実行する
- **THEN** `toolCalls` は 2 件で、1 件目は `isError` 真・`structured` 真・`exitCode` 2・`threw` 偽、2 件目は `threw` 真になる

#### Scenario: 切り捨ての記録
- **WHEN** セル `print("x".repeat(120000))` を実行する
- **THEN** `truncated` が真で、`spill` が `saved` になる

#### Scenario: sh() 呼び出しの記録
- **WHEN** bash が有効な tsrepl でセル `await sh("printf one")` を実行する
- **THEN** `toolCalls` は 1 件で、`name` が `bash`・`isError` 偽・`structured` 真・`exitCode` 0・`threw` 偽になる

### Requirement: sh ホスト関数
システムは、tsrepl のセルに `sh(command, options?)` ホスト関数を提供し、bash ツールを `tool("bash", { command, ...options })` と同じ経路で実行して同じ結果を返さなければならない。(SHALL) 返す値は `tool()` と同じ規則で決まり、構造化結果としては `output` と `exit_code` などを含む。
`sh` は root の tsrepl で提供し(bash を呼び出せるかどうかを問わない。bash を呼び出せないセッションでは `tool("bash")` と同じ例外になる)、`rlm` が生成する子セッションの tsrepl では提供してはならない。(SHALL)
システムは、`sh` を提供する tsrepl のツール説明に `sh` の項を含めなければならない。(SHALL)
`sh` の実装は、`guard` と後段フェーズの機能(rlm、goal/note/skill CRUD、配布基盤、Phase 2 機能)を import・参照してはならない。(MUST)

#### Scenario: sh で bash を実行する
- **WHEN** bash が有効な tsrepl でセル `const r = await sh("printf one\\n"); return r.exit_code` を実行する
- **THEN** value は `0` で、`r.output` は `one` を含む

#### Scenario: tool("bash") と同じ結果になる
- **WHEN** 同じコマンドを `sh(command)` と `tool("bash", { command })` でそれぞれ実行する
- **THEN** 両者の `output` と `exit_code` は一致する

#### Scenario: エラー扱いの結果も構造化結果で返る
- **WHEN** 存在しないファイルの `cat` を `sh` で実行する
- **THEN** 例外にはならず、`exit_code` は 0 以外で、`output` にエラーメッセージが入る

#### Scenario: bash を呼び出せないときは tool() と同じ例外になる
- **WHEN** bash を呼び出せないセッションの tsrepl でセル `await sh("echo one")` を実行する
- **THEN** `tool("bash", { command: "echo one" })` と同じ内容の例外がセル内に投げられる

#### Scenario: ツール説明に sh が掲載される
- **WHEN** `sh` を提供する tsrepl ツールの説明を取得する
- **THEN** 説明に `sh` の項が含まれる

#### Scenario: 子セッションでは sh を提供しない
- **WHEN** `rlm` が生成する子セッションの tsrepl に公開されるホスト関数名を列挙する
- **THEN** `sh` は含まれない

#### Scenario: sh は後段機能に依存しない
- **WHEN** `packages/spirits/src/repl/` の import 指定子を列挙する
- **THEN** `guard` と後段フェーズのモジュールへの import が存在しない

### Requirement: tsrepl の実行プロセス
システムは、tsrepl ツールのインスタンスごとに、セルを実行する専用の子プロセスを 1 つ持つ。セル、永続コンテキスト (`globalThis` と `_`)、`use()` の import、`print` / `out`、結果の整形と出力上限は子の中で行わなければならない。(SHALL)
Pi プロセスは、ツールの登録、ホスト関数の実体、セッションへの記録を持つ。子は Pi プロセスと同じユーザー権限で走る。これは障害の分離であり、モデル生成コードからの隔離ではない。
子は 1 つの tsrepl ツールのインスタンスに属し、親である Pi プロセスと生存期間を共有する。`rlm` が生成する子セッションの tsrepl も、自分専用の子を持たなければならない。(SHALL)
子の中で走る実行コードは、後段フェーズの機能 (`rlm`、メモリ、スキル、TODO など) を知らない。(MUST)

#### Scenario: 同じ tsrepl の 2 つのセルは同じ子で走る
- **WHEN** 同じ tsrepl でセル `globalThis.marker = 7; return 1` を実行し、続けて別セル `return globalThis.marker` を実行する
- **THEN** 2 つ目の value は `7` になり、2 つのセルは同じ子の pid で走る

#### Scenario: 子は Pi プロセスと別である
- **WHEN** セル `return (await use("node:process")).pid` を実行し、それを Pi 側のプロセス id と比較する
- **THEN** 子の pid は Pi プロセスの pid と異なる

### Requirement: 子の起動と終了の時期
システムは、子を最初のセルの実行時に起動し、ツール定義を作った時点では起動しない。(SHALL) セッションの終了 (`session_shutdown`) には、そのセッションが持つ子をすべて終了しなければならない。(SHALL)
子は、親との接続が絶たれたときは自身を終了しなければならない。(MUST) 親のプロセスが異常に終了した場合も、子は自身を終了させて孤児を残さなければならない。(SHALL)
`rlm` の子セッションの tsrepl が持つ子は、その `rlm` 呼び出しが終わるときに終了させなければならない。(SHALL)
子の起動に失敗した場合、システムは要求したセルを error で返し、待たせたままにしない。(SHALL)
取り消されうる遷移の前の時点 (`session_before_switch` / `session_before_fork`) では子を終了しない。(MUST) 入れ替えが確定した後に届く `session_shutdown` で終了し、取り消された会話は同じ子を引き続き使う。

#### Scenario: 初回のセルで起動する
- **WHEN** Pi の拡張をロードし、まだ tsrepl を呼んでいない時点で子プロセスの有無を確認する
- **THEN** 子は起動していない。最初のセルの実行後に 1 つの子が存在する

#### Scenario: セッション終了で子も終わる
- **WHEN** 子が生きているセッションに対してセッション終了のイベントを発火する
- **THEN** 子は終了し、孤児として残らない

#### Scenario: 切り替えが取り消されたら子は生き残る
- **WHEN** 子が生きているセッションに対して、切り替え前とフォーク前のイベントを発火する (どちらもうまくいったことにしない)
- **THEN** 子は終了しておらず、続けて実行したセルは同じ子で成功する

#### Scenario: 親の接続が絶たれると子は終わる
- **WHEN** 生きている子に対して親が接続だけを絶つ
- **THEN** 子はシグナルを送られずに 2 秒以内に終了する

#### Scenario: 親が外部から強制終了されても子は残らない
- **WHEN** セルを実行した直後に、隔離した Pi プロセスを外部から `SIGKILL` する
- **THEN** 5 秒以内にその子プロセスは消えており、孤立して動き続ける子プロセスは無い

#### Scenario: 子の起動失敗は要求をぶら下げない
- **WHEN** 子を起動できない状態 (実行ファイルの起動が失敗する等) でセルを実行する
- **THEN** そのセルは error で返し、応答を待たされない。Pi プロセスは生存する

### Requirement: 子の起動環境にセッションの起動ファイルを読み込まない
システムは、子を、セッションのプロジェクトディレクトリが持つ `.env` の値とビルドツールの preload 設定を適用しない環境で起動しなければならない。(SHALL)
子は起動後にセッションの作業ディレクトリへ移動する。セルが `use()` で相対パスを指定したときの解決基準は、その移動後の作業ディレクトリとする。

#### Scenario: `.env` と preload を置いたプロジェクトでセルを使う
- **WHEN** `.env` に `SPIRITS_PROBE=from-dotenv` を置き、preload 設定がファイルを残すプロジェクトを作業ディレクトリとして、セル `return (await use("node:process")).env.SPIRITS_PROBE ?? "unset"` を実行する
- **THEN** value は `unset` であり、preload が残すファイルは作成されていない

#### Scenario: 相対 import はセッションの作業ディレクトリが基準
- **WHEN** セッションの作業ディレクトリにある `./cell-utils.ts` をセル `await use("./cell-utils.ts")` で読み込む
- **THEN** error にはならず、そのモジュールの値が使える

### Requirement: 失敗の発生元による帰属
システムは、各セルを実行の発生源をたどれる文脈の中で実行し、子の中で受け取った `uncaughtException` を、その文脈から発生元のセルに帰属させなければならない。(SHALL) 発生元として実行中のセルが特定できた失敗は、そのセルの待機を終らせて error とする。セルが結果を返した後に届いた失敗は後着とし、後着の注記の要件で扱う。

#### Scenario: 起動に失敗した子プロセス
- **WHEN** cwd に存在しない `./no-such.sh` を `await use("node:child_process")` の `spawn` で起動し、`exit` イベントだけを待ったセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は error で `ENOENT` と `posix_spawn` を含み、待機したままにはならず、Pi プロセスは生存し、2 つ目の value は `1` になる

#### Scenario: stream の例外
- **WHEN** `await use("node:fs")` の `createReadStream` に存在しないパスを渡してから待つセルを実行する
- **THEN** error になり、`ENOENT` を含む

#### Scenario: 自分で処理したエラーは捕捉しない
- **WHEN** cwd に無いバイナリを `spawn` で起動し、返った child の `error` にハンドラを付けて、そのハンドラが走るまで待ってから印を `return` するセルを実行する
- **THEN** 検出による error にはならず、ハンドラが走った旨の value が返る

#### Scenario: 前のセルに残した失敗は前のセルに帰る
- **WHEN** セル A が `setTimeout(() => { throw new Error("from-A") }, 80)` を予約して `return "a"` し、その後にセル B が 200ms 待って `return "b"` する
- **THEN** A は `"a"` を返し、B は error にならず `"b"` を返す。B の結果に後着の注記が付く

#### Scenario: 正常な待機は従来どおり
- **WHEN** `await new Promise((r) => setTimeout(r, 5)); return 1` するセルを実行する
- **THEN** error は返らず、value は `1` になる

### Requirement: 結果の確定前に入った失敗もそのセルの失敗にする
システムは、セルの値が確定した後、結果を組み立てる前に届いた失敗で、発生元がそのセルと特定できるものは、そのセルの error としなければならない。(SHALL)

#### Scenario: 確定後に届いた失敗で結果が error に変わる
- **WHEN** `setTimeout(() => { throw new Error("from-cell") }, 0)` を予約した直後に `return 9` するセルを実行する
- **THEN** value `9` は返らず、error になって `from-cell` を含む

### Requirement: 発生元を証明できない失敗は成否を変えない
システムは、`unhandledRejection`、およびどのセルの文脈でも起きていない例外を、発生元を証明できない失敗として扱い、どのセルの成否も変えてはならない。(SHALL) 値が確定しているセルの結果はそのまま返し、後着の注記の要件に従って注記を添える。

#### Scenario: 値は返り注記だけ付く
- **WHEN** `Promise.reject(new Error("boom")); return 3;` するセルを実行する
- **THEN** value は `3` で、結果に未処理の拒否があった旨の注記が含まれる

#### Scenario: 拒否を別の Promise 経由で待つセルは待ち続ける
- **WHEN** timeout 500 を指定し、未処理の Promise 拒否を作った後に `await new Promise(() => {})` で永久に待機するセルを実行する
- **THEN** 拒否によって待機は解けず、timeout による error が返る

### Requirement: 結果の確定順と永続コンテキスト
システムは、結果の確定と `_` の更新を、値が確定した後に置く猶予の後に行わなければならない。(SHALL) error になったセルは `_` を変えてはならない。(MUST) 捕捉した後も子は生存し、`globalThis` を変えてはならない。(SHALL)

#### Scenario: 捕捉で error になったセルは `_` を変えない
- **WHEN** セル `return 7` で `_` を `7` にし、続けてセル `globalThis.marker = 8; setTimeout(() => { throw new Error("from-cell") }, 0); await new Promise((r) => setTimeout(r, 50)); return 9` を実行し、続けて別セル `return [globalThis.marker, _]` を実行する
- **THEN** 2 つ目は error で `from-cell` を含み、3 つ目の value は `8` と `7` である (`_` は error になったセルの値にならない)

#### Scenario: 発生元を証明できない失敗は状態を変えない
- **WHEN** セル `globalThis.marker = 6; return 7` で `_` を `7` にし、続けて未処理の Promise 拒否を出すセル `globalThis.marker = 8; Promise.reject(new Error("boom")); return 9` を実行し、続けて別セル `return globalThis.marker` を実行する
- **THEN** 2 つ目は value `9` と注記を返し、3 つ目の value は `8` である (子は生存し `globalThis` が保たれる)

### Requirement: 捕捉による error の文案
捕捉によって error になったセルの結果には、捕捉した種別 (`uncaughtException` / `unhandledRejection`)、元の例外の種類とメッセージ、検出によってセルの待機を待てずに終わった旨、`reset: true` で初期化できる旨、提案 1 文を含めなければならない。(SHALL) error に REPL 実装ファイルのパスとスタックフレームを含めてはならない。(MUST)

#### Scenario: 文案の掲載
- **WHEN** `setTimeout(() => { throw new Error("tick") }, 5)` を予約し、30ms 待ってから `return 2` するセルを実行する
- **THEN** error に捕捉した種別、`tick`、待機を待てずに終わった旨、`reset: true` の案内、提案 1 文が含まれ、REPL の実装ファイルのパスとスタックフレームは含まれない

### Requirement: 後着の注記の集約
「後着の失敗の注記」が対象とする注記のすべてを、種別・時点・帰属の 3 フィールドの完全一致で 1 表記に集約し、件数を示さなければならない。(SHALL) 3 フィールドが同じで発生元のセルが異なる失敗も 1 グループとする。(SHALL) グループの項目と表記の並びは、各グループの最初の実着順とする。(SHALL) 注記は 1 行のままでなければならない。(MUST) 件数は発生したという事実の一部であり、発生元についての主張を増やしてはならない。(MUST) 件数が 1 のときは表記に件数を付けてはならない。(MUST) 注記を載せたセルについて、既存の記録規則どおり `tsrepl_cell` エントリが記録されるとき、そのエントリの `captures` にそのグループの項目があり、その `count` が集約した失敗の件数と等しくなければならない。(SHALL) セル自身の捕捉は `count: 1` の別項目として記録しなければならない。(MUST) `captures` の項目数は失敗の件数と一致するとは限らず、失敗の件数は各項目の `count` で表される。

#### Scenario: 同じ種別の後着が複数でも 1 表記に集約される
- **GIVEN** あるセルが同じ種別の throw をするタイマーを N (N ≥ 2) 本予約して応答し、かつ、そのセッションは `tsrepl_cell` エントリを記録する
- **WHEN** N 件の throw がすべて同じ時点・同じ帰属として後着として観測されたあとに続けて別セルを実行する
- **THEN** そのセルの結果の注記は、そのグループの件数付き 1 表記からなる 1 行であり、N 行にはならない
- **AND** そのセルの `tsrepl_cell` の `captures` には、そのグループの項目が 1 つだけ入り、`count` が N になる

#### Scenario: 種の異なる後着は混ぜて集約しない
- **GIVEN** あるセルが throw のタイマーと、未処理の拒否を作るタイマーを予約する
- **WHEN** 両方が後着として観測されたあとに続けて別セルを実行する
- **THEN** そのセルの注記は 1 行で、uncaughtException と unhandledRejection の 2 グループがそれぞれ 1 表記である
- **AND** そのセルの `captures` には 2 グループそれぞれの項目が 1 つずつ入り、合計 2 項目である

### Requirement: 保留中の注記は子を失うと失われる
保留中の注記は子の記憶である。子を失った (自発終了・`SIGKILL`・子閉じ) とき、システムはその注記を届けてはならない。(MUST NOT) 失われた旨の記録も残してはならない。(MUST NOT)

#### Scenario: 子を失うと保留中の注記は届かない
- **GIVEN** セル A が throw するタイマーを予約し、その後着の失敗が保留中の注記として観測済みで、そのセッションは `tsrepl_cell` エントリを記録している
- **WHEN** その注記が結果に載る前に子が失われ (あるセルが `(await use("node:process")).exit(0)` を実行する)、続けて別セルを実行する
- **THEN** 失ったセルの結果も次のセルの結果にも、その後着の注記は含まれない
- **AND** 両セルの `tsrepl_cell` エントリの `captures` に、その後着の失敗の項目は無い

### Requirement: 打ち切り競合では後着の注記の配送を保証しない
親がセルを打ち切ったあとに、同じ子が後着の注記付きで `ok` を返す場合は、「後着の失敗の注記」の配送義務の例外とする。親が返す結果にその注記が届くことは保証しない。その後着の失敗は、そのセルの `tsrepl_cell` エントリの `captures` に記録しなければならない。(MUST)

#### Scenario: 打ち切り後に子が応答しても注記は captures に記録される
- **GIVEN** 親が打ち切った (timeout または中断) セルと同じ子が生存中であり、後着の注記を保持していて、そのセッションは `tsrepl_cell` エントリを記録している
- **WHEN** その子が打ち切りの後に後着の注記付きで `ok` を返す
- **THEN** そのセルの `tsrepl_cell` エントリの `captures` に、その後着の失敗の項目が記録される
- **AND** 親が返す結果は打ち切りの結果である

### Requirement: 後着の失敗の注記
システムは、後着の注記を保持している子がセル結果を返す場合、後着として扱った失敗と、発生元を証明できない失敗を、注記として 1 回だけその結果に添えなければならない；子が喪失した場合は「保留中の注記は子を失うと失われる」とおり、持ち越さない。(SHALL) 注記の宛先は、観測の時点で組み立て中の結果があればそれ、無ければ生存中の子が次に返す結果とする。実行中のセルの成否は変えてはならない。(MUST)
注記を載せる結果が捕捉による error になったときも、保留している注記を捨ててはならない。その error の結果に添える。(MUST) 発生元がそのセルと特定できた失敗は注記の対象にならない。
注記は種別、発生元が特定できたか否か、発生の事実だけを示す。発生元を証明できない失敗の発生元を、注記は主張してはならない。(MUST) 後着した失敗の出力や値を、どの結果にも含めてはならない。(MUST) 同じ後着を 2 回以上注記しない。
後着は、注記を載せたセルの `tsrepl_cell` エントリに記録する。発生元と特定されたセルのエントリは書き換えない。(SHALL)

#### Scenario: 後着は次のセルに注記される
- **WHEN** 予約したタイマーがセルの応答より後に例外を出すセルを実行し、続けて、同じ生存中の子が応答する別セル `return 1` を実行する
- **THEN** 1 つ目のセルは value を返し、2 つ目のセルの結果に後着の注記が含まれる

#### Scenario: 注記は 1 回だけ
- **WHEN** 後着のあるセルの後に、同じ生存中の子が応答するセルを 2 つ続けて実行する
- **THEN** 注記が含まれるのは 2 つのうちの先頭だけである

#### Scenario: 後着の記録先
- **WHEN** セル A がタイマーを予約して成功し、その失敗が続けて実行したセル B の結果に注記として載る
- **THEN** A の `tsrepl_cell` は成功のまま記録され、B の `tsrepl_cell` の `captures` に `phase` が `late` の項目が入る

#### Scenario: 捕捉で error になった結果にも保留中の注記を載せる
- **WHEN** セル A が `setTimeout(() => { throw new Error("from-A") }, 50)` を予約して `return "a"` し、150ms 後にセル B が `setTimeout(() => { throw new Error("from-B") }, 0)` を予約して `return 1` して捕捉で error になり、続けて別セル `return "c"` を実行する
- **THEN** B の error には B 自身の捕捉と A の後着の注記が含まれ、C には後着の注記が含まれない。A の失敗の本文・値・出力はどの結果にも現れず、A の後着は B の `captures` に `phase` が `late` の項目として残り、C には残らない

#### Scenario: 発生元を証明できない注記は発生元を断定しない
- **WHEN** `Promise.reject(new Error("boom")); await new Promise((r) => setTimeout(r, 150)); return 3;` するセルを実行する
- **THEN** value は `3` で、注記は未処理の拒否である種別と発生元を特定できない旨を示し、「前のセル」など発生元を断定する表現を含まない

### Requirement: 子を失ったセルの結果
システムは、子の終了を観測した場合、およびセルの打ち切り (timeout または呼び出し元の中断) を要求した後に 1000ms の猶予を経ても子が次の要求を受け付けない場合に、子を `SIGKILL` で終了させなければならない。(SHALL) 猶予の内に打ち切りを受理した子は終了させず、そのまま次のセルを受け付けられるようにする。
このときのセルの error には、実行を続行できなかった旨、永続コンテキストを失った旨、`reset: true` で初期化できる旨、Pi セッションは継続している旨を含めなければならない。(SHALL) システムは失われたセルを自動で再実行してはならない。(MUST) 次のセルは新しい子を実行する。
喪失の帰属は、そのセルが実行されていた子の終了に限定しなければならない。(MUST) すでに閉じられた子や別の子の終了で、進行中のセルを状態喪失にしてはならない。
新しい子の起動を待っているセルへ、閉じた子の終了を帰属させない。(MUST) 起動を待っていた子自身の終了は子の起動の失敗として返す。

#### Scenario: 応答しなくなったセルを切り捨てる
- **WHEN** timeout 500 を指定し、`await Promise.resolve();` の後に `while (true) {}` を続けるセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は error で子の終了コードまたはシグナルと REPL 状態喪失の旨を含み、Pi プロセスは生存し、2 つ目は新しい子で value `1` を返す

#### Scenario: 子の自発的な終了を観測する
- **WHEN** `(await use("node:process")).exit(0)` するセルを実行し、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は REPL 状態喪失の error で、子の終了コード `0` の観測を示し、2 つ目は新しい子で value `1` を返す

#### Scenario: 中断されたセルの子も切る
- **WHEN** timeout を指定せず 60000ms 待機するセルの実行中に呼び出し元の中断シグナルが abort され、子が打ち切りの応答を返さない
- **THEN** 猶予の経過後に子は `SIGKILL` され、error には呼び出し元の中断で打ち切った旨と REPL 状態喪失の旨が含まれる

#### Scenario: 打ち切りを受理した子は生き残る
- **WHEN** timeout 500 を指定し、`await new Promise((r) => setTimeout(r, 60000))` するセルを実行して打ち切った後、続けて別セル `return 1` を実行する
- **THEN** 1 つ目は timeout の error で REPL 状態喪失の旨を含まず、2 つ目は同じ子で value `1` を返す

#### Scenario: 閉じた子の終了は進行中のセルを落とさない
- **WHEN** 子 A でセルを 1 つ実行し、A を閉じた直後に新しい子 B でセルを開始したあと、A の終了が親に届く
- **THEN** 進行中のセルは error にならず、子 B の結果をそのまま返し、`stateLost` は偽である

#### Scenario: 閉じた子の終了は新しい子の起動中も進行中のセルを落とさない
- **WHEN** 子 A でセルを 1 つ実行し、A を閉じた直後に新しい子 B へのセルを開始し、B の起動が済む前に A の終了が親に届く
- **THEN** 進行中のセルは A の終了では error にならず、B の起動後に実行されてその結果を返し、`stateLost` は偽である

### Requirement: ホスト関数の呼び方を保つ中継
システムは、`out` / `print` / `use` を子の中で完結させ、それ以外の登録済みホスト関数はセルから呼ばれたときに Pi 側で実行しなければならない。(SHALL) 呼び出しの形はセルから見えていたものと同じで、同期で値を返す関数は同期で返し、同期で失敗する関数は同期で失敗し、Promise を返す関数は Promise を返して完了を後から受け取る。
`goal()` の同期の取得と設定、`goal()` と `goal(undefined)` の区別、任意の関数の登録、ルートと `rlm` の子で異なる公開名の集合は従来どおりとする。

#### Scenario: goal は同期で値を返し同期で失敗する
- **WHEN** セル `const p = goal(); return typeof p` と、続けてセル `try { goal(42); return "no throw" } catch (e) { return "thrown" }` を実行する
- **THEN** 1 つ目の value は `string` で、2 つ目の value は `thrown` である (待機や `await` を必要としない)

#### Scenario: 登録された名前と公開範囲
- **WHEN** ルートの tsrepl と `rlm` の子が公開するホスト関数の名前を列挙する
- **THEN** ルートには `tool` / `sh` / `rlm` / `goal` / `note` と組み込みが並び、`rlm` の子には組み込みと入れ子の `rlm` だけが並ぶ

### Requirement: 中継で越える値の境界
システムは、ホスト関数の引数と結果を構造的複製で渡せる値に限定しなければならない。(SHALL) 関数、クラスインスタンス、`Symbol` を引数または結果として送ろうとした呼び出しは、セル内で catch できる例外とし、送れなかった値の種類を示さなければならない。(SHALL)
`tool()` と `sh()` の結果の規則 (構造化結果か、テキストか、例外か) は Pi 側で決まったまま子に伝える。進行中の呼び出しはそのセルの中断によって中断する。
`undefined` は越えられる値とする。呼び出しの引数と結果のどの位置にある `undefined` も、その位置を保って往復しなければならない。(MUST) 打ち切り指定の省略と明示的な `undefined` の違いなど、値の有無を読む呼び出しが子を経ても同じ意味を持つためとする。

#### Scenario: sh の結果は Pi 側で決まったまま返る
- **WHEN** bash が有効な tsrepl でセル `const r = await sh("printf one\\n"); return r.exit_code` を実行する
- **THEN** value は `0` で、`r.output` は `one` を含む

#### Scenario: 越えられない値を渡した呼び出し
- **WHEN** セル `try { await tool("echo", { fn: () => 1 }) } catch (e) { return String(e) }` を実行する
- **THEN** value は例外の文になり、関数が渡せない旨が含まれる

#### Scenario: 越えられない値を返す関数
- **WHEN** `Symbol` を返すホスト関数を登録して、それをセルから呼ぶ
- **THEN** 呼び出しは catch できる例外になり、送れなかった値の種類が含まれる

#### Scenario: 入れ子の `undefined` は位置を保つ
- **WHEN** ホスト関数の引数に `{ timeout: undefined, items: [undefined, 1] }` を渡すセルを実行し、親側で受け取った形を返す
- **THEN** 親が受けた値は `"timeout" in args` が真で `args.timeout === undefined`、`args.items[0] === undefined` かつ `"0" in args.items` が真であり、例外は出ない

#### Scenario: 親の中断は子に伝わる
- **WHEN** 実行中のセルについて呼び出し元の中断シグナルが abort される
- **THEN** 子は進行中のホスト関数の待機を取りやめ、セルは中断された旨の error になる

### Requirement: セルの副作用が子に閉じる範囲
システムは、セルが `use()` 経由で変更したプロセスの作業ディレクトリと環境変数を、その子にだけ留めなければならない。(SHALL) Pi プロセスの作業ディレクトリと環境変数は変わらない。
`tool()` および `sh()` が使う作業ディレクトリは Pi 側の値のままとする。`use()` の cwd 相対指定の解決は、子の作業ディレクトリを基準とする。子は起動時にセッションの作業ディレクトリへ移動するため、セルが作業ディレクトリを変えない限り Pi と同じディレクトリが基準になる。

#### Scenario: chdir は Pi に及ばない
- **WHEN** セル `const p = await use("node:process"); p.chdir("/"); return p.cwd()` を実行し、続けて別セル `return (await sh("pwd")).output.trim()` を実行する
- **THEN** 1 つ目の value は `/` で、2 つ目の output は Pi 側の作業ディレクトリである (`/` ではない)

#### Scenario: chdir の後の相対 import は子の変更を追う
- **WHEN** セルで作業ディレクトリをセル用の一時ディレクトリへ変えた後、そのディレクトリにある `./moved-utils.ts` を `await use("./moved-utils.ts")` で読み込む
- **THEN** error にはならず、Pi 側の同名モジュールは読まれない

#### Scenario: 環境変数の変更は Pi に及ばない
- **WHEN** Pi 側で未設定の `SPIRITS_PROBE` について、セル `const p = await use("node:process"); p.env.SPIRITS_PROBE = "in-child"; return p.env.SPIRITS_PROBE` を実行し、続けて別セル `return (await sh("printf '%s' \"$SPIRITS_PROBE\"")).output` を実行する
- **THEN** 1 つ目の value は `in-child` で、2 つ目の output は空である

### Requirement: セル実行ログの子実行のフィールド
システムは、`tsrepl_cell` エントリに次のフィールドを持たせなければならない。(SHALL) `captures` (捕捉項目の配列。各項目は `{kind, phase, attributed, count}`。`kind` は `uncaught` / `rejection`、`phase` は `running` / `assembling` / `late`、`count` は失敗の件数で 1 以上)、`childExit` (子を失ったときの `{code, signal}`、失わなければ null)、`pendingHostFns` (子を失ったときに進行中だったホスト関数の `{name, tool}` を呼び出しごとにすべて)、`stateLost` (永続コンテキストを失ったか)。
`phase` は記録を載せるセルとの関係を示す。(MUST) 発生元が前に終わったセルだと分かった失敗と、どのセルも走っていないときに観測した失敗は `late`、それ以外は観測時に結果を組み立てていたセルの時点で `running` / `assembling` とする。

#### Scenario: 捕捉と状態喪失の記録
- **WHEN** `Promise.reject(new Error("boom")); return 3;` するセルと、`(await use("node:process")).exit(0)` するセルを同じ tsrepl で実行する
- **THEN** 1 件目の `captures` は `kind` が `rejection`、`phase` が `assembling`、`attributed` が偽、`count` が 1 で `stateLost` は偽、2 件目の `childExit` は code `0` と signal null で `stateLost` は真になる

#### Scenario: 実行中に観測した未処理の拒否は `running` で記録する
- **WHEN** `Promise.reject(new Error("boom")); await new Promise((r) => setTimeout(r, 150)); return 3;` するセルを実行する
- **THEN** value は `3` で、`captures` は `kind` が `rejection`、`phase` が `running`、`attributed` が偽、`count` が 1 になる (`late` ではない)

#### Scenario: 子を失わないセルの記録
- **WHEN** セル `return 1` を実行する
- **THEN** `captures` は空、`childExit` は null、`pendingHostFns` は空、`stateLost` は偽になる

### Requirement: 子を失ったときの outcome と進行中の呼び出しの記録
子を失ったセルの `outcome` は、子の自発終了とシグナル死による失敗が `error`、打ち切り要求後の `SIGKILL` による失敗が `timeout_cell` または `aborted` (打ち切りの起因が timeout か呼び出し元の中断か) でなければならず、いずれも `stateLost` は真とする。(SHALL)
`pendingHostFns` は、その呼び出しが完了を観測できなかったという事実だけを記録する。失敗でも取り消し済みでもないと記録してはならない。(MUST)

#### Scenario: 進行中のホスト関数の記録
- **WHEN** セルが `rlm` と `sh` を同時に進行中にしている間に子が死ぬ
- **THEN** `childExit` は null ではなく、`pendingHostFns` は `rlm` と `sh` (tool 名 `bash`) の 2 件になる

### Requirement: ツール説明での実行場所と喪失の案内
システムは、tsrepl のツール説明に、セルが Pi とは別の子プロセスで走ることを示し、次の 4 点を含めなければならない。(SHALL)

- 子の中で捕捉した例外はセッションの終了ではなくセルの error になること
- 子は再起動され、再起動すると `globalThis` と `_` は失われること
- 打ち切っても止まらないセルは子が強制終了され、同じセルの再実行は行われないこと
- 作業ディレクトリと環境変数への変更は子に留まり、その後の `sh()` と `tool()` は Pi 側の作業ディレクトリを使うこと

システムは、ツール説明に、セルが Pi 本体や端末を停止させる旨の案内を含めてはならない。(MUST)

#### Scenario: 案内の掲載
- **WHEN** 登録された tsrepl ツールの説明文を取得する
- **THEN** 説明文に、別プロセスで走る旨、捕捉した例外がセルの error になる旨、状態喪失と強制終了、作業ディレクトリと環境変数が子に留まる旨が含まれ、プロセス全体が応答しなくなる旨の案内は含まれない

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
