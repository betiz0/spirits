# managed-pi 隔離経路

公式 Pi の固定成果物と事前 bundle した spirits 拡張を 1 組として導入し、起動する仕組みが managed である。**既定の起動経路は managed** で、`spirits` を打つと agent dir を従来と同じ規則で選んでから専用 Pi が起動する。既定経路・バックアップ・前のリリースへの戻し方・修復は [spirits-default-launch.md](spirits-default-launch.md) を参照。ホストの版更新と Rollback は [spirits-host-upgrade.md](spirits-host-upgrade.md)。

`spirits managed-pi` はその中でも**隔離経路**である。保存先を `<managed root>/agent`(既定は `~/.spirits/managed-pi/agent`)に固定し、既存の `~/.spirits/agent` を読み書きしない。既存 agent dir との一致・包含、symlink、managed root 外への解決、`--session` / `--fork` / `--session-dir` / `--export` / `--agent-dir` を起動前に拒否するガードもここだけに効く。既定経路はこれらの拒否を受けけない(既定経路の目的は `~/.spirits/agent` を使うことだから)。隔離経路を残す理由は、互換性ランナーとテストが実データに触れずに専用 Pi を駆動できる足場が必要だからである。`~/.spirits/bin` の契約は変更しない。

## コマンド

```sh
spirits managed-pi install [--version <pi-version>]
spirits managed-pi update
spirits managed-pi repair
spirits managed-pi -- [pi の引数...]
spirits managed-pi help
```

- `install`: **起動役バイナリの版と同じリリース**（`spirits-v<version>`）の manifest を取得し、記録された Pi artifact、拡張 bundle、同梱 Bun、アセットを取得・検証して `~/.spirits/managed-pi/releases/<set-id>/` に配置する。最新リリースは既定にしない。`SPIRITS_MANAGED_PI_MANIFEST_URL` を設定したときはその URL の manifest を使う（fixture・ミラー用の差し替え）。成功時だけ `current` を切り替える。
- `update`: 同じ規則で manifest を取得し直し、同じ検証付き導入を行う。完了するまで `current` は旧 set を指す。
- `repair`: 導入済み set の `manifest.json`（導入時に取得元 URL を絶対 URL へ解決して保存してある）を使って同じ組を再導入する。bundle や同梱 Bun (`<set>/bun`) の欠落や破損から復旧する。リリースの解決はしない。旧形式 set の `manifest.json` には Bun が無いので、repair は Bun を取得しない。Bootstrap ヘルパからも同じ repair を呼び、余分な引数を付けない明示的な `spirits managed-pi repair` だけが対象になる。通常起動が破損を自動 repair することはない。
- 引数なしまたは `--` 以降: 管理された Pi を絶対パスで起動する。PATH 上の `pi` や既定の compiled spirits へ fallback しない。起動前に隔離 agent dir を確定し、既存 agent dir には触れない。
- `help`: この経路の wrapper help を表示する。Pi の help は `spirits managed-pi --help` または `spirits managed-pi -- --help` で起動する。

未導入、破損、checksum 不一致、非対応プラットフォームでは理由と `spirits managed-pi install` を表示して非ゼロで終了する。隔離 agent dir のパス検査または起動引数の拒否でも非ゼロで終了し、通常経路へは fallback しない。

Bootstrap ヘルパの内部操作は、起動役 JS や Pi を起動せず、欠落・旧 id・旧形式だけを動作中のリリースから導入して検証する。同じ id の現行形式が検証を通らない場合は自動置換せず refusal を返す。現行形式の `<set>/bun` / 空設定の改変はネットワークや helper 取得を使わずローカルで拒否し、その他の破損は起動役 JS の既存検証で Pi を拒否する。preparation と repair は agent dir の backup や isolated agent dir の作成を行わない。

シェル入口と `install.sh` は、同じリリースの Bootstrap ヘルパを一時ディレクトリへ取得し、`.sha256` を照合してから実行する。取得対象は欠落・旧形式の preparation と、余分な引数を付けない明示的な `spirits managed-pi repair` に限定する。update の拒否形と `--` 透過形式では自己更新・repair 用の helper を取得せず（欠落 set の preparation 自体は既定の規則に従う）、`PI_OFFLINE` の self-update 拒否は helper 取得・Release 解決・ダウンロードより前に行い、無 set でも要求 0 件にする。現行形式の runtime 改変は、ネットワークや helper 取得を使わず拒否する。

## 対応表 (manifest)

manifest は release 資産 `spirits-managed-pi-manifest.json` として配布し、次の項目を持つ。

- `schemaVersion`: 形式版。現在は `1`。
- `setId`: release set の識別子。`releases/<set-id>/` の名前になる。npm 版 Pi の set は `pi-npm-<pi-version>` (例: `pi-npm-1.12.0`) で、公式コンパイル済みバイナリを Pi として使っていた set (`pi-<pi-version>`) とは別の値になる。
- `platform`: 対応プラットフォーム。現在は `linux-x64` のみ。
- `pi.version`: 専用 Pi の版。
- `pi.artifact.url` / `pi.artifact.sha256`: 専用 Pi の npm 依存ツリーの tarball (`pi-node-modules.tar.gz`) の取得元と SHA256。リリース工程が Pi 公式インストーラの版ごとの `package.json` と `package-lock.json` から `npm ci --ignore-scripts --omit=dev --include=optional` で組み立て、tarball のルートは `pi/` (`pi/package.json`、`pi/pi`、`pi/node_modules/`) である。url は絶対 URL または manifest URL からの相対（リリース資産名のみ）。相対で配布するのが実際のリリースの形であり、導入時には `releases/<set-id>/manifest.json` へ**絶対 URL へ解決したうえで保存**する。`repair` は保存済み manifest だけを見るため、この解決が無いと相対 URL の set を復旧できない。
- `extension.version`: spirits 拡張 bundle の版。
- `extension.artifact.url` / `extension.artifact.sha256`: bundle の取得元と SHA256。
- `bun.version`: 一式に同梱する Bun の版。起動役が `PINNED_PI` (Pi の版と同じ場所) に持つ固定値で、manifest 生成と検証が同じ値を読む。
- `bun.artifact.url` / `bun.artifact.sha256`: Bun の npm tarball (`@oven/bun-linux-x64`) を spirits のリリース資産 `bun.tgz` として配ったものの取得元と SHA256。導入と repair は npm registry を要求しない。展開して `package/bin/bun` を `<set>/bun` に置く。
- `overlay.version` / `overlay.sha256`: 生成する overlay `package.json` の版と SHA256。
- `assets`: 追加アセットの `name`、`url`、`sha256`。

現在の対応 set は Pi npm 版 `@earendil-works/pi-coding-agent` `1.12.0`、Linux x64、set id `pi-npm-1.12.0` である (検証用ビルド `0.9.15-verify` の実測: `pi-node-modules.tar.gz` 26,887,932 バイト、SHA256 `f26b19f37144b68d07688756d361b20aaadc39663a0b1d8ac825fdca26ae2163`、overlay `1.12.0-spirits.1` / SHA256 `9723562331b8ebdb0bac21e5bd5e07bb204e80f19538ad280756f4db1d5f1127`)。Pi の tarball (`pi-node-modules.tar.gz`) と overlay の SHA256 はリリースビルドが計算して manifest に記録する値で、ソースの固定値ではない。同梱 Bun は `1.5.0` で、リリース資産 `bun.tgz` の SHA256 は `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` (`@oven/bun-linux-x64-1.5.0.tgz` そのもの)。直前の set は公式コンパイル済みバイナリ (`pi-linux-x64.tar.gz`) を Pi として使っていた。manifest を更新するときは `scripts/build-managed-pi-inputs.ts` で Pi の npm tarball・同梱 Bun tarball・bundle・manifest を同時に生成し、Checksum を release 資産へ添付する。`spirits-v*` の既定配布物 (`spirits-linux-x64`) とは別の資産である。リリースには旧版の自己更新との互換用に `dark.json` / `light.json` と `.sha256` も添付するが、現行の install.sh・自己更新・起動役はそれらを取得しない (実測: インストーラはテーマを要求しない)。

## 配置とロールバック

```text
~/.spirits/managed-pi/
  releases/<set-id>/
    pi/package.json          # npm package の package.json (overlay の当て先)
    pi/pi                    # npm エントリーポイント (dist/bundle/cli.js) のコピー
    pi/node_modules/         # npm 依存ツリー (Pi 本体は pi/node_modules/@earendil-works/pi-coding-agent)
    pi.tar.gz                # 取得した Pi tarball (set 内に残る。起動時の検証は読まない)
    bun                      # 同梱 Bun 実行ファイル (Pi 本体と tsrepl の子が動くランタイム)
    bunfig.toml              # 空の設定ファイル (起動時に --config で渡す)
    bun.tgz                  # 取得した Bun tarball (set 内に残る。起動時の検証は読まない)
    spirits-extension.js
    manifest.json
    installed.json
  current -> releases/<set-id>
  agent/            # 実験専用の隔離 agent dir (0700)
    sessions/
```

導入と更新は同じ managed root 内の `.spirits-tmp-<pid>` で行い、全 checksum の検証後に `releases/` へ移す。`current` は symlink の rename で切り替える。失敗時は一時ディレクトリだけを削除し、旧 set を起動可能なまま残す。

導入は `<set>/bun` の展開済み実行ファイルの digest を `installed.json` の `bunSha256` に、`<set>/bunfig.toml` の digest を `bunfigSha256` に記録し、起動時の検証はネットワークを使わずそれらの値と照合する。digest が欠落・改変された set は Pi を起動せず、`spirits managed-pi repair` を示して非ゼロで終了する。

`bunSha256` または `bunfigSha256` を記録しない旧形式の set (npm 版 Pi より前の起動役が導入した set) は Bun の検証対象外なので起動せず、`spirits managed-pi update` を含む明示更新の案内を示して非ゼロで終了する。コンパイル済み起動役の既定経路と隔離経路は、そのような set を未導入として現行バイナリのリリースから manifest を取り直して再導入してから起動する (set id が一致する場合も、記録が無いことで区別する)。スクリプト形では、検証済みの Bootstrap ヘルパが同じ preparation を実行してから起動役 JS と Pi を起動する。未コンパイル実行は取得せず、導入方法を示して非ゼロで終了する。

隔離 agent dir を作成するのは Pi 起動経路だけである。`install`、`update`、`repair`、Bootstrap の preparation / repair、wrapper の `help` は既存 agent dir と隔離 agent dir のどちらを作成・変更しない。これら release 操作は `releases/` と `current` だけを扱う。

安全な実験開始は `SPIRITS_CODING_AGENT_DIR` を未設定のまま `spirits managed-pi install` を実行し、続けて `spirits managed-pi` を起動する。リセットは実験経路を終了してから `~/.spirits/managed-pi/agent` を削除する(managed root 全体を削除してもよい)。どちらでも `~/.spirits/agent` は削除されない。ロールバックは実験経路を終了して `~/.spirits/managed-pi` を削除すること。既定の `spirits` とそのデータはそのまま残る。`install` と `update` は `~/.spirits/bin` と `~/.spirits/agent` を置換しない。

## 隔離 agent dir と起動前ガード

実験期間中、managed 経路の保存先は `<managed root>/agent`(既定は `~/.spirits/managed-pi/agent`)に固定する。既存の `~/.spirits/agent` は読み書きせず、通常の `spirits` 経路だけがそれを使う。自動コピー・移行・同期・バックアップ・削除は行わず、force や警告承認でこの判定を解除する機構もない。

Pi を spawn する前に次を拒否し、理由・固定の隔離 agent dir・拒否した値または引数・既存 agent dir を変更していない旨・安全な開始手順・fallback しない旨を表示して非ゼロで終了する。拒否時に隔離 agent dir は作成しないし、通常経路へ fallback もしない。

| 拒否 | 表示する理由 |
|---|---|
| 隔離 agent dir が既存 agent dir と一致、または一方が他方を包含 | `existing agent directory containment` |
| 隔離 agent dir の経路に symlink が含まれる | `symlink in the managed agent path` |
| 解決結果が managed root の外へ出る | `outside the managed root` |
| 隔離 agent dir がディレクトリ以外の実体として存在する | `not a directory` |
| 既存の隔離 agent dir が現在のユーザー所有でない(プラットフォームが所有権を公開する場合) | `owned by another user` |
| `SPIRITS_CODING_AGENT_DIR` が固定の隔離 agent dir と異なる(相対パス・`~` 指定・managed root 外を含む) | `explicit agent directory is not the managed agent directory` |
| 既存データや外部 session、隔離 agent dir の外の設定・認証を指せる引数 | `unsupported managed-pi argument` と引数名 |

明示指定は受理しない。`SPIRITS_CODING_AGENT_DIR` は正規化とパス安全性の検査の後、固定の隔離 agent dir と実体パスが一致する場合だけ受け付ける。wrapper が通常経路向けに注入する既定値は明示指定ではない。この区別のため、wrapper は `applyEnvDefaults()` より前に環境の独立コピーを取得し、managed コマンドへはそのコピーだけを渡す(通常経路は既定適用後の `process.env` を使う)。

拒否する引数は `--session`、`--fork`、`--session-dir`、`--export`、`--agent-dir`。これらは既存 session や隔離領域外の保存先を指せる。`--agent-dir` は Pi 1.7.0 以降が読み、`SPIRITS_CODING_AGENT_DIR` を**上書きして**適用する。受理すると隔離 agent dir の外の設定・認証・session を使ってしまうため、固定の隔離 agent dir 自身を指定する形でも拒否する。環境変数の明示指定は上の表のとおり実体が一致すれば受理するので、flag だけが受理されないという非対称を残す (flag を省略すれば同じ保存先になる)。`--continue`、`--resume`、`--session-id`、`--no-session` は固定した隔離 session dir の範囲に収まるため許可する。引数の書き換えはしない。

走査は**専用 Pi に渡す引数列全体**で、`--` の前後を問わない。だから `spirits managed-pi -- --agent-dir /tmp/agent` も、`--` より後ろの prompt の中にこれらの語が現れることも拒否する。既存の `--session-dir` などと同じ過剰拒否であり、`=` 形式 (`--agent-dir=/tmp/agent`) も同じ規則で拒否する。

このガードは起動前のパス検査であり、OS レベルのサンドボックスではない。検査後のファイルシステム変化、`bash` / `read` / `write` / `edit`・拡張機能・`@file`・絶対パスによる任意のファイルアクセスは制限しない。保護の対象は agent dir と session dir の選択に限る。

## identity と保存先

overlay `package.json` は npm package の `name` と `version` を保ち、`piConfig` を次のようにする。

```json
{ "piConfig": { "configDir": ".pi", "name": "spirits" } }
```

wrapper は起動前に次を設定する。値は解決済みの隔離 agent dir から計算し、呼び出し側の agent dir 指定は読まない。

- `SPIRITS_CODING_AGENT_DIR`: `<managed root>/agent` に固定する。
- `SPIRITS_CODING_AGENT_SESSION_DIR`: `<managed root>/agent/sessions` に固定する。
- `PI_CODING_AGENT_DIR` と `PI_CODING_AGENT_SESSION_DIR`: 子プロセス環境から除去する。
- `PI_APP_NAME` と `PI_CONFIG_DIR`: 立てない。公式 Pi は identity を実行ファイル隣の `package.json` の `piConfig` から決める (`APP_NAME = piConfigName || "pi"`) で、これらの環境変数自体を読まない。よって identity は overlay `package.json` のみに一本化し、旧版のインストールが残す変数は除去する (立てても効かず、存在すれば存在するほど「効くノブがある」と誤解させる)。
- `PI_PACKAGE_DIR`: 管理された Pi の package root (`<set>/pi/node_modules/@earendil-works/pi-coding-agent`) に固定する。
- `PI_SKIP_VERSION_CHECK=1`: 常に固定する(呼び出し側の値は上書きし、通常起動と同じ扱い)。
- `PI_TELEMETRY=0`: 未設定時だけ既定する。明示された値は保持する。
- `SPIRITS_TSREPL_CELL_BUN`: `installed.json` に `bunSha256` を記録する set では `<set>/bun` に固定する。managed 経路の tsrepl の子プロセスはこの実行ファイルで起動する(子の起動引数 `--no-env-file run -` と標準入力で本体を渡す仕組みは変えない)。`bunSha256` を記録しない旧形式 set は起動しないため、その set の子も起動しない。
- API キー、proxy、provider 設定など保存先以外の変数は保持する。

session dir を環境で固定するのは、継承値やプロジェクトの `settings.sessionDir` が隔離領域外へ保存先を切り替えられないようにするためである。起動は `<managed root>/current` の同梱 Bun で npm エントリーポイント (`pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`) を明示して行い、`--no-env-file` と、set に置いた空の `bunfig.toml` を指す `--config=<set>/bunfig.toml` を付ける。これは利用者のプロジェクトの `.env` と `bunfig.toml` が Pi のプロセスに効かないようにするためで、Pi をコンパイル済みバイナリとして起動していた頃と同じ挙動である。stdio と終了コードを引き継ぐ。

## 設定の永続書き込み

Pi の拡張 API は settings を読むが返さないため、`/spirits-role` の永続化は Pi が書くファイルそのものへ寄せる。書き方は Pi の `FileSettingsStorage.withLock` と同じ手順に一致させる (`core/settings-manager.ts`)。

- 既定の書き込み先はプロジェクトの `<cwd>/.spirits/settings.json`（cwd 基準。Git ルートも親も探さない）。`global` の先頭語（または一覧の `save to` 行）を選んだときだけ Pi の global settings (`<agent dir>/settings.json`) を書く。Pi の project file (`.pi/settings.json`) は trust 判定を伴うので書かないし、`models.*` の読み取り経路にも入れない。
- プロジェクトの書き込み先は、解決済みパス（リンク経由を含む）がセッションの作業ディレクトリの外を指るとき書き込まず理由を伝える。プロジェクト保存と `unset` は他スコープのファイルを変更してはならない。
- `proper-lockfile` の `lockSync(path, { realpath: false })` を取り、`ELOCKED` を再試行する。
- 取得後にファイルを読み、**変更するフィールドだけ**をマージして書き、解く。未知のキーは現内容からのマージで残る (`models.strong` と `models.role` が Pi のキーと同じ object に並べる)。`models.normal`、`models.thinking.<role>`、`models.steps.<name>.<item>` も同じ object の中の spirits のキーで、`unset` はそのキーだけを削除する。
- 階層のキーは path で書く (`models` → `thinking` → `normal` など)。中間の object が無いときは作り、既にあるものは置き換えない。`models.steps` は兄弟のステップ名を消さない。
- `withFileMutationQueue` は使わない。これは 1 プロセス内の直列化であり、競合する書き手は別のプロセス (別の spirits 実行ファイルや同じ agent dir を使う別の managed Pi) なので、効くのは file lock だけである。
- 書いてから `ctx.reload()` を呼ぶ。reload はその拡張 runtime を置き換えるので、コマンドの `pi` ハンドルと context は reload 後に触らない。

Pi 本体が読むのは `~/.spirits/agent/settings.json` (managed では隔離 agent dir) で、`enabledModels` など spirits が知らないキーは Pi の editor 側が保持する。spirits 側は `models.normal` / `models.strong` / `models.role` / `models.thinking.normal` / `models.thinking.strong` / `models.steps.<name>.role` / `models.steps.<name>.thinking` を、旧版と同じキー名で **2 ファイル**（ユーザーの global settings と、承認済みのときのプロジェクトの `.spirits/settings.json`）から項目単位で重ねて読む。承認済みのプロジェクトの項目 → ユーザーの項目 → 未設定の順で、プロジェクトの値が読めない項目は未設定としてユーザーの値に寄せ、診断はスコープ付きで別途報告する。`.pi/settings.json` の `models.*` は信頼済みでも読まない（自動移行も削除もしない）。Pi 自身のキー（`defaultProvider` / `defaultModel`、compaction）は従来どおり `pi.getSettings()` から読む。`defaultThinkingLevel` はこの中に無い。spirits はこのキーを読まず、pi の `/thinking` が書き、pi がそこからセッションの thinking level を決める。spirits の thinking の解決順は `models.steps.<name>.thinking` → `models.thinking.<role>` → そのセッションの選択であり、既定のキーそのものは引かない。

### プロジェクト設定の承認と失効

プロジェクトの `.spirits/settings.json` は、内容が承認されたときだけ解決に参加する。承認の機会は対話 TUI の 2 つだけ: `/spirits-role` の一覧を閉じること（見ただけでも、編集を伴ってもよく、追加確認は無く、失敗した編集は承認される内容に含まれない）と、`/model` などによる利用者の明示的な操作で `spirits/auto` を選ぶこと（`source` が `set` / `cycle` の `model_select`。`restore`・復帰・分岐移動・起動時のモデル復元・RPC / print では承認しない。同じモデルの再選択はホストがイベントを出さないため承認の機会ではない）。

承認は `<agent dir>/role-approvals.json`（`trust.json` と同じ場所・同じロック規律）に、正規化した cwd をキーにプロジェクト設定ファイルの内容の sha256（ファイル不在は不在を示すセンチネル）として保存する。承認は再起動をまたいで引き継がれるが、ファイルの内容が変われば失効する。失効を観測したときは承認記録を上書きするため、失効のあと元の内容へ戻っても再承認が要る（書式だけの編集も内容の変更であり、再承認になる）。プロジェクト設定ファイルを読めないとき・承認記録を読めないときは未承認とし（fail closed）、解決に使わない。承認記録の書き込みが失敗したときは未承認として伝える。`status` と一覧は承認済み / 未承認 / 失効を別々に示す。

## 已知の制約

- **role badge の位置**: role 表示は `ui.setStatus()` の拡張 status line に出る。旧版の footer 右側・モデル名の隣の badge とは別の場所であり、あれと同じ配置・同じ永続化ではない。badge は**次のリクエストが走るロール**の射影で、リクエストの履歴ではない。key を 2 つ使い、`spirits` がロール・thinking の語、`spirits-model` が実際に応答する物理モデルを出す。語彙は `[normal]` / `[strong]`（レベルが解決できると `[strong high]`）、`[off]`（物理モデル選択中）、`[!]`（振り分けが有効なのに何も解決できない）で、モデルは provider を除いた ID を 24 文字（超過は 23 文字 + `…`）。off と無解決のときモデル行は空にする。描くのは session 開始（`startup` / `reload` / `resume` / `fork` / `continue` / `new`）・入力を受信したとき・run が settled したとき・分岐間を移動したとき・role をロックしたとき・`/spirits-clear`・ホストの `model_select` と `thinking_level_select`。reload で置き換わった runtime でも前の role が表示され続ける。
- **物理モデル選択中のステップ開始は確認する**: ロールを期待するステップを、物理モデルを選ぶセッションで始めるときは確認を出す（`ui.select` に 10 秒の timeout）。時間切れと続行は入力を流し、中止と `Esc` は入力を止めて `handled` を返し、ステップは入力前の状態に戻る（記録もそこへ追記する）。対話 TUI で `source` が `interactive` の入力だけ、およびホストが対話の user input としてマークした入力だけを対象にし、拡張が送った入力は確認しない。`ui.select` が使えない・失敗する場合は待たずに流す。
- **一覧と model selector の選択範囲**: `enabledModels`（または `--models`）でセッションをモデル一覧に限定すると、host の model selector はその一覧の内側だけで開く。`spirits/auto` を選び直すには selector の選択対象を切り替える操作か `/scoped-models` が必要で、スコープはその場合の事実として出る（`/model` と `/scoped-models` はいずれも対話モード専用の操作で、RPC は `set_model` の型付きコマンドになる）。操作を名指すのは `ctx.mode === "tui"` のときだけで、非対話には設定ファイルの編集を含めて何も名指さない。 selector の中での切り替えはキーではなく操作として名指す（その割り当ては host が自分の hint に出すもので、こちらが写せばBinding の移動で古くなる）。手順を出す前には振り分け用モデルがそのセッションのカタログに在るかを見る：`spirits/auto` は拡張が登録する virtual モデルなので、登録が失敗したセッションには selector が選べる対象が無く、操作の代わりに「振り分け用モデルが利用できない」ことを理由として出す。 spirits の一覧（`SettingsList`）の model 行の候補は、このスコープが設定されていればその範囲に含まれる利用できる物理モデルだけを出す。host の model selector が既定で開くものと同じスコープを、利用できる物理モデルに適用した集合であり、selector と同一の集合ではない（selector はスコープ内の virtual モデルも選択対象に残し、一覧は振り分け用と virtual のモデルを出さない）。表示を絞ったときだけ候補に 1 項目増え、それを選ぶと一覧を閉じずに利用できる全候補へ切り替わる。切り替えは一覧の内側の操作で設定を書かず、書き込みそのものはスコープで制限されないから、`spirits-role <role> model <provider/id>` で書けるモデルが一覧から届かないことはない。
- **`rlm` の子と第三者 provider**: 子セッションは拡張を読まない。managed 経路で provider をプログラム登録している拡張 (テストの fake provider など) がある場合、その provider は子から見える形にならない。実 provider は `auth.json` / `models.json` を通すため通常は影響がないが、拡張登録に依存する provider を `rlm` の子に使うことはできない。この制限は change `add-managed-spirits-commands` で受け入れ済みとして記録する。
- **公式 Pi の帰属ヘッダー**: managed 経路の起動ヘッダーは公式 Pi のものになる。spirits 独自の branding ヘッダーに置き換える patch は入れない。
- **`/spirits-role` の補完と一覧**: 公式 `/model` の補完メニュー・曖昧検索 (name/description を跨ぐ検索) は無い。コマンド行の参照は `provider/id` と its substring に限られ、モデル名や description からは引けない。対話一覧は `provider/id` を選べるだけで、やはり name/description の検索はしない。一覧は対話 TUI 専用で、print / RPC モードでは開かない（RPC は `status` 相当の通知を出し、print は一覧も稼働状況も出力しない）。
- **直近のリクエストは再読み込み以降消える**: `status` と一覧が出す「直近のリクエストが選んだ role・物理モデル・thinking level」は拡張の実行環境の位相にしか無く、session 記録には書かない。設定の書き込みは `ctx.reload()` で実行環境を置き換えるので、設定を変えた**再読み込み以降**は 0 件になり、「No request since the last reload.」が出る。欠落ではなく、位相が reload のまたぎ方で失われるものの一部である。

## 既存データの書き込み互換

`~/.spirits/agent` の読み書き両方向の互換は [docs/agent-data-compat/](agent-data-compat/README.md) に実測を残す。settings の永続書き込みは上の「設定の永続書き込み」の手順で Pi と同じファイル・同じ lock を使うようになったが、sessions・auth・custom entry の書き戻しまで含めた双向の確認は、経路を変えた後も引き続き実測する必要がある。

既定経路は `~/.spirits/agent` をそのまま使うため、この実測が既定経路のデータの安全性そのものになる。実測が覆っていない範囲を「確認済み」として扱わないために、既定経路の初回起動前には agent dir のバックアップを 1 回だけ取る。

過去記録の訂正は [openspec/changes/archive/2026-11-03-add-managed-pi-route/completion-correction.md](../openspec/changes/archive/2026-11-03-add-managed-pi-route/completion-correction.md) に残す。元のチェックボックスは書き換えていない。

### role 設定の保存先変更（BREAKING）

change `add-project-role-settings` で 2 つの非互換がある。旧ユーザー settings の `models.*` は従来どおりユーザー層として残る（自動変更なし）。しかし (1) `/spirits-role` と一覧の既定の書き込み先がプロジェクトの `.spirits/settings.json` に変わった（ユーザー全体への保存は `global` の先頭語または一覧の `save to` 行で明示する）、(2) `.pi/settings.json` の `models.*` は読まれなくなった（信頼済みでも読まず、自動移行も削除もしない）。

旧版へ戻した場合、旧版は `.spirits/settings.json` を読まない（global と信頼済み `.pi` を読む）ため、プロジェクト保存の値は効かなくなる。`/spirits-role global ...` での再保存は**ロールバック前**（新版が動いているあいだ）に行うこと。旧版は `global` を解釈しないため、ロールバック後は `/spirits-role global ...` を使えない。ロールバック後の復旧は global settings (`~/.spirits/agent/settings.json`) へキーを手動でコピーすること。

## 拡張 bundle の契約

`scripts/build-managed-pi-inputs.ts` は `packages/spirits/src/index.ts` を ESM bundle にし、次の host package を external に保つ。

- `@earendil-works/pi-coding-agent`
- `@earendil-works/pi-tui`
- `typebox`

host の実体を bundle に含めないのは、rlm の子セッションが親と同じ SDK、SessionManager、config を使うためである。Markdown は文字列として埋め込み、公式 Pi の loader に `with { type: "text" }` を残さない。bundle の checksum は manifest と release 資産の checksum に現れる。

## role / `/clear` / `/model` の限定互換モード

公式 Pi には 1.5.0 / 1.6.0 / 1.8.0 / 1.10.0 / 1.12.0 のどれにも `registerModelRoles` がない (1.12.0 の公式モード実測でも `roleApi` は偽、1.10.0 でも同じ)。spirits 拡張は API の有無を起動時に判定し、ある場合は既存の role 登録を使う。ない場合は仮想モデル `spirits/auto`、skill に基づく strong フェーズ、設定からの既定 role 読み取りを残したうえで、同じ状態に届く別コマンドを登録する。起動時に一度だけ制限内容を通知する。

`/spirits-role` は「対象 項目 値」の 1 行でロールとステップの設定をする。既定の書き込み先はプロジェクトの `.spirits/settings.json` で、先頭語 `global`（`/spirits-role global <対象> ...`）を選んだときだけユーザーの global settings に書く。`global` は設定操作の書き込み先を切り替えるだけで、`global <role>` のロック挙動は従来どおりで既定ロールをユーザー設定へ書く。`global` 単独と `global status` は誤り入力。引数なしは対話端末なら設定一覧、RPC なら `status` と同じ実行報告を通知し、print では一覧も稼働状況も出さない。語の照合は大文字小文字を問わない。解釈できない行・項目の省略・空の参照では何も変えず、理由だけを出す。設定を書いたあとは `ctx.reload()` を呼ぶので、そのコマンドの `pi` ハンドルと context はそれ以降使わない。設定の書き込みだけが失敗したときは、session の変更を取り消さず、保存に失敗した旨を分けて伝え、reload はしない（読み直す既定値が変わっていないため）。

- `/spirits-role normal|strong` … モデルを変えずに session の role をロックし、badge をその role に更新する。ロックは進行中の step を終える。設定の書き込みが失敗しても session のロックは残り、保存失敗だけを別途伝える。
- `/spirits-role status` … 有効・無効、ロック、書き込み先スコープとパス、プロジェクト設定の承認状態（承認済み / 未承認 / 失効）、現在の step と継続指定、直近のリクエストが選んだ role・物理モデル・thinking level、両ロールの解決結果とその出どころ（プロジェクト / ユーザー / Pi 既定 / 直近の成功レスポンスのいずれかと設定キー）、既定 role と違う step、スコープ付きの読み捨てた設定値を 1 件に出す。振り分けが無効なセッションには、スコープの有無に関わらず、それを有効にする手順を 1 行で出す（対話端末では実行できる操作、非対話ではスコープの事実だけ。カタログに振り分け用モデルが無いときは手順の代わりにその理由）。一覧は有効化の操作もこの `status` も案内せず、手順を出すのは `status` と設定変更の警告だけである。
- `/spirits-role <role> model <ref>` … その role のモデルを書き込み先（既定はプロジェクトの `.spirits/settings.json`、`global` ならユーザーの global settings）に保存する。`<ref>` は行末までが参照なので空白を含む。`provider/id` の完全一致を先に試し、部分一致が 1 件ならそれを使う。0 件と複数件は変更せず理由を伝える。振り分け用の `spirits/auto` は候補から除く。
- `/spirits-role <role> thinking <level>` … その role の thinking level を保存する。`<level>` は pi の語彙（`off` `minimal` `low` `medium` `high` `xhigh` `max`）のみ。pi 自身の選択は `set_thinking_level` で、spirits は触らない。
- `/spirits-role <step> role <role>` と `/spirits-role <step> thinking <level>` … そのステップが走るときの role と thinking level を設定する。進行中のステップに限らず、そのステップが走るたびに効く。`<step>` は step 一覧の名前のみ。`unset` はそのキーだけを削除する。
- 既定のモデルと既定の thinking レベルは spirits の操作ではなく Pi の操作として保存する。引数なしの `/model` で候補を選んで Ctrl+S（`app.models.save`）を押すとその候補が既定になり、既定の thinking レベルは `/thinking` の選択画面で Ctrl+S（`app.thinking.save`）で別に保存する。モデルを保存しても thinking の既定は変わらない。`spirits/auto` を既定に保存するなら、その前に新規セッションが解決できる `models.normal` を `/spirits-role normal model <provider/id>` で入れておく（書き込み先はプロジェクトが既定。プロジェクト保存を新しいセッションに効かせるには一覧を閉じて承認するか、`global` でユーザー設定に書く）。RPC と print には押す画面が無いので、永続化は `settings.json` を直接編集し、起動時のモデル選択は `--model` が担う（`--model` は選択を変えて書き込まない。`defaultProvider` / `defaultModel` は起動時にしか読まれない）。Pi の project settings (`.pi/settings.json`) への書き込みは project trust 判定が要るので spirits は行わない。spirits のプロジェクトファイルは `.pi` とは別の `<cwd>/.spirits/settings.json` である。

ステップは、継続するものなら run が落ち着いた後も有効なままで、別の開始コマンド、一覧に無いスキル・テンプレートの起動、`/spirits-clear`、ロールのロックで終わる。セッションの開始はステップを終えさせない: `resume` / `fork` / `continue` と枝の末尾からの `startup` は分岐の `spirits_step` 記録から継続中のステップを戻し、badge をその解決で描く。開いたままの記録が `continuing: false` のステップ、つまり run の途中で閉じられたステップは戻さない。分岐間の移動（`/tree`）では、ステップは移動先の分岐の最新の記録に合わせて変わり、移動そのものは記録を追加しない。

一覧（`SettingsList`）は対話 TUI 専用で、`role lock` を先頭に、2 ロールの model と thinking、step 設定を行い、最後に保存先行（`save to`、既定はプロジェクト、候補はプロジェクト / ユーザー）を置く。保存先行の候補の切り替えそのものは設定書き込みではなく、設定もセッションのロックも継続中のステップも変えず、開き直すとプロジェクトに戻る。操作行も区行も無く、設定行はどれも設定そのものだから、Enter も Space もクリックもその行の候補を開く（ホストの `SettingsList` とその候補 UI をそのまま使い、一覧固有の操作は無い）。ロールのロックは一覧では `role lock` の行の候補から変える（コマンド `/spirits-role <role>` と同じ書き込みを、そのロックだけが通る）。通常の編集は確定した時点で保存先行が指すスコープのファイル（既定はプロジェクトの `.spirits/settings.json`）に書き、セッションの記録には書かない。`models.*` の行は 2 ファイルと承認記録をそのつど読み直す経路から作られるので、書き込みは確定した時点でその行に反映される（`.pi/settings.json` は経路に入らない）。設定行の説明は実効値の出どころ（プロジェクト / ユーザー / Pi 既定）とプロジェクト設定の承認状態を出す。`role lock` の行だけは例外で、セッションのロックを変え、`spirits_role` を記録し、書き込み先の `models.role` も書く。一覧を閉じるときは、その時点のプロジェクト設定ファイルの内容（表示中の変更を含む。失敗した編集は承認される内容に含まれない）を承認する（追加確認は無く、編集の失敗は承認を妨げない）。あわせて、設定ファイルへの書き込みが成立していたときだけ 1 回 reload する（判定は `role-panel.ts` の `panel.hasWrites()`）。見ただけの一覧と、書き込みが成立しなかった編集では reload しない。reload は Pi 自身のキーを効かせる手順で、`models.*` はファイルから都度読むため reload を待たない。ホストが応答中などでその reload を拒否した場合は、設定は成立していて reload が未完了であることを区別して通知し、書き込みもロックも取り消さない。書き込みが成立したあと一覧の再描画が失敗したときは、その行の説明に `not redrawn: <理由>` を出す。書き込みそのものが失敗した行の `not saved:` とは逆の事実（変更はセッションに入っている）なので接頭辞を分けてあり、ここは通知ではない。ステップは 1 ステップ 1 行で、値は `<role> / <thinking>` の組として出す。物理モデルを選択中は全行が `routing is off while <provider/id> is selected; if routing were in force, ` で始まり、以下は仮定法（`would answer with` / `would ask for` / `would run`）になる。振り分けが無効だということと、その行の値が解決に使われないということは 1 回だけ出る。選択行の説明には解決結果（実際に応答する物理モデル、実際に応答するロールで解決した thinking level（strong が normal へ落ちれば normal のレベル）、ステップが走るロールと継続するかどうか、直近のリクエスト）が出る。model 行の候補はセッションのモデルスコープ（`ctx.scopedModels`）に従う。スコープが設定されていればその範囲に含まれる利用できる物理モデルだけを候補に出し、設定されていなければ利用できる物理モデルすべてを出す。表示する候補が利用できる物理モデルすべてと異なるときだけ、全候補への切り替えの項目を 1 つ加える。だから切り替えの項目が出るのはスコープの外に利用できる物理モデルが残るときだけで、スコープの外が無いときと利用できる物理モデルが 0 件のときには出ない。切り替えは候補の一覧だけを変え、設定もその行の値と説明も変えず、行を閉じて開き直すとスコープに従った集合に戻る。スコープの診断と有効化の手順は一覧には出さず、従来どおり `status` に出す。ロールの対象の解決とコマンド行の参照解決はスコープを読まないから、候補の集合とその切り替えは解決の規則を変えない。使えない対象は「設定されているが使えない」旨・理由・代わりに応答するモデルを同じ行に出し、通知には出さない。候補の母集合は `ctx.modelRegistry.getAvailable()` から api が `pi-virtual` のモデルを除いたもので、行を作る時点で利用できる物理モデルだけがそこに入る。スコープはその母集合を絞る側だから、スコープに載っていても利用できない名前は候補に出ない。`unset` は表示する候補にかかわらず必ず足すので、利用できる物理モデルが 0 件のときの候補は `unset` だけになり、候補が空の行は作らない。書き込みが受け付ける値も表示する候補にかかわらず利用できる物理モデルと `unset` で、それ以外（切り替えの項目の値を含む）では何も書かない。ステップの行は Enter でロールの候補を開き、確定すると同じ行で thinking の候補を続けて開く。候補の一覧は `Esc` で値を変えずに閉じ、一覧へ戻る。候補を切り替えたあとの一覧も同じ操作で閉じて元の一覧へ戻る。ロールのモデルの行は候補を常に持つので、候補が空の案内を出す画面はない。書き込みが失敗したときは理由をその行の説明に出し、一覧の内側で読める（通知ではない）。ステップのロールの書き込みが失敗したときは 2 段目を開かない。一覧でロックを変えたときは書き込みの成否にかかわらず badge をそのロールで描く。編集はコマンドと同じ書き込み経路を通り、成功していれば閉じるときに 1 回 reload する。ロールのモデルの行の `unset` は、書き込み先のスコープのファイルにそのキーがあるときだけ削除と閉じるときの reload を行い、キーがなければ何も書かず reload もしない（キーがあれば値が読み解けなくても削除する）。実在の判定と削除は同じファイルロックの中で行うので、判定のあとに他の書き手がそのキーを消しても同じ内容を書き直すことはない。もう片方のスコープのファイルは変更されず、そのスコープ由来の値は行の表示に残る（再描画が失敗しても値は動かさない）。この判定はロールのモデルの行だけで、thinking と step の行の `unset` はコマンドと同じ無条件の削除である。コマンド行の `unset` はどの項目でもキーの有無を尋ねず、削除が成立すれば reload する。書き込み先が在るときキーの無い削除は内容を変えず mtime だけが動き、書き込み先がまだ無いときはファイルを作らない。対話 TUI 以外では一覧を開かない。print の引数なし `/spirits-role` は一覧も稼働状況も出力せず、RPC は `status` 相当の通知を出す。

**セッションのモデル選択とその既定保存、thinking レベルの既定保存は、公式の `/model` と `/thinking` で満たせる**。次のセッションを物理モデルで始めたいときの手段も公式の `/model`（Ctrl+S）で、spirits は既定のモデルを作らない。`/spirits-role` が設定するのはロールの対象であり、セッションのモデル選択ではない。`/spirits-role strong model a/b` は strong の要求を `a/b` に流すだけで、session が選んでいるモデルは `spirits/auto` のままで、変わらない。両者を混ぜないため、旧コマンドの移行先も「セッションの選択」と「ロールの対象」に分けて書く。

一覧のモデルの候補はホストのモデルスコープに従う。`enabledModels`（または `--models`）でセッションを限定していれば、model 行の候補はその範囲に含まれる利用できる物理モデルだけを出し、host の model selector が既定で開くのと同じスコープを利用できる物理モデルに適用する（selector の選択対象はスコープ内の virtual モデルも残すので、候補の集合が同一になるわけではない）。絞られたときの全候補への切り替えは一覧の内側の 1 項目で、候補と同じ確定操作とクリックで作動する。一覧はこの切り替えをホストの操作名では名指さず、`model selector`、`/scoped-models`、`enabledModels` といずれも候補の一覧には出さない。スコープの診断と有効化の手順は従来どおり `/spirits-role status` が出す側に置く。

消した旧コマンド（`spirits-model`）からの対応は次のとおり。1 行で 3 つを指定する形はやめ、対象を名前で書く形に集約した。

| 旧 `spirits-model` | 移行先 | 違い |
|---|---|---|
| `spirits-model <ref>` | 公式 `/model` | 旧 1 行が変えていたのはセッションのモデルである。それを今やるのは公式 `/model` で、`/spirits-role` はセッションの選択を変えない |
| `spirits-model <ref> <level>` | 公式 `/model` と公式 `/thinking` | セッションのモデル選択とその既定保存は公式の 2 コマンドが担う。spirits は `set_thinking_level` を呼ばない |
| ロールの対象モデルを設定する | `/spirits-role <role> model <ref>` | 設定するのはその role の要求が何を応答するかで、session が何を選んでいるかではない |
| ロールの thinking level を設定する | `/spirits-role <role> thinking <level>` | 同上。pi のセッション選択とは別に、ロールの要求に載る level を決める |
| `spirits-model <ref> <level> <role>` | ロックなら `/spirits-role <role>`、続けて `/spirits-role <role> model <ref>` と `/spirits-role <role> thinking <level>` | 保存と lock は別の行になる。ロックのみが session を変える |
| 補完なしの 1 行指定 | `/spirits-role`（対話一覧） | 一覧は `getArgumentCompletions` とは別に、選べる値を出す。公式 `/model` の曖昧検索は依然として無い |
| ステップ 1 件の指定 | `/spirits-role <step> <role\|thinking> <値>`、または一覧のステップの行 | 一覧のステップは 1 行で、Enter からロール → thinking の 2 段を選ぶ |
| `/spirits-role <role>`（従来） | `/spirits-role <role>` | 変更なし。badge と `spirits_role` エントリも同じ |
- `/spirits-clear` … 直前までの会話を LLM context から除く。`spirits_clear` の境界エントリを 1 件追加し、`context` イベントで境界より前の投影メッセージを落とす。session ID・chat 表示・TODO・goal・memory はそのまま。消した会話が要約に載って戻ってくることはない。

### `/spirits-clear` の境界が及ばない範囲

境界はリクエストに載る会話だけを削り、session ファイルは書き換えない。だから 3 つの場所で「消えたはずの会話」が再び効いてくる。

- **使用量の推定と自動 compaction の発火タイミング**。`getContextUsage()` の token 推定と閾値判定は `context` イベントを通らない。境界より前のメッセージは pi がビルドする元の context のまま計上されるので、`/spirits-clear` の直後は使用量が減って見えやすく、自動 compaction も消す前の会話量で測ったタイミングで発火する。リクエスト自体は境界より後だけを送り続けている。引き取った compaction は `firstKeptEntryId` を境界に置くため、その 1 回のあとから推算も境界より後だけで測られる(前提確認 [precondition-results.json](../openspec/changes/archive/2026-11-10-add-managed-spirits-commands/evidence/precondition-results.json) の `B(b).automatic-compaction-fired` と `B(b).projection-shrinks-after-the-intercepted-compaction`)。
- **`/tree` で境界より前のノードに移ったとき**。フィルタは現在枝上の最新境界を見るので、境界より前を指すとそこまでの会話が再び context に載る。境界より後ろへ移れば効いたままだ。
- **session fork をまたいだとき**。host の fork は全 entry をコピーするので境界も引き継がれる。互換性ランナーの `clear boundary fork` はこれで、新しい session ファイルになっても前マーカーが戻らないことを確認している。

また、境界より前を約対象にする自動 compaction は `session_before_compact` で引き取り、`firstKeptEntryId` を境界に置いて、消した会話を載せない summary を書く。引き取るのは「その要約範囲に、境界より前で消された会話が残っている場合」だけ。それ以外は pi の通常の要約に渡す。境界の位置だけで判定しないのは、何も消えていない会話(Clear 直後のセッション、直前の compaction 以降だけが残るセッション)まで引き取ると、本来の要約を 1 個失わせ、しかも要約が捨てるはずだったメッセージを全部 keep して閾値超過を引きずるからである。

おのおのの機能は個別に始める。仮想モデルの登録、専用コマンドの登録、startup header、role badge のいずれかが host の API 変更で失敗しても拡張全体は失われず、その機能だけが止まる。失敗した機能名は session start で 1 回通知し、中核（`tsrepl`、`rlm`、memory / goal / skills / prompts、同梱 skill、session TODO）はそのまま動く。routing だけが落ちた場合は保存済みの既定 role を読む位相に切り替えるので、`rlm` の子は物理モデルを選ぶ親では従来どおり親のモデルを、`spirits/auto` を選ぶ親では既定 role に応じた対象を受け取る。

role の所在は旧版と違う。旧版では role は Pi の `pi.virtual-model-state` エントリに載っていた（ホスト本体の patch が書いていた）。公式 Pi でそのエントリは core の所有物なので、spirits は自身の `spirits_role` エントリに書き、Pi のエントリは読むだけにする（旧版が始めた session を続けるための one-way handoff）。

| 目的 | 現行機構 | 専用経路 | 代替 / 差異 |
|---|---|---|---|
| review などを strong へ自動振り分け | `spirits/auto`、skill フェーズ、`models.strong` | 利用可 | 同じ拡張側のルーティング。route が選んだ role は拡張の status line に出る |
| normal / strong の固定 | `/model` role suffix と role 登録 | 利用可 | `/spirits-role <role>`。別コマンドで、phase lock・`spirits_role` エントリ・`models.role` を書く |
| 次のリクエストの role を表示 | core footer badge | 利用可 | `ui.setStatus()` の拡張 status line。モデル名の隣ではなく footer の別の行に、応答する物理モデルを別の key で出す |
| 稼働状況を読む | 該当なし | 利用可 | `/spirits-role status`。有効・無効、ロック、現在の step、直近のリクエスト、両ロールの解決結果を 1 件に出す。pi は「選んでいるモデル」しか出さず、ロールが何に解決されたかを出す面はない |
| 会話だけを消す `/clear` | core `clearConversation()` | 利用可 | `/spirits-clear`。境界より前を LLM context から除く。chat 表示は残る（core の `/clear` は表示からも消す） |
| role と step の model / thinking | core `/model` parser と保存キー | 利用可 | `/spirits-role <対象> <項目> <値>`。対象は role か step。補完メニューと曖昧検索はない。保存キーは Pi と同一 |
| 設定の一覧編集 | `/model` の selector と `/settings` | 制限付き | 対話 TUI の `SettingsList`。RPC では駆動できず、互換ランナーは `not-run` にする。公式 `/model` はそのまま残る |
| step 別の role と thinking | 該当なし | 利用可 | `models.steps.<name>.<item>`。step 一覧の名前だけを読み、それ以外は `status` が無視した値として出す |

「利用可」は専用経路で同等に動作、「制限付き」は一部の目的だけ維持、「利用不可」は同等の機能がない状態を指す。この change は既定経路の機能を削除しない。既存の `openspec/specs/` の要件は変更しない。

互換性ランナーはこの表を専用 Pi での目的別観測で上書きする。コマンド一覧にコマンドが掲載されていないことだけで組み込み機能の不存在を判定せず、観測できない目的は `not-run` にする。各目的の状態は結果 JSON の `role/clear/model matrix` 項目に記録する。

互換表の各行はランナーの目的定義と 1 対 1 で対応し、目的の定義は `scripts/managed-pi-compat/matrix.ts` にある（role 5 目的、`/clear` 3 目的、model 5 目的）。表の「専用経路」は観測前の見込みで、結果 JSON の各行は専用の目的観測から導出される。

`role/clear/model matrix` 項目の `confirmed` は「専用 Pi で目的の動作を観測した」ことを意味し、「全目的が利用可」を意味しない。観測の結果が `unavailable` であっても観測には変わりないため、行も項目も `confirmed` になる。行と目的の対応、および `unavailable` の件数は同じ項目の `data`(`confirmedMeans`、`rows`、`purposes`)に出るので、読み手は `confirmed` を利用可能性の宣言として扱わない。

## 入力欄の change 名補完（`%`）

`openspec` のコマンドは change 名を引数に取る。打ち間違えると `/opsx-apply` も検証も対象を見つけられず、聞き直しになる。そこで対話端末の入力欄では `%` を印に、未アーカイブの change 名を Pi 自身の補完一覧から選べる（登録は `commands/change-completion.ts`。`ctx.ui.addAutocompleteProvider` で Pi の `CombinedAutocompleteProvider` に重ねるだけなので、`@` のファイル補完と `/` のコマンド名補完は今までどおり動く）。

- **一覧が開く**: `%` を打った時点で開き、打ち進めた語で絞り、どの名前にも合わなくなれば閉じる。自然起動の一覧では、キャレットが `%` 語の外へ出た要求でも一覧は閉じる（Pi 既定の provider は空白の直後で空の接頭辞のファイル候補を返すため、閉じる処理は spirits 側に入れている）。手動 Tab で開いた一覧だけは例外で、Pi が更新のたびに `force` を渡すため、語の外へ区切りの後ろへ出ると Pi のファイル一覧に切り替わることがあり、そのあとの Enter は挿入になる。一覧はセッションの作業ディレクトリで実行した `openspec list --json` が返す未アーカイブの change 名だけで、アーカイブ済みは出ない。絞り込みと並び順は `/` のコマンド名補完と同じ `fuzzyFilter` のスコア順なので、`%dm` は `add-dark-mode` に届く。
- **操作**: 一覧が開いている間の Tab も Enter も選択中の候補を挿入するだけで、行は送信されない（`/` のコマンド名補完では Enter が送信になるが、`%` の一覧は送信に落ちない）。一覧が閉じている状態で Tab を押すと、候補が 1 件のときは一覧を出さずに挿入し、2 件以上なら一覧を開く。Esc は入力を一切変えない。
- **置き換わる範囲**: 選んだ change 名は、候補を出したときの `%` 語そのものの位置にあるときだけ、その語を置き換える。`変更 %fix を適用して` では `%fix` だけが変わり、`/opsx-apply %dark` では引数だけが変わる。一覧を開いたまま `End`・`Home`・単語移動でカーソルを動かして確定した場合、Pi は一覧を再検査しないので、この層が現在のカーソル直前をもう一度確かめる。ここで行番号と `%` の列も見るため、`%fix %fix` のように同じ綴りの別の語がカーソルあっても入力は何も変わらない。一覧を開いたまま `%` 語の外へ出たところで Enter を押すと、一覧は閉じているので Pi 既定の送信になる。
- **印になる `%`**: 語の境界（行頭・空白・全角句読点）の直後に打たれた `%` だけ。`達成率 100%` と `変更%` は開かず、`変更 %` と `変更（%` は開く。`@src/%notes` のように他の補完の語の途中にある `%` は解釈せず、その語はファイル補完に返す。閉じていない `@"my folder %fix` の中も Pi が 1 つのファイル添付として読むため対象外で、change 名は挿入されない（閉じていない `"` だけでは添付ではないので `%` 語になる）。
- **取得のタイミング**: 補完の要求のたび（自然起動でも、一覧の打ち進めでも、Tab でも）に `openspec list --json` を走らせ、結果を保持・再利用しない。Pi の公開 API では一覧を開き直したことと一覧内の絞り込みを区別できず、再利用すると作られた・アーカイブされた change が反映されない古い候補が残るためである（d-verify2 C-1）。だから `%` を打ち直したり Tab を押したりするたびに、その時点の作られた・アーカイブされた change が反映される。1 文字打つごとに CLI が 1 回起動するが、一覧が出るまでの実測は fixture 規模で約 0.2 秒（`tui-verify.md` §5.2）。補完を中断するとその回の取得も中断され（中断された実行は失敗として扱わず通知しない）、後続の `@` と `/` は待たない。取得に失敗した回は候補を出さず、前回の一覧には落ち返さない。`--store` など解決を名指す引数は渡さず、ルートとストアの規則は CLI に委ねる。
- **失敗が他に波及しない**: `openspec` が無い、OpenSpec のルートが無い、15 秒のタイムアウト、JSON が読めない、いずれの回も候補が出ないだけで、`@` と `/` の補完、入力欄の操作、セッション開始はそのまま動く。`openspec list --json` による失敗は 1 セッション（`session_start` による登録 1 回）につき 1 件の通知にとどめ、ルートが無い回・中断した回・候補に使える名前が無い回は通知しない。補完を中断すると要求の signal が `pi.exec` まで届き、中断された実行はホストが止めるので、後続の `@` と `/` が取得のタイムアウトを待つことはない。
- **画面に出る名前**: 候補になるのは小文字の英数字と `-`（先頭は英数字）の形に合う名前だけである。空白・大文字・制御文字を含む名前は候補にも挿入値にも通知にも出さない。
- **`%` で始まるファイル名**: `%` 語の位置では、候補が 0 件のとき手動 Tab でもファイル補完に切り替えない（Pi の `/` のコマンド名の位置と同じ）。`%notes.ts` のようなファイルを開きたいときは `@%notes` のように `@` で参照する（`@` の直後の `%` は印にしない）。
- **登録**: 対話端末のセッション開始時だけ。print / JSON / RPC では登録しない。登録そのものが失敗してもセッション開始と他の層は動く（`index.ts` の `optional` が層だけを落とす）。

## 収容量 gate(送信前の圧縮と拒否)

`spirits/auto` を選んでいるセッションでは、大きい収容量のロール(strong)で積んだ会話を既定の小さいロール(normal)へ戻す最初の入力で、会話が振り分け先の収容量に収まらないことがある。host は送信直前に route 先の窓で閾値圧縮を走るが、**圧縮後に再判定せずそのまま送る**(Pi 1.6.0 実測)。spirits は送信を拒否する口を host から与えられていないため、拒否できる唯一の境界である idle な `input` で「圧縮 → 再測定 → 送らない」を成立させる(上流要求は [spirits-upstream-issues.md](spirits-upstream-issues.md) の PC)。

- **効く入力**: 対話端末と RPC の、実行中の run に合流しない(idle な)入力だけ。拡張が送った入力、shell へ逃がす行、空行、拡張が登録したコマンド、print / JSON モードは素通しする(判定も圧縮も拒否もしない)。スキルとテンプレートは対象で、判定は展開前の本文と受信時点の会話に基づくため、展開で増える量は host の送信前圧縮と overflow 復旧に任さざるを得ない。
- **測定と閾値**: 最新の `/spirits-clear` 境界より後の会話だけを数える(境界より前の entry は projection に残るが、除去数ぶんを落とした範囲で測る)。基準はその範囲の最後の compaction と context_edit より後にある有効な assistant 応答(中断・エラー・コンテキスト量ゼロを除く)の最新 1 件の usage が報告するコンテキスト量(host の `calculateContextTokens`、出力を含む)で、それより後のメッセージと受信本文は文字数推算(host の `estimateTokens`、chars/4)に「基準量 ÷ その応答までのメッセージの文字数推算」の比(**下限 1**)を掛けて足す。由来 entry が最後の compaction / context_edit 以前ならその usage は失効して基準にしない。有効な応答が無い会は文字数推算のみ・比 1 で測り、圧縮後の測り直しは圧縮前の比を持ち越す(compaction が基準 usage を失効させるため)。chars/4 は日本語で実量の半分ほどに**少なめ**に出るので、実測の usage を基準にする。式は pi の `shouldCompact` と同一で、`enabled` の判定だけ除く。reserve・keep・モデル override は pi が設定から解決するものと同じ値を使い、spirits 側に既定の数値は無い。
- **越えていたとき**: 対話端末では**選択確認**を出す。応答するはずの物理モデル・閾値・測った量を示し、選択肢は自動 compaction が有効なら 3 つで、入力がステップを始めたときは clear・圧縮・送らないの順、それ以外は圧縮・clear・送らないの順。clear を選んだら `/spirits-clear` と同じ境界を記録し(待機中の `/spirits-apply` も同じく解く)、gate は圧縮せず、ロールとステップは変えずにその入力を送る。圧縮を選んだら pi の手動 compaction を完了まで待ってから同じ基準(圧縮前の比を持ち越した測り直し)で測り直し、収まれば送り、収まらないか圧縮が成立しなければ送らない。**圧縮は最大 2 回**で、2 回目を走らせるのは 1 回目が会話境界の肩代わりだったときだけ(pi はブランチ末尾の記録が compaction の圧縮を断るため、モデルの文脈に載らない custom entry `spirits_fit_second_pass` を 1 件はさんで走る)。通常の要約による圧縮の後に越えているときは 2 回目をせず送らない。エスケープ(Esc)は送らない(利用者が選んだことを理由に名指す)。待ち時間と時間切れ/Esc の区別はステップ開始確認と同じ機構(`shared/step-confirm-wait.ts`)を共用し、時間切れは圧縮して送る。確認を出せない端末(select が呼べない/throw する)は時間切れと同じ動作にする。RPC では確認を出さず、従来どおり自動で圧縮する。pi の自動 compaction が無効なら対話端末では clear・送らないの 2 択でその設定も表示し、時間切れは送らない(理由は利用者の選択ではなく設定を名指す)。RPC はそのまま拒否する。圧縮の取り消し(Esc)は `/compact` と同じ host の abort 経路で圧縮を中断し、その入力は送らず、理由に取り消しを名指す。
- **断るときの表示**: 判断ごとに 1 件の通知で、応答するはずだったモデル、その収容量、reserve を含んだ閾値、測った量、pi の `compaction.keepRecentTokens`、断った根拠(圧縮後も越えた / 圧縮が成立しなかった(+ host の失敗行) / 取り消された / 自動 compaction が無効)を出す。収容量より keep の方が大きい枠では圧縮しても収まらないことがあり、そのときは keep を名指すので設定側で判断できる。
- **断った後の状態**: 既存のステップ開始確認と同じ巻き戻し(role 位相・ステップを入力前に戻す記録を追記)で状態を戻し、対話端末では本文を入力欄へ戻す。RPC の編集欄復元は host 実装依存の最善努力で、戻らない可能性があることは通知に含める。巻き戻し自体は session 記録を追記し、リロード・再開・ブランチ移動のあとに読み返して入力前の位置になることはテストで固定している。
- **確認中・圧縮最中に打った入力**: 閾値超過と判定した時点(対話端末では選択確認が出る前)から入力の処理が終わるまで、`input` へ届いた入力はすべて(テンプレート・スキル起動・拡張由来を含む)送らずに断り、1 件の理由を返す。通知文は確認の待ち受け中と圧縮中のどちらでも通じる共通文にする。対話端末では本文を入力欄へ**追記**で戻すので、圧縮中にキューした複数行は前の行を消さずに揃って戻る(Pi 1.6.0 実測: 先に `input` へ届いた行はその場で断り、host の TUI 自体がキューに積んだ行は待機解除後に gate が改めて断る。どちらの経路も送らず、追記は揃って残る)。RPC では `handled` の成功応答と拡張通知が返る(host 自体が圧縮中の prompt に対して返すエラー応答とは別の経路で、断る側が成功応答になるのは gate の設計である)。この判定はロール・ステップの位相を変えるより前に働くので、断られた入力はステップも巻き戻し枠も変えない。
- **要約の実行先**: gate が走らせる圧縮の要約は、host の要約先解決が要約本文の組み立てより前に走る(Pi 1.12.0、1.10.0 と同一: 決定対象は文字列化前のメッセージ列で、送信用の要約本文はモデル決定後に組み立てられる)。判定に使う推算は渡されたメッセージ列の文字数推算に**圧縮前に得た比**を掛けて測る。その比を適用するのは実際に進行中の先行圧縮に伴う要約だけで、確認の待ち受け中に届く要約と gate に属さない要約は従来の解決先のまま。ロールの対象の窓に収まらない会話について、直近の成功レスポンスの物理モデル(次に `previous`、カタログと資格情報で再解決したもの)を収容量の順で選び、どれも収められないときはロールの対象で試みる。gate の要約はロール位相・継続中ステップ・`/spirits-role status` の直近リクエスト報告を変えない。gate に属さない要約(分岐の要約など)の宛先は変えない。
- **制約**: 保証するのは入力を受信した時点で積まれている会話まで。run 実行中にロールが変わって continuation が小さい枠へ移る区間は守れない(host に送信直前の拒否口が無く、host の閾値圧縮と overflow 復旧が受け取る)。`pi.sendMessage(..., { triggerTurn: true })` は `input` イベントを通らず `_startRun` を直接呼ぶため gate も通らない(spirits 本体にこの呼び出し箇所は無い、host 側の既知の制限)。

## 互換性ランナー

```sh
# official モード(既定): 公式 artifact を検証し、対象 commit の bundle で測る
bun scripts/build-managed-pi-inputs.ts --version <version> --out /tmp/managed
bun scripts/managed-pi-compat/run.ts \
  --artifact-root <staged-official-artifact-root> \
  --inputs /tmp/managed \
  --commit <sha> \
  --out <tmp>/result.json

# fixture モード: 隔離した managed root の fixture set を測る
bun scripts/managed-pi-compat/run.ts --mode fixture --artifact-root /tmp/managed-pi-fixture

# fixture でも、作業ツリーからビルドした拡張を測れる(インストール済みの release を測らない)
bun scripts/build-managed-pi-inputs.ts --version 0.0.0-0 --out /tmp/spirits-compat-bundle
bun scripts/managed-pi-compat/run.ts --mode fixture --bundle /tmp/spirits-compat-bundle/spirits-managed-pi-extension.js

# 代用ホスト: 公式 artifact 以外のビルド(Pi-Bolt など)で同じマトリクスを測る
bun scripts/managed-pi-compat/run.ts --host /tmp/pi-bolt-host.json --out <tmp>/result.json
```

`--host` の記述子は JSON オブジェクトで、`label` / `executable` / `packageDir` / `bundle` / `piVersion` と任意の `note` を持つ。パスは絶対パスか `~` 始まりで、`--artifact-root` などの set を選ぶフラグとは併用できない。代用ホストの実行では拡張 bundle を spawn のたびに読み直して digest を再検証する。実行ファイルは検証しない(差し替えたビルドにはこの検査が信用する digest が無い)ため、その旨が `official artifact and bundle verified` 項目の butし書きに出る。製品側の起動時検証 (`src/managed-pi/verify.ts`) は変更しない。

`--inputs` は `build-managed-pi-inputs.ts` の出力ディレクトリを渡す。bundle と、その digest を記録した manifest が 1 回のビルドからそろうので、`--bundle` のように別々の場所を指して取り違える余地が無い。併用しない限り `--bundle-version` は manifest の `extension.version` から決まり、`--artifact-root` には公式の npm tarball (`pi-node-modules.tar.gz`) と同梱 Bun (`bun.tgz`) を置いておけばよく、staging 自身の `manifest.json` は読まない。

- `--mode` は `official`(既定)か `fixture`。`--host` を渡すと mode は `substituted` になる。全結果に `mode` が付き、ラベルは official が `official`、fixture が `fixture-only`、代用ホストが `substituted-host`。fixture の成功も代用ホストの成功も、公式 Pi の互換性成立の根拠にはしない。代用ホストで測ったものは evidence に `substitutedHost`(label・実行ファイル・package dir・bundle・pi バージョン)として残り、要約にもその旨を 2 行出す。
- `fixture` でも `--bundle` を受け付ける。指定すると、インストール済み set の Pi をそのままで、拡張だけを入れ替えた set を作業ルートの中に作って測る(既定はインストール済み set そのままなので、作業ツリーの変更は測らない)。set は製品の `verifyManagedSet` を通すため、起動できない set は項目の実行前に落ちる。Pi 側はコピーであって link ではない。`verifyManagedSet` は npm package root の overlay package.json を見て、無ければ作るため、link にするとユーザーのインストール済み set まで書き換えうる。公式 tarball はコピーしない(fixture 経路は展開済みツリーを起動するだけ)。
- `official` では `--artifact-root`(公式の npm tarball と同梱 Bun を置いたステージング領域)、拡張 bundle(`--inputs` か `--bundle`)、`--commit`(対象 commit)が必須。公式モードは検証済みの同梱 Bun (`<artifact-root>/bun`) で npm エントリーポイント (`pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`) を起動し、ランナー自身の Bun へ fallback しない。bundle は manifest が `extension.artifact.sha256` で記録したものと一致しなければ測定しない。manifest の `pi.artifact.sha256` が、測定入力とは独立して確認した対象リリースまたは承認済みビルドの値と一致しない場合、結果を書かず非ゼロで終了する (manifest と tarball の両方を非公式の組に差し替えても拒否する)。起動直前に同梱 Bun の版と Pi エントリーポイントを manifest と照合し、一致した場合にだけ起動する。
- ランナーは一時 HOME、一時 agent dir、一時作業ディレクトリを用意し、製品の `resolveManagedAgentPaths` / `ensureManagedAgentDir` で隔離 agent dir を解決する。実 `~/.spirits/agent` などのユーザーデータは読み書きせず、PATH 上の `pi` も使わない。
- 結果は JSON と、その隣に `managed-pi-compat-result.md` の要約を出力する。通常実行でリポジトリの `docs/` を書き換えない。
- 保存前に API キー・トークン・proxy 認証をマスクする。
- 終了コードは `failed` がある場合、または official で `compatibilityMet` が false の場合に 1。既存 agent dir が書き換えられていた場合(`existingAgentDirUnchanged: false`)も `failed` 項目として記録するので 1 になる。

### 結果の読み方

結果 JSON は各項目を `confirmed` / `limited` / `unavailable` / `not-run` / `failed` で記録し、`runnerCompleted` と `compatibilityMet` を区別する。

- `runnerCompleted`: 全項目を処理したか。`not-run` が残る場合は false。互換性の成否は示さない。JSON の `runnerCompletedDefinition` に同じ定義を文字列で持つ。
- `compatibilityMet`: official で必須観測がすべて `confirmed` の場合だけ true。`failed=0` でも必須観測が `not-run` / `limited` / `unavailable` / `failed` なら false。fixture モードと代用ホストでは常に false。JSON では `compatibilityMetDefinition` に定義を持つ。true でもホストの版更新・新しい互換上の主張・アーカイブの根拠にはならない。本仕様が未確認のまま置いている既存 agent dir への書き戻しと settings の永続化は必須観測の外にあり、この判定では埋まらない。
- 必須観測には固定 artifact の検証そのもの(`official artifact and bundle verified`)、起動 art の色が起動ホストの theme で解決すること(`startup art colours resolve distinctly`)、provider に届いた system prompt が pi 既定と spirits 追加の両方を持つこと(`system prompt keeps pi defaults and spirits additions`)、rlm の子が応答モデルを要求すること(`rlm child model comes from the answering response`)を含む。これらは公式モードで実ホストに対して測る観測であり、ホストのソースを読む test では無い（そのようなソースはリポジトリに無い）。
- 必須観測は専用 Pi で実測できる項目だけを含む。製品側が応えていないことを理由に項目を落とさない。`rlm child abort` は 5 段階を実測できるため必須観測に残し、製品が記録を出さない場合は項目がそれを示して判定は false のままになる。既存 agent dir への書き戻し互換(`existing agent dir write-back compatibility`)は本仕様が未確認のまま据える唯一の例外で、必須観測に入れない。
- `runnerProvenance`: ランナー自身の来歴。`git rev-parse HEAD`、`git diff HEAD` の SHA256、未追跡ファイル一覧、`clean` を収める。測定対象の bundle が持つ `targetCommit` とは別の値で、判定ロジックがどのコードだったかを示す。official の `workingTreeClean` はここから引く。
- `observationEvidence`: 観測項目と期待する証拠の対応表。
- `runtime`: ランナー側と Pi ホスト側のランタイム、必要 API の有無。観測できない値は `unknown`。
- `logs`: 実行した各項目のコマンドと、取得できた stdout・stderr。長い出力は切り詰めて保存する。
- `existingAgentDirUnchanged`: 一時 HOME の `~/.spirits/agent` に赤化した fixture を置き、全起動の前後で内容と更新時刻が変わっていないことを指紋比較で確認した結果。同じ比較は `existing agent dir untouched` という項目として記録し、`false` なら `failed` にする。要約にも 1 行出す。

内訳は `- Results: confirmed=<n> limited=<n> unavailable=<n> not-run=<n> failed=<n>` で、5 つのラベルを常に並べて出す。標準出力の 1 行も同じ形式で、0 件の状態を省略しない。省略されたラベルが「0」なのか「測らなかった」なのかを読み手に推測させないためである。

要約 `managed-pi-compat-result.md` は先頭に `Runner completed` と `Compatibility met` を定義文つきで掲げ、続けて `Note:` 行として、`confirmed` を読み違えやすい 2 項目但し書きを出す。`rlm child abort` の `confirmed` は条件付きで、`rlm_usage` は親のターンが終わってから追記されるため、記録が読めるのは子が止まった後の読みであり `agent_settled` の読みではない。`role/clear/model matrix` の `confirmed` は「いずれかの目的を専用 Pi で観測した」意味で、同じ行に観測した目的数(`2 of 13` など)を添える。`compatibilityMet` はどちらの意味も持たない。さらに `## Required observations not confirmed` と `## Outside the required list, not confirmed` の 2 節を置く。後者は必須観測以外の `failed` / `limited` / `unavailable` / `not-run` を並べるので、判定を左右しない項目の欠落も冒頭で分かる。全項目の一覧はその後ろにある。

### 詳細ログ・JSON の保管と再実行

結果 JSON と `managed-pi-compat-result.md` は `--out` で指定した場所に出力する。CI では JSON、要約、必要なログを artifact として保管する。リポジトリへ残す要約は、検証後に対象結果を選んで記録する別操作とする。

再実行:

```sh
bun scripts/managed-pi-compat/run.ts --mode fixture --artifact-root <fixture-root> --out <tmp>/result.json
bun scripts/managed-pi-compat/run.ts --mode official --artifact-root <artifact-root> --bundle <bundle> --commit <sha> --out <tmp>/result.json
```

結果の各項目は次のいずれかで記録する。

- `confirmed`: 条件を満たすことを実測した。
- `limited`: 一部だけ動作する、または既知の制約がある。
- `unavailable`: その機能が存在しない。
- `not-run`: artifact 不在などで実行していない。成功として扱わない。
- `failed`: 実行したが失敗した。

実行方法と後始末: ランナーは自分が作った一時ディレクトリだけを削除する。公式 artifact が無い環境では該当項目は `not-run` になり、全体は成功にならない。実 provider の API キーは読まず、外部の推論 API も呼ばない。

実装範囲: managed set がある場合、ランナーは専用 Pi を RPC で起動して probe 拡張を読み込み、`session_start` 後のツール一覧でロードを判定する。同じ実行で agent dir と package dir、API キーと proxy、書き出された `SKILL.md`、host の版を観測する。tsrepl のセル、fake provider 経由のツール呼び出し、rlm 子セッションは probe コマンドから専用 Pi 内で実行する。既存データは専用 Pi の `pi.getSettings()` / `ctx.sessionManager.getEntries()` で読み、`pi.appendEntry()` / `pi.setModel()` / `pi.setThinkingLevel()` で書き込んで読み戻す。Node によるファイル読み取りは行わない。managed set が無い場合、または観測できない場合は各項目を `not-run` にし、`confirmed` にしない。

### 拡張ロード

`--help` の終了コードだけでは判定しない。RPC の `session_start` 後に `tsrepl` がツールとして存在することを確認する。`--help` が 0 でも拡張ロードの証拠にはならない。

### tsrepl のセル実行

一次確認は通常のモデル→ツール経路で行う。fake provider が `tsrepl` をツール呼び出しし、Pi の通常の権限・フック経路で実行する。ランナーは RPC の `tool_execution_start` / `tool_execution_end` とツール結果を観測する。`return 1 + 1`、`Bun.Transpiler`、`node:vm` を使うセルを実行し、値の返却と TypeScript 変換、vm 実行の成否を確認する。

補助項目(`direct execute probe is auxiliary`)は `pi.getAllTools()` で `tsrepl` が登録されているかを観測する。公式 Pi は拡張ごとに別の API オブジェクトを与えるため、probe 拡張が `registerTool` を包摂しても他の拡張のツール定義には届かない。よって direct `execute` の根拠は取れず、公式実行では理由付きで `not-run` になる。この項目は通常経路の確認ではなく、成功しても `bypassedPiHooks: true` を付ける。

### rlm 子セッション

物理モデルを選ぶ親と `spirits/auto` を選ぶ親を別項目にする。親が `spirits/auto` を選んでいる場合、製品は親の側で、子の起動前に子の物理モデルを決め、それを子に渡す。いずれの場合も子は親と同じ agent dir の設定を読むため、`settings.json`(`models.strong`、`models.role`、`defaultProvider`、`defaultModel`)、`auth.json`(fake provider の認証)、`models.json`(fake provider の registry)を書く。書き先は隔離 agent dir だけでよい。子セッションは拡張を読まないが、親と同じプロセス内で作られ、agent dir を host 自身の `getAgentDir()` で引く。managed の起動はそれを隔離 agent dir に固定しているため、子も同じ dir を読む。実測でも、fixture を隔離 agent dir だけに置いた子は応答し、`<home>/.pi/agent` にだけを置いた子は `No API key found for compat-fake` で失敗した。親と違い、子には fake provider をプログラム登録する拡張がないため、認証とプロバイダ表はファイルからしか届かない。子の生成・最終回答・`rlm_usage`・中断を個別に記録する。

中断は 5 段階に分けて判定する。abort を送れたか(`abortSent`)、専用 Pi が受理したか(`abortAccepted`)、セルが中断として返ったか(`cellAborted`)、子が止まったか(`childStopped`)、`rlm_usage` が残ったか(`usageAfterStop`)。子は親のリクエストと区別するため子の応答だけを遅延させ、その遅延 reply を持ったリクエストが閉じたことをもって子の停止とみなす。`agent_settled` は親の run が落ち着いた時点であり、切られたツール呼び出しはその後も走り続ける。したがって abort 後は `agent_settled` 時点で 1 回読むだけでは足りず、子が止まるか poll 窓が切れるまで `get_entries` を読み続ける。`rlm_usage` は `pi.appendEntry("rlm_usage", data)` で入るので、`outcome` は `entry.data.outcome` にある(`entry.outcome` ではない)。実測では `agent_settled` 時点の読みでは 0 件、子の要求が閉じた後の読みで 1 件(`outcome` は `aborted`)で、5 段階すべてが揃ったとして `confirmed` になる。かつて「子の最中に呼び出し元が中断されたとき `rlm_usage` の記録が残らない」と書いたのは、`agent_settled` の 1 回読みだけで判定した測定漏れであり、製品欠落ではなかった。訂正と再測定の記録は [product-defect-rlm-usage-abort.md](../openspec/changes/archive/2026-11-06-repair-managed-pi-compat-harness/product-defect-rlm-usage-abort.md)(訂正付き)と [verify2-rerun.md](../openspec/changes/archive/2026-11-06-repair-managed-pi-compat-harness/verify2-rerun.md) に残す。**いまの fixture では 5 段階は揃わない**(`abort sent=true`、`abort accepted=unknown`、`child seen=true`、`cell aborted=false`、`child stopped=true`)。切り分けは `--bundle` で測った。作業ツリーからビルドした bundle と、変更前の commit `f71b6746b` からビルドした bundle を同じ runner で測って同じ出方になり、差は無かった(測った拡張の sha256 は毎回 `runtime.extension` に残る)。したがってこれはこの変更が生んだものではなく、fixture 実行側の既存の問題として記録する。観測できない場合は `not-run` にし、他の項目の判定を変えない。fixture は親のリクエストにはツール呼び出し、子のリクエストにはテキストで応じ、子が `rlm` を再帰的に呼び出さないようにする。`spirits/auto` を選ぶ親は別項目として記録する。子セッションは拡張を読まないため仮想モデルの route はそこで再現できず、解決は親の側で、子の起動前に起こる。したがって判定は子自身のリクエストが何を要求したかで決める。fake provider は受信した各リクエストの `model` を記録し、それを `providerRequests` として result.json に残す。子のリクエストが物理モデル名として届き、最終回答と `rlm_usage` が得られたときだけ `confirmed` にする。子のリクエストが `auto` のまま届いた場合は `failed` とする。`not-run` は次の 2 場合に限る。1 つ目は子の対象にできる物理モデルが fixture に無い場合で、解決を試みた役割と不足していた設定を理由に残す。2 つ目は provider へリクエストを送らない固定イベントの host（fixture 実行）で、何を解決したかを読む手掛かりが無いため `not-run` にする。ランナーは auto の実行の前に必ず子の対象（既定 provider、既定モデル、認証、モデル定義）を fixture へ書くため、専用 Pi の実行で `has no child model` のような解決エラーが出た場合は fixture 不足ではなく、fixture が揃っているのに子が完了しなかったものとして `failed` にする。判定に使う最終回答は、エラーになったセルの文を数えない(`answerOf`)。子を起動していない失敗の文を最終回答に数えて `confirmed` にしないためで、物理モデルを選ぶ項目にも同じ扱いをする。この項目は必須観測に入れないので、状態が `compatibilityMet` を変えることはない。fake provider の成功は実 provider の互換性確認ではなく、実 provider を使うテストはこの change の対象外である。

### 既存データ

redact した既存 agent dir の fixture(`scripts/managed-pi-compat/fixtures/redacted-agent/`)を隔離 agent dir にコピーし、その保存先を専用 Pi に読ませる。読み取りは settings と sessions を `pi.getSettings()` と `ctx.sessionManager.getEntries()`、auth を `ctx.modelRegistry.getProviderAuthStatus()`、外部拡張はその拡張が登録したコマンドを `pi.getCommands()` で観測する。外部拡張の読み取りだけ、host が agent dir の拡張を読むことを許す起動(`--no-extensions` を付けない)を使う。他の項目は誤読を防ぐため `--no-extensions` のままにする。API から届かない項目は `not-run` にする。Node によるファイル読み取りは行わない。

書き込みは `pi.appendEntry()`、`pi.setModel()`、`pi.setThinkingLevel()` で行い、`getEntries()` / `ctx.model` / `ctx.getThinkingLevel()` で読み戻す。この項目名は `dedicated Pi write path` で、専用 Pi の書き込み経路の実測である。既存 agent dir のデータに変換をともなう書き戻しが出来るか(`existing agent dir write-back compatibility`)は別項目のままにし、書き込み経路の成功をそのまま引き継がない。現状は `not-run` であり、未確認であることを結果に残す。settings の永続書き込みが Pi の拡張 API から届かない場合は、その項目を `not-run` にし、Node のファイル書き込みで代用しない。

保存先の解決は製品の `resolveManagedAgentPaths` と `ensureManagedAgentDir` を使う。拒否対象のパス指定は spawn 前に失敗し、隔離領域では `SPIRITS_CODING_AGENT_DIR` を経由せずに product guard が決めた dir だけを触る。書き出された `bundled-skills` が隔離 agent dir 配下に着ることも確認し、保存先が実際に使われている証拠にする。RPC の agent dir は環境変数のエコーに過ぎないため、これ自体を根拠にしない。一時 HOME の `~/.spirits/agent` には赤化した fixture を置いておき、全起動の前後で内容と更新時刻が変わっていないかを指紋比較して `existingAgentDirUnchanged` に記録する。

### アセットと環境

同梱 `SKILL.md` が raw Markdown として bundle に含まれること、`SPIRITS_CODING_AGENT_DIR` の隔離 agent dir への固定、`PI_CODING_AGENT_DIR` の無視、`PI_PACKAGE_DIR` の decoy 耐性、`--help` が隔離 HOME の外を変更しないこと、API キーと proxy が残ることを確認する。bundle 内の host 版が専用 Pi artifact の版と一致し、別 SDK の版を報告しないことも確認する。

### role / clear / model

role、`/clear`、`/model` の目的を専用 Pi で個別に観測する。判定はすべて RPC と fake provider が受けたリクエスト本体から取り、Node による session ファイルの読み取りは行わない。

- role … skill コマンドで strong フェーズに入ったリクエストがどの物理モデルで流れたかを fake provider の受信リクエストから読む。稼働状況の行は `/spirits-role status` を RPC で駆動し、host が受けた `notify` の文言そのもので判定する（`routing:` / `lock:` / `step:` / `normal:` / `strong:` のいずれかが欠ければ `unavailable`、通知が無ければ `not-run`）。ランナーが発話した最後のリクエストが status の報告なので、`step:` と `last request:` も読める状態になる。role 語彙は `/spirits-role <role>` が次に流すリクエストのモデルとして観測する。badge はターミナル上の表示そのものは読めないが、描画は `ui.setStatus()` の RPC なので、host が受けた `setStatus` の本数と文言が観測になる。モデル名の隣ではなく拡張 status line に出るという差異を残して `limited` にする。
- `/clear` … 実行前に `/spirits-clear` のない session でマーカー入りの発話を 1 つ、コマンド実行後にもう 1 つ発話し、コマンド後のリクエスト本体が後マーカーを含み前マーカーを含まないかを fake provider から読む。session ID・会話エントリ数・TODO エントリ数は probe 拡張の `/compat-purpose-state` に RPC で読み取らせ、実行前後で比較する。session ファイルは意図的に全メッセージを残すので、エントリ数だけを持って会話が消えたと判定しない。
- `/model` … 1 本の launch を stage で駆動する。`/spirits-role normal model <ref>` → `/spirits-role normal thinking <level>`（各行が `ctx.reload()` を呼ぶ）→ `set_model` で `spirits/auto` を選ぶ → 発話、という順序のあと、fake provider が受けた要求本文の `model` と reasoning level を読むのが thinking level の判定で、`pi.setThinkingLevel()` は使わない（fake provider の 2 モデルは `reasoning: true` なので level が本文に出る）。保存の成否は、コマンドの `ctx.reload()` のあとに再生成された runtime が `pi.getSettings()` で読み返した値で判定する。Node によるファイル読み取りは、Pi が実際に読み込んだ既定値の代用にしない。
- セッションのモデル選択 … `set_model` の応答が返したモデルと、`get_state` が返した session のモデルを比較する。読むのは振り分け用モデルの要求が落ち着いた後で、`set_model` と同じ stage で即 `get_state` を読むと session が開始時に選んでいたモデルが返る（選んだ値そのものは `set_model` の応答に出る）。ロールの対象の行とは別の行で、`spirits/auto` が選ばれていれば十分で、どの物理モデルに解決されたかは問わない。
- 設定一覧と公式 `/model` の既定保存は RPC で駆動できないので、その目的は理由を添えて `not-run` にする。`unavailable` は機能の欠落、`not-run` は計測経路の欠落であり、混ぜない。

コマンド一覧に掲載されていないことだけで組み込み機能の不存在を判定せず、観測できない目的は `not-run` にする。各目的の状態は `available` / `limited` / `unavailable` / `not-run` で記録し、代替案と差異は目的定義に一度だけ持ち、行と観測の両方へ写す。

状態の意味は次のとおりで、行と観測の両方に同じ規則が当たる。

- `available` … 目的がその経路で満たされ、利用者の目に見える違いもない。
- `limited` … 目的は満たすが、目に見える挙動が違う。理由を行の `difference` に書く。
- `unavailable` … 目的が満たされない。観測できた失敗なので `not-run` とは区別する。
- `not-run` … 観測できなかった。理由を detail に書く。

**観測手段の制約は `limited` の理由にしない**。「RPC が thinking level を返さない」は Pi の機能の欠けではなく計測経路の制約なので、detail に書き、状態は目的の成否で決める。成否そのものが読めないなら `limited` ではなく `not-run` である。代替手段で満たした観測は detail に `alternative` を語として含め、行は `alternative` と `difference` を必ず持つ。`not-run` の行は持たなくてよい。検証関数は `not-run` 以外の行にこの 2 つが揃っていること、`limited` の行が `None` で始まらない差異を挙げていること、観測した目的の detail に `alternative` が含まれていることを確認する。

マトリクスの行は目的観測から導出する。観測しなかった目的の行は `unavailable` ではなく `not-run` になり、行と目的の状態が矛盾しないことを検証関数で確認する。

### `/spirits-clear` の境界の後

境界はリクエストから会話を削り続ける。だから「その後ろで context を組み直すもの」ごとに、境界がまだ効いているかを実測する。5 つは必須観測に入っており、公式実行で `confirmed` でなければ `compatibilityMet` は false になる。判定に使うのは fake provider に届いた本文のマーカー、probe 拡張が `ctx.sessionManager.getEntries()` から書き写した compaction entry の `summary` と `fromHook`、同じく probe 拡張が記録した session ファイルの 3 つだけ。RPC の `get_entries` は compaction entry を返さないので、要約と作者はセッションを書いているプロセスの側で読むしかない。pi が自分で要約するときの prompt は 2 形ある ( span の要約と split turn の prefix の要約) ため、どちらが届いても「肩代わりしていない」と読めるようにする。

| 項目 | 駆動 | 期待 |
|---|---|---|
| `clear boundary automatic compaction` | `settings.json` に `compaction: { enabled: true, keepRecentTokens: 1, reserveTokens: 1024 }` を書き、fake provider は後マーカーの入った最初のリクエストだけで大きい usage を返す。pi は turn の終わりに閾値を見るので、発火は clear の後ろに来る。1 回きりにするのは、後続のリクエストが同じマーカーを持っていて 2 回目の compaction が走らないようにするため | 境界の後で発火した compaction が拡張の書き込んだ entry で ( `fromHook: true`、要約は clear 用の固定文)、要約のためのモデル呼び出しが 0 件で、その後のリクエストに前マーカーが戻らない |
| `clear boundary manual compaction` | RPC `compact` を 2 通り。消した対話が要約範囲に残る場合と、境界より後ろの対話しかない場合 | 前者は肩代わりして要約 0 件、後者は肩代わりせず Pi 自身の要約ができる。pi が「Nothing to compact」「Already compacted」で断った場合は `not-run` |
| `clear boundary fork` | 境界入りのセッションを `--session <file>` でシードし、RPC `fork` に境界より後の user entry を渡す | 新しい session ファイルになり、そのセッションのリクエストに前マーカーが戻らない |
| `clear boundary tree move` | RPC にツリー移動の command は無いので、probe 拡張の `/compat-purpose-navigate <entryId>` から `ctx.navigateTree()` を呼ぶ | 境界より前へ leaf を移すと前マーカーがリクエストに復活する。docs の「境界より前に移るとフィルタが外れる」どおりの挙動 |
| `clear boundary resume` | シードした session ファイルを `--session <file>` で別プロセスとして開き直す | 前マーカーがリクエストに出ない |

シードは runner が決めたパスのセッションファイルに作るので、fork も resume も同じパスを指定して開き直す。`ctx.sessionManager.getSessionFile()` はセッションがまだファイルを持っていないと `undefined` を返すため、パスの根拠は runner 側になる。隔離 agent dir に session ファイルが増えるだけで、判定済みの既存 agent dir 不変の検査とは無関係である。RPC にも拡張 API にも操作が無い項目は `not-run` にし、観測のための足場を新しく作らない。
