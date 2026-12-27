# ホスト (公式 Pi) の版更新手順

spirits は Pi を内包しない。実行時に使うホストは `~/.spirits/managed-pi` に導入した**公式 Pi の固定 artifact** で、spirits 側が固定しているのは次の 3 種類だけである。

| 固定値 | 場所 | 意味 |
| --- | --- | --- |
| 型検査に使うホストの型 | `packages/spirits/package.json` の devDependencies `@earendil-works/pi-coding-agent` / `@earendil-works/pi-tui` | `tsc --noEmit` が拡張を検査する相手。実行時ではなく検査時にだけ効く |
| 導入する Pi と Bun の版 | `packages/spirits/src/constants.ts` の `PINNED_PI` | managed の Pi member (npm 依存ツリー) と同梱 Bun の版。Bun の npm パッケージ名もここ |
| Pi の npm ツリーと同梱 Bun の tarball の SHA256、overlay の版と SHA256 | リリースの manifest (`spirits-managed-pi-manifest.json`) | リリースビルドが公式インストーラの版ごとの `package.json` と `package-lock.json` から依存ツリーを組み立てて計算する値。ソースの固定値ではない |
| ホスト固有の形 | `packages/spirits/src/managed-pi/host.ts` の `HostDescriptor` | package root、エントリーポイント、bundle のロード引数、ホストが読む環境変数名、host が第一引数で dispatch するコマンド語 |

版の更新とは、この 3 か所を同じ版にそろえて、実測で裏を取ることである。フォーク時代のような上流マージは存在しない。

## 更新手順

手順 2〜10 のいずれかが失敗したときは**そこで中止し、固定値をコミットしない**。コマンドは特に注記が無い限りリポジトリルートで実行する。

### 1. 対象の公式 Pi の版を決める

`@earendil-works/pi-coding-agent` の公開版から選ぶ。spirit のリリースタグ (`spirits-v*`) とホストの版は別物で、1 つの spirits リリースが 1 つのホスト版を指す。

候補の門 (すべて真の版だけを対象にする):

- 公式リリースとして公開済みで、その版の Pi 公式インストーラの `package.json` と `package-lock.json` が公開済み (`https://pi.dev/api/installer/releases/<版>/`)
- `@earendil-works/pi-coding-agent` と `@earendil-works/pi-tui` の対象版が両方 npm に公開済み
- 両型パッケージの公開から `bunfig.toml` の `[install] minimumReleaseAge` (172800 秒 = 48 時間) が過ぎている

門の確認コマンド (リポジトリルート。`--json` の `publishedAt` と `assets`、npm の `time["<版>"]` を読む。Pi の artifact は 4. で組み立てる):

```sh
gh release view v<版> --repo earendil-works/pi --json name,publishedAt,assets
curl -fsS https://pi.dev/api/installer/releases/<版>/package.json | head -n 5
curl -fsS https://pi.dev/api/installer/releases/<版>/package-lock.json | head -n 5
curl -fsS https://registry.npmjs.org/@earendil-works%2Fpi-coding-agent | grep -o "\"<版>\":\"[^\"]*\""
curl -fsS https://registry.npmjs.org/@earendil-works%2Fpi-tui | grep -o "\"<版>\":\"[^\"]*\""
```

 経過時間は `bunfig.toml` の `[install] minimumReleaseAge` (秒) と比べ、過ぎていない版は対象にしない。

候補を棄却した場合は、**採用の表と同じ書式で棄却の行を残す** (固定値は一切変更しない):

| 記録する値 | 棄却の例 |
| --- | --- |
| 棄却した版 | `1.6.1` |
| 満たさなかった条件 | 経過時間の門 (下記 3 パターンのいずれか 1 つ)、または公式依存ファイルの欠落 |
| 欠けていたもの | 対象 platform の配布物名、未公開の型パッケージ名、または欠けた公式依存ファイル名 (それぞれ別名で併記する) |
| 実測した値 | `publishedAt` / `time["<版>"]`、`SHA256SUMS` の該当有無、門の残り秒数、`package.json` / `package-lock.json` の HTTP ステータス |
| 処置 | 固定値を変更せず停止。対象版は据え置き、次版は別の計画で選定し直す |

 3 パターンの判定は次のとおり。

 - **経過時間の門**: 型パッケージの `time["<版>"]` から 172800 秒を引いた残りがある間は棄却。片方だけ門を過ぎている場合は、過ぎていない方の名前を書く。
 - **`SHA256SUMS` に配布物が無い**: `grep 'pi-linux-x64.tar.gz' SHA256SUMS` が空、またはリリースに `pi-linux-x64.tar.gz` 自体が並ばない。欠けている配布物名を書く。
 - **型パッケージが揃わない**: `curl -fsS` の JSON に `<版>` の key が無い方を名指す。両方無い場合は両方書く。
 - **公式依存ファイルが欠落**: `https://pi.dev/api/installer/releases/<版>/package.json` または `package-lock.json` が 404 のときは、その版を棄却して欠けたファイル名を書く。

 棄却した候補の SHA256 を `PINNED_PI` に書き写さない。門の判定は上の 3 コマンドの出力から行い、「新しいらしいから」で進めない。

選定した版は 1 つの変更の中で固定する。実測中に新しい適格な stable が出ても、進行中の変更の対象版は動かさず、別の計画として選定し直す。
**本次元の対象版: 1.12.0 (固定)**。

本次元の実測 (2026-12-26T12:26:26Z、`gh release view` の release と `SHA256SUMS`、`registry.npmjs.org`、`pi.dev` のインストーラ):

| 記録する値 | 実測値 |
| --- | --- |
| リリース `v1.12.0` の公開日時 | `2026-12-25T18:51:28Z` (`isPrerelease` 偽) |
| 公式インストーラ `package.json` / `package-lock.json` | `https://pi.dev/api/installer/releases/1.12.0/package.json` と `package-lock.json` がともに 200 |
| `pi-linux-x64.tar.gz` | 59,087,655 バイト、`SHA256SUMS` 行 `993e539ef8b49a0b90e6ea2bf343521af1f340917e4bbeef66c30b71711a0966  pi-linux-x64.tar.gz` |
| `@earendil-works/pi-coding-agent@1.12.0` 公開日時 | `2026-12-25T18:49:48.034Z` (経過 17.61 時間) |
| `@earendil-works/pi-tui@1.12.0` 公開日時 | `2026-12-25T18:46:43.392Z` (経過 17.66 時間) |
| 門の判定 (`minimumReleaseAge` 172800 秒 = 48.0 時間) | 双方とも約 30.3 時間不足 → **門の判定は不成立** |
| 採用の根拠と範囲 | **利用者の決定による今回限りの例外**として `1.12.0` を採用し、`1.11.0` は中間版として踏まない。例外の範囲はリポジトリの `bunfig.toml` を `/tmp/spirits-host-upgrade-1-12-0.bunfig.toml` へ写し、写しの `[install]` に `minimumReleaseAgeExcludes` を `@earendil-works/` の `pi-agent-core`、`pi-ai`、`pi-codemode`、`pi-coding-agent`、`pi-mcp`、`pi-schema`、`pi-telemetry`、`pi-tui` の 8 つだけ足し、手順 2 の 1 コマンドだけに `--config=` を付けること。以降の install は `--frozen-lockfile` の通常経路 |

歴史 record: 前回固定していた 1.10.0 の選定実測 (2026-12-16、`gh api` の release と `SHA256SUMS`、`registry.npmjs.org`、`pi.dev` のインストーラ):

| 記録する値 | 実測値 |
| --- | --- |
| リリース `v1.10.0` の公開日時 | `2026-12-11T22:48:19Z` (`isPrerelease` 偽) |
| 公式インストーラ `package.json` | `https://pi.dev/api/installer/releases/1.10.0/package.json` が 200 |
| 公式インストーラ `package-lock.json` | `https://pi.dev/api/installer/releases/1.10.0/package-lock.json` が 200 |
| `@earendil-works/pi-coding-agent@1.10.0` 公開日時 | `2026-12-11T22:25:19.042Z` |
| `@earendil-works/pi-tui@1.10.0` 公開日時 | `2026-12-11T22:20:18.827Z` |
| 門の判定 (`minimumReleaseAge` 172800 秒) | 経過 約 102.5 時間 → **門を過ぎている (真)** |

中間版の `1.9.0` / `1.9.1` は候補に見ていない (`1.9.1` を踏まない理由は「実測の記録 (Pi 1.10.0)」の先頭に書く)。

前回固定していた 1.8.0 (リリース `v1.8.0` 公開 `2026-12-03T12:41:14Z`、`pi-linux-x64.tar.gz` 59,026,468 バイト、SHA256 `acb943e33e71fe6f4db786f869724d3f43fa20dccac5d6b6b7e0d7461831a2f0`、overlay `1.8.0-spirits.1` / SHA256 `ed810c83fa653670042b6d5ab88f9f44dfcf975f69d88282ff8c25f2074a3fbd`) と、その前の 1.6.0 (リリース `v1.6.0` 公開 `2026-11-20T11:35:03Z`、`pi-linux-x64.tar.gz` 58,977,130 バイト、SHA256 `ef77dbe4379b3bdeb425a1e1b862fa3c915c255000dfe4965c98eee96a5765d1`) は**ここで観測した歴史的な基準**であり、現在の pin ではない。

### 2. 型の pin を更新する

`packages/spirits/package.json` の devDependencies を対象の版へ**完全一致**で更新し、`packages/spirits` で `bun install` する。ルートにも同じ名の workspace があるため、解決先がインストール済みの公式パッケージであることを実測で確認する (`import.meta.resolve` をリポジトリルートや `/tmp` から叩くと別の解決結果が見えることがあるので、必ず `packages/spirits` の中で確認する)。

```sh
cd packages/spirits
bun install --save-exact --ignore-scripts
```

`--ignore-scripts` は必須 (依存のライフサイクルスクリプトを実行させない)。このリポジトリはクリーンインストールも CI も `bun install --frozen-lockfile --ignore-scripts` で走るため、`--ignore-scripts` を外した手順は CI と違う経路になる。

確認は一時ファイルを `packages/spirits` に置いて実行する。

```sh
# packages/spirits/host-resolve-probe.mts (確認後に削除する)
console.log(import.meta.resolve("@earendil-works/pi-coding-agent"));
console.log(import.meta.resolve("@earendil-works/pi-tui"));
```

```sh
cd packages/spirits && bun host-resolve-probe.mts
```

`node_modules/.bun/@earendil-works+pi-coding-agent@<版>...` 配下へ解決されていれば正しい。リポジトリ内のソースへ解決される場合は、何かが workspace のソースを読んでいる。

### 3. 型検査を通す

```sh
cd packages/spirits && bun run check
```

ホストの公開型が変わっていれば、その差分を src と test の実型に反映する。型を通すために assertion を緩めたり、型を `unknown` に潰したりしない。

### 4. Pi の npm 依存ツリーと同梱 Bun を組み立てる

対象版の Pi は公式のコンパイル済みバイナリではなく、公式インストーラが使う版ごとの `package.json` と `package-lock.json` から `npm ci --ignore-scripts --omit=dev --include=optional` で組み立てた依存ツリーである。リリース工程 (`scripts/build-managed-pi-inputs.ts`) が次の順で組み立てる。

1. `https://pi.dev/api/installer/releases/<版>/package.json` と `package-lock.json` を取得する (欠落した版は 1. の棄却条件どおり対象外)。
2. 一時ディレクトリで `npm ci ...` を走らせて `node_modules` を得る。ライフサイクルスクリプトは実行しない。
3. `pi/package.json` (npm package の `package.json` の写し)、`pi/pi` (npm エントリーポイント `dist/bundle/cli.js` の写し)、`pi/node_modules/` を `pi/` 配下にまとめ、`pi-node-modules.tar.gz` にする。`node_modules/.package-lock.json` は npm の版で変わりうるので archive に入れない。エントリは名前順、mtime は epoch、owner/group は `0`、mode は固定し、gzip の `-n` で時刻と入力ファイル名を記録しない。npm の相対シンボリックリンクは解決せず、そのままコピーする。
4. 同梱 Bun の npm tarball (`@oven/bun-linux-x64`) を取得し、`bun.tgz` にする。

```sh
# リポジトリルート
rm -rf dist && bun scripts/build-managed-pi-inputs.ts --version <spirits の版> --out dist
sha256sum dist/pi-node-modules.tar.gz
tar -tzf dist/pi-node-modules.tar.gz | grep -E '^pi/(package\.json|pi|node_modules/@earendil-works/pi-coding-agent/package\.json)$'
```

完了確認は、`pi-node-modules.tar.gz` に `pi/package.json`・`pi/pi`・`pi/node_modules/@earendil-works/pi-coding-agent/package.json` が入ること、および組み立てた 2 つの tarball の SHA256 が 5. の manifest の `pi.artifact.sha256` / `bun.artifact.sha256` と一致することである。`npm` が無い環境では `bunx --bun npm@<版>` を `npm` として PATH に置く (ライフサイクルスクリプトを走らせない点は同じ)。

採用した版の digest を記録する: 組み立てた `pi-node-modules.tar.gz` と `bun.tgz` の SHA256、および直前のリリースの manifest に記録された同値。変わらない値ならそのまま、変わった値ならその差を「実測の記録」に並べる (9. の表)。

### 4b. overlay の SHA256 を実測して manifest に記録する

`PINNED_PI` は Pi と Bun の版、Bun の npm パッケージ名だけを持つ。overlay の版と SHA256 はリリースビルドが npm package の `package.json` から生成して manifest に記録する (`firstSupportedManifest()` の引数)。

`overlaySha256` は、**`pi/node_modules/@earendil-works/pi-coding-agent/package.json` から生成する overlay `package.json` の本文の SHA256** である (`overlay.ts` の `createOverlayPackageJson` が返す `sha256`。ディレクトリやツリーの digest ではない)。生成は product と同じ実関数で行う。

```sh
# リポジトリルート。組み立てた tarball を展開し、overlay.ts の実関数で本文の digest を実測する
rm -rf /tmp/pi-npm-extracted && mkdir -p /tmp/pi-npm-extracted
tar -xzf dist/pi-node-modules.tar.gz -C /tmp/pi-npm-extracted
cat > /tmp/measure-overlay.ts <<'TS'
import { readAndCreateOverlay } from "<repo>/packages/spirits/src/managed-pi/overlay.ts";
const overlay = await readAndCreateOverlay("/tmp/pi-npm-extracted/pi/node_modules/@earendil-works/pi-coding-agent");
console.log(JSON.stringify({ version: overlay.version, sha256: overlay.sha256 }));
TS
bun /tmp/measure-overlay.ts
```

 実測した `sha256` が 5. の manifest の `overlay.sha256` と一致することを確認する。overlay 版は npm package の版から `<版>-spirits.<n>` で生成する。実測せずに書き写した digest は導入時の検証 (`writeOverlayPackage` の期待値照合) で落ちる。

### 5. 拡張 bundle・manifest・起動役・Bootstrap を再生成する

managed 入力 (`bun.tgz` を含む) を先に生成してから、起動役と移行専用 Bootstrap を生成する。

```sh
# リポジトリルート。最初に managed 入力
bun scripts/build-managed-pi-inputs.ts --version <spirits の版> --out dist
# 同じ managed 入力を使ってシェル入口と Bootstrap を生成
bun scripts/build-binaries.ts --version <spirits の版> --inputs dist
```

`dist/spirits-managed-pi-extension.js`、`dist/pi-node-modules.tar.gz`、`dist/bun.tgz`、`dist/spirits-managed-pi-manifest.json` (+ 各 `.sha256`) に加えて、`dist/spirits-linux-x64`、`dist/spirits-linux-x64.sha256`、`dist/spirits-bootstrap-linux-x64`、`dist/spirits-bootstrap-linux-x64.sha256` ができる。通常の起動役はシェル入口に自己完結の JS payload を埋め込んだものでコンパイルせず、Bootstrap だけをコンパイルする。入口には `managedSetId()` が返す set id、同じ `bun.tgz` の `package/bin/bun` から計算した展開済み Bun の digest、空の `bunfig.toml` の digest を埋め込む。`sh -n dist/spirits-linux-x64` と両方の `.sha256` の `sha256sum -c` でも確認する。manifest の `setId` が `pi-npm-<Pi の版>` であること、`pi.version` が `PINNED_PI.version` と一致すること、`pi.artifact.sha256` と `bun.artifact.sha256` が 4. の実測値と一致することを確認する。ビルドは `packages/spirits/tsconfig.json` を使い、host の externals は `HostDescriptor.extensionExternals` (`@earendil-works/pi-coding-agent`、`@earendil-works/pi-tui`、`typebox`) を外部のまま残す。

### 6. 公式 artifact の互換性を実測する

公式モードは 5. のビルド出力を `--inputs` で渡す。`--inputs` を渡すと manifest が bundle とホスト artifact のピンを兼ねるため、`--bundle-version` は manifest の値から取られる。`--artifact-root` は別のディレクトリで、`loadOfficialArtifact` が読む `manifest.json`、同じ `pi-node-modules.tar.gz`、展開済みの `bun` を置く。`dist` には `manifest.json` と展開済み `bun` が無いため、`dist` をそのまま渡さない。公式モードは `pi-node-modules.tar.gz` を展開し、`pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js` を `--artifact-root/bun` の同梱 Bun で起動して測る (`--no-env-file` と空の `--config` 付き)。同梱 Bun への fallback は無く、ランナー自身の Bun で測った結果を同梱 Bun の測定として記録しない。

```sh
# リポジトリルート。artifact root を dist から作り直す
artifact_root="$(mktemp -d /tmp/spirits-pi-artifact-root.XXXXXX)"
cp dist/spirits-managed-pi-manifest.json "$artifact_root/manifest.json"
cp dist/pi-node-modules.tar.gz "$artifact_root/pi-node-modules.tar.gz"
tar -xzf dist/bun.tgz -C "$artifact_root" --strip-components=2 package/bin/bun
chmod 755 "$artifact_root/bun"
mkdir -p openspec/changes/<change>/evidence
bun scripts/managed-pi-compat/run.ts \
  --inputs dist \
  --artifact-root "$artifact_root" \
  --commit "$(git rev-parse HEAD)" \
  --out openspec/changes/<change>/evidence/primary-result.json
```

`--commit` には `HEAD` の文字列を渡さず `git rev-parse HEAD` の SHA を渡す。結果 JSON の `targetCommit` には渡した値がそのまま書かれ、10. の正式測定と SHA を並べて比較できなくなる。`--out` も対象変更ディレクトリ直下の `evidence/` に置く。`/tmp` に出す実行は試すだけの一時的な実行で、証拠にしない (`/tmp` は再起動で消え、手順書とタスクの記録から辿れない)。試したい実行を `/tmp` に出すこと自体は自由だが、証拠として数える実行は `evidence/` に出す。

完了確認は結果の `Compatibility met` が真、`failed` が 0 件、`not-run` が成功として扱われていないこと。`--host` は「別ビルドのホストを差し替えて動かす」モードで、固定成果物の互換性の証拠にはならない (`mode` が `substituted-host` として記録される)。単体での bundle 指定が必要な場合は `--bundle <path>` を明示する。

この実測は **一次** (作業ツリー) である。結果 JSON の `commit` は来歴として記録されるだけで、`--commit` はその commit から bundle をビルドしないため、作業ツリーのまま走らせた実行は「対象 commit の bundle での実行」の証拠にならない。利用者にコミットを依頼した後は 10. で同じコマンドを再生成した bundle と一緒に再実行し、その結果 JSON のパスを証拠として残す。一次の結果は捨てずにパスを並べて記録する。正式測定の完了条件は、終了コード 0、必須観測がすべて `confirmed`、`failed` 0 件、`## Required observations not confirmed` が `none` であることである。

`Compatibility met` の読み方には落とし穴がある。ランナーの定義では role / `/clear` / model のマトリクス行は「1 つでも目的が観測されれば confirmed」で、何個観測できたかは本文の行数にしか出ない。また `host-upgrade` の側は `confirmed` か `limited` を成功と数えるが、`managed-pi-compatibility` と実装は必須観測の `confirmed` を要求する。本変更は実装と同じ `Compatibility met` を正とし、この食い違いは直さない。判定の根拠として、必須観測の確認状況 (`## Required observations not confirmed` が `none` であること) と `not-run` の各行を必ず読む。

セルを実行する子プロセスは固定版の Bun に対して作った実測で動いている。版が上がったら次を固定版 (`process.execPath` が対象版の実行ファイルになる場所) で実測し、外れていたらこの手順の修正として扱う:

- `BUN_BE_BUN=1` と `--no-env-file run -` で `.ts` の本文が起動し、初回応答が速いこと (本文は標準入力から与えられ、子はディスク上のファイルを要しない)
- セッションの作業ディレクトリに `.env` と preload 付き `bunfig.toml` を置いたとき、子側の `process.env` に `.env` の値が入らず、preload が残すファイルが無いこと
- 見張り Worker の EOF: 親を `SIGKILL` したときに子が数秒以内に消えること (孤児が残らない)
- 成否確定の待機に対して、セルが登録した 0ms タイマーが先に発火すること (成否を組み立てる前の猶予が意味を持つのは、発火が間に合うときだけ)

この 4 つのうち上 3 つは 6. のランナーが項目として測る (`tsrepl cell child observations`、`cell child ignores the project .env and preload`、`no orphan cell child when the host is killed`、加えて `tsrepl cell cut short by timeout loses its state` と `tsrepl cell child survives an escaped failure`)。公式モードを 1 回通せば同じ手順で再検証され、数値は結果 JSON の `data` に残る。0ms タイマーの順序だけがテスト側の観測で、`packages/spirits/test/child-entry.test.ts` の「`setTimeout(0)` の throw が発生元セルの error になる」ケースがそれを固定している (順序が変わればこのケースが落ちる)。

### 7. ビルドした起動役を対話起動で確認する

```sh
# リポジトリルート。managed 入力を先に生成してから起動役・Bootstrap を生成する
bun scripts/build-managed-pi-inputs.ts --version <検証用の spirits 版> --out dist
bun scripts/build-binaries.ts --version <検証用の spirits 版> --inputs dist
```

生成した入口の `--version` と `-- --version` は、下の前提条件にしたがって隔離 HOME と一式を据えた後に実行する。直接 `dist/spirits-linux-x64` を実 HOME で実行しない。

#### 7 の前提条件

- **一式を隔離環境に据える**。実 HOME と実 `~/.spirits` は触らない。隔離 HOME (`/tmp/<iso>`) に `installManagedSet` を呼んで `<iso>/.spirits/managed-pi` を作り、`manifest.json` の `extension.artifact` と `installed.json` の digest が 5. の bundle を指るようにする。検証用版を実リリースから取りに行かせない (配信元がまだ無い版なら 404 で落ちる)。一時スクリプトで tarball と bundle を loopback HTTP で配信し、製品自身の導入手順 (取得・SHA256 検証・展開・overlay・記録) を通すこと。
- **agent dir と session dir の引き継ぎを断つ**。`HOME` を隔離しても `SPIRITS_CODING_AGENT_DIR` などの指定が親から残るとそちらが勝つ。pane 内のコマンドは `env -i PATH=/usr/bin:/bin HOME=<iso> TERM=xterm-256color <起動役>` の形で環境を立て直す (tmux は pane にサーバ側の環境しか渡さないので、run を起動する側にも同じ `env -i` を掛ける)。
- **`HOME` を空にしない**。`env -i … HOME=$iso` は `iso` がそのシェルで設定されていないと `HOME=` (空) になり、起動役が passwd の実 HOME を拾って**実 `~/.spirits` に session と退避記録を書く** (1.8.0 の実測で発生)。`HOME` を渡す測定は必ず次の 2 行を頭に置く。

  ```sh
  iso=/tmp/<iso>            # 隔離 HOME をこのコマンド内で明示する (前のコマンドのシェル変数は残らない)
  : "${iso:?iso が未設定}"  # 空または未設定ならここで止める (実行しない)
  test -d "$iso" || { echo "隔離 HOME が存在しない: $iso" >&2; exit 1; }
  ```

  実 HOME を触る測定 (Rollback など) では逆に `: "${HOME:?}"` を先に置いて、空の `HOME` で `~/...` が予期しない先へ展開されることを防ぐ。
- **ネットワークを要求しない provider** を隔離環境の**実際の agent dir** (`<iso>/.spirits/agent`) の `models.json` に用意する。managed agent dir に置いても読まれない。ローカルの OpenAI 互換エンドポイント (リポジトリの `scripts/managed-pi-compat/fake-provider.ts` の `startFakeProvider` がそのまま使える) に `models.json` / `auth.json` / `settings.json` (`defaultProvider` / `defaultModel`) を組で置く。
- **tmux の設定**は隔離 HOME の `~/.tmux.conf` に `set -g extended-keys on` と `set -g extended-keys-format csi-u` を書く。既定の `xterm` では `ctrl+alt+p` の修飾キーがホストに届かず、折りたたみキーが効いていないように見える。実 HOME の tmux 設定と既存サーバは触らないため、`TMUX_TMPDIR=<iso>/tmux` で別のサーバを立てる。
- **待ち時間は上げる**。`run` の stage 1 の既定は 180 秒で、対話操作が間に合わないと session を kill して 124 で終わる。`<iso>/.config/spirits-verify/config` に `TIMEOUT_SECONDS=900` を書いてから `run` するか、`extend --session <name> --seconds <n>` で延ばす。

#### 7 の実行手順

`<repo>` はリポジトリルートの絶対パス。`run` は作業ディレクトリを移したところで呼ぶため、スクリプトは**必ず `<repo>` 付きの絶対パス**で指定する (相対パスだと `<作業用ディレクトリ>/scripts/tmux-verify.sh` を探して起動しない)。状態置き場も隔離先に固定し (`SPIRITS_VERIFY_STATE_DIR`)、後の `check` も同じ値で呼ぶ。

```sh
iso=<iso>; repo=<repo>; state=<iso>/verify-state; port=<検証に空けられるポート>
mkdir -p "$state" "$iso/tmux"
cd <作業用ディレクトリ>          # 信頼ダイアログを出す Project dir にしない (一時ディレクトリ)
setsid nohup env -i PATH=/usr/bin:/bin HOME=$iso TMUX_TMPDIR=$iso/tmux TERM=xterm-256color \
  SPIRITS_VERIFY_STATE_DIR=$state \
  bash "$repo/scripts/tmux-verify.sh" run --session upgrade --port $port -- \
  env -i PATH=/usr/bin:/bin HOME=$iso TERM=xterm-256color $repo/dist/spirits-linux-x64 \
  > /tmp/verify-run.log 2>&1 < /dev/null &
echo "run-exit=$?" >> /tmp/verify-run.log
```

1. `session=` が出たら待つ前に resize する: `tmux -S <iso>/tmux/tmux-$(id -u)/default resize-window -t <セッション名>:0 -x 200 -y 60`。 pane が 80x24 のままだとヘッダがスクロールして消える。
2. 下の確認項目を **同じ pane で全て** 終える (`run` は pane の終了まで回収しないので、先に `check` を通すと同じ pane を使えない)。
3. `/quit` で pane を終わらせる。ホストの終了コマンドは `/quit` で、1.8.0 と 1.10.0 の全 run でこれにより pane が終わり `run` は 0 で回収できた。`/exit` は 1.6.0 で model への prompt として送信されることを観測している (1.8.0 では未再確認)。効かなければ `C-d`。pane を終えるのに tmux の session / server を kill しない (`kill-session` / `kill-server` は実 HOME のサーバーへ繋ぐ可能性がある)。
4. `run` の回収を待つ (`run` は残留が無く正常終了なら何も出さず 0 で終わる。背景起動なので `echo run-exit=$?` を仕込んで終了コードを読む)。**実終了コードは実行直後に `run` ログの `run-exit=` 行から、対象変更ディレクトリの `evidence/tmux/<セッション名>.exit` へ書き写す** (`<セッション名>` は `run` が `session=` に出力する実名。`--session` へ渡した基底名に 8 文字ハッシュが付くため、ログの `session=` 行と `verify-state/records/` の実名を使う) (`mkdir -p "$repo/openspec/changes/<change>/evidence/tmux"` して値だけを書く。このファイルが無い run は証拠に数えない — design D9-1。`/tmp` のログだけを残した run は再起動で値が失われて再測定になる)。
5. 回収の確認は `SPIRITS_VERIFY_STATE_DIR=$state bash "$repo/scripts/tmux-verify.sh" check --session <セッション名>` が `clean` (終了コード 0) であること。**`check` は tmux の session・プロセス・一時ディレクトリの残留の判定であり、画面内容の合否ではない**。画面の合否は 2. の各観測で取る。

 回収の証拠は次の 3 点セットで残す。`run` と `check` を**同じ `SPIRITS_VERIFY_STATE_DIR`** で呼ぶこと (`check` は既定の状態置き場に記録が無いと `clean` と出力して終了コード 0 になるため、`--session` 無しや別の状態置き場での `clean` は証拠にならない)。`run --port <port>` でポートを予約すること (`check` は `run` が記録したポートしか検査しないので、予約していないポートの非 listen は別の確認が要る)。そして `ss -ltn` などで予約ポートが listen していないこと。モデル警告の観測 (下の 3 通り) は**別の run** で起動し、それぞれの run を 3.〜5. で回収する。

#### 7 の確認項目

| 確認 | 画面に出るもの |
| --- | --- |
| 起動 art と版 | ヘッダのアートと `spirits v<検証用版>`。同じ一式で `spirits -- --version` が対象の host 版を返すこと (別コマンドで実測) |
| 会話境界 | `/spirits-clear` で `conversation cleared from the model context`。前後の応答で、clear 前の語が後続のリクエストに乗っていないことを provider 側のリクエスト本文でも確認する (画面だけの合判定にしない) |
| tsrepl のセル実行 | 会話から `tsrepl` が呼ばれ、`[value]` とセルの値が画面に出る |
| role 一覧と badge | `/spirits-role` の一覧の行順 (1.8.0 で観測し、1.10.0 でも同じ: `→ role lock` / `normal model` / `normal thinking` / `strong model` / `strong thinking` / 各 step / 末尾の行番号 `(1/21)`。操作行も空の区行も無いこと)、選択行の追従、role lock を変えたときに status line の badge (`[normal …]` ↔ `[strong …]`) が変わる。badge を見るのは routing (`settings.json` の `models.normal` / `models.strong`) が立っている状態で `/model` から `auto [spirits]` を選んだあと。`save to` 行は 1.8.0 と 1.10.0 の一覧に出ない (1.6.0 の記録では role lock の直後に在った)。Ctrl+S の既定保存は `/model` / `/thinking` の候補側の操作で、Pi の role 一覧の操作ではない |
| TODO と折りたたみ | `manage_todos` で追加した TODO の展開行 (`○ #1 …`) と、`ctrl+alt+p` (既定の `todo.toggleKey`) での集約行 (`1 pending`) と、もう一度押しての展開 |
| 拡張コマンドの Enter | 引数補完を持つ拡張コマンド (`/spirits-clear`、`/spirits-role`) で Enter を 1 回押して送信・一覧表示されること。1.6.0 の記録では 1 回目 Enter が補完の確定に使われ 2 回目 Enter が要ったが、1.8.0 と 1.10.0 では 1 回で効く (host 側の変化。手順を 1.6.0 の記録どおりに読むと誤って 2 回押してしまい、2 回目は次の入力として扱う) |
| CSI-u の入力が起動引数欄に届くこと | `/model son` のような初期値の入力欄で続けて打った文字が末尾に足される (#12676)。`/tree` 検索で CSI-u の `shift+a` (ESC [ 65 ; 2 u) が無視されず検索語へ入る (#12727)。`"` と `:` を含む平文もそのまま入力できる |
| 終了時の復元案内 (program resume) | OSC による報告・終了時に印字される案内文・実際に復元されるかを分けて取る (`--agent-dir` と program resume の項を参照) |
| `--agent-dir` を添えた起動 | 既定経路では agent dir が flag に従い、隔離経路 (`spirits managed-pi`) では拒否される。手順 7b の `--agent-dir` の項を参照 |
| `--session-dir` を添えた起動 | `spirits -- --session-dir <dir>` で起動し、session を `/new` で置き換えても同じ `<dir>` へ書かれること、既定の session dir が増加しないこと |
| モデル選択の警告 | 下記 3 点 |

モデル警告は 3 通りを別々の起動で見る。

- `spirits/auto` を既定 (`settings.json` の `defaultProvider=spirits` / `defaultModel=auto`、かつ `models.normal` が解決できる) にした起動では警告行が出ない。
- `--models '<当たらないパターン>'` を添えた起動では `Warning: No models match pattern "…"` が **起動時に 1 回だけ** 出る。
- その session で `/new` 置き換えても同じ警告が再掲されないこと (`✓ New session started` の後に警告行が現れない)。1.8.0 でも 1.10.0 でも再掲しないことを実測した。1.6.0 で観測した `takeUnreportedDiagnostics()` による起動時と session 置換後の 1 回ずつ報告という仕組みは、1.8.0 の観測とも矛盾しない (歴史的な注記)。

 既定を `spirits/auto` にして `models.normal` を置いていないと、badge は `[!]` になり context 表示は `0.0%/0` になる (pi 既定が仮想モデルなので normal が解決できない)。これは routing の未解決の表示で、ホストの警告行とは別物として読む。**1.8.0 ではこれに加えて** `models` を置いていない一式で `spirits/auto` の session を開くと `Warning: default model is unavailable; continuing with <provider>/<model>` が stdout に出る (1.6.0 の記録には無い警告行)。host が既定モデルを解決できないときの継続案内なので、消す・握り潰すことはしない。1.10.0 では `models` を置いた run で警告 0 件を確認し、`models` を置かない同一条件は測り直していない (上の文は 1.8.0 の観察)。

#### 7 の確認項目: `--agent-dir` と program resume

`--agent-dir` は 1.8.0 で追加された host の起動引数で、spirits では**既定経路が透過、隔離経路が拒否**である。両方を別コマンドで実測する (`--agent-dir=<dir>` の 1 語形は host 側でも `Unknown option` になる。flag と値を離して渡す)。

正常系は次の 7 パターン (環境変数経由 3 通りを含む)。各パターンで「agent dir が期待どおりに作られること」と「既定の `<iso>/.spirits/agent` に session が残らないこと」を見る。

| # | 与え方 | 期待 |
| --- | --- | --- |
| 1 | `spirits --agent-dir <絶対 path>` | `<絶対 path>` に `auth.json` / `models-store.json` / `bundled-skills` が出来、退避記録のキーも同じ dir |
| 2 | `spirits --agent-dir <相対 path>` (作業ディレクトリを移して起動) | 起動時の cwd 基準で解決される |
| 3 | `spirits --agent-dir '~/x'` | 隔離 HOME 基準で展開される |
| 4 | `spirits --agent-dir 'file://<絶対 path>'` | 同じ dir へ解決される |
| 5 | `SPIRITS_CODING_AGENT_DIR=<dir>` のみ | env の dir に従う (`~` と `file://` も同じ規則) |
| 6 | env と flag の両方 | **flag が勝つ** |
| 7 | `--agent-dir A --agent-dir B` | 最後の `B` が勝つ |

異常系は次の 2 パターン。

| # | 与え方 | 期待 |
| --- | --- | --- |
| 1 | `spirits --agent-dir` (値が無い) | 終了コード 1、`Error: --agent-dir requires a directory`。agent dir も退避記録も作らない |
| 2 | `spirits managed-pi --agent-dir <dir>` | 終了コード 1、`Managed Pi launch refused: unsupported managed-pi argument.` / `Rejected: --agent-dir`。`<dir>` は作られない |

値の境界の 2 形は host 実体 (`pi/pi`) で確認する。「値を伴わない」の定義が仕様の土台になるので、毎 bump で host の側も同じかを見る。

| 与え方 | 期待 (1.8.0 で 7 パターン実測。1.10.0 は透過 1 パターンと隔離経路の拒否を実測) |
| --- | --- |
| `--agent-dir --continue` (値の位置に別の語) | 直後の語を値として読む。host は終了コード 0 で `<作業ディレクトリ>/--continue` を agent dir として使い (`auth.json` と `models-store.json` を作る)、`--continue` を旗としては適用しない。spirits も同じ dir を保存先と退避対象に選ぶ |
| `--agent-dir ""` (空値) | 値なしとして扱う。host は終了コード 1 と `Error: --agent-dir requires a directory` で dir を作らない。spirits も保存先を決めない |

program resume (OSC 7577) は 3 つに分けて取る。

- **トークンの無い起動**: pane 内の shell で `!echo token=[${OSC7577_TOKEN:-unset}]` と打つと ` token=[unset]` が返り、host が子プロセス環境からトークンを消していることが分かる。raw capture に `ESC ] 7577` は出ない。
- **トークンを付けた起動**: `OSC7577_TOKEN=<token>` を渡すと raw capture に OSC 報告が 1 本と終了時の `clear=1` が出る。報告の `argv` を base64 から復元すると `spirits` / `--agent-dir <managed agent dir>` / `--session <id>` / `-e <bundle>` / cwd / terminal が入る。`--agent-dir` は managed agent dir が host 既定 (`~/.pi/agent`) と違うため必ず入り、spirits の bundle 指定 `-e` も再現される。
- **実際に復元されるか**: 終了時に stdout へ `To resume this session:` と `spirits --agent-dir <dir> --session <id>` が印字される。このコマンドを PATH 上に `spirits` の symlink を作って実行すると終了コード 0 で、同じ session file に行が足される。**印字されるコマンドには `-e <bundle>` が付かない** (OSC の方だけ付く) ため、拡張込みで復元したい場合は `-e` を補う必要がある。

`--session-dir` は `spirits -- --session-dir <dir>` でhost へ透過する。`/new` で session を置き換えても同じ `<dir>` に書かれ、既定の session dir のファイル数は増えない (`--session-dir` は env より host が優先する)。

これらの起動は必ず隔離 HOME を明示して行う (上の前提条件の 2 行を頭に置く):

```sh
iso=/tmp/<iso>; repo=<repo>; work=<iso>/workdir
: "${iso:?iso が未設定}"
mkdir -p "$work"
(cd "$work" && env -i PATH=/usr/bin:/bin HOME="$iso" TERM=xterm-256color \
  "$repo/dist/spirits-linux-x64" --agent-dir "$iso/agent" -- --print 'hello')
# 確認: $iso/agent に auth.json 等が作られ、$iso/.spirits/agent/sessions は増えない
```

### 7b. `commandWords` を新しい版の実際の CLI と照合する

`HostDescriptor.commandWords` は「ホストが自己的第一引数でだけ dispatch する語」の一覧で、起動役はこの語では拡張 bundle の読み込み引数を付けない host を既定経路で起動し、語とその以降の引数（途中の `--` を含む）を書き換えずに渡して host の終了コードを返す。これは**バージョンとともに変わる値**で、型 pin や `PINNED_PI` からは決まらない。版を上げるときは、4. で組み立てた npm ツリーの `cli.js` を同梱 Bun で起動したときの `--help` と照合する。

```sh
set=<iso>/.spirits/managed-pi/current
cli="$set/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"
"$set/bun" --no-env-file "--config=$set/bunfig.toml" run "$cli" --help
```

`--help` 自体は network も agent dir の書き換えもしないが、`HOME` は隔離したものを使う (`--help` の中で model catalog の更新や設定の初期化をしない)。

- 表に出るコマンド語と `OFFICIAL_PI_HOST.commandWords` を突き合わせ、増えた語を追加し、消えた語を削除する。語表を変えたら 5. と 7. をやり直す (語表は起動役と manifest に焼き込まれるため、`bun scripts/build-managed-pi-inputs.ts` と `bun scripts/build-binaries.ts --inputs dist` の再生成が要る)。語を足した場合は `spirits <word>` が model への入力から bundle 引数無しの host コマンド起動へ移る利用者に見える変化を、語を除いた場合はその逆へ移る利用者に見える変化を、この節の記録に残す。
- 各語について `spirits <word>` が拡張 bundle の読み込み引数を付けない host コマンド起動になることと、`<host> <word>` がコマンドとして動くことを両方確認する。読み込み引数が付いていないことは、隔離 HOME で `spirits <word>` の出力が `<host> <word>` と同じ形になり、model turn の session が agent dir に残らないことで確認する。1 語でも不一致があれば 7. に戻る。
- 判定が難しい語は host の `--help` の usage 行と `spirits <word>` の実測 (host コマンドとして dispatch されるか model prompt か) を根拠に書く。

理由: 語を**足し忘れる**と `spirits <word>` が `-e <bundle> <word>` として host に渡り、コマンドは実行されずに model turn と session が残る (Pi 1.5.0 で実測)。逆に host が dispatch しなくなった語を**消し忘れる**と、起動役はその語で bundle を省くだけなので、通常なら拡張 bundle を付けて model に渡す入力が bundle 無しで host に渡り、spirits のツールが無い model turn になる（廃止済みのコマンドが実行されることはない）。`update` はこの一覧に含めない。起動役自身が自己更新か拒否かを分類するため (`src/update/classify.ts`)、host の `update` は host 実行ファイルで打つ。

語ごとの実測は network に触れない形で取る。`<host> <word>` は引数なしでは usage か対話画面で止まるので、`</dev/null` と `timeout` を付け、出力の先頭数行と終了コードを記録する (command として dispatch さえていればよい。model への prompt になるのは不一致)。`config` のように対話 UI を開く語は、usage 行が出ない代わりに TUI の escape sequence が並ぶので、「コマンドとして dispatch された」根拠として usage 行か画面出力かを区別して書く。

```sh
iso=/tmp/<iso>
: "${iso:?iso が未設定}"            # 空の iso で HOME が空になり実 ~/.spirits を触る事故を防ぐ
set="$iso/.spirits/managed-pi/current"
cli="$set/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"
run_host() { HOME="$iso" timeout 25 "$set/bun" --no-env-file "--config=$set/bunfig.toml" run "$cli" "$@"; }
for word in install remove uninstall list config auth mcp; do
  HOME="$iso" timeout 25 spirits "$word" </dev/null >"/tmp/word-$word.log" 2>&1
  echo "spirits $word -> exit $?"
  run_host "$word" </dev/null >>"/tmp/word-$word.log" 2>&1
  echo "host $word -> exit $?"
done
```

`update` はこの一覧に入れない (検証用版番号の起動役で打つと一式が本番版へ入れ替わる)。host の版も `run_host --version` で先に実測し、対象版であることを確認してから測る。

#### 7b の起動引数の照合

`--help` はコマンド語と同じ実行ファイルから取る。照合の対象は **2 つの語彙だけ**である: `commandWords` (上の節) と `GUARDED_OPTIONS` (`managed-pi` 起動で拒否する起動引数の一覧)。host が自分の agent dir を決める語は既定経路の agent dir 解決規則 (`src/managed-pi/agent-dir-arg.ts`) にも効く。この照合は**各 bump の実測記録**であり、次回の bump への恒久契約ではない (次回は次の差分を取り直す)。

一覧の写し (Options 節の long オプション。`--help` の本文は network を触らないよう隔離 HOME で取る):

```text
# Pi 1.12.0 (本次元の実測。openspec/changes/upgrade-pi-host-1-12-0/evidence/host-1.12.0-help.txt の Options 節)
--provider --model --api-key --system-prompt --append-system-prompt --mode --print
--continue --resume --session --session-id --fork --session-dir --agent-dir --no-session
--name --models --no-tools --no-builtin-tools --tools --exclude-tools --thinking
--extension --no-extensions --no-mcp --skill --no-skills --prompt-template
--no-prompt-templates --theme --use-theme --no-themes --no-context-files --export
--list-models --verbose --tui-mode --approve --no-approve --offline --help --version
```

```text
# 前回固定していた Pi 1.8.0 (evidence/host-1.8.0-help.txt の Options 節)
--provider --model --api-key --system-prompt --append-system-prompt --mode --print
--continue --resume --session --session-id --fork --session-dir --agent-dir --no-session
--name --models --no-tools --no-builtin-tools --tools --exclude-tools --thinking
--extension --no-extensions --no-mcp --skill --no-skills --prompt-template
--no-prompt-templates --theme --use-theme --no-themes --no-context-files --export
--list-models --verbose --tui-mode --approve --no-approve --offline --help --version
```

```text
# Pi 1.6.0 で観測した歴史的な基準 (差分の基準として残す一覧。1.8.0 から --agent-dir を除いた 41 語)
--provider --model --api-key --system-prompt --append-system-prompt --mode --print
--continue --resume --session --session-id --fork --session-dir --no-session
--name --models --no-tools --no-builtin-tools --tools --exclude-tools --thinking
--extension --no-extensions --no-mcp --skill --no-skills --prompt-template
--no-prompt-templates --theme --use-theme --no-themes --no-context-files --export
--list-models --verbose --tui-mode --approve --no-approve --offline --help --version
```

差分の 3 分類 (1.10.0 → 1.12.0 の本次元の実測。1.8.0 → 1.10.0 の差分も 0 語だった):

| 分類 | 件数 | 内容 |
| --- | --- | --- |
| 追加 | 0 | Options 節は 42 語で前回固定と同じ集合 |
| 削除 | 0 | 同上 |
| 表記・意味の変更 | 0 | Commands の 8 行、Environment Variables の 51 語、Built-in Tool Names の 8 語も 1.10.0 と同一の集合 (`evidence/host-1.12.0-help.txt` と archive の `host-1.10.0-help.txt` を集合で比べた。差分は先頭の `Warning: No models available…` 3 行のみ) |

差分 0 語なので、判定表は無い (`GUARDED_OPTIONS` も `commandWords` も変えていない)。したがって 5. と 7. の再生成も `spirits <語>` / `<host> <語>` の再実測も要らない。

差分の 3 分類 (1.6.0 → 1.8.0 の実測。前回固定の記録として残す):

| 分類 | 件数 | 内容 |
| --- | --- | --- |
| 追加 | 1 | `--agent-dir <dir>` = 「Config directory for settings, auth, and resources (overrides SPIRITS_CODING_AGENT_DIR)」 |
| 削除 | 0 | Options に削除は無い |
| 表記・意味の変更 | 3 | `--session-dir` の説明が 「… **(overrides SPIRITS_CODING_AGENT_SESSION_DIR and the sessionDir setting)**」 へ拡張、`SPIRITS_CODING_AGENT_DIR` の説明が 「…**, overridden by --agent-dir**」 へ拡張、Environment Variables から `PI_TELEMETRY` が消えた |

判定表 (対象語ごとに「host の help の表記」「既定経路の agent dir 解決への影響」「`GUARDED_OPTIONS` への影響」「`commandWords` への影響」「変更要否と根拠」を並べる):

| 語 | host の help の表記 | 既定経路の agent dir 解決 | `GUARDED_OPTIONS` | `commandWords` | 変更要否と根拠 |
| --- | --- | --- | --- | --- | --- |
| `--agent-dir` | Config directory for settings, auth, and resources (overrides SPIRITS_CODING_AGENT_DIR) | 解決規則で読む (最後勝ち、`--` で停止、`~` / `file://` / 相対は cwd 基準) | 隔離経路では拒否 | 影響なし | **要** (解決規則と拒否一覧の両方に入れる) |
| `--session-dir` | Directory for session storage and lookup (overrides … and the sessionDir setting) | 無い (session dir のみ) | 引き続き拒否 | 影響なし | 不要 (表記の拡張のみ) |
| `--session` / `--fork` / `--export` | 1.6.0 と同一 | 無い | 引き続き拒否 | 影響なし | 不要 |
| `--models` | 1.6.0 と同一 | 無い | 対象外 | 影響なし | 不要 |
| `-e` / `--extension` | 1.6.0 と同一 (起動役が必ず先に 1 個付ける) | 無い | 対象外 | 影響なし | 不要 |
| `--no-extensions` / `--tools` / `--system-prompt` | 1.6.0 と同一 | 無い | 対象外 | 影響なし | 不要 |

判定は 2 つ分けて書く。**照合漏れ**は追加・変更の語が判定表に一行も無いことで、一覧の件数と表の行数を突き合わせる。**反映漏れ**は変更要否が要なのに解決規則・`GUARDED_OPTIONS`・`commandWords` のどれも変えていないこと。

再ビルドは**変更した箇所だけ**行う。語表・拒否一覧・解決規則を変えたら 5. と 7. の再生成 (bundle / 起動役) と、その語に限った `spirits <語>` / `<host> <語>` の実測をやり直す。変えていない語を全部測り直す必要は無い。`--agent-dir` の透過と拒否は上の 7 の確認項目と同じ一式で測る。

教訓として残す 2 点 (1.8.0 の実測で発生した事故):

- 検証用の版番号 (例 `0.0.0-verify`) の起動役で `spirits update` を打つと、直近リリースが大きいので**起動役と一式が本番版へ入れ替わる**。語表の実測で `update` を起動役から実行しないこと。差し替わったら `bun scripts/build-binaries.ts --version <検証用版> --inputs dist` で再現ビルドし、隔離 HOME も作り直して取り直す。
- 隔離コマンドは `HOME=<iso>` をリテラルで書く。シェル側で展開して `HOME` が空になると起動役が実 HOME を拾い、実 `~/.spirits` へ session と退避記録を書く。

### 7c. 自己更新経路を検証する (bun と network を要求する)

公開済み最新リリース `spirits-v0.9.14` の**実コンパイル済み**起動役から検証用配信元へ `spirits update` を走らせ、新しいシェル入口への置換と、同じリリースの manifest / bundle の managed root への導入を確認する。smoke はさらに、managed 一式がない状態での既定経路・隔離経路の初回起動も確認する。

 smoke を実行する前に、旧起動役の版・取得元・公開資産を記録し、公開済み最新リリース `spirits-v0.9.14` の `spirits-linux-x64` とその `.sha256` を取得できることを確認する。段1・段2は main に入っているが未リリースのため、移行元の条件に含めない。利用者が実際に通る移行は `spirits-v0.9.14` のコンパイル済み起動役から今回のリリースへの更新だけとし、ローカルで作った旧版風バイナリ、疑似旧版、他の版の結果で代替してはならない。対象成果物を取得できない場合は該当の移行確認を未完了のままにする。

```sh
# 公開済み最新リリース spirits-v0.9.14 の版・由来・公開資産を確認する
gh release view spirits-v0.9.14 --repo betiz0/spirits --json tagName,publishedAt,assets
gh release download spirits-v0.9.14 --repo betiz0/spirits \
  --pattern 'spirits-linux-x64' --pattern 'spirits-linux-x64.sha256' --dir /tmp/smoke-old
(cd /tmp/smoke-old && sha256sum -c spirits-linux-x64.sha256)

# 新しいシェル入口・Bootstrap・managed 入力を同じ版で揃える
bun scripts/build-managed-pi-inputs.ts --version <検証用版> --out dist
bun scripts/build-binaries.ts --version <検証用版> --inputs dist
test -f dist/spirits-bootstrap-linux-x64
test -f dist/spirits-bootstrap-linux-x64.sha256

sh scripts/self-update-smoke.sh /tmp/smoke-old/spirits-linux-x64 dist/spirits-linux-x64 <検証用版> \
  dist/spirits-managed-pi-manifest.json dist/spirits-managed-pi-extension.js
```

- `<old-bin>` は上記の公開済み `spirits-v0.9.14` から取得した `spirits-linux-x64`、`<new-bin>` は本次元でビルドした `dist/spirits-linux-x64`。検証用版は 0.9.14 より大きく、シェル入口・Bootstrap・bundle・manifest・2 つの tarball が組で揃ったものにする。
- smoke は `<dir of new-binary>` から `spirits-bootstrap-linux-x64` とその `.sha256`、manifest が指す `pi-node-modules.tar.gz` と `bun.tgz` も配信する。旧起動役は隔離 HOME の `.spirits/bin/spirits` に置かれ、更新後も同じパスを使う。
- 無 set の初回起動は、既定経路と隔離経路それぞれの隔離 HOME で新シェル入口を配置して行う。版確認を含むすべての起動に、隔離 `HOME`・専用 `TMPDIR`・fixture の API / release URL を渡す。
- 終了コード 0 に加えて、manifest の Bun 版 (現行は 1.5.0)、既定経路・隔離経路の Pi 版、`current -> releases/<setId>`、`installed.json` の Bun / 空設定 digest、npm の layout、取得・保存状態、一時ディレクトリの掃除を観測する。

この smoke は検証用配信元に `bun scripts/free-port.ts` と `bun scripts/serve-static.ts` を使う (python は要らない)。bun が無い環境では **実行せずに未実行として記録し、結果の受領までこの手順は合格にしない**。

公開済み最新の `spirits-v0.9.14` を移行元とする。段1・段2を含む未公開の版を待たず、この release からの更新で確認する。対象資産を取得できない場合は、本節のコンパイル済みからシェル入口への移行確認を未完了のままにする。

### 8. 全体の検査とテストを通す

```sh
bun run check
cd packages/spirits && bun test
bash scripts/test-clean-env.sh
```

`bun run check` は biome、`scripts/` の tsc、`packages/spirits` の tsc を**書き換えずに**通す。書き換えは `bun run fix` でする。`scripts/test-clean-env.sh` は CI と同じく `PI_*` / `SPIRITS_*` の無い環境で check / test / install / tmux-verify の 4 suite を順に走らせる。install と tmux-verify の suite は検証用配信元とポートの確保に `bun scripts/serve-static.ts` と `bun scripts/free-port.ts` を使うので、python は要らない (tmux-verify の suite に付いていた `python3` が無いときはスキップする規則も消えた)。tmux-verify の suite は tmux と strace を要求し、欠けている場合は環境変数 `CI` のときだけ失敗、そうでなければ suite 自身がスキップする。走らなかった範囲はスキップとして列挙し、成功に数えない。

tmux-verify の suite を `env -i` で隔离して走らせる場合、**`$TMUX` は消すが `XDG_RUNTIME_DIR` と `DBUS_SESSION_BUS_ADDRESS` は残す**。この 2 つが無いと tmux が pane を per-pane の systemd scope (`tmux-spawn-*.scope`) へ移せず、runner は scope を観測して記録に載せられず、回収もセッション ID 経路に落ちる (scope 経由で回収できた process は残存として報告される)。runner は scope の出現を待たない: 記録を書いてから起動用 FIFO の書き込み fd を開き (それがゲート開封の観測点)、開封後に pane の cgroup を 1 度読む。旧 `SCOPE_WAIT_SECONDS` は削除済み。次の形で実行する。

```sh
env -i PATH=/usr/bin:/bin:<bun の PATH> HOME=<実 HOME> \
  XDG_RUNTIME_DIR=/run/user/1000 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus \
  bash scripts/test-clean-env.sh install tmux-verify
```

壁時計の境界を検証している case が数個あり、マシンが混むと境界落ちすることがある (`kill-session-during-wait` で 2067 ms / 境界 2000 ms の実測)。両 suite は pane コマンドに `sleep` などを使って走るだけで起動役を起動しないため、その種の失敗は host の版とは無関係ですぐに再実行して切り分ける。

### 9. 固定値と文書を更新する

実測した版・サイズ・件数を、次の文書から更新する。1 箇所の修正で済む値ではないため、検索して残りを潰す。

| 文書 | 更新するもの |
| --- | --- |
| `docs/spirits-host-upgrade.md` | 本書の固定値と「実測の記録」 |
| `docs/spirits-design.md` | 固定しているホストの版、`-- --version` の実測値、command 語の根拠 |
| `docs/spirits-managed-pi.md` | 対応 set (版・set id `pi-npm-<版>`・tarball の SHA256) と互換の状況 |
| `docs/spirits-default-launch.md` | 初回起動の tarball サイズ・導入後の容量・戻し方 |
| `docs/architecture/fixed-value-constants.md` | Pi と Bun の tarball の SHA256・overlay が manifest の値であること |
| `README.md` / `README.ja.md` / `README.zh.md` / `README.de-CH.md` | tarball のサイズと導入後の容量 (4 言語すべて) |

起動役と Bootstrap は、5. で同じ `dist` から生成した実体だけを照合する。旧コンパイル済み通常起動役の
サイズ・digest を現行表に残さず、過去の測定は履歴として分ける。生成入口の先頭 2 行でシェル形式を確認し、
両資産の sidecar・資産名・サイズ・全 SHA256 を照合して現行表へ記録する:

```sh
head -n 2 dist/spirits-linux-x64 | grep -F '#!/bin/sh'
head -n 2 dist/spirits-linux-x64 | grep -F '# Generated by scripts/build-binaries.ts. Do not edit.'
(cd dist && sha256sum -c spirits-linux-x64.sha256 && sha256sum -c spirits-bootstrap-linux-x64.sha256)
sha256sum dist/spirits-linux-x64 dist/spirits-bootstrap-linux-x64
stat -c '%n %s bytes' dist/spirits-linux-x64 dist/spirits-bootstrap-linux-x64
# 現行表の起動役行が新形式で一意にあり、Bootstrap 行もあることを確認する。
# 旧コンパイル済みの起動役行が残っていると、件数か形式の検査が失敗する。
current_record=$(sed -n '/^## 実測の記録 (Pi 1.12.0)$/,/^## 実測の記録 (Pi 1.10.0)$/p' docs/spirits-host-upgrade.md)
printf '%s\n' "$current_record" | rg -n '^\| 起動役 \|.*シェル入口'
printf '%s\n' "$current_record" | rg -n '^\| Bootstrap \|.*spirits-bootstrap-linux-x64'
test "$(printf '%s\n' "$current_record" | rg -c '^\| 起動役 \|')" = 1
test "$(printf '%s\n' "$current_record" | rg -c '^\| Bootstrap \|')" = 1
```

残りの確認は目視ではなく検索コマンドで取る (0 件が合格):

```sh
rg -n "<旧の host 版>|<旧 tarball のサイズ>|<旧 artifact SHA256>|<旧 set id>" \
  README.md README.ja.md README.zh.md README.de-CH.md \
  docs/spirits-host-upgrade.md docs/spirits-design.md docs/spirits-managed-pi.md docs/spirits-default-launch.md
rg -n "1\.5\.0" packages/spirits/src packages/spirits/test
rg -n "pi-npm-|pi-node-modules|bunfig.toml" \
  docs/spirits-managed-pi.md docs/spirits-host-upgrade.md docs/spirits-design.md docs/architecture/fixed-value-constants.md
```

 3 件目の検索は、npm の artifact・layout・set id が 4 つの文書に残っていることの確認 (各 1 件以上) である。

 2 件目の検索は、据え置く現行 Bun 版 `1.5.0` に由来する固定値 (`packages/spirits/src/constants.ts` の `PINNED_PI.bunVersion`)、独立した Bun 版の期待値を持つテスト (`packages/spirits/test/bun-gate.test.ts`、`managed-pi-manifest.test.ts`、`managed-pi-compat-evidence.test.ts`、`managed-pi-compat-runner.test.ts` など) と Bun 1.5.0 の挙動注記 (`packages/spirits/src/managed-pi/host.ts`)、ならびに旧 Pi 版 `1.5.0` の `packages/spirits/test/fixtures/architecture/**` fixture リテラルと「1.5.0 で観測した」と明記した歴史的注記だけが残ってよい (design D5)。それ以外は 0 件。

 また、日本語の語を中国語簡体字で書いた字形 («隔離» を簡体で書いた語、«証拠» を簡体で書いた語、«失敗» を簡体で書いた語) が混ざっていないかを、エディタ側の検索で確認する。検索コマンドに字形そのものを書くと自分の行に当たるため、本書のコマンドには載せない。

`docs/spirits-managed-pi-design.md`、`docs/spirits-upstream-issues.md`、`docs/agent-data-compat/` は**その版で観測した一次資料として残す** (新しい版の写しに書き換えない)。上の検索にもこれらを含めない。

### 10. 承認済み commit から正式に再測定する

1〜9 が揃った状態で利用者にコミットを依頼し、その SHA を記録する (`bun.lock` を含むコミットになる)。その後、**その commit から** bundle と起動役を再生成して 6. と同じコマンドを `--commit <その SHA>` で実行する。

```sh
git rev-parse HEAD
bun scripts/build-managed-pi-inputs.ts --version <spirits の版> --out dist
bun scripts/build-binaries.ts --version <spirits の版> --inputs dist   # 起動役・Bootstrap も同じ commit から再生成
artifact_root="$(mktemp -d /tmp/spirits-pi-artifact-root.XXXXXX)"
cp dist/spirits-managed-pi-manifest.json "$artifact_root/manifest.json"
cp dist/pi-node-modules.tar.gz "$artifact_root/pi-node-modules.tar.gz"
tar -xzf dist/bun.tgz -C "$artifact_root" --strip-components=2 package/bin/bun
chmod 755 "$artifact_root/bun"
final=/tmp/<change>-final   # 空の dir から始める (一次と同じ dir に出すと下の理由で要約が上書きされる)
bun scripts/managed-pi-compat/run.ts --inputs dist --artifact-root "$artifact_root" --commit <その SHA> --out "$final/final-result.json"
mv "$final/final-result.json" openspec/changes/<change>/evidence/final-result.json
mv "$final/managed-pi-compat-result.md" openspec/changes/<change>/evidence/managed-pi-compat-result-final.md
```

`--out` を一次と同じ `openspec/changes/<change>/evidence/` へ直接向けない: ランナーは結果 JSON と同じ場所へ `managed-pi-compat-result.md` を書く (`scripts/managed-pi-compat/runner.ts` の `writeResult`) ので、一次の要約が上書きされて両者の区別が辿れなくなる。空の dir へ出してから、結果 JSON と改名した要約だけを `evidence/` へ移す (移す前の tmp にある実行は証拠にしない)。2 つの結果 JSON は同じディレクトリに並ぶことで、一次と正式の区別がファイル名のまま辿れる。

 再生成は**承認された commit の作業ツリー**で行う (`git status` が clean であること。dirty のまま生成すると、一次の実測と区別できない)。

完了確認は、終了コード 0、`Compatibility met` が真、必須観測がすべて `confirmed` (`## Required observations not confirmed` が `none`)、`failed` が 0 件、`not-run` が成功として扱われていないこと、結果 JSON の来歴 (`commit`) が 10.1 の SHA と一致すること。一次と正式の 2 つの結果 JSON のパスが「実測の記録」に並ぶまで、この更新は**完了として扱わず**、OpenSpec の archive も行わない。

## 失敗時の中止

- 2〜9 のいずれかで失敗したら、`packages/spirits/package.json` と `PINNED_PI` の変更を戻す。中途半端なピンだけを残すと、次以降の実測がどの版に対して取られたか分からなくなる。
- 10. の正式な再測定が失敗した場合は、コミット済みの中身を戻す操作にはしない (コミットは利用者の承認済みである)。リリースと OpenSpec の archive を行わず、失敗内容と取り得る手段 (修正の再承認で続行 / 本変更の差し戻し) を利用者に報告して判断を受ける。
- `tsc` による型検査 (3.)、Pi の npm 依存ツリーの組み立て (4.)、起動役・Bootstrap の生成またはチェックサム検証 (5.)、npm 版 artifact での互換性実測 (6.) が失敗した場合は**そこで中止し、固定値をコミットしない**。
- 公式依存ファイル (`package.json` / `package-lock.json`) が欠落した版を採用した場合は、その版を棄却して固定値を変更しない (1. の棄却条件)。
- 公式依存ファイルの欠落時の棄却、採用時の digest の記録 (4.)、実測値と旧値の照合 (4.)、一次検証と正式測定の区別 (6. と 10.)、順序・実行可能なコマンド・失敗時の中止条件は、この手順の完了条件である。
- network を要求する検証 (7c.) と tmux / strace を要求する検証 (8. の tmux-verify suite) は、それらを実行できる環境で走らせ、終了コード 0 の記録を受け取るまで合格として扱わない。受け取れない間は未実行としてタスクに残す。実行役が python で無くなったことで、この規則から実行面の制限は減っている (bun はこの repo の実行時)。
- `bun.lock` を更新した場合は、依存の移動がホストのピン (`@earendil-works/pi-coding-agent`、`@earendil-works/pi-tui`、推移的に入る `@earendil-works/pi-ai`、`typebox`) の移動を伴っていないかを `scripts/check-lockfile-commit.mjs` が報告する。意図した移動だけを `PI_ALLOW_LOCKFILE_CHANGE=1` でコミットする。
- 互換性ランナーで `failed` が出た場合は、ホスト側 API の変化である。実装で塞ぐか判断して、判断を design の D 節に追記する。`not-run` を以て成功とはしない。

## 旧版の利用者への注意

0.7.x までの `spirits update` は拡張更新の引数を受け付けていた。現行は自己更新形 (`update`、`update self`、`update pi`、`update --self` に `--force` と trust フラグを付けた形) だけを受け付け、`spirits update --all` は案内して非ゼロで終了する。**旧版からの移行は `spirits update` を使ってください**。

ホストと拡張 bundle は spirits のリリースに従うので、`spirits update` がそのままホストの更新でもある。host 側の package と model catalog を更新するのは host 自身である。拡張引数を付けずに同梱 Bun と npm エントリーポイントで直接実行する。

```sh
spirits managed-pi update                # 実行ファイルを変えずに pinned の一式を更新
B=~/.spirits/managed-pi/current
$B/bun --no-env-file --config=$B/bunfig.toml run \
  $B/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js update --extensions
```

`spirits -- update ...` は host に届かない。起動役が拡張 bundle を常に先に渡すため、host はそれを model への prompt として扱い、コマンドとしては dispatch しない (Pi 1.5.0 で実測)。host の `update` を打つときは上のとおり host 実行ファイルを指定する。host の他のコマンド (`install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp`) は `spirits` の後に打ったとおり実行される。その起動には拡張 bundle の読み込み引数が付かず、保存先は明示指定が無ければ `~/.spirits/agent` で、host の終了コードがそのまま返る。この変更以前の起動役はこれらの語を拒否し、上の直接実行命令を案内していた。案内どおりの直接実行は `SPIRITS_CODING_AGENT_DIR` が渡らないため保存先が `~/.pi/agent` になり、spirits からは見えない。

## Rollback

Rollback は「古い spirits 実行ファイルをもう一度走らせる」ことで行う。agent dir のデータは消さない。

### 1. 導入済みバイナリを退避する

```sh
cp -a ~/.spirits/bin ~/.spirits/bin-backup-$(date -u +%Y%m%dT%H%M%SZ)
```

`~/.spirits/bin` にあるのは `spirits` (と旧版が置いた `theme/`) だけなので、退避は安い。初回 managed 起動前に作られたバックアップは `~/.spirits/backups/agent-<UTC 時刻>/` にある。

### 2. 実行ファイルと一式を同じリリースから戻す

実行ファイルだけ戻して終わらせない。`spirits managed-pi repair` は導入済み set の `manifest.json` を基準に再取得し、通常の起動も検証を通った既存の `current` を使うため、**新版の `current` を残したまま旧バイナリを走らせると新版の一式を再導入し得る**。戻すのは起動役と managed 一式を同じリリースからにする。

取得・検証・配置・導入は**1 つの塊**で書く。検証の後に `;` で命令を並べると、検証が失敗しても次へ進んでしまう (`sha256sum -c` は非ゼロを返すだけで、次の `mv` を止めない)。

```sh
set -u
TAG=spirits-v<直前の版>
RB=/tmp/rollback-<直前の版>
rm -rf "$RB" && mkdir -p "$RB"
gh release download "$TAG" --repo betiz0/spirits \
  --pattern 'spirits-linux-x64' --pattern 'spirits-linux-x64.sha256' \
  --pattern 'spirits-managed-pi-manifest.json' --pattern 'spirits-managed-pi-manifest.json.sha256' \
  --pattern 'spirits-managed-pi-extension.js' --pattern 'spirits-managed-pi-extension.js.sha256' \
  --dir "$RB"

# 検証が通るまで既存のファイルを一切差し替えない。1 件でも失敗したらここで終わる。
(
  cd "$RB" &&
  sha256sum -c spirits-linux-x64.sha256 &&
  sha256sum -c spirits-managed-pi-manifest.json.sha256 &&
  sha256sum -c spirits-managed-pi-extension.js.sha256
) || { echo "Rollback を中止した: SHA256 の検証が失敗した。配置も導入もしていない。" >&2; exit 1; }

cp "$RB/spirits-linux-x64" ~/.spirits/bin/spirits && chmod 755 ~/.spirits/bin/spirits
```

manifest と bundle はそのまま置いても効かない。導入済みの一式を作り直す。このときは**検証した manifest を明示する** (`SPIRITS_MANAGED_PI_MANIFEST_URL`)。付けると install は manifest のあるディレクトリを相対 asset の base URL にするので、同じディレクトリの検証済み bundle がそのまま使われ、親環境に residual に残った配信元設定にも左右されない。`--version` は manifest が pins する Pi 版と照合され、違えば理由を表示して非ゼロで止まる。

```sh
SPIRITS_MANAGED_PI_MANIFEST_URL="file://$RB/spirits-managed-pi-manifest.json" \
  "$HOME/.spirits/bin/spirits" managed-pi install --version <直前の Pi 版>
```

- 検証済み manifest の `pi.artifact.url` は公式リリースの絶対 URL なので、Pi の tarball はそこから取得し、install 内で manifest の SHA256 と照合される (bundle は manifest と同じディレクトリから検証付きで入る)。
- install は `releases/<setId>` を作り直して `current` を切り替えるだけで、**`managed-pi/agent` の設定・セッションには触れない** (隔離 agent dir を作成・変更するのは起動経路だけ)。
- 新版の set を容量ごと消したい場合は、2b. を通した**後**に `rm -rf ~/.spirits/managed-pi/releases/pi-<新版>` に限定して消す。`rm -rf ~/.spirits/managed-pi` は `agent` も `current` も一度に消すため使わない (取得が失敗すると動作する一式も残らない)。

環境変数で版を渡す install スクリプトを使う場合も、`VERSION=<ver> curl … | sh` の形にはしない (環境変数はパイプの左の `curl` にだけ掛かって、`sh` に届かない)。先に `export VERSION=<ver>` してから実行するか、上のダウンロード経路を使う。

### 2b. 戻した後に両方の版と agent dir を確認する

```sh
spirits --version            # 起動役 (spirits) の版
spirits -- --version         # 一式が指す host (Pi) の版
cat ~/.spirits/managed-pi/current/manifest.json   # pi.version と extension.version
ls "$HOME/.spirits/managed-pi/agent" 2>/dev/null  # 隔離経路の設定・セッションが残っていること
```

 起動役の版と一式の host 版が、どちらも狙ったリリースを指していることを両方で確認する。一方だけ新しい状態は Rollback 未完了である。`releases/pi-<新版>` を消すのはこの確認の後。

### 2c. 戻し方の手順を実測で確かめる (隔離 HOME)

上の塊は隔離 HOME で 3 ケース流す (`env -i PATH=/usr/bin:/bin HOME=<iso>`。親の `SPIRITS_CODING_AGENT_DIR` を残すと managed root の解決が `HOME` に勝って**実 `~/.spirits/managed-pi` に書く**ので、必ず `env -i` で立て直す)。Pi の tarball は `file://` の manifest asset に差し替えて network に触れないようにする。

| ケース | 入力 | 実測 (2026-11-25、隔離 HOME、spirits 0.8.99) |
| --- | --- | --- |
| 検証が失敗する | `spirits-linux-x64` を 1 バイト壊して `.sha256` と不一致にする | 塊は終了コード 1 で `ABORT`。`cp` も `managed-pi install` も走らず、`current` (`releases/pi-1.6.0`)・`releases`・`managed-pi/agent/settings.json` と `agent/sessions/marker.json` がすべて実行前と同一 |
| 手順どおり戻る | 検証を通った manifest / bundle を `SPIRITS_MANAGED_PI_MANIFEST_URL=file://…` で明示 | `Installed managed Pi …` (install-exit 0)。`current` が `releases/pi-1.6.0-rb` へ切り替わり、前の `releases/pi-1.6.0` もそのまま残り、`managed-pi/agent` の設定・セッションは無変更 |
| 配置後の取得が失敗する | manifest の Pi asset を存在しない `file://` へ向ける | `PLACED` の後に `Managed Pi install failed: ENOENT …`、install-exit 1。`current` は `releases/pi-1.6.0` のままで、`spirits managed-pi -- --version` は **`1.6.0`** を返し、`managed-pi/agent` の設定・セッションも残る |

 3 ケース目が示すのは「`rm -rf ~/.spirits/managed-pi` を先に入れない」理由そのものである。旧版の取得が失敗しても動作する一式と agent dir のデータが残る。

### 3. フォークEra の実行ファイルが必要なとき

ホストではなくフォークを動かしたい場合は、フォークを最後に含んだコミット `spirits-fork-final` からビルドする。このブランチには Pi のソースツリーがあるので、依存導入はルートの `npm ci --ignore-scripts` が必要になる。

```sh
git worktree add /tmp/spirits-fork spirits-fork-final
cd /tmp/spirits-fork
npm ci --ignore-scripts
bun scripts/build-binaries.ts --version 0.7.2-fork
```

できた `/tmp/spirits-fork/dist/spirits-linux-x64` を `~/.spirits/bin/spirits` に置けば、その実行ファイルはフォーク経路で動く。フォーク Era の実行ファイルは `~/.spirits/agent` をそのまま使い、managed の一式とは干渉しない。作業が終わったら worktree を削除する。

### 4. データについて

- 設定・セッション・認証は `~/.spirits/agent` にあり、Rollback でも消えない。隔離経路 (`spirits managed-pi`) の設定・セッションは `~/.spirits/managed-pi/agent` にあるため、**ここも Rollback の対象にしない**。`install` / `update` / `repair` は `releases/` と `current` だけを扱い、`agent` を作成も変更もしない。
- 初回 managed 起動の前に取ったバックアップは `~/.spirits/backups/agent-<UTC 時刻>/`。リストアは `cp -a` で中身を戻す。
- 「データが消えないこと」と「そのデータを旧版が読めること」は別の事実である。新版が agent dir に書いた形式を旧版がそのまま読めるかは本変更で実測していない (互換性ランナーは隔離 HOME と redact したコピーだけを使い、書き戻し互換は未確認のまま)。新版が agent dir に何かを書いた後の Rollback では、まず `~/.spirits/agent` をコピーしてから旧版を起動する。

## 廃止した手順

- **上流マージ**: 旧 `docs/spirits-upstream-sync.md`（削除済み）が記述していた上流との merge は行わない。ホストは配布物を差し替えるだけで、差分の移植は存在しない。
- **コア差分の管理**: 旧 `docs/spirits-core-diffs.md`（削除済み）が追跡していた Pi 本体への差分は廃止し、必要だった挙動は拡張 API と `piConfig.name` の overlay で実現する。差分の履歴は git 側に残る。
- **モデルデータの hydrate**: `scripts/generate-models.ts` 系のモデルデータ生成は、Pi のソースツリーとともに削除した。モデル catalog はホストの配布物が持つ。
- **`SPIRITS_ROUTE=fork`**: 廃止した。設定してもフォークは起動しない。単一の managed 経路のみである。
- **ホスト型の書き写し**: 手写しの `.d.ts` とその検査スクリプトは廃止した。型検査は devDependencies の公式パッケージの宣言に対する `tsc --noEmit` に一本化した。

## 実測の記録 (Pi 1.12.0)

**現在の固定ホストは `1.12.0`**。前回固定の `1.10.0` の記録は下の「実測の記録 (Pi 1.10.0)」にそのまま残す。`1.11.0` は中間版として踏んでいない (A2)。

固定した値:

| 値 | 実測 |
| --- | --- |
| ホストの版 | `1.12.0` (リリース `v1.12.0` 公開 `2026-12-25T18:51:28Z`、`isPrerelease` 偽) |
| 型の pin | `@earendil-works/pi-coding-agent@1.12.0` (公開 `2026-12-25T18:49:48.034Z`)、`@earendil-works/pi-tui@1.12.0` (公開 `2026-12-25T18:46:43.392Z`)。`minimumReleaseAge` 172800 秒の門は不成立 (17.61 / 17.66 時間経過)。利用者の決定による今回限りの例外として `/tmp` の config 写しだけで導入し、リポジトリの `bunfig.toml` は無変更 |
| Pi の npm ツリー | `pi-node-modules.tar.gz` 26,887,932 バイト、SHA256 `f26b19f37144b68d07688756d361b20aaadc39663a0b1d8ac825fdca26ae2163` (検証用ビルド `0.9.15-verify`。展開後の `pi/` は 125,543,384 バイト) |
| 同梱 Bun | `bun.tgz` 80,756,368 バイト、SHA256 `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` (`@oven/bun-linux-x64-1.5.0.tgz` そのもの、据え置き)。展開して `<set>/bun` に置く (159,201,928 バイト) |
| overlay | `1.12.0-spirits.1`、SHA256 `9723562331b8ebdb0bac21e5bd5e07bb204e80f19538ad280756f4db1d5f1127` (`readAndCreateOverlay` の実関数で生成した本文から実測。identity のみで版の `n` は上げない) |
| 拡張 bundle | `spirits-managed-pi-extension.js` 767,358 バイト、SHA256 `740f93c0a855601c26318adfac978f6569ff1e113fc22107be3515f1c77672c1` (検証用版 `0.9.15-verify`) |
| 起動役 | `spirits-linux-x64` 118,751 バイト、SHA256 `e86b89541cc1186d0046b1829b812e789a48774ac9a97744f6a9f5ea3fe3e9c0` (POSIX sh のシェル入口と自己完結の JS payload、検証用版 `0.9.15-verify`) |
| Bootstrap | `spirits-bootstrap-linux-x64` 161,196,560 バイト、SHA256 `7d3d49f465c6174b42ae23ba0c08deb12cfde970aa0ec65b38fb33e4c32c6401` (移行専用のコンパイル済み helper、検証用版 `0.9.15-verify`) |
| manifest | `setId` = `pi-npm-1.12.0`、`pi.version` / `pi.artifact.sha256` / `bun.artifact.sha256` / `overlay` は上の値と一致、`extension.version` = `0.9.15-verify` |

直前の固定記録 (`1.10.0`) との tarball digest 比較: `pi.artifact.sha256` は `62dced9b61e90a8f69fb379e0c156150285d58947ccceb622689d8bbdf0651c0` → `f26b19f37144b68d07688756d361b20aaadc39663a0b1d8ac825fdca26ae2163` へ変化 (サイズ 26,500,724 → 26,887,932 バイト)、`bun.artifact.sha256` は `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` のまま不変。公開済み `spirits-v0.9.14` の manifest は旧形式 (`setId = pi-1.10.0`、`pi.artifact.sha256 = 9d3ab63c88f9974b74526b206592f50b2ef6e5858a5016d174a0234b28a6bd82`、`bun` メンバ無し) で別系統。

型の export 差分 (`1.10.0` → `1.12.0`): `@earendil-works/pi-coding-agent` 473 → 473 (追加 0 / 削除 0)、`@earendil-works/pi-tui` 184 → 184 (追加 0 / 削除 0)。内部宣言・型メンバの追加は `ModelRuntime.dispose()`、`ToolDefinition.directCallError`、`core/billing.d.ts`、`core/model-config.d.ts` の decision / image override、`core/tools/path-utils.d.ts` の `PathCandidate` 系、`core/radius.d.ts` の `CreditPool` 系など、削除は `core/preferred-providers.d.ts` (`PREFERRED_PROVIDER_IDS` / `isPreferredProvider` / `compareProviders`) と `resolveReadPathAsync`。いずれの新 API も採用していない (out of scope)。

推移依存の移動 (`bun.lock`): host pin 8 件 (`pi-agent-core` / `pi-ai` / `pi-codemode` / `pi-coding-agent` / `pi-mcp` / `pi-schema` / `pi-telemetry` / `pi-tui`) が `1.10.0` → `1.12.0`、推移の `minimatch` `11.0.9` → `11.0.13`、`semver` `7.8.5` → `7.8.6`。`git diff --numstat -- bun.lock` は **12 追加・12 削除** で、host とこの 2 件以外の移動・追加・削除は 0 件。撤回条件 (公式 Linux x64 配布物の導入または起動失敗、導入後の容量の 2 割超、公式モードの `failed`、tmux 検証の描画・対話の壊れ) はいずれも該当しない (導入成功、容量 391,536,663 → 393,158,289 バイトで +0.414%、`failed` 0 件、tmux 検証 8 run で壊れ無し)。

`1.11.0` と `1.12.0` の利用者に見える上流変更 (Pi の CHANGELOG を実測で確認。host API の採用はしない):

- `1.11.0` の **Breaking / Fixed**: file tools がパス先頭の `@` を外さなくなり (`@types/global.d.ts` を `types/global.d.ts` として読む失敗・`write` の誤ディレクトリ作成を修正)、Unicode スペース (`会議　メモ.md`、U+3000) も保持する。あわせて `@` ファイル補完は `@` を付けない平文パスを挿入する。これに合わせ `packages/spirits/src/harness/intent/target.ts` の `observedPath` から先頭 `@` の除去をやめた (A6)。
- `1.11.0` の New Features / Changed: `models.json` での decision / image model 宣言 (`type: "classifier"` / `"image"`、`imageModelOverrides` / `classifierModelOverrides`)、Radius の推奨既定モデル選択とフッタの `(sub)` / `(payg)` 表示、Claude Opus / Sonnet 5.6 と Google AI Ultra の既定 Gemini Helium、Markdown のファイルリンクが `file://` で開くことと `markdown.showLinkUrls`、長いトランスクリプト・長いプロンプトの描画高速化 (1,000 行プロンプトで Up が 365 ms → 0.5 ms)、thinking level 選択肢からトークン予算表記を外したこと、compact 後に「以前のメッセージは要約された」案内 box を出すこと、`read` の画像結果にファイル名を出すこと。
- `1.12.0` の Changed / Fixed:Radius MCP のインストール説明と Google AI Ultra のサインイン文言 (`"Please sign in again"`)、`semver` 7.8.6 への更新による ReDoS 修正 (GHSA-rfgr-cjwv-66j6)、既に終了したシェルの `bash` ツール timeout メッセージの修正 (#11613)。

導入 (隔離 HOME `/tmp/h1120-iso`、`installManagedSet` を loopback HTTP で実行):

- 導入後の容量: **393 MB** (`du -sb` で 393,158,289 バイト。内訳は展開した `pi/` 125,543,405 バイト、`<set>/bun` 159,201,928 バイト、取得した `pi-node-modules.tar.gz` と `bun.tgz` の 2 tarball)。`1.10.0` の 391,536,663 バイトから +0.414%。
- `spirits -- --version` は **`1.12.0`**、`spirits --version` は検証用版 `spirits 0.9.15-verify (Bun 1.5.0)` を返す。
- npm の layout は `<set>/pi/pi`、`<set>/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`、空の `<set>/bunfig.toml`、`<set>/bun`。起動は同梱 Bun で `cli.js` を `--no-env-file --config=<set>/bunfig.toml` 付きで実行する。

tmux 対話検証 (`/tmp/h1120-iso`、`TMUX_TMPDIR` と `SPIRITS_VERIFY_STATE_DIR` は隔離先):

| run (`session=` の実名) | 目的 |
| --- | --- |
| `u1120-a-bc6176b8-24701c79` (port 41883) | 起動 art と `spirits v0.9.15-verify`、`/spirits-clear` の会話境界、`tsrepl` のセル実行 (`[value]` / `5`)、拡張コマンドの Enter 1 回 |
| `u1120-a2-3973583c-c672e731` (port 44371) | TODO の展開行 (`○ #1` / `○ #2`)、`ctrl+alt+p` での `2 pending` 集約と再展開、provider 要求本文での会話境界、CSI-u で `/model son` の初期値末尾へ追記 (`/model sonic`) |
| `u1120-b-863ca038-c386d51a` (port 42889) | `/spirits-role` Enter 1 回の一覧行順 (`→ role lock` / `normal model` / `normal thinking` / `strong model` / `strong thinking` / 各 step / `(1/21)`)、role lock 変更で badge `[normal medium] fake-model` → `[strong medium] fake-strong` |
| `u1120-c-ce302f86-be193d58` (port 47129) | `spirits/auto` 既定 + `models.normal` 解決可で警告 0 件 |
| `u1120-d-d4081574-dee9c120` (port 32963) | `--models 'nomatch*/*'` で `Warning: No models match pattern "nomatch*/*"` が起動時 1 行だけ、`/new` 後も再掲なし |
| `u1120-e2-c3fbb8de-c4da641e` (port 34473) | `-- --session-dir <dir>`。prompt → `/new` → prompt で同じ dir に 2 本、既定 session dir は増えない |
| `u1120-f2-00d367d5-b1f5a629` (port 36579) | program resume トークン無し (`token=[unset]`、`ESC ] 7577` 0 件、印字コマンドに `-e <bundle>` なし) |
| `u1120-g3-1ade501b-03248cf0` (port 45163) | `OSC7577_TOKEN=verifytoken123`。報告 1 本と終了時 `clear=1`、argv に `--agent-dir` / `--session` / `-e <bundle>`、印字コマンドには `-e` なし |

全 8 run の `run-exit=` = 0 を各 `session=` の実名で `evidence/tmux/<session>.exit` に記録、同じ `SPIRITS_VERIFY_STATE_DIR=/tmp/h1120-iso/verify-state` で全 8 件 `check --session <session>` が `clean` (終了 0)、予約ポート 8 本すべて非 listen。a・a2・c の 3 件は実名で再実行して直後に保存し、b・d・e2・f2・g3 の 5 件は `/tmp/h1120-replay-<tag>.log` の `session=`・`run-exit=` と状態記録を照合して基底名から実名へ訂正した (基底名だけの旧 `.exit` は廃止)。別コマンドで `--agent-dir <dir>` の既定経路透過 (dir に `auth.json` / `models-store.json` / `bundled-skills`、既定 agent dir の session 不変) と `spirits managed-pi --agent-dir <dir>` の拒否 (exit 1、`Rejected: --agent-dir`、dir は作られない) を実測した。

host コマンド語と起動引数の照合 (`evidence/host-1.12.0-help.txt`、198 行):

| 項目 | 実測 |
| --- | --- |
| `1.10.0` → `1.12.0` の差分 | 先頭の `Warning: No models available…` 3 行のみ。Commands (8 行) / Options (42 語) / Environment Variables (51 語) / Built-in Tool Names (8 語) は追加 0・削除 0・表記意味変更 0 |
| `OFFICIAL_PI_HOST.commandWords` | `install` / `remove` / `uninstall` / `list` / `config` / `auth` / `mcp` (変更なし) |
| `GUARDED_OPTIONS` | `--session` / `--fork` / `--session-dir` / `--export` / `--agent-dir` (変更なし) |
| 照合漏れ / 反映漏れ | **0 件 / 0 件**。変化語が無いため起動役の再生成と `spirits <語>` / `<host> <語>` の再実測は不要 |

互換性ランナー (公式モード、一次):

- `openspec/changes/upgrade-pi-host-1-12-0/evidence/primary-result.json` (人の可読な要約は同じ場所の `managed-pi-compat-result.md`)。`confirmed=46`、`limited=0`、`unavailable=0`、`not-run=3` (必須一覧外の 3 件)、`failed=0`、`Compatibility met` 真、`## Required observations not confirmed` は **none** (必須観測 32 件すべて `confirmed`)。
- `upgrade-pi-host-1-10-0` の一次結果との観測内訳は 49 観測すべてで状態一致 (追加・削除・状態変化 0 件)。`tsrepl` 子プロセス観測 5 件 (固定版 Bun での `.ts` 起動、`.env` / preload の隔離、親 SIGKILL 時の孤児なし 5 ms、timeout、escaped failure) も `confirmed`。
- fit gate の fixture は 12/23 の usage 基準 `measureFit` への変更に追従していなかったため、`scripts/managed-pi-compat/fit-gate.ts` の会話要求 `usage` を `messages` の JSON 長 ÷ 4 切り上げへ直す修正を、版上げの差分から分離した独立コミット `b31d8ed9e7d4cd926bef8a0105bca5ca0725ff37` (`fix(compat): fit gate の fixture が実際の会話量を usage で報告する`、1 ファイルのみ) として先に反映済み (要約要求は `fake-provider.ts` の既定小値 2/2/4 を維持)。そのコミットを `targetCommit` にした一次測定で fit gate 3 件すべて `confirmed` (判定関数・しきい値定数・`fake-provider.ts`・`fit.ts` は未変更)。

テストと自己更新:

- `bun run check` は biome / `tsc -p tsconfig.scripts.json` / `packages/spirits` の型検査が 0 件 (`2026-12-27T03:19Z` 再実行)。`cd packages/spirits && bun test` は **2727 pass / 0 fail** (169 files、12395 expect()、skip 0、`2026-12-27T03:21Z` 再実行)。`bash scripts/test-clean-env.sh` は 4 suite すべて exit 0、`ok - all suites passed with no spirits or pi variables in the environment` (`2026-12-27T03:24Z` 再実行)。
- `bash scripts/test-clean-env.sh` (CI と同じ環境、`XDG_RUNTIME_DIR` / `DBUS_SESSION_BUS_ADDRESS` を保持した `env -i`) は 4 suite すべて exit 0、最終行 `ok - all suites passed with no spirits or pi variables in the environment`。内訳は check 0 件、test 2727 pass / 0 fail、install suite 171 passed / 0 failed、tmux-verify suite 185 passed / 0 failed (スキップなし)。
- 自己更新 smoke は **実行済み・終了コード 0** (公開済み `spirits-v0.9.14` の実コンパイル済み `spirits-linux-x64` 81,405,408 バイト、`sha256sum -c` OK、旧起動役 `spirits 0.9.14 (Bun 1.4.2)` → 検証用版 `0.9.15-verify`)。最終行 `Self-update and first-launch smoke passed: spirits 0.9.15-verify (Bun 1.5.0)`、`Managed set verified [after-update]: current -> releases/pi-npm-1.12.0, Bun 1.5.0`、既定・隔離経路の Pi 版 `1.12.0`、無 set の既定/隔離初回起動を確認。

## 実測の記録 (Pi 1.10.0)

**この節は `1.10.0` を固定していたときの歴史的な記録**。前回固定の `1.8.0` の記録は下の「実測の記録 (Pi 1.8.0)」にそのまま残す。

固定した値:

| 値 | 実測 |
| --- | --- |
| ホストの版 | `1.10.0` (リリース `v1.10.0` 公開 `2026-12-11T22:48:19Z`、`isPrerelease` 偽) |
| 型の pin | `@earendil-works/pi-coding-agent@1.10.0` (公開 `2026-12-11T22:25:19.042Z`)、`@earendil-works/pi-tui@1.10.0` (公開 `2026-12-11T22:20:18.827Z`)。`minimumReleaseAge` 172800 秒の門は約 102.5 時間経過で真 |
| Pi の npm ツリー | `pi-node-modules.tar.gz` 26,500,724 バイト、SHA256 `62dced9b61e90a8f69fb379e0c156150285d58947ccceb622689d8bbdf0651c0` (検証用ビルド `0.9.15-smoke`。同じ installer lockfile から `npm ci --ignore-scripts --omit=dev --include=optional` を走らせ、名前順・固定 mtime/所有者・gzip `-n` で組み立てた決定論的 archive。2 回組み立てで digest 一致)。展開後の `pi/` は 123,743,224 バイト |
| 同梱 Bun | `bun.tgz` 80,756,368 バイト、SHA256 `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6` (`@oven/bun-linux-x64-1.5.0.tgz` そのもの)。展開して `<set>/bun` に置く (159,201,928 バイト) |
| overlay | `1.10.0-spirits.1`、SHA256 `5e2a9a69929a3225cc53d01b4e9016d6fcad71c17969b66a2aaea653b0bf000c` (npm package の `package.json` から `readAndCreateOverlay` の実関数で生成した本文から実測。identity のみで版の `n` は上げない) |
| 拡張 bundle | `spirits-managed-pi-extension.js` 739,125 バイト、SHA256 `2fdaf0b93574569fa57e9e1e44bf62dc646a71b7024a699ce48bbe66aca0e31c` (検証用版 0.9.15-smoke) |
| 起動役 | `spirits-linux-x64` 115,299 バイト、SHA256 `bb1b97e5b4a1fa7b627e2c955a5d20be4fb330df3d31a792eeebeb5a78b17e7a` (POSIX sh のシェル入口と自己完結の JS payload、検証用版 0.9.15-smoke) |
| Bootstrap | `spirits-bootstrap-linux-x64` 161,192,464 バイト、SHA256 `438da17716210be2bd7a50e875d9739b5427ed7da0c3bc92151b9c51ed1bdb33` (移行専用のコンパイル済み helper、検証用版 0.9.15-smoke) |
| manifest | `setId` = `pi-npm-1.10.0`、`pi.version` / `pi.artifact.sha256` / `bun.artifact.sha256` / `overlay` は上の値と一致、`extension.version` = `0.9.15-smoke` |

`1.9.1` を踏まない理由: `1.9.1` で入った one-time の Radius 案内は `1.10.0` の Changed に 「The one-time Pi to Radius intro no longer plays on startup.」 と明記され、中間版でしか見えない確認を増やさないほうが最終状態の検証に集中できるため (`upgrade-pi-host-1-10-0` design D1)。

型の pin の export 差分 (`1.8.0` → `1.10.0`): `@earendil-works/pi-coding-agent` は `SystemPromptModel` と `PendingNamespace` が増え、削除は 0 件。`@earendil-works/pi-tui` の top-level export 集合は変化なし。

導入 (隔離 HOME `/tmp/h-npm`、`file://` の manifest URL、`SPIRITS_CODING_AGENT_DIR` などの指定を落とした環境):

- 導入後の容量 (決定論的 archive 再組み立て前の実測): **391 MB** (`du -sb` で 391,536,663 バイト。内訳は展開した `pi/` 123,795,589 バイト、`<set>/bun` 159,201,928 バイト、取得した `pi-node-modules.tar.gz` と `bun.tgz` の 2 tarball)。旧形式 (公式コンパイル済みバイナリ) の 182 MB より大きいのは、Pi が単一実行ファイルではなく npm 依存ツリーで、そのまま 2 tarball を set に残すためである。
- `spirits -- --version` は **`1.10.0`** を返す (`env -i PATH=/usr/bin:/bin HOME=<iso> dist/spirits-linux-x64 -- --version`)。
- npm の layout は `<set>/pi/pi` (npm エントリーポイントの写し、mode 755)、`<set>/pi/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`、空の `<set>/bunfig.toml`、`<set>/bun` である。起動は同梱 Bun で `cli.js` を `--no-env-file --config=<set>/bunfig.toml` 付きで実行する。

routed model 節 (2 群の実装):

`model` 節は 1.9.1 の Changed に 「The system prompt now names the model it is sent to in a `model` section, which follows model switches.」 として出たもので、この bump で新しくはなっていない (1.10.0 の Fixed に並ぶ 「Fixed the system prompt's `model` section naming the previous model after a model switch for extensions …」 は model 切り替え後に拡張が見る節が前のモデルを名指す別の問題)。1.10.0 の `core/system-prompt.js` は `renderModel` から `You are powered by the model <name> (id: <id>, provider: <provider>).` (表示名が ID と同じときは `(provider: <provider>)`) を組み立てる。`_preparePromptAndToolLoadout()` は `before_agent_start` の handler が走った**あと**に `options.model = this._promptModel()` を代入するので、`systemPromptOptions.model` を書き換えても戻される。効くのは `sections["model"]` を上書きする経路だけで、自動の `model` 節は `skills` の後ろ・`cwd` の前に置かれ、拡張が書いた key はその後で適用される。

そのため `spirits/auto` を選んだ session では、そのままだと節が仮想モデル名 `Auto (id: auto, provider: spirits)` を出してしまう (`_promptModel()` は `agent.state.model` を返す)。spirits は `packages/spirits/src/routing/model-section.ts` の `before_agent_start` handler で、実際に応答する物理モデルの同じ文型に書き換える。登録は routing の optional layer が成功した分支だけに通す (`index.ts` の別の `attempt`)。

節が名前を挙げるのは、その run が route に渡す会話の最後の成功応答から決まる送信先である。`resolveModel()` が見るのは `buildSessionProjection()` の message で、そこには最新の compaction の keep 範囲の外と、`context_edit` が `replacement: null` で恒久的に落とした応答は入らない。keep 範囲だけを知る `buildContextEntries()` を読むと、出力上限で切れた応答を回復時に落とした履歴で、その run が決して使わないモデル名を節に書く (深い検証 C-1。`test/routing-model-section.test.ts` の context_edit の 2 case)。fit gate が branch を読む仕組み (`register.ts`) と子セッションの解決 (`routing/child.ts`) はこの節の入力ではない。

実 run (`/tmp/h1100-iso` の fixture provider) の観察:

- `auto [spirits]` を選んだ run A の送信 system には `You are powered by the model Fake model (id: fake-model, provider: compat-fake).` が出た。`Auto (id: auto, provider: spirits)` は 8 run のどこにも出ない。
- role lock を strong に変えた run B では同じ節が `You are powered by the model Fake strong model (id: fake-strong, provider: compat-fake).` へ変わった (選択は `spirits/auto` のまま)。
- 物理モデルを直接選んだ session、normal が解決できない session (`normalMissing`)、最新の compaction で keep 範囲の外に落ちた成功応答だけを持つ branch、唯一の成功応答を `context_edit` で落とした branch では、節は書かない (`test/routing-model-section.test.ts` の 9 case)。

 tmux 対話検証 (`/tmp/h1100-iso`、`TMUX_TMPDIR` と `SPIRITS_VERIFY_STATE_DIR` は隔離先、`evidence/tmux/PROVENANCE.md` に出所を並べた):

| run | 目的 |
| --- | --- |
| `upgrade-a-356cb73c` | 起動 art と `spirits v0.9.5-verify`、`/spirits-clear` の会話境界 (provider のリクエスト本文で確認)、`tsrepl` のセル実行、TODO の展開 / `2 pending` 集約 / 再展開、拡張コマンドの Enter 1 回、CSI-u 入力と初期値入力欄の末尾追記 |
| `upgrade-b-58618e98` | `/spirits-ro` (Enter 1 回) の一覧の行順、role lock を strong にしたときの badge `[normal medium] fake-model` → `[strong medium] fake-strong` |
| `upgrade-c-e44966ae` | `spirits/auto` 既定で `models.normal` / `models.strong` が解決できる起動の警告 0 件 |
| `upgrade-d-d6eda10e` | `--models 'nomatch*/*'` で `Warning: No models match pattern "nomatch*/*"` が 1 行だけ、`/new` 後も再掲なし |
| `upgrade-e-29afb18a` | `--agent-dir /tmp/h1100-agent-e` の既定経路の透過 (その dir に session が出来、既定 agent dir は増えない) |
| `upgrade-e2-8e04829b` | `-- --session-dir /tmp/h1100-sessions-e2`。prompt → `/new` → prompt で同じ dir に 2 本 |
| `upgrade-f2-e3f2ca6c` | program resume (トークン無し): `ESC ] 7577` 0 件、`To resume this session:` のコマンドに `-e <bundle>` は無い |
| `upgrade-g2-a84b1393` | program resume (`OSC7577_TOKEN` 有り): 報告 1 本と終了時の `clear=1`、argv に `--agent-dir` と `-e <bundle>` が入る |

- 全 run `run-exit=` = 0 で回収し、`check --session <name>` は `clean` (同じ `SPIRITS_VERIFY_STATE_DIR`)。
- **初回起動に intro が映らない**: run A はこの一式に対する最初の対話起動で、pane capture の先頭に全画面の Radius 案内ではなく起動 art と `spirits v0.9.5-verify`、`[Skills]` と `[Extensions] spirits-extension.js` が並んだ。実体側の根拠は host 実行ファイルに在り、照合済み tarball から展開した `pi` 実行ファイルへ intro の案内文の URL (`earendil.com/posts/radius`) を検索して **0 件**、1.10.0 の CHANGELOG の Changed に 「The one-time Pi to Radius intro no longer plays on startup.」 を実測した (同じ URL を載せた Radius の案内は 1.9.1 の New Features に出ていた)。intro を検出する検査・設定・常時確認は入れていない (`upgrade-pi-host-1-10-0` design の Non-Goal)。

モデル選択の警告:

- `spirits/auto` 既定で `models.normal` / `models.strong` が解決できる起動では警告行が 0 件 (run C)。
- `--models 'nomatch*/*'` では `Warning: No models match pattern "nomatch*/*"` が起動時に 1 行だけ出て、同じ session で `/new` (`✓ New session started`) しても再掲されない (run D)。
- 前回固定の 1.8.0 で増えた `Warning: default model is unavailable; continuing with <provider>/<model>` (`models` を置かない一式で `spirits/auto` を開くとき) は、本次元の run では `models` を置いたので出ていない (1.8.0 の観察として残す)。

host コマンド語の照合:

| 項目 | 実測 |
| --- | --- |
| `pi/pi --help` が並べる語 | `install`、`remove`、`uninstall`、`update`、`list`、`config`、`auth`、`mcp` (1.8.0 と同じ 8 行) |
| 除いた語 | `update` (起動役が先に分類する) |
| `OFFICIAL_PI_HOST.commandWords` | `install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp` (変更なし) |
| 追加漏れ / 削除漏れ | **0 件 / 0 件** |

host 起動引数の照合 (Pi 1.10.0。一覧の写しと 3 分類は手順 7b の「起動引数の照合」の節に並べた):

| 項目 | 実測 |
| --- | --- |
| Options 節の long オプション数 | 42 (1.8.0 と同じ 42 語で、追加・削除・表記の変更すべて 0) |
| Commands / Environment Variables / Built-in Tool Names | 8 行 / 51 語 / 8 語で 1.8.0 と同一の集合 |
| `GUARDED_OPTIONS` | 変更なし |
| `commandWords` | 変更なし |
| 照合漏れ / 反映漏れ | **0 件 / 0 件** (差分 0 語なので起動役は変えていない。語表が変わっていないため 5. と 7. の再生成と `spirits <語>` / `<host> <語>` の再実測も不要) |

`--agent-dir` と program resume の実測:

- 既定経路の透過: `--agent-dir /tmp/h1100-agent-e` を付けた run E では、その dir に `sessions/--tmp-h1100-iso-workdir--/<session>.jsonl` と `auth.json` / `models-store.json` / `settings.json` / `bin/fd` / `bundled-skills/0.9.5-verify` が出来、既定の `<iso>/.spirits/agent/sessions` は増えなかった。
- 隔離経路の拒否: `spirits managed-pi -- --agent-dir /tmp/h1100-agent-y` は exit 1 で `Managed Pi launch refused: unsupported managed-pi argument.` / `Rejected: --agent-dir` / `Fixed managed agent directory: …` と `Safe alternative:` (同じ dir を指す `SPIRITS_CODING_AGENT_DIR` は受け付ける) / `Safe start:` を並べ、`/tmp/h1100-agent-y` は作られない。`managed-pi install --agent-dir X` は `Unknown managed-pi install argument` で落ちる。
- `--session-dir`: run E2 のとおり `-- --session-dir <dir>` で `/new` を挟んでも同じ dir に 2 本書かれ、既定の session dir は 5 本のまま。
- program resume (OSC 7577): トークン待ち受けの無い起動では報告が 0 本で (`ESC ] 7577` の byte 列なし)、`To resume this session:` の案内は出る。トークンを付けた起動では報告 1 本と終了時の `clear=1` が出て、復元 argv は `spirits` / `--agent-dir <managed agent dir>` / `--session <id>` / `-e <bundle>`。印字される案内文には `-e <bundle>` が付かない (run F2 / G2)。

codemode の挙動変化が利用者に効く範囲:

- 1.10.0 の通常 CLI は built-in extension として `codemode` を load する (`extensions/index.js` の `builtInExtensions`)。既定では inactive で、`--tools +codemode` や MCP の構成で active になり得る。1.10.0 の Breaking は「`codemode` ツールの `reachesTools` が tool を返さない」で、遅延 namespace は `pi.registerPendingNamespace()` での宣言へ移す方向に変わった。
- spirits は tool の `exposure: "codemode"` を使うが `reachesTools` は使わないので、spirits 側のコードは変わらない。効く範囲は 1.10.0 の Breaking のとおり、後から tool を登録する拡張が `tool_call` で「スクリプトが名を挙げた tool」を先読みできなくなったことで、その宣言は `pi.registerPendingNamespace()` へ移す (`api()` の検索そのものは 1.10.0 の Added が示るとおり pending namespace を待つ形で動く)。host の codemode を active にする利用者 (`--tools +codemode` や MCP を併用する設定) で、しかも `tool_call` から遅延登録する拡張を持つ場合の話で、spirits はそのいずれでもない。
- 互換性ランナーの launchCommand は `--no-extensions` で走る (`scripts/managed-pi-compat/run.ts`) ので、この照合で使った一式では built-in codemode 自体が load されない。したがってランナーの結果は `reachesTools` の変更の証拠にも反証にもならない。
- `codemode.inlineBudget` の既定値は 3000 → 0 に変わっている (`1.9.x` の CHANGELOG)。spirits はこの設定を読まないし書かないので、効くのは host の codemode を使う設定の利用者だけ。既存 agent dir の `settings.json` への現れ方を調べる検査は追加していない (`upgrade-pi-host-1-10-0` design の Non-Goal)。

互換性ランナー (公式モード):

- 一次 (作業ツリー、bundle `0.9.5-verify` / sha256 `602a0216…d29fd`): `confirmed=46`、`limited=0`、`unavailable=0`、`not-run=3`、`failed=0`、`Compatibility met` 真。結果 JSON は `openspec/changes/upgrade-pi-host-1-10-0/evidence/primary-result.json`、人の可読な要約は同じ場所の `managed-pi-compat-result.md`。
- 内訳は前回固定の 1.8.0 の一次実測 (49 観測 = confirmed 46 / not-run 3) と**同一**で、増えた観測も減った観測もない (`not-run` 3 件は 1.6.0 / 1.8.0 の記録と同じ、観測不能な 3 件: 既存 agent dir への write-back、永続 settings 書き込み API、direct execute probe の対照拡張)。
- マトリクスは **13 目的中 11 を観測** (`roleApi` は 1.10.0 でも偽。`registerModelRoles` は無い)。
- **正式 (承認済み commit からの再測定)**: 承認済み commit `26a538904332d96b5320ec5d9375f135d1e50b53` から別の detached worktree (`git worktree add --detach /tmp/h1100-formal-wt <その SHA>`) を作って `bun install --frozen-lockfile --ignore-scripts` で hydrate し、拡張 bundle と起動役を再生成して公式モードを `--commit <その SHA>` で通した。結果は `confirmed=46`、`limited=0`、`unavailable=0`、`not-run=3`、`failed=0`、`Compatibility met` 真、`## Required observations not confirmed` は **none** (必須観測 32 件がすべて confirmed。`not-run` 3 件は必須一覧の外で、一次と同じ観測不能な 3 件 = 既存 agent dir への write-back / 永続 settings 書き込み API / direct execute probe の対照拡張)。観測 49 項目を名前で突合して追加・削除・状態の変化はいずれも 0 件で、一次の内訳と完全一致。結果 JSON は `openspec/changes/upgrade-pi-host-1-10-0/evidence/final-result.json` (sha256 `4d9d772a3f98a1cb4690c90315835b433ff27f6656aae745f5de88ecd7c7f19f`)、人の可読な要約は `openspec/changes/upgrade-pi-host-1-10-0/evidence/managed-pi-compat-result-final.md` (sha256 `3b1d5a717965936eb6e2135f4922454cf93454179e11cc5aab9864e869cc64f9`。ランナーは結果 JSON と同じ場所に `managed-pi-compat-result.md` を書くため、一次の要約を残す目的でリネームしてある)。
- 正式測定の来歴: `targetCommit` = `26a538904332d96b5320ec5d9375f135d1e50b53`、`runnerProvenance.commit` も同じ、`runnerProvenance.clean` = **真** (`untracked` 0 件、`diffSha256` = 差分が無いことのハッシュ `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`)、`workingTreeClean` = 真。測られた bundle は `0.9.5-verify` / sha256 `8feaed8ad68e8c70e31774327fce51ed6e381d7cb19cbcb9f38521e07ea94620` (763,962 バイト) で、一次の `602a0216…` (763,913 バイト) とは異なる。一次のビルドが task 10.1 / 10.2 (model-section を投影ベースへ直した follow-up) より前だったためで、正式はそれ込みの承認済み commit の本文である。host artifact (npm ツリー) `2b507cd2928987f0afbf19e4d956cb89bcc7bd5be58ab0bf5480719d5423554e`、host エントリーポイント `dist/bundle/cli.js`、同梱 Bun `1.5.0` / `ad27ca7de655a39872dbc6827bb41cd1bdc321eeeacb6d84861d28908784f7b6`、overlay `1.10.0-spirits.1` / `5e2a9a69929a3225cc53d01b4e9016d6fcad71c17969b66a2aaea653b0bf000c`、manifest set `pi-npm-1.10.0`。worktree は実行後に `git worktree remove --force` で外したので、JSON 内の `runtime.extension.path` と `logs[].command` が指す `/tmp/h1100-formal-wt` は存在しない。

- `run-pi-from-npm-on-bundled-bun` の一次: `openspec/changes/run-pi-from-npm-on-bundled-bun/evidence/primary-result.json` (人の可読な要約は同じ場所の `managed-pi-compat-result.md`)。
- `run-pi-from-npm-on-bundled-bun` の正式 (承認済み commit からの再測定): 承認済み commit `a7740d3e949e35ea3a1dde67beb032952b080e1b` の clean な作業ツリーから、版 `0.9.15-smoke` の bundle と起動役を再生成し、artifact root に `manifest.json` / `pi-node-modules.tar.gz` / 展開済み `bun` を置いて公式モードを `--commit a7740d3e949e35ea3a1dde67beb032952b080e1b` で実行した (worktree は作成していない)。終了コード 0、`confirmed=46`、`limited=0`、`unavailable=0`、`not-run=3`、`failed=0`、`Compatibility met` 真、`## Required observations not confirmed` は **none** (必須観測 32 件すべて confirmed。not-run 3 件は必須一覧の外)。結果 JSON は `openspec/changes/run-pi-from-npm-on-bundled-bun/evidence/final-result.json`、人の可読な要約は `openspec/changes/run-pi-from-npm-on-bundled-bun/evidence/managed-pi-compat-result-final.md`。
- 正式測定の来歴: `targetCommit` と `runnerProvenance.commit` は `a7740d3e949e35ea3a1dde67beb032952b080e1b`、`runnerProvenance.clean` / `workingTreeClean` は真 (`untracked` 0 件、`diffSha256` は空差分のハッシュ `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`)。測定した host artifact は `62dced9b61e90a8f69fb379e0c156150285d58947ccceb622689d8bbdf0651c0`、bundle は `0.9.15-smoke` / `2fdaf0b93574569fa57e9e1e44bf62dc646a71b7024a699ce48bbe66aca0e31c`、同梱 Bun は `1.5.0`、manifest set は `pi-npm-1.10.0`。

推移依存の移動 (`bun.lock`):

- host pin の 8 件 (`pi-coding-agent` / `pi-tui` / `pi-ai` / `pi-agent-core` / `pi-mcp` / `pi-codemode` / `pi-schema` / `pi-telemetry`) が `1.8.0` → `1.10.0` へ動いた。宣言済み devDependencies の 2 件 (`pi-coding-agent` / `pi-tui`) の差し替えを含めて `git diff --numstat -- bun.lock` は **10 追加・10 削除** で、**host 以外の移動 0 件・追加 0 件・削除 0 件**。`minimatch` 11.0.9、`cross-spawn` 7.1.2、`@google/genai` 3.6.1、`undici` 8.12.4、`typebox` 1.3.27 はいずれも 1.8.0 の pin のまま動いていない (前回の bump で入った値がそのまま継承された)。
- 撤回条件: 公式 Linux x64 配布物の導入または起動が失敗する、導入後の容量が記録から 2 割を超える、公式モードに `failed` が出る、tmux 検証で描画・対話の壊れが出る。今回の実測ではいずれも該当しない (導入成功、容量 +0.201%、`failed` 0 件、tmux 検証 8 run で壊れ無し)。

テストと自己更新:

- `bun run check` は biome / `tsc -p tsconfig.scripts.json` / `packages/spirits` の型検査が 0 件。`cd packages/spirits && bun test` は **2281 pass / 0 fail** (155 files、routed model 節のテスト 9 件を含む — 深い検証 C-1 の follow-up で `context_edit` の省略を見る 2 件を増やした)。skip は 0 件。
- `bash scripts/test-clean-env.sh` (CI と同じ環境) は full の 4 suite を走らせて **exit 0**、最終行 `ok - all suites passed with no spirits or pi variables in the environment`。内訳は check 報告 0 件、test 2281 pass / 0 fail、install suite 132 passed / 0 failed、tmux-verify suite 185 passed / 0 failed (走らずに 0 になった suite は無い)。
- 同じツリーで他のコマンドを並行させた別の run では `test/child-entry.test.ts` の tsrepl 子プロセスの 2 case (`入れ子の undefined は親で元の形になる` / `終了した子は消え、次のセルは新しい子で走る`) が「セル用の子プロセスを起動できなかった (SIGABRT)」で落ちた (3 回中 2 回)。同じ 2 case を単独実行すると通り、落ちた時間帯はコンテナの空きメモリが 2.3 GB 程度まで詰まっていた。プロセス生成のリソース不足で host 版の破損は示さない (手順 8 の「マシンが混むと境界落ち」の注記と同じ性質) が、上の exit 0 は他の作業を止めた状態で取ったものとする。
- 自己更新 smoke は **実行済み・終了コード 0** (2026-12-21、公開済み最新 `spirits-v0.9.14` の `spirits-linux-x64` = `spirits 0.9.14 (Bun 1.4.2)`、現行作業ツリーの `dist/spirits-linux-x64` = 検証用版 `0.9.15-smoke`)。最終行は `Self-update and first-launch smoke passed: spirits 0.9.15-smoke (Bun 1.5.0)` で、`Managed set verified [after-update]: current -> releases/pi-npm-1.10.0`、`[after-current-version-run]`、および無 set の既定/隔離初回起動を通った。段1・段2は未リリースのため移行元の条件に含めず、公開済みの 0.9.14 が導入した旧形式 set からの再導入を確認した。証跡は `openspec/changes/run-launcher-on-bundled-bun/evidence/self-update-smoke-0.9.14.md`。host 版 `1.10.0` の実出力は smoke の既定/隔離経路確認で観測した (手順 7c の規則どおり)。

## 実測の記録 (Pi 1.8.0)

固定した値:

| 値 | 実測 |
| --- | --- |
| ホストの版 | `1.8.0` (リリース `v1.8.0` 公開 `2026-12-03T12:41:14Z`、`isPrerelease` 偽) |
| 型の pin | `@earendil-works/pi-coding-agent@1.8.0` (公開 `2026-12-03T12:40:45.354Z`)、`@earendil-works/pi-tui@1.8.0` (公開 `2026-12-03T12:35:46.815Z`)。`minimumReleaseAge` 172800 秒の門は約 87.6 時間経過で真 |
| 公式配布物 | `pi-linux-x64.tar.gz` 59,026,468 バイト、SHA256 `acb943e33e71fe6f4db786f869724d3f43fa20dccac5d6b6b7e0d7461831a2f0` (リリースの `SHA256SUMS` と一致)。展開後の `pi/pi` は 123,492,528 バイト・mode 755・SHA256 `72aa83c6fbfb1ff3bf40a61251180f346cecd2ddff0f89e1da838aed679699bd` |
| overlay | `1.8.0-spirits.1`、SHA256 `ed810c83fa653670042b6d5ab88f9f44dfcf975f69d88282ff8c25f2074a3fbd` (照合済み tarball を展開し `readAndCreateOverlay` の実関数で生成した本文から実測。identity のみで版の `n` は上げない) |
| 拡張 bundle | `spirits-managed-pi-extension.js` 578,827 バイト、SHA256 `4628cfa37a35eae07c972f888ccb408dbf42a512f669ba6803d9c119d97fa766` (検証用版 0.0.0-verify) |
| 起動役 | `spirits-linux-x64` 81,397,216 バイト、sha256 先頭 16 桁 `6ef568f50fbb71da` (検証用版 0.0.0-verify) |

導入 (隔離 HOME、loopback 配信):

- 導入後の容量: **182 MB** (`du -sb` で 190,723,286 バイト。set ディレクトリ = 展開した `pi/` + 置きっぱなしの `pi.tar.gz` (59,026,468 B) + `manifest.json` + `installed.json` + `spirits-extension.js`)。前回 (1.6.0 で観測した 190,287,149 バイト) から **+436,137 バイト (+0.229%)** で、撤回条件の 2 割超過は無い。
- 導入時間: **698 ms**。測定範囲は `installManagedSet` 全体 (loopback HTTP からの取得 → SHA256 検証 → 展開 → overlay → 記録) で、実 network 経由の初回起動は含まない。前回の 2,202 ms との差は tarball のページキャッシュと bundle 差を含むため**記録のみ**で採用の条件にしない。
- `spirits -- --version` は **`1.8.0`** を返す (`env -i PATH=/usr/bin:/bin HOME=<iso> dist/spirits-linux-x64 -- --version`)。

互換性ランナー (公式モード):

- 一次 (作業ツリー、bundle 0.0.0-verify、sha256 `4628cfa3…fa766`): `confirmed=46`、`limited=0`、`unavailable=0`、`not-run=3`、`failed=0`、`Compatibility met` 真。結果 JSON は `openspec/changes/upgrade-pi-host-1-8-0/evidence/primary-result.json` (リポジトリ内。`runnerProvenance.clean` は偽で、untracked は `--agent-dir` の実装 2 ファイルと redacted fixture の `models.json`。`targetCommit` と `runnerProvenance.commit` は基点 commit)。
- **正式 (承認済み commit からの再測定)**: 承認済み commit `e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d` から別の detached worktree を作って `bun install --frozen-lockfile --ignore-scripts` で hydrate し、拡張 bundle と起動役を再生成して公式モードを `--commit <その SHA>` で通した。結果は `confirmed=46`、`limited=0`、`unavailable=0`、`not-run=3`、`failed=0`、`Compatibility met` 真、`## Required observations not confirmed` は **none** (必須観測 32 件がすべて confirmed。`not-run` 3 件は必須一覧の外で、一次と同じ観測不能な 3 件 = 既存 agent dir への write-back / 永続 settings 書き込み API / direct execute probe の対照拡張)。結果 JSON は `openspec/changes/upgrade-pi-host-1-8-0/evidence/final-result.json` (sha256 `e3eb396d17ede6e4d3258add6838f6c57fa8e85082d8b47c76a8ad2391aa4794`)、人の可読な要約は `openspec/changes/upgrade-pi-host-1-8-0/evidence/managed-pi-compat-result-final.md` (ランナーは結果 JSON と同じ場所に `managed-pi-compat-result.md` を書くため、一次の要約を残す目的でリネームしてある)。
- 正式測定の来歴: `targetCommit` = `e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d`、`runnerProvenance.commit` = `e6fae03dc5aa73b1d8d6c7cb9875eec4433e556d` (両方が承認済み commit と一致)、`runnerProvenance.clean` = **真** (`untracked` 0 件、`diffSha256` = 差分が無いことのハッシュ `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`)、`workingTreeClean` = 真。測られた bundle は `0.0.0-verify` / sha256 `4628cfa37a35eae07c972f888ccb408dbf42a512f669ba6803d9c119d97fa766` で一次と同一 (同じ commit から再生成した本文が一次の実体と一致することを測った)、host artifact `acb943e33e71fe6f4db786f869724d3f43fa20dccac5d6b6b7e0d7461831a2f0`、host 実行ファイル `72aa83c6fbfb1ff3bf40a61251180f346cecd2ddff0f89e1da838aed679699bd`、overlay `1.8.0-spirits.1` / `ed810c83fa653670042b6d5ab88f9f44dfcf975f69d88282ff8c25f2074a3fbd`、manifest set `pi-1.8.0`。ランナーは `bun 1.4.2`、host のランタイムは `bun 1.4.4`。実行環境は一時的な detached worktree (`git worktree add --detach <dir> <SHA>` で作成) で、実行後に `git worktree remove --force` で外し、結果 JSON と要約だけを本変更の `evidence/` へ写して残した (JSON 内の `runtime.extension.path` と `logs[].command` は実行時の worktree の絶対 path を指したまま、その worktree は存在しない)。
- 初回の一次実行では `auth read compatibility` が `limited` になった (detail: `the dedicated Pi did not resolve the credential copied into the isolated agent dir`、`stored = { configured: false, source: "stored" }`)。1.8.0 は保存済みの鍵を **provider の解決経由でないと** configured にしない。`ModelRuntime.getProviderAuthStatus` は `snapshot.storedProviders` に載った id へ `{ configured: <snapshot.configuredProviders に載っているか>, source: "stored" }` を返し、`configuredProviders` は `runAvailabilityRefresh` が既知 provider 一覧 (`models.getProviders()`) へ `checkAuth()` を走らせて埋める (pi 1.8.0 `dist/core/model-runtime.js` の `getProviderAuthStatus` と `runAvailabilityRefresh`。上流 CHANGELOG の 1.6.1 Fixed、`getProviderAuthStatus()` returns `{ configured: false, source: "stored" }` = #12164)。したがって **どの provider 定義にも属さない id は解決されえない**。runner の fixture は実在しない id `compat-redacted` に `auth.json` の鍵だけ置いていたので、1.8.0 では測定の意図 (コピーした鍵が専用 Pi で読めるか) を証明できなくなっていた。対策は runner 側で、`scripts/managed-pi-compat/fixtures/redacted-agent/models.json` に `compat-redacted` を定義し (openai-completions・`apiKey` は書かない・`models` 1 個)、鍵は `auth.json` だけから解決させる。対照の `compat-absent` は定義も鍵も置かない。修正後は `stored = { configured: true, source: "stored" }` / `control = { configured: false }` で `confirmed`、内訳の差分はこの 1 件のみ (`limited` 1 → 0)。判定関数 `classifyAuthRead` は変えていない。
- マトリクスは **13 目的中 11 を観測** (`roleApi` は 1.8.0 でも偽)。`not-run` 3 件は 1.6.0 の記録と同じ観測不能な 3 件 (既存 agent dir への write-back、永続 settings 書き込み API、別の拡張の tool 定義を要する direct execute probe)。
- 必須観測 32 件はすべて `confirmed` (`## Required observations not confirmed` は `none`)。
- 観測の内訳が 1.6.0 の記録 (confirmed 38) から増えているのは、1.8.0 で追加された観測項目 (program resume・`--agent-dir`・MCP 起動引数など) をランナーが読むためで、失敗の増減ではない。
- 互換性の成功判定は design D12 で `confirmed` 一本へ揃えた。`Compatibility met` は公式モードで**必須観測がすべて `confirmed`** のときだけ真 (ランナーの `COMPATIBILITY_MET_DEFINITION`)。`limited` / `unavailable` / `not-run` は必須観測に 1 件でもある限り偽で、代替手段で部分成功した行を `limited` として成功に数えることもない。`host-upgrade` の本仕様側 (`confirmed` または `limited`) との同期は archive 前の spec sync で行う。
- マトリクス行は 1 つでも目的が観測できれば `confirmed` になるため、成功の根拠には 13 中何個を観測したかを併記する (本次元は 11)。
- `models.json` の diagnostics: 公式モードの結果 JSON には警告行が 0 件 (`Warning` / `warn` / `invalid` / `diagnostic` の全文検索で 0 件)。spirits 側の fixture は有効な `providers` しか書かない (`scripts/managed-pi-compat/rlm.ts`)。1.7.0 で追加された diagnostics の経路自体は生きていて、無効な `models.json` を置いた RPC 起動では `Warning: models.json error: Invalid models.json schema:` と required `providers` の診断が stderr に出ることを隔離 HOME で確認した。

### tmux 対話検証 (Pi 1.8.0 の実測)

起動役 0.0.0-verify + Pi 1.8.0 の一式、隔離 HOME、固定ポートのローカル provider (`TMUX_TMPDIR` と `SPIRITS_VERIFY_STATE_DIR` は隔離先):

- 起動 art と `spirits v0.0.0-verify`、`[Extensions] spirits-extension.js`、`(compat-fake) fake-model • medium` が画面に出る。初回起動は `Trust project folder?` ダイアログが先に出て、それに答えたあとヘッダが描かれる。
- `/spirits-clear` → `conversation cleared from the model context`。clear 前に送った語は clear 後のリクエスト本文から消える (provider 側のリクエストで `marker absent` を確認)。
- `tsrepl` が会話から呼ばれ `[value] 42` が画面に出る。
- `/spirits-role` の一覧は `→ role lock` / `normal model` / `normal thinking` / `strong model` / `strong thinking` / 各 step / `(1/21)` の行順で (`save to` 行はこの一覧には出ない)、role lock の選択で status line の badge が `[strong medium] fake-model` ↔ `[normal medium] fake-model` と追従する (routing は `settings.json` の `models.normal` / `models.strong` を置いた run で確認。1 ターン送信後は `(spirits) auto • medium → fake-model • medium`)。
- `manage_todos` の TODO が `○ #1 …` として展開され、CSI-u の `ctrl+alt+p` (`ESC [ 112 ; 7 u`) で `2 pending` に集約、もう一度で展開に戻る。
- `/spirits-clear`、`/spirits-ro` など引数補完を持つ拡張コマンドは Enter **1 回**で送信・一覧表示される。1.6.0 では 1 回目 Enter が補完の確定に使われて 2 回目 Enter が要ったが、1.8.0 で変わった (手順 7 の確認項目も 1 回に更新した)。
- CSI-u の直接入力は spirits の入力欄に届く: `ABC"def:ghi JKL` はそのまま入り、`ESC [ 65 ; 2 u` / `ESC [ 66 ; 2 u` はシフト文字 `AB` になった。`/model son` の初期値欄で `a` を足すと `> sona` (末尾への追記。#12676)。`/tree` 検索では `manage` で `(0/0)`、backspace で `(3/15)`、`assistant` で `(1/6)`、CSI-u の shift+A で `(0/0)` (検索欄が CSI-u を受ける。#12727)。
- program resume (OSC 7577): トークン待ち受けの無い起動では報告が無く、pane 内の shell で `!echo token=[${OSC7577_TOKEN:-unset}]` は ` token=[unset]` を返す。`OSC7577_TOKEN` を付けた起動では報告 1 本と終了時の `clear=1` が出て、argv には `spirits` / `--agent-dir <managed agent dir>` / `--session <id>` / `-e <bundle>` / cwd / terminal が入る。終了時には `To resume this session:` と `spirits --agent-dir <dir> --session <id>` が印字され、このコマンド (PATH に symlink) で exit 0・同じ session file に行が足される。印字文には `-e <bundle>` が付かない。
- 終了は `/quit` (`C-d` でも可)。pane を終えるために tmux の session / server を kill しない。
- `run` は `/quit` 後の回収で 0 で終わり、`tmux-verify.sh check --session <session>` は `clean` (終了コード 0)。`check` は残留の判定で、画面内容の合否は別の観測である。
- 回収の証拠 (1.8.0 では 7 run を回し、すべて `--port` 付きで起動して `/quit` で終え、同じ `SPIRITS_VERIFY_STATE_DIR` で `check --session <name>` を実行した)。

  | run | 目的 | run 終了コード | `check` |
  | --- | --- | --- | --- |
  | `host180b-60cc5b7b` | 会話境界 / tsrepl / role 一覧 / TODO / CSI-u | 0 | `clean` |
  | `host180c-b923e505` | badge と status line の追従 | 0 | `clean` |
  | `host180d-e579fddf` | program resume (トークン無し) | 0 | `clean` |
  | `host180e-63bbf81c` | program resume (トークン有り) | 0 | `clean` |
  | `f-9648de34` | 既定 `spirits/auto` で警告 0 件 | 0 | `clean` |
  | `g-1e18e180` | `--models 'nomatch*/*'` と `/new` | 0 | `clean` |
  | `h-7573df49` | `--session-dir` の置き換え後の書き込み先 | 0 | `clean` |

  予約ポート 8932〜8938 は回収後に `ss -ltn | rg '893[0-9]'` が 0 件。検査に歯があることの確認 (`--port` を予約したまま listener を残すと `residue … reason=listen` で exit 1、消すと `clean`) と、`--port` 無し / 記録無しの `clean` は証拠にならないことは 1.6.0 の実測で確認済みで、手順は変わらない。

モデル選択の警告:

- 既定を `spirits/auto` (`defaultProvider=spirits` / `defaultModel=auto` かつ `models.normal` が解決できる) にした起動では警告行が出ない。
- `--models 'nomatch*/*'` を添えた起動では `Warning: No models match pattern "nomatch*/*"` が **起動時に 1 回だけ** 出る。同じ session で `/new` (`✓ New session started`) をしても再掲されない (warning 行 0 件)。
- 既定を `spirits/auto` にして `models.normal` を置いていないと badge は `[!]`、context 表示は `0.0%/0` になる (pi 既定が仮想モデルなので normal が解決できない)。設計上この挙動で、ホストの警告行とは別物。
- **1.8.0 で増えた警告**: `models` を置いていない一式で `spirits/auto` の session を開くと `Warning: default model is unavailable; continuing with compat-fake/fake-model` が出る。1.6.0 の記録にはこの警告行が無く、badge `[!]` と context `0.0%/0` だけだった。routing 未解決の表示と host の警告行が分かれて出るようになり、実 network を触らない設定では無害だが、設定を置かない利用者には毎回見える行である。
- `enabledModels` / `--models` のパターンは `provider/modelId` か bare id に minimatch する。`find` のパスパターンが検索ディレクトリ基準に変わったことと、`openai` / `azure` / `openai-codex` の既定モデルが `gpt-6.2-sol` になったことは上流の挙動変更で、spirits 側のコードは変えない。tmux 検証では壊れが出なかったが、これらの経路を使う利用者には効く。

host コマンド語の照合:

| 項目 | 実測 |
| --- | --- |
| `pi/pi --help` が並べる語 | `install`、`remove`、`uninstall`、`update`、`list`、`config`、`auth`、`mcp` |
| 除いた語 | `update` (起動役が先に分類する) |
| `OFFICIAL_PI_HOST.commandWords` | `install`、`remove`、`uninstall`、`list`、`config`、`auth`、`mcp` |
| 追加漏れ / 削除漏れ | **0 件 / 0 件** (前回固定の 1.6.0 と同じ集合で、語表は変えていない) |

語ごとの実測 (`spirits <word>` と `<host> <word>`、隔離 HOME、`</dev/null` + `timeout`)。

| 語 | `spirits <word>` | `<host> <word>` |
| --- | --- | --- |
| `install` | 拒否 1 + host 実行ファイルを案内 | `Missing install source.` + usage 行 (exit 1) |
| `remove` | 拒否 | `Missing remove source.` + usage 行 (exit 1) |
| `uninstall` | 拒否 | `remove` と同じ usage 行 (exit 1。alias が dispatch された) |
| `list` | 拒否 | `No packages installed.` (exit 0) |
| `config` | 拒否 | 対話 UI を開く (TUI の escape sequence、exit 0。model prompt ではない) |
| `auth` | 拒否 | `Usage: pi auth login <provider> …` (exit 0) |
| `mcp` | 拒否 | `Usage: spirits mcp add <server> …` (exit 0) |
| `update` (除いた語) | 起動役自身の自己更新経路が走る。**検証用版番号 (0.0.0-verify など) は直近リリースより小さいため、打つと `dist/spirits-linux-x64` が本番実体へ入れ替わる** (1.8.0 実測で発生。取り直しは 7b の教訓に書いた) | host 自身の `update` が走り `spirits is already up to date (v1.8.0)` (exit 0)。model への prompt になった語は 0 件 |

host 起動引数の照合 (Pi 1.8.0。一覧の写し・3 分類・判定表は手順 7b の「起動引数の照合」の節に並べ、ここには差分の実測値と 2 つの判定だけ書く):

| 項目 | 実測 |
| --- | --- |
| Options 節の long オプション数 | 41 (Pi 1.6.0) → 42 (Pi 1.8.0) |
| 追加 | `--agent-dir <dir>` (Config directory for settings, auth, and resources (overrides SPIRITS_CODING_AGENT_DIR)) |
| 削除 | 0 件 |
| 表記・意味の変更 | `--session-dir` の説明に 「(overrides SPIRITS_CODING_AGENT_SESSION_DIR and the sessionDir setting)」、`SPIRITS_CODING_AGENT_DIR` の説明に 「overridden by --agent-dir」、Environment Variables から `PI_TELEMETRY` が削除 |
| `GUARDED_OPTIONS` | `--agent-dir` を追加 (既存の `--session` / `--fork` / `--session-dir` / `--export` はそのまま) |
| `commandWords` | 変更なし |
| 照合漏れ / 反映漏れ | **0 件 / 0 件** (追加・変更の 4 件をすべて判定表に載せ、変更要の `--agent-dir` は解決規則と `GUARDED_OPTIONS` の両方へ反映して実測した) |

`--agent-dir` の実測 (隔離 HOME `/tmp/h180-63`、`current` = `pi-1.8.0`):

| 実測 | 結果 |
| --- | --- |
| `spirits --agent-dir /tmp/h180-63/pass-agent` | exit 0。`pass-agent` に `auth.json` / `bundled-skills` / `models-store.json` が出来、`managed-pi/agent-backup.json` のキーも `/tmp/h180-63/pass-agent`。既定の `<iso>/.spirits/agent/sessions` は 0 件 |
| `spirits managed-pi --agent-dir /tmp/h180-63/guard-agent` | exit 1。`Managed Pi launch refused: unsupported managed-pi argument.` / `Rejected: --agent-dir`。`guard-agent` は作られない |
| 正常系 7 パターン | 絶対 path / 相対 path (cwd 基準) / `~` (HOME 基準) / `file://` / `SPIRITS_CODING_AGENT_DIR` 単独 / env と flag の併用 (flag 勝ち) / 2 回指定 (最後勝ち)。いずれも意図どおり |
| 異常系 2 パターン | 値無しは exit 1 と `Error: --agent-dir requires a directory` (dir も退避も作らない)。`--agent-dir=<dir>` の 1 語形は host 側で `Unknown option: --agent-dir` |
| 値の境界 2 形 (host 実体) | `--agent-dir --continue` は exit 0 で `<作業ディレクトリ>/--continue` を agent dir として使う (`auth.json` と `models-store.json` を作成。`--continue` を旗としては適用しない)。`--agent-dir ""` は exit 1 と `Error: --agent-dir requires a directory` で dir を作らない。いずれも spirits の `resolveLaunchAgentDir` の規則と一致 (`openspec/changes/upgrade-pi-host-1-8-0/evidence/host-1.8.0-agent-dir-value-boundary.txt`) |

推移依存の移動 (`bun.lock`):

- 1.8.0 での移動: host pin 8 件 (`pi-coding-agent` / `pi-tui` / `pi-ai` / `pi-agent-core` / `pi-mcp` / `pi-codemode` / `pi-schema` / `pi-telemetry`) が 1.6.0 → 1.8.0、宣言済みの移動 3 件 (`minimatch` 11.0.3 → 11.0.9、`cross-spawn` 7.0.6 → 7.1.2、`@google/genai` 2.32.0 → 3.6.1)、`pi-ai` 直下への `@aws-sdk/credential-provider-node@3.972.82` の追加 (top-level が 3.972.97 → 3.972.82 へ下がり、旧値は `@aws-sdk/client-bedrock-runtime/…` の入れ解像として残る)。`typebox` は 1.3.27 のまま。上記以外の移動 0 件、削除 0 件。
- (1.6.0 で観測した移動) host 直下から `grok-mermaid@0.2.3` を除去、`lovely-mermaid@0.3.3` を追加。
- `undici` 8.12.3 → 8.12.4、`pi-ai` 配下の `openai` 7.19.0 → 7.59.0 と `@google/genai` 2.21.0 → 2.32.0、`openai@7.59.0` の optional peer `google-auth-library` の追加。
- `@earendil-works/pi-agent-core` / `pi-ai` / `pi-codemode` / `pi-mcp` / `pi-schema` / `pi-telemetry` / `pi-tui` は前回から在り、版のみ追随。
- spirits は `lovely-mermaid` を import しない (host が自分の mermaid 描画で使う)。除外・追加 pin・ラッパーは入れていない。
- 撤回条件: 公式 Linux x64 配布物の導入または起動が失敗する、導入後の容量が記録から 2 割を超える、公式モードに `failed` が出る、tmux 検証で描画・対話の壊れが出る。今回の実測ではいずれも該当しない (導入は成功、容量 +0.229%、`failed` 0 件、tmux 検証 7 run で壊れ無し)。該当時は `package.json`・`PINNED_PI`・`bun.lock` を前回の固定版へ戻す。

テストと自己更新:

- `bun run check` は biome / `tsc -p tsconfig.scripts.json` / `packages/spirits` の型検査が 0 件。`cd packages/spirits && bun test` は **1852 pass / 0 fail** (8,179 expect() calls、136 files)。`bash scripts/test-clean-env.sh check test` も `ok - all suites passed with no spirits or pi variables in the environment` (終了コード 0)。
- `bash scripts/test-clean-env.sh install tmux-verify` は **実行済み・suite_exit 0** (利用者が python3 を使う検査を明示許可)。**install 97 passed / 0 failed**、**tmux-verify 125 passed / 0 failed**、最終行 `ok - all suites passed with no spirits or pi variables in the environment`。実行は手順 8 のとおり `env -i` で `$TMUX` を消し、`XDG_RUNTIME_DIR` と `DBUS_SESSION_BUS_ADDRESS` は残した形 (`python3` は `/usr/bin/python3`)。同じ環境で 3 回実行し、内の 1 回で `kill-session-during-wait` が 2067 ms (境界 2000 ms) と `timeout-*` の 2 case が境界を越えて落ちた (8 節の手順どおり systemd の変数を消した実行では 5.5 秒 / 8.5 秒で確実に落ちる)。いずれも検証ランナー自身の壁時計境界で、host 1.8.0 の破損は示さない。

> 注 (2026-12-09): この節の tmux-verify の数値と次の段落の「scope 待ち 3 秒」の説明は、`fix-scope-detection-and-reap` 以前の実装 (`SCOPE_WAIT_SECONDS` 付き) での測定であり、現行の実装は scope の出現を待たない。

per-pane の `tmux-spawn-*.scope` が作られない環境では、この 2 case は境界落ちが確定的になる。pane の cgroup が `…/session-<n>.scope` のまま (実測: tmux 3.6、`XDG_RUNTIME_DIR=/run/user/1000` と `DBUS_SESSION_BUS_ADDRESS` を渡した `env -i` でも同じ) では tmux が pane を転移 scope へ移さず、`tmux-verify.sh` の scope 待ち 3 秒が毎回満走して `timeout-stage1-notice` が 4.7〜5.4 秒、`timeout-no-extension` が 7.9〜8.4 秒になる。同じ suite を python3 版 (`git show HEAD:scripts/tmux-verify.test.sh` と `git show HEAD:scripts/tmux-verify.sh` を `/tmp` に置いて実行) で同じ環境に走らせても、`expected 1500..4000, got 5271` と `expected 3500..7500, got 8414` で同じ 2 case が落ち、他の 120 case は通る (122 passed / 2 failed)。この失敗は host の版とも python / bun の置き換えとも無関係である。pane の cgroup は `tmux new-session -d 'sleep 20'` の pane_pid の `/proc/<pid>/cgroup` を読めば確かめられる。
- 自己更新 smoke は **実行済み・終了コード 0** (直前のリリースは `gh release list` の実測で `spirits-v0.8.14` = 2026-12-06T17:08:43Z の `Latest`)。旧実体は 81,397,216 バイト (sha256 先頭 16 文字 `fe4260724433263a`)、検証用 0.8.99 の manifest は `setId` = `pi-1.8.0` で bundle 578,821 バイト / sha256 `62d3392e…836af3d` (一次測定の bundle を壊さないよう `/tmp/smoke-dist` に別に組んだ)。smoke の最終行は `Self-update smoke passed: spirits 0.8.99 (Bun 1.4.2)` で、`Managed set verified [after-update]: current -> releases/pi-1.8.0` と `Managed set verified [after-current-version-run]: current -> releases/pi-1.8.0` を通った (ログ `/tmp/h180-smoke.log`)。実 HOME の `~/.spirits/managed-pi` は `current` -> `releases/pi-1.6.0` のまま。host 版 `1.8.0` の実出力は smoke から取らず、隔離一式の `-- --version` 実測 (`1.8.0`) を使う。必要な成果物と期待する出力の形は次のとおり (実行前のメモ)。

  ```sh
  # 直前のリリースの起動役を旧実体として取得する
  gh release download spirits-v<直前版> --repo betiz0/spirits --pattern 'spirits-linux-x64' --dir /tmp/smoke-old
  # 本次元から検証用版の起動役・bundle・manifest を組で揃える (直前版より大きい版番号にする)
  bun scripts/build-binaries.ts --version <検証用版>
  bun scripts/build-managed-pi-inputs.ts --version <検証用版> --out dist
  sh scripts/self-update-smoke.sh /tmp/smoke-old/spirits-linux-x64 dist/spirits-linux-x64 <検証用版> \
    dist/spirits-managed-pi-manifest.json dist/spirits-managed-pi-extension.js
  ```

  期待する出力は `Managed set verified [after-update]: current -> releases/pi-1.8.0`、2 回目の現版実行は `already up to date`、`Self-update smoke passed: spirits <検証用版> (Bun <bun 版>)`、終了コード 0。smoke は host のランタイム版の文字列を比較せず、検証用配信元の一時領域を正常終了時に消すため、**host 版 `1.8.0` の実出力は smoke に依存しない**。同じ起動役・同じ manifest を別の隔離 HOME へ導入し直して `spirits managed-pi -- --version` の実出力 **`1.8.0`** を別に取る (本次元では `/tmp/h180-63` で `1.8.0` を実測ずみ)。
