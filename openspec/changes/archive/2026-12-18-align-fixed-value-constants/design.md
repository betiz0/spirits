# Design

## Context

動機は `proposal.md` の Why を読む。ここでは方式を決めるために必要な現状の事実だけを書く。

- 固定値の定義場所 `packages/spirits/src/constants.ts` は 2,282 行、string 226 件と数値 21 件を export する。このファイルは import 文を 1 つも持たない葉である。
- 層の所属と許可向きは正本 `docs/architecture/convention-registry.md` の `registry:layer-members` と `registry:layers` が正で、検査は `ARCH-LAYER`・`ARCH-SPIRITS-LAYER`・`ARCH-REPL`・`ARCH-CYCLE` として報告する。この change が依存する事実だけ写す: `constants.ts`・`config.ts`・`types/` は `spirits:shared`、`spirits:shared → spirits:repl` は許可済み (`src/tools.ts` が既に `./repl/cell.ts` と `./repl/format.ts` の定数を読む)、**`spirits:repl → spirits:shared` は不許可** (`packages/spirits/src/repl/*.ts` に `constants.ts` の import は 1 件も無い)。設計の一次根拠は `docs/spirits-design.md` の層の節を読む。
- `registry:cycles` は `[]`、`registry:duplication` の baseline は 0。重複の ratchet (ARCH-DUP) は関数本文など 10 行以上の本文の重複を数える規約で、リテラルの重複は数えない。
- `scripts/` は正本の定義で dev ファイルなので、起点とする import は層の判定をしない。`scripts/build-binaries.ts:21` は既に `../packages/spirits/src/constants.ts` を import して動く。`packages/spirits/test/managed-pi-compat-clear-boundary.test.ts` は `scripts/managed-pi-compat/clear-boundary.ts` を import して走るため、compat 側の新 import は `bun test` で解決を確認できる。
- 写しと検査の先例がある: `packages/spirits/test/theme-assets-contract.test.ts` は、TypeScript を import できない複製 (release workflow と自己更新スモーク) が `THEME_ASSET_NAMES` とズレたら失敗する。同じファイルが `install.sh` はテーマ資産に触れないことも見ている。
- `.github/workflows/spirits-release.yml` は `spirits-v*` と `dist/spirits-linux-x64` を本文に持つ (L6、L46-52、L70-71)。
- ホストの公開型 `AgentActivityOutcome`・`InputSource`・`SlashCommandSource` は、pin 済み `@earendil-works/pi-coding-agent` の entry の export 一覧に存在することを確認した (1.10.0)。 spirits 側の `types/host.ts:68` には `AgentActivityOutcome` が既にあって `verify/register.ts:78` が読み、`InputSource` と `SlashCommandSource` は未導出。
- 対象の実測: openspec のレイアウト名のリテラルは `commands/apply-prompt.ts:40,43,180` (file-local 3 件) と `"openspec"` のディレクトリ名 file-local 2 件 (`shared/failure-patterns.ts:49`、`harness/openspec/init-prompt.ts:95`) に集まり、`"changes"` のリテラルは src に存在しない。`harness/intent/serve.ts` はメソッドを比較せず `ALLOWED_METHODS = "GET, HEAD"` (:89) と `writeHead` の 4 値 (:223,249,258,328) と URL 区切り数 (:302) を持ち、メソッド名の比較は `scripts/serve-static.ts:75,85` 側にある。`"127.0.0.1"` は `serve-static.ts:47`、`free-port.ts:16`、`managed-pi-compat/fake-provider.ts:444` の 3 ファイル。

## Goals / Non-Goals

**Goals:**

- 固定値 1 つに対して定義を 1 個にする。読める箇所は import する。
- import できない複製 (シェル 2 つと release workflow) は、本文を変えずにドリフトだけ失敗させる。
- 層の許可表・循環リスト・重複の基数を 1 も変えないまま、上記を実現する。
- 除外する対象を、理由つきで 1 つの文書に書く。

**Non-Goals:**

- 層の許可表と `registry:cycles` と `registry:duplication` の変更。
- 「定義値と一致するリテラルを報告する」汎用の常設検査。
- repl の定数を `constants.ts` へ集約すること (D2)。
- `install.sh` と release workflow の本文の書き換え、配布される値の変更。
- dev ツールの既定アドレス (`"127.0.0.1"` 3 ファイル) の Layer 2 定数化。単一定義の写しでも単位換算でもないため除外文書へ書く。
- メッセージの `stopReason` (`routing/resolve.ts:121`、`rlm/spawn.ts:247,256`) の置き換え。host の activity outcome とは別の union で、リテラル比較はすでに host 型で検査される (D3)。
- `guard/lex.ts` の 1 文字進行 (`#i += 1` 25 箇所) の命名。照合した字面の長さと一致する値で、名前を付けても読める量は減らない (除外文書)。
- 通知文言・設定キー・検査の合否基準の変更。

## Decisions

### D1: 新しい定義は `constants.ts` に置く (`shared` を import できる箇所だけ)

代替案は `packages/spirits/src/shared/` に固定値の新ファイル (例 `fixed-values.ts`) を置くこと。これは 2 つ目の定義場所を作り、`registry:layer-members` と `docs/architecture/` の説明を更新させ、以後「どちらに置くか」の判断を毎回発生させる。`constants.ts` は import を持たない葉なので、何を足しても循環の辺を増やさない。よって既存の定義場所を 1 つ目の場所として使い続ける。

配置する層の条件は `registry:layers` が `spirits:shared` を許可する向きの import に限る (`ARCH-SPIRITS-LAYER`。許可向きの列挙は正本が正なので本 design では写さない)。`scripts/` は正本の dev ファイル定義で判定対象外 (`ARCH-SRC-DEV` は src 起点の辺のみ)。

### D2: repl の値は `constants.ts` へ移さない。実行上限は `repl/cell.ts` の定義へ寄せる

`2147483647` は `repl/cell.ts:34` の `MAX_TIMEOUT` と `config.ts:649` の `MAX_TIMER_DELAY_MS` に 2 つある。同じ事実 (JS のタイマが即时発火する上限) なので 1 つにする。統合先は `repl/cell.ts` の方にして、`config.ts` が `./repl/cell.ts` から import する (`config.ts` は `src/` 直下)。`spirits:shared → spirits:repl` は許可済みで、`src/tools.ts` が既に同じ向きの import をしている。

代替案は 2 つ。いずれも却下する。

- `constants.ts` へ寄せる: `repl/cell.ts` が `spirits:shared` を import することになる。許可表に無く、しかも `shared → repl` の辺が既にあるので `registry:cycles` の `[]` と衝突して検査が落ちる。
- `spirits:repl → spirits:shared` を許可表へ足す: 循環を許可リストに載せることになり、「値の依存グラフの非循環」を謳う正本の目的に反する。

同理由で `repl/child-entry.ts:462` の `64 * 1024` と `repl/protocol.ts:46` の `32 * 1024 * 1024` は、repl 内の 1 か所に置いて repl 内で共有する (Layer 1 の位置に置くだけで、import は増えない)。`BYTES_PER_KIBI` を `constants.ts` に置くが、repl 側はそれを読まない。

### D3: 語彙の定数にはホストの公開型を付ける

`RUN_OUTCOME_ABORTED` / `RUN_OUTCOME_ERROR` (constants.ts:1221-1222) と `INPUT_SOURCE_EXTENSION` (:682) は注釈の無い `const` で、値のリテラル型は推論で保たれている。だから定数へ置き換えても比較側の narrow も、host の union に無い値との比較が黙ることも無い。型注釈で得るのは逆方向の保証、つまり**定義側が host の union の成員でなくなったことを 20 箇所の使用箇所ではなく宣言 1 箇所で検出する**ことである。そこで `types/host.ts` の既存 alias `AgentActivityOutcome` を使い、未導出の `InputSource` と `SlashCommandSource` を公開 export から alias で追加し (`ARCH-PI-BOUNDARY` の bare specifier 経由、型のみの import で値の辺は増えない)、3 つの定数に付ける。

つづりが同じでも事実が別なものは統合しない。`"extension"` を比較する 6 箇所のうち host の `InputEvent.source` (`InputSource`) は `commands/apply-run.ts:335` の 1 箇所で、残り 5 箇所 (`commands/role-panel.ts:341`、`routing/phase.ts:409,429`、`routing/register.ts:377`、`verify/register.ts:577`) は `getCommands()` の `SlashCommandSource` である。後者には `COMMAND_SOURCE_EXTENSION: SlashCommandSource` を新設する。

代替案は 3 つ。(a) `as const` で spirits 側のリテラル型にすること。narrow は保てるが host の union と型で結ばれず、定義側の値が union から外れても黙る。(b) 型を付けない (現状踏襲) は、定義が host の語彙であることが検査されない。(c) `"extension"` を 1 定数に統合すること。2 つの host union を 1 つの名前で結ぶので、片方の改名がもう片方の比較を壊さないまま残る。

### D4: 多義な綴りは置換しない。内訳を除外文書に書く

`"error"` は 70 箇所でリテラルだが、内訳は EventEmitter のイベント名、`ctx.ui.notify` のレベル、JSON Schema の型語、製品内部の状態語で、ホストの outcome は一部分だけ。綴りだけで 1 定義に統合すると、意味の違う値を 1 つの名前で結ぶ。よって置換はホスト由来の比較に限定し、内訳を除外文書に列挙する。

実測で同じ扱いにしたもの: メッセージの `stopReason` は `"aborted"` / `"error"` を取る別の host union で、リテラル比較は host 型が検査している (`routing/resolve.ts:121`、`rlm/spawn.ts:247,256`)。host の activity outcome と比較しているのは `commands/apply-run.ts:287` の 1 箇所だけで、`verify/register.ts` は既に `RUN_OUTCOME_*` を使っている。`RlmOutcome` (`rlm/spawn.ts:27`)、`waitTurn` の解決値と usage 記録 (`rlm/hostfn.ts`)、`RunReportKind` (`verify/register.ts:185`)、repl の cell outcome 語は spirits 内部の語彙で、host の値と名前が同じでも定数に寄せない。

代替案は `notify` のレベル用の定数を新設して全 `"error"` を寄せること。意味は整理できるが、ホスト境界の話と混わり、ホストの公開面 (引数の型) に触れる別の変更になる。

### D5: 契約テストは新規 1 ファイル、照合対象はシェル 2 つと release workflow

`packages/spirits/test/` に新規ファイルを作り、`install.sh:21,24` (`ARTIFACT`、`TAG_PREFIX`)、`self-update-smoke.sh:54,55` (`ARTIFACT`、`TAG_PREFIX`)、`.github/workflows/spirits-release.yml:6,46-52,70-71` (タグ前置語と配布物名) の各値が `constants.ts` の `RELEASE_ARTIFACT_NAME` と `RELEASE_TAG_PREFIX` に一致することを見る。照合は配布物名とタグ前置語の 2 語だけで、`settings.json` はどちらのシェルスクリプトにも存在しないため対象にしない (spec のシナリオも同じ 2 語)。`theme-assets-contract.test.ts` の `captures()` と同じ読み取り専用の型を再現する。

既存の `managed-pi-build-inputs.test.ts:231-239` も workflow に `dist/${RELEASE_ARTIFACT_NAME}` があることを見るが、責務は違う。あちらは「リリースが配るべき資産が並んでいるか」で、名前が消えたら失敗する。新規は「同じ値を書く複数箇所がズレたか」で、実在しない名前を置いても (例: `TAG_PREFIX="spirits-x"`) 失敗する。重複ではなく検出する失敗が違う。

代替案は `theme-assets-contract.test.ts` を拡張すること。あのファイルの目的は「テーマ資産を install.sh に触らせない」ことで、値の一致とは失敗の意味が違う。失敗メッセージが目的を取り違えたものになるため分ける。

release workflow を対象に含める判断について: `intent.md` の未決事項だったが、workflow が実配布物名とタグ前置語を本文に持つ実利用者なので、含める。除外したい場合は該当タスクを落とす。

### D6: 除外文書は `docs/architecture/fixed-value-constants.md`

代替案は `docs/architecture/convention-registry.md` に節を足すこと。正本は「各規約は ID で参照され、検査は本文書の機械可読部から許可表・所属表・循環の許可リスト・重複の基数を読む」という構えで、`openspec/config.yaml` も「検査が報告する規約 ID はすべて正本の節に存在しなければならない」と定める。除外リストは検査を持たない記録なので、ID を持たずに正本へ混ぜるのは構えに反する。別文書にして、正本と検査を変えない。

### D7: 検証は既存スイート・新規契約テスト・使い捨ての検索確認

汎用のリテラル検査は入れない。多義語の許可リストが先に必要で、その許可リストが事実上の仕様になって除外文書と二重になる。代わりに (1) `bun run check` と `bash scripts/test-clean-env.sh check test` の既存スイート、(2) 新規の契約テスト (不一致時の報告内容と、元に戻した後の成功まで見る)、(3) 置き換えの完了を確かめる検索 (`rg`。対象の意味に絞った検索だけを使い、意味の違う同値を合否に入れない)、(4) 既存の偽 HTTP サーバテスト (`test/update-run.test.ts`) での置き換え前後のリクエスト比較を tasks に並べる。

代替案は多義語の許可リスト付きの汎用検査を今のうちに入れること。`intent.md` の未決事項として残し、判断は利用者に委ねる。

## Risks / Trade-offs

- [Risk] 置き換え時の打ち間違いで配布物名・URL・タグが壊れる → Mitigation: 新規の契約テスト、既存の `update-*` / `self-update` テスト、tasks に旧値が残っていないことの `rg` 確認を入れ、`bun run check` を通す。
- [Risk] 定数へ置換した比較が narrow を失わせ、到達しない分岐が黙る → Mitigation: 置換グループ (apply-run の outcome、routing の phase と plan、commands の role と settings キー) ごとに該当テストを単独実行し、`bun run check` を通す。
- [Risk] 契約テストがシェルスクリプトの変数行の書式 (`ARTIFACT="…"`) に結合し、行の書き換えで検査が黙る → Mitigation: 照合対象と期待する行の形をテストの先頭コメントに列挙し、抽出 0 件を失敗にする (存在しない値を「一致」と読ませない)。
- [Risk] `scripts/` から `constants.ts` を import して互換ランナーの実行が壊れる → Mitigation: compat モジュールを import する既存テストが `bun test` で走る。互換ランナー本体の実測は重いので、ホスト更新手順 (公式モード) で確認する。
- [Risk] repl に `constants.ts` の import を足してしまう → Mitigation: 層の検査と循環の検査が落ちる。tasks に「repl には import を足さない」を明記し、D2 を根拠として引用する。
- [Trade-off] 除外を文書に固定すると、以後の指摘が文書のコピペになる → `docs/architecture/fixed-value-constants.md` に「除外は検査の代わりではなく、汎用のリテラル検査はこのリポジトリに無い」ことを 1 行書く。

## Migration Plan

1. 定義側と除外文書の骨子 (`constants.ts`、`types/host.ts`、`docs/architecture/fixed-value-constants.md`) → scripts の置き換え → src の語彙 → 数値の命名 (ここまでに生じる除外を追記) → 契約テスト → 統合検査 の順。各グループで `bun run check` と該当テスト。
2. ロールバックは revert 1 本。データ移行・設定移行・配布物への影響は無く、永続化フォーマットは変えない。
3. リリースは不要。同梱スキルと配布 bundle の内容は変わらない。

## Open Questions

- 契約テストの照合項目を、テーマ資産の名前 (既存 `theme-assets-contract.test.ts` が見ている値) まで 1 ファイルに寄せるか。実装には影響せず、後の整理で決められる。
