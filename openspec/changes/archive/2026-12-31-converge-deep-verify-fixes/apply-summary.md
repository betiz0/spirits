# Apply summary

- Change: converge-deep-verify-fixes
- Progress: 10/10

## 1. SKILL.md の本文変更（4 点と metadata.version）

- Completed tasks: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6

### Decisions
- 変更 3 の統合例外はタスク指定どおり冒頭の計上範囲の段落・手順 3・手順 6 に書き、加えて「基点が取れない場合」の原文がある手順 4 の bullet にも例外を追記した（文書内の無矛盾のため）。
- 1.5 の指紋コマンドはテンプレート内で `change=<change>` のプレースホルダー形にした（SKILL.md は汎用スキルのため。生成時に当該 change 名が入る）。
- 1.6 の控えは `/tmp/skill-before-1.6.md` に退避し、tsrepl で `## Deciding Rules` 節全文と `## Output Format` の見出し行 22 行の突き合わせを行い、両方一致を確認した（git 不使用）。

### Deviations from design
None

### Interfaces for later chunks
- 新規の関数・型・ファイルは無し（SKILL.md の本文変更のみ）。
- 引き継ぎ: `packages/spirits/test/bundled-skills.test.ts` の 633・879 行が `version: "1.21"` を期待しており、本変更で壊れる。タスク 2.1（既存 2 件の version 期待値の追従）が更新対象。

### Remaining issues
- 上記 version 期待値はタスク 2.1 で更新されるため、本 chunk ではテストファイルに触れない（グループ 2 で解消）。
- 統合ゲート（openspec validate --strict / tsc / bun test）はグループ 3 の担当。

## 2. bundled-skills.test.ts への確認テスト追加

- Completed tasks: 2.1

### Decisions
- 新規テストは `sprt-opsx-verify-deep carries the failure-pattern section in re-verification reports` の直後、同スキルの本文テスト群の中に配置した（既存の `section()` ヘルパーによるスコープ付き検証で、4 点それぞれに該当する SKILL.md の節——Fix Instructions、Reverification Mode、When done——を確認する 1 本にまとめた）。
- 統合ゲート（`openspec validate --strict` / `tsc --noEmit` / 全体 `bun test`）は前 chunk の引き継ぎどおりグループ 3 の担当のため、この chunk では `cd packages/spirits && bun test test/bundled-skills.test.ts` の成功のみを確認した。

### Deviations from design
None

### Interfaces for later chunks
- 新規の関数・型・ファイルは無し。
- 変更: `packages/spirits/test/bundled-skills.test.ts` の version 期待値 2 件（633・879 行）を `"1.22"` に更新、新規テスト `sprt-opsx-verify-deep body carries the converge-deep-verify-fixes rules` を追加。`openspec/changes/converge-deep-verify-fixes/tasks.md` の 2.1 を `- [x]` にした。

### Remaining issues
None

## 3. 統合検証

- Completed tasks: 3.1, 3.2, 3.3

### Decisions
なし（タスクは指示どおりの検証コマンドで完了。並列度の変更のみ検証手段として使用: 既定の 32 並列では環境負荷由来の flaky 失敗が出るため、`bun test --parallel=8` でグリーンを確認した）。

### Deviations from design
None

### Interfaces for later chunks
- 新しい関数・型・ファイルは無し。
- 変更: `openspec/changes/converge-deep-verify-fixes/tasks.md` の 3.1〜3.3 を `- [x]` にした。

### Remaining issues
- 3.3 の既定並列（32 worker）実行では、`test/child-entry.test.ts`（本変更の対象外・無変更）が負荷依存で flaky に 2〜4 件失敗した（子プロセス spawn の SIGABRT / 5 秒タイムアウト。マシンのメモリ逼迫 125GB 中約 115GB 使用と並列 spawn の競合による）。単体実行・ファイル単体実行・`--parallel=8` の全スイート（2736 pass / 0 fail）・clean-env 再現で失敗の再現性はなく、変更内容（SKILL.md・bundled-skills.test.ts）との因果は無い。CI 相当の低負荷環境ではグリーンと判断する。

検証結果: 3.1 `openspec validate converge-deep-verify-fixes --strict` exit 0 / 3.2 `bun run check`（tsc --noEmit）exit 0 / 3.3 `bun test --parallel=8` 2736 pass・0 fail（bundled-skills.test.ts 43 pass、新規テスト `sprt-opsx-verify-deep body carries the converge-deep-verify-fixes rules` を含む）。

## Changed files

- packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md
- openspec/changes/converge-deep-verify-fixes/tasks.md
- packages/spirits/test/bundled-skills.test.ts
