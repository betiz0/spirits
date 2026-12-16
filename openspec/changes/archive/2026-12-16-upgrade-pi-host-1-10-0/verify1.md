# 検証レポート: upgrade-pi-host-1-10-0

## Summary

| 次元 | 状態 |
|------|------|
| Completeness | 32/32 tasks done。ADDED 要求 1 件すべて実装確認 (REMOVED / RENAMED なし) |
| Correctness | 要求 1/1 マッピング、scenario 7/7 がテストでカバー (実走 41 pass / 0 fail) |
| Coherence | design D1–D10 遵循。パターン逸脱なし。ただし formal compat 実測が未生成 (意図的な post-commit follow-up、下記 WARNING) |

検証は読み取り専用。コード・artifacts は変更していない。

## Completeness

- **Task Completion**: `openspec instructions apply` の state = `all_done`、32/35 ではなく 32/32 (`taskTrackingConfigured: true`)。チェックボックスの未完了は 0 件。
- **Spec Coverage**: delta spec (`specs/dual-model-routing/spec.md`) は `## ADDED Requirements` のみ。「振り分け先を model 節に出す」1 要求 + scenario 7 件。実装は `packages/spirits/src/routing/model-section.ts` (新設・routing 層) と `packages/spirits/src/index.ts:209,238-241` の登録 (`routingRegistered` ゲート付きの別 `attempt`、intent 節の後)。REMOVED / RENAMED は無く、baseline 照会は不要。
- 差分ファイル一覧は tasks の編集対象 (0.1–9.3) と完全に対応。範囲外の編集は git status 上に無い (`??` は change dir と model-section.ts / routing-model-section.test.ts の 3 件のみ)。

## Correctness

- **Requirement Implementation Mapping**: `model-section.ts` の handler は要求どおり — (a) `isRoutingModel(ctx.model)` が false なら即 return (物理モデル直接選択は上書きしない)、(b) `previous` を branch ではなく host 公開 export `buildContextEntries(ctx.sessionManager.getBranch())` から `latestSuccessfulModel(...)` で解く (compaction で落ちた成功応答を使わない)、(c) `resolveRequestPlan({ step, settings, phaseRole, lookup, previous })` を呼び `plan.model` が無ければ書かない (解決不能は上書きしない)、(d) `event.systemPromptOptions.sections["model"]` に host と同じ 2 形の文を書く。`systemPromptOptions.model` は書いていない (design D2 の理由 = host が `_preparePromptAndLoadout()` の後段で `_promptModel()` を再代入、という host dist 引用は task 2.1 に実測済み)。節は run 開始時に 1 度だけ決まる (`before_agent_start`)。
- **Scenario Coverage**: spec の scenario 7 件 ↔ `test/routing-model-section.test.ts` の test 7 件が 1:1 (normal 全文一致 + `route()` との一致 / review step で strong / 表示名 = ID の短縮形 `(provider: …)` / 物理モデルは `sections` を増減しない / normalMissing は無操作 / compaction で keep 範囲外の成功応答を `previous` に使わない / 他の節は無傷・位置は契約しない)。期待文は task 2.1 の host 引用から独立に書いた旨がテスト先頭コメントにある。今回実走: `bun test test/routing-model-section.test.ts test/extension-degradation.test.ts test/architecture-conventions.test.ts` = **41 pass / 0 fail** (degradation の `before_agent_start` 購読数 4→5 と routing degraded 時の model 節不在の case を確認)。
- pin 系テスト (task 3.3 の 9 ファイル) も実走: **42 pass / 0 fail**。`bun run check` (biome + scripts tsc + packages tsc) も exit 0・報告 0 件。

## Coherence

- **Design Adherence**: D1 (1.9.1 を踏まない直接 bump: `package.json` の両 pin が `"1.10.0"`、`bun.lock` に `1.8.0` の残骸なし) / D2 (`sections["model"]` 上書きのみ) / D3 (routing と別の `attempt("the routed model section")`、intent の後、`registerDualModelRouting` の signature 不変 = `routing/register.ts` は未編集) / D4 (`resolveRequestPlan` 相同入力 + `buildContextEntries` の previous、模板はファイル局所定数) / D5 (3 つの無操作条件) / D6 (host 実装を import しない — 全文字列写し) / D7 (`1.10.0-spirits.1` + overlay SHA `5e2a9a69…`) — いずれもコード・記録と一致。D9 (作業ツリーで実施、worktree なし)、D10 (検証用版 `0.9.5-verify` を bundle・binary・smoke で統一) も task 記録に一貫して現れる。
- **数値の相互整合 (独立照合)**: `PINNED_PI` の 4 値 = evidence `primary-result.json` (artifactSha256 `9d3ab63c…`、overlay `1.10.0-spirits.1` / `5e2a9a69…`、bundle `0.9.5-verify` / `602a0216…`、`targetCommit` = 現 HEAD `4e7b62ac…`) = docs の固定値表と一字一句一致。`primary-result.json` は 49 observations = confirmed 46 / not-run 3 (not-run は 1.8.0 と同じ 3 観測不能件)、`compatibilityMet: true`、`## Required observations not confirmed` = none。
- **手順 7b の差分 0 語**: 新 evidence `host-1.10.0-help.txt` と archive の `host-1.8.0-help.txt` の Options 節 long オプション集合を同じ正規表現で突き合わせ、42 = 42・追加 0・削除 0 を独立に確認。task 6.2/6.3 (判定表・`GUARDED_OPTIONS`・`commandWords` 不変) と矛盾なし。
- **Code Pattern Consistency**: 層規則 (routing → shared + host のみ。`isRoutingModel` は `../constants.ts`、host は published specifier) 、inline import なし、新モジュールは登録済みディレクトリ内 (`architecture-conventions.test.ts` pass)。コメント中の固定版言及の追従 (3.4) も `1.8.0` 残存が記録された歴史注記 2 行のみであることを実測で確認。

## Issues

### CRITICAL
なし。

### WARNING

1. **正式 (approved-commit) compat 実測が未生成 — change 自身の基準で archive 保留**: `evidence/` には `primary-result.json` のみで、1.8.0 の archive にある `final-result.json` 相当が無い。これは design D9 / proposal の意図的省略 (tasks にしない) だが、tasks.md の `## Workflow follow-up` と手順書 `docs/spirits-host-upgrade.md:485` が「一次と正式の 2 つの結果 JSON が実測の記録に並ぶまでこの変更は完了扱いせず、OpenSpec の archive も行わない」と明記している。`runnerProvenance.clean = false` の一次のみでは change 自身の gate を通らない。
   - 推奨: コミット後、clean な承認済み作業ツリーで tasks.md follow-up のコマンド (`bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root /tmp/pi-artifacts --commit <approved SHA> --out …/evidence/final-result.json`) を実行し、`targetCommit` と `runnerProvenance.clean: true` を確認して実測の記録へ paths を並べてから archive 判断をする。

### SUGGESTION
なし。

## 検証の限界 (チェックではない)

- フルスイート (task 8.2 の 2279 pass、8.3 の test-clean-env 4 suite) と tmux 8 run・自己更新 smoke は task 記録と evidence ファイル (.exit 8 本 + PROVENANCE.md) での確認に留め、再実行していない (実走は対象 set のテストと `bun run check`)。
- 1.9.1 の intro 不発、host dist 内部 (`_preparePromptAndToolLoadout` など) の引用は task 2.1 の実測引用に基づく。

## Final Assessment

CRITICAL は無し。走査したチェック (Task Completion / Spec Coverage / Requirement Mapping / Scenario Coverage / Design Adherence / Code Pattern Consistency / evidence 整合) はすべて合格。WARNING 1 件: 正式 compat 実測 (final-result.json) が未生成で、これは意図的な post-commit follow-up だが、change 自身の完了基準と手順書の規則により **この時点での archive は保留**。コミット → follow-up の formal run → 記録への path 追記の順で解除できる。