# Design

## Context

この変更は、実物 (導入済みの OpenSpec と pinned host) から確認した事実にだけ基づく。ホストの挙動は pinned artifact `~/.spirits/managed-pi/current` (`releases/pi-1.8.0`) で確認し、同じ repo の `packages/spirits/node_modules` に解かれている 1.6.0 の行番号は使えない (bun.lock の pin は 1.8.0)。以下が判断の根拠になった。

- **F-1 2.x は pi の prompt template を作らない。** `@ayumuwall/openspec` 2.3.0 の `dist/core/command-surface.js` は「2.0 では skill だけを導入し、pi adapter は旧生成物を整理するためだけに残る」という内容のコメントを持つ。どの scope でも `.pi/prompts/opsx-*.md` は生成されない。
- **F-2 1.x の生成物は削除されうる。** `dist/core/shared/command-reconcile.js` は「生成物であり未編集」のコマンドファイルを削除し、`dist/core/shared/released-generated-fingerprints.js` には `.pi/prompts/opsx-*.md` と `.pi/skills/openspec-*/SKILL.md` が並ぶ。
- **F-3 この repo の生成物は fingerprints に一致する。** つまり `/opsx-*` を作ろうとして `openspec init` / `openspec update` を走らせると、未編集の `.pi/prompts/opsx-*.md` は削除対象になる。新規プロジェクトで init を走らせても `/opsx-*` は得られない (F-1)。「init に任せる」案はここで行き場を失う。
- **F-4 pi の prompt 読み込み順序。** pinned artifact `~/.spirits/managed-pi/current/releases/pi-1.8.0/.../dist/core/resource-loader.js` の `resolvePaths` → `loadPromptTemplates` (`includeDefaults: false`) → `toResolvedPaths` / `resourcePrecedenceRank`。有効な順序は project `.pi/prompts` (trust された場合) → `<agentDir>/prompts` → `resources_discover` の `promptPaths` で、同名は先勝ち、負けた側は衝突診断をもらう。`extendResourcesFromExtensions` が discover 結果をこの末尾に足す。(`packages/spirits/node_modules` に解かれている 1.6.0 は参照しない。)
- **F-5 `/skill:` は一度しか展開されない。** agent-session の `_expandSkillCommand` と `expandPromptTemplate` は入力文字列の先頭に対して 1 度だけ評価し、展開結果を再走査しない。だから prompt template の本文に `/skill:openspec-propose` を書いても展開されない (薄い目次にできない)。
- **F-6 discover の時点で skill は読み込み済み (確認済み)。** `createAgentSession` は `resourceLoader.reload()` を終えてから `session_start` を発火し、その後に `extendResourcesFromExtensions` が `resources_discover` を走らせる。`/reload` でも `reload()` → `session_start` → `extendResourcesFromExtensions` の同じ順になる。`getCommands()` は `_resourceLoader.getSkills()` を呼び出し時に読むので、discover の handler からも読み込み済みの skill が見える。
- **F-7 profile はコア 6 + router。** `dist/core/profiles.js` の `CORE_WORKFLOWS` は propose / explore / apply / update / sync / archive で、`ALL_WORKFLOWS` に verify / new / continue / ff / bulk-archive / onboard が足される。共通の設定ファイル `~/.config/openspec/config.json` が profile を持つ (このマシンは `custom`)。
- **F-8 `--scope` は 2.1.0 から。** 共通のスキル置き場は `dist/core/global-skills.js` の `os.homedir()/.agents/skills`、プロジェクトの共有置き場は `dist/core/shared/skill-paths.js` の `SHARED_SKILLS_ROOT = '.agents'`。`openspec init --tools pi --scope global <dir>` は対話なしで完了する (確認済みの事実として扱う)。
- **F-9 検出に使える出力 (実測済み)。** `openspec --version` は素の版番号を印字し、`openspec list --json` はルートが無いとき `"root": null` と `status[].code = "no_openspec_root"` を **終了コード 1** で返す (fork 2.3.0 と SHA 検証済みの standalone 2.4.1 の両方で確認。未初期化の合図は stdout の構造で、終了コードではない)。
- **F-10 standalone 配布の形と、この変更で固定する版。** `dist/commands/install-standalone.js` は `OPENSPEC_INSTALL_DIR` / `OPENSPEC_INSTALL_NAME` を受け、配布元と同じ場所の `SHA256SUMS` で検証するインストーラを実行する (`checkSource` は https のみ)。この変更で置くのは GitHub リリース `v2.4.1` の `openspec-linux-x64.tar.gz` (glibc 用。musl 用は `-musl` が付くが対象外) で、sha256 は同じリリースの `SHA256SUMS` に載る `2eda46e7945b2cd046012e51077884f9f70d769ffc11caba5b29b408c2e2a1c0`。tar の中身は `openspec` と `LICENSE` の 2 ファイルで (tasks §5.1 の取得記録)、展開の手順は upstream の `scripts/binary/install.sh:145-166` と同じ (ダウンロード → 検証 → 展開 → 実行ビット)。展開物は名前 `openspec` の実体ファイルのある場所を選んで配置する。
- **F-11 skill を飛ばした init は失敗を返す。** fork 2.3.0 の `dist/core/skill-installer.js` の `installReleaseSkills` は、戻り値の failures にスキップ (`<agent> が <skill> をスキップしました: <reason>`) も失敗として積み込む。つまり「配置を飛ばされた」は失敗として扱える。
- **F-12 init は既存のスキルと生成物を消しうる。** fork 2.3.0 の `dist/core/global-skills.js` の `installGlobalSkills` は profile に無い既存スキルを削除し、`dist/core/init.js` の `setUpWithGlobalSkills` はプロジェクト側に旧生成物が残っていれば移行でプロンプトやスキルを取り除く。どちらも `--force` を要求しない (F-2・F-3 の削除と 同じ理由で動く)。
- **F-13 失敗集計は配置の後。** fork 2.3.0 は各スキルを配置して成功分を記録したあとに失敗・スキップを集計して非ゼロにする。つまり非ゼロ終了でも一部の新しいファイルは残る。
- **F-14 OpenSpec は利用統計を送る。** fork 2.3.0 の `dist/cli/index.js` の `preAction` は通知済みの環境で `openspec list --json` でも統計を送り、`init` は初回通知と匿名 ID をグローバル `config.json` に書きこむ。無効化は子プロセスの環境変数 `OPENSPEC_TELEMETRY=0` でできる。
- **F-15 pi の RPC は session_start のあとに stdin を読む。** pinned artifact 1.8.0 の RPC ホストは UI 付きで `session_start` の完了を待ってから入力の読取を開始し、TUI の `ui.confirm` は `timeout` を指定しなければ自動では閉じない。`session_start` で無期限に待てば対話しない入口まで止まる。
- **F-16 起動役は先頭引数で分岐する。** `packages/spirits/bin/bootstrap.ts` の `planLauncherArgs` は先頭が `--version` / `--help`、次に `managed-pi`、次に `update`、それも外れれば host 起動で、`--` は解釈を止めて後段をホストへ渡す。既存の `openspec` はこの経路でホストへ渡る (Q-1 で予約する)。

## Goals / Non-Goals

**Goals:**

- OpenSpec が入っている環境では、どのディレクトリでも `/opsx-*` が打てる (project の生成物に依存しない)。
- OpenSpec が無い環境では、同意があったときだけ、検証済みのものを置いて導入する。
- `openspec/` が無いプロジェクトでは、初期化するかどうかを確認して、OK のときだけ実行する。
- 既存プロジェクトの `.pi/prompts/opsx-*` と `.pi/skills/openspec-*` をこの変更で減らさない。
- OpenSpec が無い・壊れている環境で、spirits のほかの機能が落ちない。

**Non-Goals:**

- OpenSpec の profile・グローバル設定を変えること。workflow の追加を spirits が代行すること。
- 各プロジェクトに `.pi/prompts/opsx-*.md` を置くこと (F-1・F-2)。
- `openspec init` を既存ルートで走らせること、`openspec update` を呼ぶこと。
- OpenSpec の機能を spirits 側に書き写すこと (手順の本文はスキル側が正)。
- 初期化のスコープを利用者に選ばせること。`openspec init` は `--scope global` に固定し、プロジェクト scope (`<project>/.agents/skills` など) は選べない (F-8 の置き場を 1 つに決めておかないと、同じ手順が場所ごとに並ぶ)。
- store の宣言・参照 (`--store`) の扱いをこの変更で広げること。

## Decisions

### Decision 1: 検出は `PATH` 上の `openspec --version` と版番号だけ (F-9)

`openspec --version` を実行して素の semver を読み、2.1.0 以上なら導入済みとする (`--scope` が無い版では初期化の手順が成り立たない)。パッケージ名 (`@ayumuwall/openspec` / `@fission-ai/openspec`)、`node_modules` の存在、`which` の結果だけでの判定は使わない。実行できない・読み取れない・期限を超える (定数は `verify/change-root.ts` が使う `OPENSPEC_CLI_TIMEOUT_MS` を同じ用途で流用する) は未導入とし、結果はプロセスに 1 回だけ覚えておき、繰り返さない。
**置き換えた案**: node_modules や設定ファイルの読み取りによる判別 (導入方法が複数あるので 1 箇所の情報がなく、F-10 の standalone では node_modules が見えない)。
**対価と撤回条件**: 実行・期限・1 回だけの評価をまとめた薄い関数が 1 つ増える。各呼び出し側で直接 `spawn` する案では同じ期限と回数の規則を 2 箇所に書くことになり、`ARCH-DUP` の群を増やす。呼び出し側が検出と初期化確認の 2 つのままで、注入点が test に要らなくなるまでは置いたままにする。

### Decision 2: `/opsx-*` は `resources_discover` の `promptPaths` で供給する

書き出し先は `<agentDir>/bundled-prompts/<集合の digest>/<名前>.md` で、`promptPaths` にはそのセッションで出すと決めた名前のファイルを 1 本ずつ渡す (ディレクトリそのものは渡さない)。`harness/bundled-skills/index.ts` の `registerBundledSkills` と同じ形ではあるが、同じ木は使わない (スキルは `SKILL.md` を置いたサブディレクトリの集合で、prompt template は素の `.md` の一覧であり、pi 側の読み込み規則も掃除規則も別々なので 1 つのディレクトリを共有しない)。

**置き場の識別子は「パスと最終出力バイト列の組」の digest。** 本文だけから作った digest では、本文が同じで説明 (`description`) だけが違う 2 プロジェクトが同じ `opsx-propose.md` に別の説明を書いてしまう。識別子は集合の各ファイルについて `<相対パス>\0<そのファイルに書くバイト列>` を作ってパスの辞書順に並べ、それを 1 本にして sha256 とる (順序を固定するので追加・削除・説明の変更が別の置き場になる)。このバイト列は pi に渡す frontmatter (`description`) を含む最終的な出力そのものなので、読み込む内容と置き場が必ず一致する。
**版ではなく本文の digest で分ける理由。** bundled-skills と違い、同梱プロンプトは出す名前の集合と写す本文がプロジェクトごとに変わる (インストールされている skill が違う — F-7・Decision 3)。版だけを名前した 1 つのディレクトリを全セッションで共有すると、別のプロジェクトが書いたファイルと同じ置き場になり、(a) そのセッションに無いはずの名前が読み込まれ、(b) Decision 3 の「対応スキルが無い名前は出さない」が効かなくなる。集合の digest を名前にしたディレクトリなら、同じ集合を書くセッションだけが行き先を共有する。
既存の bundled-skills の規律 (7 日の掃除、失敗時は何もしない) は specs/bundled-skills に同じ規則として起こす。
**対価と撤回条件**: 置き場が 1 つ増える (既存の bundled-skills と同じ規律をもう 1 箇所で適用する)。供給は既存 harness 層の中の `harness/openspec/supply.ts` に置き (`Decision 9`)、原子的な書き出しと古くなった置き場の掃除は `harness/bundled-skills/index.ts` の関数をそのまま呼ぶので、規則の写しは増えない。新しい層も新しい呼び出し鎖も足さない。pi が `promptPaths` を無視する版に変わったら供給自体が成り立たないので、そのときは `<agentDir>/prompts` 書き戻しか、project 側テンプレートの導入を扱う新しい change が要る。
**却下した案**: (a) `<agentDir>/prompts/` に書く → user scope なので project `.pi/prompts` に負けるうえ、利用者が編集する場所を製品が汚す。(b) プロジェクトの `.pi/prompts/` に書く → F-2・F-3 のとおり、OpenSpec の reconcile が未編集ファイルを消しにいく。しかも書き込み先がリポジトリになる。(c) 各プロジェクトで `openspec init --tools pi` を走らせる → F-1 で prompt template は増えない。

### Decision 3: 供給は名前ごとの判定で、欠けた分だけ出す

手順名と対応スキル名の 2 列の表は新設しない。正は既存の `STEP_DEFINITIONS` (`constants.ts`) で、12 の step が `starters: ["/opsx-*", "/skill:openspec-*"]` を既に持っている。供給はこの表から `/skill:` 付き starter を剥いて対応スキル名とし、step 名を prompt の名前 (`opsx-*`) に使う。表をもう 1 本持つと step starter と供給の対応が 2 箇所に増え、片方だけ直したときに見える不整合になる。
`resources_discover` の時点で `pi.getCommands()` を読み、source が `skill` の名前集合に無い手順は出さない (F-7 でコア 6 + router しかない環境ではコア分だけ出る)。また source が `prompt` の名前のうち、このセッションが書く置き場 (`<agentDir>/bundled-prompts/<識別子>/`) 以外が出したものが同名を持つ場合もその名前は出さない (F-4 の先勝ちで負けて衝突診断だけ増える状態を避ける)。
**却下した案**: 12 名前を常に供給する → skill が無い名前が並び、project 側が同名を持つ環境では衝突診断が出る。

### Decision 4: template の本文は対応スキル本文の写し + 引数欄

`resources_discover` の時点で該当 `SKILL.md` の本文 (frontmatter より後ろ) を frontmatter (`description`) とともに書き出し、既存の `.pi/prompts/opsx-*.md` と同じ形の引数欄を末尾に足す。Pi 1.8.0 の `expandPromptTemplate` は本文の引数記号を置換するだけで入力を追記しないため、引数欄が無いと `/opsx-propose add-example` の `add-example` がモデルに届かない (F-4・F-5)。spirits 側に本文の複製は持たず、説明は読み込んだものを使う (F-5: 本文に `/skill:` を書く道は展開されないので使えない)。
**却下した案**: spirits に手順文面を置く (同じ手順の正が 2 つ増えて食い違いの元になる)、`/skill:` への薄い参照 (F-5 で展開されない)、説明だけの stub (打っても何も始まらない)。

### Decision 5: 導入は `spirits openspec install`、同意だけインストール手順が取る

起動役に `openspec` の語を加え (**BREAKING**、Q-1 で採用)、F-10 に書いた `v2.4.1` の `openspec-linux-x64.tar.gz` を sha256 検証つきで `~/.spirits/bin/openspec` に置く。照合するのはダウンロードしたアーカイブのバイト列で、定数は完全 URL (`https://github.com/.../releases/download/v2.4.1/openspec-linux-x64.tar.gz`) とその asset の sha256 の 2 つ (F-10)。
`scripts/install.sh` は本体の配置が終わった所 (配置した経路と、版が同じで配置しないまま終わる経路の両方) に任意ステップとして置き、(a) `~/.spirits/bin/openspec` が無いこと、(b) 配置した起動役の `--help` が `openspec install` を示すこと、(c) `/dev/tty` が開けること、が揃ったときだけ `[y/N]` を出す。いずれかが欠ければ聞かない。同意が得られたらその起動役を呼ぶ。
**対価と撤回条件**: 先頭 `openspec` の予約で `spirits openspec …` をホストへ渡していた入力は `spirits -- openspec …` が必要になる (F-16)。受入条件は展開後の入力と exit code だけで、`--help` に 1 行増える。将来 `openspec` を透過する必要性が起きたら予約を外してサブコマンド名を変える (例: `spirits install-openspec`)。
**却下した案**: インストーラが直接ダウンロードする (検証と掃除の規則を shell に複製することになる)、`bun add -g` / `npm i -g` (Bun も Node も無い環境向けの配布が今回の目的)、OpenSpec を managed の一式に同梱する (host boundary、あちらは host 一式であって道具ではない)。

### Decision 6: プロジェクトの初期化確認は TUI の初回起動で 1 回、未初期化が明示されたときだけ

対話 TUI での起動時 (`session_start` reason startup) に限り、`openspec list --json` を読んで未初期化を見る (F-9)。`root` が非 null なら終わり、CLI が別の理由で失敗する場合や出力が読めない場合も終わる (判定不能では `init` を呼ばない)。`no_openspec_root` が明示されたときだけ `ctx.ui.confirm` で尋ね、文言にはスキルが `~/.agents/skills` に置かれて他のエージェント製品からも見えることを書く。確認と CLI 呼び出しには期限を持たせ、時間切れは同意なしとして記録する (F-15)。
**呼ぶ前に既存を守る条件をもう 1 度通す。** 同意から `init` の起動までのあいだに、(a) cwd の祖先に `openspec/` が無いこと、(b) プロジェクトに OpenSpec の fingerprints 生成物がないこと、(c) `~/.agents/skills` 側の既存スキルが消されうること (F-2・F-12) を見る。どれか 1 つでも確認できなければ実行せず、手動セットアップ (自分のプロンプトを持つ場所の選び方と `openspec init` の手実行) を案内する。
**呼び出しは `OPENSPEC_TELEMETRY=0` を渡す。** `spawn` の呼び出しごとに `env` を与え、親の環境と `~/.config/openspec/config.json` は触らない (F-14)。

**skill を飛ばされた場合も失敗として扱う (F-11)。** `installReleaseSkills` はスキップを失敗に積むので、`openspec init` が非ゼロで終わるとき・スキルを飛ばすメッセージを返すときは、それを init の失敗とする。OpenSpec のメッセージは既存の表示用処理 (`escapeTerminalControlChars`) で制御文字を防いで 1 回だけ通知し、再試行・`--force`・上書きはしない。F-13 のとおり非ゼロでも新しいスキルや記録が一部残るので、「何も作らない」とは書かない (既存のファイルは変更しない)。spirits 本体の起動は続ける。
**初期化成功の通知には `/reload` を添える。** F-6 の順では新規スキルはこの起動の供給に間に合わない。通知に profile の手順 (`openspec config profile`) と `/reload` の 1 行ずつを入れ、次の起動から供給される (R-10)。
**対価と撤回条件**: 判定に CLI を 1 回呼ぶ (F-9 で既にある呼び出し形を使い、自前の探索はしない)。`openspec/` を見せるための薄い探索を自分で書く案は、CLI の判定とずれたときに既存ルートを壊す側へ転ぶ。確認が必要なくなる (どのプロジェクトでも init が安全になる) まで自動確認は置いたままにする。
**却下した案**: 毎回聞く (起動のたびに会話を増やす)、インストール手順で聞く (その時点では cwd が決まっていない)、一切聞かない (Q3 の判断が反映できない)。

### Decision 7: 既存ルートには手を出さない (F-2・F-3)

`openspec/` がある (または祖先に持つ) プロジェクトでは `init` を実行しない。この変更は `openspec update` を呼ばず、project scope の生成物を書かない。既存の 1.x 生成物の扱い (残す・編集する・消す) は利用者の判断として触らない。既にルートを持つのにスキルが無い環境では、`~/.agents/skills/openspec-*` を自分で入れる手動セットアップを導入手順に書く (spirits が代わりに `init` を走らせることはしない)。

### Decision 8: profile と設定ファイルは読まない・書かない

設定も profile も読まない。供給は Decision 3 と同じく「pi に読み込まれたスキル」だけで決まるので、profile がコアの環境ではコア分だけ出る (F-7)。init 後の通知に `openspec config profile` の 1 行を添える。step starter 側は既存の規則のまま (`STEP_DEFINITIONS` の starters に `/opsx-*` と `/skill:openspec-*` が並んでおり、どちらもない環境ではその step は開かない)。

### Decision 9: 新しい置き場は作らず、既存 harness と update の処理を正にする

新規ファイルは `harness/openspec/` (供給・初期化確認) と `update/openspec-artifact.ts` (取得と検証) の 2 箇所に集める。既存の仕組みは写さず使う:

- 手順名と対応スキル名は Decision 3 のとおり `STEP_DEFINITIONS` から導出する。
- 7 日の掃除と「失敗時は何も供給しない」は `harness/bundled-skills/index.ts` の規則を呼ぶ (同じ規則をもう 1 箇所に書くと `ARCH-DUP` の群が増える)。
- 検証後の原子的な配置は `update/apply.ts` の形を使い、`managed-pi` の配置とは別ファイルにする (`bin` → `update` は許可済みの向き、`bin` → `harness` は不可)。
- 拒否記録 (`<agentDir>/openspec-bootstrap.json`) は薄い読み書きを harness に置く。先に先例のある `commands/role-approvals.ts` を呼べないのは `harness → commands` が許可表に無いからで、呼び出し側を変えるほうが新しい依存が増える (代わりに既存の JSON 読み書きの形をならう)。
**却下した案**: 検出・供給・確認を 3 モジュールの新ディレクトリに割る (役割の名前だけのために呼び出しの連鎖を増やす)。今回は呼び出し側が供給と初期化確認の 2 つなので、薄い関数で足りる。
**撤回条件**: 供給と確認以外の OpenSpec 処理が増えたり、注入点が 3 個以上になって 1 ファイルが長くなったら分割する。

### Decision 10: 無効化は `SPIRITS_OPENSPEC=0` を登録の入口で見る

検出・供給・初期化確認は全部セッション開始の登録で動くので、スイッチは登録する箇所 (既存の `loadConfig` が読んだ環境) で 1 度だけ見る。個々の handler にばらまくと、追加した handler がスイッチを読まないまま動く (既存の同梱スキルも同じ形の `SPIRITS_BUNDLED_SKILLS` を使う)。
**却下した案**: 検出だけ止める (確認の会話が残る)、場所ごとの環境変数 (`SPIRITS_OPENSPEC_PROMPT` など — 組み合わせが読めない)。撤回条件: 供給だけ止めて確認は残したい要求が出たら、入口ではなく handler で見る。

## Risks / Trade-offs

- **[Risk] OpenSpec のリリース側で skill 名・frontmatter・standalone の asset 名が変わると、供給と導入が黙って壊れる** → Mitigation: 名前対応と配布物の情報を定数 2 箇所に集約し、本文の写しと sha256 検証をテストでは fake (スキル一式と fetch) で固める。導入は checksum 不一致では配置しない。
- **[Risk] `~/.agents/skills` に置くと他のエージェント製品からも見える (意図しない共有)** → Mitigation: 確認文に明記して同意を取ってから書く。スコープは global 固定で、選ばせない (Non-Goals)。
- **[Risk] 未導入の判定で `openspec --version` を毎回走らせると起動が遅くなる** → Mitigation: 1 プロセス 1 回まで、期限付き、失敗時は未導入として供給を止めるだけ。
- **[Risk] `getCommands()` が skills を返さない順番にホストが変わると、供給が黙って 0 本になる (F-6 は pinned artifact で確認済みの順序)** → Mitigation: 「対応スキルが無い名前は出さない」をそのまま生かす (0 本でも他の機能は動く)。テストでは fake host の command 一覧を注入して押さえる。
- **[Trade-off] 同じ手順の入口が `/opsx-*` と `/skill:openspec-*` の 2 本並ぶ** → 片方が欠けた環境で他方が動くことが目的。同名が他スコープにある場合は出さない (Decision 3)。
- **[Risk] `session_start` で対話待ちをすると、RPC など応答を読まない入口が起動しなくなる (F-15)** → Mitigation: 確認は対話 TUI の初回起動に限定し、confirm と CLI 呼び出しに期限を持たせる。時間切れは同意なしとして記録し、セッションは続ける。
- **[Risk] `init` が既存のスキルと生成物を消しうる (F-2・F-12)** → Mitigation: 同意後・実行直前に既存を確認し、確認できなければ呼ばずに手動セットアップを案内する。自動では `--force` を付けない。
- **[Risk] OpenSpec の呼び出しが利用統計を送る (F-14)** → Mitigation: spirits が裏で起動するプロセスにだけ `OPENSPEC_TELEMETRY=0` を渡す (親の環境とユーザー設定は変えない)。
- **[Risk] インストーラが古い起動役に対して `openspec install` を呼ぶと、その入力がホストへ渡るかエラーになる (F-16)** → Mitigation: 配置した起動役の `--help` にサブコマンドが出ることを確認してから聞き、出なければ聞かない。

## Migration Plan

- **新規導入**: インストーラの実行 → 配置または既存維持 → 起動役がサブコマンドを持ち制御端末があれば確認 → 同意時は `spirits openspec install` → 起動時に検出して供給。`openspec/` が無いプロジェクトでは初回の TUI 起動で 1 度確認し、初期化したら `/reload` を案内する。
- **既存ユーザー**: 変更後はじめての起動から供給が始まる (prompt template を書き出すだけなので、プロジェクト側は変わらない)。この repo と同じように project scope がある場所では効果が出ない (先勝ち)。`~/.agents/skills` にスキルが無い場合は導入手順の手動セットアップを使う。
- **やめるとき**: `SPIRITS_OPENSPEC=0` で検出・供給・確認が止まる。削除は `--uninstall` の案内にあるコマンドで `~/.spirits/bin/openspec` を消し、共有スキル `~/.agents/skills/openspec-*` は他の製品も使うので消さない。
- **引数の移行 (BREAKING)**: これまで `spirits openspec …` でホストに渡していた入力は `spirits -- openspec …` に変える (Q-1・F-16)。
- **ロールバック**: 供給を止めても OpenSpec とプロジェクトは変わらない (`init` を同意なしに走らせていない限り、書き込みは spirits の領域のみ)。

## Open Questions

なし。決まっていない事項は無い (配布物の版・完全 URL・sha256 は F-10、discover 時点の `getCommands()` の見え方は F-6、skill を飛ばした init の扱いは Decision 6、初期化のスコープは Non-Goals)。

**確認済みと未確認の区別。** 上記の pi 側の事実は pinned artifact (F-4〜F-6)、OpenSpec 側はインストール済みの fork 2.3.0 で確認した。固定した `v2.4.1` の asset の実物も確認済みで、取得・照合・展開の結果は tasks §5.1 の記録にある (SHA 一致、`openspec` と `LICENSE`、`--version` は `2.4.1`)。未確認のまま残るのは下限版 2.1.0 の挙動と、`@fission-ai/openspec` 由来の CLI の挙動である。配置・検証失敗・供給の成功経路は既知 digest の local fixture で押さえる (tasks §5・§8)。
