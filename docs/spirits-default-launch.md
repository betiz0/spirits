# 既定の起動経路 (managed)

`spirits` を打つと **managed** が起動する。managed は公式 Pi の固定成果物に spirits 拡張 bundle を `-e` で読み込ませた経路で、既定の保存先は `~/.spirits/agent` である (`--agent-dir` と `SPIRITS_CODING_AGENT_DIR` で変えられる。下の「保存先を決める規則」)。設定・セッション・認証・外部拡張はそのまま読む。Pi 内蔵経路は削除済みで、`~/.spirits/bin` には起動役しか入らない。

## 何が動くか

| 項目 | 挙動 |
|---|---|
| 起動するもの | `~/.spirits/managed-pi/current` の同梱 Bun で npm エントリーポイント (`pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`) を起動し、`--no-env-file` と空の `current/bunfig.toml` を `--config` で渡す。拡張 bundle は `current/spirits-extension.js` |
| agent dir | `--agent-dir <dir>` > `SPIRITS_CODING_AGENT_DIR` > `~/.spirits/agent` の順 (下記の「保存先を決める規則」) |
| CLI 引数 | そのままホストへ (`--continue`、`--resume`、`--session`、`--session-dir`、`--export`、`--agent-dir` など)。読み取りだけで書き換えない |
| サブコマンド | `spirits update`、`spirits managed-pi`、`--version` / `-v` |
| 初回起動 | agent dir のバックアップを 1 回だけ取ってから起動 |
| 起動ヘッダー | 拡張がホストの header API で描く。アート・`spirits v<版>`・キーヒント |
| role 表示 | 拡張の status line（[spirits-managed-pi.md](spirits-managed-pi.md) の「已知の制約」） |

起動役自体も、一式の検証済み Bun で実行する。シェル入口は JS を開始する前に、`current` が期待する set id を指し、`<set>/bun` と空の `<set>/bunfig.toml` の digest がリリースの記録と一致することを確認する。一式がない、または旧形式の set は、同じリリースのチェックサム検証済み Bootstrap で準備する。現行形式の Bun / 空設定の改変は、ネットワークや helper 取得を使わず JS と Pi の双方を起動せず refusal する。runtime 外の破損は起動役 JS の既存検証で Pi を拒否する。完全一致の `spirits managed-pi repair` だけは、壊れた Bun でも検証済み Bootstrap の既存 repair 経路を使う。

JS は一時ファイルとして実体化し、`<current>/bun --no-env-file --config=<current>/bunfig.toml run <一時 JS> -- <利用者の引数...>` で起動する。Bun がスクリプト後の先頭 `--` を消費するため、呼び出し側の `--` を保つ挟み込みの `--` を一つ付ける。利用者の引数・標準入力・終了コードは保ち、一時ファイルは通常終了とシグナル終了で削除する。起動役 JS と host の双方で、利用者のプロジェクトの `.env` / `.env.local` / `.env.<NODE_ENV>` と `bunfig.toml` の preload を読み込ませない。

`spirits install` / `remove` / `uninstall` / `list` / `config` / `auth` / `mcp` の host コマンド語は、そのまま host のコマンドとして実行される。host は自分の先頭引数でのみコマンドを振り分け、拡張引数を語より前に付けた起動（`-e <bundle> list`）は model への入力になり、語の後に付けた起動（`list -e <bundle>`）は `Unknown option -e for "list"` のオプションエラーになる（固定 host の Pi 1.5.0 で実測）ため、これらの語の起動では拡張 bundle の読み込み引数を付けない host を既定経路で起動する。語とその以降の引数は途中の `--` も含めて書き換えずに渡り、終了コードは host のそのまま、保存先は通常の「保存先を決める規則」に従う。語表は `HostDescriptor.commandWords` が持つ。第一引数が語でない起動（`spirits --agent-dir <dir> list` など）と `--` の後に置いた語は従来どおり拡張 bundle を付けた起動で、host は model への入力として扱う。host 自身の `update` は語表に含まれない（起動役が自己更新を所有するため、host の `update` は host 実行ファイルで打つ）。詳細は [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md) の「旧版の利用者への注意」。

`SPIRITS_CODING_AGENT_SESSION_DIR` は既定経路では固定しない。Pi はこの変数を「session ディレクトリそのもの」として扱い、既定値の `<agent dir>/sessions/<エンコードした cwd>/` を使わなくなるため、既定経路で固定すると既存のセッション配置が変わってしまう。継承値があればそのまま子に渡る（fork と同じ）。

## 保存先を決める規則

専用 Pi は `--agent-dir <dir>` を「後から `SPIRITS_CODING_AGENT_DIR` を上書きする」形で適用する (Pi 1.7.0 で追加され、固定している 1.10.0 で実測。1.6.0 には無い語)。そのまま放置すると、初回バックアップがコピーする dir と host が実際に開く dir が食い違う。既定経路は host と**同じ規則**で保存先を決める。引数は読み取りだけで、削除も複製も並び替えもせずにそのまま host へ渡す。

- **優先**: `--agent-dir <dir>` > `SPIRITS_CODING_AGENT_DIR` > `~/.spirits/agent`。
- **読む列**: 専用 Pi に渡す引数列、つまり起動役が自分の先頭で受け取る `--` を除いたうしろの列。`spirits -- --agent-dir <dir>` は効く (先頭の `--` は除かれて host にも届く)。列の中の最初の `--` で走査を止めるので、`spirits -- -- --agent-dir <dir>` は効かず、host 側でも prompt として扱われる。
- **複数指定**: 最後の値が勝つ。
- **展開**: `~` と `~/...` は home、`file://...` はパスへ変換し、相対は起動時の作業ディレクトリから絶対化する。`SPIRITS_CODING_AGENT_DIR` の値も `~`・`~/...`・`file://` は同じ展開をするが、相対は絶対化しない (host の `getAgentDir()` も絶対化しないため、実体は host と一致する)。
- **読まない形**: 値を伴わない `--agent-dir` と `--agent-dir=<dir>` は保存先として読まない。前者は host が `Error: --agent-dir requires a directory` で終了するため**バックアップも実行済み記録も増えない** (使われない dir を退避しない)。後者は「指定の無い起動」と同じなので既定 dir に対する通常の初回退避が起きる。起動役が host のエラー文を再現することはない。
- **子プロセスへの先行注入はしない**: 解決した値は初回バックアップの対象と失敗時の案内にだけ使い、child env に入れる agent dir は環境変数か `~/.spirits/agent` のままである。保存先はその引数から host が決める。

`old name` の `PI_CODING_AGENT_DIR` は従来どおり保存先の指定として読まない。

## 一式の導入

managed の一式（公式 Pi と拡張 bundle）は、**起動役のバイナリと同じリリース**から入る。最新リリースではない。

- `spirits update` … 実行ファイルを更新した後、同じリリースの manifest から一式を取得して `~/.spirits/managed-pi` に入れる
- `scripts/install.sh` … 新形式のシェル入口では、配置前に `spirits-bootstrap-linux-x64` と `.sha256` を一時ディレクトリへ取得・検証し、起動役を原子的に配置したあと `prepare` で同じタグの manifest から導入する。helper は残さない。`VERSION` で managed 導入を備えた実在の旧コンパイル済みリリース（例: 0.8.14）を明示した場合は、そのリリースの検証済み実行ファイルによる `managed-pi install` を維持し、helper は要求しない。新形式の helper 取得・検証失敗を旧形式への切り替え条件にはしない。同版の再実行で一式が無い場合も同じ経路を使う
- 初回の `spirits` 起動 … 一式が無ければ、そのバイナリのリリースから取得して導入する

初回起動が落とするもの: Pi の npm 依存ツリー (`pi-node-modules.tar.gz`)、同梱 Bun (`bun.tgz`)、spirits の拡張 bundle。導入後の一式は、展開した `pi/` と `bun`、取得した 2 つの tarball を置きっぱなしにしたものになる。tarball のバイト数と導入後の一式のサイズはリリースごとに [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md) の「実測の記録」で測る。後の起動は一式をローカルで検証するだけである。

一式が無く、取得もできなかった場合は黙って別のホストを起動しない。理由、`spirits managed-pi repair`、取得元を表示して非ゼロで終わる。

## バックアップ

既定経路で managed を**初めて起動する前**に、**その起動で host が実際に使う agent dir** を `~/.spirits/backups/agent-<UTC 時刻>/` へコピーする。実行した事実は `~/.spirits/managed-pi/agent-backup.json` に** agent dir ごと**に記録され（実体パスで識別）、同じ dir に対しては 2 回目以降取らない。`--agent-dir` や `SPIRITS_CODING_AGENT_DIR` で別の dir を指したときは、その dir の初回としてバックアップが取られ、`~/.spirits/agent` はコピーされない。コピーするルートは実行済み記録のキーと同じ**実体** (`realpath`、存在しなければ resolve した path) なので、選択先そのものが symlink のときはその実体を退避する (実体へ至る別の指定では 2 回目は取らない)。導入前の single-dir 記録は自動で引き継がれる。

- ファイルとディレクトリのパーミッションは保存される。
- シンボリックリンクは**たどらずリンクのまま**保存し、見つけたリンクと参照先を一覧で表示する（例: `skills -> /home/me/.pi/agent/skills`）。参照先のファイルはコピーされない。
- 保存先とコピーしたサイズが表示される。
- agent dir がまだ存在しなければ何もコピーせず、記録だけ残す。
- **バックアップに失敗した場合は起動しない。** 理由を表示して非ゼロで終わる。記録も残らないので、次回の起動で再試行する。

圧縮はしない。リストアが `cp -a` 1 回で済むほうが、戻せなくなる状況よりマシだからである。

### 戻し方

```sh
# 1. spirits を終了する
# 2. 現在の agent dir を退避する
mv ~/.spirits/agent ~/.spirits/agent.after-managed
# 3. バックアップを戻す
cp -a ~/.spirits/backups/agent-2026-11-10T09-12-33Z ~/.spirits/agent
```

リンクの参照先（`skills` など）はコピーされていないので、バックアップを戻した後も元の場所を指したままである。個別に確かめるなら:

```sh
find ~/.spirits/backups/agent-2026-11-10T09-12-33Z -type l -exec ls -l {} +
```

## 前のリリースへ戻す

環境変数で経路を切り替える手段は無い。戻すときは実行ファイルごと戻す。

正本は [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md) の Rollback 節にあり、以下は同じ順序・同じ検証対象の簡略版である（コマンド列を二重管理しないため、細部は正本に従う）。

```sh
# 1. spirits を終了して ~/.spirits/bin を退避する
cp -a ~/.spirits/bin ~/.spirits/bin-backup-$(date -u +%Y%m%dT%H%M%SZ)

# 2. 直前のリリースから実行ファイル・manifest・bundle を取る
RB=/tmp/rollback-<直前の版>; rm -rf "$RB"; mkdir -p "$RB"
gh release download spirits-v<直前の版> --repo betiz0/spirits \
  --pattern 'spirits-linux-x64' --pattern 'spirits-linux-x64.sha256' \
  --pattern 'spirits-managed-pi-manifest.json' --pattern 'spirits-managed-pi-manifest.json.sha256' \
  --pattern 'spirits-managed-pi-extension.js' --pattern 'spirits-managed-pi-extension.js.sha256' \
  --dir "$RB"

# 3. 検証が通るまで何も差し替えない（失敗したらここで終わり。配置も導入も走らない）
(
  cd "$RB" &&
  sha256sum -c spirits-linux-x64.sha256 &&
  sha256sum -c spirits-managed-pi-manifest.json.sha256 &&
  sha256sum -c spirits-managed-pi-extension.js.sha256
) || { echo "Rollback を中止した: SHA256 の検証が失敗した" >&2; exit 1; }
cp "$RB/spirits-linux-x64" ~/.spirits/bin/spirits && chmod 755 ~/.spirits/bin/spirits

# 4. 検証した manifest を明示して一式を作り直す（既定解決や環境変数の残値に左右されない）
SPIRITS_MANAGED_PI_MANIFEST_URL="file://$RB/spirits-managed-pi-manifest.json" \
  ~/.spirits/bin/spirits managed-pi install --version <直前の Pi 版>

# 5. 起動役の版と一式が指す host 版の両方を確認する
spirits --version && spirits -- --version
```

実行ファイルだけ戻すと、`spirits managed-pi repair` が導入済み set の `manifest.json` を基準に新版の一式を再導入し得る。起動役と一式は同じリリースにそろえる。`rm -rf ~/.spirits/managed-pi` は使わない: 隔離経路の設定・セッション（`managed-pi/agent`）まで消え、取得が失敗すると動作する一式も残らないことが隔離 HOME の実測で分かっている。install は `releases/<setId>` と `current` だけを扱い、`agent` には触れない。

`~/.spirits/agent` は `bin/` の外なので、戻し操作そのものの影響は受けない。隔離経路の設定・セッション（`~/.spirits/managed-pi/agent`）も上の手順では対象にしない。ただし「データが消えないこと」と「新版が書いたデータを旧版が読めること」は別の話で、後者は実測していない。新版が agent dir を使った後の Rollback では、先に `~/.spirits/agent` をコピーしてから旧版を起動する。手順全体とフォーク Era の実行ファイルの作り方は [`docs/spirits-host-upgrade.md`](spirits-host-upgrade.md) の Rollback を見る。

## 一式が壊れたとき

検証を通らない（チェックサムが合わない、`installed.json` が読めない、bundle が書き換わった）ときは、自動で取り直さない。`spirits managed-pi repair` を実行すると、導入済み set の `manifest.json`（導入時に取得元を絶対 URL へ解決して保存してある）と同じ組を再取得して検証し、`current` を置き換える。リリースの解決はしない。

```sh
spirits managed-pi repair        # 導入済み set の manifest から同じ組を取り直して検証
spirits managed-pi update        # 起動役バイナリのリリースの組を入れ直す（最新リリースではない）
```

どちらも失敗したときは理由と取得元を表示して非ゼロで終わる。agent dir と `~/.spirits/bin` は書き換えられない。

## 隔離経路 `spirits managed-pi`

`spirits managed-pi` は残っている。保存先を `~/.spirits/managed-pi/agent` に固定し、既存 agent dir との一致・symlink・`--session` / `--fork` / `--session-dir` / `--export` / `--agent-dir` を起動前に拒否するガードもそのままだ。

ただしガードが効くのは**この隔離経路だけ**である。既定経路は `~/.spirits/agent` を使うことが目的なので、これらの拒否を適用しない。隔離経路は互換性ランナーとテストの土台として置いてあり、通常の利用は既定経路を使う。詳細は [spirits-managed-pi.md](spirits-managed-pi.md)。

## 試用環境で作ったセッションを `~/.spirits/agent` に戻す

`~/.spirits/managed-pi/agent` で試用中に作ったセッションを、本番の agent dir に移す手順はこれ。**自動では行わない。**

```sh
# 1. 現在の ~/.spirits/agent のバックアップ（上記と同じ形式で手で取る）
cp -a ~/.spirits/agent ~/.spirits/backups/agent-$(date -u +%Y-%m-%dT%H-%M-%SZ).before-trial-merge

# 2. session ファイルだけ選ぶ。全ディレクトリをまとめて上書きしない
ls -lt ~/.spirits/managed-pi/agent/sessions/*/ | head

# 3. 1 プロジェクト分の session を、対応する cwd のディレクトリ名でコピーする
mkdir -p ~/.spirits/agent/sessions
cp -a ~/.spirits/managed-pi/agent/sessions/--home-me-project-- ~/.spirits/agent/sessions/

# 4. settings.json / auth.json はまとめて上書きしない。必要なキーだけ写す
diff <(jq -S . ~/.spirits/managed-pi/agent/settings.json) <(jq -S . ~/.spirits/agent/settings.json)
```

- `sessions/` の下のディレクトリ名は cwd をエンコードしたものであり、同名ディレクトリがある場合は既存ファイルを消さないよう `cp -n` を使う。
- `settings.json` は既存のキー（`enabledModels` など）をまとめて上書きしない。`models.strong` / `models.role` / `defaultProvider` / `defaultModel` / `defaultThinkingLevel` だけを写す。
- `auth.json` は認証情報なので、コピーより `spirits` 側でログインし直すほうが安全な場合がある。
- `bundled-skills/` と `extensions/` は移行しない。起動時に作り直される／元の場所にあるべきものだから。
- 移した session は既定経路で `spirits --session <file>` または `--continue` で開けることを確認してから、`~/.spirits/managed-pi/agent` を削除する。

## データの互換性

agent dir を読む経路は 1 つになった。fork 時代に測った往復の記録は [docs/agent-data-compat/](agent-data-compat/README.md) に歴史的証拠として残る（既定経路の形で測った結果が `docs/agent-data-compat/default-route/` にあり、23 項目のうち bidirectional 18 / one-way 1 / not-run 4）。`not-run` は headless な書き込み経路が product に無かったことの記録で、失敗ではない。one-way は `pi.virtual-model-state` だけで、managed 側が将来分を書かない代わりに読むことはできる。

実測に使ったランナーは削除済みなので、現在の互換性の証拠は互換性ランナーの公式モードが出す。

```sh
bun scripts/build-managed-pi-inputs.ts --version <版> --out dist
bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root <公式 npm tarball と bun.tgz の dir> --commit HEAD --out /tmp/compat/result.json
```

完了確認は `Compatibility met` が真、`failed` が 0 件、必須観測の `limited` / `unavailable` / `not-run` を成功として数えないこと。実データで確かめるときは上記のバックアップを自分で取ったうえで、`~/.spirits/managed-pi/agent` を使う隔離経路で行う。
