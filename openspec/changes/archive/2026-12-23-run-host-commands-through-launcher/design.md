# Design

## Context

動機は proposal.md の "Why" にあるとおり、案内された直接実行が `~/.pi/agent` に書き込む点にある。既定起動と配布の設計一次資料は `docs/spirits-design.md`(全体)と `docs/spirits-default-launch.md`(既定起動)、managed 経路と配布は `docs/spirits-managed-pi.md`・`docs/spirits-m2-distribution.md` にあり、本文はコマンド語起動の差分だけを記録して重複記述を避ける。現状の分類と起動の形は次のとおり。

- `planLauncherArgs`(`packages/spirits/bin/bootstrap.ts`)は `--version` / `--help` → `managed-pi` → `update`(自己更新か拒否)→ `openspec` → host コマンド語(`classifyHostCommandArgs` が `HostDescriptor.commandWords` と照合)→ 残りは `{ kind: "host", args }` の順で分類する。コマンド語は `host-command-refusal` になり、`formatHostCommandRefusalMessage` で直接実行コマンドを案内して exit 1 だった。
- host 起動は `runDefaultManaged`(`bin/startup.ts`)→ `runDefaultManagedStartup`(`src/managed-pi/default-route.ts`)→ `spawnManagedSet`(`src/managed-pi/launch.ts`)の 1 経路のみ。`spawnManagedSet` は host descriptor の起動前置(bundled Bun、`--no-env-file`、空の `--config`、npm エントリーポイント)に `host.extensionArgs(bundle)` を常に付け、その後に利用者引数を並べ、`SPIRITS_CODING_AGENT_DIR` などを含む子環境を `computeManagedEnv` で作り、stdio inherit で spawn して終了コードをそのまま返す。
- 実測(intent 背景)より、7 語はいずれも拡張引数を付けず第一引数に置けば host のコマンドとして動き、`mcp add <name> -- <command> …` は `--` 以降がそのまま `mcp.json` に保存され、存在しない対象の `remove` は exit 1 になる。

## Goals / Non-Goals

- Goal: コマンド語の起動を既存の既定経路のまま通し、違いを bundle 読み込み引数の有無だけに限定する。
- Goal: 拒否に紐づく処理と文言を残さない(`managedCurrentLaunchCommand` は `update` 拒否案内が使うため残す)。
- Non-Goal: 起動経路の新設、語ごとの処理、確認や追加メッセージ(intent「やらないこと」)。
- Non-Goal: シェル入口の変更。シェル入口は自己更新形・拒否形・先頭 `--` だけを分類しており、コマンド語の拒否は JS payload 側にあるため触らない。

## Decisions

### D1: `host` プランに bundle 引数の有無を持たせ、新しい plan kind にしない

`planLauncherArgs` 内で argv の第一引数と `HostDescriptor.commandWords` を直接照合し、語のときは `host-command-refusal` の代わりに `{ kind: "host", args: [...argv], loadBundle: false }` を返す。分類に D4 で削除する `classifyHostCommandArgs` は使わない。`loadBundle` はオプショナルで、既定(字段なし)は true のままとする。

- 代替案 a: `{ kind: "host-command", word, args }` の別 kind。`runLauncher` の switch に host と同一呼び出しが増え、`host` と `host-command` の 2 分岐が「bundle 引数の有無以外同じ」という約束を保てなくなる。
- 代替案 b: `hostArgs()` 相当をコマンド語にも適用する。`--` の除去が介在しないので不要。
- 既存の `planLauncherArgs` テストは `{ kind: "host", args: ["list"] }` の `toEqual` 断言が多く、フィールドなし = 従来の bundle 付き起動のままなので波及が小さい。コマンド語プランは語を含む argv をそのまま `args` に入れる(先頭除去しない。途中の `--` も保存される)。

### D2: 切り替えは `spawnManagedSet` までの 1 本のオプショナル引数で届ける

`SpawnManagedSetOptions` に `loadBundle?: boolean`(既定 true)を追加し、false のとき `host.extensionArgs(bundle)` を command から外す。`runDefaultManagedStartup` の `DefaultManagedStartupOptions` と `runDefaultManaged` 経由で `runLauncher` の `plan.loadBundle` をそのまま渡す。検証・一式導入・初回バックアップ・環境変数・cwd・stdio・終了コードの扱いは 1 行も増減しない。

- 代替案: コマンド語専用の spawn 関数を作る。intent A4「別の起動経路は作らない」に反し、子環境と stdio の契約が二重化して drift する。
- bundle の有無だけを分岐させるため、`command` の組み立ては `...(loadBundle ? host.extensionArgs(bundle) : [])` の 1 箇所に留める。

### D3: 分類の順序と語の予約は変更しない

`update`、`openspec`、`managed-pi`、`--version`、`--help` の分類をコマンド語判定より先に置く順序はそのまま。`commandWords` に `update` は含まれない(起動役が自己更新を所有)ため語表にも手を付けない。`spirits -- <語>` は従来どおり `{ kind: "host", args }`(bundle 付き)で、`--` を除去して host へ渡す。第一引数が語でない起動(`spirits --agent-dir <dir> list` など)は語判定に入らず従来の透過。

- 順序を変更しない理由: `--version` / `--help`、`managed-pi`、`update`、`openspec` は起動役が所有する語で、語表より先に分類する必要がある。語表にそれらより前へ移すべき語は無く(intent「`commandWords` の語の追加や自動観測をしない」)、順序を変えると起動役が所有する語の扱いですら変わる可能性のある変更が増えるだけなので動かさない。

### D4: 削除の範囲

削除するのは `classifyHostCommandArgs` と `HostCommandClassification`(`src/update/classify.ts`)、`formatHostCommandRefusalMessage`(`src/update/guards.ts`)、`HOST_COMMAND_PASSTHROUGH_NOTE`(`src/constants.ts`)、`LauncherPlan` の `host-command-refusal`、`SPIRITS_HELP` の「host のコマンドは here では使えない」段落。`managedCurrentLaunchCommand`、`HOST_UPDATE_PASSTHROUGH_WARNING`(`update` 拒否案内が使う)、`commandWords`(分類の語表として继续使用)は残す。help 文はコマンド語が直接使えることと、host の `update` は引き続き host 実行ファイルで打つことを 1 行で示す。

- 拒否処理を温存しない理由: intent Anchor 5 が削除を明示している。語の分類を `planLauncherArgs` の直接照合へ移すと `classifyHostCommandArgs` は呼び出し元を失い、文言と dead code を残すと help・docs とは別の挙動説明として drift する起点になる。

### D5: agent dir・バックアップ・子環境は既定経路の挙動に任せる

コマンド語起動でも `resolveLaunchAgentDir` と `backupAgentDirOnce`、`computeManagedEnv` はそのまま通るため、`install` の初回起動でも既定経路と同じ初回バックアップが走り、保存先は「既定経路の agent dir」の優先に従い、保存先の明示指定が無ければ既定値の `~/.spirits/agent` になる。この「コマンド実行のためだけの起動でもバックアップが走る」ことは既定経路と同じであり、例外を作らない(intent A4)。

- コマンド専用の初期化を作らない理由: intent A4 が既定経路との違いを bundle 引数の有無だけに限定している。バックアップ・agent dir 解決・子環境をコマンド用に分離すると同じ契約が二重化して drift する(D2 の代替案と同じ形)。

## Risks / Trade-offs

- [語を実行しに行く変化] 従来 exit 1 だった `spirits <語>` が model turn ではなく host コマンド実行になる → これが依頼の変更そのもの。語表を外れた語の扱いの変化は host-upgrade「コマンド語の照合」手順が記録する。
- [`loadBundle` の取りこぼしで bundle 付き起動になる] 語の起動が `-e <bundle> <語> …` になり、実測では `-e <bundle> list` は model への入力として扱われてコマンドが実行されない(`Unknown option -e` になるのは `<host> list -e <bundle>` の形) → 依頼が意図しない model 入力へ静かに化ける → `update-routing.test.ts` の spawn seam で command 配列に bundle パスが含まれないことと語の位置を検証する。
- [既存の bundle 付き起動が壊れる] → `spirits` / `spirits --continue` / `spirits -- list` の spawn command に bundle 引数が付くことを同じテストで回帰検証する。
- [docs の過去実測記録を書き換える] → 手順部分のみを対象とし、`docs/spirits-host-upgrade.md` の §7b 等の実測表はそのまま残す(実測事実として歴史的に正しい)。

## Migration Plan

データ移行は無い。起動役 JS の変更としてリリースに含み、`bun scripts/build-binaries.ts` で再生成した起動役が配布される。旧バイナリからの `spirits update` で通常の自己更新経路に乗る。変更前に直接実行で `~/.pi/agent` に書かれた内容の回収は本変更の範囲に含めない(intent Open Questions 参照)。

## Open Questions

- 変更前に `~/.pi/agent` に書き込まれた拡張・設定の案内や回収を別途行うかは、この change の完了条件に変えないため将来に決める。
