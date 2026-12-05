## 検証レポート: add-change-name-completion

### サマリー

| 観点 | 状態 |
|--------------|------------------|
| 完全性 | 15/15 タスク完了、ADDED 要件 8/8 に実装証拠（REMOVED / RENAMED は 0 件） |
| 正確性 | 8/8 要件をカバー、シナリオ 38/38 にテストまたは実機ログの証拠 |
| 一貫性 | 設計 10 決定すべて準拠、層表・規約正本・`verify` 層は無変更。軽微な逸脱 4 件（提案） |

実行した確認: `openspec validate add-change-name-completion --strict` 有効 / `instructions apply` は `state: all_done`・`taskTrackingConfigured: true`・`progress 15/15`・`unavailableTrackingFiles` なし / `bun test test/change-completion.test.ts` 37 pass 0 fail / `bun test test/architecture-conventions.test.ts test/verify-report-change-root.test.ts` 11 pass 0 fail / `bun run check` クリーン / `bash scripts/test-clean-env.sh check test` 1702 pass 0 fail（`find … -newer` で 12:44 UTC のログ以降に src・test の変更がないことを確認済み）。

### 要件 → 実装 → 証拠

| 要件 (spec.md) | 実装 | 主な証拠 |
| --- | --- | --- |
| `%` で補完の一覧を開く (spec.md:9) | `change-completion.ts:278` `triggerCharacters`、`:280-296` 要求の仕分けと 0 件で `null` | `change-completion.test.ts:647,661` / tmux-verify.log（3 件一覧・`%dark`・Enter 非送信） |
| `%` を印と見なす位置 (spec.md:57) | `:93` `changeWordAt()` + `constants.ts:985-1025` 境界正規表現 | `test:248-289` の 5 ケース（`100%`・`変更%`・`変更 %`・`変更（%`・`@src/%notes`）/ 実機でも同じ 4 語 |
| 候補は未アーカイブの change 名だけ (spec.md:83) | `:213` `pi.exec("openspec", ["list","--json"], {cwd: ctx.cwd, timeout})`、`signal` は渡さない | `test:292`（`args`・`cwd`・`timeout`・`signal === undefined`）、`test:311,320`。`openspec list --json` が `openspec/changes/archive/` の 41 件を返さないことは本リポジトリで実測 |
| 選んだ名前だけを現在の位置で置き換える (spec.md:109) | `:304-308` 確定時の再検査、当たると base 委譲、外れると入力を返すだけ | `test:423-470`（文中・引数・End 後・Home 後・編集中）を base に実物の `CombinedAutocompleteProvider` を使って固定 |
| 候補は一覧を開いた時点の取得を使う (spec.md:142) | `:142` バースト 1 スロット（同じ `%` 位置 + 語が保持語の拡張のときだけ再利用）、失敗回はスロットを空にする | `test:362,372,384,396` |
| 取得の失敗をほかの操作へ伝えない (spec.md:179) | `:188` `releasedRun()`（待機だけ解く）、`:139` 登録 1 回の `noticed`、`:171` 通知は failed 回のみ | `test:476,490,501,512,523,535,556` |
| 安全な change 名だけを画面に出す (spec.md:216) | `constants.ts` `CHANGE_COMPLETION_NAME` + `:235` `changeNames()`、通知文は固定 1 文 | `test:342,351` |
| 補完の登録 (spec.md:227) | `:112-134` TUI モード判定 + factory の `try`、`index.ts:212` `optional("change name completion", …)` | `test:575,595,612,625` / 実機の `[Extensions]` 起動 |

`@` と `/` を壊さないことは `shouldTriggerFileCompletion` の委譲（`:312`）と `test:637`、0 件 fixture での `@no` 一覧（tmux-verify.log）で確認済み。

### 重大

なし。

### 警告

1. **`tmux-verify.log:43` が 2 回の試行を 1 行に混同している** — 「`/opsx-apply %` → 3 件。Enter → `/opsx-apply add-dark-mode`」とあるが、`add-dark-mode` が入ったのは `/opsx-apply %dark`（1 件に絞った試行）で、`/opsx-apply %`（3 件）の Enter で入るのは先頭の `rename-store` です（`tmux-verify.log:40` 側の記録が正しい試行）。
   推奨: `tmux-verify.log:43` を「`/opsx-apply %` → 3 件、Enter → 先頭 `rename-store` が挿入され送信されない。`/opsx-apply %dark` + Enter → `/opsx-apply add-dark-mode`」に分割する。

### 提案

1. **`%` 語で候補 0 件のときに base を呼ばないため、`%` 始まりのファイル名の Tab 補完が消える** — `change-completion.ts:286,290` は `null` を返して終わり、base に渡さない。実測で pi の base は `force` 付きなら `%tmp` を接頭辞にファイル候補を 1 件返すので、`%tmp-file.ts` のような名前の補完は今回失われる。仕様側は「0 件で閉じる」を要求している（`spec.md:20`）ので挙動は仕様どおり。design の Risks に「`%` を印にしたことで `%` で始まるファイル名の Tab 補完は失う」を 1 行追記する。
2. **CLI 名と list 引数が 2 ファイル目になった** — `change-completion.ts:40-41` の `"openspec"` / `["list","--json"]` は `verify/change-root.ts:60,164` と同じ値。`src/constants.ts` の openspec 節（`OPENSPEC_CLI_TIMEOUT_MS` の隣）へ `OPENSPEC_CLI_COMMAND` / `OPENSPEC_LIST_ARGS` を移して新層から参照する（`verify` 側は触らないでよい）。
3. **要件文が名指しする制御文字がテストにない** — `test/change-completion.test.ts:342` は空白・大文字・先頭 `-`・`_`・空文字・数値のみ。`rawListResult(["\u001b[31mred\u001b[0m", …])` を 1 件足して「候補にも通知にも出ない」を固定する。
4. **entry 層の劣化ケースが新層分にない** — `test/extension-degradation.test.ts:270` に verify 層相当の「その層だけ落ちる」があるので、`addAutocompleteProvider` を拒否する host で core が動き、`optional` の通知が `change name completion` を名指すことを 1 ケース足す。
5. **task 3.2 の手順と実機の起動経路が異なる** — 手順は `bun scripts/build-binaries.ts --version 0.0.0-verify` まで作って install 経路から起動する形だが、実際は固定 managed pi の実行本体に今回の bundle（sha256 `ea8d8cd…`）を `-e` で積んで起動した。`tmux-verify.log` に起動方法と manifest の sha を記録済みなので、1 行「launcher バイナリは使わず拡張 bundle だけを差し替えて起動した」と追記する（または手順側を現実に合わせる）。

### 最終評価

重大な問題はありません。考慮すべき警告は 1 つあります。アーカイブの準備ができました（改善点が指摘されています）。スキップしたチェックはなく、提案は 5 件です。