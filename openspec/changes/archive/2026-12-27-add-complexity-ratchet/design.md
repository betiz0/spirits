# Design

## Context

`docs/architecture/convention-registry.md` は規約の正本で、`packages/spirits/test/architecture/` の検査が `json registry:...` ブロックを読む。既存の `ARCH-DUP` は重複群の基数を正本に固定し、増加も減少も失敗させる ratchet である。`checkArchitectureConventions` とそのフィクスチャ(約 30 個)はこの仕組みに依存しており、本変更では書き換えない。計測にはルートの `devDependencies` に固定済みの `@biomejs/biome` 2.3.5 を使う(`bunx biome --version` で確認済み)。ルートの `biome.json` は `scripts/**/*.ts` などを対象とし、`packages/spirits` には適用されない。

実測(2026-12-27 の main と同じ作業ツリー、しきい値 15): 15 を超える関数 59 件、最大 54(`packages/spirits/src/verify/register.ts`)。詳細は `proposal.md` と差分 spec を参照。

## Goals / Non-Goals

**Goals:**
- 正本 `registry:complexity` の 3 値(しきい値 15・件数・最大値)を単一の根拠にして、増加と減少の両方を `packages/spirits` の `bun test` で検知する。
- apply の全件テストで失敗させ、deep verify はその結果をそのまま使う。

**Non-Goals:**
- 既存の 59 件の関数を書き直すこと、ルート `biome.json`・依存・製品コード・同梱スキル・`AGENTS.md` を変えること。
- `checkArchitectureConventions` の拡張と、既存フィクスチャの正本の更新。

## Decisions

### Decision 1: 正本の読み込みは複雑度専用の入口に分ける

`REGISTRY_BLOCKS` と `REPORTABLE_RULE_IDS` は変更せず、新しい `loadComplexityRegistry(registryPath)` が `json registry:complexity` と `## ARCH-COMPLEXITY:` の節(強度・内容・例外・判定方法・根拠)だけを読んで検証する。節の 5 項目の検証には既存の `validateConventionSections` を再利用できる。
`packages/spirits/test/architecture/registry.ts` の `extractBlocks` を、取り出すブロック名を引数で受け取る形(`extractBlocks(markdown, blockNames)`)にして公開し、`loadComplexityRegistry` から再利用する。`loadRegistry` は従来どおり `REGISTRY_BLOCKS` を渡す。`REGISTRY_BLOCKS`、`REPORTABLE_RULE_IDS`、既存フィクスチャは変えない。ブロック抽出を 2 か所に複製すると、正本の `json registry:<name>` の解釈がズレるため、共通化する。
代替は `REGISTRY_BLOCKS` / `REPORTABLE_RULE_IDS` への追加だが、その場合 `checkArchitectureConventions` を通すために約 30 個の既存フィクスチャ正本へ `registry:complexity` と `ARCH-COMPLEXITY` の節を足す必要があり、範囲外の書き換えになる。

### Decision 2: 計測は導入済み Biome の専用設定で行う

`packages/spirits/test/architecture/biome-complexity.json` を置き、`linter.rules.recommended: false`、`formatter.enabled: false`、`complexity.noExcessiveCognitiveComplexity: { level: "warn", options: { maxAllowedComplexity: 15 } }` だけを有効にする。level を `"warn"` にするのは、Biome 2.3.5 が `"error"` のとき診断が 1 件でも終了コード 1 を返し、対象が無いときや構文エラーのときと区別できないためである。`"warn"` なら計測できたときは終了コード 0、できなかったときは 1 になる。増加を失敗にするのは正本の値との比較であり、Biome の level ではない。`files.includes` は `["**/*.ts"]` とし、対象の絞り込みは CLI に渡す明示パス `packages/spirits/src` で行う(Biome は `files.includes` を設定ファイルのディレクトリ基準で解釈するため、設定側でリポジトリ相対のパスは書かない)。リポジトリルートを cwd にして `bunx biome lint --config-path=<専用設定の絶対パス> --max-diagnostics=none --colors=off packages/spirits/src` を実行する。`--config-path` は既定の設定探索を止めるため、ルートの `biome.json` は読まれない。
実測: Biome 2.3.5、commit `eb83845c1`、対象 130 ファイルで 59 warnings、最大 54、終了コード 0。
制約:
- `--config-path` には絶対パスを渡す。リポジトリルートから相対パスで渡すと `Found a nested root configuration` で終了コード 1 になり、計測できない。
- `--max-diagnostics=none` を付ける。既定では 20 件で打ち切られる。
- `--reporter` は付けず、既定の出力を使う。診断は stderr、集計は stdout に出る。
代替は (a) TypeScript AST で認知的複雑度を自前計算する、(b) ルート設定に `--only` を付けて実行する。(a) は Biome の採点規則とズレてしきい値 15・59 件・最大 54 の再現性が失われ、(b) は設定変更なしでもほかの規則やフォーマッタの干渉を避けられない。

### Decision 3: 診断は既定 reporter の stderr から場所と値を取る

Biome の既定 (plain) reporter は診断を stderr、要約を stdout に出す(`--reporter` は付けない)。stderr の `<path>:<行>:<列> lint/complexity/noExcessiveCognitiveComplexity` と直後の `Excessive complexity of <N> detected (max: 15).` を対応づけ、各関数の `path:line:col` と複雑度 `N` を得る。カテゴリが `noExcessiveCognitiveComplexity` 以外の行、または `(max: <T>)` が `registry:complexity.threshold` と異なる行があれば、計測の前提が崩れたとして失敗する。終了コードが 0 以外、または想定した形で診断を読めない場合も計測の失敗として失敗し、0 件と数えて「正本の値を下げる」と報告してはならない。
代替は `--reporter=json` だが、`location.span` が UTF-8 バイト位置で、日本語コメントを含む対象ファイルでは JSON 側の `sourceCode` からの行:列変換に追加処理が必要になる。

### Decision 4: 3 値の比較と報告の形

`json registry:complexity` は `{ "threshold": 15, "count": 59, "max": 54 }` の形とし、threshold は正の整数、count と max は非負整数であることを検証する。ブロックが無い、JSON として読めない、または 3 値の型が不正なときは、実測値と照合せず正本の形式の誤りとして失敗する。max は 15 を超える関数内の最大値で、該当が 0 件なら 0 とする。count と max がともに正本と一致するときだけ通す。
- count または max が正本を超える: `ARCH-COMPLEXITY`、正本の値と現在の値、および 15 を超える全関数の `path:line:col (complexity N)` を 1 つの失敗メッセージに出す。
- count または max が正本を下回る: `ARCH-DUP` と同じく、正本の該当値を現在の値へ下げるよう報告して失敗する。

代替は件数だけの比較だが、件数が変わらず 1 関数の複雑度だけが跳ね上がる増加を取りこぼす。

### Decision 5: 入口と `bun test` への組み込み

`packages/spirits/test/architecture/complexity.ts` に `checkComplexityRatchet(repoRoot, registryPath)` を置き、`packages/spirits/test/complexity-ratchet.test.ts` が実リポジトリに対して呼ぶ。`cd packages/spirits && bun test` に含まれるため、apply の全件テストと deep verify の B-1(全件テスト実行)が同じ検査結果を使う。deep verify は `must` 強度の規約について別コマンドを探すが、`ARCH-COMPLEXITY` は SHALL で全件テストに含まれるため、スキル本文・手順の変更は不要である。
代替は `checkArchitectureConventions` への組み込み、または `bun test` の外への単独スクリプト化。前者は Decision 1 のとおり既存フィクスチャ更新を強制し、後者は deep verify の全件テストに結果が乗らない。

### Decision 6: フィクスチャは違反あり・違反なしの 2 つだけ

既存の除外済みディレクトリ `packages/spirits/test/fixtures/architecture/` 配下に `complexity-above/` と `complexity-clean/` を 1 つずつ足す。各フィクスチャは `packages/spirits/src/` と同じ相対パスで対象ファイルを置き、前者には 15 を超える関数を 1 つ、後者には 15 以下の関数だけを含む。この場所はルートと `packages/spirits` の両 `tsconfig.json` の `exclude`、ルート `biome.json` の対象外、および実リポジトリ走査の除外に既に含まれているため、設定ファイルを変えずに済む。既存フィクスチャの正本(.md)には触れない。
テスト内で正本と同じ形式の一時レジストリを組み立て、超過(件数は期待 0/39、最大値は期待 1/38)、下回(期待 99/99)、一致の 3 場合を同じ 2 フィクスチャで検証する(違反ありフィクスチャの実測は 1 件・最大 39)。
代替は `test/fixtures/complexity/` のような新ディレクトリを作る方法だが、両 tsconfig の `exclude` と実リポジトリ走査の除外を追加する必要が生じる。ケースごとに別フィクスチャを置く方法は依頼の「1 つずつ」に反する。

## 撤回条件

- Decision 1・5: 正本の値の引き上げばかりが続き、複雑な関数の見直しにつながらないときは、規約、検査、専用設定をまとめて外す。
- Decision 2・3: Biome の利用をやめるとき、または更新で同じ計測ができなくなったときに外す。

## Risks / Trade-offs

- [Risk] Biome の版更新で診断カテゴリや文言が変わり、計測が黙って壊れる → Mitigation: カテゴリと `(max: 15)` を厳密に照合し、想定外の出力は失敗として報告する。依存は 2.3.5 に固定し、更新は別変更で扱う。
- [Risk] 専用設定の対象 glob が広すぎて `packages/spirits/src` 以外を計測する → Mitigation: CLI へ渡す対象パスを `packages/spirits/src`(リポジトリルートを cwd)に固定し、診断のパスがその配下であることを検査側で確かめる。
- [Risk] 正本の値を上げる例外が機械的に検証されないため、根拠なく緩められる → Mitigation: 「1 回直しても収まらず、その理由を change の `design.md` に書いた場合に限る」を正本の「例外」に明記し、値を上げる change のレビューで確認する。検査が設計書を読むことはしない(範囲外)。
- [Risk] 実装時の作業ツリーに別セッションの未コミット変更があると実測値が 59/54 からずれ、正本の値が実測と合わなくなる → Mitigation: 実装時に計測し直し、その実測値を `registry:complexity` に書く。差分 spec の 59/54 は 2026-12-27 の main の例として扱う。

## Migration Plan

初回導入のみ。実装時に実測した件数と最大値を `registry:complexity` へ書き、既存の 59 件は書き直さない。値を下げるときはその change で正本を更新し、上げるときは正本の「例外」を満たす根拠をその change の `design.md` に書く。ロールバックは、追加した検査・設定・正本の節を元に戻すだけである。
