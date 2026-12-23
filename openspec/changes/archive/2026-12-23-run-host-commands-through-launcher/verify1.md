## Verification Report: run-host-commands-through-launcher

### Summary

| Dimension    | Status |
|--------------|--------|
| Completeness | 11/11 tasks 完了、MODIFIED 4 要件すべて実装確認 |
| Correctness  | 4/4 要件が実装対応、全 scenario にテスト・文書・実測記録の証拠あり |
| Coherence    | design D1–D5 追従、パターンの逸脱なし |

- delta specs は MODIFIED 4 件のみ (ADDED / REMOVED / RENAMED は 0 件)。binary-distribution「コンパイル済み spirits の起動」、host-upgrade「ホスト版の更新手順」、managed-pi「既定経路の引数透過」「単一の managed 起動」。
- 検証は `openspec instructions apply`(tasks 11/11、state `all_done`)、ワーキングツリーの git diff、ソース・テスト・文書の読み合わせ、`bun run check`、`bun test`、`openspec validate --strict` に基づく。

### Completeness

**Task Completion: 11/11 完了**（apply `progress`: complete 11 / remaining 0）。各タスクの検証コマンドも再実行で一致:

- 1.3 の削除物検査: `rg -n "classifyHostCommandArgs|formatHostCommandRefusalMessage|HOST_COMMAND_PASSTHROUGH_NOTE|host-command-refusal" packages/spirits` → 0 件。
- 3.1: `bun run check` → エラー 0 件。`cd packages/spirits && bun test` → **2619 pass / 0 fail**（169 ファイル、11715 expect）。
- 3.3: `openspec validate run-host-commands-through-launcher --strict` → exit 0。
- 3.2 の実機確認（隔離 HOME での `spirits install` → `list` → `remove`、`~/.spirits/agent/settings.json` への登録、`~/.pi` 非作成）は実装中の記録（メモリ 2026-12-23、CI smoke 流用の隔離 HOME 手順）で完了。本検証では code 経路（既定経路の agent dir 解決と `computeManagedEnv` が無変更で、`loadBundle` 分岐は command 配列の 1 箇所のみ、`packages/spirits/src/managed-pi/launch.ts:234`）と unit test で裏付け。

**Spec Coverage: 4/4**。実装の対応:

- managed-pi「既定経路の引数透過」: 第一引数のコマンド語を拒否せず `{ kind: "host", args: [...argv], loadBundle: false }` へ（`packages/spirits/bin/bootstrap.ts:147`、`hostArgs` 未適用で途中の `--` も保存）。語表の所有者は `HostDescriptor.commandWords`（`packages/spirits/src/managed-pi/host.ts`）。`--` の後の語は従来どおり `hostArgs` の bundle 付き透過（`packages/spirits/bin/bootstrap.ts:112-114`）。
- managed-pi「単一の managed 起動」: bundle 読み込み義務の例外を `spawnManagedSet` の `loadBundle` オプショナル（既定 true）で実装（`packages/spirits/src/managed-pi/launch.ts:234`）、`DefaultManagedStartupOptions`（`packages/spirits/src/managed-pi/default-route.ts:110-116`）→ `runDefaultManaged` の rest spread（`packages/spirits/bin/startup.ts:51-54`）→ `runLauncher` の host case（`packages/spirits/bin/bootstrap.ts:323`）で 1 本の配線。
- binary-distribution「コンパイル済み spirits の起動」: 除去は起動役自身の先頭 `--` のみ（`hostArgs` は `argv[0] === PASSTHROUGH_SEPARATOR` のときだけ除去）。語の起動は拡張引数なし、ホスト内包禁止などの変更対象外の規定は無変更。
- host-upgrade「ホスト版の更新手順」: `docs/spirits-host-upgrade.md` §7b（325・335–339 行）が「`spirits <word>` が拡張 bundle の読み込み引数を付けない host コマンド起動になることと `<host> <word>` の実行を確認」「扱いが model への入力 ⇄ host コマンドへ動く語の記録」へ更新済み。「旧版の利用者への注意」（585 行）から「host のコマンドを打つときは必ず host 実行ファイルを指定する」は消え、`update` だけが host 実行ファイル案内。版ごとの実測記録（`## 実測の記録 (Pi 1.10.0)` / `(Pi 1.8.0)`、Pi 1.5.0 の `-e <bundle> list` prompt 扱いの注記）は diff 対象外で保持。

### Correctness

**Requirement Implementation Mapping: 4/4**。

- 「拒否してはならず (MUST NOT)…bundle なしで既定経路起動…host の終了コードをそのまま返す」: 拒否経路は消滅（`LauncherPlan` から `host-command-refusal` 削除、`runLauncher` の case 削除）。終了コードは spawn 戻り値をそのまま返し、`update` 拒否（`formatUpdateRefusalMessage` / `HOST_UPDATE_PASSTHROUGH_WARNING` / `managedCurrentLaunchCommand`）は保持。
- 「語とその以降の引数を途中の `--` を含めて書き換えずに渡す」: `args: [...argv]`（先頭除去なし）で実装。
- 「コマンド語の一覧は host descriptor が持つ」: 分類は `host.commandWords.includes(first)` の直接照合で、`classifyHostCommandArgs`（語表の第 2 のコピー経路）は削除。

**Scenario Coverage: 全 scenario に証拠**（`packages/spirits/test/update-routing.test.ts`）。

- 「host のコマンド語」「bundle 引数が付く起動は従来のまま」: `every command word launches the host with the word right after the prefix and no bundle`（7 語すべてで command が接頭辞の直後に語、`toEqual` で bundle 引数の不在も証明）と `bundle loading is kept for launches that are not command words`（`spirits` / `--continue` / `-- list` / `--agent-dir <dir> list` に `-e <bundle>`）。
- plan 層: `every command word of the host descriptor plans a bundle-less host launch` / `launches that are not command words keep the bundle-loaded plan` / `a command word behind the separator stays a bundle-loaded host launch`（`toEqual`）。
- 「コマンド語の以降の引数とセパレータが保たれる」: `a command word keeps its later arguments and separator in the spawn command`（`mcp add <name> -- <command> …` の順と値）。
- 「host のコマンドが失敗した終了コードがそのまま返る」: `a host command that fails returns the host's exit code`（spawn seam の exit 1 → `runLauncher` の返り値 1）。
- 「コマンド語の起動が bundle 引数なしである実測記録」: `packages/spirits/src/managed-pi/host.ts` の `commandWords` 文書コメントと §7b の Pi 1.5.0 実測記述が保持。
- 起動役 help: `the launcher help offers the host command words and exits 0`（拒否文言なし・exit 0、`SPIRITS_HELP` は `packages/spirits/bin/bootstrap.ts:60-67`）。
- 既存 scenario（`--session` / `--continue` 透過、単一の managed 起動の 3 件、openspec 受理、隔離経路ガード等）は `managed-pi-default-route.test.ts` / `managed-pi-launch.test.ts` / `managed-pi-agent-dir.test.ts` 等の既存テストでカバレッジ維持（suite 全体 2619 pass）。

### Coherence

**Design Adherence: 追従**。

- D1: 新しい plan kind を作らず `host` プランのオプショナル `loadBundle` で実現（`packages/spirits/bin/bootstrap.ts:108`）。`--` 除去を行わない。
- D2: 切り替えは `spawnManagedSet` まで 1 本のオプショナル引数。command 組み立ての分岐は `launch.ts:234` の 1 箇所のみで、検証・導入・バックアップ・環境変数・cwd・stdio・終了コードのコードは無変更。専用 spawn 経路なし。
- D3: 分類順序は無変更（`--version`/`--help` → `managed-pi` → `update` → `openspec` → コマンド語 → 既定 host、`bootstrap.ts:133-148`）。`commandWords` に `update` が含まれないこともテストで固定。
- D4: 削除範囲は design と一致（`classifyHostCommandArgs` / `HostCommandClassification` / `formatHostCommandRefusalMessage` / `HOST_COMMAND_PASSTHROUGH_NOTE` / `host-command-refusal` を削除、`managedCurrentLaunchCommand` / `HOST_UPDATE_PASSTHROUGH_WARNING` / `commandWords` は保持）。`bootstrap.ts`・`host.ts`・`layout.ts`・テストファイルの旧拒否コメントも現挙動へ更新。
- D5: agent dir 解決・初回バックアップ・子環境は既定経路のまま（差分なし）。

**Code Pattern Consistency: 逸脱なし**。オプショナルな options フィールド＋文書コメントの既存パターン、トップレベル import のみ、テストは tasks が指定した `update-routing.test.ts` に既存の spawn seam を拡張して追加。README 4 言語（`README.md:61,181` / `README.ja.md:61,175` / `README.zh.md:61,175` / `README.de-CH.md:61,177`）は 2 か所ずつ対応する記述へ揃え、`spirits update` 引数の拒否説明は無変更。

### Issues

- **CRITICAL**: なし
- **WARNING**: なし
- **SUGGESTION**: なし

### 参考（issue ではない）

- 実装はまだワーキングツリー（未コミット、変更 16 ファイル + openspec 変更ディレクトリ）。コミットはユーザーの指示次第。
- `test-clean-env.sh` による CI 再現は実装中に全通過を記録済み（メモリ 2026-12-23）。本検証では `bun run check` と `bun test` を現セッションで再実行して緑を確認。

### Final Assessment

All checks passed. Ready for archive.（全検査合格。CRITICAL 0 / WARNING 0 / SUGGESTION 0。未検証の適用検査なし。archive 可能な状態。コミットはユーザーの指示に従って実施。）