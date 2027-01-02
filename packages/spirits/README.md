# spirits

Pi の拡張として動作する spirits のパッケージ。M1 では永続 TypeScript REPL ツール `tsrepl` を提供する。

`packages/spirits` はルートの npm workspace から除外した自己完結の Bun パッケージ。ルートの npm / vitest / CI の対象外で、`bun test` と `bun run check` で検証する。配布は Linux x86_64 向けの POSIX sh 起動役 + 埋め込み JS payload + 移行用 Bootstrap + 組み込みテーマ資産 + `scripts/install.sh`。

## インストール

Linux x86_64(glibc)向けのシェル入口と JS payload、移行用 Bootstrap を GitHub Releases で配布する。タグは `spirits-v*`(例: `spirits-v0.1.0`)で、pi 本体の `v*` タグとは分離している。リポジトリが公開されている前提。

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
```

`install.sh` は `main` の版が配られる。新形式のシェル入口では、配置前に `spirits-bootstrap-linux-x64` と `.sha256` を一時ディレクトリへ取得・検証し、起動役を原子的に配置したあと `prepare --install-current` で同じタグの managed 一式を導入する。helper は残さず、PATH の Bun・npm・registry も不要。スクリプトはリリース成果物の名前・形式マーカーと checksum に依存し、取得・検証に失敗した場合は配置しない。`VERSION` で managed 導入を備えた実在の旧コンパイル済みリリース（例: 0.8.14）を明示した場合は、そのリリースの検証済み実行ファイルによる `managed-pi install` を維持し、helper は要求しない。新形式の helper 取得・検証失敗を旧形式への切り替えにはしない。

バージョンを指定する場合(タグ `spirits-v0.1.0` を使う):

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | VERSION=0.1.0 sh
```

`~/.spirits/bin/spirits` に配置される。root 権限は不要。`~/.spirits/bin` が `PATH` に無い場合、インストーラは追記行を表示する(`.bashrc` などの自動編集はしない):

```sh
export PATH="$HOME/.spirits/bin:$PATH"
```

テーマはホストの artifact が提供する。インストーラは `~/.spirits/bin/theme/` を配置しないし、テーマ資産を要求もしない(実測: `install.test.sh` の「a fresh install creates no theme directory」と「the installer never requests the attached assets」)。旧版が置いた `~/.spirits/bin/theme/` はそのまま残り、再実行でも内容は変わらない(実測: 「VERSION re-place keeps the old theme directory content」)。使われないので削除して構わない。

リリースは旧版の自己更新との互換のために `dark.json` / `light.json` とそれぞれの `.sha256` を添付し続けるが、現行の起動役・インストーラ・自己更新はそれらを使わない。旧版の自己更新はそれを使う (実測: `spirits-v0.7.2` の実行ファイルで更新すると `Updated spirits from 0.7.2 to …` のあと `~/.spirits/bin/theme/` に 2 ファイルが置かれた)。

## 手動ダウンロードと検証

pipe to sh を使いたくない場合:

```sh
VERSION=0.1.0
BASE="https://github.com/betiz0/spirits/releases/download/spirits-v${VERSION}"
curl -fsSL -o /tmp/spirits-linux-x64 "$BASE/spirits-linux-x64"
curl -fsSL -o /tmp/spirits-linux-x64.sha256 "$BASE/spirits-linux-x64.sha256"
(cd /tmp && sha256sum -c spirits-linux-x64.sha256)
mkdir -p ~/.spirits/bin
mv /tmp/spirits-linux-x64 ~/.spirits/bin/spirits
chmod 755 ~/.spirits/bin/spirits
```

初回起動ときに固定したホストの一式が必要で、そのときはネットワークを使う。欠落・旧形式の set は同じリリースのチェックサム検証済み Bootstrap が準備する。手動配置でも `spirits managed-pi install` を実行すれば同じ規則で取得・検証される。

すべての checksum を検証してから配置する。失敗した場合は何も配置しない。

## バージョン確認

```sh
spirits --version   # spirits 0.1.0 (Bun 1.5.0)
spirits -v          # 同じ出力
```

spirits の版は起動役に埋め込まれた版で、Bun の版はコンパイラに内包された版ではなく、起動役 JS を実際に実行した検証済みの一式の Bun が報告する版である。

## 更新

インストール済みの起動役は `spirits update` で最新の stable リリース(`spirits-v*`、draft / prerelease を除く)へ置き換えられる:

```sh
spirits update           # 最新 stable へ置き換える
spirits update self      # 同じ意味を明示した形
spirits update --force   # インストール済みが最新でも再取得して置き換える
```

受け付けるのはこれらの形だけ。`--all`、`--extensions`、`--models`、`-h`、未知のオプション、`self` / `pi` 以外の位置引数は案内して非ゼロで終了する。host の package と model catalog の更新は host 実行ファイルの `update`、ホストと拡張 bundle の更新は `spirits managed-pi update` が行う。

置き換えは SHA256 検証の後、インストール先と同じディレクトリ内の一時領域から rename で行う。取得する成果物は実行ファイルと `.sha256` だけで、テーマ資産は取得しない(テーマはホストの artifact が提供する)。

同版のときは `spirits <version> is already up to date` を表示して実行ファイルを置き換えず、インストール済みが最新 stable より新しい場合(prerelease など)も置き換えない。いずれの場合も実行ファイルのあとの managed の一式の導入は行う。`PI_OFFLINE` が `1` / `true` / `yes`(大文字小文字を区別しない)のときはネットワークにアクセスせず拒否する。

更新の HTTP 要求は無通信が 10 秒続くと失敗する。`SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` に正の整数(秒)を設定すると上限を変更できる。未設定または正の整数でない値は 10 秒になる。

`install.sh` の再実行も引き続き更新手段。最新解決時はインストール済みの `--version` を確認し、同版ならダウンロードを省略して `spirits <version> is already up to date` を表示する。判定できない場合と版が異なる場合は実行ファイルを配置する。意図的な再配置には `VERSION=x.y.z` を指定する(同版でも常に再ダウンロードする)。

0.1.0 のバイナリは `spirits update` を持たないため、0.1.0 からは `install.sh` の再実行が 1 回必要。それ以降は `spirits update` が使える。

テーマの修復をうたう案内は古い文書のもので、現行の自己更新はテーマを扱わない。0.7.x 以前の自己更新はテーマ資産を取得していたため、その版で更新すると `~/.spirits/bin/theme/` に 2 ファイルが置かれる。現行のバイナリに置き換えた後は使われない。

実行ファイルの更新後、`spirits update` は**同じリリース**の manifest から managed の一式を取得して `~/.spirits/managed-pi` に導入する(最新リリースの manifest ではない)。置換を行わなかった同版・新版インストール済みの場合も同じ規則で取得する。一式の取得・導入が失敗したときは理由と `spirits managed-pi repair` と旧版への戻し方を表示して非ゼロで終わるが、配置済みの実行ファイルはそのまま残る。旧版への戻し方の手順は [docs/spirits-host-upgrade.md](../docs/spirits-host-upgrade.md) に書く。

## アンインストール

削除に使うコマンドを案内する(ファイルは自動削除しない):

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh -s -- --uninstall
```

出力される `rm` コマンドでバイナリ、managed の一式 `~/.spirits/managed-pi/`、agent dir のバックアップ `~/.spirits/backups/`、データディレクトリ `~/.spirits/agent/` を削除する(旧版が置いた `~/.spirits/bin/theme/` は案内に含まれない。手動で削除する)。データディレクトリには設定・セッション・外部拡張が含まれるため、必要ならバックアップしてから削除する。`~/.spirits/bin` を `PATH` に追加した行は shell rc から手動で消す。

## 既定の起動経路 (managed)

`spirits` は既定で managed を起動する。公式 Pi の固定成果物に spirits 拡張 bundle を読み込ませた経路で、保存先は従来と同じ規則で決まるため、設定・セッション・認証・外部拡張はそのまま引き継がれる。CLI 引数は `--` なしでそのまま Pi に渡る(`--continue`、`--resume`、`--session`、`--fork` など)。

初回の managed 起動の前に、agent dir のバックアップを 1 回だけ `~/.spirits/backups/agent-<UTC 時刻>/` へ取る(シンボリックリンクはたどらずリンクのまま保存し、リンクと参照先を表示する)。バックアップに失敗した場合は起動せず、理由と `spirits managed-pi repair` と旧版への戻し方を出す。手順と復元は [docs/spirits-default-launch.md](../docs/spirits-default-launch.md)。

## 設定ディレクトリ

`~/.spirits/agent/` を使う(環境変数 `SPIRITS_CODING_AGENT_DIR` を設定している場合はそちらを優先)。セッション・認証・設定のほか、外部拡張は `~/.spirits/agent/extensions/` に置く。インストール先 `~/.spirits/bin/` とは別のディレクトリ。既定経路の managed も同じ規則を使う。

**BREAKING**: 旧名 `PI_CODING_AGENT_DIR` は保存先の指定として読まない。既定パス `~/.spirits/agent/` は変わらないため、既存データはそのまま使われる。

## テレメトリ

install レポートの送信と pi 名義の provider attribution ヘッダは既定で無効。有効化は環境変数 `PI_TELEMETRY=1` の明示指定のみで、`settings.json` の `enableInstallTelemetry` で有効にしても既定の無効化に上書きされて効かない。

## rlm(子エージェント呼び出し)

tsrepl のセルから `await rlm(prompt, opts?)` で子エージェントを同期的に起動できる。戻り値は子の最終アシスタントメッセージの文字列。

シグネチャ: `rlm(prompt: string, opts?: { maxDepth?: number, parallel?: boolean }): Promise<string>`

- 深度: ルートを 0 とし、子とその子孫に適用される上限は既定 2。`opts.maxDepth` はルートからの絶対深度で、上限を引き下げる方向にのみ働く(継承値より大きい値は継承値へクランプされる)。深度が上限以上のセッションから呼ぶと、上限値を含む例外になる。ルートの上限 2 を変更する手段はない。
- ツール呼び出し上限: 1 回の `rlm` 呼び出しあたり、子のモデル発行ツール呼び出しは既定 100 回まで。101 回目で子を打ち切り、上限超過の旨と部分テキストを途中結果サマリとして返す。
- 直列化と並列実行: `parallel` 未指定または `false` の `rlm` は同じ REPL で 1 つずつ実行される(`Promise.all` でも直列)。待ち時間は合計され、`parallel: true` の呼び出しとは互いに待ち合わせない。`parallel: true` は読むだけの子エージェントに使い、同じ REPL で同時に最大 4 つまで動かす(4 は固定値、5 つ目からは空きを待つ)。
- 中断: セルの timeout と呼び出し元の中断は子にも伝播する。セルの timeout は子の実行時間にも適用されるため、長い処理では `timeout` を大きく指定する(最大 120000ms)。
- 認証: 子の認証は親と同じエージェントディレクトリ(`SPIRITS_CODING_AGENT_DIR` 指定時はそちら)の認証情報・モデル定義と環境変数に限る。`--api-key` で与えた認証と、拡張が登録したプロバイダは子に継承されない。
- 子のリソース: 子は cwd を親と共有し、モデル(親に thinking level があればそれも)を継承する。子の有効ツールは `tsrepl` だけで、親の REPL 変数は見えない。拡張・skill・プロンプトテンプレートは読み込まず、AGENTS.md などのコンテキストファイルは読み込む。
- `rlm` の利用には親セッションのモデルが必要。未設定の場合、子は生成せず例外になる。

### rlm_usage エントリ

`rlm` の呼び出し 1 回につき 1 件、ルートセッションの JSONL へ `rlm_usage` カスタムエントリが記録される。

| フィールド | 内容 |
|---|---|
| `depth` | 子の深度(呼び出し側 + 1、1 以上)。ルートセッション自身は 0 |
| `sessionId` | 子セッションの識別子(子を生成しなかった場合は null) |
| `provider` / `modelId` | 親のモデル(未設定なら null) |
| `tokens` | input / output / cacheRead / cacheWrite / total |
| `cost` | 子のコスト |
| `durationMs` | 呼び出し開始から戻るまでの経過時間(直列化・parallel スロットの待ち時間を含む) |
| `outcome` | `completed` / `aborted` / `budget` / `error` |

集計規約: 1 セッションの総コスト / トークンは「ルートセッション自身の usage + そのセッションの JSONL にある全 `rlm_usage`」とする。子はインメモリで自身の usage だけを含むため、二重計上は起きない。`rlm_usage` は LLM のコンテキストには送られない。

## Continual harness(メモリ / goal / スキル / code-mode プロンプト)

`tsrepl` のセルから、セッションを跨ぐメモリ、ゴール、スキル、code-mode プロンプトを操作できる。

### メモリ(`note`)

`await note(text)` で、タイムスタンプ付きの 1 行を `~/.spirits/agent/memory/notes.md` へ追記する。`text` 内の改行(`\r\n`、`\r`、`\n`)は半角スペース 1 つに正規化される。文字列でない、または空白のみの `text` はエラーになり、何も書かない。追記先が改行で終わらない場合(手での編集やエージェントの `write` など)は行区切りを補い、新しい行として追記する。成功した `note` は `spirits_memory` カスタムエントリとしてセッションにも記録される(LLM コンテキストには送られない)。

要約は、そのセッションの開始時ではなくエージェント開始ごと(プロンプトごと)に、`memory/` 直下の `*.md` を読み直してシステムプロンプトの `spirits_memory` セクションへ注入する。

- `notes.md` は末尾の 20 行、ほかのファイルは先頭の 20 行を抜粋する。
- 200 行を超えるファイルは「整理候補」としてファイル名と行数を示す(自動削除はしない)。
- 各ファイルの見出しに絶対パスと全文がそのファイルにある旨を含める。全文は注入せず、エージェントが read で読む。
- `memory/` が無い、または `*.md` が 1 つも無い場合はセクションを追加しない。

要約本文の全体は 4000 文字以内に収める。超える場合は、見出し、整理候補、`notes.md`、ほかのファイルの順に優先して残す。

- `notes.md` は新しい行を残して古い行から省き、見出しの行数表示を実際に含めた行数に更新する。
- ほかのファイルの抜粋は後ろ側を切り詰める。
- 切り詰めた場合は末尾に切り詰めた旨を付ける。上限が切り詰めた旨の長さ以下だと旨が付かず、先頭から上限の長さだけが残るため、`SPIRITS_MEMORY_CHAR_LIMIT` は切り詰めた旨より十分大きい値にする。

上限は環境変数で変更できる。正の整数でない値(空文字列、`abc`、`0`、`-1`、`1.5`、先頭が 0 の `05`、符号付きの `+5`、前後に空白を含む ` 5` など)は既定値に戻る。

| 環境変数 | 既定 | 内容 |
|---|---|---|
| `SPIRITS_MEMORY_PREVIEW_LINES` | 20 | 1 ファイルあたりの抜粋行数 |
| `SPIRITS_MEMORY_CHAR_LIMIT` | 4000 | `spirits_memory` セクション本文の文字数上限 |
| `SPIRITS_MEMORY_LINE_LIMIT` | 200 | 整理候補にする行数上限 |

### ゴール(`goal`)

`goal()` は現在のブランチのゴールを返す。明示設定が無ければ、そのブランチの最初のユーザーメッセージを返す。`goal(text)` はゴールを明示設定する。`goal(undefined)` は引数付きの設定として検証され、エラーになる。引数なしの `goal()` だけが取得になる。設定は `spirits_goal` カスタムエントリとしてセッションに残り、`/tree` などで別ブランチへ移るとそのブランチのゴールが返る。`spirits_goal` は LLM コンテキストには送られない。

### スキル CRUD

codemode ツールを `await tool(name, args)` 経由で呼ぶ(モデルへは宣言されない):

| ツール | 引数 | 動作 |
|---|---|---|
| `spirits_skill_save` | `{ name, description, body }` | `~/.spirits/agent/skills/<name>/SKILL.md` に保存(同名は上書き) |
| `spirits_skill_list` | `{}` | スキル名と説明の一覧 |
| `spirits_skill_delete` | `{ name }` | スキルのディレクトリを削除 |
| `spirits_prompt_set` | `{ content }` | code-mode プロンプトを上書き |

スキル名は `^[a-z0-9]+(-[a-z0-9]+)*$` かつ 64 文字以下。`description` は 1024 文字以下(超える場合は保存せずエラー)で、改行や `: ` を含んでも Pi が同じ文字列として読める形で書き出される。スキルの変更は次のセッションまたは `/reload` から有効になる。

`spirits_skill_list` の読み取りは Pi と同じ規則に従う。

- ダブルクォート(JSON 文字列)、シングルクォート(`''` は `'`)、行末コメント付きのプレーンは、Pi が読むのと同じ文字列を返す。
- ブロックスカラー(`>` / `|`)や継続行など読み取れない記法の `description` は空文字列を返し、エラーにしない。
- Pi が文字列として読まないプレーン(`: ` を含む値、真偽値・null・数値など)も空文字列を返す。コメントは空白またはタブの後の `#` から始まる。
- `skills/` 直下のディレクトリへの symlink は一覧に含み、削除はリンクだけを消す。
- 名前の規則に合わないディレクトリ(`My_Skill` など)は、保存・削除と同じ識別子で扱えないため一覧に出さない。

### code-mode プロンプトの上書き

`spirits_prompt_set({ content })` は、現在の実効プロンプトを `~/.spirits/agent/prompts/spirits/code-mode.md.bak` へ保存してから、`~/.spirits/agent/prompts/spirits/code-mode.md` を上書きする。上書きファイルはプロンプトテンプレート探索の対象外(`prompts/` の直下ではない)なので、`/` コマンドには現れない。空・空白のみの `content` は拒否する。

復元するには、上書きファイルを削除してビルトイン既定に戻すか、バックアップをコピーする:

```sh
rm ~/.spirits/agent/prompts/spirits/code-mode.md
# または
cp ~/.spirits/agent/prompts/spirits/code-mode.md.bak ~/.spirits/agent/prompts/spirits/code-mode.md
```

### 子セッションへは注入しない

`rlm` の子セッションには、メモリ要約・code-mode プロンプト・`goal` / `note` は自動で渡らない。子に必要な情報は親が `rlm` の prompt に含める。

## ロールの振り分け(`/spirits-role`)

管理ルートは `spirits/auto` という振り分け用の仮想モデルを 1 つ立て、リクエストを 2 ロールのどちらかに流す。`normal` は通常の応答、`strong` は複雑な依頼向けの強いモデルです。実際のモデル選択・thinking レベル・既定の保存は pi 本体の `/model` が握ったままで、spirits はその上にロールの層だけを乗せる。

| 入力 | 動作 |
|---|---|
| `/spirits-role` | 対話端末では設定一覧、それ以外では `status` と同じ実行報告 |
| `/spirits-role status` | 有効/無効、ロック、現在のステップ、直近の要求、両ロールの解決結果と出どころ、無視した設定値 |
| `/spirits-role normal` / `/spirits-role strong` | セッションのロールをロックする。ロックはステップより強力で、ロックした時点で進行中のステップは終える |
| `/spirits-role <role> model <ref>` | そのロールのモデルを global settings に保存する。`<ref>` は `provider/id` の完全一致、または部分一致 1 件。空白を含む行末までが参照 |
| `/spirits-role <role> thinking <level>` | そのロールの thinking レベルを保存する。`<level>` は pi の語彙(`off` `minimal` `low` `medium` `high` `xhigh` `max`) |
| `/spirits-role <step> role <role|unset>` | ワークフローのステップ中のロールを上書きする |
| `/spirits-role <step> thinking <level|unset>` | ワークフローのステップ中の thinking レベルを上書きする |
| `/spirits-role <role|step> <item> unset` | その設定を削除して既定に戻す |

語の照合は大文字小文字を問わない。解釈できない入力・項目の省略・空の参照・0 件や複数件のモデル参照では何も変更せず、理由だけを出す。設定を書いたあとは `ctx.reload()` するので、その場で次のリクエストから効く。

| 設定キー(global settings) | 内容 |
|---|---|
| `models.role` | ロックの既定。pi の `/model` が保存するキーと同じで、セッション記録が無いときの初期値 |
| `models.normal` / `models.strong` | 各ロールのモデル。`provider/id` の文字列。プロバイダ無しなら既定プロバイダで解決する。文字列でない値は読まずに無視し、`status` に出す |
| `models.thinking.normal` / `models.thinking.strong` | 各ロールの thinking レベル |
| `models.steps.<name>.role` / `models.steps.<name>.thinking` | ステップ別のロールと thinking レベル。`<name>` は一覧のステップ名のみ |
| `defaultProvider` / `defaultModel` | `models.normal` が未設定のときの normal の対象。pi 本体のキーをそのまま読む |

解決の順は、ロールについて ステップ設定 → ステップの既定ロール → セッションのロック（セッションの開始時に `models.role` から初期化する）。thinking について ステップ設定 → ロールの設定 → pi のセッション選択。`models.strong` が未設定・使えないときは無言で normal に落ち、設定済みなのに使えないときだけ run ごと 1 回通知する。`spirits/auto` を選んでいない(物理モデルを直接選んでいる)間は振り分けは行われず、`status` はそれを有効/無効として出す。

`models.steps` のキーは一覧のステップ名だけを受け付ける。手編集で一覧に無い名前や語彙に無い値を書いても効かず、`/spirits-role status` が無視した値として出す。

ステップはスキルとプロンプトテンプレートの一覧から来る。開始コマンドが `pi.getCommands()` に実在すると確認できた入力だけでステップが始まり、一覧の継続指定にしたがって応答が落ち着いてもステップを維持するかどうかを決める。一覧そのものは `src/constants.ts` の `STEP_DEFINITIONS` にある。

設定一覧は対話 TUI 専用の `SettingsList` で、ロック・2 ロールのモデルと thinking・ステップ設定を行として並べる。行の編集はコマンドと同じ書き込み経路を通り、一覧を閉じるときに 1 回だけ `ctx.reload()` する。対話 TUI 以外では一覧を開かない。

詳細と pi 本体の `/model` との対応は [docs/spirits-managed-pi.md](../docs/spirits-managed-pi.md)。

## セッション TODO と `/clear`

### セッション TODO(`manage_todos`)

LLM は `manage_todos` ツールで、現在のセッションの現在のブランチに紐づく TODO を管理する。interactive / print / RPC の全モードで使える。

1 回の呼び出しは `updates` 配列を受け取り、先頭から順に適用する。操作は次の 3 種類。

| 操作 | 内容 |
|---|---|
| `{ op: "add", text }` | 未完了の項目を追加する |
| `{ op: "update", id, text?, done? }` | テキストまたは完了状態を変更する(`text` と `done` の少なくとも一方が必要) |
| `{ op: "delete", id }` | 項目を削除する |

- ID は 1 から順にツールが採番し、削除しても再利用しない。
- 不正な操作が 1 つでもあると何も適用せず、`isError` と不正な操作の位置(`updates[i]`、0 始まり)・理由を返す。不正な操作は、存在しない ID(同じ呼び出しで削除済みのものを含む)、空または空白だけの `text`、`text` も `done` も無い `update`、空の `updates`。
- 成功のたびに `spirits_todo` カスタムエントリをセッションファイルへ 1 件追記する。LLM コンテキストには送られない。
- 状態はブランチ上の最後の有効な記録として解決し、`/resume`、`/tree`、fork、`/clear`、`/reload` に追従する。壊れた記録(型の不一致、ID の重複、空白だけのテキスト)は無視して、それより前の有効な状態を使う。

### TODO パネル

対話 TUI では、TODO パネルをエディタとフッターの間に表示する。print / RPC モードでは表示しない。パネルは開閉でき、展開しているときの規則は次のとおり。

- 未完了の項目を ID の昇順に 1 項目 1 行で、最大 N 行まで表示する。
- 表示しきれない未完了の件数と完了した件数は、項目行の後の 1 行にまとめる(例 `+2 more · 2 done`)。どちらも 0 ならこの行は出ない。
- 項目が 1 件以上あり、すべて完了しているときは `✓ all done` の 1 行だけを表示する。
- 項目が 0 件のときはパネルを表示しない。
- 各行は端末幅に切り詰める。

折りたたんでいるときは項目行を出さず、1 行の件数サマリだけを表示する。

- 未完了があれば `<未完了件数> pending`、完了項目があれば続けて ` · <完了件数> done` を出す(例 `3 pending · 2 done`)。未完了は上限で割った残りではなく全件数を出す。
- すべて完了しているときは展開時と同じ `✓ all done` の 1 行を表示する。
- サマリも端末幅に切り詰める。

開閉キーは展開と折りたたみを切り替える。項目が 0 件のときは状態を変えない。開閉は表示だけを変え、セッションには何も書き込まない。開閉状態はメモリ上にだけ保持し、`session_start`(起動・reload・new・resume・fork)で設定された既定状態へ戻る。ブランチ移動(`session_tree`)と `manage_todos` の成功では開閉状態を変えない。

`manage_todos` の成功直後、`session_start`、`session_tree`、開閉キーの操作で状態を解決し直して再描画する。

| 設定 | 既定 | 内容 |
|---|---|---|
| `SPIRITS_TODO_MAX_LINES`(環境変数) | 5 | 展開時に表示する未完了項目の最大行数 N。正の整数でない値(空文字列、`abc`、`0`、`-1` など)は既定値に戻る |
| `todo.toggleKey`(設定ファイル) | `ctrl+alt+p` | 開閉キー。決定順は `todo.toggleKey` → `SPIRITS_TODO_TOGGLE_KEY` → 既定値で、採用できない候補は飛ばして次へ進む |
| `SPIRITS_TODO_TOGGLE_KEY`(環境変数) | 無し | 開閉キー。設定ファイルに妥当な値があるときは設定ファイルが優先される |
| `todo.startCollapsed`(設定ファイル) | 展開 | 真偽値 `true` のときだけ折りたたみで開始する。`"true"`、`1`、未設定、読めない設定ファイルは展開で開始する |
| `output.language`(設定ファイル) | 無し | LLM の最終回答と `intent.md` の本文を書く言語。前後の空白を除いて空でない文字列なら何でも受け付け(`ja_JP` のようなロケール形式、`Written Cantonese（書面粵語）` のような形式外の名前も可)、不正値の通知はしない。設定するとその言語で書く節をシステムプロンプトに 1 つ足し、LLM を呼ぶたびにリクエストの最後のメッセージの末尾へ同じ言語の再掲を足す(セッションには保存しない)。言語名はロケール形式なら `Intl` で英語名とその言語自身での名前を `Japanese (Japan) / 日本語 (日本)` のように並べ、2 つが同じなら 1 つにする(`en_GB` → `British English`)。形式外の値と `Intl` が名前を持たないタグ(`ryu_JP`)は書かれた値をそのまま使う。`en` / `en_*` でも節と再掲は足す。見出し・項目名・ID・パス・コマンド・コードは英語のまま残る |

`todo.*` と `output.language` は spirits のグローバル設定ファイル(`<agentDir>/settings.json`。既定で `~/.spirits/agent/settings.json`)のキーで、Pi は知らないキーでもそのまま保持する。`output.language` はこのファイルだけを読み、プロジェクト側の `.spirits/settings.json` と環境変数は候補にしない。

開閉キーの構文は、前後の空白を除いて小文字にしたとき、修飾キー `ctrl` `shift` `alt` `super` を 0 個以上 `+` を付けて並べ、基底キー 1 つで終えるもの。基底キーは英数字の並び、または `+` と空白を除く ASCII 記号 1 文字(`alt+,` など)。Pi が `+` で分割するため `ctrl++` は解釈できず、無効な値として飛ばす。構文として正しいが存在しないキー名は既定値に戻さずそのまま採用するため、そのキーでは開閉できない(例 `ctrl+foo`)。修飾キーの無い 1 文字キー(`l` など)も構文としては受け付ける。その場合は Pi が拡張ショートカットを文字入力より先に判定するため、エディタでその文字を入力できなくなる。

開閉キーが Pi の組み込みキーと同じ場合は Pi の衝突規則に従う。Pi が予約するキー(`ctrl+l` など)なら開閉キーは登録されず、Pi が起動時に警告を表示して組み込み操作が残る。予約されていない組み込みキー(`ctrl+]` など)なら Pi が警告を表示し、開閉キーが優先されてその組み込み操作は始まらない。Pi の衝突判定はキー文字列の一致で行うため、修飾キーの順序だけが違う同じキー(`shift+ctrl+x` と `ctrl+shift+x`)は衝突として検出されない。

設定ファイルと環境変数は拡張の読み込み時に 1 回だけ読む。実行中の変更は反映されず、`/reload` または次の起動から反映される。設定ファイルが存在しない、JSON として解釈できない、オブジェクトでない場合は値が無いものとして扱い、拡張の読み込みは失敗しない。

既定の `ctrl+alt+p` は、端末が修飾キーを別途報告しなくても `ESC` に制御文字が続く 2 バイトで届く。`ctrl+shift+<letter>` は kitty のキーレポートか xterm の modifyOtherKeys が有効なときだけ `ctrl+<letter>` と区別でき、tmux は既定でどちらも切っている。そのため修飾キーを別途報告しない端末では `ctrl+shift+<letter>` が `ctrl+<letter>` と同じバイト列になり、`ctrl+l` は Pi のモデル選択を開く組み込み操作が握っているため開閉できない。効かないときは `todo.toggleKey` に端末が送る別のキーを書く。`ctrl+shift+<letter>` 自体を端末側が自用している場合(kitty の `kitty_mod+l`、WezTerm の `CTRL+SHIFT+L`)も spirits に届かない。同じことは `ctrl+alt+<letter>` でも起こり、Ubuntu のデスクトップ既定は `Ctrl+Alt+T` をターミナル起動に握っているため、その環境では spirits にキー自体が届かない。

同じく修飾キー報告を要さない `ctrl+alt+<letter>` の中でも、基底キーの制御バイトが別のキー名と衝突するものは避ける。`h` は `ESC+0x08` で alt+Backspace、`m` は `ESC+0x0d` で alt+Enter(Pi の追加発言キュー)、`i` は `ESC+0x09` で alt+Tab、`j` は `ESC+0x0a` の行送りになり、`[` は `ESC ESC` で 2 回の Escape に見える。Pi が組み込みで持つのは `ctrl+alt+]`(`tui.editor.jumpBackward`) だけなので、残る 22 文字(`h` `i` `j` `m` `[` を除く)はそのまま使える。実測でも 26 文字すべてが tmux(`extended-keys off`) で発火し、衝突 warning は `]` 以外に出なかった。

### `/clear`(対話 TUI)

`/clear` は、現在のセッションのルートから新しいブランチを開始し、それまでの会話を LLM コンテキストから外す。セッション ID とセッションファイルは変わらない。

- 現在のモデル選択、思考レベル、現在のブランチ上の全カスタムエントリ(`spirits_goal`、`spirits_memory`、`rlm_usage`、`spirits_todo` など)を新しいブランチへ複製する。再開時も保存されたモデルと思考レベルを復元する。
- 以前の会話はファイルに残る。`/tree` で前の末端へ戻れば、会話と TODO の状態がそのまま戻る。
- 応答生成中または圧縮中は実行を拒否する。
- 拡張への通知は行わないため、tsrepl の変数と TODO パネルはそのまま残る。
- print / RPC モードには提供しない。`/new` の挙動は変更しない。

## bash コマンドのガード(`SPIRITS_ACTION_GUARD`)

モデルが発行する bash コマンドを実行前に分類し、次を止める。

| 分類 | 止めるもの |
| --- | --- |
| S1 | シェルの制御構文(for / while / until / if / case / select)と関数定義 |
| S2 | `awk` / `jq` / `xargs`、表示コマンドだけの形ではない `sed`、許可したフィルタを超える長さのパイプ |
| S3 | heredoc によるファイル内容の書き出し |
| P1 | 他言語のインラインコード(`python -c`、`node -e` など) |
| P2 | `/tmp` 配下のスクラッチスクリプト実行(TypeScript は除く) |
| P3 | Python の実行。python 系コマンド、`pip` / `pip3` / `pipx`、`uv` / `uvx`、`pytest`、`poetry`、`hatch`、`pdm`、`tox`、`ipython`、`jupyter`、`*.py` の直接実行 |

分類 S はモデルが直接発行した bash だけに掛かり、tsrepl のセルから `sh()` / `tool("bash", ...)` で入れ子にした実行には掛からない。分類 P は入れ子にも掛かる。

読み取りとして書いた `sed` は通す。オプションが `-n` だけで、スクリプトが表示コマンドだけからなり、残りがファイル名だけの形である。表示コマンドはアドレス 1 つ、または `,` でつないだアドレス 2 つの直後の `p` で、アドレスは 10 進整数・`$`・`/正規表現/`、`;` による連結も許す。`sed -n '100,140p;195,215p' src/x.ts` は読み取りとして通し、`sed -n '1,50p;w out.txt' src/x.ts`、`sed -e '1,50p'`、`sed -i` は書き換えなので止める。

コマンド名は、パス付き・版付きの名前、先頭の環境変数代入、ラッパー(`env`、`timeout`、`nice`、`nohup`、`uv run`)を読み飛ばして決める。シェル(`bash` / `sh` / `zsh` / `dash` / `ksh`)に `-c` で渡した文字列と `eval` の引数は、その文字列自体をコマンドとして分類し直す(外側と同じ適用範囲で、3 段目まで。実行時に決まる文字列と、シェルに渡すスクリプトファイルの中身は分類しない)。`sudo`・`docker`・`ssh` などラッパー以外のコマンドに引数として渡したコマンドは対象外で、ガードはセキュリティ境界ではなく挙動の誘導である。

ビルド・テスト・リントなど対象プロジェクト自身のランナーコマンドは止めない。ただし Python の実行は例外で、`pytest`、`python3 -m pytest`、`uv run` も P3 で止まる。

| 変数 | 既定 | 動作 |
| --- | --- | --- |
| `SPIRITS_ACTION_GUARD` | `enforce` | `enforce` はブロック、`warn` はセッションファイルへ記録するだけ、`off` は分類も記録もしない。値の判別は大文字小文字を区別し、不正な値は `enforce` として扱う |

ブロックされたときの外し方は 2 つある。第 1 は書き直しで、ブロック理由に載る分類ごとの行き先(read、edit / write、tsrepl のセル)に従ってモデルが同じ実行を書き換える方法であり、設定も対話も不要である。シェルで本当に必要な場合は第 2 の外し方で、その実行だけ `SPIRITS_ACTION_GUARD=off spirits` のように起動環境で立てる(設定は利用者の環境変数で、モデル自身は変更できない)。Python のプロジェクトでは P3 がプロジェクト自身のテストまで止めるため、この第 2 の外し方以外に回避手段は無い。判定の記録はセッションファイルの `spirits_guard` エントリ(分類・モード・ブロックしたか・入れ子呼び出しかの 4 項目)に残り、コマンド本文は残らない。

## 起動役形式の制約

- 起動役は POSIX sh の入口に自己完結の JS payload を埋め込み、ホストのソースは含まない。テーマを含むホストの資産は `~/.spirits/managed-pi` の公式 artifact が提供し、実行ファイルと同じディレクトリには何も置かない。インストール済みの新形式起動役は、欠落・旧形式の set を同じリリースのチェックサム検証済み Bootstrap で準備してから起動する。取得・検証が不能な場合やソース実行では一式を取得せず、理由と repair / update / rollback の案内を出して非ゼロで終了する。
- 起動役 JS と host は一式の検証済み Bun で動き、パッケージマネージャを内包しない。外部拡張が独自の node_modules 依存を必要とする場合、依存解決には別途 Bun が必要。依存不足の外部拡張があると、起動時に拡張パス付きのエラーを stderr に出して非ゼロで終了する。
- 対象は Linux x86_64(glibc)のみ。macOS / Windows / musl(Alpine)は対象外。
- 更新は `spirits update` による自己置換と `install.sh` の再実行の 2 経路。起動時チェックと自動アップデートは持たない。
- **BREAKING**: 起動役 JS と host は、起動ディレクトリの `.env` / `.env.local` / `.env.<NODE_ENV>` とプロジェクトの `bunfig.toml` の preload を読まない。v0.2.0 までのバイナリは `.env` を読んでいた。API キーなどの環境変数はシェルで `export` するか、起動コマンドの前に指定する。

## 開発

### 必要なもの

- ソース実行には Bun >= 1.4.0(推奨 1.5.0。未コンパイル起動時のみバージョンゲートが働く)。インストール済みの起動役は検証済みの一式の Bun を使い、開発用ゲートを適用しない
- Node.js はロックファイルの gate と数本のスクリプト用到的
- ホストの型は `@earendil-works/pi-coding-agent` と `@earendil-works/pi-tui` の pin した devDependencies から解決する。Pi のソースツリーはリポジトリに無い

### セットアップ

```sh
# リポジトリルート (workspace は 1 つ、lock も bun.lock 1 本)
bun install --frozen-lockfile --ignore-scripts
```

### 開発時の起動

リポジトリルートから起動役をソース実行する。未コンパイルの実行は一式を取得しないので、先に導入するか、ビルド済みの manifest を指す:

```sh
bun packages/spirits/bin/spirits.ts managed-pi install
bun packages/spirits/bin/spirits.ts

# またはビルドした 2 成果物を使う
bun scripts/build-managed-pi-inputs.ts --version 0.0.0 --out /tmp/managed
SPIRITS_MANAGED_PI_MANIFEST_URL=file:///tmp/managed/spirits-managed-pi-manifest.json \
  bun packages/spirits/bin/spirits.ts -- --version
```

### 検証

```sh
# リポジトリルートから
bun run test:fast   # 統合テストを除く高速な実行
bun run test:all    # 全件（統合テストは別プロセスで並列）
bun run check:fast  # 高速なローカル型検査（Bun >= 1.5.0）。正本の check は維持
cd packages/spirits
bun run check       # tsc --noEmit(pi の型は devDependencies の公式パッケージで解決)
```

`check:fast` は Bun 1.5.0 以上でのみ使え、Biome と 2 プロジェクトの型検査を最初の失敗で止めて実行します。CI とリリースは従来どおり `tsc` を使う `bun run check` を実行します。

リポジトリルートからのインストーラ検証:

```sh
sh -n scripts/install.sh
sh scripts/install.test.sh
bun scripts/build-managed-pi-inputs.ts --version 0.0.0 --out /tmp/managed
bun scripts/build-binaries.ts --version 0.0.0 --inputs /tmp/managed
```

`build-managed-pi-inputs.ts` に `--cache-dir <dir>`(`--cache-dir=<dir>` も可)を渡すと、利用者が管理するローカル領域の検証済み Pi npm ツリーと Bun tarball を再利用します。`--out` とは分離し、キャッシュのメタデータは配布物に含まれません。

### 開発時ログ

`SPIRITS_DEV=1` で、各セルの description・実行時間・結果種別を stderr に出す:

```sh
SPIRITS_DEV=1 bun packages/spirits/bin/spirits.ts
```

### 既知の制約

- `await` の後に始まる同期ループは中断できない。timeout も効かず、プロセス全体が応答しなくなる。`reset` では回復できず、プロセスの再起動が必要。
- 実行時エラーの行番号と抜粋は、TypeScript を JavaScript へ変換した後のコード基準。元の TS の行番号とは一致しない場合がある。
- `use()` が許可するのは `node:` / `bun:` の組込と、セッション cwd 配下に収まる `./` / `../` の相対パスだけ。リモート URL と同梱依存(ベア指定子)は M1 では未対応。`use(spec, { fresh: true })` は、cwd 相対の本体と相対 import の依存先を編集後の内容で読み直す。`node_modules` 配下のモジュールが import する先(`node_modules` 内を直接 `use()` で読む場合も含む)と読み込み後の動的 import は対象外で、通常の `use()` のキャッシュも置き換えない。`fresh` を繰り返すとモジュールインスタンスが残り、子プロセスのメモリが増える。

## The managed route (default) and the isolated route

The default `spirits` launch is the managed route: it starts the verified official Pi of
`~/.spirits/managed-pi/current` with the bundled spirits extension, storing in `~/.spirits/agent`.
There is no other host and no route switch: the fork route and `SPIRITS_ROUTE` are gone.

`spirits managed-pi` is the **isolated** route. It manages the set and can launch it against its own
agent directory, which is what the compatibility runner and the tests use to drive a dedicated Pi
without touching real data.

The isolated route writes only to its own agent directory, `~/.spirits/managed-pi/agent` (mode
`0700`), and never reads or writes the existing `~/.spirits/agent`. No copy, migration, sync, or
backup of existing data is performed by it, and there is no force switch: an explicit
`SPIRITS_CODING_AGENT_DIR` is accepted only when it resolves to that fixed directory, and paths that
are relative, tilde-based, symlinked, outside the managed root, equal to or containing the existing
agent directory, or not a directory are refused before Pi is spawned. Session storage is pinned to
`~/.spirits/managed-pi/agent/sessions`, and `--session`, `--fork`, `--session-dir`, and `--export`
are refused for the same reason. `install`, `update`, `repair`, and wrapper `help` create neither
agent directory. **These guards apply to the isolated route only**: the default route is required to
use `~/.spirits/agent` and to forward every Pi argument unchanged.

Managed assets are fetched from the release of the running launcher binary, never from the newest
release. `spirits update` and `install.sh` place the set next to the binary they install; a missing
set is fetched on the first default launch. A fetch failure or a corrupt set never falls back to
another host silently: the reason, `spirits managed-pi repair`, and the way back to a previous
binary are printed and the exit code is non-zero.

Read and write compatibility between the two routes over the same agent directory is measured in
`docs/agent-data-compat/`. Read success in the compatibility runner is not write compatibility, and
ranges the measurements do not cover are not treated as proven; that is why the first default launch
backs the agent directory up first.

```sh
spirits managed-pi install
spirits managed-pi update
spirits managed-pi repair
spirits managed-pi -- --help
```

Rolling the host back to an older binary is documented in `docs/spirits-host-upgrade.md`; removing
`~/.spirits/managed-pi` leaves `~/.spirits/agent` in place. These guards choose the agent and session
directories before spawn; they
are not an OS sandbox, and they do not restrict file access through `bash`, `read`, `write`, `edit`,
extensions, or absolute paths. See `docs/spirits-managed-pi.md` for the manifest, compatibility
matrix, and runner.
