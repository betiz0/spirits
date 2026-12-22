# 固定値の除外対象 (fixed-value constants exclusions)

`packages/spirits/src/constants.ts` と `src/config.ts` は固定値の定義場所だが、すべての語彙をそこへ寄せない。
この文書は **寄せない対象とその理由の一覧** を公開するもので、spec `fixed-value-constants` /
「寄せない対象を理由付きで公開する」が要求する一覧である。出典は `align-fixed-value-constants`
変更の監査であり、`file:line` はその時点の位置を示す。

## 言語・実行時が検査する語

| 対象 | 理由 |
| --- | --- |
| 文字列エンコーディング名 `"utf8"` | JS ランタイムの API が検査する語で、製品が改名できる事実ではない |
| `parseInt` の radix `10` | 同上。radix は呼び出し形の一部であり、名前を付けても読む量が減らない |
| 正規表現の capture index (`m[1]` 等の数値) | パターンと index は同一ファイル内で完結する事実 (file-local) |
| `pi.on(...)` に渡すホスト イベント名 (`"session_start"` 等) | ホストの公開型 (イベント union) が検査する。綴りを崩せば型検査が黙らないので、定数化は二重の管理になる |

## 同じ綴りで複数の意味がある語: `"error"` の内訳

`"error"` はホストの outcome に限って `RUN_OUTCOME_ERROR` へ寄せる。それ以下の内訳は別の事実で、
綴りだけで 1 定義に統合してはならない。

- **EventEmitter のイベント名** (`"error"`) — Node の規約語。
- **`ctx.ui.notify` のレベル** (`"info"` / `"warn"` / `"error"`) — ホストの引数型が検査する UI 語彙。レベル用の定数新設はホスト境界の別変更。
- **JSON Schema の型語** (`"string"` / `"object"` / `"number"`) — schema 仕様の語。
- **製品内部の状態語** — 下の「spirits 内部の状態語」を参照。

## messages の `stopReason`

`routing/resolve.ts:121` と `rlm/spawn.ts:247,256` の `"error"` / `"aborted"` は、メッセージの
`stopReason` が取る host の union で、`AgentActivityOutcome` (run の outcome) とは**別の union**
である。リテラル比較は host の型がすでに検査しているため、定数化はしない。

## spirits 内部の状態語

host の値と同じ綴りを持っても、spirits が自分で定義した union は定数へ寄せない (union 型自身が
1 か所の定義である)。

- `RunReportKind` (`verify/register.ts:185`: `"settled"` / `"aborted"` / `"incomplete"`)
- `RlmOutcome` (`rlm/spawn.ts:27`: `"completed"` / `"aborted"` / `"budget"` / `"error"`)
- `rlm/hostfn.ts` の `waitTurn` の解決値と usage 記録の語
- repl の cell outcome 語 (`repl/metrics.ts` の `CellOutcome`)

`RlmOutcome` と `CellOutcome` を比較する語だけが union の家に命名定数 (`rlm/spawn.ts` の `RLM_OUTCOME_*`、`repl/metrics.ts` の `CELL_OUTCOME_*`) として置く。`constants.ts` へは移さない: `repl` は `constants.ts` を import しない (design D2) ため、union が定義のまま comparison だけ名前を付ける。

## `/role` のコマンド語

`/role` の item 名 `"model"` / `"thinking"` / `"role"` と、設定キー `SETTINGS_KEY_ROLE` /
`SETTINGS_KEY_THINKING` / `SETTINGS_KEY_MODELS` は**同じ綴りの別事実** (画面に出す語 vs settings
ファイルのキー) なので統合しない。

## 字句処理の 1 文字進行

`guard/lex.ts` の `#i += 1` は、照合した字面の長さと一致する値の進行であり、照合対象が 1 文字である
ことの事実そのもの。名前を付けても読める量は減らない。

## dev ツールの既定アドレス

`scripts/serve-static.ts:47`、`scripts/free-port.ts:16`、`scripts/managed-pi-compat/fake-provider.ts:444`
の `"127.0.0.1"` は、単一定義の写しでも単位換算でもなく、製品として配布される語でもない
(dev 専用ツールに閉じる既定値)。Layer 2 には置かない。

## `"openspec"` という綴りの 3 事実

同じ綴りを持つ以下の 3 つは別事実で、統合しない。

- `OPENSPEC_CLI_NAME` — 実行するプログラムの名前
- `OPENSPEC_LAUNCHER_WORD` — 起動役がホストから取り reserved にした第 1 引数
- `OPENSPEC_ROOT_DIRECTORY_NAME` — プロジェクトのレイアウトのディレクトリ名

## compat ハーネス固有の語彙 (`scripts/managed-pi-compat/**`)

互換ランナーが自分の計測のためだけに持つ語は file-local のまま残す。製品が配布する語ではなく、
照合相手も単一定義もないため、Layer 2 に置くと計測側が製品語に依存して「製品の実語ではなく自分の
写しを検証する」方向に壊れる。

- `compat-fake-key` / `compat-fake` / `fake-model` (`run.ts:220`、`rlm.ts`) — 偽 provider に通るだけのダミーの鍵と物理モデル名。製品は生成も解釈もしない
- 計測用の prompt マーカー (`VERIFY-REPORT-*-ME`、`FITGATE-*`、`compat plain prompt answer ok` 等) — 偽 provider のリクエスト本文で 1 ターンを特定するための語で、製品側に同名の定義がない
- `MANAGED_PI_COMPAT_*` の env 名 (`MANAGED_PI_COMPAT_FAKE_PROVIDER_URL`、`MANAGED_PI_COMPAT_VERIFY_REPORT`、`MANAGED_PI_COMPAT_FITGATE`、`MANAGED_PI_COMPAT_PROBE_STATE/PROBE_RESULT`) — ランナーとそのプローブの間だけの取り決め
- `matrix.ts` の `feature` 判別子 (`"role"` / `"clear"` / `"model"`) — file-local union `PurposeDefinition["feature"]` の判別子で、行文言の 1 か所の定義は matrix.ts そのもの。設定キー `SETTINGS_KEY_ROLE` とは同じ綴りの別事実
- ホスト起動引数の語 (`"--mode"` / `"rpc"`) — 公式バイナリの CLI フラグ値であり、拡張 API の mode 値 (`EXTENSION_MODE_RPC`) とは会う相手が違う
- 疑似同名の語 — セッション entry の `type: "compaction"`、RPC リクエストの `type: "fork"`、メッセージの `"role":"tool"`、検証レポートの settle outcome `"error"`、usage 記録の `"aborted"`、`fit-gate-preconditions.ts` の file-local union の `kind: "error"`、`runner.ts` の scratch ディレクトリ名 `"managed-pi"`、seed 設定 JSON 文字列内の `"theme"`、git ref `"HEAD"`、ソースパスの区切り `"spirits"`。Layer 2 定数と同じ綴りを持つが別事実で、寄せると改名が誤った方向へ伝播する
- 計測に使う thinking level (`run.ts` の `MODEL_PURPOSE_LEVEL = "high"`) — 偽 provider に届かせる level は計測の選択であり、製品語彙の定義側ではない

## テストの fixture 値

`packages/spirits/test/**` と compat fixtures が意図して持つ fixture 値 (バージョン・パス・ハッシュ・
ダミーの配布物名など) は、検査の基準そのものなので定数経由にしない。定数を読むと、定義が壊れたとき
に検査も同時に黙る。

## cell Bun の環境変数名

`SPIRITS_TSREPL_CELL_BUN` は層ごとに 1 か所ずつ、同じ文字列を 2 つの定義として持つ。
`packages/spirits/src/repl/protocol.ts` の `CHILD_CELL_BUN_ENV` (読む側: 監督役が子の実行ファイルを選ぶ)
と `packages/spirits/src/managed-pi/environment.ts` の `MANAGED_CELL_BUN_ENV` (書く側: managed 経路が Pi の子環境に置く)。
1 定義に寄せられないのは層制約が理由で、`spirits:repl` は host の package しか import できず
`constants.ts` にも届かず (design D2)、`spirits:managed-pi` も `spirits:repl` を import しない
(`docs/architecture/convention-registry.md` `registry:layers`)。一致は
`packages/spirits/test/managed-pi-env.test.ts` が両方の定義を import して検査する (design D6)。

## 一致を保つ検査 (契約テスト)

定義を import できない複製のうち、現行の `fixed-value-contract.test.ts` が照合しているのは **3 ファイルの `RELEASE_ARTIFACT_NAME` と `RELEASE_TAG_PREFIX` の複製**だけである。Bootstrap 資産名も `constants.ts` に一元定義するが、現行の固定値契約テストはその複製を検査しない。
`packages/spirits/test/fixed-value-contract.test.ts` が `scripts/install.sh`、
`scripts/self-update-smoke.sh`、`.github/workflows/spirits-release.yml` から `ARTIFACT` /
`TAG_PREFIX` 相当の値を抽出し、`constants.ts` の `RELEASE_ARTIFACT_NAME` / `RELEASE_TAG_PREFIX` と
比較する (読み取り専用で、抽出 0 件は失敗)。テーマ資産の複製は既存の
`packages/spirits/test/theme-assets-contract.test.ts` が、cell Bun の環境変数名の層間の複製は上の
「cell Bun の環境変数名」の節が説明する `test/managed-pi-env.test.ts` が見る。

## Pi と Bun の artifact の SHA256 はリリース manifest が持つ

`PINNED_PI` (`constants.ts`) は Pi の版・Bun の版・Bun の npm パッケージ名を持つが、Pi の npm
ツリー (`pi-node-modules.tar.gz`) と同梱 Bun (`bun.tgz`) の SHA256、および overlay の版と SHA256 は
持たない。これらはリリースビルドが Pi 公式インストーラの版ごとの `package.json` と
`package-lock.json` から依存ツリーを組み立てた結果から計算する値で、ソースを書く時点では存在しない
(`run-pi-from-npm-on-bundled-bun` design D1)。信頼の根はリリース manifest で、導入は manifest の
SHA256 とリリースが添付する `.sha256` を照合する。extension bundle の SHA256 が同じく manifest の
値であるのと同じ扱いである。

## OpenSpec の版とアーカイブの SHA256 はリリース解決の結果

OpenSpec CLI の配置は版を固定しない。`constants.ts` は OpenSpec の完全 URL と固定 SHA256 を持たず、
選択版と digest は実行時に `Fission-AI/OpenSpec` の release 解決が得る値である。信頼の根は選択した
release 自身の `SHA256SUMS` で、配置はその release の `openspec-linux-x64.tar.gz` の該当 entry と
アーカイブのバイト列が一致したときだけ行われる (`bundle-latest-openspec` D2・D3)。
固定値として Layer 2 に置くのは解決の契約語だけである。

- `OPENSPEC_RELEASE_REPOSITORY` (`Fission-AI` / `OpenSpec`) と `OPENSPEC_RELEASE_TAG_PREFIX` (`v`) — release 一覧を読む repository と tag 前置語
- `OPENSPEC_RELEASE_MIN_AGE_SECONDS` (`172800`) — 公開からの経過時間の門 (単位: 秒)
- `OPENSPEC_ARCHIVE_ASSET_NAME` (`openspec-linux-x64.tar.gz`) と `OPENSPEC_CHECKSUM_ASSET_NAME` (`SHA256SUMS`) — 同じ release から取る 2 つの asset 名

spirits 自身の更新 (`RELEASE_TAG_PREFIX`) には門がなく、`resolveLatestStableRelease` の年齢門と時計は
呼び出し側の入力である。OpenSpec 用の値を spirits 自身の更新に流し込むと、公開直後の release を
更新で受けられなくなる。

## 起動役と Bootstrap の配布物名・生成元

`RELEASE_ARTIFACT_NAME` (`spirits-linux-x64`) は、通常の起動役である POSIX sh のシェル入口の資産名である。
`RELEASE_BOOTSTRAP_ARTIFACT_NAME` (`spirits-bootstrap-linux-x64`) は、欠落・旧形式の set の準備、
インストーラの配置後明示導入、および明示的な `managed-pi repair` に使う移行専用のコンパイル済み
Bootstrap 資産名である。どちらも
`scripts/build-binaries.ts` が生成し、それぞれ `.sha256` を付ける。通常の起動役はコンパイルせず、
自己完結の JS payload をシェル入口に埋め込む。

生成は `scripts/build-managed-pi-inputs.ts` が先に `bun.tgz` と managed manifest を作った後に行う。
シェル入口へ埋め込む set id は `managedSetId()`、展開済み Bun の digest は同じ `bun.tgz` の
`package/bin/bun` から、空設定の digest は `MANAGED_PI_SET_BUNFIG_CONTENT` から計算する。これらは
リリース生成値であり、`PINNED_PI` に書き写す独立したホスト固定値ではない。Pi 1.10.0・Bun 1.5.0・
`pi-npm-<pi-version>` と既存 manifest の Pi/Bun/extension/overlay メンバーはこの生成では変えない。

## 注意事項

- 除外は検査の代わりではない。このリポジトリには「定義値と一致するリテラルを報告する」汎用のリテラル検査は無い。上の「一致を保つ検査」も例外ではなく、現行の固定値契約テストの照合対象は `RELEASE_ARTIFACT_NAME` と `RELEASE_TAG_PREFIX` の 2 語に限定され、Bootstrap 資産名の複製は対象外である。
- この文書はアーキテクチャ規約の正本ではない。正本 `docs/architecture/convention-registry.md` はこの文書によって変更しない。
- この文書は検査が報告する規約 ID を持たない。
