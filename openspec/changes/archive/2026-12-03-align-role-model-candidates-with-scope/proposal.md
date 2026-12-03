# Proposal

## Why

`/spirits-role` の一覧でロールのモデルを選ぶと、Pi が `/model` で絞り込んでいるセッションでも、カタログの全物理モデルが候補に並ぶ。利用者が普段 `/model` で見ている集合と食い違い、選べるはずのモデルを探す距離が無駄に長い。候補の集合だけを整えたい（A1, A2）。

ロールの対象そのものはセッションのモデルスコープと独立に解決される（振り分けも `/spirits-role <role> model <ref>` の参照解決もスコープを読まない）ので、揃えるのは **一覧の候補の表示** に限定する。解決と書き込みの規則は変えない。

一覧の中にスコープの事実を読む箇所が 2 つ既にある（`save` が見送られるときの行の案内と `/spirits-role status` の手順）。どちらも候補の集合とは別の話なので触らない。

## What Changes

- **BREAKING** 一覧のロールのモデルの行の候補は、セッションのモデルスコープ（`ctx.scopedModels`。そのスコープを利用できる物理モデルに適用した範囲で、host の model selector はスコープ内の仮想モデルも選択対象に残す）が設定されているとき、その範囲に含まれる利用できる物理モデルだけを出す。スコープが設定されていないときは従来の全候補を出す。スコープが利用できる物理モデルすべてを覆うときは候補は絞られない。 (A1)
- **BREAKING** 表示する候補の集合が利用できる物理モデルすべてと異なるときだけ、候補の一覧に全候補へ切り替える項目を加える。この項目は設定を書かず、候補の一覧だけを変える。候補を開いたときに候補が空になることはなく、スコープ内に利用できる物理モデルが無ければ切り替えの項目と `unset` だけが出る。 (A1, A2)
- **BREAKING** 一覧のロールのモデルの行は書き込みの受理集合を表示の集合と別に持つ。表示が絞られていても、全候補へ切り替えたあとに選んだモデルはコマンドと同じ書き込みになる。 (A2)
- **BREAKING** `unset` は常に候補に加える。利用できる物理モデルが 0 件のときの候補は `unset` だけになり、候補が空になることはない。従来の「候補が無い旨の案内」を出す画面はなくなる。 (A2)
- 設定の解除を選ぶ対象のキーが一覧の書き込み先に実在しないときだけ、一覧はその設定項目への書き込みも、一覧を閉じるときの設定の再読み込みも行わない。キーが実在すれば、その値が読み解けなくても従来どおり削除する。 (A2)
- 候補から振り分け用のモデルと仮想モデルを除く判定（api 値による）はそのまま。 (A2)
- 一覧の行の値・説明・警告・badge は変更しない。スコープの診断と有効化の手順は一覧の説明文にも候補の一覧にも出さず、従来どおり `/spirits-role status` に出す。 (A2)
- `/spirits-role <role> model <ref>` の手入力による参照解決、リクエストの振り分け、`save`、`status`、ステップの設定行、thinking の行は変更しない。 (A2)

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `managed-commands`: ADDED 2 件と MODIFIED 3 件の差分。
  - ADDED「ロールのモデルの候補はセッションのモデルスコープに従う」: 候補の集合をスコープに従わせ、表示する集合が利用できる全物理モデルと異なるときだけ全候補への切り替えの項目を出す規則。
  - ADDED「一覧のロールのモデルの行が受け付ける値」: 表示の集合によらず書き込みが受理する値を、利用できる物理モデルと設定の解除に定める規則。解除を書くかどうかは一覧の書き込み先の設定ファイルのキーの実在で判定する。
  - MODIFIED「一覧の説明は実際の解決結果を示す」の候補に関する文を新要件への参照に差し替える。
  - MODIFIED「一覧での編集はコマンドと同じ書き込みを行う」の状態を持たないという規則を設定を変える操作に限定し、候補の集合と受理集合を新要件へ参照する。
  - MODIFIED「一覧の候補は Esc で閉じられる」から候補が空のときの案内に関する規則を外し、候補の集合を切り替えたあとの画面にも Esc を及ぼす。

## Impact

- 実装: `packages/spirits/src/commands/role-panel.ts`（`modelChoices`、`RolePanelSnapshot`、`RolePanelRow`、`modelRow`、`rowSubmenu` にスコープ付きの候補と切り替えを入れる。`apply()` のロールのモデル行の解除経路では、書き込み先の設定ファイルにその項目のキーが実在しないとき `applyRoleSetting` を呼ばずに `changes` にも載せず、キーが実在すれば値が読み解けなくても従来どおり削除する。キーの実在と削除は設定の書き込みが使う依存面へ足した 2 つのメソッドで行い、どちらも `patchSettingsPath` と同じファイルロックの下でグローバルファイルを読む。thinking と step の行の解除は無条件の削除のまま）、`packages/spirits/src/commands/register.ts`（一覧のスナップショットにスコープの事実を渡す。既存の `routingModelOutOfScope` と同じ `ctx.scopedModels` を読む）。新規ファイルは追加しない。
  - `RolePanelRow` は表示する候補の集合と、`RolePanel.apply()` が受け付ける値の集合を別々に持つ。`apply()` は従来 `row.values` で見ていた判定を受理集合基準に付け替える（変更前の位置は design 決定 2。実装後は受理集合の判定が `packages/spirits/src/commands/role-panel.ts:659`）。
  - `rowSubmenu` のモデル行の stage ラッパーは `render`・`invalidate`・`handleInput` に加えて `handleMouse` を内側の画面に転送する。`stepStages` のラッパー（`packages/spirits/src/commands/role-panel.ts:1350-1354`）は `handleMouse` を転送しないため、そのまま倣うと候補のクリック選択が失われる。
  - `modelRow` は候補を常に持つので、`rowSubmenu` の「候補が無い旨の案内」（`packages/spirits/src/commands/role-panel.ts:1231`）を候補として開く行はなくなる。案内品自体は候補の無い行に対する防御として残す。
- ホストの公開面への依存（使う exports）: `ExtensionContext.scopedModels`、`ExtensionContext.modelRegistry.getAvailable()`、`ExtensionCommandContext.ui` の一覧の候補。いずれも既存の.change で使い続けている面であり、ホスト側に新しい export も新しい型も増えない。spirits 側では一覧の内側の型（`modelChoices` の戻り値の型）を `role-panel.ts` の file-local に保ち、公開する契約にしない。`ScopedModel` は `packages/spirits/src/types/host.ts` に既存の派生型がある。ホストのソースへの差分は 0 のまま。
- 固定値・配布物への影響: なし。`PINNED_PI`、`src/managed-pi/host.ts`、`src/constants.ts` の値、`bun.lock`、バイナリビルド、manifest は変更しない。ホスト版の更新も依存追加もない。
- テスト: `packages/spirits/test/managed-role-panel.test.ts`（候補の集合・切り替え・`unset`・0件のケース。候補の集合は集合の完全一致で検査し、スコープ外に保存済みの対象の行（スコープの診断が出ず解決結果も変わらないこと）も検証する。解除は書き込みの試行回数と閉じるときの再読み込みの回数を数え、読み解ける値が保存されている / 書き込み先にキーが実在しない / 読み解けない値が実在する / 読み解ける値がプロジェクト側にだけあって書き込み先に実在しない に、判定のあとにキーが消えた形と書き込み 0 回の解除の再描画が失敗した形を加えた 6 形状を確認する。ロックと mtime は実ファイルでも確認する。既存の「一覧の候補はセッションのスコープで制限しない」ケース `the candidates are every model that can answer, whatever the session's scope` は新しい規則に置き換える）。`test/routing/fake-pi.ts` は `scopedModels` を既にサポートしており、基盤の変更は不要な見込み。`managed-role-command.test.ts` と `routing-*` は期待値を変えない。
- 既存の呼び出し元の追従: `modelChoices` は `packages/spirits/src/commands/register.ts:491`、`packages/spirits/test/routing-request-plan.test.ts:125,184,236`、`packages/spirits/test/managed-role-panel.test.ts:120,554,611,631,1904` が呼ぶ。契約を変えるため同じ変更で追従させ、既存の期待値は変えない。
- 文書: `docs/spirits-managed-pi.md` の一覧の段落（`docs/spirits-managed-pi.md:160` の「model 行の候補はセッションのモデルスコープで制限しない」「スコープは host の model selector の側の話で、一覧がそれを診断することはない」「`ctx.modelRegistry.getAvailable()` から api が `pi-virtual` のモデルを除いた全候補に `unset` を足したもので、候補が 0 件なら書き込まない」「候補の一覧も 0 件の案内部品も `Esc` で値を変えずに閉じ」）と「一覧と model selector の選択範囲」の項（`docs/spirits-managed-pi.md:121`）を、候補がスコープに従うこと、全候補へ切り替える項目のこと、解除が常に候補にあること、解決はスコープと独立ことに書き換える。同じ一覧の段落の「編集はコマンドと同じ書き込み経路を通り」の直後に 1 文足し、ロールのモデルの行の `unset` は書き込み先の global settings にそのキーがあるときだけ削除と閉じるときの再読み込みを行い、キーがなければ何も書かず再読み込みもしないこと、実在の判定と削除が同じロックの中で行われること、project settings 由来の値は消えず行の表示も残ること、この判定はロールのモデルの行だけで thinking と step の行は無条件の削除であること、コマンド行の `unset` はキーの有無を尋ねず、global settings が在るときキーの無い削除は内容を変えず mtime だけが動き、まだ無いときはファイルを作らないことを書く（design 決定 8、task 3.3）。
- アーキテクチャ: ファイルの追加・移動・削除がないため `docs/architecture/convention-registry.md` の baseline は不変の見込み。
