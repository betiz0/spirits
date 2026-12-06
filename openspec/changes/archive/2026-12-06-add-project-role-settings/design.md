# Design

## Context

現行の role 永続設定はすべて Pi の global settings（`~/.spirits/agent/settings.json`）に書き込まれ、読み取りは `pi.getSettings()`（global と信頼済み project の `.pi/settings.json` をマージした実効値）から行われる（`packages/spirits/src/commands/settings-store.ts`、`src/config.ts`、`src/commands/register.ts`）。全体設計の role 章（`docs/spirits-design.md` の role / `/spirits-role` 節）は「ロールの対象は settings.json の `models.*` キー」とだけ定め、保存先スコープは global 一本で定義している。

この変更で role 永続設定の既定保存先をプロジェクト（セッションの cwd の `.spirits/settings.json`）へ移し、ユーザー全体への保存を明示選択にする。プロジェクト設定の適用には、一覧を閉じる操作か `/model` での `spirits/auto` の明示選択による承認が要り、承認は cwd と内容の組で永続化し、内容変更で失効する。

## Goals / Non-Goals

**Goals:**
- role 永続設定（`models.role` / `models.normal` / `models.strong` / `models.thinking.*` / `models.steps.*`）の項目単位の プロジェクト > ユーザー > Pi 既定 の解決。
- 既定の書き込み先を cwd の `.spirits/settings.json` に移し、`global` 語と一覧の保存先行でユーザー保存を明示する。
- 一覧を閉じたことと `spirits/auto` の明示選択を承認とし、内容一致で永続化、内容変更で失効。
- `.pi/settings.json` の `models.*` を role 解決から外す（Pi 自身の `defaultProvider` / `defaultModel` などは従来どおり）。

**Non-Goals:**
- Pi の project trust 機構の変更・再利用（`.spirits` は trust 対象リソースに無く、Pi は確認を出さない）。
- 旧 `.pi` / global の role 値の自動移行・削除・同期。
- セッション・分岐の role / step 記録の仕様変更（従来どおり）。
- RPC / print からの承認（承認 UI は TUI の一覧と `/model` 選択のみ。`model_select` による承認は TUI モードに限る）。

## Decisions

### D1: プロジェクト設定は cwd 基準の `.spirits/settings.json`、書き込みは既存のロック付き経路を再利用する

**選択肢**: (a) セッションの cwd の `.spirits/settings.json`（Pi の project settings と同じ基準）。(b) Git 作業ツリーのルート。(c) エージェントディレクトリ配下の cwd ハッシュ命名ファイル。

**決定**: (a)。利用者が「pi と同じ方式」と明示した。パス解決は `ctx.sessionManager.getCwd()`（またはコマンドコンテキストの cwd）を使い、親ディレクトリも Git ルートも探索しない。配置名は既存の `SPIRITS_CONFIG_DIR_NAME`（`.spirits`）定数を使う。書き込みは `settings-store.ts` の既存経路（同一パスの proper-lockfile、ロック下での read-merge-write、未知キー保持）をパス注入で再利用する。同ファイルには Pi が書き込まないため、Pi との交互書き込みの競合は global ファイルより小さい。
プロジェクトの書き込み先の解決済みパス（リンク経由を含む）がセッションの作業ディレクトリの外を指すときは、書き込みを行わず理由を伝える（プロジェクト保存と `unset` は他スコープのファイルを変更してはならない）。
撤回条件: プロジェクト単位の設定が不要になったら、既定の書き込み先を global に戻し、プロジェクトパスの解決を廃止する（`global` 語は残す）。

### D2: role 解決は 2 ファイルの重ね合わせ、`.pi` の `models.*` は読まない

**選択肢**: (a) `pi.getSettings()` の実効値から `.pi` 由来の `models.*` を除外する。(b) `models.*` だけ global ファイルとプロジェクトファイルを直接読み、重ね合わせる。(c) `SettingsManager` の `getGlobalSettings()` / `getProjectSettings()` を extension API から使う。

**決定**: (b)。`pi.getSettings()` はマージ結果だけを返し、どちらのファイル由来かが extension API から判別できない（`getGlobalSettings` / `getProjectSettings` は `SettingsManager` の public メソッドだが、extension に渡るのは `getSettings()` のみ。`types.d.ts` の `bindCore` で確認）。よって `models.*` 系は spirits が 2 ファイルを直接読み、プロジェクト（承認済み時のみ）→ ユーザー → 未設定の順に項目単位で重ねる。Pi 自身のキー（`defaultProvider` / `defaultModel`、compaction 設定）は従来どおり `pi.getSettings()` から読む。`.pi/settings.json` の `models.*` はこの経路に入らないので、信頼済みでも無視される。
新しい層も新しいディレクトリも置かない。承認記録と 2 ファイルの読み書きは `settings-store.ts` のロック付き経路（`commands` 層）を再利用する。合成は既存の `commands` 層内の `commands/role-settings.ts` に集約する: 呼び出しごとにユーザーファイル・プロジェクトファイル・承認記録を読み、解釈済みのプロジェクト内容（承認済みのときだけ）とユーザー内容を `config.ts`（`shared` 層）へ渡して純粋な項目単位の重ね合わせだけを行わせ（`config.ts` は `commands` を import しない）、表示型（`RoleSettingsView`: 実効値・出どころ・スコープ付き診断・プロジェクトのパスと承認状態）とリーダー（`RoleSettingsReader`: `readRouting` / `read` / `approve`）を所有する。entry（`src/index.ts`）はセッションの cwd でリーダーを生成し、二系統で注入する。それぞれを残す理由は、解決には承認と表示の知識が要らないからと表示側にはフルビューが要るからである: `routing`・`rlm` の子解決・fallback フェーズは既存の `readSettings` 注入で実効値だけを受け、command surface はリーダー自体を受け取る（`status` と一覧にはフルビュー、スコープ付き診断、承認操作が要る。スコープ別書き込みは書き込み時の cwd を取る）。新しいディレクトリを足さないため `registry:layer-members` の更新は不要。
撤回条件: ホストがスコープ別の設定読み取りを拡張 API で公開したら、その公開面へ戻して 2 ファイルの直接読みを廃止する。

### D3: 承認はエージェントディレクトリの承認ファイルに cwd と内容ハッシュで保存する

**選択肢**: (a) `<agentDir>/role-approvals.json`（`trust.json` と同じ場所・同じロック規律）。(b) プロジェクトの `.spirits/approvals.json`。(c) セッション記録（custom entry）。

**決定**: (a)。承認は「この利用者が、この cwd の、この内容の」設定を使う許可であり、リポジトリに持ち越されるべきでない。(b) はクローンしたリポジトリが承認済み状態を同梱でき、承認がリポジトリ単独で成立してしまうため却下。(c) は新セッション・新 cwd に引き継がれないため却下。Pi の trust 決定が `<agentDir>/trust.json` に保存されるのと同じ配置であり、ロック付きの read-merge-write（`settings-store.ts` と同じ手順）で書く。記録は正規化した cwd をキーに、プロジェクト設定ファイルの内容の sha256 を値とする。ファイル不在は不在を示すセンチネルで表し、あとからファイルができた場合に不一致（= 未承認）となるようにする。
読み取りが承認済みハッシュと違う内容を観測したときは、承認記録を上書きする。失効を観測したあとにファイルが元の承認済み内容へ戻っても、再承認を要する。承認記録を読めないときは未承認として扱い（fail closed）、書き込みが失敗したときは未承認として伝え、承認済みとして扱わない。
撤回条件: 承認の仕組みを外したら、承認記録を削除し、プロジェクト設定を承認なしで使えるようにする（D5 の門も外す）。

### D4: 承認の機会は「一覧を閉じる」と「`spirits/auto` の明示選択」の 2 つ

**選択肢**: (a) 既存の 2 操作を承認とする（利用者の指示どおり）。(b) 専用の承認コマンドや確認ダイアログを足す。(c) 初回の設定書き込みを承認とする。

**決定**: (a)。TUI で `/spirits-role` の一覧を閉じるとき（値を変更したかどうかによらず）、および対話 TUI（`ctx.mode` が `tui`）で `model_select` が選択先 `spirits/auto` と `source` が `set` / `cycle` で届いたとき（`/model` の選択と Ctrl+P 切り替え）に、その時点のプロジェクト設定内容を承認として記録する。ホストは同じモデルの再選択では `model_select` を発火しないため、その操作は承認の機会ではない。再承認は一覧を閉じる経路が担う。`source` が `restore`、セッション開始、復帰、分岐移動、起動時のモデル復元では承認しない。RPC / print モードでも承認しない。確認ダイアログは足さない（利用者が「値を見に来ただけでも良い」と明示）。
承認の仕組みは TUI component に組み込まず呼び出し境界で注入する: 閉じる時の承認は一覧を開く関数への任意の callback 引数として渡され（それを持たない開き方は承認しない）、モデル選択の承認はリーダーの `approve()`（D2）を通る。どちらも同じ承認記録の経路で書く。
撤回条件: ホストが明示的な選択と復元を区別する公開 API を提供したら、承認の機会をその API へ移し、`model_select` イベントの判別を廃止する。

**ホスト挙動の根拠（Pi 1.6.0 固定 artifact で実測）**:
- `model_select` は `/model` と `Ctrl+P` 切り替え、および `pi.setModel()` で発火し、`source` は `set` / `cycle`。セッション復元では発火しない（`docs/extensions.md` の `model_select` 節と `dist/core/agent-session.js` の `_emitModelSelect`）。
- 同じモデルを選び直すと `modelsAreEqual` で早期 return するためイベントは出ない。再承認は一覧を閉じる経路が担う。
- `.spirits` は `trust-manager.js` の `TRUST_REQUIRING_PROJECT_CONFIG_RESOURCES` に無いため、Pi は `.spirits` の存在で trust 確認を出さない。承認の門は spirits 側の実装のみで成立する。

**限界（記録）**: TUI モードで `pi.setModel()` を呼ぶ第三者拡張も `source: "set"` の `model_select` を出すため、区別できない。受容する。spirits 自身のコードは `spirits/auto` への `setModel` を呼ばない。RPC モードの `set_model` は TUI 限定により承認扱いにならない。

### D5: 失効は内容ハッシュの不一致、解決のたびに判定する

**選択肢**: (a) 解決ごとにプロジェクトファイルを読み、保存済みハッシュと照合する。(b) mtime と size で照合する。(c) 読み取り時に一度だけ照合し、セッション中は固定する。

**決定**: (a)。「ファイルが変わったら再確認」は内容の契約なので、内容ハッシュが唯一の正確な判定。`pi.getSettings()` はメモリ上のコピーのため、`models.*` はファイルの直接読みが必要で、解決ごとの I/O はユーザーファイル・プロジェクトファイル・承認記録の 3 回の小さいファイル読み（Pi 自身のキーは `pi.getSettings()`）。不一致のあいだはプロジェクトの `models.*` を一切使わず、`status` に失効と表示する。プロジェクト設定ファイルを読めない（解析エラー・読み取り拒否）ときは未承認として扱い、解決に使わず、診断として報告する。一覧を閉じると、その時点のプロジェクト設定ファイルの内容（表示中の変更を含む。個々の編集失敗は承認を妨げない）が承認され、失効は解消する。

### D6: コマンド文法は先頭語 `global`、一覧は保存先行

**選択肢**: (a) 先頭語 `global`（`/spirits-role global strong model X`）と一覧の保存先行。(b) 末尾の `--global` フラグ。(c) 別コマンド `/spirits-role-global`。

**決定**: (a)。既存の「対象 項目 値」の文法を壊さず、先頭 1 語で切り替えられる。(b) は現行の空白分割パーサと候補の語彙にフラグの概念が無く、(c) はコマンド表面を増やすため却下。一覧の保存先行はステップ行の後尾に置き、既定はプロジェクト。行の候補切り替え自体は設定書き込みではない。書き込み先を切り替えても現在のセッションのロックとステップは変えない（ロックはセッション記録が正という既存仕様を維持）。

### D7: `unset` は書き込み先スコープのファイルだけを触り、 tombstone を持たない

**選択肢**: (a) 書き込み先スコープのキーを削除し、他スコープの値はそのまま次点で使える。(b) プロジェクトに「ユーザー値も無視する」tombstone を書く。

**決定**: (a)。プロジェクトのキー削除は「このプロジェクトの上書きを消す」であり、ユーザー既定への復帰が自然な挙動。tombstone はキー体系と unset の意味を増やすため却下。一覧の unset の「書き込み先にキーが実在するときだけ削除する」挙動は、書き込み先がスコープごとに切り替わるだけで既存の規則の一般化。

### D8: 診断（無視した設定値）は 2 ファイルを走査し、スコープを添える

**選択肢**: (a) 2 ファイルを分けて走査し、スコープを添える（採用）。(b) `pi.getSettings()` の実効値だけ従来どおり走査する。(c) 未承認のあいだはプロジェクトの診断を出さない。

**決定**: (a)。`readIgnoredSettings` は従来どおり「書かれているが読めない値」を報告するが、対象を global ファイルとプロジェクトファイルの 2 つに分けて走査し、報告に出どころ（global / project のパス）を添える。(b) は実効値だけからはスコープを帰属できず、プロジェクトの診断が出ないため却下。(c) は値の不正を承認とは別の事実として隠すため却下し、プロジェクト側が未承認のあいだも診断は出す。`status` の「無視した設定値」はこれを読む。

## Risks / Trade-offs

- [Risk] 悪意あるリポジトリが `.spirits/settings.json` で別の provider を指定する → Mitigation: 承認なしでは解決に使わない。承認はエージェントディレクトリ内の利用者決定であり、リポジトリが同梱できない。`status` と一覧は出どころと承認状態を必ず示す。
- [Risk] 書式だけの編集（キーの並び替え）でもハッシュ不一致になり再承認を求められる → トレードオフとして受容。内容一致が契約であり、正規化ハッシュは「変わった」と利用者が認めた事実とズレる。README に明記する。
- [Risk] 第三者拡張の `pi.setModel(spirits/auto)` が承認扱いになる → 受容（D4 の限界）。spirits 自身は発火しない。
- [Risk] 同じモデルの再選択で `model_select` が出ず、`/model` だけから再承認できない → 一覧を閉じる経路が再承認を担う（D4）。
- [Risk] 既存利用者が `.pi/settings.json` の `models.*` が効くと思える → 読み取り経路を `.pi` から切り替えるため、従来動作からの変化。README と managed-pi 文書に「`.pi` の `models.*` は role 解決で使わない」を明記し、自動移行は行わない。
- [Trade-off] 承認の粒度がファイル単位（項目単位ではない）なので、1 項目の編集でファイル全体が再承認対象になる。一覧の編集は閉じる操作が承認を兼ねるので追加操作は無い。

## Migration Plan

1. 旧 global settings の `models.*` はそのままユーザー設定として残る（自動変更なし）。
2. `.pi/settings.json` の `models.*` は読み取られなくなる。自動移行・削除はしない。
3. 既存のロールのロック・ステップ記録は変えない。再起動後の既定ロールは新しい解決順（プロジェクト承認済み > ユーザー > normal）になる。
4. ロールバック: 旧版は `.spirits/settings.json` を読まない（global と信頼済み `.pi` を読む）ため、旧版へ戻すとプロジェクト保存の値は効かなくなる。戻す場合は**新版が動いているあいだ**に `/spirits-role global ...` で再保存する（旧版は `global` を解釈しないため、ロールバック後は再保存できない）。または global settings へ手動でコピーして復元する。この非互換（BREAKING）と復旧手順を README と managed-pi 文書に書く。

## Open Questions

- なし。D4 の `pi.setModel()` 由来の承認は受容する限界として記録した。

## References

- `docs/spirits-design.md`（role / `/spirits-role` の章、settings.json の `models.*`）
- `docs/spirits-managed-pi.md`（設定の永続書き込みの手順、一覧の挙動）
- Pi 1.6.0 固定 artifact: `dist/core/settings-manager.js`（project settings パス、trust 時のみ読込）、`dist/core/agent-session.js`（`_emitModelSelect`）、`dist/core/trust-manager.js`（trust 対象リソース一覧、`trust.json`）、`docs/extensions.md`（`model_select`、`ctx.isProjectTrusted`）