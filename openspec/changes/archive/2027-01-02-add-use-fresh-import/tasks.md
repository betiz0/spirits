# Tasks

## 1. fresh の実装と子プロセスでの検証

待つグループ: なし

- [x] 1.1 `packages/spirits/test/child-entry.test.ts` に、実際の子プロセスで `use()` がモジュールキャッシュを使い回すことを再現するケースを追加する。`createHarness()` のセッションディレクトリに `m.ts` を `export const v = 1;` で置き、`return (await use("./m.ts")).v` で `1` を受け取り、`m.ts` を `export const v = 2;` に書き換えてから同じセルを再度実行し、value が `1` のままになることを確かめる。あわせて、`dep.ts`(`export const dep = 1;`)を相対 import する `main.ts`(`export const v = dep;`)でも、`dep.ts` を `2` に編集しても 2 回目が古い値になることを確かめる。検証: `cd packages/spirits && bun test test/child-entry.test.ts` が成功し、追加したケース名が出力に出る。
- [x] 1.2 `packages/spirits/src/repl/fresh-import.ts` を追加し、cwd 相対の import を受け持つ関数を 1 つ export する。引数は import 先の URL、fresh かどうか、`HostFnScope.signal` とする。design Decision 1・2・5 のとおり、プラグインを最初の fresh で 1 回だけ登録し、`activeGen` が立っている間だけ `./` `../` と絶対指定子の解決結果に `?fresh=<n>` を付ける。`Bun.resolveSync` の再入と、`/node_modules/` を含む読み込み元では `undefined` を返す。Decision 6 のとおり fresh を排他にし、import の決着か signal の中断で解放する。`packages/spirits/test/fresh-import.test.ts` に次のケースを追加する: 本体・直接の依存先・間接の依存先が編集後に追従する、`import.meta.dir` が元のディレクトリのまま、fresh なしはキャッシュされ fresh の後も置き換わらない、並行する fresh 2 件と通常 1 件が正しい値を返す、終わらない fresh が signal の中断後に後続を止めない、終わらない通常 import が別の通常 import を止めない、待っている間に中断された呼び出しは import せず例外になる、構文エラーを直した後の fresh が直した値を返す、bare 指定子のパッケージ内部が 1 回だけ評価される。複雑度か重複の件数が増えたらコードを直す。正本の値を上げるのは `ARCH-COMPLEXITY` の例外に当たるときだけとし、下回ったら正本の値を下げる。検証: `cd packages/spirits && bun test test/fresh-import.test.ts test/architecture-conventions.test.ts test/complexity-ratchet.test.ts` と、リポジトリルートの `bun run check` が成功する。
- [x] 1.3 `packages/spirits/src/repl/hostfns.ts` の `use()` を `use(spec, options?)` にし、cwd 相対の指定子を 1.2 の関数に渡す。fresh は `isRecord(options) && options.fresh === true` のときだけ有効にする。`resolveImportTarget` の判定は変えない。`node:` / `bun:` は `fresh` の有無にかかわらず通常の `import` をそのまま使う。`packages/spirits/test/hostfns.test.ts` に、`fresh: true` で編集後が返ること、`fresh: false` とオブジェクトでない第 2 引数ではキャッシュが返ること、`node:fs` に `fresh` を付けても組込が返ることを確かめるケースを追加し、既存のケースは変えない。検証: `cd packages/spirits && bun test test/hostfns.test.ts test/architecture-conventions.test.ts test/complexity-ratchet.test.ts` と、リポジトリルートの `bun run check` が成功する。
- [x] 1.4 `packages/spirits/test/child-entry.test.ts` に fresh のケースを追記する (1.1 と同じファイル)。次を子プロセスで確かめる: 通常の `use()` の後に編集して fresh で読むと本体・直接の依存先・間接の依存先が編集後になる、fresh の後の通常の `use()` は古いまま、`Promise.all` の fresh 2 件と通常 1 件が `2`・`2`・`1` を返す、timeout 500 で打ち切った `hang.ts` の fresh の後に次のセルの fresh が値を返す、構文エラーの error に `./m.ts` が含まれ、直した後は `3` が返る、`globalThis` と `_` が fresh の前後で残る、bare 指定子のパッケージ内部の評価が 1 回、`node:fs` に `fresh: true` を付けても `typeof fs.readFileSync` が `"function"`、`../outside.ts` に `fresh: true` を付けても拒否される。検証: `cd packages/spirits && bun test test/child-entry.test.ts` が成功する。

## 2. ツール説明と文書

待つグループ: なし

- [x] 2.1 `packages/spirits/src/tools.ts` の `TSREPL_DESCRIPTION` に、ファイルを編集した後は `await use("./m.ts", { fresh: true })` で読み直すことと、`fresh` なしでは編集前の結果のままになることを 1 行足す。`packages/spirits/test/tools.test.ts` に、この例と 2 つの旨が説明に含まれることを確かめるケースを追加する。`tools.test.ts` には `speed-up-test-loop` の未コミットの変更があるため、ケースの追加だけを行い、他の差分に触れない。検証: `cd packages/spirits && bun test test/tools.test.ts` と、リポジトリルートの `bun run check` が成功する。
- [x] 2.2 `docs/spirits-m1-repl.md` §3 の注入関数と §5 の手順 3、`packages/spirits/README.md` の「既知の制約」の `use()` の項に、`await use("./m.ts", { fresh: true })` の書き方、読み直す範囲(相対 import の依存先まで。bare 指定子のパッケージと、読み込み後の動的 import は対象外)、通常のキャッシュを置き換えないこと、繰り返すとメモリが増えることを書く。`packages/spirits/README.md` には `speed-up-test-loop` の未コミットの変更があるため、該当する項だけを編集する。検証: `rg -n 'fresh: true' docs/spirits-m1-repl.md packages/spirits/README.md` が両方のファイルで一致し、`git diff` で他の差分が変わっていない。

## 3. 最終検証

待つグループ: 1, 2

- [x] 3.1 `bun run check`、`bun run test:fast`、`openspec validate add-use-fresh-import --strict` を 1 回ずつ実行し、すべて exit 0 にする。検証: 3 つのコマンドの終了コードが 0 である。

## 4. 深い検証の指摘への対応

待つグループ: 1, 2, 3

- [x] 4.1 (C-1、W-1、G-1) `packages/spirits/src/repl/fresh-import.ts` を design Decision 5・6 に合わせる。通常の import は、先行する fresh の終了を signal なしで待ち、`import(target)` の結果を中断と競わせずに返す。signal は `plainRunning` から外す時期(import の決着か中断の早い方)を決めるためだけに使い、呼び出し時点で中断済みなら登録しない。fresh がセルの終了で例外になる動作は変えない。プラグインの登録は通常の import では行わず、`importFresh` の import 直前だけで行い、登録時期のコメントも直す。`withFreshQuery` は削除し、呼び出し箇所に `?fresh=<n>` を直接付ける。`packages/spirits/test/child-entry.test.ts` に、spec の Scenario「待たずに終えたセルの通常の読み込みが完了する」と「セルの終了後に呼んだ通常の use() がモジュールを返す」のケースを加え、前者は後着の注記が付かないことも確かめる。検証: `cd packages/spirits && bun test test/fresh-import.test.ts test/hostfns.test.ts test/child-entry.test.ts test/architecture-conventions.test.ts test/complexity-ratchet.test.ts` と、リポジトリルートの `bun run check` が成功する。
- [x] 4.2 (S-1、S-2、W-2、W-3、W-4) テストの検出力を上げる。(a) `test/fresh-import.test.ts` と `test/child-entry.test.ts` の bare 指定子のケースに、fresh で 2 回読んだ後に `node_modules` 内の `state.js` を `fresh` なしで読む手順を加え、評価回数が 1 のままなことを確かめる。(b) `test/fresh-import.test.ts` に、`node_modules` 内のモジュールを直接 fresh で読むと依存先が編集前の値のままになるケースを加える。(c) 終わらない fresh のケースは、`hang.ts` の評価が始まった印を確認してから中断する。(d) 待っている間に中断されたケースは、先行する fresh の解放後に別のモジュールを fresh で読み終えてから、対象が評価されていないことを確かめる。(e) `test/child-entry.test.ts` の cwd 外のケースは、セッションディレクトリの親に `outside.ts` を置き、error に `outside the session cwd` が含まれることを確かめる。(f) `test/child-entry.test.ts` の「セルが書いた環境変数は親の `sh` に届かない」の先頭行の改行を元に戻し、`test/tools.test.ts` の「description explains the fresh re-import」を「The expected numbers come from the constants」のコメントより上へ移す。検証: `cd packages/spirits && bun test test/fresh-import.test.ts test/child-entry.test.ts test/tools.test.ts` が成功する。`fresh-import.ts` の `/node_modules/` の除外を一時的に外すと (a) の 2 ケースと (b) が失敗し、fresh の import を中断と競わせないように一時的に変えると (c) が失敗し、どちらも戻すと成功する。
- [x] 4.3 (S-1) `docs/spirits-m1-repl.md` §5 の手順 3 と `packages/spirits/README.md` の「既知の制約」で、読み直しの対象外を「`node_modules` 配下のモジュールが import する先(`node_modules` 内を直接 `use()` で読む場合も含む)」に直す。`packages/spirits/README.md` の他の未コミットの差分には触れない。検証: `rg -n 'node_modules. 配下のモジュール' docs/spirits-m1-repl.md packages/spirits/README.md` が両方のファイルで一致し、`rg -n 'bare 指定子のパッケージ内部' docs/spirits-m1-repl.md packages/spirits/README.md` が一致しない。
- [x] 4.4 4.1〜4.3 の後に `bun run check`、`bun run test:all`、`openspec validate add-use-fresh-import --strict` を 1 回ずつ実行する。検証: 3 つのコマンドの終了コードが 0 である。

## Workflow follow-up

- レビュー要件を満たしたら、利用者の指示に従って change を archive する。
