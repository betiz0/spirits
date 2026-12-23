# Proposal

## Why

`spirits install` / `remove` / `uninstall` / `list` / `config` / `auth` / `mcp` は現在、起動役が拒否し、同梱 Bun と npm エントリーポイントの直接実行コマンドを案内する。その案内どおりに直接実行すると `SPIRITS_CODING_AGENT_DIR` が渡らず overlay の `configDir` が `.pi` のままのため、書き込み先が `~/.pi/agent` になる。`install <ローカル拡張>` は exit 0 で成功表示になるのに spirits からは見えなくなる(intent Anchor 1、背景の実測)。起動役は host を起動するときにこの環境変数を渡すため、拒否せず既定経路で起動すれば保存先は `~/.spirits/agent` になる。

## What Changes

- **BREAKING** 第一引数が `HostDescriptor.commandWords` の語なら、拒否せずに host を起動する。起動コマンドには拡張 bundle の読み込み引数を付けない(A1、A2)。語とそれ以降の引数は、途中の `--` も含めて書き換えずに渡す(A3)。
- 起動は既定経路 (`runDefaultManaged` → `runDefaultManagedStartup` → `spawnManagedSet`) をそのまま使い、違いは bundle 引数の有無だけにする。一式の検証と導入、初回バックアップ、子プロセスの環境変数、作業ディレクトリ、標準入出力は既定経路と同じで、host の終了コードをそのまま返す。別の起動経路は作らない(A4)。
- 使われなくなる host コマンド語の拒否処理と文言を削除する(A5):`planLauncherArgs` の `host-command-refusal`、`classifyHostCommandArgs`、`formatHostCommandRefusalMessage`、`HOST_COMMAND_PASSTHROUGH_NOTE`、`SPIRITS_HELP` の該当段落。`managedCurrentLaunchCommand` は `update` の拒否案内が使うので残す(A5)。
- 起動役の `--help`、README 4 言語版、`docs/spirits-default-launch.md`、`docs/spirits-design.md`、`docs/spirits-host-upgrade.md` の手順部分から、7 語が使えない・拒否されるという記述を直す。過去の実測記録は書き換えない。
- 既存要件の挙動を変える(intent 5)。すべて現行 Requirement 名と既存 Scenario 見出しを保持した MODIFIED とし、拒否の結果だけを新しい起動結果へ変える。managed-pi「既定経路の引数透過」は拒否 scenario の結果を bundle 引数なしの host 起動に変え、固定 host での実測記録と語表の所有者が host descriptor である規定を保持する。binary-distribution「コンパイル済み spirits の起動」は bundle 読み込み義務に 7 語の例外を明記し、拒否 scenario の結果を同じ起動の確認に変え、ホスト内包禁止などの変更対象外の規定を保持する。managed-pi「単一の managed 起動」は bundle 読み込み義務が無条件のため 7 語の bundle 引数なし起動と矛盾するので、同じ例外を明記する MODIFIED を加える(intent 5 の 3 件に整合のための 1 件を加えた 4 件)。host-upgrade「ホスト版の更新手順」は従来どおり MODIFIED。

変更しないこと(intent「やらないこと」):`spirits update` の受け付ける形・拒否・案内文、`spirits -- <語>`(従来どおり model への入力)、第一引数が語でない起動(例:`spirits --agent-dir <dir> list`)、隔離経路 `spirits managed-pi`、`commandWords` の語の追加や自動観測、語ごとの独自処理・確認・追加メッセージ・再試行、host usage 内の `~/.pi/agent` 表記、互換ランナーの項目や新しい検査の仕組み。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `managed-pi`: MODIFIED 2 件。「既定経路の引数透過」は第一引数のコマンド語を「透過してはならず起動役が拒否する」から「bundle 読み込み引数を付けずに host を既定経路で起動し、語と後続引数そのまま・host の終了コードを返す」へ変更し、既存 Scenario 見出し・固定 host での実測記録・語表の所有者が host descriptor である規定を保持する。「単一の managed 起動」は bundle 読み込み義務にコマンド語の例外を明記し、既存 Scenario はそのまま。`--` の後ろに置いた語の透過扱いは従来どおり。
- `binary-distribution`: MODIFIED「コンパイル済み spirits の起動」— bundle 読み込み義務に 7 語の例外を明記し、「host コマンド語の拒否」scenario の結果を拡張引数なしの起動の確認へ変更する。除去するのは起動役自身の第一引数の `--` だけで、コマンド語以降の `--` は保持すると明記し、ホスト内包禁止などの変更対象外の規定は保持する。
- `host-upgrade`:「ホスト版の更新手順」— 「コマンド語の照合」scenario で、語表変更時に起動役を再生成した後 `spirits <word>` で確認する内容を「拒否」から「bundle 引数なしの host コマンド起動」へ変更し、扱いが動く語の記録の向きを合わせる。

## Impact

- **コード**:`packages/spirits/bin/bootstrap.ts`(`LauncherPlan` の `host-command-refusal` 削除、`SPIRITS_HELP`)、`packages/spirits/src/update/classify.ts`(`classifyHostCommandArgs` 削除)、`packages/spirits/src/update/guards.ts`(`formatHostCommandRefusalMessage` 削除)、`packages/spirits/src/constants.ts`(`HOST_COMMAND_PASSTHROUGH_NOTE` 削除)、`packages/spirits/src/managed-pi/default-route.ts` と `launch.ts`(`spawnManagedSet` に bundle 引数を出すかどうかの切り替えを追加し、既定経路から届ける)。`managed-pi/host.ts` の `commandWords` と `managedCurrentLaunchCommand` はそのまま残す。あわせて `bin/bootstrap.ts`、`src/managed-pi/host.ts`、`src/managed-pi/layout.ts`、`test/update-routing.test.ts` に残る旧拒否動作を説明するコメント (例: `it refuses these words`、`Both refusals therefore name the host executable.`) を更新する。host の実測記録と `update` の案内に関する記述は保持する。
- **テスト**:`packages/spirits/test/update-routing.test.ts` の拒否テストを新しい挙動に置き換える(bundle 引数なしの spawn、後続引数と `--` の保存、終了コードの伝播、`spirits` / `spirits --continue` / `spirits -- list` の bundle 引数維持)。
- **文書**:`README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md`、`docs/spirits-default-launch.md`、`docs/spirits-design.md`、`docs/spirits-host-upgrade.md`(手順部分のみ。§7b 等の過去の実測記録表は書き換えない)。
- **ホストの公開面への依存(使う exports)**:変更なし。従来どおり managed 一式内の公式 npm パッケージのエントリーポイント(`dist/bundle/cli.js`)を起動するだけで、新しい export も deep import も増やさない。host のソースへの差分は 0 のまま。
- **固定値・配布物への影響**:`PINNED_PI`、`HostDescriptor.commandWords`、manifest の固定値は変更しない。挙動は起動役 JS に焼き込まれるため、`bun scripts/build-binaries.ts` による起動役の再生成が要る(manifest・managed 入力は変更なし)。シェル入口と自己更新は触らない。
- **依存関係**:新規依存なし。
