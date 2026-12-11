## Deep Verification Report: fix-scope-detection-and-reap

- 検証対象: `dcd8f8a2d7d9f598e1ff95403094dba7dcc103fc`（基点 `main` / `origin/main` と HEAD は同一、未コミット差分あり）。追跡済み 3 ファイル、未追跡の変更成果物と `.spirits/settings.json` を確認した。成果物と既存レポートは編集していない。
- テストコマンド: 隔離 HOME、Bun 1.4.2 で `bash scripts/test-clean-env.sh`（check / test / install / tmux-verify）。個別の再実行と補足実測は下記。
- strict 検証: `openspec validate fix-scope-detection-and-reap --strict` は exit 0（`変更 'fix-scope-detection-and-reap' は有効です`）。
- 規約正本: `docs/architecture/convention-registry.md`（基点と同一、検査ファイルにも差分なし）。
- verify1 レポート: `openspec/changes/fix-scope-detection-and-reap/verify1.md`（Phase C で照合）。
- モード: 通常。作業ツリー指紋は検証前後とも `209ce2b197116e3f515a95e37979185353ed948303f80e487d971a98f3b322f0`。`suite-run.log` による補完なし。

### 判定
**FAIL / BLOCKED / UNVERIFIED** — アーカイブ不可。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | 初回: check 成功、Bun 1789 成功 / 62 失敗、installer 97 / 0、tmux 144 / 0（skip 0）。Bun 再実行でも失敗 |
| 規約検査 | 単独実行 83 成功 / 0 失敗。全体実行中の起動失敗は C-1 に保持 |
| 未検証 | 1 件（全 Bun テスト中、OS が起動を拒んだ子プロセスを必要とするケース群） |
| 要件 | 実装は差分の意図どおり 1 / 1。ただし本仕様との矛盾は S-1 |
| シナリオ | 実挙動 3 / 3（コードと補足実測）、自動回帰単体で GIVEN と THEN を全て識別 0 / 3（W-1） |
| spec 外の変更 | 挙動変化あり 1（未追跡のローカル設定が変更に含まれる場合、C-3）、なし 0 |
| 継ぎ目 | 追加 0、計画 0、対価未実現 0 |
| 重複 | テスト用の scope 判定規則 1 組（W-3） |
| タスク | チェック済み 6 / 6。1.1 の同期条件は未達（C-2） |

### 実行結果と挙動の照合

- 全スイート初回は exit 1。`GOMAXPROCS=4` を付けた `bash scripts/test-clean-env.sh test` も **1874 / 58、exit 1**。CPU affinity も 4 CPU に絞った全スイートは Bun **1870 / 57**、installer **97 / 0**、tmux **144 / 0**、末尾 `not ok - test`。この回は呼び出し側 REPL が SIGABRT で終了したため、終了コードではなく Bash の実行ログで確認した。失敗の全ケース名とエラーは実行ログ `/tmp/pi-bash-7b7af6eb4af7363e.log`、`/tmp/pi-bash-85aceab7329ae9fe.log`、`/tmp/pi-bash-3c0d186496aa020f.log` に残る。初回の内訳（`packages/spirits/test/<名前>.test.ts`）: `rlm-hostfn` 4、`tools` 13、`update-cleanup` 2、`managed-pi-compat-rpc` 3、`managed-pi-compat-tsrepl` 6、`architecture-conventions` 1、`architecture-conventions.fixtures` 1、`managed-pi-integration` 1、`guard-integration` 1、`child-entry` 28、`role-approvals` 2。再実行は同ログ末尾の全失敗一覧を参照。
- 必須規約は `GOMAXPROCS=4 bash scripts/test-clean-env.sh -- bun --cwd packages/spirits test test/architecture-conventions.test.ts test/architecture-conventions.fixtures.test.ts` で単独実測。層、未登録層、後段非依存、ホスト境界、dev 依存、解決、循環、重複の検査とフィクスチャで **83 / 0**。`bash -n` も両 tmux スクリプトで成功。規約正本も検査の許可表も弱体化していない。
- **scope なし**: tmux 3.6 を別ソケットで起動し、サーバにも到達不能なユーザバスと空の `XDG_RUNTIME_DIR` を指定。ペインは `run-….service` に留まり、記録の `SCOPE_UNIT=''`。TERM 後は 143、`STATUS=clean`、ペイン消滅、`systemctl … kill` 呼び出しなし。`scripts/tmux-verify.sh:304-328,389-404` の PID 開始時刻照合とセッション回収に対応する。実ホスト全体のマネージャ停止ではなく、tmux がペインを scope に移さないという GIVEN を隔離サーバで再現した。
- **scope あり・ランナー環境との食い違い**: マネージャに接続できる別ソケットの tmux サーバを先に起動し、ランナーだけ `systemd-run` が存在しない PATH と空の `XDG_RUNTIME_DIR` で起動。`tmux-spawn-….scope` と cgroup が記録され、TERM 時には `strace -f -e trace=execve` で `systemctl --user kill --signal=SIGKILL` に到達したことを確認。exit 143、`STATUS=clean`、ペイン消滅。`/tmp/spirits-deep-scope.20Zgz9/{scoped,unscoped}/trace` と各 `state/records/` に実測を残した。
- **`systemctl` 失敗時**: 全スイートの `systemctl-failure` で、実 scope に PID が残る事前条件、失敗 shim の呼び出し、exit 124、`procs-remain` / `scope-pane` なし、子とペインの消滅を確認。`scripts/tmux-verify.sh:285-297` の内容判定がファイルサイズに依存しない。scope 空/読取不可で終了する既知の制約は設計どおり。過去に記録された旧実装との差分実験は今回再実行していない。
- **設計・逆方向照合**: `scripts/tmux-verify.sh:574-601` は空欄の原子的記録 → FIFO open → `/proc` 一読 → scope 欄を原子的確定 → `go` と close 順（Decision 1、intent A-1/A-3）。`cmd_gate` と記録形式は変更なし。`recover` は記録をロードして経路を選び、実行中も回収時もペインの cgroup を再探索しない（Decision 2）。`go` が EPIPE なら PIPE trap と `||` で待機を飛ばし通常回収・分類に入る（Decision 3、コード追跡。EPIPE や開封待ち中の SIGKILL は今回追加の実測なし）。Decision 4 は内容判定と既存分類の維持、Decision 5 はテスト差分に対応するが C-2/W-1/W-2 が残る。文書 `docs/spirits-host-upgrade.md:411,716` は `tasks.md` の承認済み follow-up に対応し、A-1/A-4 の手順を反映。外部依存、CLI、ホストコード、設定キー、CI ゲートの変更なし。

### 継ぎ目一覧
なし。FIFO は既存の待ち合わせを再利用する。テストの内部ヘルパーと既存コマンドの失敗を作る shim は製品の境界・拡張点を増やさない。

### 指摘

#### CRITICAL
- **[C-1] 全 Bun テストが失敗**
  - 場所: `scripts/test-clean-env.sh:41`、`packages/spirits/test/architecture-conventions.test.ts:25`、`packages/spirits/test/managed-pi-compat-tsrepl.test.ts:36`。
  - 根拠: 初回 62 件、再実行 58 件、CPU 制限付き再実行 57 件。`newosproc`（errno 11）、`posix_spawn` の `EAGAIN`、HTTP クライアントのスレッド作成失敗が出ている。既存の失敗または実行環境に起因する可能性があり、この変更への因果は未確定。単独規約検査の成功で既に発生したスイート失敗は相殺しない。
  - 修正先: 検証環境（環境を整えても再現する場合は該当実装・テスト）。
  - 推奨: 子プロセスとスレッドを正常に起動できる隔離環境で全 clean-env スイートを再実行し、それでも残る失敗を切り分ける。対象外にする選択では全テスト失敗の機械的停止条件が残るため、判定は変わらない。
- **[C-2] 1 件目の記録でテストが先に進み、セッション ID 回収を強制するテストに競合が入った**
  - 場所: `scripts/tmux-verify.test.sh:174,225,773–776`、`scripts/tmux-verify.sh:574–599`、`openspec/changes/fix-scope-detection-and-reap/tasks.md:5`。
  - 根拠: 基点では `start_run` が見る最初の記録には確定済み scope が入っていた。現在は (1) 空欄の記録が見える → (2) `case_timeout_with_residue` が `force_session_path` で空欄にする → (3) ランナーが 2 件目を `mv` して実 scope で上書き → (4) `go` で setsid 子を起動、という順が可能。timeout 回収が scope へ行き、期待する escapee の残存を作れず、exit 1 ではなく 124 になる。`child.pid` の待機は強制書き換えの**後**。`case_keep_preexisting` と `case_pid_reuse_not_killed` の固定 sleep にも完了の保証はない。コードの順序から判明し、通常のスイート実行では再現しなかった。変更で加わった競合で、Decision 5 とチェック済みタスク 1.1 の同期条件に反する。
  - 修正先: テスト。
  - 推奨: `case_timeout_with_residue` は `escapee.pid` を確認してから書き換える。他の `force_session_path` 呼出箇所も検証コマンド側のマーカーを待ってから書き換え、待機失敗を明示する。対象外にすると、順序によって従来の経路検査が失敗するため、判定は変わらない。
- **[C-3] [要確認] 未追跡のプロジェクト設定が実装候補に混在**
  - 場所: `.spirits/settings.json:2`、`packages/spirits/src/commands/role-settings.ts:99–117`、`openspec/changes/fix-scope-detection-and-reap/intent.md:24`。
  - 根拠: モデル・思考レベル・ステップの役割を指定する設定は、承認時にルーティングに使われ、存在自体が診断画面に出る。A-1〜A-4 および成果物に対応せず、「他の層には触れない」に反する。未追跡のため、配布対象か個人設定かは未確認。作業ツリー全体を実装候補とする場合のみ本指摘を数える。
  - 修正先: 変更の取り込み範囲。
  - 推奨: このパスはステージせず、tmux の変更から分離する（削除は不要）。対象外にするとローカル設定だけが残り、C-3 は解消するが、C-1/C-2 が残るため総合判定は変わらない。
  - 要確認: 利用者がこの設定を別作業のローカル設定として扱い、今回の変更へ取り込まないこと。

#### WARNING
- **[W-1] 新しい回帰ケースは検出・回収シナリオを単独では識別しない**
  - 場所: `scripts/tmux-verify.test.sh:575–611,657–682`、`openspec/changes/fix-scope-detection-and-reap/specs/verification-harness/spec.md:14–27`。
  - 根拠: oracle ケースは `XDG_RUNTIME_DIR` だけ変え `systemd-run` 不在を作らない。また `tmux kill-session` 自体がペイン・子を終了できるので、exit 0 と PID 消滅ではランナーの回収経路を識別できない。別の timeout ケースは shim で scope 経路を実証するが、敵対的環境は引き継がず、scope が空の場合は shim 主張を skip する。補足実測では両経路を確認しており、挙動の欠落ではない。
  - 修正先: テスト。
  - 推奨: server を正常な環境で先に起動し、ランナーだけ `systemd-run` を含まない PATH と空の XDG で起動する正ケースを設ける。生きたペインから timeout/TERM で回収に入り、scope 経路のマーカーを主張する。負ケースも生きたペインから空の記録に基づく回収を確認する。対象外にすると完全な組合せの証拠は実機確認に限られ、総合判定は変わらない。
- **[W-2] [要確認] 遅着 scope を許す設計に対し、テストは別時点の完全一致を求める**
  - 場所: `scripts/tmux-verify.test.sh:587–602,651–656`、`openspec/changes/fix-scope-detection-and-reap/design.md:59–66`。
  - 根拠: ゲート直後は scope なし、テストが読む時点には scope ありなら、正しい空の記録が失敗になる。ガードなしで後読みする 2 ケースに当てはまる。確認した tmux 3.6 では遅着を観測していない。版番号だけで順序は断定しない。
  - 修正先: テスト。
  - 推奨: 厳密一致はゲート前に移動する構成と移動しない構成でのみ主張し、遅着を制御した別ケースで空の記録とセッション ID 回収を主張する。対象外にすると遅着を許容する構成での偽失敗の可能性が残り、総合判定は変わらない。
  - 要確認: ゲート観測後かつ oracle 読み前の移動を制御できる構成で実行する。
- **[W-3] 回帰テストが本体の scope 除外条件を複製**
  - 場所: `scripts/tmux-verify.test.sh:233–252`、`scripts/tmux-verify.sh:272–282,581–590`。
  - 根拠: cgroup の解析、scope 名候補、サーバ・ランナーの除外を本体と oracle で別々に持つ。例えば許容する scope の形式を変更すると、実観測した同じ scope を本体とテストが異なる候補に分類する。テストが本体そのものを呼ばず独立性を保つ点は有益。
  - 修正先: テスト。
  - 推奨: 正負それぞれの既知の fixture を用意し、観測パスと期待する経路を別々に主張する。本体のヘルパーはテストに共有しない。対象外にすると独立した oracle と判定ルールの二重保守が残り、総合判定は変わらない。

#### SPEC
- **[S-1] 同期後、同じ遅着 scope に対し回収契約が二通りになる**
  - 場所: `openspec/specs/verification-harness/spec.md:91–95`、`openspec/changes/fix-scope-detection-and-reap/specs/verification-harness/spec.md:8–12`、同変更 `design.md:59–64`。
  - 根拠: 本仕様は「ペインがペイン専用の systemd scope に属する場合」に scope 全体を回収すると規定する。差分の Decision 2 は、開封時に見えず回収時には属している scope も、空の記録のままセッション ID 回収に回す。同期対象は検出要件だけであり、回収要件自体に「記録により判定する」の限定が残らない。strict 成功ではこの意味のずれは検出されない。この変更が判定時点を変えるため、既存の不一致としては除外しない。
  - 修正先: 仕様。
  - 推奨: 検出差分に「『検証プロセスの回収』の分岐は起動時の実行記録を基準とする」と明記し、遅着ケースを追加するか、回収要件も差分で更新する。対象外にすると遅着を許す設計と同期後の回収要件が曖昧なままで、BLOCKED は解消しない。
- **[S-2] タスク 2.2 の sandbox 記録が置き換え前のテスト結果を現行の証拠として読める**
  - 場所: `openspec/changes/fix-scope-detection-and-reap/tasks.md:20–23`、`scripts/tmux-verify.test.sh:668–673`。
  - 根拠: タスク本文と現在のテストは、マネージャが無くても `kill-session` を送らず exit 124 を求める。直下の sandbox 記録は `kill-session` 後 exit 0 を実施済みの主張として列挙する。現行の scope 正の証拠は別行と今回の実行にあり、実装欠落ではない。
  - 修正先: タスク記録。
  - 推奨: 旧ケースの測定と明記し、現行版の scope なし・timeout ケースを実測した場合だけ別に追記する。対象外にすると旧測定が現行版の検証記録として誤読される。たとえこの記録を判定から外しても S-1 が残る。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 経過時間の測定が壁時計に依存する**（参考: WARNING / 置き理由: 次の候補）
  - 場所: `scripts/tmux-verify.test.sh:145,749–762`。
  - 理由: verify1 の負の経過時間は壁時計の変化と整合するが、今回の tmux スイートでは再現なし。基点から測定は同じで、時計変更への耐性は今回の intent の外。別変更で単調時計に置き換える。対象外にすると境界テストの不安定さは残るが、今回の判定は変わらない。

### 未検証の項目
- **[U-1] Bun 統合スイート内で OS に子の起動を拒まれたケース**
  - 理由: `managed-pi-compat-tsrepl` の fake-pi 起動、`child-entry` の Bun 子起動などが `EAGAIN`。失敗の件数には含めたが、子の挙動は実行されなかった。規約検査の起動拒否については単独の 83/0 で補えた。
  - 決着に必要なもの: 子プロセスを起動できる環境での全 clean-env suite、または対象ツリー指紋と一致する所定の `suite-run.log`。

### 意図からの照合
- 4 項目の本文は **21 行**（Anchor 4、やること・やらないこと 11、完了条件 5、未決事項 1。上限 60）。
- 二段記録、scope 検出、先行 systemctl と予備回収、回帰ケース、運用文書は A-1〜A-4 と承認済み follow-up に辿れる。TD の不備は C-2/W-1/W-2 のとおり。モデル設定は意図から辿れず、取り込み対象なら「他の層に触れない」に反する（C-3）。時計の一般的な安定化は次の候補。

### verify1 との突き合わせ
- 遅着 oracle の提案は W-2 として採用。具体的な観測時点が異なるため、単なるコメントの改善ではなくテスト条件の問題と判定した。壁時計の提案は再現なし・範囲外として X-1 に残した。
- verify1 は全 Bun スイートを走らせていないため C-1 を検出していない。C-2 と W-1 は、実行の完了と回収経路を別々に追うと現れる。特に `kill-session` 後の PID 消滅だけでは scope 経由を証明しないため、verify1 の「シナリオ 3/3 自動カバー」は採用しない。S-1/S-2 は本仕様への同期後と、過去の実行記録の条件まで比較して検出した。

### 次の手順
1. apply で C-2 を修正し、C-3 のファイルが今回の取り込み外であるか確認する。
2. S-1 の回収基準を同期される仕様に明記し、S-2 の測定記録を分離する。
3. 子プロセス生成が可能な環境で全スイートを実行し、今回のレポートを渡して再検証する。それまではアーカイブしない。