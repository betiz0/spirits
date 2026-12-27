# Design

## Context

固定ホストは `PINNED_PI` (`packages/spirits/src/constants.ts`) と `packages/spirits/package.json` の devDependencies 2 件が `1.10.0` を指す。導入済みの一式 (`~/.spirits/managed-pi/current -> releases/pi-npm-1.10.0`) の `manifest.json` も `1.10.0` で、起動役と manifest の SHA256 照合を通してのみ使われる。手順は `docs/spirits-host-upgrade.md`、規約は `openspec/specs/host-upgrade/spec.md` と `docs/architecture/convention-registry.md` が正本で、双方とも今回変更しない (A3, A5)。

候補の実測 (2026-12-26T07:31Z): `v1.12.0` は stable で `2026-12-25T18:51:28Z` 公開、公式インストーラの `package.json` / `package-lock.json` と両型パッケージが公開済み。`@earendil-works/pi-coding-agent@1.12.0` は `2026-12-25T18:49:48.034Z` (経過 12.69 時間)、`@earendil-works/pi-tui@1.12.0` は `2026-12-25T18:46:43.392Z` (経過 12.74 時間) で、`bunfig.toml` の `[install] minimumReleaseAge = 172800` には約 35.3 時間足りない。一方 `1.11.0` は経過約 104.7 時間で門を通過する。

`packages/spirits/src/harness/intent/target.ts` の `observedPath` は、host の file tools が先頭の `@` を外す前提で `@` を slice し、先頭の `~` / `~/` だけを `homedir()` へ展開している。A6 の依頼では `1.11.0` 以降の host の file tools が先頭の `@` を外さずパスの一部として扱うとされており、この前提が反転する。ただし対象版 `1.12.0` の公式 artifact での `@` 保持は未確認であり、2.2 の実測で確定する未確認事項として扱う (`openspec/config.yaml` の design 規則)。

## Goals / Non-Goals

**Goals:**

- 固定ホストを `1.12.0` に揃え、`docs/spirits-host-upgrade.md` の手順 1〜9 を順に通す (A4)。
- 門を過ぎていない `1.12.0` を、今回の change に限る例外として `/tmp` の config 写しだけで導入する (A3, A5)。
- 意図表示の観測パスを `1.11.0` 以降の file tools の挙動へ揃える (A6)。
- `1.11.0` / `1.12.0` の上流変更、型と `--help` の差分、推移依存の移動を実測で記録する (A4)。

**Non-Goals:**

- リポジトリの `bunfig.toml`、`host-upgrade` spec の門の要件、恒久の例外ルールの変更。
- `1.11.0` / `1.12.0` で増えた host API (`ModelRuntime.dispose()`、`ToolDefinition.directCallError` など) の採用。
- 手順書に無い計測・テスト、互換性ランナーの観測項目追加、無関係な文書の修正。
- git 操作、リリース発行、OpenSpec の archive / sync、手順 10 の実行 (Workflow follow-up)。

## Decisions

### D1: 対象版は `1.12.0` に固定し、門の例外を今回だけ認める

- Option A (却下): 門を通過している `1.11.0` を採用する。利用者の依頼 (A1, A2, A3) に反し、対象版を勝手に変えることになる。
- Option B (採用): `1.12.0` を対象に固定し、48 時間の門だけを今回の例外として扱う。手順 1 の選定記録に「門の判定は不成立、利用者の決定による今回限りの例外」と実測の経過時間を残す。途中で新しい stable が出ても対象版は動かさない (host-upgrade の「選定後の新しい stable」と同じ規則)。

### D2: 例外の適用は `/tmp` の config 写しと手順 2 の 1 コマンドに閉じる

- Option A (却下): リポジトリの `bunfig.toml` の `minimumReleaseAge` を下げる、または `1.12.0` を恒久の除外リストへ入れる。今回限りの例外が将来の install 全体へ波及し、A5 と `host-upgrade` spec の門の要件に反する。
- Option B (採用): `bunfig.toml` を `/tmp` へ写し、写しの `[install]` に `minimumReleaseAgeExcludes` を 8 パッケージ (`@earendil-works/` の `pi-agent-core`、`pi-ai`、`pi-codemode`、`pi-coding-agent`、`pi-mcp`、`pi-schema`、`pi-telemetry`、`pi-tui`) だけ追加する。手順 2 の導入は `cd packages/spirits` で `bun install --config=<写しの絶対パス> --save-exact --ignore-scripts` を実行する (A5)。以降の install (手順 8 の `test-clean-env.sh` や CI 相当、`--frozen-lockfile`) は既存の `bun.lock` を使う通常どおりの経路で、門の例外は不要。Bun 1.5.0 の `bun install --help` は `--minimum-release-age-excludes` を「comma-separated or repeated; replaces the bunfig.toml list」と案内しており、config 写しのキー名は実 install で適用を確認する。

### D3: `observedPath` から `@` の除去をやめ、ホーム展開だけ残す

- 具体例: `1.10.0` では model が `read` に `@openspec/changes/add-one/intent.md` を渡すと host が `@` を外して `openspec/changes/add-one/intent.md` を開いた。旧 `observedPath` も同じ `@` を外していたため、トランスクリプトには host が開いたファイルが記録された。`1.11.0` 以降は A6 の前提どおり host が `@` を外さないため、旧 `observedPath` が外すと host が開いた `@openspec/...` とは別の `openspec/...` を記録し、settle 境界の読みと表示がずれる。
- Option A (却下): host のバージョンを見て `@` を外すか切り替える。固定ホストが 1 つに決まっているのに分岐を増やし、新しい層・設定を要する。
- Option B (採用): `AT_PREFIX` の除去をやめ、先頭の `~` / `~/` のみ `homedir()` へ展開する (A6)。先頭以外の `@` (`a@b/intent.md`) と先頭構成要素でない `~` (`~rin/intent.md`) はそのまま残す。既存の 2 件の `test(...)` を新しい挙動に合わせる。A6 由来の `@` 保持という前提が対象版の公式 artifact で確認できるまでは未確認事項として扱い、2.2 で実測して確定する。

### D4: 作業は今の作業ツリーで行い、手順 10 はタスク外に置く

- Option A (却下): 専用の git worktree を作って適用する。依頼は git 操作をタスクに入れないことを明示しており (A4 の「やらないこと」)、複数セッションが同じ cwd で動くこのリポジトリでは worktree 操作が他作業と干渉しうる。
- Option B (採用): 今の作業ツリーで手順 1〜9 を実行する。開始時に `bun.lock` の無関係な差分を確認し、在れば install を行わず報告して止まる。手順 10 (承認済み commit からの正式な再測定) はコミット後にしか実行できないため、チェックボックスにせず `## Workflow follow-up` にコマンドのみ置く (前回の `upgrade-pi-host-1-10-0` と同じ扱い)。

### D5: 検証用版と自己更新 smoke の移行元

- Option A (却下): 未公開の実リリース版を待ってビルドする。手順 7 / 7c の検証がリリースに依存し、今回の bump が止まる。
- Option B (採用): bundle・manifest・起動役・Bootstrap・自己更新 smoke で 1 つの検証用版を使う。`decideUpdate` が `"newer"` になり差し替えが止まらないよう、手順 7c に従い `0.9.14` より大きい値にする。手順 7c の旧起動役は公開済み `spirits-v0.9.14` の実コンパイル済み `spirits-linux-x64` と `.sha256` を取得して使い、既存 smoke の判定 (`spirits 0.9.14`) は変更しない (docs/spirits-host-upgrade.md、openspec/specs/host-upgrade/spec.md)。

### D6: 上流の記録は `1.11.0` と `1.12.0` の両方を対象にする

- Option A (却下): 最終版 `1.12.0` のリリースノートだけを写す。`1.11.0` の file tools の `@` 挙動変更など、`1.12.0` の差分だけでは説明できない利用者影響が落ちる (A4)。
- Option B (採用): `1.11.0` と `1.12.0` の両方の Changed / Breaking / Fixed から、利用者に見える挙動と型の export 差分、推移依存の移動を手順書の「実測の記録 (Pi 1.12.0)」へ並べる。host API の採用はしない。

## Risks / Trade-offs

- [Risk] 48 時間の門を過ぎていない版を採用するため、公開直後の修正で `1.12.1` 等が出た場合に再選定が必要になる → Mitigation: 対象版は `1.12.0` に固定し、途中で新しい stable が出てもこの change では動かさない (D1, host-upgrade の「選定後の新しい stable」)。
- [Risk] `1.12.0` の型定義や `--help` の語彙が `1.10.0` と食い違い、`tsc` または手順 7b の照合が落ちる → Mitigation: 手順 3 で実型へ反映し、手順 7b で `commandWords` / `GUARDED_OPTIONS` の差分を判定して必要な成果物だけ再生成する。型を `unknown` に潰したり assertion を緩めたりしない。
- [Risk] `1.11.0` の file tools の `@` 保持が、`@` 付きで `intent.md` を読む既存のテストや model の入力と衝突する → Mitigation: `@` 保持の確認先は 2.2 の `1.12.0` 実 artifact と既存テスト (D3 の 2 件、`packages/spirits/test/harness-intent-transcript.test.ts`) に限定する。公式モードの互換性ランナー (一次) は既存観測項目の回帰確認に限り、意図表示の `@` 付きパスを観測する項目は無いため追加しない。
- [Risk] 門の例外のための `/tmp` config 写しが残り、以降の install に誤って使われる → Mitigation: 写しは `/tmp` に置き、手順 2 の 1 コマンドにだけ `--config=` を付ける。以降は `--frozen-lockfile` の通常経路を使う (D2)。
- [Risk] 自己更新 smoke が network 経由で公開済み `spirits-v0.9.14` の起動役を取得できない → Mitigation: 手順書の慣例どおり未実行として記録し、終了コード 0 の受領まで合格にしない (D5)。
- [Risk] 手順 2〜9 のいずれかで失敗した後に途中の固定値だけが残ると、どの版に対して実測したか分からなくなる → Mitigation: そこで中止し、今回変更した `packages/spirits/package.json`・`bun.lock`・`PINNED_PI` を同じ基点 (0.1) へ揃えて戻す。無関係な差分には触れない (docs/spirits-host-upgrade.md「失敗時の中止」)

## Open Questions

- `1.12.0` の npm ツリー tarball と overlay の実測 SHA256、展開後サイズ、型 export の差分、`--help` の Options / Commands / Environment Variables の差分、および `bun.lock` の推移依存の増減は、適用時の手順 3・4・7b で実測して確定する (今回の設計・タスクの分割は変わらない)。
- `minimumReleaseAgeExcludes` の config キーが Bun 1.5.0 の `bun install --config=<写し>` で期待どおり効くかは、手順 2 の実 install で確認する (効かなければそこで中止し、固定値をコミットしない)。
- `1.12.0` の公式 artifact における file tools の先頭 `@` 保持 (A6 由来の前提) は、2.2 の実測で確定する。
