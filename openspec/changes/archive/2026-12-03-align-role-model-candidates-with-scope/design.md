# Design

## Context

一覧（`/spirits-role` 引数なし）のロールのモデルの行は、変更前は `ctx.modelRegistry.getAvailable()` から仮想モデルを除いた全候補を、submenu の 1 画面に並べていた（ここで引く行番号は変更前の位置で、`packages/spirits/src/commands/role-panel.ts` の `modelChoices`(298) と `modelRow`(705)、それを呼ぶ `packages/spirits/src/commands/register.ts` の `panel()`(443-468)。実装後は `modelChoices` が 357、`modelRow` が 791、`panel()` が 452）。候補が 0 件のときだけ行は候補を持たず、`rowSubmenu`(変更前の 1134。実装後は 1224) が先頭で「候補が無い旨の案内」を出す（その案内の式は変更前の 1141、実装後の 1231）。

ホスト側はセッションのモデルスコープ（`--models` / `enabledModels` を解決した `ctx.scopedModels`）を候補面として見せている。固定ホスト Pi 1.6.0 で実測した挙動:

- model selector は `scopedModels` が非空のとき `scoped` で開き、`Scope: all | scoped` と Tab の案内を出す。Tab は `scopedModels` が非空のときだけ効く（`dist/modes/interactive/components/model-selector.js`）。
- `/model <語>` の完全一致も `scopedModels` が非空ならその集合の中だけで引く（`dist/modes/interactive/interactive-mode.js` の `findExactModelMatch`）。
- `ctx.scopedModels` はセッション開始時に解決されるが実行中にも変わり得る。`/scoped-models` と model selector の利用モデル操作は `session.setScopedModels(...)` で集合を差し替える（`dist/modes/interactive/interactive-mode.js:4670-4686`、`/scoped-models` は 2702）。拡張が読むのは毎回その時点の集合である。
- 拡張から見た型と、空集合がスコープ未設定を意味する事実は `docs/extensions.md` の `ctx.scopedModels`。spirits 側の派生型は `packages/spirits/src/types/host.ts` の `ScopedModel`。

一覧のスコープへの交差は `improve-spirits-role-routing-visibility` で意図的に外された（「一覧だけが別規則になる」「`spirits/auto` だけのスコープで候補が空になり `unset` も選べない」）。今回は当時の却下理由をどちらも潰した形を入れ直す。空になるときの形は利用者の判断で決めた（`## Decisions` 2 と 7、レビュー Q-1・Q-2 の回答）。

submenu の面の作り方には前例がある。ステップの行は 1 つの submenu の中で role → thinking の stage を切り替える（`role-panel.ts` の `stepStages`(変更前の 1166。実装後は 1307)）。submenu が開いている間、一覧はキー入力を submenu に委ねる。

 submenu の操作面は、固定ホスト `@earendil-works/pi-tui@1.6.0` で次のとおり実測した。

- `SettingsList.handleMouse`（`dist/components/settings-list.js:117-119`）は submenu を開いている間マウス入力を `submenuComponent.handleMouse` に渡し、`SelectList.handleMouse`（`dist/components/select-list.js:65-105`）はホイールとクリックを処理して `onSelect` を呼ぶ。つまり一覧の候補は現在、クリックでも選べる。
- Enter だけで作動するのは操作行だけである。`isActionRow`(role-panel.ts:161) は `save` を返し、`RolePanelList`(role-panel.ts:1185-1215) はその判定のためにだけ Enter を覚える。本仕様も Enter の限定を `save` と区行に書いている（`openspec/specs/managed-commands/spec.md:525`）。通常の候補は `tui.select.confirm` とマウスを受け付ける（`RolePanelList` のコメント role-panel.ts:1178-1180「Space, the mouse, another confirm key, the ordinary rows … are the host's own behaviour」）。
- `stepStages` のラッパーは `render`・`invalidate`・`handleInput` だけを転送し、`handleMouse` を転送しない。そのまま倣うと候補のクリック選択が失われる。

## Goals / Non-Goals

**Goals:**

- 候補の初期表示を、ホストの model selector が開く集合とそろえる。
- 一覧から設定を変えたり戻したりできる能力を、絞った後も落とさない（解除は常に、モデルは 1 操作で）。
- 候補の集合と切り替えを、一覧固有の解決規則にしない（行の値・説明・書き込み・反映は不変）。

**Non-Goals:**

- `/spirits-role <role> model <ref>` の参照解決と、リクエストの振り分けをスコープに従わせない。
- 一覧の説明文にスコープの診断と有効化の手順を増やさない（従来どおり `/spirits-role status` に出す。`save` が見送られるときの行の案内も従来どおりに残す）。
- 候補の検索（name / description を跨ぐ曖昧検索）をspirits の一覧に作らない。
- ホストの model selector、`/scoped-models`、`enabledModels` の挙動と設定を変えない。

## Decisions

### 1. 集合の基準は利用できるモデル、スコープは交差させる関数

採用: `modelChoices(models, scope)` を `role-panel.ts` の純関数として拡張し、次の 4 つを返す。

- `all`: 仮想モデルを除いた利用できる物理モデル（`provider/id`）
- `display`: 表示する候補の集合。`scope` が非空なら `all` とスコープの交差、空なら `all`
- `narrowed`: `display` と `all` が異なるか。表示する集合が `all` と一致するときは false
- `accepted`: 書き込みが受け付ける値の集合。`all` に `unset` を足したもので、`display` とは独立

`register.ts` の `panel()` が `ctx.scopedModels` を `provider/id` の集合に直して渡す。`RolePanelRow` は `display` と `accepted` を別々に運び、`RolePanel.apply()` の受理判定は `accepted` で行う（変更前の `row.values` 基準は `role-panel.ts:594-597`。実装後は受理集合の判定が `role-panel.ts:659`）。仕様側でも 2 つの規則を分ける。表示の集合は新要件「ロールのモデルの候補はセッションのモデルスコープに従う」、受理集合は新要件「一覧のロールのモデルの行が受け付ける値」に置き、既存の「一覧での編集はコマンドと同じ書き込みを行う」から両方へ参照する。

`modelChoices` の戻り値の型は `role-panel.ts` の file-local に保ち、`export` しない。`export` するのは `modelChoices` 関数だけにする（`packages/spirits/test/managed-role-panel.test.ts` の直接ケースが呼ぶため）。表示集合と受理集合の区別は一覧の内側の規則であり、それを他モジュールへ公開する契約にすると、書き込みが集まる側を表示集合だと誤読する余地が残る。

理由: 一覧に出す値は「選んで書き込める値」でなければならない。`ctx.scopedModels` は解決された時点の集合なので、その後に資格情報が消えたモデルやカタログから消えた名前を含みうる。振り分けと同じ「いま応答できる」基準を保つには、利用できる側の集合を基準にし、スコープは絞る側の条件にする。表示と受理を分けるのは、決定 3 の切り替えが一時的な表示にすぎないためで、表示集合で受理を絞ると切り替え先のモデルが書けない。

代替案: `ctx.scopedModels` をそのまま候補にする。却下理由: 選んだ瞬間に書き込んでも使えない対象が候補に出る。
代替案: 設定の `enabledModels` を読む。却下理由: `--models` の起動時スコープを取りこぼす。`improve-spirits-role-routing-visibility` の Decision 6 と同じ却下理由で、スコープの事実はホストの読み取り面から取る。

### 2. スコープ内に利用できる物理モデルが無ければ、候補は切り替えと解除だけを出す

採用: 候補の集合をスコープに従わせ、交差が空になったときも絞り込みを適用する。その画面にはモデルは出ず、全候補への切り替えの項目と `unset` だけが出る（利用者の判断 Q-1 = 案1。`intent.md` の完了条件「スコープが `spirits/auto` だけのとき、候補が空でも切り替えと `unset` が出る」と一致する）。

理由: 初期表示をホストの model selector とそろえるという目的は、スコープが `spirits/auto` だけのセッションでも、そのスコープを利用できる物理モデルに適用した集合を出すことで果たせる。揃うのはそこまでである。host の selector はスコープ内の仮想モデルも選択対象に残す（固定ホスト Pi 1.6.0 の `dist/modes/interactive/components/model-selector.js:105-121`）のに対し、一覧は振り分け用と仮想モデルを出さない既存規則を保つ。空にならないことは決定 3 の切り替えと決定 7 の解除が構造的に保証するので、旧規則（空のときに全候補へ退避）のような例外を置かずに済む。例外を置くと、同じスコープで初期表示が 2 とおりに分かれ、host の selector と食い違う画面が生まれる。

代替案: 交差が空なら従来どおりの全候補を出す。却下理由: スコープの設定されたセッションで、host が `scoped` で開く画面と違う集合が一覧に出る。絞りの効いたセッションで `spirits/auto` だけのスコープは普通に起きるため、例外の経路が主経路になる。
代替案: 候補が空の行を作る。却下理由: 決定 7 で候補を常に持つことにしたので、その画面は作らない。
代替案: 候補が空のとき行を無効化する。却下理由: 設定済みの対象を戻せなくなる。

### 3. 全候補への切り替えは候補の 1 項目、他の候補と同じ操作で作動する

採用: 決定 1 の `narrowed` が true のときだけ、submenu に全候補への切り替えの項目を加える。選べば候補の一覧だけが全候補に変わり、設定は書かない。Esc は従来どおり一覧に戻し、行を閉じて開き直すとスコープに従った集合で開く。作動する操作は他の候補と同じで、`tui.select.confirm`（既定では Enter）とクリックの両方を受け付ける。

理由: 一覧の候補は `tui.select.confirm` とマウスで働くという host の規則に乗せるのが最も規則が増えない。`save` 行だけが Enter 限定で、それを候補に広げる根拠はない。テストも submenu の項目として書ける。

代替案: ホストの model selector に合わせて Tab（`tui.input.tab`）で切り替える。却下理由: キー名を画面に出すと Binding の移動で古くなる（一覧の説明文でキー名を名指さないという既存の判断と同じ理由）。項目にすればキーを覚える必要もない。
代替案: 切り替えを置かず、スコープ内の候補だけにする。却下理由: 一覧にだけ候補の制限という規則が残る。`enabledModels` を狭くして cycle は安価なモデルに絞り、strong には高価なモデルを置くという通常の運用で、strong の対象を一覧から選べなくなる。

### 4. 切り替えの項目は sentinel の値で、書き込みの前に受ける

採用: `UNSET` と同じ場所（`role-panel.ts` の file-local const）に切り替えの sentinel を置き、`rowSubmenu` のモデル行の経路で sentinel を受け取ったら stage を切り替えて `write` には渡さない。sentinel は `/` を含まない綴りとし、`unset` とも別の語にする。受理集合（決定 1 の `accepted`）には入れない。

理由: 一覧の書き込み経路は submenu が渡した値をそのまま設定に書く。設定に書ける値の空間と操作の値の空間を混ぜないために、interception を 1 か所に寄せる。`formatModelKey`（`packages/spirits/src/commands/role.ts:279`）は常に `provider/id` を返すので、`/` を含まない綴りはモデル参照と構造上衝突しない。衝突を「起きにくい」で片付けない。

代替案: 空文字や空白の値を sentinel にする。却下理由: 空のモデル参照は「参照を要求する使い方」を返す既存の意味と重なる。

### 5. 絞り込みと全候補の 2 状態は submenu の内側にだけ持つ

採用: `stepStages` に倣った stage 切替のラッパーをモデル行に置くが、ラッパーは `render`・`invalidate`・`handleInput` に加えて `handleMouse` を内側の画面に転送する。一覧の行とスナップショットは状態を持たない。

理由: 一覧のスナップショットは描画ごとに読み直され、行の値と説明は設定の解決結果である。view を持たせると、閉じて開いたときに何が表示されていたかを覚える規則ができて、表示の規則が 1 増える。`handleMouse` の転送は省略すると実測で壊れる（`SettingsList` は submenu にマウスを渡すが、`stepStages` のラッパーはそれを受け取らない）。

代替案: `stepStages` のラッパーをそのまま使う。却下理由: 候補のクリック選択が失われる。既存の挙動を後退させる。
代替案: 一覧のスナップショットに view を持たせる。却下理由: 書き込みの成否で再生成される行と同じ層に状態を置くことになり、失敗時の戻しが複雑になる。

### 6. 候補の集合と切り替えはスコープの語彙を名指さない

採用: 行の値・説明・警告は現在のまま一切変えず、切り替えの項目のラベルにもホストの model selector、`/scoped-models`、`enabledModels` を書かない。候補が減った理由も候補の一覧に出さない。

理由: 一覧は実効状態を出す面、`status` は診断と実行可能な手順を出す面という分担を、`improve-spirits-role-routing-visibility` が決めている。候補が減った理由を一覧に出し始めると、同じ画面に 2 つの面が混ざる。スコープの事実を読む既存の 2 か所（`save` 見送りの案内と `status` の手順）は、候補の画面とは別の行・別の面に出る。

代替案: 候補が減ったことと広げ方を行の説明に出す。却下理由: 「スコープの診断と有効化の操作は一覧の説明には出さない」に反する。

### 7. 候補を常に持つので、候補が空の案内は出さない

採用: `modelRow` は常に `unset` を候補に足す。利用できる物理モデルが 0 件のときの候補は `unset` だけになる。利用できる物理モデルが全体で 0 件なら表示集合も `all` も空で `narrowed` は false なので、その画面に全候補への切り替えの項目は出ない。決定 3 の項目が出るのはスコープの外に利用できる物理モデルがあるときだけである。`rowSubmenu` の「候補が無い旨の案内」は、候補の無い行に対する防御として残すが、一覧のどの行も候補を持たない状態を作らないので、仕様は候補が空の画面を要求しない。

理由: 解除を一貫して常に選べるようにする（利用者の判断 Q-2 = 案2）。`unset` を常に足せば、候補を開いて何も選べない状態が構造的になくなり、空のときの案内と、その案内を閉じる操作という規則を 1 本減らせる。

代替案: 0 件のときは候補を空にして案内を出す（従来）。却下理由: 設定済みの対象を一覧から解除できない。空の画面と解除できる候補という 2 とおりの振る舞いを同じ行に持たせることになる。
代替案: 0 件のときだけ行を無効化する。却下理由: 同上。

代替案の記録: 0 件のときの解除を今回の対象外にすると、変更は候補の集合だけに波及して済んだ。利用者の判断で解除を常にしたため、「一覧の候補は Esc で閉じられる」を MODIFIED に追加し、案内に関する規則を外す必要が生じた（`## Risks / Trade-offs` の名前の項を参照）。

### 8. 解除を選ぶ対象が書き込み先に実在するときだけ書き、実在しなければ書き込みも再読み込みも起こさない

採用: 一覧のロールのモデルの行で `unset` を選んだとき、一覧の書き込み先であるグローバルの設定ファイル（`packages/spirits/src/commands/settings-store.ts:304` の `patchGlobalSettingsPath` が対象とするファイル）にその項目のキーが実在するかで判定する。キーが実在するとき従来どおりの削除を適用し、`changes` に載せて閉じるときの設定の再読み込みへ進む。キーが実在しないときだけ、設定ファイルへの書き込みを試みず、一覧を閉じるときの設定の再読み込みも行わない。行の値と説明はそのままにし、書き損ねた旨の導線（`not saved`）にも乗せない。判定に `pi.getSettings()` が読み解けた値を使ってはならない。

理由: 一覧の書き込みは「設定を変える操作」に紐づく（「一覧での編集はコマンドと同じ書き込みを行う」は反映を要する変更を閉じるときの 1 回の再読み込みに限る）。値が変わらない解除は反映を要する変更ではなく、`ctx.reload()` は拡張の実行環境そのものを差し替える操作である。一覧の解除経路は現状、値が同じでも削除を適用し、書き込み 1 回と閉じるときの再読み込み 1 回を起こす（`packages/spirits/src/commands/role-panel.ts` の `apply()` → `applyRoleSetting` → `hasWrites()` の経路で、`changes` に載った時点で reload に行く）。

読み解けた値で判定すると、キーが実在する書き込みを 2 とおりに間違える（`d-verify2.md` の C-1）。グローバルに `models.normal: 42` が実在する状態では `readRoutingSettings`（`packages/spirits/src/config.ts:204`）がその項目を落とすため解除が no-op になり、一覧だけが解除できず行の診断も残る（同じ状態でコマンド行 `/spirits-role normal model unset` は削除できる）。逆に読み解ける値がプロジェクト側の設定にだけあって書き込み先にキーが無いと、差分ゼロの削除を 1 回試し、値が変わらないのに閉じるときの再読み込みが走る。

機構: 一覧の解除は、設定の書き込みが使う依存面（`packages/spirits/src/commands/role-write.ts:83` の `patchSettingsPath` を持つ interface）に足した 2 つのメソッドで動く。`settingsPathExists` は `readSettingsFile(globalSettingsPath())` を `patchSettingsPath` と同じファイルロックの下で読み、キーが実在するかだけを答える。よくある「そもそも保存されていない」はここで終わり、書き込み経路には入らない。実在するときの削除は `RoleWriteDeps.deleteSettingsPathIfPresent`（`packages/spirits/src/commands/role-write.ts:103`）が自分のロックを取り直した中で実在を確かめなおして行うので、2 つの答えの間に他の書き手がそのキーを消しても同じ内容を書き直すことはない（`mutateUnderLock` の transform が `undefined` を返したとき、ファイルは触られない）。読み取りに失敗したとき `settingsPathExists` は実在しないと答えず、削除を要求して失敗の理由を出させる側へ回す。キーが無いのはファイルについての事実だが、読めなかったのはその事実ではない。無削除で通すと、誰にも知らせずにキーを残すことになる。一覧のスナップショットに生の設定値を載せると、表示は読み解けた値を見、書き込みは生値を見る形に分かれて、どの画面がどちらを見ているかを説明する規則が 1 増える。テストはこの依存面を偽物に差し替えている（`packages/spirits/test/managed-role-panel.test.ts` の `driveScreen`）ので、キーの実在と書き込みの成否を実ファイルを作らずに場合分けでき、ロックと mtime そのものは `the settings file deletes a key it holds and leaves one it does not` が実ファイルで見る。

解除の修復で増えた公開面は、一覧の解除がファイルを相手にするものだけである。削除側は 3 つで、`deleteGlobalSettingsPathIfPresent`（`packages/spirits/src/commands/settings-store.ts:326`）が実在するときだけ削除して削除したかを答え、`RoleWriteDeps.deleteSettingsPathIfPresent`（`packages/spirits/src/commands/role-write.ts:103`）がそれを一覧とコマンドの共有する依存面に上げ、`ManagedCommandsDeps.deleteSettingsPathIfPresent?`（`packages/spirits/src/commands/register.ts:147`）が同じ問いを偽物に差し替えるテストシームである。読み取り側も `settingsPathExists`（`packages/spirits/src/commands/settings-store.ts:261`）、`globalSettingsPathExists`（`packages/spirits/src/commands/settings-store.ts:314`）、`RoleWriteDeps.settingsPathExists`（`packages/spirits/src/commands/role-write.ts:93`）、`ManagedCommandsDeps.settingsPathExists?`（`packages/spirits/src/commands/register.ts:139`）の 4 つで、同じ問いに対して同じ 4 段の形になっている。

設定ストアは公開関数の引数の型も export する。基点でも `SettingsWriteOptions`（`packages/spirits/src/commands/settings-store.ts:37`）と `SettingsPathWriteOptions`（`packages/spirits/src/commands/settings-store.ts:49`）を、ほかのモジュールが import していなくても公開している。`SettingsPathReadOptions`（`packages/spirits/src/commands/settings-store.ts:56`）は `settingsPathExists` の引数の型として同じ規則に従うもので、新規の公開契約の追加ではない。

書き込み 0 回の解除は再描画の失敗で値を動かさない。再描画が読みに失敗したとき、一覧は書き込んだ値を手で運ぶ（`d-verify5` W-1）。運ぶべき変更が無い解除に運ぶ値はなく、運ぶと project file の値を行から消してリクエストが応答するモデルを偽る（`d-verify6` C-2）。運ぶかどうかは書き込み自身の `wrote` が答え、0 件のときは理由だけを残す。

この規則は `docs/spirits-managed-pi.md` の一覧の段落に書く（task 3.3）。一覧の説明には出さないという決定 6 とは面が違うので、文書側はキーとファイルの名前を名乗ってよい。

判定は一覧のロールのモデルの行だけのもので、コマンド行へも、一覧の thinking と step の行へも広げない。その判定（`packages/spirits/src/commands/role-panel.ts:679` の `unsetRoleSettingIfPresent` を呼ぶ箇所）を通るのはモデル行だけで、他は `applyRoleSetting` の無条件の削除へ落ちる。コマンド行も `applyRoleSetting`（`packages/spirits/src/commands/register.ts:269`）から削除を無条件に書き、成立後に必ず `ctx.reload()`（`packages/spirits/src/commands/register.ts:275`）する。実測は 2 とおりに分かれた。global settings が在るときにキーの無い path 削除をすると内容は変わらず mtime だけが動く（`patchSettingsPath` は差分を見ない。差分を見る側は `patchSettingsFileIfChanged` のほう）。global settings がまだ無いときはファイルを作らない（削除で見つかる差分が 0 のとき、書き込みは内容そのものを作らない）。コマンド行まで揃えると応答文（`set <name> <item> unset`）と reload の有無まで変わるので、一覧の内側で抑える（上の代替案と同じ理由）。この違いはテストで固定する（`packages/spirits/test/managed-role-command.test.ts` の `the command line unset neither asks about the key nor skips the write` が、問い合わせ 0 件・削除 1 件・reload 1 件を見る）。

代替案: 値が変わらなくても再書き込みと reload を許す。却下理由: 差分ゼロのファイル書き込みで mtime が動き、reload のたびに「直近のリクエスト」の情報が消える（`docs/spirits-managed-pi.md` の既知の制約）。解除を常に選べるようにした決定 7 と合わせると、一覧を開いて `unset` を押すだけでセッションの位相が変わる。

代替案: 一覧ではなく `applyRoleSetting`（`packages/spirits/src/commands/role-write.ts:130`）で未設定なら書き返す。却下理由: 同じ関数を使うコマンド行 `/spirits-role <role> model unset` の応答文と反映に波及する。未設定かどうかを判定できる一覧の内側で抑える（実装タスク 2.9）。

代替案: `readRoutingSettings` が読み解けた値で「保存されている」を判定する（現在の実装）。却下理由: 上記の 2 とおりに外れる。読み解けない値の削除は一覧でも従来からできていて、その能力を今回の最適化で失うのは一覧だけの後退である。

## Risks / Trade-offs

- [Risk] `ctx.scopedModels` は解決された時点の集合で、カタログと資格情報の変化を反映しない → Mitigation: 決定 1 で利用できるモデル側を基準に交差させる。スコープ内の名前が利用できるモデルから消えていれば候補からも落ちることを、候補を開く時点で成立する事実としてテストする（実行中の変更は検証しない）。
- [Risk] 一覧を開いたまま `getAvailable()` の集合が変わると、候補は古い集合のまま残る → Mitigation: 候補は行を作る時点の集合から作ることを仕様に書き、一覧を閉じ直せば追従する。表示のみに留まるので設定も解決も変わらない。
- [Risk] `/scoped-models` で実行中にスコープが変わると、開き直したときの候補集合が変わる → Mitigation: 一覧は毎回その時点の `ctx.scopedModels` を読む。設定も書き込みもスコープを読まないため、変わり得るのは候補の集合だけである。
- [Risk] スコープ内に利用できる物理モデルが無いと、候補を開いて 1 操作目ではモデルを選べない → Mitigation: 決定 2 で切り替えの項目が出ることを保証するのは、スコープの外に利用できる物理モデルがあるときまでである（利用できる物理モデルが全体で 0 件なら候補は解除だけ。決定 7）。解除は必ず出る。コマンド行は一覧を閉じれば従来どおり使える（一覧はカスタムのモーダルで、開いたままではコマンド入力を受け付けない）。
- [Risk] `enabledModels` に強いモデルを入れていない運用では、初期表示に強いモデルが出ない → Mitigation: 決定 3 の切り替えは一覧を閉じずに届き、コマンド行は閉じてから打てる。
- [Trade-off] 既存シナリオ「一覧の候補はセッションのスコープで制限しない」（一覧の説明は実際の解決結果を示す）と「候補が空の案内を Esc で閉じる」（一覧の候補は Esc で閉じられる）は、名前が残る。MODIFIED 要件からシナリオを失う差分を OpenSpec のアーカイブが拒否するためで、前者は GIVEN/THEN をスコープ未設定のケースへ、後者は候補が解除だけになるケースへ書き換える。名前と内容のズレは、要件本文に現在の規則を書いて回避する。
- [Trade-off] 一覧に 2 状態目の候補画面が増える。submenu の stage 切替という前例に沿わせ、一覧の行の規則（操作行は Enter、候補は `tui.select.confirm` とクリック、Esc で閉じる）を変えないことで、増える規則を 1（切り替えの項目）に抑える。
- [Trade-off] 受理集合の規則を「一覧での編集はコマンドと同じ書き込みを行う」に書き足すと、`openspec validate --strict` が長文の WARNING を出して exit 1 になる。差分の検査は変更した要件文の文字数を見て、500 文字を越えると報告する（実測: 本文 494 文字で報告なし、539 文字で報告。段落に分割しても字数は減らない）。本仕様では現行の「一覧の説明…」の要件文 870 文字を 853 文字へ変えても報告が出なかったので、変更後の文が現行より長いときに報告が出る。受理集合の規則を新要件「一覧のロールのモデルの行が受け付ける値」へ分けて変更する要件文を 500 文字未満に収め、WARNING を 0 件にした。
- [Risk] 一覧の解除が書き込みの前にグローバルの設定ファイルを読む → Mitigation: 読むのは `unset` を選んだときだけで、`patchSettingsPath` と同じファイルロックの下に置く。行の表示と解決は従来どおり `pi.getSettings()` を読み、設定ファイルを生では読まない。
- [Trade-off] 候補が空の案内は使われない防御として残る。行の形状は `RolePanelRow.values` が空になり得る型のままなので、防御を消すと候補を持たない行を将来作れなくなる。残すことによる仕様上の要求はなく、テストも要求しない。

## Migration Plan

設定キー、セッション記録、既定値の移行は無い。表示のみの変更で、ロールバックは候補を作る関数（`modelChoices` と `RolePanelRow` の表示・受理の 2 集合）、submenu の stage、`modelRow` の `unset` を常に入れる規則、解除の判定（書き込み先のキーの実在と、その読み取りのメソッド）を元に戻す 1 変更である。

## Open Questions

- 切り替えの項目のラベルの綴り（`all models` などの短語で、`/` を含まず `unset` とも違う語）は実装時に決める。振る舞いを変えないので仕様には書かない。
