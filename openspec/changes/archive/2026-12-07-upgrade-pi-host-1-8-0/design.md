# Design

## Context

動機は `proposal.md` を参照する。ここでは方針を決める制約だけを置く。

- 固定値は 3 か所。検査時に効く型 pin (`packages/spirits/package.json` の devDependencies)、導入する実体の pin (`PINNED_PI` の版・artifact SHA256・overlay 版・overlay SHA256)、host 固有の形 (`src/managed-pi/host.ts` の `HostDescriptor`)。`docs/spirits-host-upgrade.md` が 3 か所を同じ版にそろえて実測で裏を取る契約で、前回の 1.6.0 bump で手順と記録の形は固まっている。
- agent dir を決めるのは現状 `src/env-defaults.ts` の `resolveAgentDir(env, home)` だけで、`SPIRITS_CODING_AGENT_DIR` が設定済みならその値、無ければ `~/.spirits/agent`。`computeEnvDefaults` は env が未設定のときだけ同じ値を立てる。既定経路 (`runDefaultManagedStartup`) はこの値を (1) 初回バックアップの対象と (2) 失敗時の案内に使い、利用者の引数はそのまま host へ渡す。同じ値は `spawnManagedSet` の `agentDir` 経由で `computeManagedEnv` にも渡っており、子プロセスの環境の agent dir は起動役が必ず立てている。
- 起動役が host へ渡す列は `bin/bootstrap.ts` の `hostArgs(argv)` で決まる。先頭の語が `--` なら 1 つだけ落として、他は一切触らない。つまり `spirits -- --agent-dir X` で host へは `-- --agent-dir X` ではなく `--agent-dir X` が届く (現行の `spirits -- --version` もこの規則)。host の解決規則を再現するのは、この**専用 Pi に渡す引数列**に対してでなければならない。
- 初回バックアップは `agent-backup.ts` が `realpath` (存在しなければ `resolve`) を記録キーにする一方、コピー元は渡された `options.agentDir` のまま ([`copyEntry`](../../../packages/spirits/src/managed-pi/agent-backup.ts))。選択先そのものが symlink だと、キーは実体なのに退避されるのはリンク 1 本になり、host が開く実体の中身が退避されない。
- 隔離経路の引数ガード `assertManagedLaunchArgs` は `GUARDED_OPTIONS` (`--session`、`--fork`、`--session-dir`、`--export`) を、`--` の前後を問わず forwarded args 全体から走査して拒否する。`--agent-dir` は一覧に入っていない。
- host 側の事実: `--agent-dir <dir>` は Pi 1.7.0 で追加され (`v1.6.0` の `src/cli/args.ts` に該当語 0 件、`v1.7.0` と `v1.8.0` に 2 件を実測)、`applyAgentDirArg` が「最後の語が勝ち」「`--` より後ろは読まない」「`expandTildePath` してから `resolve`」で `process.env[ENV_AGENT_DIR]` を**無条件に上書き**する。host の `ENV_AGENT_DIR` は overlay した app 名から決まるので `SPIRITS_CODING_AGENT_DIR` そのもの、つまり spirits が立てた既定値を上書きする。
- 初回バックアップの実行済み記録は `agent-backup.ts` が schemaVersion 2 で agent dir の entity path ごとに持ち、v1 の単一記録は移行する。したがって「別ディレクトリを指したら別の初回バックアップ」は実装済で、足りないのは agent dir の解決だけである。
- 版とともに変わる語彙が 2 か所に分かれている。host が自己的第一引数で dispatch する語 (`commandWords`) は `host.ts`、隔離経路が拒否する起動引数 (`GUARDED_OPTIONS`) は `agent-dir.ts`。`--agent-dir` の取りこぼしは、手順書の照合がコマンド語にしか無かったことと、この分かれ方が重なって起きた。2 つは決める相手が違う (host の dispatch と spirits 自身の隔離方針) ため、本変更は統合せず、照合手順が両方の名前を指す形で解消する (D4)。
- 検証基盤の制約: `scripts/self-update-smoke.sh` / `scripts/install.test.sh` / `scripts/tmux-verify.sh` の一部は検証用配信元に `python3 -m http.server` を使い、この変更を進めるセッションは python3 を実行できない (計画時点の前提。適用では利用者が明示許可して当セッションで実行した — D9)。tmux の検証 pane は kill せず、pane 内の終了コマンドで終わらせる (利用者の指示)。作業ツリーの `bun.lock` には本変更と無関係な宣言外 drift (`@aws-sdk/*`、`@smithy/*` の上げ) が在り、host pin (1.6.0) は動いていない。

## Goals / Non-Goals

**Goals:**

- 固定ホストを 1.8.0 にそろえ、手順書が要求する実測 (型検査 → 公式モードの互換性ランナー → tmux 対話確認 → コマンド語の照合) を、実行環境の前提を明示して通す。
- 保存先を変える host の起動引数に対して、既定経路は host と同じ解決規則で追従し、隔離経路は spawn 前に拒否する形にする。
- 本変更に限り、host の起動引数を前回の固定版 1.6.0 の実測値と突き合わせた判定表を手順書に残す (恒久の契約は追加しない — 利用者の判断 Q-3)。

**Non-Goals:**

- spirits のリリース発行と公開。
- 新 host API (`pi.appendUsage()`、MCP `2026-07-28`、decision model、llama.cpp の unloaded model 一覧) の採用と、role / `/clear` / `/model` の限定互換の解消。
- host の program resume (OSC 7577) の実装。復元コマンドが spirits の設定で戻せるかは観測と文書に留める。
- 互換性マトリクスへの新しい観測項目の追加と、観測のための新しい足場の追加。
- 推移依存を受けるための新しい層・interface・ラッパーの追加、および作業ツリーの `bun.lock` の宣言外 drift の取り込み。
- 隔離 agent dir の外を指す `--agent-dir` を受理する経路の追加。

## Decisions

### D1: 対象版を 1.8.0 に固定し、1.7.0 を踏まない

選択肢は (a) 1.6.0 → 1.8.0 の直接 bump、(b) 1.7.0 を挟む 2 段 bump。(a) を採る。(b) で増えるのは型検査・公式モード実測・tmux 実測・導入容量の実測が 1 セットで、1.7.0 の破壊的変更 (OSC 7577 の復元コマンドに起動フラグを再現する、`--agent-dir` の追加) は 1.8.0 にも残っているので、中間版を踏むことで減る検証が無い。(a) でも 1.7.0 由来の変更 (特に `--agent-dir`) は本変更の変更点として扱う。

apply 中またはレビュー後に新しい適格な stable が出ても本変更の対象は動かさず、その版は別の計画で選定し直す (`host-upgrade` の「ホスト版の候補選定」の scenario どおり)。

### D2: `--agent-dir` は managed-pi 層で host の解決規則を再現して読む

host の引数解釈は **`src/managed-pi/agent-dir-arg.ts` (新設)** に置き、`src/env-defaults.ts` の `resolveAgentDir` は拡張しない (利用者の判断 Q-4)。`shared` 層が host 由来の語彙を持つと、`shared` → `managed-pi` の逆向き依存を避けられないため、規約 (`ARCH-SPIRITS-LAYER`) とも衝突する。新しい関数は `managed-pi` 層からしか呼ばれず、既存の `resolveAgentDir` は env と home の既定値を返したまま据え置く。

規則は対象版の実測 (公式 npm `dist` の `cli/agent-dir-arg.js` と `utils/paths.js`) と同じにする: **専用 Pi に渡す引数列**を先頭から走査し、最初の `--` で止める (`--` 以降は prompt)、複数の指定は最後が勝つ、`~` と `~/...` を home に展開、`file://` を `fileURLToPath` と同じ形へ変換、相対は起動時の作業ディレクトリから `resolve`。値の境界は**直後の語**で決める。`--agent-dir` は直後の語を値として取るため、`--agent-dir --continue` は値あり (`<作業ディレクトリ>/--continue`) で、列の末尾にある `--agent-dir` と空値の `--agent-dir ""` だけが「値を伴わない」指定であり、これらは保存先を決めない。`--agent-dir=<dir>` は走査しない (読まない)。host も同じ規則であることを 1.8.0 実体 2 コマンドで実測した (`--agent-dir --continue` は exit 0 で `<作業ディレクトリ>/--continue` に `auth.json` と `models-store.json` を作り、`--agent-dir ""` は `Error: --agent-dir requires a directory` を stderr に出して exit 1 とどこ度も dir を作らない。`=` 形式は unknown option の診断になる)。実測は `evidence/host-1.8.0-agent-dir-value-boundary.txt`。spirits は host のエラー文を再現しない。環境変数の値も host の `getAgentDir()` と同じ展開 (`~`・`~/...`・`file://`) をする。host が読む変数名は `ENV_AGENT_DIR = ${APP_NAME}_CODING_AGENT_DIR` で、overlay した app 名から `SPIRITS_CODING_AGENT_DIR` になるため、展開が効くのはこの変数である (旧名 `PI_CODING_AGENT_DIR` は読まない規則は変えない)。host の実装を import はしない (host boundary は公開 export だけで、`applyAgentDirArg` は公開面の外)。

一致は照合テストと実測の 2 段で取る。test 側は入力の表を独立の期待値として持ち (`test/managed-pi-agent-dir-arg.test.ts`)、実測側は同じ入力の表を対象版の公式配布物で host 実行ファイルに渡して settings / sessions が書かれるディレクトリを取り、期待値の出典として test に写す (タスク 2.1 と 5.2)。

**撤回条件:** 照合テストが対象版の実測と 1 件でも食い違い、その差分を spirits 側で再現できない場合、または host が flag を将来なくした場合、解決関数は削除し、既定経路は flag を読まない (その場合はバックアップ対象が host とずれ得ることを手順書と `docs/spirits-default-launch.md` に既知の制約として書く)。

代替案は 4 つ。(a) `resolveAgentDir` に argv を渡す共有 resolver 拡張。引数解釈が shared 層へ漏れ、語彙の渡し方の決断 (Q-5 の `HostDescriptor`) と二重の依存方向を作るため採らない (利用者の判断 Q-4)。(b) `--agent-dir` を既定経路でも拒否する。host の正規の機能を spirits が奪うことになり、「既定経路は host の引数を通す」契約に反する。(c) host が解決したあとでバックアップする方法。spirits は host を spawn せずに保存先を決める現行契約 (拒否時は spawn も作成もしない) を壊す。(d) 環境変数だけを正として flag を無視し続ける。バックアップの実行済み記録が agent dir ごとのため、「バックアップを取らないまま実データを host に触らせる」状態が残る。

### D3: 引数は書き換えず、読んだ値は保存先の決定にだけ使う

起動役は `--agent-dir` とその値をそのまま host に渡し、読み取った値を (1) 初回バックアップの対象と (2) 失敗時の案内の agent dir にだけ使う。子プロセスへ渡す値は分ける: `runDefaultManagedStartup` は**現行どおりの env / home 由来の値**を `spawnManagedSet` の `agentDir` に渡して `computeManagedEnv` (`environment.ts`) に子の初期環境を作らせ、flag から解決した値は別の値として持ってバックアップと案内にだけ使い、子プロセスの環境に先行注入しない。現行は `default-route.ts` の 1 つの値が spawn と env とバックアップのすべてに渡っているので、**この 2 つの値に分離することがタスク 2.2 の本体**である (R-11。分離しないと (iv) の test が書けず、先行注入が実装任せになる) (host が同じ flag を必ず読むため注入値は効かず、host が将来 flag の扱いを変えたときに spirits の注入値と host の値が食い違う余地だけを増やす)。3 つの事実を別の用例で検証する: 引数の透過、バックアップ元が実体であること、失敗案内に出る dir (タスク 2.2)。起動役自身の区切りも test に固定する: `planLauncherArgs(["--", "--agent-dir", X])` は先頭の `--` だけを除いて host に渡るので解決値は X、`planLauncherArgs(["--", "--", "--agent-dir", X])` は host に届いた列の最初の `--` で走査が止まるので既定、`spirits -- --version` は現行どおり host へ渡す (タスク 2.1(10)(11) と 2.2)。

これにより `managed-pi` の「既定経路の引数透過」は変更しない。あの要件は「引数を `--` なしでそのまま受け付け、専用 Pi へ渡す」で書き換えないことを既に定め、拒否してはならない語の一覧も「を含む」で開いている。書き換え禁止と透過の事実は `test/managed-pi-default-route.test.ts` の用例 (task 2.2) と host の `--help` 照合の記録 (task 6.2) で担保し、仕様側はその要件に触らない (要件文の長さではなく、新しい振る舞いが増えないことを根拠にする)。

バックアップ元は解決した dir の**実体** (`realpath`、存在しなければ `resolve`) にする。実行済み記録のキーが既に実体なので、コピー元を同じ実体にそろえないと、選択先が symlink のときにリンク 1 本だけ退避して host が開く中身を退避しない。配下の symlink は既存どおりリンクとして保存する (退避先が参照先の内容まで duplicated にならないこと、リンクとその参照先が表示されることは既存の要件どおり)。値を伴わない `--agent-dir` のように保存先が決まらない起動では、バックアップも実行済み記録も増やさない。一方 `--agent-dir=<dir>` は「指定が無い起動」と同じなので、既定 dir に対する通常の初回退避が起きる (退避が増えないのは host も spirits も走査を止める値なしの指定だけ、という区別にしないと、実測で誤った期待を持ってしまう)。

代替案は 2 つ。(a) 解決した値を env にも注入する方法。挙動は同じで、不一致の余地だけを増やす。(b) symlink は拒否する方法。host が受理する入力を spirits だけが拒否ることになり、既定経路の透過契約に反する。

### D4: 隔離経路は `--agent-dir` を無条件に拒否し、一覧は `agent-dir.ts` に据え置く

隔離経路は `--agent-dir` を spawn 前に拒否する。`--agent-dir` に隔離 agent dir 自身を指定した形も拒否する。環境変数 (`SPIRITS_CODING_AGENT_DIR`) は隔離 agent dir と一致すれば受理する (`managed-pi` の「隔離保存先の明示指定」) が、flag を受理するには拒否 path の中で host と同じ展開・絶対化を再実装する必要があり、それだけ回避の表面を増やす。flag を省略すれば同じ保存先になるので、非対称は許容する。

一覧の置き場所は変えない (利用者の判断 Q-5): `GUARDED_OPTIONS` は `agent-dir.ts` に残し、`--agent-dir` と代替案内を 1 項目足すだけにする。`HostDescriptor.guardedLaunchOptions` は作らない。根拠は、隔離経路の拒否方針が host の版ではなく **spirits 側の隔離方針**で決まる点にある。現在の `HostDescriptor` は公式 Pi 1 種類で、host ごとに拒否語と案内文を変える需要は観測していない。`assertManagedLaunchArgs` の signature も変えないため、既存の呼び出し側 (`launchManagedPi`) と既存ケースは追従だけで済む。走査の規則 (専用 Pi に渡す引数列全体、`--` の前後を問わない、`=` 形式も拒否) は変えない。`--` より後ろの prompt 内に同じ語が在れば拒否される過剰拒否は既存の `--session-dir` などと同じ挙動として手順書と文書に記録する。

手順書側の照合は「語表が 1 か所」を指す代わりに、**2 つの名前 (`commandWords` と `GUARDED_OPTIONS`) を名指しで点検する**形にする (D5、タスク 6.1・6.2)。

代替案は一覧を `HostDescriptor.guardedLaunchOptions` へ移す方法。版依存の語彙が 1 ファイルに集まり手順書が一指しになる利点はあるが、host が 1 種類しかない状態で host ごとに供給する形を作ると、使われない継ぎ目を保守し続けることになる。実際に 2 種類目の host が現れて拒否方針が分かれたとき、案内文ごと移す別の判断として残す。

### D5: 手順書には 7b と同じ段に「起動引数の照合」の節を置き、基準は 1.6.0 の記録にする

手順書 7b (コマンド語の照合) に、host の `--help` の**起動引数**の一覧を写す節を置き、保存先・identity・起動役が先に分類する語に関わる引数を選んで、判定表 (引数 / host の help 表記 / 起動役の agent dir 解決への影響 / 引数ガード (`GUARDED_OPTIONS`) への影響 / コマンド語 (`commandWords`) への影響 / 変更要否と実測) にする。変更要否 0 件の引数も理由を残す。

照合の基準は**新版の一覧を写すことではなく、前回の固定版 1.6.0 の手順書の実測値との差分**にする。差分を (a) 追加 (1.8.0 に在って 1.6.0 の記録に無い)、(b) 削除、(c) 表記・意味の変更に分けて並べ、判定を 2 つ分ける:

- **照合漏れ**: (a) または (c) の語が判定表に一行も無い。新版の一覧の件数と表の行数を突き合わせて検査する。
- **反映漏れ**: 変更要否が「要」なのに、解決規則・`GUARDED_OPTIONS`・`commandWords` のいずれも変わっていない。

**再ビルドと実測は変更した箇所だけ**が対象: 語表または解決規則を変えた場合は起動役を再ビルドし (タスク 5.1 からやり直し)、その引数を付けた `spirits` 起動と host 実行ファイルへの起動の両方を測る。何も変えていない場合に全語を測り直さない (今回の `--agent-dir` は変更因此、透過と拒否の実測は必須のまま)。差分の基準が要る理由は、新版の一覧を写すだけでは「1.6.0 から増えた語を見逃した」ことと「表に載せたのに実装を変え忘れた」ことが検出できないため。

本変更はこの節を**手順書の実測記録としてだけ**置き、`host-upgrade` 仕様へは追加しない (利用者の判断 Q-3)。恒久化しないことで失われるもの (次の bump が同じ照合を必ずやるとは限らないこと) は手順書の節に明記し、次回の判断材料として残す。

代替案は 2 つ。(a) 照合を `host-upgrade` の恒久要件に追加する方法。手順書の実測契約を仕様へ移すことになり、判定表の形式まで固定して次回以降の自由度を落とすため、本変更では採らない。(b) 照合結果を起動役の語彙として常時持たせる方法 (`--agent-dir` の値を読むだけなら host の options 表は不要)。使われない表を置いて保守させ続けるより、手順書の実測記録にとどめる方が安い。

### D6: overlay 版は `1.8.0-spirits.1`、overlay SHA256 は照合済み配布物から実測する

overlay に書くのは identity (`piConfig.name = spirits` と configDir) だけで、host の版文字列が載る。手順書 4b の順序 (公式 tarball の取得と `SHA256SUMS` 照合 → 展開 → `overlay.ts` の実関数で overlay `package.json` の本文を生成 → その本文の SHA256 を実測 → `PINNED_PI` と manifest へ書く) を踏襲し、identity が変わらない限り `n` は上げない。生成前の推定値を書かないことは前回の bump で実測済みの失敗 (`writeOverlayPackage` の期待値照合で落ちる) に基づく。

代替案は 2 つ。(a) `1.8.0-spirits.2` のように `n` を上げる方法。identity が変わっていないのに廃止済みの set を増やし、対応表の実体と違う版を宣言するため採らない。(b) 前回の overlay SHA256 を流用する方法。host の `package.json` が動くと overlay の本文も動くため、生成物の実体と一致しない値を pin することになる。

### D7: 本変更は承認済み基点からの専用 git worktree で行い、作業ツリーの drift には触れない

作業ツリーの `bun.lock` には本変更と無関係な宣言外 drift (`@aws-sdk/*`、`@smithy/*` の上げ) が在り、`git checkout -- bun.lock` で戻す操作は他のセッションの作業を壊すため行わない。部分 stage も lockfile の構造上、解決の整合を取れないため採らない。そこで本変更の実装・install・ビルド・測定は、**利用者に承認もらった基点 commit から作る専用 worktree** で行う (利用者の判断 Q-6、タスク 0.1・0.2):

1. 基点 SHA を承認もらい、`git worktree add --detach <dir> <SHA>` で作る。worktree は基点で clean なので、そこで出る `git diff -- bun.lock` の移動は本変更だけになる。
2. `bun install --frozen-lockfile --ignore-scripts` で hydrate し、devDependencies の更新も `bun install --save-exact --ignore-scripts` で worktree 内だけに行う。親の `node_modules` への symlink で借りない (解決の証拠を worktree 内にとる)。
3. 正式測定も worktree を使うが、**実装に使った worktree そのものは使わない** (dist 生成物で untracked が出る)。承認済み commit から別の detached worktree を作って実行し、`targetCommit` と `runnerProvenance.commit` が同じ SHA で clean であることを取る (タスク 10.3)。

代替案は 2 つ。(a) drift を本変更で取り込む方法。host pin の門 (`scripts/check-lockfile-commit.mjs`) の報告に本変更と無関係な移動が混ざり、bump の撤回時に host pin ごと巻き戻せなくなる。(b) 作業ツリーで `git checkout -- bun.lock` して drift を落とす方法。他のセッションの変更を壊すため、**退避なしには**行わない。

**drift の処分は本変更では行わない (fix-verify-load-sync の d-verify1 W-1)。** 「触れない」は取り込まないという意味であり、復元も処分の決定でもない。発生源が特定できないまま作業ツリーに居続ける状態は、本変更の完了後も別の判断として残る (tasks の Workflow follow-up に退避 patch と処分の方針を書いた)。実測での例外が 1 件ある: `feat/upgrade-pi-host-1-8-0` を `main` へ fast-forward 統合する際、`bun.lock` が dirty であることを理由に git が統合を拒否したため、**drift を patch に保存した上で** `git checkout -- bun.lock` を実行し、基点どおりの `bun.lock` に戻してから統合した (利用者の承認による。`node_modules` は触っていないので既存の解決はそのまま)。退避なしで同じ操作をしないという元の判断は変わらない。

### D8: 互換性マトリクスに新しい観測を増やさず、既存の観測は型と tmux で担保する

`--agent-dir` は RPC 経路から駆動する目的ではないので `managed-pi-compatibility` の観測にしない (追加しない)。1.7.0 / 1.8.0 の UI 側の変更も、RPC から観測できる形がないため tmux 検証の確認項目として手順書に落とし込む。実測するのは シフト文字入力と Shift+Backspace / Shift+Delete の修正 (#12727) と、初期値の入力欄がカーソル手前に入力される不具合の修正 (#12676。修正**前**の挙動なら後退) で、terminal 消失時の後始末と exit 129 (#12317) は pane を正常終了で終えるため本変更では観測できない非該当として記録する。TODO の折りたたみキー `ctrl+alt+p` は CSI-u で届くため、`extended-keys on` / `extended-keys-format csi-u` を隔離設定に書いた pane で実測する。

tmux 検証の契約自体も本変更で直す (R-5)。`host-upgrade` の「tmux 検証」の本体は「ポートを予約して `run` と `check` の両方に渡す」と要求していたが、`scripts/tmux-verify.sh` の `cmd_check` は `--session <name>` しか受け取らず、検査するポートは `run --port` がセッション記録へ保存した値から読む。実装できない要求だったので本体を実装契約どおりに直し、同じ隔離 tmux サーバーと状態置き場を runner・pane 操作・回収確認で使うことと `run` の実終了コードの証拠は、新設の「tmux 検証の隔離と証拠」へ分ける (タスク 5.3・5.9)。既存の 4 つの scenario はそのまま保ち、ポートに関する 1 行だけ実装に合わせる。

host の意味論の変化で既存観測が意味を失ったとき、fixture のデータを直すことは観測の追加・足場の追加に数えない (判定関数は変えない)。修正は意味論の変化を示す記録 (host の版と実測差分) に基づく場合に限り、期待結果への一致を目的とした改変は含まない。1.8.0 の `getProviderAuthStatus` が「保存済みの鍵は provider の解決を経なければ `configured` にしない」へ変わった件 (上流 #12164) がこれで、`scripts/managed-pi-compat/fixtures/redacted-agent/models.json` に `compat-redacted` の provider 定義を足して既存観測 `auth read compatibility` を回復した (タスク 4.2・4.4。`classifyAuthRead` は未変更)。以後の fixture データ修正にも、この種の意味論変化の記録への参照を要求する。

利用者に効く session の書き込み先も実測項目に加える (R-14)。`agent-session-runtime.js` は 1.6.0 で `SessionManager.open(sessionPath, undefined, …)` と渡していた session dir を、1.8.0 では `getCustomSessionDir()` に変えて置き換え後も引き回す。したがって「rlm が `inMemory` なので無影響」でまとめると利用者に効く変更を落ちる。操作・期待値・証拠を割り当てた実測をタスク 5.10 に置く (別 run。`host-upgrade` の「tmux 検証」が起動引数を変える観測を別 run に要求する)。非該当として残すのは **互換性ランナーの RPC 経路から観測できない**範囲だけである。

代替案は probe extension で component を叩く方法 (前回 D4 で足場の追加として却下)。

### D9: python3 と network を要求する検証は結果の受領まで合格にしない

`scripts/self-update-smoke.sh` (検証用配信元に `python3 -m http.server`) と `scripts/test-clean-env.sh` が呼ぶ install / tmux-verify suite は、それらを実行できる環境で走らせ、終了コード 0 と実行環境の記録を受け取って初めて合格とする。受け取れない間は未実行として列挙し、成功に数えない。tmux の検証は pane を kill せず、pane 内で `/quit` (効かなければ `C-d`) で終えて runner の回収を待つ (前回の 1.6.0 bump で実測済みの手順)。

**適用時の帰結**: 利用者が AGENTS.md の python3 禁止を明示的に上書きしたため、`install` / `tmux-verify` suite と `self-update-smoke.sh` は外部受領ではなく当セッションで実行した。規則は「実行できる環境で走らせ終了コード 0 と実行環境の記録を取る」なので、実行側が当セッションでも外部でも満たす。実測はタスク 7.1 と 8.2 の記録 (install 97 passed / 0 failed、tmux-verify 125 passed / 0 failed、smoke 終了コード 0、`suite-run.log`)。

検査は当セッションで実行できる範囲と外部受領が必要な範囲を分ける (タスク 8.2): `bun run check` と `cd packages/spirits && bun test` は python3 を必要としないので実行する。`test-clean-env.sh` の suite は `check` / `test` を当セッションで、python3 を使う `install` / `tmux-verify` を外部受領に分ける (`tmux-verify.test.sh` は隔離した `TMUX_TMPDIR` で自前のサーバーを立て、後始末でそのサーバーだけを `tmux kill-server` する。実 HOME の tmux サーバーには触れないことを確認して依頼する)。もう一つの外部受領である `self-update-smoke.sh` は、成果物である host 版の実出力を自前の一時領域に書いて終了時に削除するため (`$WORK_DIR` を `rm -rf`)、終了コード 0 の受領に加えて、自己更新後の `spirits managed-pi -- --version` の `1.8.0` を**別の隔離 HOME で別に取る** (smoke の出力に依存しない)。

代替案は 2 つ。(a) 実行できない suite をスキップして完了扱いにする方法。install の経路と tmux runner の後始末が未検証のまま完了になる。(b) python3 の代わりに別の静的な検査で代替する方法。検証用配信元への HTTP と自己更新の実経路を再現できないため、合格の根拠にならない。

### D9-1: 合格の根拠にする実測は、対象変更ディレクトリ内のファイルに置いてから記録する

fix-verify-load-sync の深い検証 (d-verify1) で、完走していない suite の証拠が無いために archive 判定を先に進められなかったこと (U-1) と、画面採取とログが `/tmp` だけだったために後から生観測を確認し直せなかったこと (G-1) が同時に出た。本変更では証拠の置き場所を決め打ちにして、記録の信頼をファイルの実在に裏付けさせる:

| 証拠 | 置き場所 |
| --- | --- |
| 公式モードの結果 JSON | `evidence/primary-result.json` (一次) と `evidence/final-result.json` (正式) |
| tmux `run` の実終了コード | `evidence/tmux/<session>.exit` (`run` ログの `run-exit=` 行を実行直後に書き写す。無い run は証拠に数えない) |
| suite 実行 | `suite-run.log` (**計測が読む面**の作業ツリー指紋・そのツリーの絶対パスと HEAD・実行コマンドと `env -i` の作り・suite ごとの件数・全体の終了コード。実行前と判定直前の指紋が一致すること) |

suite 実行の指紋は、suite が実際に読む面に限って取る。列挙は `packages/`、`scripts/`、`docs/architecture/convention-registry.md`、`package.json`、`bun.lock`、`biome.json`、`tsconfig.json`、`tsconfig.base.json`、`tsconfig.scripts.json`、`bunfig.toml` と、その範囲の untracked。docs の本文・README・`openspec/` は suite の入力ではない (それらを参照する箇所は経路文字列としてアサートに使うだけで実ファイルを読まないことを `rg` で確認した。唯一の例外が規約正本で、`test/architecture-conventions*.test.ts` と `test/architecture/scan.ts` が実ファイルを読む)。手順 8 のあとの 9 (文書) と 10 (正式結果の JSON) がツリーを動かすため、ツリー全体を指紋に含めると実行時の値は検証時に再現できず、規則が自己失効する。加えてログへ**そのツリーの絶対パスと HEAD** を書く (`bun.lock` の移動や worktree が複数在る局面で、どちらのツリーの値かを後から判別できるようにする)。

`/tmp` のログと画面採取は再測定が必要になる一時物であり、それしか残っていない実行は合格に数えない。検証レポート自体の保存 (`verify<N>.md` / `d-verify<N>.md`) は `verification-report-saving` の契約に任せ、ここではその**外の生証拠**に範囲を広げる。恒久の仕様にはしない (手順書の実測契約であり、Q-3 と同じ理由で `host-upgrade` へは移さない)。

代替案は、結果の要点だけを手順書と tasks の行に写し、生ファイルは `/tmp` のままに置く方法。前回 (1.6.0) の bump もそれで通ったが、fix-verify-load-sync の d-verify1 の G-1 / U-1 が実証したとおり、後日検証のたびに再測定を要求することになる。

## Risks / Trade-offs

- [Risk] 1.8.0 の公開型が spirits の使用箇所で変わり `tsc` が落ちる → Mitigation: 手順 3 で固定値を触る前に型だけ通す。assertion を緩めず `unknown` に潰さず、通せなければ中止して devDependencies を 1.6.0 に戻す。
- [Risk] `--agent-dir` の解釈が host とずれる (`~` 展開、`file://` 変換、相対の基準、最後の指定、`--` の扱い、`--agent-dir=x` の形) → Mitigation: 解決規則は `test/managed-pi-agent-dir-arg.test.ts` の表 (独立の期待値) と `test/managed-pi-default-route.test.ts` のケースに固定し、同じ表を対象版の公式配布物で host 実行ファイルに渡して settings / sessions が書かれるディレクトリを実測する (タスク 5.2)。`--agent-dir=/tmp/x` の形は host が読まない (host は `arg === "--agent-dir"` の形だけを読む) ため、spirits も読まないことを用例に残す。表が実測と 1 件でも合わない場合の撤回条件は D2。
- [Risk] 隔離経路の過剰拒否 (`--` より後ろの prompt 内の `--agent-dir` を拒否する) → Mitigation: 既存の `--session-dir` などと同じ規則を保つと明記し、手順書と `docs/spirits-managed-pi.md` に過剰拒否として記録する。回避策 (`--` を使わない) は表示される案内に含めない (既存の案内文と同じ粒度に保つ)。
- [Risk] 1.7.0 の diagnostics 変更 (#12523) で RPC 経路に警告行が増え、互換性ランナーの観測が動く → Mitigation: 一次実測で警告行の有無を確認し、spirits の fixture の `models.json` が不正なら fixture を直す。製品の失敗と混同しないため、結果 JSON の該当項目の detail に根拠を残す。
- [Risk] CSI-u / `modifyOtherKeys` の修正で spirits の折りたたみキーや一覧操作の見え方が変わる → Mitigation: tmux 検証で `ctrl+alt+p` の集約と展開、`/spirits-role` の一覧の追従、`/spirits-clear` の境界を実測し、前回記録と食い違えば手順書の実測として書く。
- [Risk] host が印字する program resume コマンドが spirits の設定を外して復元する → Mitigation: 1.7.0 以降は非既定の agent dir を復元引数に含める (`interactive-mode.js` の `getResumeArgs` が `usesDefaultAgentDir()` が偽のとき `--agent-dir` を足す) ため、既定経路の既定 dir では引数自体が不要。残る穴は spirits の bundle 引数 (`-e <bundle>`) と隔離経路の復元で、OSC 7577 の有無・終了時に印字される案内文・復元されるかは別々の観測として手順書に記録する (タスク 5.7)。実装対応は本変更の目的にせず Open Question に残す。
- [Risk] `pi-ai` が連れてくる `@google/genai` 3.6.1 と AWS SDK 群で導入後の容量と導入時間が動く → Mitigation: 隔離 HOME の製品インストールで実測し (測定範囲と単位を前回と同じ範囲で) README 4 言語版と手順書の記録へ反映し、前回値との差分を報告する。**採用の条件にはしない** (利用者の判断 Q-1)。容量を門にしたい場合は、実測値を報告したうえで別の判断として行う。
- [Risk] `GUARDED_OPTIONS` への追加が既存の拒否表の挙動を壊す (`=` 形式の判定、既存 4 語の案内文) → Mitigation: `assertManagedLaunchArgs` の signature・走査規則・既存の案内文は変えず、`test/managed-pi-agent-dir.test.ts` の既存ケースをそのまま通す (追加は新しい項目 1 件と `--agent-dir` の用例のみ)。
- [Risk] 選択した agent dir が symlink のとき、実体を退避しないまま記録だけ残す (現行の実装はキーが実体、コピー元が解決前の path) → Mitigation: コピーするルートを記録キーと同じ実体にそろえ (`realpath`、存在しなければ `resolve`)、`test/managed-pi-agent-backup.test.ts` にリンク先の選定の用例と、同じ実体を指す別の指定で 2 回目がスキップされることを追加する。配下の symlink は従来どおりリンク保存で、退避先が参照先の内容まで duplicated にならないことを既存ケースで確認する。
- [Risk] tmux 検証で runner と後続の操作コマンドが別のサーバーを見る (`$TMUX` が残ったシェルから走らせると隔離サーバーに届かない、`SPIRITS_VERIFY_STATE_DIR` を取り違えると `check` が別の実行記録を見る) → Mitigation: runner は `env -i` で `$TMUX` を消して `TMUX_TMPDIR` と `SPIRITS_VERIFY_STATE_DIR` を隔離先に立て、後続の `tmux` 操作はすべて `-S <iso>/tmux/tmux-$(id -u)/default`、`check` は同じ `SPIRITS_VERIFY_STATE_DIR` で実行する (タスク 5.3・5.9)。
- [Risk] 専用 worktree の hydrate とビルドに時間がかかり、解決の証拠が worktree の中にしか残らない → Mitigation: worktree のパス・基点 SHA・install のオプション・`bun --version` を手順書の記録に書き、後から同じ手順で作れることを残す。実装に使った worktree をそのまま正式測定に回さない (dist で untracked が出る)。
- [Risk] python3 / network を要求する検証をスキップしたまま完了扱いにする → Mitigation: D9。未実行の列挙と結果の受領を完了条件にする。
- [Risk] `--session-dir` を使った起動で、セッション置き換え後の書き込み先が 1.6.0 から変わり、利用者の session が想定と違う dir に増える (逆に 1.6.0 の挙動に頼っていた導線が壊れる) → Mitigation: タスク 5.10 で置き換え前後の書き込み先と既定 dir の増加 0 件を実測し、1.6.0 の記録との差分を手順書に残す。製品の動作を変える判断は実測後に別途行う (本変更では pin と引数対応のみ)。

## Migration Plan

1. 作業場所: 利用者に承認もらった基点 commit から専用 worktree を作り、以下をすべてその worktree で行う (D7、タスク 0.1)。現在の作業ツリーの `bun.lock` drift には触れない。
2. 手順書の順序: 1 (対象版の選定と pin の install・型検査) → 4 / 4b (公式配布物の照合と `PINNED_PI`) → 5 (bundle と manifest) → 6 (公式モード一次) → 7 / 7b / 7c (tmux、コマンド語と起動引数の照合、自己更新) → 8 (`bun run check`、`bun test`、`test-clean-env.sh`) → 9 (文書の記録値。正式結果の JSON パスはまだ書けないので、一次結果と「正式測定待ち」を残す) → 10 (承認済み commit からの正式再測定と、手順書の実測の記録への正式結果の追記)。いずれかで失敗したら中止し、ピンをコミットしない。手順 6 の一次実測は実装 worktree の dirty なツリーで走るので `runnerProvenance.clean` は偽になり、`--commit` には `HEAD` ではなく `git rev-parse HEAD` の SHA を渡す (タスク 4.2)。手順 9 の正本と baseline の更新は、手順 2 のファイル新設と同じ変更で済ませる (タスク 2.1 と 9.6。手順 8 の `bun test` を赤にしないため)。
3. `--agent-dir` 対応 (managed-pi 層の解決関数、`GUARDED_OPTIONS` への追加、バックアップ元の実体化) は手順 3 の型検査と同じ worktree で通し、手順 6 と 7 の実測を新しい起動役と bundle の上で取る (pin だけ先に上げて引数対応を後回しにした状態を実測しない)。
4. コミットと正式測定の順序: コミット前に揃えるのは一次結果までで、手順書の記録には一次結果の JSON パスと**正式測定待ち**である旨を並べる。そこから利用者にコミットを依頼して SHA を取り、**その SHA から別の detached worktree を作って** bundle と起動役を再生成し、公式モードランナーを `--commit <SHA>` で回す。結果の来歴は `targetCommit` (測られた bundle) と `runnerProvenance.commit` (測った実行側の HEAD) の**両方**がその SHA で、`runnerProvenance.clean` が真であることを取る (タスク 10.1〜10.3)。`bun.lock` を含むコミットには利用者が依頼したそのコミットでだけ `PI_ALLOW_LOCKFILE_CHANGE=1` を付ける。
5. Rollback は直前の spirits リリースの実行ファイルと managed 一式を同じリリースから取得し、SHA256 検証が通るまで配置せず、検証済みの manifest / bundle を `SPIRITS_MANAGED_PI_MANIFEST_URL` に明示して導入し、起動役の版と一式が指す host 版の両方を確認する。`~/.spirits/agent` も `managed-pi/agent` も消えない (`host-upgrade` の「旧版への戻し方」)。

## 確定した判断 (2026-12-07 のレビューに対する利用者の判断)

- **Q-1:** 導入後の容量と導入時間は前回と同じ測定範囲で記録・報告するが、採用の条件にしない (2 割超で pin を戻す、という撤回条件は削った)。
- **Q-2:** 探索時の推奨文の原文を `intent.md` の依頼の原文に引用し、出典 (セッションファイルのパスと日時) を添えた。
- **Q-3:** `host-upgrade` への恒久要件「ホストの起動引数の照合」は追加しない。本変更の照合と手順書の記録にとどめ、基準は 1.6.0 の実測値との差分にする。
- **Q-4:** host の `--agent-dir` 解釈は `managed-pi` 層に置き、`env-defaults.ts` の `resolveAgentDir` は拡張しない。Pi と同じ入力で同じ結果になる照合テストを残す。
- **Q-5:** `HostDescriptor` への移設は行わない。`GUARDED_OPTIONS` に `--agent-dir` を追記するだけにする。
- **Q-6:** 承認済み基点からの専用 git worktree で lockfile 更新と正式測定を行う。現在の作業ツリーの既存差分には触れない。
- **Q-7:** 検証用の spirits 版番号は `0.0.0-verify` に確定した (タスク 4.1・5.1・5.3。发行物と衝突せず、手順書の記録が前回と同じ形に揃う)。

## Open Questions

- terminal が program resume (OSC 7577) を復元に使うとき、1.7.0 以降は非既定の agent dir が復元引数に含まれる (`getResumeArgs` が `usesDefaultAgentDir()` が偽のとき `--agent-dir` を足す) が、spirits の bundle 引数 (`-e <bundle>`) が再現されるか、隔離経路の設定で復元できるかは未実測。案内文にするか、端末側のオプトインなので触らないままとするかの境目。
- `--agent-dir` と `SPIRITS_CODING_AGENT_DIR` が同時に立ったときの競合を、host と同じ「flag 優先」で黙って受け付けるか、利用者に警告を出すか。
- 上流の `openrouter-images` → `openrouter-chat-images` の api 改名のように利用者環境の `models.json` に触れる変更を、spirits 側の起動時案内として出すか (host 側で読み替えられる範囲が実測できない)。

