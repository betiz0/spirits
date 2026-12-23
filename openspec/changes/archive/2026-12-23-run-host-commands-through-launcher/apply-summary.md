# Apply summary

- Change: run-host-commands-through-launcher
- Progress: 11/11

## 1. 起動役: コマンド語を bundle 引数なしの host 起動にする

- Completed tasks: 1.1, 1.2, 1.3, 1.4

### Decisions
- `loadBundle` の受け渡しは `loadBundle: plan.loadBundle` の直接代入(`exactOptionalPropertyTypes` 無効のため条件付き spread 不要)。bundle 分岐は `spawnManagedSet` の `...(options.loadBundle === false ? [] : host.extensionArgs(bundle))` 1 箇所のみ(D2)。
- テストに `spawnHostCommand()` ヘルパー追加: spawn される Bun は検証が返す release 直下(`releases/<setId>/bun`)で `current` 経由ではないため、`directHostCommand` の先頭要素のみ置換。
- 1.2 の検証どおり 7 語すべてを spawn レベルでもループ断言(語が起動前置の直後・bundle 引数なしを `toEqual` で確認)。

### Deviations from design
None

### Interfaces for later chunks
- `LauncherPlan` の host variant: `{ kind: "host"; args: string[]; loadBundle?: boolean }`(`bin/bootstrap.ts`)
- `SpawnManagedSetOptions.loadBundle?: boolean`(`src/managed-pi/launch.ts`)、`DefaultManagedStartupOptions.loadBundle?: boolean`(`src/managed-pi/default-route.ts`。`bin/startup.ts` の `runDefaultManaged` 経由で伝達)
- 削除済み: `classifyHostCommandArgs` / `HostCommandClassification` / `formatHostCommandRefusalMessage` / `HOST_COMMAND_PASSTHROUGH_NOTE`。`SPIRITS_HELP` は「(install, remove, uninstall, list, config, auth, mcp) work as typed …」の段落に変更済み(README・docs 側は後続 chunk でこれに合わせる)

### Remaining issues
None

検証記録: `packages/spirits/test/update-routing.test.ts` 17 pass / 0 fail、`bun run check` エラー 0、`rg "classifyHostCommandArgs|formatHostCommandRefusalMessage|HOST_COMMAND_PASSTHROUGH_NOTE|host-command-refusal" packages/spirits` 0 件、`bash scripts/test-clean-env.sh check test` 全 suite pass(2619 pass / 0 fail)。tasks.md の 1.1〜1.4 を完了に変更済み。

## 2. 文書

- Completed tasks: 2.1, 2.2, 2.3, 2.4

### Decisions
- 4 README の 2 か所ずつは「7 語は `spirits` の後に打ったとおり実行され、その起動に拡張 bundle の読み込み引数が付かず、保存先は明示指定が無ければ `~/.spirits/agent`」に統一。host の `update` を host 実行ファイルで打つ説明と、`spirits update <その他の引数>` の拒否説明は不変。
- 2.2/2.3 の検証 grep がHits する語を残した: default-launch は「host コマンド語」の語を維持し段内から拒否表現を除去、design は「拒否して host 実行ファイルを案内する扱いはやめ」という削除済みの記述として `拒否して` を残した。
- 2.4「旧版の利用者への注意」に、旧案内どおり直接実行だと保存先が `~/.pi/agent` になる事実を 1 文だけ追記（案内のみ、回収機構は作らない）。

### Deviations from design
None

### Interfaces for later chunks
なし（この chunk は `README*.md`、`docs/spirits-default-launch.md`、`docs/spirits-design.md`、`docs/spirits-host-upgrade.md`、`openspec/changes/run-host-commands-through-launcher/tasks.md` のみ変更）。

### Remaining issues
None。tasks 2.1〜2.4 を `[x]` にした。検証結果: README 4 言語 × 2 か所を個別に読んで新挙動と一致を確認、`rg -n "コマンド語" docs/spirits-default-launch.md` は拒否の無い bundle 引数なし起動の段のみ、`rg -n "拒否して" docs/spirits-design.md` は語の起動説明の行のみ、host-upgrade の手順節から「`spirits <word>` が拒否されること」「host のコマンドを打つときは必ず host 実行ファイルを指定する」は消え、Pi 1.8.0 / 1.10.0 の実測表（`拒否` 列を含む）はそのまま残存。intent の Open Question（`~/.pi/agent` の回収）は未対応のまま。

## 3. 統合確認

- Completed tasks: 3.1, 3.2, 3.3

### Decisions
- 3.2 は CI スモークと同じ手順（dist を serve-static 配信、`env -i` 隔離 HOME + `SPIRITS_RELEASE_BASE_URL`/`SPIRITS_API_BASE_URL`、bootstrap prepare 後に起動役実行）。`install` 後に余分な host 呼び出しを増やさないよう、流れは install → list → remove → list（削除確認）に限定。

### Deviations from design
- なし。npm がこの環境に無いため pi/bun tarball は据え置きとし、`buildManagedInputs` を直接呼んで bundle・manifest（version 0.10.1-check）を、既存 tarball の digest のまま再生成。host artifact は変更対象外なので設計通り。

### Interfaces for later chunks
- なし（この chunk は `openspec/changes/run-host-commands-through-launcher/tasks.md` のみ変更）。dist/spirits-linux-x64 と dist/spirits-managed-pi-{extension.js,manifest.json} を 0.10.1-check で再生成済み。

### Remaining issues
- None。検証記録: `bun run check` エラー 0、`bun test` 2619 pass / 0 fail、実機は隔離 HOME で install exit 0 → `~/.spirits/agent/settings.json` 登録 → `list` 表示 → remove exit 0 → list「No packages installed.」、`~/.pi` 非作成（PI_DIR_ABSENT）、`openspec validate run-host-commands-through-launcher --strict` exit 0。tasks 3.1〜3.3 を `[x]` にした。

## Changed files

- packages/spirits/bin/bootstrap.ts
- packages/spirits/src/update/classify.ts
- packages/spirits/src/update/guards.ts
- packages/spirits/src/managed-pi/launch.ts
- packages/spirits/src/constants.ts
- packages/spirits/src/managed-pi/default-route.ts
- packages/spirits/src/managed-pi/layout.ts
- packages/spirits/src/managed-pi/host.ts
- packages/spirits/test/update-routing.test.ts
- README.md
- README.ja.md
- README.zh.md
- README.de-CH.md
- docs/spirits-default-launch.md
- docs/spirits-design.md
- docs/spirits-host-upgrade.md
- openspec/changes/run-host-commands-through-launcher/tasks.md
- /tmp/check-bundle.ts
- /tmp/rebuild-inputs.ts
- /tmp/smoke32a.sh
- /tmp/hostcmd-smoke-ext/check-extension.ts
- /tmp/smoke32b.sh
