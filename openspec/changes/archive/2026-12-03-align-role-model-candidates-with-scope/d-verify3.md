# Deep verification record: d-verify3（`align-role-model-candidates-with-scope`）

- 基点 / HEAD: `a536ebefd052171e8ffb698c55bf067d539dba0c`（変更はすべて未コミット。`origin/main` も同じ）
- モード: `d-verify2.md`（CRITICAL 1 / FAIL）の後処理として、指摘の実装・文言・記録を修正し、フルスイートを 1 回走らせてからの再判定
- 前回のレポート: `d-verify2.md`。`verify1.md` / `verify2.md` は開いていない（Phase C まで読まない規則）

## 検証（今回の新規実行）

| 実行 | 結果 |
|---|---|
| `openspec validate align-role-model-candidates-with-scope --strict` | exit 0（`変更 'align-role-model-candidates-with-scope' は有効です`）。WARNING なし |
| `bash scripts/test-clean-env.sh`（引数なし・4 スイート） | exit 0（ログ `/tmp/spirits-clean-env7.log`、2,332 行） |

`bash scripts/test-clean-env.sh` のスイート別の結果:

- `== check ==` — biome `Checked 29 files in 38ms. No fixes applied.` / `tsc -p tsconfig.scripts.json --noEmit` 無エラー / `tsc --noEmit` 無エラー
- `== test ==` — ` 1706 pass` / ` 0 fail` / ` 7470 expect() calls` / `Ran 1706 tests across 131 files. [110.04s]`
- `== install ==` — `97 passed, 0 failed`
- `== tmux-verify ==` — `125 passed, 0 failed`
- `== summary ==` — `ok - all suites passed with no spirits or pi variables in the environment`
- skip — 0 件。`scripts/test-clean-env.sh:28` の `SUITES=(check test install tmux-verify)` は無条件に 4 つを回し、skip という区分を持たない。ログの `(skip)` / `(todo)` / `(fail)` / `not run` は 0 行で、`skip` の文字列は Bun のテスト名と install / tmux の項目名に現れるだけ（いずれも `(pass)` か `ok -`）。`/usr/bin/tmux` と `/usr/bin/python3` は PATH に実在する

`python3` を起動するのはこの 1 回の内部だけ。それ以外（python / pip / uv / pytest の直接実行、`.py` の作成・編集、調査への python 使用）はしていない。repo 内に `.py` は無く、一時スクリプトは `/tmp/unset-check/check.ts`（bun で実行し、後に削除）だけ。

## 直した

- **C-1（前回 FAIL の続報、解除の 2 とおりの間違い）** — 一覧の解除を実在判定と削除に割った。`settingsPathExists`（読み取り、`patchSettingsPath` と同じロック）が「そもそも保存されていない」を答え、実在するときの削除は `deleteGlobalSettingsPathIfPresent`（`packages/spirits/src/commands/settings-store.ts:326`）が自分のロックの中で実在を確かめ直して行う。判定のあとに他の書き手がキーを消しても同じ内容を書き直さず、判定の成否にかかわらず無駄な reload も起きない。一覧側の入口は `packages/spirits/src/commands/role-panel.ts:679` → `packages/spirits/src/commands/role-write.ts:145`
- **C-2（書き込み 0 回の解除で、再描画の失敗が行の値を消す）** — `packages/spirits/src/commands/role-panel.ts` の `redrawFailed` に `moved` を増やし、書き込み自身の `wrote` が 0 件のときは値を動かさず理由だけを出すようにした。テスト `an unset that wrote nothing keeps its row when the redraw fails` はガードを外すと落ちることを実測（`compat-fake/fake-strong` が消える）
- **S-1（公開型の根拠）** — `SettingsPathReadOptions` は export のまま、design 決定 8 に根拠を書いた。基点でも `SettingsWriteOptions`（`settings-store.ts:37`）と `SettingsPathWriteOptions`（`:49`）をほかのモジュールが import しなくても引数の型として公開しており、同じ規則
- **S-2（docs と task の `unset` の記述が実装より広かった）** — `docs/spirits-managed-pi.md:160`、task 3.3、design 決定 8 を、実際に足した文とコードで確かめた挙動に揃えた。判定はロールのモデルの行だけであること（thinking と step は無条件の削除）、判定と削除が同じロックであること、コマンド行の実測が 2 とおりに分かれること
- **文言 2 件** — `proposal.md` の Impact と task 1.2 から `role-panel.ts:594-597` の行番号を外して design 決定 2 への参照にし、task 1.3 の「変更前は `export interface ModelChoices` だった位置」を「task 1.2 の実装時は `export interface ModelChoices` だった」に言い換えた（基点にその型自体が無く、規則では照合できないため）

## コードで確かめた事実

`/tmp/unset-check/check.ts` を隔離 agent dir の bun で実行した実測:

- コマンド行の削除（`patchSettingsPath`）は、既存ファイルに対してキーが無くても書き、**内容は変わらず mtime だけが動く**
- コマンド行の削除は、**global settings がまだ無いときはファイルを作らない**（削除で見つかる差分が 0 のとき、書き込みは内容そのものを作らない）
- 一覧の削除（`deleteSettingsPathIfPresent`）は、キーが有るときは削除して `true`（`models.normal: 42` のような読み解けない値も消え、兄弟キーは残る）、キーが無いときは `false` でバイトも mtime も動かさない
- 読み取り（`settingsPathExists`）はファイル自体が無いとき `false`

## 対象外（理由）

1. `stepStages` のラッパーが `handleMouse` を内側の画面に転送しない（`packages/spirits/src/commands/role-panel.ts:1350-1354`）。ステップの 2 段選択は変更前の挙動で、本変更の spec 要求はロールのモデルの候補のこと。直すなら別変更で、一覧のクリック選択をステップにも広げる話になる
2. `docs/spirits-managed-pi.md:121,160,164` に候補の規則が重複している。誤りではなく編集負荷の問題で、重複を畳むと解除・save・スコープの規則を 1 箇所で書く構成の変更に広がる。`tasks.md` の「対象外として残す判断」に記録済み
3. task 2.10 の「解決はスコープで変わらない」のテストが、画面の外で用意した固定入力を 2 回解決している。実際の画面操作経由の解決経路を通していない制限で、spec 要求の観測（候補集合と解決結果の独立）は満たしている。画面経由にすると候補の集合が変わったときの入力列の依存が testing 側に入る
4. `markRowsNotRedrawn` が `save` 行専用の再描画失敗の扱いであること。変更前の設計で、本変更の spec 要求は通常の行の解除に限られる

## 判定

**PASS WITH WARNINGS。** archive 可能な状態。ただし本運用ではアーカイブもコミットもしていない。

残る注意:

- W-1 一覧の解除と実ファイルの競合を、一覧経路とつないだ形では検証していない。ロックと mtime は `the settings file deletes a key it holds and leaves one it does not`（ストア関数を実ファイルで駆動する 1 本）が見、2 つの答えの間の取り直し自体は偽物依存面で確認している
- W-2 `settingsPathExists` が読み取り失敗時に `true` を返す語義は、削除に失敗を報告させるためのもので、`deleteSettingsPathIfPresent` を通さない呼び出し手を許すと C-1 と同じ穴が開く。現在の呼び出し手は一覧の解除経路だけで、design 決定 8 に理由を書いてある
