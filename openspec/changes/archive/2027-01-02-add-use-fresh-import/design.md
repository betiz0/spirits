# Design

## Context

設計の根拠は `proposal.md` の Why と、`docs/spirits-m1-repl.md` §3 (スコープの注入関数) と §5 (セル評価パイプライン) にある。`use()` は今 `repl/hostfns.ts` で `await import(resolveImportTarget(spec, cwd))` を 1 回するだけであり、子プロセスの ESM モジュールキャッシュをそのまま使う。`use()` は `child-entry.ts` の `LOCAL_HOST_FN_NAMES` に含まれるため、実際のセルでは子プロセスの中で走る。

Bun 1.5.0 (pinned runtime と同じ) の単体スクリプトでの実測:

- 同じ URL を再度 `import()` すると、ファイルを編集しても 1 回目の値が返る。
- 指定子に `?x=1` を付けると本体は新しくなるが、本体が相対 import している依存先は 1 回目の値のまま返る。
- `Bun.build({ entrypoints: ["./main.ts"], target: "bun", format: "esm", write: false })` は相対 import を 1 ファイルにまとめ、編集後の内容で再 import できる。`external: ["somepkg"]` を付けると bare import を残せる。まとめたファイルを別名で import すると `import.meta.dir` は書き出し先のディレクトリを指す。
- `Bun.plugin` の `onResolve` で、相対・絶対 import の解決結果に `?fresh=<n>` を付けると、本体と相対依存先の両方が編集後に追従する。`import.meta.dir` / `import.meta.filename` / `import.meta.path` は元のディレクトリのままで、`import.meta.url` だけが `?fresh=<n>` を含む。`new URL("./asset", import.meta.url)` は query を捨てて正しいパスになる。拡張子なし import、`.js`、`.json`、`.cjs` も追従した。`bun run -` (標準入力から本体を読む子と同じ起動) と、プラグイン登録後の遅い登録でも動いた。

レビュー後に `bun run --no-env-file -` で追加した実測:

- `onResolve` の `args.importer` は query を含まない。fresh なモジュールからの import と通常の import を、読み込み元のパスで見分けることはできない。
- `AsyncLocalStorage` の値は入口の `import()` の解決にだけ届き、依存先の解決では `undefined` になる。
- `file:` URL を `import()` すると、`onResolve` の `args.path` には絶対パスが渡る。
- `onResolve` の中で `Bun.resolveSync` を呼ぶと同じ `onResolve` に再入する。再入を防がないとスタックがあふれるか、query が重なってパス長の上限を超える。
- 共有の世代を排他で守る方式 (Decision 6) では、並行する fresh 2 件と通常 1 件が、それぞれ編集後・編集後・キャッシュの値を返した。終わらない import は、中断シグナルで排他を解放すると後続を止めなかった。構文エラーの後に直して fresh で読むと、直した値が返った。
- 読み込みが終わった後に呼んだ動的 import は、編集前の値を返した。
- fresh 中に初めて読んだ bare パッケージの内部の相対 import は、除外しないと query が付き、`state.js` が 2 回評価された。読み込み元が `/node_modules/` を含むときに書き換えないようにすると、評価は 1 回だった。

実装後の検証で、変更前のコードと子プロセスで比べた実測:

- 通常の import をセルの signal の中断で失敗させると、待たずにセルを終えた `use()` と、セルの終了後に呼んだ `use()` が例外になった。変更前はどちらもモジュールを返していた。signal は正常に終わったセルでも中断される。
- `/node_modules/` の除外を外しても、`main.ts` を fresh で 2 回読むだけでは `state.js` の評価は 1 回のままだった。パッケージの入口がキャッシュされるためで、続けて `state.js` を通常の `use()` で読むと差が出る。
- `node_modules` 内のモジュールを直接 fresh で読むと、本体は読み直されるが、その依存先は編集前の値のままだった。

### 前提

- `Bun.plugin` は `@types/bun` 1.4.2 の型にあり、pinned runtime の Bun 1.5.0 で実測した。
- `fresh` はモデルが編集後に明示的に使う再読み込みであり、自動検出ではない。
- 依存先の探索は通常の import 解決を借りる。自分で import 文を解析しない。

## Goals / Non-Goals

**Goals:**

- `use(spec, { fresh: true })` で、指定子本体と相対 import の依存先を現在内容で返す。
- 既存の `use(spec)` と `globalThis` / `_` の挙動を変えない。
- `resolveImportTarget` の許可範囲を変えない。
- 実装を `spirits:repl` 層の新規ファイル 1 つに閉じる。

**Non-Goals:**

- ファイル監視による自動再読み込み。
- `use()` の許可範囲の拡大(ベア指定子・URL・cwd 外)。
- モジュールキャッシュの削除・メモリ回収。
- `import.meta.url` から query を消すこと。
- 読み込みが終わった後に実行される動的 import の読み直し。

## Decisions

### Decision 1: 再読み込みは `Bun.plugin` の `onResolve` に generation query を付ける方式を採る

fresh な import の間だけ、相対・絶対指定子の解決結果に `?fresh=<n>` を付ける。入口は `resolveImportTarget` が返した URL に同じ query を直接付けて import する。Bun はモジュールキャッシュの鍵に解決済み指定子を使うため、query が変わると本体も相対依存先も読み直される。`onResolve` は `activeGen` が立っている間だけパスを返し、それ以外は `undefined` を返して既定の解決に戻す。解決には `Bun.resolveSync` を使い、その呼び出し中の再入では `undefined` を返す。解決に失敗したときも `undefined` を返し、エラーは既定の解決に出させる。

- 代替案 (却下、依頼の第一候補): `Bun.build` で本体と依存先を 1 ファイルにまとめ、一時ファイルへ書いて import する。まとめた内容は編集後に追従するが、`import.meta.dir` / `import.meta.url` が一時ファイルの場所を指すため、`new URL("./asset", import.meta.url)` や `import.meta.dir` を読むモジュールが壊れる。一時ファイルの後始末も要る。`external` で node_modules を残せない場合、編集のたびに node_modules を再 bundle することになる。
- 代替案 (却下): 依存グラフを一時ディレクトリへ同じ構造でコピーして import する。`import.meta.dir` が変わる点は `Bun.build` と同じで、グラフの歩行を自分で実装する必要が増える。
- 代替案 (却下、継ぎ目を追加しない): 入口の URL にだけ query を付け、プラグインを登録しない。依存先が古いままで、Scenario「fresh で相対 import の依存先も編集後が返る」を満たさない。
- 代替案 (却下、継ぎ目を追加しない): 子プロセスを作り直して読み直す。`globalThis` と `_` を失い、Requirement「fresh と既存の REPL 状態」に反する。
- 対価: プロセス全体のモジュール解決に割り込む層が 1 つ増える。これで Scenario「fresh で相対 import の依存先も編集後が返る」「間接の依存先も編集後が返る」を満たす。`activeGen` の間だけ作用する。`import.meta.url` に query が付く。
- 撤回条件: Bun がモジュールキャッシュを無効化する API を提供したとき、または Bun の更新で fresh のテストが通らなくなったとき。
- 継ぎ目を追加しない案と撤回条件は、レビューで決定し、利用者が承認(2027-01-02)。

### Decision 2: node_modules と bare 指定子は書き換えず、通常のキャッシュを使い回す

`onResolve` の filter は `./` `../` と絶対パスだけにし、bare 指定子と `node:` / `bun:` は書き換えない。読み込み元のパスが `/node_modules/` を含むときも書き換えない。この除外が無いと、fresh 中に初めて読んだパッケージの内部だけが別の instance になる (Context の実測)。編集するのは cwd 配下の自分のコードであり、node_modules を generation ごとに複製する意味がなく、singleton も保てる。

- 代替案 (却下): `Bun.build` の `external` で node_modules を残す。bare 指定子の解決を既定に任せる点は同じだが、`Bun.build` 方式の他のコスト(`import.meta.dir` の変化、一時ファイル)も引き受ける必要がある。
- 代替案 (却下): node_modules も generation query で書き換える。singleton が generation ごとに分裂し、メモリと初期化コストが増える。
- パッケージ内部の除外は、レビューで決定し、利用者が承認(2027-01-02)。根拠は上の実測と、proposal の「相対 import でたどれる依存先」。撤回条件: workspace のパッケージを bare 指定子で読み、編集後の反映が必要になったとき。
- `use()` の入口が `node_modules` 内のモジュールでも、そこから先は同じ規則で読み直さない。検証で決定し、利用者が承認(2027-01-02)。根拠は、利用者が承認した「`node_modules` のパッケージは読み直さない」。代替案 (却下): 入口と同じパッケージの中だけ読み直す。承認された範囲を広げ、パッケージを見分ける処理も要る。撤回条件: `node_modules` 内を直接編集して確かめる使い方が繰り返し必要になったとき。

### Decision 3: `node:` / `bun:` の `fresh` は通常の import と同じ結果を返す

組込は再評価できないため、`fresh: true` でもキャッシュされた組込をそのまま返す。エラーにしない。`fresh` を汎用のヘルパーから条件なく付けられるようにする。組込の import は Decision 6 の排他にも入れない。

- 代替案 (却下): 組込に `fresh` を付けたらエラーにする。`use("node:fs", { fresh: true })` のような機械的な呼び出しが壊れ、得るものが無い。

### Decision 4: オプションは `fresh === true` のときだけ有効にする

`use(spec, options?)` の第 2 引数は、`isRecord(options) && options.fresh === true` のときだけ fresh を有効にする。`fresh: false`、未指定、`fresh` 以外のキー、オブジェクトでない第 2 引数は従来どおりのキャッシュを使う。既存の `isRecord` を使い、新しい検証の芽を足さない。

- 代替案 (却下): `fresh` が boolean でないときに例外にする。型の誤りを早期に拾えるが、モデル生成コードの呼び出しが壊れやすく、要件にも無い。

### Decision 5: プラグインは最初の fresh import で 1 回だけ登録する

`use()` の fresh 経路で、プロセスごとの登録済みフラグを見て未登録なら `Bun.plugin` を登録する。登録済みなら何もしない。プラグインは `activeGen` が立っていない限り `undefined` を返すため、Pi プロセスで in-process の `Repl` を直接使うテストでも通常 import は変わらない。実運用では `use()` は子プロセスでだけ走るので、Pi 側には登録されない。

- 代替案 (却下): `child-entry.ts` の起動時に登録する。子専用にはなるが、`use()` の実装が entry に依存し、in-process のテストで fresh を試せない。
- 代替案 (却下): `use()` のたびに登録する。同じプラグインが増え、解決順が不安定になる。

### Decision 6: generation は import ごとに採番し、fresh な import を排他にする

レビューで決定し、利用者が承認(2027-01-02)。

問題: `activeGen` はプロセスで 1 つしかない。セルは直列でも、1 つのセルの `Promise.all` や、timeout で打ち切られて残った import は重なる。排他が無いと、先に終わった import が `activeGen` を消し、残りの依存先が黙って古い値になる。

解決: cwd 相対の `use()` を次の規則で動かす。

- fresh な import は、先行する fresh と実行中の通常 import の終了を待ってから `seq += 1` し、`activeGen = seq` にして import する。終わったら、失敗したときも `activeGen` を `undefined` に戻す。
- 通常の import は、先行する fresh の終了だけを待つ。fresh が無ければ待たず、通常の import どうしは従来どおり並行する。
- 通常の import の結果は signal の中断と競わせず、呼び出し側へそのまま返す。セルの終了後に完了する場合も、終了後に呼ばれた場合も、変更前と同じようにモジュールを返す。先行する fresh は自分の signal で必ず解放されるため、その終了を待つ間も中断では打ち切らない。
- 「終了」は、import の決着か `HostFnScope.signal` の中断の早い方とする。この signal はセルの終了時に必ず中断される (`repl/cell.ts` の `#runCell`)。終わらない import が残っても、次のセルは止まらない。
- fresh な import は、自分のセルが終わったら例外にする。待っている間に終わった場合は import しない。排他を解放した後に残りの依存先を読むと、古い値が混ざりうるためである。
- 実行中の通常 import を数えるのは fresh が待つためだけで、呼び出し時点でセルが終わっている通常の import は数えない。

根拠: 共有状態を使わずに世代を引き継ぐ経路が、Bun 1.5.0 には見つからなかった (Context の実測)。

- 代替案 (却下): `args.importer` の query から世代を引き継ぐ。`importer` に query が含まれない。
- 代替案 (却下): `AsyncLocalStorage` で世代を渡す。依存先の解決に届かない。
- 代替案 (却下): `onLoad` でソース中の相対指定子に query を書き足す。`onLoad` は query 付きのパスを受け取るため世代は分かるが、書き換える位置を知るには import 文の解析が要り、文字列の置換では無関係な文字列も書き換わる。
- 代替案 (却下): 通常の import も含めてすべて直列にする。fresh を使わないセルの並行 import の挙動まで変わる。
- 代替案 (却下): 通常の import もセルの終了で例外にする。規則は fresh と揃うが、既存の `use(spec)` の挙動が変わる。
- 代替案 (却下): 排他なしで `activeGen` を共有する。並行する import で古い値を黙って返す。
- 撤回条件: Bun の `onResolve` が読み込み元の query を渡すようになったとき。世代の引き継ぎに置き換え、排他を外す。
- 通常の import をセルの終了で失敗させない規則は、検証で決定し、利用者が承認(2027-01-02)。根拠は Goals の「既存の `use(spec)` の挙動を変えない」と、Context の変更前との比較。撤回条件: セルの終了後の `use()` を仕様として禁止するとき。

### Decision 7: fresh の結果は通常のキャッシュを置き換えない

レビューで決定し、利用者が承認(2027-01-02)。`fresh` の後に `use(spec)` を `fresh` なしで呼ぶと、最初に通常の `use()` で読んだ値が返る。根拠は proposal の「オプションなしの `use(spec)` は従来どおり」。編集後は毎回 `fresh: true` が要ることを、ツール説明で案内する。

- 代替案 (却下): `fresh` の後は通常の `use()` も新しい版を返す。既存の挙動が変わり、指定子ごとの版の対応表も要る。
- 撤回条件: `fresh` の後に通常の `use()` で古い値を読む誤りが、実際の利用で繰り返されたとき。

## Risks / Trade-offs

- [Risk] 繰り返し fresh するとモジュールインスタンスが generation の数だけ残り、子プロセスのメモリが増える。Bun にはモジュールキャッシュの削除 API が無い。 → Mitigation: 非目標として明記し、README に書く。`fresh` は編集直後の確認に使い、ループで呼ばない。子が終了したらメモリは戻る。
- [Risk] `import.meta.url` に `?fresh=<n>` が付く。`import.meta.url` をファイルパスとして読むコードは query を含んで失敗する。 → Mitigation: `import.meta.dir` / `filename` / `path` は元のままである。`new URL("./x", import.meta.url)` は query を捨てることを実測ずみ。必要ならモジュール側で `import.meta.filename` を使う。
- [Risk] 読み込みが終わった後にモジュールの関数が実行する動的 import は、編集前の値を返しうる。 → Mitigation: spec と `docs/spirits-m1-repl.md` に対象外と書く。その依存先を直接 `use(..., { fresh: true })` で読めば編集後が返る。
- [Risk] 打ち切られたセルや、セルの終了後に呼ばれた通常の import、読み込みが終わったモジュールの動的 import が、別の fresh の最中に解決されると、その fresh の query が付く。 → Mitigation: 返るのは現在のファイル内容で、古い値にはならない。余分な instance が 1 つ増えることは受け入れる。
- [Risk] モジュールのトップレベルが、同じセルの別の `use()` の完了を待つと、fresh の排他で互いに待ち続ける。 → Mitigation: fresh を使うときだけ起きる。セルの timeout か中断で解放される。
- [Risk] `Bun.plugin` の挙動が Bun の版で変わる。Bun 1.4.x のソース実行では未実測である。 → Mitigation: 配布物と CI は 1.5.0 で、`bun run -` の子と遅い登録を通るテストが挙動の変化を検出する。
- [Risk] fresh なグラフが相対・絶対 import で cwd 外をたどれば、そこも読み直される。 → Mitigation: 許可範囲は入口指定子の `resolveImportTarget` が決め、`fresh` は広げない。通常の import と同じ辺だけをたどる。`node_modules` 配下のモジュールが import する先は読み直さない (Decision 2)。
- [Risk] セッションの cwd 自体が `node_modules` 配下にあると、自分のコードの依存先も読み直されない。 → Mitigation: spec と文書に範囲を書く。編集した依存先を直接 `use(..., { fresh: true })` で読めば、そのモジュール本体は編集後が返る。

## Open Questions

なし。
