## Anchor

1. A1: 固定ホストの公式 Pi を `1.10.0` から `1.12.0` へ直接上げる。対象は pinned devDependencies と `PINNED_PI` が指す公式 Pi の固定版で、spirits 起動役自身の版ではない。
2. A2: `1.11.0` は中間版として踏まない。途中でさらに新しい版が出ても、この change の対象版は `1.12.0` のまま変えない。
3. A3: `1.12.0` は公開後 48 時間の門 (`bunfig.toml` の `[install] minimumReleaseAge = 172800`) を過ぎていないが、利用者の決定により、この change に限った例外として採用する。選定記録に「門の判定は不成立、利用者の決定による今回限りの例外」と実測の経過時間を書く (実測例: 2026-12-26T07:31Z 時点で `@earendil-works/pi-coding-agent` 12.69 時間、`@earendil-works/pi-tui` 12.74 時間)。
4. A4: `docs/spirits-host-upgrade.md` の手順どおりに固定版を `1.12.0` へ上げる。devDependencies、`PINNED_PI`、版を期待値に持つテスト、手順 9 の文書を更新し、`1.11.0` と `1.12.0` の両方の上流挙動変更を記録する。
5. A5: 門の例外は次の形に限る。リポジトリの `bunfig.toml` を `/tmp` へ写し、写しの `[install]` に `minimumReleaseAgeExcludes` を足す (対象は `@earendil-works/` の `pi-agent-core`、`pi-ai`、`pi-codemode`、`pi-coding-agent`、`pi-mcp`、`pi-schema`、`pi-telemetry`、`pi-tui` の 8 つだけ)。手順 2 の導入は `packages/spirits` で `bun install --config=<写しの絶対パス> --save-exact --ignore-scripts` を使い、以降の導入は通常どおり `--frozen-lockfile` で行う。
6. A6: `1.11.0` 以降で file tools がパス先頭の `@` を外さなくなったことに合わせ、`packages/spirits/src/harness/intent/target.ts` の `observedPath` から `@` の除去をやめ、関連するコメントと `packages/spirits/test/harness-intent-transcript.test.ts` の 2 件を新しい挙動へ合わせる。

## In and Out of Scope

- A4: 手順 1〜9 を順に実行し、固定版・SHA256・overlay・bundle・起動役・Bootstrap・文書の記録値を `1.12.0` の実測へ揃える (参考: `1.12.0` のリリース `v1.12.0` 公開 `2026-12-25T18:51:28Z`、`pi-linux-x64.tar.gz` の `SHA256SUMS` 行 `993e539ef8b49a0b90e6ea2bf343521af1f340917e4bbeef66c30b71711a0966`)。
- A3, A5: 手順 1 の選定記録に門不成立・今回限りの例外・実測経過時間を残し、手順 2 だけ `/tmp` の config 写しで 8 パッケージを除外して導入する。
- A4: 版と SHA256 を独立の期待値に持つテストと、コメントで `1.10.0` を固定版として挙げる箇所を追従させる。
- A4: `1.10.0` → `1.12.0` で増減した推移依存 (`bun.lock`) と、`1.11.0` / `1.12.0` の利用者に見える上流挙動変更、手順 7b の `--help` 照合結果を記録する。
- A6: `observedPath` の `@` 除去をやめ、先頭の `~` / `~/` の展開は保つ。対象 2 件の `test(...)` を新しい挙動に合わせる。

### Out of scope

- リポジトリの `bunfig.toml`、`host-upgrade` spec の門の要件、門の恒久的な例外ルールの変更。
- `1.11.0` / `1.12.0` で増えた host API (`ModelRuntime.dispose()`、`ToolDefinition.directCallError` など) の採用。
- 手順書に無い計測・テストの追加、互換性ランナーの観測項目追加。
- 今回の版上げと無関係な既存の問題・文書の修正。`openspec/config.yaml` の未コミット変更にも触れない。
- git 操作 (コミット・ブランチ・worktree)、リリース発行、OpenSpec の archive / sync、手順 10 (承認済み commit からの正式な再測定 — `## Workflow follow-up` にのみ書く)。

## Completion Criteria

- `bun run check` (ルート) が 0 件、`cd packages/spirits && bun test` に今回の変更による失敗が 0 件。
- `observedPath` の 2 件のテストが、先頭 `@` をパスの一部として扱う挙動と `~` / `~/` の展開を固定する。
- 公式 `1.12.0` の互換性ランナー (一次) が `Compatibility met` 真・必須観測すべて `confirmed`・`failed` 0 件で、結果が `evidence/primary-result.json` に在る。
- 手順書の tmux 対話検証と自己更新 smoke が通り、各 run の `evidence/tmux/<session>.exit` と `check --session` の `clean` が揃う。
- 手順 9 の検索コマンドが、旧固定版 `1.10.0`・旧 tarball のサイズと SHA256・旧 set id を歴史記録と fixture 以外で 0 件で返す。
- `1.11.0` / `1.12.0` の上流変更記録と、門不成立・今回限りの例外・実測経過時間が手順書の選定記録に残る。

## Open Questions

- なし (対象版・門の例外・範囲は利用者の依頼で確定している)。

## Original Request

````text
upgrade-pi-host-1-12-0 ## 依頼 固定ホストの公式 Pi を 1.10.0 から 1.12.0 へ直接上げる。1.11.0 は中間版として踏まない。途中でさらに新しい版が出ても、この change の対象版は 1.12.0 のまま変えない。 1.12.0 は公開後 48 時間の門を過ぎていないが、利用者の決定により、この change に限った例外として採用する。この決定を intent.md の Anchor に書く。 ## やること 1. docs/spirits-host-upgrade.md の手順どおりに固定版を 1.12.0 へ上げる - devDependencies、PINNED_PI、版を期待値に持つテスト、手順 9 の文書を更新する - 上流の挙動変更は 1.11.0 と 1.12.0 の両方の分を記録する 2. 門の例外は次の形に限る - bunfig.toml を /tmp に写し、写しの [install] に minimumReleaseAgeExcludes を足す。対象は @earendil-works/ の pi-agent-core、pi-ai、pi-codemode、pi-coding-agent、pi-mcp、pi-schema、pi-telemetry、pi-tui の 8 つだけ - 手順 2 の導入は packages/spirits で `bun install --config=<写しの絶対パス> --save-exact --ignore-scripts` を使う。以降の導入は通常どおり --frozen-lockfile で行う - 手順 1 の選定記録に、門の判定は不成立、利用者の決定による今回限りの例外、と実測の経過時間を書く 3. 1.11.0 以降で file tools がパス先頭の `@` を外さなくなったことに合わせる - packages/spirits/src/harness/intent/target.ts の observedPath から `@` の除去をやめ、関連するコメントを直す - packages/spirits/test/harness-intent-transcript.test.ts の次の 2 件を新しい挙動に合わせる - a path the host's own read tool accepts is the file shown, with or without the @ marker - the normalizer takes the marker off and expands the home shorthand ## やらないこと - リポジトリの bunfig.toml と、host-upgrade spec の門の要件の変更 - 1.11.0 と 1.12.0 で増えた host API（ModelRuntime.dispose()、ToolDefinition.directCallError など）の採用 - 手順書に無い計測・テストの追加、互換性ランナーの項目追加 - 今回の版上げと無関係な既存の問題や文書の修正。openspec/config.yaml の未コミット変更にも触らない - git 操作（コミット・ブランチ・worktree）、リリース、OpenSpec の archive / sync をタスクに入れること - 手順 10（承認済み commit からの正式な再測定）をタスクにすること。前回の upgrade-pi-host-1-10-0 と同じく、チェックボックスなしで `## Workflow follow-up` に書く
````
