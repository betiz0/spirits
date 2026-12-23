# Tasks

## 1. 起動役: コマンド語を bundle 引数なしの host 起動にする

- [x] 1.1 `bin/bootstrap.ts` の `planLauncherArgs` で、`host-command-refusal` を廃し、第一引数を `HostDescriptor.commandWords` と直接照合して語なら語を含む argv をそのまま `args` とした bundle 引数なしの host プランへ変える(`--` の除去は行わない、D1)。検証: `packages/spirits/test/update-routing.test.ts` の既存拒否テスト 2 件(`a host command word is refused with the host executable and no host launch` と `every command word of the host descriptor is refused`)を置き換え、7 語すべてが bundle 引数なしの host プランになること、`spirits` / `spirits --continue` / `spirits -- list` と `spirits --agent-dir <dir> list` がフィールドなし(bundle 付き)のままを `toEqual` で確認すること
- [x] 1.2 `src/managed-pi/launch.ts` の `spawnManagedSet` に bundle 読み込み引数を出すかどうかのオプショナルな切り替えを追加し(既定は従来どおり付ける)、`DefaultManagedStartupOptions` と `bin/startup.ts` 経由で `runLauncher` の host プランから届ける。検証: 同じテストファイルの既存 spawn seam(`runLauncher` が記録する spawn request)で、7 語の起動 command が起動前置の直後に語が来て bundle パス(bunfig を除く拡張引数)を含まないこと、`spirits` / `spirits --continue` / `spirits -- list` / `spirits --agent-dir <dir> list` の起動 command に bundle 引数が付くこと、`spirits mcp add <name> -- <command> <引数>` で途中の `--` と後続引数が順と値のまま保たれること、spawn が返した非ゼロ(`remove` の exit 1 相当)が `runLauncher` の返り値になること
- [x] 1.3 使われなくなる拒否処理と文言を削除する: `classifyHostCommandArgs` と `HostCommandClassification`(`src/update/classify.ts`)、`formatHostCommandRefusalMessage`(`src/update/guards.ts`)、`HOST_COMMAND_PASSTHROUGH_NOTE`(`src/constants.ts`)、`LauncherPlan` の `host-command-refusal`。`managedCurrentLaunchCommand` と `HOST_UPDATE_PASSTHROUGH_WARNING` は `update` 拒否案内が使うので残す。あわせて `bin/bootstrap.ts`、`src/managed-pi/host.ts`、`src/managed-pi/layout.ts`、`test/update-routing.test.ts` の旧拒否動作を説明するコメント(`it refuses these words`、`Both refusals therefore name the host executable.` 等)を現在の挙動へ更新する。host の実測記録と `update` の案内に関する記述は保持する。検証: `bun run check` がエラー 0 件、`rg -n "classifyHostCommandArgs|formatHostCommandRefusalMessage|HOST_COMMAND_PASSTHROUGH_NOTE|host-command-refusal" packages/spirits` が 0 件
- [x] 1.4 `SPIRITS_HELP` の「host のコマンドは here では使えない」段落を、コマンド語がそのまま使え、host の `update` は host 実行ファイルで打つことを示す記述へ更新する。検証: 置き換えた `update-routing.test.ts`(または help を断言する既存テスト)で `runLauncher({ argv: ["--help"], ... })` の出力に拒否の記載が無いことと終了コード 0 を確認する

## 2. 文書

- [x] 2.1 `README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md` の各 2 箇所、すなわち `spirits -- update ...` の直接実行を説く段落(host の他のコマンドも同じとする部分)と、ファイル末尾側の「host のコマンドは `spirits` 経由で使えません」系の注記 bullet を、`spirits install` などが既定経路でそのまま実行され、保存先の明示指定が無ければ既定値として `~/.spirits/agent` になる記述へ改める(host の `update` を host 実行ファイルで打つ説明は残す)。検証: 4 言語 × 2 箇所の計 8 か所を 1 つずつ読んで変更後の説明が新しい挙動と一致することを確認する(削除前の文言 `refuse` / `拒否` / `拒绝` / `lehnt ab` の検索消失だけでは不合格としない)。`spirits update` の引数に対する拒否の説明は変更しない
- [x] 2.2 `docs/spirits-default-launch.md` の「host コマンド語は起動役が拒否し」の段を新しい挙動へ改める。検証: 同ファイルを `rg -n "コマンド語" docs/spirits-default-launch.md` で読み、拒否の記載が無いことと、変更後の段が bundle 引数なしの host 起動として正しいことを確認する
- [x] 2.3 `docs/spirits-design.md` の手順・対応の説明部分(`HostDescriptor.commandWords` の役割、host のコマンド語の変化への対応)を、語を bundle 引数なしで起動する記述へ改める。検証: `rg -n "拒否して" docs/spirits-design.md` の該当行が語の起動説明になっていること(隔離経路の `--agent-dir` 拒否などの別概念の記述は変更しない)
- [x] 2.4 `docs/spirits-host-upgrade.md` の現在の操作案内だけを改める: §7b の照合手順(語表変更時に `spirits <word>` で確認する内容と、扱いが動く方向の記述)を bundle 引数なしの host コマンド起動の確認へ変更し、「旧版の利用者への注意」内の「host のコマンドを打つときは必ず host 実行ファイルを指定する」という現在の案内を 7 語の起動方法に合わせる。過去の実測事実は保持する(版ごとの実測表、旧版の起動役が拒否していたという事実、Pi 1.5.0 で `-e <bundle> list` が prompt 扱いという実測注記)。検証: 手順の節に「`spirits <word>` が拒否されること」と「host のコマンドを打つときは必ず host 実行ファイルを指定する」が残っていないこと、実測記録の表の行が生きていること、変更後の操作案内が 7 語の起動と一致すること

## 3. 統合確認

- [x] 3.1 `bun run check` と `cd packages/spirits && bun test` を実行し、すべて通過すること(単発テストではなく suite 全体の確認)
- [x] 3.2 隔離 HOME で実機確認を 1 回。`SPIRITS_CODING_AGENT_DIR`、`SPIRITS_CODING_AGENT_SESSION_DIR` と旧名 `PI_CODING_AGENT_DIR`、`PI_CODING_AGENT_SESSION_DIR` を解除した環境で、再生成した起動役を使い `spirits install <ローカル拡張>` → `spirits list` → `spirits remove <ローカル拡張>` を実行し、明示指定が無いときの既定値であるその隔離 HOME の `~/.spirits/agent/settings.json` への登録と `list` への表示、`~/.pi/agent` が作られていないこと、`remove` 後の削除を確認する
- [x] 3.3 `openspec validate run-host-commands-through-launcher --strict` が exit 0 であることを確認する
