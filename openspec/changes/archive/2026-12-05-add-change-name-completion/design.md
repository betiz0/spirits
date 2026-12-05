# Design

## Context

spirits は Pi の公開 API で拡張を積む。入力欄の補完は `ctx.ui.addAutocompleteProvider(factory)` で既存の `/` と `@` の補完の上に積める。factory は現在の provider を受け取り、それをラップした provider を返す(`pi-coding-agent` の `AutocompleteProviderFactory`)。公式例 `pi/examples/extensions/github-issue-autocomplete.ts` が `session_start` で `pi.exec` と併せて同じ形をしており、これを型として使う。

確定させたホストの振る舞いは以下(pi 1.6.0 の配布コードで確認。`tui/` は `@earendil-works/pi-tui`、`agent/` は `@earendil-works/pi-coding-agent`)。

- 印を打った時点の自然起動: `tui/components/editor.js:1037-1042` は provider の `triggerCharacters` に載る文字を語の境界(`178-182` の trigger pattern)で受け、`{force:false}` で補完を開く。打ち進めた文字も `1045-1056` で同じ判定を通り、一覧が開いている間は `1057-1060` の `updateAutocomplete()` で絞り込まれる。
- `%` の補完が `/` のコマンド名補完と違うのは、`%` の一覧では Enter も Tab も送信にならないこと(`/` のコマンド名では Enter がそのまま送信になる)、と印 `%` は語の境界の直後に打たれたものだけになること、の 2 点である。この対比は仕様の要件文の長さの制限に収めたいので、design に書く。
- 一覧が開いている間の Tab と Enter: `tui/components/editor.js:606-655`。Tab(`618-630`)は選択中の候補を `applyCompletion` に渡し、Enter(`633-655`)は `/` のコマンド名の文脈のときだけ送信に落ちる。`%` を prefix に持つ一覧は送信に落ちない。
- 一覧が閉じた状態の Tab: `tui/components/editor.js:1911-1920` はコマンド名の文脈以外を `force:true, explicitTab:true` で要求し、`2001-2011` で候補が 1 件なら一覧を出さずに挿入する。
- 候補が 0 件なら一覧は閉じる: `tui/components/editor.js:1996-1999`。
- 要求の直列化: `tui/components/editor.js:1951-1966` は前の要求の Promise を待ってから次を開始する。前の要求が待ったまま終わらないと、後続の `@` と `/` も止まる。
- 要求の妥当性: `tui/components/editor.js:2017-2024` は**要求を始めた時点**のテキストとカーソルしか見ない。すでに開いた一覧を再び検証はしない。
- カーソル移動は一覧を検証しない経路と検証する経路がある(1.6.0 で配布コードを確認):
  - `End`・`Home`・単語単位の移動は `moveToLineEnd()` / `moveToLineStart()` / `moveWordBackwards()` / `moveWordForwards()` から `setCursorCol()` を呼ぶだけで(`tui/components/editor.js:1240-1245`、`1361-1369`、`1666-1682`)、補完の再要求はしない。一覧はそのまま残り、確定は動かした後のカーソルで行われる(`1894-1905`、`618-655`)。Decision 6 はこの経路のために必要。
  - 矢印キーは `moveCursor()` の末尾で `if (this.autocompleteState) this.updateAutocomplete()` を行う(`tui/components/editor.js:1592`、`1649-1651`)。新しいカーソル位置で再要求される。ただし**一覧が閉じていると矢印は再要求しない**(同じ節が閉じているときは何もしない。`handleBackspace()` は閉じていても補完可能な位置なら再要求する。`1165`、`1219-1236`)。なので「語の外にスペースがある状態で一覧を開く → 右矢印」は打鍵順として作れない(スペースを打った要求で一覧は閉じ、矢印では開かない)。実機では語の外へ出る再要求(左矢印で `%` より前へ出る、語を打ち進める)で一覧が閉じ、その Enter は送信になることを `tui-verify.md` 2.3 と 2.4 で確かめた。ただし**再要求が 0 件で閉じるとは限らない**。`updateAutocomplete()` は `force: <一覧が force 状態か>` で要求し(`2054-2059`)、`force` でない要求でも既定の provider は空白の直後なら空の接頭辞でそのディレクトリのファイル候補を返す(`tui/autocomplete.js:372-393`)。なので `%` 語の外へ出た要求を既定の provider に渡すと、一覧は閉じずにファイル一覧へ入れ替わり、次の Enter は送信ではなく挿入になる(実測 `%fix ` → `%fix .claude/`)。語の外で一覧を閉じるのは wrapper の役割で、Decision 9 の仕分けに入れる(Risks)。
- `shouldTriggerFileCompletion` の既定は `tui/autocomplete.js:680-688`。空白を含む行頭 `/` を拒否せず、Tab のコマンド名補完は `force:false` で通るため、`%` のために上書きする必要は無い。
- wrapper の寿命: `agent/modes/interactive/interactive-mode.js:2241-2244` が wrapper を積んで組み立て直し、`2077` が reload とセッション差し替えで wrapper を捨てて組み立て直す。組み立ては `596-611` で、返ってきた provider の `triggerCharacters` を集めて editor に渡す。
- RPC モードの `addAutocompleteProvider` は no-op(`agent/modes/rpc/rpc-mode.js:199`)。
- `pi.exec(command, args, {cwd, signal, timeout})` は `{stdout, stderr, code, killed, truncated}` を返す(`agent/core/exec.d.ts`)。
- pi-tui のルート export には `fuzzyFilter` と `replaceControlCharacters` が載る(`pi-tui/dist/index.d.ts:21,35`)。**`autocompleteBoundaryRegex` は載らない。** pi-tui には `exports` が無く、spirits の規約は bare specifier しか許可しない(`docs/architecture/convention-registry.md` ARCH-PI-BOUNDARY)ので、境界の規則は自前に書く。
- OpenSpec 2.2.0 は `openspec list --json` の変更名をディレクトリ名からそのまま採る(`openspec/dist/core/list.js:110-116`)。名前の生成時検証は掛からない。ルート解決は最寄りの `openspec/` が最優先で、計画ディレクトリが有れば `openspec/config.yaml` のストア宣言は無視される(`openspec/dist/core/root-selection.js:191-219`)。ルートも宣言も解決できないときは終了コード 1 で stdout に `{"status":[{"code":"no_openspec_root",...}]}` を出す。

`verify/change-root.ts` は同じ CLI を `Bun.spawn` で起動しているが、検証レポート保存の読み取りは今回の決定で移設も変更もしない。

## Goals / Non-Goals

**Goals:**

- `%` の補完を、Pi の `/` のコマンド名補完と同じ操作感で積む(自然起動、打ち進める絞り込み、0 件で閉じる、1 件の直接挿入、Enter で送らない)。
- 候補は要求ごとに取得した時点の一覧を出し、取得できなかった回は候補を出さない。
- `@` と `/` の補完、入力欄の操作、セッション開始を、`%` 補完の成功失敗どちらでも壊さない・待たせない。
- 新しい層と規約正本の変更を増やさない。

**Non-Goals:**

- スキル・プロンプトテンプレート・Pi 自体・`verify` 層の変更。
- 候補一覧の UI の作り直し、tasks の進捗と status の表示、`%` 以外の印、アーカイブ済みの補完、`--store` を名指す入力文法。
- 候補の時間によるキャッシュ(TTL と更新間隔の固定値は作らない)。

## Decisions

### Decision 1: 既存の `commands` 層の 1 ファイルに置く

`packages/spirits/src/commands/change-completion.ts` を新設し、provider の組み立てと登録の両方を入れる。呼び出し元は `packages/spirits/src/index.ts` の `optional("change name completion", () => registerChangeNameCompletion(pi), () => {})` で、既存の `registerManagedCommands` と並ぶ 1 行を増やすだけにする。`registry:layers` と `registry:layer-members` は変更しない(`src/commands/` は `spirits:shared` とホスト両方へ依存できる)。重複の ratchet(`docs/architecture/convention-registry.md` の `duplicationBaseline`。`test/architecture-conventions.test.ts:38` は超過も不足も失敗にする)も変更しない。新設ファイルが重複グループを増やした場合は新しいコード側を書き換えて解消し、解消できない場合は実装を止めて報告する(tasks 3.4、Risks)。

代替案 1: 新しい兄弟層 `completion` に provider と register を 2 ファイルで置く。層の表・所属表・層数の記述・兄弟層の列挙を同じ変更で直す必要があり、検査の更新漏れが新たな失敗になる。今回追加する機能 1 つに対して表の編集が大きく、利用者の決定で対象外にした。採らない。

代替案 2: `commands/register.ts` の `registerManagedCommands` の中で積む。表は変えないが、`index.ts` での登録単位が `/spirits-role` と `/spirits-clear` と同じになり、補完の登録失敗がコマンド表面まで道ずれにする。`optional` を 1 つ分けられる今の形を採る。

### Decision 2: 取得は `pi.exec`、`verify` の CLI 起動は触らない

候補は `pi.exec("openspec", ["list", "--json"], { cwd: ctx.cwd, timeout: OPENSPEC_CLI_TIMEOUT_MS })` で取る。`cwd` はセッション開始時の `ctx.cwd` を保持しておき、取得のたびに読む。復帰したセッションが別のプロジェクトを開いている場合、候補はそのセッションのディレクトリの一覧になる。

終了コードと stdout、それに Decision 8 の名前の形で 5 種を区別する。

| 状態 | 読み方 | 挙動 |
| --- | --- | --- |
| 成功(空一覧を含む) | `code === 0` で JSON が読める | `changes[].name` を候補にする |
| ルートが無い | `code !== 0` で stdout の `status[].code` に `no_openspec_root` | 候補は出さず、通知もしない |
| 中断 | 補完要求の `AbortSignal` が立った | 候補は出さず、通知もしない |
| その他の失敗 | CLI が起動できない、`killed`、`code !== 0`、JSON が読めない | 候補は出さず、セッション 1 回だけ通知する |
| 候補に使える名前が無い | 読み取れたが Decision 8 の形に合う名前が 0 件 | 候補は出さず、通知もしない(失敗の回数に数えない) |

「候補に使える名前が無い」は CLI の故障ではなく手置きのディレクトリ名の問題なので、通知の対象にしない。通知を数えるのは上の表の その他の失敗 だけである。

代替案 1: `verify/change-root.ts` の `spawnOpenspec` と一覧読み取りを `spirits:shared` へ移して共用する。検証側の契約(失敗は `[]`、明示 `--store` を渡す、`Bun.spawn` でプロセスの作業ディレクトリを使う)と、補完側の契約(失敗を区別する、セッションの `cwd` を使う、中断を受け取る)が違い、移設は検証側の公開する型と既存テストを書き換える。検証レポート保存を書き換えるリスクに見合わない。採らない。

代替案 2: `verify` の `Bun.spawn` の本体を書き写す。ARCH-DUP は本文が一致する群だけを数えるので形式的には群にならないが、失敗の区別が違う CLI 読み取りが 2 本並ぶ。`pi.exec` はホストが公開している同じ用件の関数なので、書き写しよりずっと少ない。採らない。

受け入れた代償(再検証 W-3、利用者の決定 Q-5「移設しない・`pi.exec`」): CLI 名 `openspec` と `list --json` の基本引数は `verify/change-root.ts` が持つ値と同じになり、2 ファイルが同じ知識を持つ。片側だけ直すと一覧の取得条件と検証の解決条件が分かれる。共有するのはこの 2 値にとどめ、実行方式(`pi.exec` と `Bun.spawn`)・ストア引数・失敗処理は共有しない。`verify` 側の公開する型と既存テストを書き換えて移設することは、Q-5 で再度拒否済みである。

### Decision 3: 印は `%`、開始位置は Pi の語の境界を写す

`%` を印と見なすのは、語の境界の直後に打たれたときだけにする。境界は Pi の `autocompleteBoundaryRegex` と同じ規則を `constants.ts` に自前の正規表現で書く(ルート export に載らないため import できない。Decision の末尾の注記参照)。

- 境界: 行頭、空白、全角句読点(`，．：；！？（）［］｛｝""''…—` と、漢字・かな・ハンパ文字スクリプトの句読点)。
- 語: 境界の後の `%` から、`[A-Za-z0-9._-]` が続く範囲。`）` など境界の文字は語に含めない(置換に巻き込まない)。
- 語の途中に `%` が来る場合は印にしない。`@src/%notes` は語の先頭が `@` なので `%` を解釈せず、base の provider に渡す。これでファイル補完が従来どおり動く(仕様「`%` を印と見なす位置」)。
- 閉じていない `@"` 引用の中も同じ扱いにする。Pi は `@"my folder %fix` を 1 つのファイル添付として読み、引用の中の空白で語を切らない(`extractAtPrefix` が `extractQuotedPrefix` を先に読む。`pi-tui/dist/autocomplete.js:82-98,359-370`)。なので `%` 語の判定より先に、Pi と同じ規則(区切り ` \t"'=`、開始括弧 `([<{>``` とバックスラッシュクォート、境界正規表現)で引用の中かどうかを判定し(`insideAtQuoteAttachment`)、中なら `getSuggestions` も `applyCompletion` も base に渡す。change 名が添付の途中に入ることを防ぎ、`@"…"` のファイル補完は今までどおり動く。
- 閉じていない `"` だけは添付ではない。Pi も `@` の無い引用をファイル添付としては扱わないため、位置の規則(`@` の直後ではない `%`)に従って `%` 語になる。

固定する 4 ケース: `100%` と `変更%` は印でなく、`変更 %` と `変更（%` は印。`%` 自身の位置が境界の直後かの判定は editor の trigger pattern(`tui/components/editor.js:178-182` が `autocompleteTokenStartSource` から組み立てる)と同じ形に揃えるが、正規表現そのものは写さない。Pi の改版で境界の意味が変わるリスクは Risks に書く。

注記: pi-tui は `exports` を持たず、spirits は bare specifier しか import できない(ARCH-PI-BOUNDARY)。`autocompleteBoundaryRegex` と `autocompleteSeparatorRegex` は `pi-tui/dist/utils.js` に有り、ルートの `index.d.ts` からは出ない。深い import は規約違反なので、規則を写して 4 ケースのテストで留める。

### Decision 4: 絞り込みと並び順は `fuzzyFilter`

候補は `fuzzyFilter(names, word, (name) => name)` の結果を使い、`value` と `label` を change 名、`description` は付けずに `openspec` の一覧順ではなくスコア順に並べる。`/` のコマンド名補完も同じ `fuzzyFilter`(`tui/autocomplete.js:245-247`、`agent/modes/interactive/interactive-mode.js:11`)なので、`/` を使う利用者に同じ並び方になる。`prefix` は `%` + 語。

固定データのテストで 2 つを確かめる: 語が名前に連続しない位置で現れても候補に入ること(`%dm` → `add-dark-mode`)、複数候補の並びが `fuzzyFilter` の返す順であること。

### Decision 5: 取得は要求ごと、中断は CLI まで届ける

補完の要求ごとに — 自然起動でも、一覧の打ち進めによる更新でも、Tab の `force` でも — `pi.exec("openspec", ["list", "--json"], { cwd: ctx.cwd, timeout: OPENSPEC_CLI_TIMEOUT_MS, signal: 要求の signal })` で取得する。取得の共有枠も再利用条件も持たない(旧「バーストスロット + 語が空でないときの再利用」は廃止。d-verify2 C-1/S-1、利用者の決定 2026-12-05)。

理由: Pi の公開 API では「一覧を開き直したこと」と「一覧内の絞り込み」を区別できない。速い打ち直しで前者を示すはずの裸の `%` 要求は editor の 20ms デバウンスに呑まれ、届く要求は後者の `%fix` であり、見分けようがない。前回の一覧を再利用すると、作られた・アーカイブされた change が反映されない古い候補が残る(d-verify2 C-1 を実 Editor で再現)。唯一確実に鮮度なのは、要求ごとにその時点の取得を使うことである。

- 中断で終わった要求(`killed` かつ要求の signal が中断済み)は失敗として扱わない: 候補も通知も出さない。signal を `pi.exec` に渡すので、ホスト自身がプロセスを終わらせ、古い実行が後続の要求を止めることはない。
- その他の失敗は Decision 2 の表どおり区別する(中断の行は「`killed` かつ要求の signal が中断済み」を読み、候補も通知も出さない)。
- 取得できなかった回は候補を `null` にし、**以前の一覧は返さない**。
- 通知が必要な失敗は登録 1 回(session_start 1 回。Decision 10)につき 1 回だけ送出する。`no_openspec_root`、中断、候補に使える名前が無い回は通知しない。
- 通知の回数と `ctx.cwd` の保持は `session_start` ごとの closure に置く(Decision 5 の取得枠は存在しないので、そこに置く状態は通知カウンタと cwd だけである)。

代替案: バーストスロットを保ち、語が空でない要求は再利用する。採らない — 速い打ち直しでは裸の `%` 要求が届かず(debounce)、打ち直しの `%fix` 要求が「同じ位置」と判定されて古い一覧を返す(d-verify2 C-1 を実 Editor で再現)。

受け入れた代償: 1 文字打つごとに CLI が 1 回起動する。一覧が出るまでの実測は fixture 規模で約 0.2 秒(`tui-verify.md` §5.2)。中断で CLI は終わるので、古い実行が後続の要求を止めることはない。

### Decision 6: 確定時に `%` 語を再検査し、当たるときだけ `applyCompletion` に委譲する

`End`・`Home`・単語単位の移動は Pi が一覧を再検査しない(`moveToLineEnd()` などが `setCursorCol()` を呼ぶだけで、editor.js:1240-1245、1361-1369)。一覧はそのまま残り、確定は動かした後のカーソルで行われる。そのため `applyCompletion` の入口で、渡された `lines` と `cursorLine`/`cursorCol` の直前にもう一度 `%` 語の判定を通す。矢印キーは Context に書いたとおり再要求されるので、この再検査は待たない。

候補を出したとき、その `%` 語の `line` と `markerCol` を wrapper の状態に記録し、出した候補を `WeakSet` に登録する。`applyCompletion` はまず候補の出所を見る: wrapper のものでない候補(Pi 自身の候補リスト、閉じていない `@"` の中を含む)は base に引数そのまま渡す。wrapper の候補は base に渡さない — 記録した `line`・`markerCol` と、現在のカーソルから見た `%` 語と prefix がすべて当たるときのみに wrapper 自身が置き換える。

- 記録した `line` と `markerCol` が、現在のカーソルから見た `%` 語のそれと一致する。
- 現在の `%` 語の `%` + 語が、渡された `prefix` と一致する。

位置を一緒に見るのは、文字列の一致だけでは同じ綴りの別の `%` 語を区別できないからだ。`%fix %fix` の先頭の語で一覧を開いて `End` → Enter すると、文字列だけでは 2 つ目の `%fix` が該当して `%fix fix-timeout` になる(base はキャレット前の prefix 長を消して value を入れる。`pi-tui/dist/autocomplete.js:290-292,346-355`)。さらに `End` でキャレットを `@"…"` 引用へ動かして確定すると、旧実装は引用内の確定を無条件に base へ渡して添付のパスを書き換えていた(d-verify2 C-3)。出所での仕分けがこの経路を塞ぐ。

- 当たる: wrapper 自身が `line.slice(0, markerCol) + value + line.slice(cursorCol)` で置き換え、カーソルを挿入した名の直後に置く。
- 外れる(`End` で行末まで動いた、語を編集中、別の場所に移動した、同じ綴りの別の語、引用付き添付の途中): `lines` とカーソルをそのまま返す。入力は変わらない。

base 候補の経路と置き換えの出力は、base に `CombinedAutocompleteProvider` の実物を使ったテストで固定する。

### Decision 7: 登録は `session_start` と TUI の判定、factory は例外を漏らさない

失敗は 2 箇所に分けて扱う。

- **購読の失敗**: `index.ts` の `optional` が捕まえる。層だけが落ちて通知され、セッション開始とほかの層は動く。
- **provider が組み立てられる時の失敗**: 補完の factory は `agent/modes/interactive/interactive-mode.js:596-611` が reload とセッション差し替えのたびに呼び、editor への組み立ても通る。spirits の `optional` はロード時の同期例外しか見ないので、factory の本体は `try` を使って例外を返さない(読み取りの失敗は候補 0 件になり、provider 自体は必ず base をラップした物体を返す)。

モードは `ctx.mode === EXTENSION_MODE_TUI` で判定して対話端末でのみ積む(RPC と print では積まない)。RPC の `addAutocompleteProvider` は no-op だが、no-op 頼みにしない。`session_start` ごとに積むのは wrapper がセッションの差し替えで捨てられるためで、`registerChangeNameCompletion` はセッションごとに 1 回の登録にとどめる。

### Decision 8: 候補名は画面に出る前に型を絞る

`openspec` が返した名前のうち `/^[a-z0-9][a-z0-9-]*$/` に合うものだけを候補にする。OpenSpec 自身が変更名に kebab-case を要求し、大文字・空白・200 文字超を断る(`openspec/dist/utils/change-utils.js:32` の `validateChangeName`)ので、この形に合わない名前は `openspec new` が作ったものではなく、手で置かれたディレクトリに過ぎない。そうした名前は候補から落とし、`label`、挿入値、通知文のいずれにも渡さない。一覧の幅の切り詰めは端末制御文字を通さない処理ではない(`tui/components/select-list.js:188-203` は可視幅で切るだけ)ため、ここで落とすのが唯一の境界になる。

通知文は決まった 1 文にし、CLI の stderr をそのまま添えない。切り詰めた抄録を載せるときは pi-tui ルートの `replaceControlCharacters` を通す。形に合う名前が 0 件になった回は候補を出さないだけで、Decision 2 の表どおり通知しない。

### Decision 9: wrapper は自分の要求だけを扱い、`force` の要求にも候補を返す

provider を差し替えるので、補完の要求はすべて wrapper を通る。仕分けは 3 択にして、判断を増やさない。

1. キャレットが閉じていない `@"` 引用の中である要求(Decision 3): Pi のファイル添付の語なので `current.getSuggestions(...)` と `current.applyCompletion(...)` に引数そのまま渡す。
2. それが外れてキャレットの直前が `%` 語(Decision 3 の位置の規則)である要求: wrapper が答える。`getSuggestions` は候補と `prefix` を返し(取得は要求ごと、Decision 5)、候補を Decision 6 の `WeakSet` に登録する。
3. そうでない要求(`@src/%notes`、`%` を打っていない位置など): `current.getSuggestions(...)` と `current.applyCompletion(...)` に引数そのまま渡す。base が `@` と `/` を従来どおりに動かす。`%` 語の外への要求も、`force` のものも含めてすべてここに入る(d-verify2 C-4)。

3 に入る前に 1 段だけ構える。wrapper が最後に応答した要求が `%` の一覧であり、かつ今回の要求が `force` でなく、かつカーソルの直前のテキストが行頭または区切り(空白・全角句読点)の直後であるときだけ、`null` を 1 回返して一覧を閉じる。この印はすべての要求のエントリで消し(base への委譲を含む)、wrapper が一覧を出したときだけ立て直す。Esc は誰にも通知しないので印は残り続ける。条件を 3 つの AND にしたのは、上の 3 条件を 1 つずつ外すとそれぞれ別の破綻が出るためである。(a)「wrapper が最後に応答した要求が `%` の一覧」がなければ、関係ない要求まで閉じる。(b)「今回の要求が `force` でない」がなければ、Tab で開いた一覧は語の外へ出るとこの層で閉じ、次に書く Pi のファイル一覧への切り替え(受け入れた例外)が成立しない。(c)「カーソルの直前が行頭または区切りの直後」がなければ、Esc のあとの最初の `/`・`@` 入力が閉じに呑まれて Pi の一覧が出ない(d-verify2 C-2)。Context に書いたとおり既定の provider は空白の直後の空の接頭辞でファイル候補を返すため、自然起動の一覧を語の外で base に渡すと一覧が閉じずにファイル一覧へ入れ替わり、次の Enter が挿入になる。一方、Tab で開いた一覧は Pi が更新のたびに `force` を渡す(`pi-tui/dist/components/editor.js:2057`)ため、語の外へ区切りの後ろへ出ると Pi のファイル一覧に切り替わり、次の Enter が挿入になる。これは受け入れた例外であり、spec・README・利用者文書に明記する(d-verify2 C-4/S-1、利用者の決定 2026-12-05)。

`options.force` が true の要求にも `%` 語の候補を返す。editor は閉じた状態の Tab を `force:true, explicitTab:true` で要求し(editor.js:1911-1927)、`force && explicitTab && items.length === 1` のときだけ一覧を出さずに挿入する(`2001-2013`)。`force` を無視して `null` を返すと、仕様の「閉じた状態で候補が 1 件なら Tab が直接挿入する」が成立しない。`force` で候補を返すことは `shouldTriggerFileCompletion` の既定(コマンド名の文脈以外は true、autocomplete.js:680-688)とも衝突しないので、上書きはしない。

### Decision 10: 通知の回数・保持する cwd は `session_start` ごとの closure に持つ

通知をしたかどうかの判定と `ctx.cwd` の保持は、`session_start` のハンドラが作る closure に入れ、モジュールスコープの変数には置かない。取得は要求ごと(Decision 5)なので、そこに置く共有枠は存在しない。spec の「1 セッション」とは `session_start` による補完の登録 1 回を指す。

- host はセッションの失効と差し替えで wrapper を捨てる(`agent/modes/interactive/interactive-mode.js:2077` の `autocompleteProviderWrappers = []`)。モジュールに変数を持つと、別のプロジェクトへ復帰したセッションで通知の回数が引き継がれ、前プロジェクトの cwd で取得してしまう(仕様の「セッションの作業ディレクトリで実行した `openspec list --json`」に反する)。
- closure にすると reload や resume のたびに通知の回数は 0 に戻る。同じ失敗がもう 1 回通知されることは受け入れる(Risks)。そのほうが失敗が黙って消えない。
- provider の組み立ては factory が呼ばれるたびに走る(`interactive-mode.js:596-611`)が、状態は registration 側に持つので factory をまたいで同じ通知カウンタと cwd を使う。

## Risks / Trade-offs

- [Risk] 地の文の `%` で一覧が開く(`変更 %` は印なので「達成率 80 %」も開く) → Mitigation: 0 件なら即閉じる、Esc で閉じられる、入力は変わらない。印を増やさない。
- [Risk] Pi の改版で `triggerCharacters`・Tab・Enter・1 件確定の既定が変わる → Mitigation: 振る舞いを spec の Scenario に書き、配布コードの行番号は design にだけ書く。差分が出たら spec が教えてくれる。
- [Risk] 1 文字打つごとに `openspec` が起動する(要求ごとの取得。Decision 5) → Mitigation: 一覧が出るまでの実測は fixture 規模で約 0.2 秒(`tui-verify.md` §5.2)。中断で CLI は終わるので古い実行が後続を止めない。タイムアウトは既存の `OPENSPEC_CLI_TIMEOUT_MS` を超えない。
- [Risk] 一覧を開いた瞬間の取得が 1 回遅れる(開いてから CLI が終わるまで一覧が出ない) → Mitigation: 入力は止めない。取得が失敗した回は候補を出さず、次の要求から取り直す。
- [Risk] `fuzzyFilter` は非連続一致を通すので、`%dm` が意図しない候補を出す → Mitigation: 一覧に `description` を載さず名前だけを出し、Enter で送らない。誤挿入は Undo で戻せる。
- [Risk] 境界の規則を Pi から写すので、上流の境界定義とずれる → Mitigation: 4 ケース(`100%`、`変更%`、`変更 %`、`変更（%`)のテストを正規表現の規則そのものではなく結果で固定し、`constants.ts` に写し元をコメントで残す。
- [Risk] 候補を出した後に change が作られたり archive されたりのずれ → Mitigation: 要求ごとに取る(Decision 5)。一覧は常にその要求の時点の CLI 結果なので、ずれは 1 要求の内部(要求から CLI の応答までの間)に限定される。
- [Risk] 自然起動の一覧を開いたまま `%` 語の外へ出ると、そこでの Enter は送信になる → Mitigation: 語の外への要求では `null` を返して一覧を閉じる(Decision 9)。Pi の `/` の一覧と同じ動きで、spec に Scenario として書く。`End`・`Home`・単語移動は一覧を残すが、Decision 6 の位置の再検査で入力を壊さない。stale の一覧での Enter は Pi 本体が `cancelAutocomplete()` で打ち切るため挿入も送信も起きず、次の Enter が送信になる(`editor.js:634-653`。同じ Enter で送信されるのは `/` のコマンド名メニューだけ)。Esc でも閉じられる。実機結果は `tui-verify.md` 2.3・2.4・5.
- [Risk] Tab で開いた一覧のまま語の外へ出ると、閉じずに Pi のファイル一覧へ入れ替わり、Enter が挿入になる → これは spec で受け入れた例外である(d-verify2 C-4/S-1、利用者の決定 2026-12-05)。Pi が Tab で開いた一覧の更新のたびに `force` を渡すため(`editor.js:2057`)、この層では閉じられない。spec の Scenario・README・利用者文書に明記し、実機確認(`tui-verify.md` §5)で挙動を記録する。
- [Risk] `%` を印にしたことで、`%` で始まるファイル名の Tab 補完は失せる → Mitigation: 仕様で決めた。`%` 語の位置では手動 Tab でもファイル補完に切り替えず、`%` で始まるファイルは `@%notes` のように `@` で参照する(`@` の直後の `%` は印にしない)。Pi の `/` のコマンド名の位置でもファイル補完は出ない。
- [Risk] 状態を closure に置いたので、reload やセッションの差し替えのあとに同じ失敗がもう 1 回通知される → Mitigation: 1 登録 1 回という境界を spec と design に明確に書く(spec の「1 セッション」の定義)。モジュール変数で吸収すると前プロジェクトの候補と cwd を漏らすため、採らない。
- [Risk] 新設ファイルが重複の ratchet(`duplicationBaseline`)を超えて architecture 検査が落ちる → Mitigation: 正本の基準値は変更せず、新しいコード側を書き換えて解消する(tasks 3.4)。解消できない場合は実装を止めて報告し、意図的な例外として扱うのは利用者の判断にする。

## Migration Plan

なし。既存の利用者データ・設定・固定値は変えない。ロールバックはこの変更の差分を戻すだけで、`verify` 層も規約正本も触っていないので道ずれにするものがない。

## Open Questions

今回の範囲外として置く(利用者の決定 2026-12-04)。

- 候補一覧に tasks の進捗や status を出すか。
- アーカイブ済みや `%` 以外の印を出す拡張をするか。
- `--store` を入力欄から名指す文法を作るか。
