# Intent

## Anchor

1. `install` / `remove` / `uninstall` / `list` / `config` / `auth` / `mcp` の 7 語を第一引数に置いた `spirits` を、拒否せず host のコマンドとして実行できるようにする。
2. host コマンド語の起動コマンドには拡張 bundle の読み込み引数を付けない。
3. 語とそれ以降の引数(途中の `--` を含む)は書き換えずにそのまま host へ渡す。
4. 起動は既定経路の処理をそのまま使い、違いは bundle 引数の有無だけにする(一式の検証と導入、初回バックアップ、環境変数、作業ディレクトリ、標準入出力は同一、host の終了コードをそのまま返す)。別の起動経路は作らない。
5. 使われなくなる host コマンド語の拒否処理と文言は削除する。`managedCurrentLaunchCommand` は `update` の案内が使うので残す。

## In and Out of Scope

In scope:

- 第一引数が `HostDescriptor.commandWords` の語なら host を bundle 引数なしで起動する処理への変更
- 使われなくなる host コマンド語の拒否処理と案内文言の削除
- 起動役の `--help`、README 4 言語版、`docs/spirits-default-launch.md`、`docs/spirits-design.md`、`docs/spirits-host-upgrade.md` の手順部分から、7 語が使えない・拒否されるという記述の修正
- 既存要件の MODIFIED:managed-pi「既定経路の引数透過」、binary-distribution「コンパイル済み spirits の起動」、host-upgrade「ホスト版の更新手順」(コマンド語の照合)
- `packages/spirits/test/update-routing.test.ts` の host コマンド語を拒否する既存テストを新しい挙動に置き換える
- 隔離 HOME での `install` → `list` → `remove` の実機確認を 1 回

Out of scope:

- `spirits update` の受け付ける形、拒否、案内文の変更(self-update の要件とシェル入口を含む)
- `spirits -- <語>` の変更。従来どおり model への入力として渡す
- 第一引数が語でない起動(例: `spirits --agent-dir <dir> list`)の変更
- 隔離経路 `spirits managed-pi` の変更
- `commandWords` の語の追加や自動観測
- 語ごとの独自処理、確認、追加メッセージ、再試行
- host の usage に出る `~/.pi/agent` などの表記の修正
- 互換ランナーの項目や新しい検査の仕組みの追加
- docs の過去の実測記録の書き換え
- ブランチ管理、git 操作、archive、sync のタスク

## Completion Criteria

- 隔離 HOME で `spirits install <ローカル拡張>` の後、`~/.spirits/agent/settings.json` に登録され、`spirits list` に表示される。`~/.pi/agent` には書き込まれない。
- `spirits mcp add <name> -- <command> <引数>` で、`--` 以降の引数が `mcp.json` に保たれる。
- host のコマンドが失敗したとき(存在しない対象の `remove` など)、`spirits` も同じ終了コード(host と同じ exit 1)で終わる。
- 7 語の起動コマンドには bundle の読み込み引数が無く、`spirits`、`spirits --continue`、`spirits -- list` には従来どおり付くことをテストで確認できる。
- `packages/spirits/test/update-routing.test.ts` の置き換え後のテストが通る。
- `openspec validate run-host-commands-through-launcher --strict` が exit 0 になる。

## Open Questions

- 変更前の案内どおりに直接実行して `~/.pi/agent` に書き込まれた拡張・設定の回収(移行または削除の案内)を、この change の範囲にするかは、コードを読んでも決められない。やらないことに明記されていない。

## Original Request

````
run-host-commands-through-launcher ## 意図 `spirits install` / `remove` / `uninstall` / `list` / `config` / `auth` / `mcp` を、利用者が打ったとおりに host のコマンドとして実行できるようにする。今は起動役が拒否し、同梱 Bun と npm エントリーポイントの直接実行コマンドを案内している。 ## 背景(実測済み。公式 Pi 1.10.0 の npm 版、Bun 1.4.5、隔離 HOME) - 案内どおりに直接実行すると、保存先が `~/.pi/agent` になる。`SPIRITS_CODING_AGENT_DIR` が渡らず、overlay の `configDir` が `.pi` のままのため。`install <ローカル拡張>` は exit 0 で成功表示になるが、書き込み先は `~/.pi/agent/settings.json` で、spirits からは見えない。 - `SPIRITS_CODING_AGENT_DIR` を渡すと `~/.spirits/agent/settings.json` に書かれる。 - 7 語とも、拡張引数を付けず第一引数に置けばコマンドとして動く。 - `mcp add <name> -- <command> --agent-dir <dir>` は、`--` 以降がそのまま `mcp.json` に保存される。 - 存在しない対象の `remove` は exit 1 になる。 ## やること 1. 第一引数が `HostDescriptor.commandWords` の語なら、拒否せずに host を起動する。拡張 bundle の読み込み引数は付けない。語とそれ以降の引数は、途中の `--` も含めて書き換えずに渡す。 2. 起動は既定経路の処理をそのまま使い、違いは bundle 引数の有無だけにする。一式の検証と導入、初回バックアップ、子プロセスの環境変数、作業ディレクトリ、標準入出力は既定経路と同じにし、host の終了コードをそのまま返す。別の起動経路は作らない。 3. 使われなくなる host コマンド語の拒否処理と文言を削除する。`managedCurrentLaunchCommand` は `update` の案内が使うので残す。 4. 起動役の `--help`、README 4 言語版、`docs/spirits-default-launch.md`、`docs/spirits-design.md`、`docs/spirits-host-upgrade.md` の手順部分から、7 語が使えない・拒否されるという記述を直す。過去の実測記録は書き換えない。 5. 次の既存要件を MODIFIED にする。 - managed-pi「既定経路の引数透過」 - binary-distribution「コンパイル済み spirits の起動」 - host-upgrade「ホスト版の更新手順」(コマンド語の照合) ## やらないこと - `spirits update` の受け付ける形、拒否、案内文の変更(self-update の要件とシェル入口を含む) - `spirits -- <語>` の変更。従来どおり model への入力として渡す - 第一引数が語でない起動(例: `spirits --agent-dir <dir> list`)の変更 - 隔離経路 `spirits managed-pi` の変更 - `commandWords` の語の追加や自動観測 - 語ごとの独自処理、確認、追加メッセージ、再試行 - host の usage に出る `~/.pi/agent` などの表記の修正 - 互換ランナーの項目や新しい検査の仕組みの追加 ## 完了条件 - `spirits install <ローカル拡張>` の後、`~/.spirits/agent/settings.json` に登録され、`spirits list` に表示される。`~/.pi/agent` には書き込まれない。 - `spirits mcp add <name> -- <command> <引数>` で、`--` 以降の引数が保たれる。 - host のコマンドが失敗したとき、`spirits` も同じ終了コードで終わる。 - 7 語の起動コマンドには bundle の読み込み引数が無く、`spirits`、`spirits --continue`、`spirits -- list` には従来どおり付く。 - `openspec validate run-host-commands-through-launcher --strict` が exit 0 になる。 ## タスクの置き方 - テストは `packages/spirits/test/update-routing.test.ts` の、host コマンド語を拒否する既存テストを新しい挙動に置き換える形にする。 - 実機確認は、隔離 HOME での `install` → `list` → `remove` の 1 回だけにする。 - ブランチ管理、git 操作、archive、sync のタスクは置かない。
````
