# Spec Delta

## MODIFIED Requirements

### Requirement: 既定経路の引数透過
既定経路は、ホストの CLI 引数を `--` なしでそのまま受け付け、専用 Pi へ渡さなければならない。(SHALL)
`--continue`、`--resume`、`--session`、`--fork`、`--session-dir`、`--export` を含むホストの引数を既定経路で拒否してはならない。(MUST)
spirits のサブコマンド (`update`、`managed-pi`)、`--version` / `-v`、`--help` / `-h` の扱いは起動役が定める。(SHALL)
第一引数が host 自身の第一引数でのみ dispatch されるコマンド語 (`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`) の起動は拒否してはならず (MUST NOT)、起動役は拡張 bundle の読み込み引数を付けない host を既定経路で起動し、語とその以降の引数を途中の `--` を含めて書き換えずに渡して、host の終了コードをそのまま返さなければならない。(SHALL) `--` の後ろに置いた語は host への透過扱いとする。(SHALL) コマンド語の一覧は host descriptor が持つ。

#### Scenario: 既存 session の指定
- **WHEN** 既定経路で `spirits --session <file>` を実行する
- **THEN** 引数を書き換えずに専用 Pi へ渡し、拒否メッセージを出さない

#### Scenario: 継続と再開
- **WHEN** 既定経路で `spirits --continue` および `spirits --resume` を実行する
- **THEN** 専用 Pi にそのまま渡り、起動は拒否されない

#### Scenario: サブコマンドは従来のまま
- **WHEN** 既定経路化後に `spirits update` と `spirits managed-pi help` を実行する
- **THEN** それぞれ自己更新と managed wrapper help が従来どおり実行される

#### Scenario: host のコマンド語は拒否する
- **WHEN** 既定経路で `spirits install <source>` を実行する
- **THEN** 起動役はコマンド語を理由に起動を拒否しない。host は拡張 bundle の読み込み引数を付けずに spawn され、`install <source>` がそのまま渡り、成功でも失敗でも終了コードは host の終了コードになる
- **AND** 保存先は「既定経路の agent dir」の優先に従い、`--agent-dir` と `SPIRITS_CODING_AGENT_DIR` による明示指定が無ければ `~/.spirits/agent` になり、`~/.pi/agent` には書き込まれない

#### Scenario: コマンド語の起動が bundle 引数なしである実測記録
- **WHEN** コマンド語の起動コマンドを確認する
- **THEN** 語に拡張 bundle の読み込み引数を付けるとコマンドとして実行されないことを、公式 Pi の固定 host 実測 (Pi 1.5.0 で `-e <bundle> list` は prompt 扱い、`<host> list -e <bundle>` は `Unknown option -e for "list"`) に基づいて記録したままにしている

#### Scenario: コマンド語の以降の引数とセパレータが保たれる
- **WHEN** 既定経路で `spirits mcp add <name> -- <command> <引数>` を実行する
- **THEN** host へ渡すコマンドは `mcp add <name> -- <command> <引数>` の順と値がそのまま保たれる

#### Scenario: host のコマンドが失敗した終了コードがそのまま返る
- **WHEN** 既定経路で存在しない対象を `spirits remove <source>` 実行し、host が非ゼロで終わる
- **THEN** spirits も同じ非ゼロの終了コードで終わる

#### Scenario: 第一引数でない host コマンドは透過する
- **WHEN** 既定経路で `spirits -- list` を実行する
- **THEN** 引数を書き換えずに拡張 bundle の読み込み引数を付けた専用 Pi へ渡す (host は prompt として扱う)

#### Scenario: 第一引数が語でない起動は従来のまま
- **WHEN** 既定経路で `spirits --agent-dir <dir> list` を実行する
- **THEN** 拡張 bundle の読み込み引数を付けて `--agent-dir <dir> list` をそのまま渡し、コマンド語起動の扱いにはしない

### Requirement: 単一の managed 起動
システムは、コンパイル済み・スクリプト形・未コンパイルを問わず、`spirits` の既定の起動経路として managed を起動しなければならない。(SHALL)
インストール済みのシェル入口は、検証済みの一式の Bun で起動役 JS を `--no-env-file` と一式の空設定を指す `--config` 付きで実行し、その JS が検証済みの一式の Bun で専用 Pi の npm エントリーポイントを起動して spirits 拡張 bundle を読み込む。ただし第一引数が host コマンド語の起動は、「既定経路の引数透過」に従い、拡張 bundle の読み込み引数を付けないで host を起動する。(SHALL)
既定経路は PATH 上の `pi`、システムの `pi`、フォークの実行ファイルを使用してはならない。(MUST)
一式が未導入のときの扱いは「既定経路の一式の欠落と失敗時の挙動」に従う。(SHALL)

#### Scenario: 既定の起動
- **WHEN** `SPIRITS_ROUTE` を設定せずにコンパイル済み `spirits` を起動する
- **THEN** 検証済みの一式の Bun で専用 Pi が spirits 拡張 bundle とともに起動する

#### Scenario: スクリプト形の既定起動
- **WHEN** `SPIRITS_ROUTE` を設定せずにインストール済みのスクリプト形 `spirits` を起動する
- **THEN** 一式の Bun で起動役 JS が実行され、同じ一式の Bun で専用 Pi と spirits 拡張 bundle が起動する

#### Scenario: 未コンパイル実行
- **WHEN** managed の一式を導入済みの環境で、ソースから `bun packages/spirits/bin/spirits.ts` を起動する
- **THEN** 導入済みの managed ホストを検証して起動する
