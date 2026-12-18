# 置き換え前の更新テスト基準 (タスク 1.5 → 6.3 の比較基準)

取得日時: 2026-12-18 (chunk 1 実行時)。取得方法: `cd packages/spirits && bun test test/update-run.test.ts test/update-routing.test.ts`
→ **20 pass / 0 fail / 96 expect() calls / 2 files**。

6.3 は置き換え後に同じ 2 ファイルを再走させ、下表の期待値が同一であることを確認する。

## test/update-run.test.ts

偽 HTTP fixture が記録するリクエストパス (`fixture.requests`) と、返されるリリースタグ。

| テスト | 控えてある期待値 |
| --- | --- |
| fetches nothing but the release listing when up to date | `fixture.requests === ["/repos/betiz0/spirits/releases"]` (:173)、`releaseTag: "spirits-v0.3.0"` |
| does not fetch the theme assets a release still attaches | `otherRequests(fixture) === []` (:159)。`otherRequests` は末尾が `/releases`・`/spirits-linux-x64`・`/spirits-linux-x64.sha256` を除いた残りのパス |
| replaces an equal version when --force is given | `fixture.requests.some((p) => p.endsWith("spirits-linux-x64")) === true` (:185)、`releaseTag: "spirits-v0.3.0"` |
| replaces an older binary and reports the version transition | `releaseTag: "spirits-v0.3.0"` |
| does not replace a prerelease newer than the latest stable | `fixture.requests === ["/repos/betiz0/spirits/releases"]` (:198)、`releaseTag: "spirits-v0.4.0-rc.1"` |

## test/update-routing.test.ts

| テスト | 控えてある期待値 |
| --- | --- |
| a self-update runs with the launcher's version, force flag, and environment | `run.fetchUrls.some((u) => u.includes("spirits-v0.2.0")) === true` (:131)、`releaseTag: "spirits-v0.2.0"` |
| a failing self-update stops before the managed set | `run.fetchUrls` 長さ 0 |
| `"--extensions"`/`"--all"`/`"--unknown"`/`"-h"` is refused ... (4 tests) | `run.fetchUrls` 長さ 0 |
