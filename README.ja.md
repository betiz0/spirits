# spirits

[English](README.md) | **日本語** | [简体中文](README.zh.md) | [Deutsch (Schweiz)](README.de-CH.md)

spirits は、公式 [Pi](https://github.com/earendil-works/pi) の固定 artifact の上に動く拡張 bundle と薄い起動役で、Prime Intellect の [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) が実現している実行モデルを TypeScript / Bun で再実装するプロジェクトです。Pi のソースは含みません。`~/.spirits/managed-pi` に固定した一式を置きます。その Pi は公式 npm package の依存ツリー (`pi-node-modules.tar.gz`) で、一式が同梱する Bun (`bun.tgz`) が `--no-env-file` と空の `--config` を付けて起動します。インストール済みの POSIX sh 起動役は自己完結の JS payload を持ち、一式を検証して同じ Bun で payload を spirits 拡張付きで実行します。

個々のツール呼び出しのループではなく、永続 TypeScript REPL(`tsrepl`)をモデルの主インターフェースにします。モデルは TypeScript のセルを書き、セルをまたいで状態を保持し、ホスト関数を呼び出し、子エージェントを再帰的に起動できます。さらに、セッションを跨いで自分のメモリ・スキル・code-mode プロンプトを更新できます(Continual Harness)。

> **ステータス:** M1–M4(永続 REPL、シェル起動役配布、同期 `rlm`、Continual Harness)は実装済み。M5(Phase 2 拡張)はドッグフーディングに基づく Go/No-Go 判断が確定し、2 件とも No-Go(基準: docs/decisions/m5-gate.md)。リリースタグは `spirits-v*`。対応は Linux x86_64 のみ。

## 機能

- **永続 TypeScript REPL** — 主力ツールは `tsrepl`。セルは `Bun.Transpiler` で変換し `node:vm` コンテキストで実行、`globalThis` への代入はセルをまたいで永続します。`return` / `out()` で値を返し、`print()` の出力を捕捉。エラーは原因行と修正案付きで整形。`use()` は `node:` / `bun:` 組込と cwd 相対モジュールを import。`tool()` はホストのツール実行経路で他のツールを呼びます。
- **再帰的な子エージェント** — `await rlm("prompt")` がプロセス内で子エージェントを実行し、最終回答を文字列で返します。深度上限(既定 2)、同一 REPL からの直列化(未指定時)、`parallel: true` による読むだけの子の最大 4 つ同時実行(5 つ目は空き待ち)、子のツール呼び出し上限 100 回(101 回目で打ち切り)、中断の子への伝播、呼び出しごとの `rlm_usage` 記録(トークン・コスト集計)を行います。
- **Continual Harness** — `note()` でセッション横断メモリを `memory/notes.md` へ `- <ISO 8601> [<name>] <text>` の形で追記(名前はセッションの作業ディレクトリの最後の要素)、`goal()` でブランチのゴールを管理、codemode ツールでスキル管理(`spirits_skill_*`)、code-mode プロンプトの上書き(`spirits_prompt_set`)を行います。TUI セッションの開始時に `memory/notes.md` が抜粋行数の 2 倍を超えていれば裏で自動整理し、原文を `memory/archive/` に保存したうえで結果を 1 行で知らせます。
- **セッション TODO と非破壊クリア** — `manage_todos` が現在のセッションブランチに紐づく TODO を管理し、エディタとフッターの間にパネル表示します。`/spirits-clear` はモデル・思考レベル・拡張状態を保ったまま新しい会話ブランチを開始します。
- **change 名補完** — 入力欄で `%` がアーカイブされていない OpenSpec の change 名の pi 補完一覧を開く (そのセッションのディレクトリの `openspec list --json` を補完要求ごとに読み直し、キー入力の間は何も保持しない)。入力に応じて絞り、選ぶとその `%` の付いた語だけ置き換える — Tab と Enter はそこで挿入し、行を送信しない。自然に開いた `%` の語を出ると一覧は閉じ、確定は一覧が出た場所だけに書く。Tab で開いた一覧は例外で、pi は強制的に再要求し、語の先を越えるとファイル一覧に渡って次の Enter で送信することがある。`%` は単語境界でだけ効くので `100%` や `変更%` は散文のまま。未終了の `@"…"` 添付の中の `%` は pi のパスのまま、`@` / `/` 補完はそのまま。`%` で始まるファイル名は `@` 経由で達する。`openspec` が無い、またはディレクトリに OpenSpec root が無いときは何も出さない。
- **塊に分けた apply** — `/spirits-apply [change] [追加の指示]` は OpenSpec の change を `## 番号.` のタスクグループ 1 塊ずつ進めます。塊の間では `/spirits-clear` と同じ境界を会話に入れて、前の塊の会話を次の塊から見えないようにします。change 名は `%` 補完の一覧から入り、一覧に無い名前は理由を通知して断ります。同梱スキルが無いときも断るので、`SPIRITS_BUNDLED_SKILLS=0` では動きません。
- **2 系統のモデル振り分け** — `/model spirits/auto` は 1 つの選択を保ったまま、リクエストごとに normal / strong へ振り分けます。OpenSpec のレビューと深い検証の 2 スキルだけ strong(`settings.json` の `models.strong`)、ほかは既定モデルで動きます。
- **シェル起動役** — インストール済みの `spirits` は、Pi のソースを含まない自己完結 JS payload を埋め込んだ POSIX sh 入口です。固定したホスト一式を検証し、欠落・旧形式の set はチェックサム検証済みの移行用 Bootstrap で準備して、一式の Bun で payload を実行します。利用者が用意する Bun / Node / npm は不要です。

## インストール

Linux x86_64(glibc)のみ。インストーラは配置前に SHA256 を検証します。

```sh
curl -fsSL https://raw.githubusercontent.com/betiz0/spirits/main/scripts/install.sh | sh
```

起動役は `~/.spirits/bin/spirits` に配置されます。必要なら PATH を通します:

```sh
export PATH="$HOME/.spirits/bin:$PATH"
```

バージョン指定は `VERSION=0.1.0 sh ...`、確認は `spirits --version`(spirits のバージョンと検証済みの一式が報告する Bun のバージョンを表示)、アンインストールは `... | sh -s -- --uninstall`(削除用の `rm` コマンドを表示するだけで、自動削除はしません)。

新形式のシェル入口では、インストーラは配置前に `spirits-bootstrap-linux-x64` と `.sha256` を一時ディレクトリへ取得・検証し、起動役を原子的に配置したあと `prepare` で同じタグの managed 一式を導入する。helper は残さず、PATH の Bun・npm・registry も不要。`VERSION` で managed 導入を備えた実在の旧コンパイル済みリリース（例: 0.8.14）を明示した場合は、そのリリースの検証済み実行ファイルによる `managed-pi install` を維持し、helper は要求しない。新形式の helper 取得・検証失敗を旧形式への切り替えにはしない。

インストール済みの起動役は `spirits update` で更新します:

```sh
spirits update           # 最新の stable に交換し、その版の managed 一式を導入
spirits update self      # 同じ意味を明示した形
spirits update --force   # 最新版でもう一度ダウンロード
```

`spirits update` は SHA256 を検証し、`~/.spirits/bin/spirits` を atomic な rename で交換し、更新先のリリースの managed 一式を導入します。インストール済みの版が最新の stable と同じ (またはそれ以上) なら `spirits <version> is already up to date` と表示し、実行ファイルは触りませんが一式の導入は行います。`PI_OFFLINE=1` (`true` / `yes` も可) はネットワークを使わずに拒否します。更新の要求は 10 秒データが無ければ失敗し、`SPIRITS_UPDATE_IDLE_TIMEOUT_SECONDS` (正の整数秒) で上書きできます。

`spirits update` が受け付けるのは上の形だけです。`--all`、`--extensions`、`--models`、`-h`、未知のオプション、`self` / `pi` 以外の位置引数は案内して非ゼロで終了します。黙って透過すると扱えないフラグが更新の成功に見えてしまうためです。**0.7.x からの移行は `spirits update` を使ってください**。`spirits update --all` は自己更新形ではなくなりました。

ホストと spirits 拡張 bundle は spirits のリリースに従うので、`spirits update` がそのままホストの更新です。これとは別に実行するのは次の 2 つです:

```sh
spirits managed-pi update                                # 実行ファイルを変えずに pinned の一式を更新
B=~/.spirits/managed-pi/current
$B/bun --no-env-file --config=$B/bunfig.toml run \
  $B/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js update --extensions
```

2 つ目は host を直接実行します。一式の同梱 Bun で npm エントリーポイントを起動し、拡張引数は付けません。これは必須で、`spirits -- update ...` は拡張 bundle を付けた起動になるため、host はこれらの語を model への prompt として扱い、コマンドにはしません。host の他のコマンド (`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`) は `spirits` の後に打ったとおり実行されます。host はコマンドを自身の第一引数のときにだけ dispatch するため、起動役はこれらの語では host を拡張 bundle 無しに起動し、語とその以降の引数 (途中の `--` を含む) を書き換えずに渡して、host の終了コードをそのまま返します。通常の `spirits install <source>` のグローバル登録先は agent dir で、`--agent-dir` と `SPIRITS_CODING_AGENT_DIR` による明示指定が無ければ既定値が `~/.spirits/agent` です。どちらの起動も `--no-env-file` と set に置いた空の `bunfig.toml` を付けるため、利用者のプロジェクトの `.env` と `bunfig.toml` は host のプロセスに届きません。

`install.sh` の再実行も従来どおり動きます: 最新版の解決ではインストール済み版が一致すればダウンロードをスキップし、`spirits <version> is already up to date` を表示します。強制的に再取得して配置するには `VERSION=x.y.z` を使います。0.1.0 のバイナリは自己更新導入前なので、0.1.0 からは 1 回 `install.sh` を実行してください。以降は `spirits update` が使えます。

テーマはホストの artifact が提供します。起動役は `~/.spirits/bin/theme/` を配置しません。旧版が置いたディレクトリは使われないので削除して構いません。

インストーラは最新の `spirits-v*` リリースを解決します。リリースがまだ無い場合はソースからビルドしてください(下記「開発」参照)。

## クイックスタート

```sh
spirits
```

モデルにタスクを依頼すると、`tsrepl` のセル経由で作業します:

```ts
// セルをまたぐ状態は globalThis に置く
globalThis.rows = await (await use("./load.ts")).load();

// 委譲: 子は独自の REPL セッションで動く
return await rlm("行を要約して JSON で返して。");
```

詳細・制約は [`packages/spirits/README.md`](packages/spirits/README.md) を参照してください。

## 実行面の振り分けとガード

モデルは 4 つの実行面のどれかを選ぶ。ファイルは `read` / `edit` / `write`、1 回の起動で終わり出力をそのまま読むコマンドは `bash`、出力をコードで扱う処理と使い捨てのコードは `tsrepl` のセル、そして `python` は実行面として置かない。選び方の基準はシステムプロンプトの規則に、遮られたときの行き先はガードのブロック理由に書く。

- 実装が python を通じて行われることを避ける。ここで禁じるのは実行方法としての python で、python で書かれたライブラリを使うことまで禁じない。実行者として `python` / `python3` / `pip` / `uv` / `pytest` を呼ぶのは対象プロジェクト自身の実行・テストでも止まり(`P3`)、他のランタイムから呼ばれる処理の中身は検査しない。ビルドもテストも python 実行になるプロジェクトでは、spirits は推奨しない。
- ガードは `bash` の呼び出しを `tool_call` で分類し、該当があれば block と 1 文の書き換え先を返すだけで、プロンプトへの注入・メッセージの破棄・後続ツールの取り下げはしない。利用者は `SPIRITS_ACTION_GUARD=warn`(記録だけ)または `off` で切り替える。
- この振り分けは実測に基づいている。直近 7 日のセッションログ 22 本・5,393 回の bash 呼び出しを数え、ガードを追加したときと同じ条件で分類し直して、見逃し・過検出・モデルの修正行動を測った結果を反映している。追加したもの: python 実行の禁止(`P3`)、`sed -n '<範囲>p'` による行範囲の表示を通し、シェルの `-c` と `eval` の中身の再分類、コマンド名と `nohup` のようなラッパの読み飛ばし。修正したもの: ブロック理由が行き先(read / edit / write / bash / tsrepl)を 1 文で言うようにした。

判定の条件と分類表は [`packages/spirits/README.md`](packages/spirits/README.md) のガードの節に置く。

## 同梱スキル

spirits はインストール直後から使えるスキルを同梱します。起動時に `<agentDir>/bundled-skills/<spirits の版>/` へ書き出し、pi のスキル探索へ渡します。`<agentDir>/skills/` には置きません。

- 同梱スキルは次の 5 つです。
  - `sprt-architecture-guards` は TypeScript リポジトリを実測し、アーキテクチャ規約の正本とそのリポジトリのテストランナーで動く検査を生成します。
  - `sprt-opsx-intent` は propose の run の中で、新しい change を作った後、proposal の前に `intent.md` を書きます。手動起動では読むだけです。propose の run の終わりには、`intent.md` の全文を Markdown として TUI のトランスクリプトに 1 回出します (TUI のみ、1 つの propose で 1 回)。propose が正常に終わると `intent.md` と同じディレクトリに `intent.html` を書き、ブラウザで編集した全文を `/spirits-intent-apply` が LLM を経ずに `intent.md` へ戻します。TUI では書き込み通知に表示された `http://<ip>:4738/<change>/intent.html` を開けます。待ち受けアドレスとポートは `SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT` で設定でき、既定値は `0.0.0.0` と `4738` です。コンテナ内では表示される IP はコンテナのアドレスで、ホストへのポート公開は podman 側で設定します。
  - `sprt-opsx-apply` は change のタスクグループ 1 個を実装して結果を報告します。`/spirits-apply` がそのスキルをグループごとに 1 回起動し、change 自分のドキュメントと前の塊の要約はシステムプロンプトの節で渡すので読み直しは不要です。
  - `sprt-opsx-verify-deep` は OpenSpec の変更を、既定の verify とは独立に深く検証(verify2)します。再検証モードのレポートには `### 失敗の型` の節が入ります (前回 CRITICAL のうち今回の指摘が正しかったと確かめたものだけ、名前・工程・避け方の 1 文・前回レポート ID の 4 項目を ` | ` 区切りで 1 件 1 行、無くても「なし」。通常モードでは入らない)。その保存成功が下の失敗の型の保管を更新します。
  - `sprt-opsx-review-change` は `/opsx-apply` 開始前に OpenSpec の変更をレビューし、開始可否を YES/NO で判定します。レビューの run が正常に終わると、その change のディレクトリに `review.html` を書きます (対話端末のみ、スキル呼び出しの第 1 引数が change を名指したときだけ)。ページは現在の `intent.md` の全文と `intent.html` へのリンクを出し、「利用者の判断事項」の Q ごとに選択肢のラジオと自分の案の入力欄を置き、機械的な R-n を一覧し、回答から `/skill:openspec-update-change <change>` で始まる修正用の文を作ってコピーできます。次回のレビューで同じ名前に上書きされます。意図編集 HTML の待ち受けが既に動いているときは `/<change>/review.html` で配信され、そのときだけ書き込み通知に URL が載ります。
- 同梱スキルは `/skill:sprt-architecture-guards` のように明示起動します。ほとんどの同梱スキルは `disable-model-invocation: true` を持つため、モデルが自動選択することはありません。`sprt-opsx-review-change` は例外で、モデルが自動選択することがあります。
- `<agentDir>/skills/<名前>/` に同名の利用者スキルがある場合は、利用者版が常に優先されます。pi は利用者版を採用し、衝突警告を表示します。同梱版はスキップされます。
- `SPIRITS_BUNDLED_SKILLS=0` で同梱スキル全体を無効化します(未設定・その他の値は有効)。無効時は書き出しも供給も行いません。
- spirits を更新した後、新しい同梱内容を反映するには spirits を再起動してください。同梱内容は実行中のバイナリに埋め込まれているため、`/reload` は実行中の版のツリーを書き出し直すだけです。旧版ディレクトリは、7 日以上使われなかった場合にだけ書き出し時に削除されます。
- `bundled-skills/` は spirits の管理領域です。そこのファイルを編集せず、自分のスキルは `<agentDir>/skills/` に置いてください。

## OpenSpec

spirits は OpenSpec を同梱しない。既にマシンにあるものを読み、利用者の同意で standalone CLI を自分と同じ場所に置く。

- **導入**: `spirits openspec install` は pin された standalone アーカイブを取得し、SHA256 を検証して `~/.spirits/bin/openspec` に置く。インストーラはこのことを最後に 1 回だけ聞くが、制御端末があるとき、かつ配置した起動役がこのサブコマンドを持つときに限る。`spirits openspec <それ以外>` は usage 行を出して何も実行しない。
- **検出**: `openspec --version` は spirits プロセスごとに 1 回。CLI 不在・実行失敗・版が読めない・2.1.0 未満はすべて未導入として扱う。
- **供給**: OpenSpec が導入されていれば、ステップの開始子 (`/opsx-propose`、`/opsx-apply`、…) を prompt template として `<agentDir>/bundled-prompts/<一式>/` に書いて供給する。そのセッションで `openspec-*` skill を読んだステップだけが出る。プロジェクトの `.pi/prompts` には書かず、既存 prompt の持つ名前は飛ばす。
- **プロジェクト初期化**: `openspec/` root の無いディレクトリでは、最初の対話起動で `openspec init --scope global --tools pi` を走かせて良いか 1 回聞く。既に `openspec/` root のあるディレクトリは触らない (`init` も `update` も走らず、聞かれもしない)。そのような project が `/opsx-*` 開始子を供給しない場合は、ステップ skill を自分で置く — `<agentDir>/skills/<名前>/` か、他のエージェント製品も読む共有の `~/.agents/skills/` かにステップごとに 1 本の `SKILL.md`、そして `/reload`。自分の設定や生成ファイルは置いたままだ (`~/.agents/skills` への書き込みはマシン中の他の製品も読む場所に書くことになる)。拒否と未回答のダイアログはディレクトリ単位で記憶され、質問は戻らない。既存ファイルをそのままにできると確認できない場所 — project の生成済み `opsx-*` prompt や command ファイル、共有や拡張別 skills ディレクトリの OpenSpec 形スキル、読めないディレクトリ — では走らせず、上の手順を表示する。init の後は `/reload` で書き込み分を取り込む。
- **無効化**: `SPIRITS_OPENSPEC=0` で検出・prompt 供給・設定質問を止める。その他の値は有効のまま。
- **テレメトリ**: spirits が自分で走らせる 3 本の `openspec` コマンド (版検出、root 一覧、同意済みの `init`) は `OPENSPEC_TELEMETRY=0` で走る。`%` 補完が host の `exec` を通じて走らせるコマンドなど、他の層が起動するコマンドはこの規則の外。spirits 自身の環境も OpenSpec の利用者設定も変えない。
- **引数変更 (breaking)**: 先頭の `openspec` は起動役自身のサブコマンドになった。その言葉を host に渡すときは分離記号を使う: `spirits -- openspec ...`。
- **失敗の型**: プロジェクトは `openspec/failure-patterns.md` を持てる。1 型 1 行の ` | ` 区切り 5 項目 (名前・工程 propose/review/apply・避け方 1 文・出現 change 名 (= 回数)・最後に出た日) で、読めない行は他所を止めずに捨てる。再検証レポートの保存が成功すると run の完了境界で本文の実節 `### 失敗の型` から更新され、新しい名前が行として足され、同名列は change 集合と日付だけが進み、他の行はそのままだ。スキルもモデルもこのファイルを書かず、更新失敗は 1 行の知らせだけで保存・判定・run の成否を変えない。`opsx-propose`・`sprt-opsx-review-change`・`opsx-apply` のステップ実行中は、その工程に効く型の選定 (日付新しい順 10 → 回数多い順最大 5) を名前・避け方・注意 3 文の節としてシステムプロンプトに受け、`/spirits-apply` の塊はそれを英語の見出し `Failure patterns` で固定分に持つ。深い検証には工程・件数で絞らない全行の名前一覧だけを渡す。ファイルが無いプロジェクトでは全てのプロンプトが今までどおりで、設定項目は無い。

## 検証レポート

`/opsx-verify` と `/skill:sprt-opsx-verify-deep` は最終レポートをアーカイブ判断の証拠として disk に残す。レポートは**先に保存される**: モデルは本文だけを `spirits_verify_report_save` に渡す (そのセッションが開いた**検証**全体を通して model に見えている。ステップが開いている間だけではない)、行き先とファイル名は spirits が決め、画面の検証レポートは保存された本文そのもの — モデルにもう一度出力はさせない。答えがあって未保存で終わった深い検証は spirits 自身が **`agent_end`** で保存し (答えが存在し process の生存が分かっている最後の時点)、run を終える境界 (`agent_before_settle`、利用者停止の run は `agent_settled(aborted)`) が行き先を告げる。層は [`docs/architecture/convention-registry.md`](docs/architecture/convention-registry.md) に `spirits:verify` として登録。判定規則・重大度・アーカイブできるものは変わらない。

- 行き先は**検証が pin した** change。明示名は exact match のみ。省略時は active が 1 個なら確認なしの auto-selected を 1 回表示し (`spirits: verifying "<name>" (auto-selected: …)`、print/json では stderr)、複数なら何も選ばず run 本文の前に候補を出す。候補の間でも検証は始まらず、exact な回答まで pin しない。目標は会話から推定しない。pin の無い保存は書く前に拒否され、model は別の change へ向けられない。ステップが開いている間、その run の system prompt は pin (または候補・理由と「目標が固まるまで本文を開始しない」) の節を持つ。model への指示で hard stop ではなく、効くのは pin・保存拒否・表示。
- ファイル名は検証種別ごとの連番 — `verify1.md`、… と `d-verify1.md`、… (既存最大 + 1、gap は埋めない)。既存のレポートは上書きせず、保存されたファイルは complete か absent のどちらか。**同じ番号を選んだ同時の保存は両方ファイルを持つ**: 名前は exclusive な `link` で取り、負けた側は*失った全番号の向こうへ*振り直す (1 つのディレクトリに 8 writer で実測)。retry 上限超は理由付きで拒否し、既存ファイルは触らない。
- 表示は mode 別: 保存に成功した run はその終端に、モデルのコンテキストへ入らない別のブロックを描く。深い検証 (`d-verify<N>.md`) は折り畳み時に本文から機械的に抜き出した要点を出し、展開操作 (Ctrl+O) で保存済みファイルの全文を見る (追加の時点で既に展開されていれば最初から全文)。既定の検証 (`verify<N>.md`) は展開状態にかかわらず全文のまま。判定の節と指摘の節が無い本文は、系列に関係なく全文のまま出る。正常に終わったレビュー run は最終回答の後ろに同じ抜粋規則の要点ブロックを 1 回出す (review.html を書かない run でも。その回答に総評の節と指摘の節があるときだけ)。RPC と JSON は `tool_execution_end` の tool result event に本文と行き先を載せる。print は保存のみで stdout に表示の約束なし。失敗した保存は理由と未保存の本文を出し、保存済みと言わない (print/json では同じ文面が stderr にも行く)。失敗した本文はその検証の間**model 自身の保存**に拒否され (ステップを閉じても戻らない)、捨てられない — run の末に spirits が深い検証のレポートとして収める (既定の `/opsx-verify` は model の保存のまま)。書き込み失敗のコストは同じ本文の retry 1 回だけ。
- disk にレポートが無い終わり方は完了として扱わない: 深い検証は self が書く。本文は拒否された本文、無ければ final answer だけ (日付・判定行・注記なし)、行き先と番号は pin と深い series に従い、通知は保存と同じ形 (TUI/RPC、print/json は stderr)。「終わり方」は host 自身の判定 — `stopReason` から作った `outcome` が `agent_before_settle` に渡る (`agent_settled` は `aborted` boolean のみ)。利用者停止は settle 境界に届かず `agent_settled(aborted)` だけなので通知は「中断された」、retry 使い切りは settle して `aborted: false` なので outcome から読み、通知は**完了しなかった**で、ファイルには到達した答えだけ。テキストも拒否本文もない run は何も書かず、既定の `/opsx-verify` は forced save もしない (未保存は 1 回だけ save を求め、試行失敗は義務を使い切る)。レポートを収められない change (read-only tree、disk full) も失わない: `~/.spirits/agent/verify-reports/<change>/` の change ごとディレクトリに番号 1 から入り、通知は path と理由を出す。両方が無理なら disk に無いと理由付きで言い、偽装しない。
- finish しなかった深い run は**続き待ちのマーク**を付ける (retry 使い切りの Ctrl-C 経路も含む)。同じ window で次に終わる run (新しい workflow を始めない「続けて」) の答えが次の番号に収まり、マークは下りる。その run も未 finish なら収めてマークは残る。**マークは session に書かれ `/reload` を越える**: reason=`reload` の `session_start` で復帰 runtime が取り戻し、保存 tool と pin を復旧してから、続きの入力側で「まだ待っている」を告げる (再構築中の通知は描かれない)。引き継げないときは黙らせず喪失を宣言。受け容れられるコスト: マークがある間の無関係な質問もレポートとして保存される。window は別の workflow を始める入力・session 開始・branch move で消え、完成レポートの保存でも終わる。model 自身が保存したレポートは 2 度書かれない。
- **限界は process で境界ではない**: `agent_end` での書き込みが、答えの直後に死ぬ session でもレポートを持たせる (実測: 深い run を `agent_end` 直後の SIGINT / SIGTERM / SIGHUP / SIGKILL でもファイルは完全な形で残る)。約束しないもの: 書き込み**の途中**に落ちた SIGKILL や停電は何も残さない (半端なままではなく、complete か absent)、write と境界の間で死ぬとファイルはあっても通知が無い。
- 検証の開閉は step でなく**開始入力**: `/opsx-verify …` か `/skill:sprt-opsx-verify-deep …` で開き、別の workflow を始める入力 (`/opsx-apply …`、別の skill)・session 開始・branch move で閉じる。検証を開いていないセッションで tool は model の手の外 (書く前に拒否: `no verification is open in this session; …`)。ステップ終了は*目標*の可動性を奪うだけで保存自体は落さない: ステップ終了前に pin した行き先は保たれ、後続 run の保存はその series の次番号に届く。pin が一度も無い検証は終了時に「disk にレポートが無い。名前付き (`/opsx-verify <change>`、`/skill:sprt-opsx-verify-deep <change>`) で開き直す」を 1 回言う。
- print / json も同じ tool と規則で、未保存の通知が stderr に回るだけ。強制は host extension API のみで OpenSpec 生成の prompt ファイルに依存しない (`.pi/prompts/opsx-verify.md` を再生成しても消えない)。この tool の無い host (他の pi へコピーした skill) では素の出力に戻る。

## モデルの振り分け

OpenSpec ワークフローでより強いモデルを要求するのは 2 ステップだけです。変更をレビューする `sprt-opsx-review-change` と、深く検証する `sprt-opsx-verify-deep`。手でモデルを切り替えて戻し忘れる代わりに、1 つのモデルを選択したままリクエスト単位で振り分けます。

- `/model spirits/auto` で振り分け用のモデルを選択します。既定モデルの設定、`--model`、`/model` の挙動は変えず、物理モデルを直接選んでいるセッションは振り分けません。
- `spirits/auto` を選んでいると、system prompt の model 節は仮想の選択 (`Auto`) そのものを出して、実際に応答するモデルと食い違います。spirits はその 1 つの節だけ、run が応答を開始する物理モデルを host と同じ文形で上書きします。節は run の開始時に 1 度決まり、途中で振り分けが変わっても追従しません。物理モデルを直接選んでいるセッションと、応答先を解決できない run は host の節のままです。
- strong の対象はロール設定ファイルに書きます。既定の書き込み先は **project** の `<cwd>/.spirits/settings.json` (セッションの作業ディレクトリ。git root や親は探さない)。command に `global` を接頭するか、一覧の `save to` 行で user を選ぶと、**user** ファイル `~/.spirits/agent/settings.json` に書きます。

  ```json
  { "models": { "strong": "anthropic/claude-opus-4-7" } }
  ```

  モデル ID だけ(`"claude-opus-4-7"`)を書いた場合は、その時点の既定 provider で解決します。ただし `models.strong` は `provider/id` で書いてください。Pi で既定モデルを保存すると(`/model` の一覧で Ctrl+S)既定 provider が `spirits` に変わり、provider を省いた strong は解決できなくなるからです。`models` は spirits のキーで、pi は他の設定を保存するときにもこのキーを保持します。
- **project のファイルは承認された後にだけ解決へ参加します。** 内容は端末で `/spirits-role` 一覧を閉じるとき、または `/model` (や cycle key) で `spirits/auto` を選んだときに承認されます — そのファイルが食わせる解決を頼んだ 2 つの時点です。承認は作業ディレクトリと内容 sha256 の組で `~/.spirits/agent/role-approvals.json` に置かれ、内容が変わるまで続きます: 書式だけの編集 (キーの並べ替え) も取り消し、承認済み内容へ戻っても復活しません。それまで project の `models.*` は解決へ参加せず、全ての行と `status` がそう出します。未承認の project 設定は `.pi/settings.json` からも読みません: **`.pi` の `models.*` は信頼 project でも一切読まない**。移行も削除もしません。
- ロール設定はキーごとに解きます: 承認済み project ファイルの値、無ければ user ファイル、さらに無ければ Pi の既定 (または未設定)。`/spirits-role status` は各 effective 値の出所 (project / user / Pi default / 直近の成功応答)・書き込み先・承認状態を名指します。Pi 自分のキー (`defaultProvider` / `defaultModel`、compaction) は Pi の置く場所に置いたまま。
- propose / apply / verify / archive は normal で、既定 provider と既定モデルへルートします。既定が解決できないときは直近の成功レスポンスのモデルに寄り、1 回通知します。`sprt-opsx-review-change` または `sprt-opsx-verify-deep` の実行中のリクエストは strong へ、run が settled すれば**ロックしているロール**に戻します(Escape の中断でもエラーでも戻します)。
- `/spirits-role <normal|strong>` でロールをロックします。ロックはあとの入力でも続き、別のロールをロックすれば切り替わります。`/reload` も開き直しもセッション自身の role 記録を読み戻すので、セッションで押したロックはそれらを越えて続きます。`models.role` は lock を記録していないセッションの既定でのことで、承認済み project ファイルの値を先に、user ファイルを次に読みます。物理モデルを選んでいる間は振り分けは働かず、バッジは `[off]` になります(`/spirits-role status` は off の理由のモデルを名指します)。ロックは `spirits/auto` に戻した後のリクエストから効きます。その選択は host 側の操作で、model selector(`/model`。セッションが独自のモデル一覧に限定されていると選択範囲を先に切り替える必要がある)か `/scoped-models` になります。どちらをそのセッションで実行できるかは `/spirits-role status` が出し、どちらも実行できないときはその理由を出します。振り分け用モデルがこのセッションに未登録なら、差し出す手順そのものが無い。
- 設定一覧 (`/spirits-role` 無引数) は `role lock` から始まり、続いて 2 ロールのモデルと thinking、その後にステップが並び、`save to` 行で閉じます。操作行も空の区切り行も無く、どの行も設定そのもので、Enter はその行の候補を開きます。通常の編集は確定した時点で **`save to` 行の名指す書き込み先**へ書きます — 既定は project の `.spirits/settings.json` で、そこで user を選べば user の global —、それ以外には書きません (セッション記録にも書かない)。`save to` 行そのものは何も設定を書かず、lock を動かさず、ステップも終えず、開き直しは一覧が project から始まります。`role lock` 行は session 側が例外: セッションの lock を変え、`spirits_role` をセッションへ記録し、`models.role` も書き込み先へ書きます。一覧を閉じるとその時点の project ファイルの内容を承認します (編集込み・失敗した編集は除く・追加の質問なし) ので、次の解決はさっき見たものを読みます。一覧は閉じるときに書き込みが実際に設定ファイルへ届いた場合だけ 1 回 reload します。見ただけの一覧と、ファイルが採用しなかった編集は reload を起こしません。その reload が Pi 自分のキーの編集を効かせます。`models.*` は解決ごとにファイルから読むので、どちらのファイルの手編集も reload 無しにバッジと振り分けへ届きます。host がその再読み込みを拒否したら、設定は届いていて再読み込みは未了であることを通知します。ファイルが編集を拒否したときは一覧を開いたままにし、その行に理由を出し、解決パス (symlink を追う) が作業ディレクトリへ出る project 書き込みも理由付きで拒否します。設定の行は effective 値の出所と project の承認状態を出します。
- 既定は spirits ではなく Pi の操作です。**既定モデル**を保存するには引数なしの `/model` で候補を選び、Ctrl+S(`app.models.save`)を押します。候補一覧の案内は `set as default` になります。
- **既定の thinking レベル**は別に保存します。`/thinking` の選択画面で Ctrl+S(`app.thinking.save`)を押す操作です。モデルを保存しても thinking の既定は変わらず、thinking の既定を保存してもモデルは変わりません。
- `spirits/auto` を既定として保存する前に、新しいセッションが解決できる `models.normal` を置いてください。たとえば `/spirits-role normal model <provider/id>` で、これは project ファイルへ即座に書きます (未承認なら project を承認するか、`global` で user ファイルへ書く)。振り分けなしで始めたいなら `defaultProvider` / `defaultModel` に物理モデルを残します。
- 対話端末では無い場所には押すべき画面がありません。永続化は `settings.json` を直接編集し、セッションが始まるモデルは `--model` で選びます。`--model` は選択を変えるだけで書き込みません。`defaultProvider` / `defaultModel` は起動時にしか読まれないので、確認はファイルか、その設定を読み込むセッションの `/spirits-role status` で行ってください。
- `models.strong` が無いときは黙って normal のままです。設定済みなのに使えない(知らない ID、資格情報のない provider)場合は normal にフォールバックし、同一 run で 1 回だけ通知します。
- バッジは**次のリクエスト**が走るロールを出します。直近のリクエストの記録ではありません。描き直すのはその状態が変わり得る時点、つまりセッションの開始・入力を送ったとき・分岐間を移動したとき・ロールをロックしたとき・run が落ち着いたとき・ホストのモデルまたは thinking レベルの選択が変わったときです。状態は `[normal]` と `[strong]`、レベルが解決できるときはそれを続けます(`[strong high]`)、物理モデルを選択中は `[off]`、振り分けが有効なのにどのモデルも解決できないときは `[!]` です。
- ロールの隣、別の status key に、応答する物理モデルを provider を除いた ID で出します。24 文字を超える場合は先頭 23 文字に `…` を付けた 24 文字です(`abcdefghijklmnopqrstuvw…`)。振り分けが無効なときと応答するモデルが無いときはここには何も出しません。セッションが座るモデルはホスト自身の統計行がすでに出しているためです。
- run の後も続くステップは、その途中で閉じたセッションを開き直したとき(`--resume`、fork、枝の末尾からの開始)に戻り、バッジはそのステップから描かれるので、開き直した後の最初の入力はステップが決めていたロールで走ります。`models.*` は解決ごとにファイルから読むので、ロール設定ファイルどちらかの手編集は次の描画でバッジと振り分けへ届きます。Pi 自分のキー (`defaultProvider` / `defaultModel`) の手編集は `/reload` が要ります (Pi はそれを読み込み時に 1 回だけ読む)。
- ロールは `/spirits-role <normal|strong>` で lock し、全体は `/spirits-role status` で見ます。振り分けの状態・lock・書き込み先と project の承認状態・実行中のステップ・直近のリクエスト・normal / strong の解決結果をそれぞれの出所とともに表示します。
- **BREAKING** (project scope ロール設定の導入時): `/spirits-role` と一覧の既定の書き込み先は user の global 設定ではなく project の `.spirits/settings.json` になり、`.pi/settings.json` の `models.*` は読まれなくなりました。既存の user 設定は user 層としてそのまま効き、移行も削除もしません。project ファイルは承認 (一覧を閉じる、`spirits/auto` を選ぶ) まで解決へ参加しません。旧 release への roll back では project ファイルは全く読まれません: 戻す前に、新しい版が動いているうちに `/spirits-role global ...` で読み替えてください。旧版は `global` を使えず、復旧は `~/.spirits/agent/settings.json` へのキーの手動コピーになります。

## 既知の制約

- `await` の後に始まる同期ループは中断できず、timeout も効かずプロセス全体が応答しなくなります(再起動が必要)。
- 対応は Linux x86_64 のみ。
- role のバッジは拡張の status 行に出すため、ホストのモデル表示とは別の行になり、表示位置も消去の有無も共有しません。role のコマンドは `/spirits-role ...` で、ホストの `/model` に role の引数はありません。
- 物理モデルを選んでいるセッションで、ロールを期待するステップを始めるときは確認を出します。確認は、そのロールが今使われないことと振り分けを元に戻す手順を書いて 10 秒待ちます。時間切れでも「続行」を選んでも入力は送られ、「中止」でも Esc でも入力は送られず、ステップは入力を受ける前の状態に戻ります。確認は対話端末だけで、拡張機能が送った入力では出ないので、スクリプトで駆動するセッションは待ちません。
- host のモデル一覧は振り分け用モデルを `spirits  auto` として出します (`--list-models` では context window が 0。リクエストごとに解決するため)。
- host のコマンドのうち `update` だけが `spirits` 経由で使えません。`spirits update <その他の引数>` は拒否され、拡張引数を付けない同梱 Bun と npm エントリーポイントの直接実行命令が表示されます。`spirits -- update ...` は拡張 bundle を付けた起動になり、host はコマンドを自身の第一引数のときにだけ dispatch するためです。他のコマンド (`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`) は打ったおりに実行され、その起動に拡張 bundle の読み込み引数は付かず、通常の `spirits install <source>` のグローバル登録先は明示指定が無ければ `~/.spirits/agent` です。
- 自動アップデートはありません。更新は `spirits update` かインストーラの再実行です。
- 初回起動はネットワークが要ります。固定した Pi の npm 依存ツリー (`pi-node-modules.tar.gz`)、同梱 Bun (`bun.tgz`)、spirits bundle を `~/.spirits/managed-pi` に取得します。一式は展開したツリーのほかに 2 つの tarball も残すため、展開した分より大きくなります。サイズはリリースごとに `docs/spirits-host-upgrade.md` が記録します。2 回目以降は導入済みの一式をローカルで検証し、壊れていたら `spirits managed-pi repair` で作り直します。`PI_OFFLINE=1` は `spirits update` に効き、managed 一式には効きません。
- `rlm` は子の完了を同期的に待ちます。未指定または `parallel: false` は直列、`parallel: true` は読むだけの子を同じ REPL で最大 4 つまで同時に実行し(5 つ目からは空き待ち)、子のツール呼び出しは 100 回までで 101 回目に打ち切ります。結果を後から回収する非同期 fan-out は M5 のゲートで No-Go が確定し、対象外です(docs/decisions/m5-gate.md)。
- 1 回の `rlm` の子実行時間は既定で 10 分までです。agent ディレクトリの `settings.json` に `rlm.timeoutMinutes`(正の整数、単位は分)を書くと変わり、未設定・不正な値は既定のままです。
- 設定・セッション・認証は `~/.spirits/agent/`(`SPIRITS_CODING_AGENT_DIR` 指定時はそちら)。外部拡張は `~/.spirits/agent/extensions/` に置きます。
- **BREAKING**: 旧 `PI_CODING_AGENT_DIR` は読まれません。既定パス `~/.spirits/agent/` は変わらないため、既存データはそのまま使えます。
- **BREAKING**: インストール済みの起動役と host は、起動ディレクトリの `.env` / `.env.local` / `.env.<NODE_ENV>` とプロジェクトの `bunfig.toml` の preload を読みません。API キーなどの環境変数はシェルで `export` するか、起動コマンドの前に指定してください。
- install テレメトリと Pi 名義の provider ヘッダは既定で無効です。`settings.json` では有効化できず、`PI_TELEMETRY=1` で opt-in します。

## セキュリティ

モデルが生成したコードは spirits プロセスと同じ OS ユーザ権限で実行されます。vm コンテキストおよび `node:vm` はセキュリティ境界ではありません。信頼できないリポジトリや自動化用途では、Pi の containerization 指針に従い隔離環境で実行してください。`use()` のリモート import は既定で拒否されます。

## 開発

ソース実行には Bun >= 1.4.0(1.5.0 以降を推奨)が要ります。インストール済みの起動役は検証済みの一式の Bun を使います。Node.js はロックファイルの gate と数本のスクリプトだけに使います。

```sh
git clone https://github.com/betiz0/spirits.git
cd spirits
bun install --frozen-lockfile   # workspace は 1 つ、lock も bun.lock 1 本
bun run check                   # biome + scripts の tsc + packages/spirits の tsc、書き換えはしない
bun run check:fast              # 高速なローカル型検査(Bun >= 1.5.0)。正本の check は維持
bun run fix                     # 書き換える側
bun run test:fast               # 高速ループ（統合テストを除く）
bun run test:all                # 全件（統合テストは別プロセスで並列）
```

開発ビルドの起動:

```sh
# リポジトリルートから
bun packages/spirits/bin/spirits.ts
```

ソース実行は取得を行わないので、先に managed の一式が必要です:

```sh
bun packages/spirits/bin/spirits.ts managed-pi install
# またはビルド済み 2 成果物のマニフェストを指す
SPIRITS_MANAGED_PI_MANIFEST_URL=http://host/manifest.json bun packages/spirits/bin/spirits.ts -- --version
```

ホストの型は pin した `@earendil-works/pi-coding-agent` と `@earendil-works/pi-tui` の devDependencies から取るため、`tsc` は拡張をホストと同じ宣言に対して検査します。起動役のビルドは Pi のソースを必要としません (`bun scripts/build-managed-pi-inputs.ts --version <version> --out dist` のあと `bun scripts/build-binaries.ts --version <version> --inputs dist` を実行します)。通常の起動役はシェル入口＋JS で、移行用 Bootstrap だけをコンパイルします。`build-managed-pi-inputs.ts` は `--cache-dir <dir>`(`--cache-dir=<dir>` も可)で、利用者が管理するローカル領域の検証済み Pi npm ツリーと Bun tarball を再利用できます。`--out` とは分離し、メタデータは配布物に含まれません。

`SPIRITS_DEV=1` で、各セルの description・実行時間・結果種別を stderr に出力します。

## ドキュメント

- 全体設計: [`docs/spirits-design.md`](docs/spirits-design.md)
- 起動経路と managed の一式: [`docs/spirits-default-launch.md`](docs/spirits-default-launch.md)、[`docs/spirits-managed-pi.md`](docs/spirits-managed-pi.md)
- ホストの版の更新と Rollback: [`docs/spirits-host-upgrade.md`](docs/spirits-host-upgrade.md)
- フェーズ別設計: [`docs/spirits-m1-repl.md`](docs/spirits-m1-repl.md), [`docs/spirits-m2-distribution.md`](docs/spirits-m2-distribution.md), [`docs/spirits-m3-rlm.md`](docs/spirits-m3-rlm.md), [`docs/spirits-m4-harness.md`](docs/spirits-m4-harness.md), [`docs/spirits-m5-phase2.md`](docs/spirits-m5-phase2.md)
- パッケージ詳細: [`packages/spirits/README.md`](packages/spirits/README.md)
- ホストの Pi: [pi.dev](https://pi.dev), [earendil-works/pi](https://github.com/earendil-works/pi)

## ライセンス

MIT。上流 Pi の著作権表示を [`LICENSE`](LICENSE) に保持しています。[`LICENSE`](LICENSE) には、spirits が Pi のソース派生ではなく、Pi の上に動く独立の成果物であることも書いています。Prime Agent はアーキテクチャの参照のみで、コードコピーは行っていません。

## 謝辞

- [Pi](https://github.com/earendil-works/pi) by Mario Zechner and contributors — 上流のエージェントハーネス。
- [Prime Agent](https://github.com/PrimeIntellect-ai/prime-agent) by Prime Intellect — RLM 的実行モデルの参照アーキテクチャ。
