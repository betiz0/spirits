# spirits M1 設計書: 永続 TypeScript REPL

- フェーズ: M1 / 版 v1.0 / 2026-10-07
- 前提文書: spirits 設計書 v0.4(§4.1, §4.2)

## 1. 目的

Pi 拡張として「永続 TypeScript REPL ツール」を単体で動作させる。本フェーズの成果が spirits の心臓部であり、M2 以降はすべてこの上に積む。

## 2. 依存関係ルール

**許可される依存(前段・外部のみ):**

- Pi 上流の Extension API(`registerTool`, `ctx.executeTool`(codemode), `pi.appendEntry`, イベントフック)
- Bun ランタイム API(`Bun.Transpiler`)と `node:vm`

**禁止される依存(後段への参照):**

- M2 の配布基盤(bin エントリ、コンパイル環境)を import しない、存在を前提にしない。M1 は上流 pi を bun で直接起動する形で開発・検証する
- M3 の `rlm`、M4 の `goal`/`note`/skill CRUD を REPL コアから参照しない

**将来拡張点(後段が M1 に登録する形):**

- REPL コンテキストへのホスト関数注入は **レジストリ方式**とする。M1 は `HostFnRegistry`(`{ name, description, create(scope) }` の登録口)だけを定義する。M3(M4)は自分の関数(`rlm`,`goal` 等)をこの Registry に登録する。M1 コアは登録される関数の中身を知らない。これにより「後段に依存しないが後段から拡張できる」構造を保つ

## 3. スコープ

やる:

- `repl/transpile.ts`: `Bun.Transpiler({ loader: "ts" })` ラッパ。セル文字列→JS 変換、構文エラーをそのまま actionable メッセージ化
- `repl/context.ts`: `vm.createContext()` の遅延生成(初回ツール呼び出し時)、ホスト関数注入、リセット API
- `repl/cell.ts`: セル評価パイプライン(下記)
- `repl/format.ts`: 戻り値・print 出力・エラーの整形、truncate
- `tools.ts`: `pi.registerTool("tsrepl", ...)` 登録
- 注入関数: ビルトインが `out(v)`, `print(...args)`, `use(spec, options?)`(Promise を返すので `await use("node:fs")` の形で使う。`options.fresh === true` で、cwd 相対の本体と相対 import の依存先をディスクから読み直す), `tool(name, args)`。`sh(command, options?)` はビルトインではなく root の tsrepl 登録が渡す関数で、`tool("bash", { command, ...options })` と同じ結果を返す(`rlm` の子は bash を持たないので持たない)
- node:vm ESM 系(`vm.SourceTextModule`, `importModuleDynamically`)の実機スパイク

やらない:

- `rlm`(M3)、`goal`/`note`/skill CRUD(M4)
- パーサによる最終式自動返却(M5 で採否)
- コンパイルバイナリ、install.sh(M2)
- REPL 状態のセッション間永続化(設計書 §11、非目標)

## 4. ツール定義

- 名称: `tsrepl`。`exposure: "direct"`(モデルから直接呼べる主力ツール)、`executionMode: "sequential"`(セルを直列実行)
- TypeBox スキーマ:

| フィールド | 型 | 既定 | 意味 |
|---|---|---|---|
| `code` | string | 必須 | 実行する TypeScript セル |
| `timeout` | number(ms) | 既定なし | セル全体の打ち切り。[500, 2147483647] にクランプ。未指定では打ち切らない。同期実行には別の watchdog(既定 30000ms)が常にかかる |
| `reset` | boolean | false | true なら実行前にコンテキストを再生成 |
| `description` | string | 省略可 | モデルが意図を添える欄(ログ用) |

- 戻り値: `{ value?, printed?, error? }` を整形済みテキストとして content 化。成功時は value と printed、失敗時は error のみ

## 5. セル評価パイプライン(Phase 1 明示方式)

1. `transpile.ts` で TS→JS 変換。変換エラーは「何行目のどの構文が原因か」を含めて返し、実行は行わない
2. `cell.ts` が変換結果を async IIFE で包む(トップレベル await 吸収):
   - 構造: `(async (require) => { <変換済みコード> })()` を `vm.Script`(ファイル名 `tsrepl-cell.js`)化し `runInContext` 実行。IIFE の `require` 引数は未指定なので undefined になり、Bun.Transpiler の `typeof require` 畳み込みを打ち消す
   - 戻り値の扱い: セル内で `return <expr>` または `out(<expr>)` を使った場合、その値を結果とする。どちらも無ければ value は undefined(printed のみ返る)。**最終式の自動捕捉はしない**(M5 の採否対象)
   - 永続の範囲: セルをまたいで残るのは `globalThis` への代入(`globalThis.x = ...` または宣言なしの代入 `x = ...`)だけ。加えて、value を返して成功したセルの値を REPL が `globalThis._` へ代入する(value 無しセルと error セルは `_` を変えず、`reset` で消える)。IIFE 内の `const` / `let` / `function` / `class` はセル内に閉じる。この規則はツール説明でもモデルに示す
3. `await use(spec, options?)`: Promise を返すので `await` が要る(実測で `await` 漏れの `ReferenceError` が繰り返し出ており、ツール説明・コードモード・エラー提案のすべてで `await` 付きの例を示す)。`node:` / `bun:` の組込と、セッション cwd を基準に解決して cwd 配下に収まる `./` / `../` 相対パスだけを許可し、動的 `import()` する。`options.fresh === true` のときは、指定子本体と相対 import で直接・間接にたどれる依存先を現在のファイル内容で読み直す。読み直すのは cwd 配下の自分のコードで、`node_modules` 配下のモジュールが import する先(`node_modules` 内を直接 `use()` で読む場合も含む)と、読み込みが終わった後に実行する動的 import は対象外(通常のキャッシュを使う)。`fresh` の結果は通常の `use()` が使うキャッシュを置き換えないので、編集後は毎回 `fresh: true` が要る。`fresh` を繰り返すと generation ごとのモジュールインスタンスが残り、子プロセスのメモリが増える。`node:` / `bun:` の組込に `fresh` を付けても同じ組込を返す。ベア指定子(同梱依存)・絶対パス・cwd 外・リモート URL は拒否し、理由を含む例外をセルへ投げる。M1 では URL 開放の opt-in を設けない(ベア指定子は M2 以降で検討)
4. `tool(name, args)`: `ctx.executeTool` で呼び出せるツール(direct ツール、codemode ツール、deferred ツール)から `tsrepl` 自身を除いたものを実行する。`outputSchema` の宣言を見るのはエラー扱いのときだけである。成功時は宣言にかかわらず、`structuredContent` があればそれを、無ければテキストを返す。エラー扱い(`isError`)のときは、そのツールが `outputSchema` を宣言していて結果に `structuredContent` が含まれる場合だけ例外にせず構造化結果を返すため、bash の非ゼロ終了はデータとして読める(成否は `exit_code` で確認する)。例外になるのは、構造化結果の無い失敗・`outputSchema` を宣言しないツールの失敗・存在しないツール・呼び出せないツール・`tsrepl` 自身の指定で、いずれもツールのエラーテキストを含む例外としてセル内に投げ、セル内で catch できる
5. `sh(command, options?)`: 上記 `tool("bash", ...)` と同じ経路(`executeTool` と同じ結果規則)で bash を 1 回実行する短縮形で、`repl/hostfns.ts` の `createShHostFn()` が作る。ビルトインではないため子セッションには届かず、cell 組み込みの名簿にも入らない。セルログ(`tsrepl_cell` の `toolCalls`)には `name: "bash"` として載る
6. 出力捕捉: `print()` は 1 行としてバッファへ追記し、結果の printed として返す。整形後の結果テキスト全体には §6 の出力上限(51200 文字と全文ファイル)が掛かる。`out(v)` は value を設定する。コンテキストのホストグローバルは `setTimeout` / `clearTimeout` / `fetch` / `URL` / `TextEncoder` / `TextDecoder` / `structuredClone` だけとし、`process` / `Bun` / `require` / `console` は提供しない(console 参照は print に誘導)
7. タイムアウト: 打ち切りを 2 つに分ける。セル全体の timeout は指定時のみ(既定なし=打ち切らない)で [500, 2147483647] にクランプし、外側の race が待つ。同期実行(最初の `await` より前)には同期 watchdog を常にかけて、既定 30000ms、timeout 指定時は `min(timeout, 30000)` を vm の `timeout` に渡す(大きい timeout を指定しても同期ハングは 30000ms で止まる)。打ち切りメッセージは 2 種を区別できる: vm の `ERR_SCRIPT_EXECUTION_TIMEOUT` は同期実行の上限超過と「セルを分けるか、1 セルの入力を小さくしてください」の提案、race は従来の文言。どちらも「打ち切った旨、部分実行でコンテキストが不整合になり得る、`reset: true` で初期化できる」を含める。呼び出し元(Esc)の中断は `toolContext.signal` 経由で timeout 未指定でも効く。**`await` の後に始まる同期ループは待機で打ち切れない**が、セルは別プロセスで走っているので、打ち切りを受け付けないセルは子ごと終了させる(§10)
8. 実行モード: `executionMode: "sequential"` に加え、セル評価の入口でもキューで直列化する。実行を終えたセル(timeout 打ち切りを含む)の非同期処理が後から `print` / `out` を呼んでも、その出力や値は他のセルの結果へ混ぜない

## 6. エラー整形方針(format.ts)

- 実行時エラー: 例外の種類とメッセージ + 行番号 + その行の抜粋 + 「次に試すべきこと」の提案 1 文。行番号は `tsrepl-cell.js` のフレーム行番号から 1 を引いた値(元のセル行に対応)で、抜粋は変換後コードの該当行。`console` の参照には `print` を、意図的に無い名前(`context.ts` の `MISSING_GLOBALS` に並ぶ `process` / `Bun` / `require`)にはそれぞれの `await use("node:...")` を、それ以外の未定義参照(宣言を後続セルへ持ち越そうとした場合)には `globalThis` への代入を案内する。プロンプトへ代入を勧める文言はないため、代入で取り戻せない名前を提案が誤爆することはない。子セッションも同じ `format.ts` を通るので同じ提案になる
- トランスパイルエラー: `Bun.Transpiler` のエラー位置(`position.line - 1`)と `lineText` を提示し、コードは実行しない
- スタックトレースは `tsrepl-cell.js` のフレームだけを使い、ホスト側内部情報(REPL 実装ファイル、テスト)を含めない
- 出力上限: 整形後の結果テキスト全体(成功時は value / printed、失敗時は error)に 1 回適用。51200 文字を超えたら先頭 30720 + 末尾 20480 を残して中間を切り捨て、切り捨てた文字数を明記する。単位は JavaScript の文字列長(bash の 50KB と同じオーダー)。切り捨てたときは全文を `os.tmpdir()` の `spirits-tsrepl-<hex>.txt`(モード 0600)へ保存し、結果テキストにそのパスを書く。保存に失敗してもセルの成否は変えず、パスの代わりに保存できなかった旨を書く(bash と同じ寿命で、削除は OS の tmp 掃除に任せる)

## 7. スパイクタスク(M1 冒頭で実施)

`vm.SourceTextModule` / `importModuleDynamically` が Bun 1.4.2 で実際に動くかを最小コードで検証する(公式文書間で記述が矛盾するため)。結果に応じて:

- 動く → Phase 2 実装の選択肢として記録(M5 の判断材料)
- 動かない → Phase 1 方式を継続採用。設計書 §4.2 の該当記述を「検証済み・不採用」に更新

スパイク結果は `docs/spikes/vm-esm.md` に記録した。スパイク記録は `remove-pi-fork` で repo から削除し、fork 最終タグに残す (`git show spirits-fork-final:docs/spikes/vm-esm.md`)。

## 8. テスト計画(bun test)

| # | ケース | 期待 |
|---|---|---|
| 1 | 変数を代入するセルの後、別セルで参照 | 永続コンテキストで値が残る |
| 2 | `return 式` / `out(式)` / 無返却の 3 パターン | value が正しく取れる |
| 3 | トップレベル await(Promise 返却セル) | 正しく待機して value が返る |
| 4 | 構文エラーのセル | 実行されず、行番号付きエラー |
| 5 | 実行時例外 | セル内行番号 + 提案付きエラー、コンテキストは生存 |
| 6 | timeout 超過セル | 打ち切りメッセージ |
| 7 | `await use("node:fs")` 許可 / `await use("https://...")` 拒否 | allowlist 動作 |
| 8 | `reset:true` | 変数が消えている |
| 9 | print 大量出力 | truncate 動作と文字数明記 |

## 9. 完了条件

- 上流 pi を `bun` で起動し、`packages/spirits` を拡張ロードした状態で `tsrepl` が使える
- 上記テスト全件パス
- スパイク結果が記録されている

## 10. セルは専用子プロセスで走る(`contain-tsrepl-async-errors`)

セルは Pi と同じプロセス(`vm`)では実行しない。`await` の後に登録されたタイマーやストリームが later に throw すると、それはセルの外で起きた失敗になり、Pi の `uncaughtException` ハンドラが効いてセッションごと終わる。ハンドラを後から差し替えても勝てない(ホストが `prependListener` で先に並んでいる)。なので実行の場を子プロセスへ移し、抜け出した失敗は子の側で受け止める。

- **起動**: `process.execPath` に `BUN_BE_BUN=1`、引数は `--no-env-file run -`。子の本文は標準入力から渡るので、子はディスク上にファイルを要しない。単一の拡張 bundle だけで配るため、本文はビルド時に子専用 bundle として作り、`SPIRITS_TSREPL_CHILD_BODY` 文字列として本体 bundle に埋め込む(追加アセットは増やさない)。ビルドされていない開発実行では、入口ファイルを絶対パスで importする 1 行の本体を渡す。標準入力から読んだ本文には自分のディレクトリがなく、子は中立なディレクトリで始まるため、相対 specifier では入口の `./cell.ts` に届かない
- **中立な作業ディレクトリ**: 子は `mkdtemp(join(tmpdir(), "spirits-repl-child-"))` で起動する。セッションのプロジェクトで `.env` や preload が読まれるのを防ぐためで、`--no-env-file` がそれを確実なものにする。セッションの作業ディレクトリはセルごとに渡して追う。ただし親の値が動いたときだけ `chdir` するので、セルが `use()` で変えたディレクトリは次のセルに残る。入れないディレクトリは子の失敗にしない(次のセルが再度試す)
- **孤児を残さない**: 子は fd5 を `readSync` で塞ぐ見張り Worker を持つ。親はその書き口を生きたまま持つだけで、親が死ぬと EOF になって子自身が `SIGKILL` される。正常な終了は IPC の切断で伝え、子は自発的に抜ける。返事をしない子は猶予 (1000ms) の後に親が `SIGKILL` する
- **発生元の帰属**: 子は AsyncLocalStorage で「今どのセルが走っているか」を持つ。実行中の失敗はそのセルの error になり、値を返した直後の失敗は、結果を組み立てる前に一度だけ待って拾う(待たせるのはその待機まで)。それ以降と、未処理の Promise 拒否(発生元を特定できない)は、次の結果に 1 回だけ注記を付ける。注記に例外本文・コード・値は載せず、`tsrepl_cell` にも `{kind, phase, attributed, count}` しか残らない
- **ホスト関数の同期問い合わせ**: `goal()` のように `await` なしで返る関数は、子のブロックする読み込みで答えなければならない。fd3 に要求を書き、fd4 から長さ付きフレームで読む(親は `readSync` を使わず非同期に読むので、親のループは止まらない)。Promise を返す callable は呼び出し ID だけ先返して、IPC の `settle` で成否を届ける。`tool()` と `sh()` は親で完結し、`toolCalls` も親で記録される。Pi 側の作業ディレクトリで走るため、子側で `chdir` しても及ばない
- **子を失ったセル**: 子は再起動するが、`globalThis` と `_` は失われる。error には REPL 状態喪失・`reset: true`・Pi セッション継続・自動再実行しない旨を載せ、`outcome` は自発終了とシグナル死が `error`、打ち切り要求後の `SIGKILL` が `timeout_cell` / `aborted`、`stateLost` は常に真。進行中のホスト関数は呼び出しごとに `pendingHostFns` へ残す

## 11. リスク

- **vm ESM 未実装の場合**: Phase 1 方式のまま進む。M5 の選択肢が 1 つ減るだけで M1 は完結する
- **async IIFE ラップによる行番号ずれ**: format.ts のオフセット処理が不十分だと誤誘導する → テスト #4/#5 で担保
- **Bun 版 tsrepl が pi 開発時の通常フローと喧嘩**: 開発中は環境変数 `SPIRITS_DEV=1` で verbose ログを出す口だけ用意する
