## Collection Log

- 対象: `upgrade-pi-host-1-12-0`
- レビュー: Phase 1（前回レビューの指定なし）
- OpenSpec: `2.4.1`
- schemaName: `spec-driven`
- planningHome.root: `/home/betiz/projects/spirits`
- changeRoot: `openspec/changes/upgrade-pi-host-1-12-0/`
- `skip_specs`: 未設定
- `retire_capabilities`: 未設定
- `openspec/config.yaml`: rules あり
- `openspec status`: 全成果物が `done`。実装タスクは 0/21 完了。
- `openspec instructions`: proposal、specs、design、tasks の全件取得成功。
- `openspec list --json`: 他の active change なし。
- 規約正本: `docs/architecture/convention-registry.md`
- 読み取り対象:
  - change 内の `.openspec.yaml`、`intent.md`、`intent.html`、`proposal.md`、`design.md`、`tasks.md`、`specs/opsx-intent/spec.md`
  - `openspec/config.yaml`、`openspec/specs/opsx-intent/spec.md`、`openspec/specs/host-upgrade/spec.md`
  - `docs/spirits-host-upgrade.md`、規約正本、固定版の記録対象文書
  - `packages/spirits/package.json`、`bunfig.toml`、固定値・意図表示・更新判定・関連テスト
  - managed 入力生成、互換性ランナー、自己更新 smoke、clean-env の各スクリプト
  - 前回 `upgrade-pi-host-1-10-0` の実測証拠
- 存在しない現行 spec: なし。
- 既存実装の検索: `packages/spirits/src`、`packages/spirits/test`、`scripts` を対象に `observedPath`、`AT_PREFIX`、`minimumReleaseAgeExcludes`、`PINNED_PI`、`buildExtensionBundle`、`readAndCreateOverlay`、`decideUpdate`、`GUARDED_OPTIONS`、`1.10.0`、`0.9.14` を検索。
- 更新順: git の記録がないため mtime で確認。intent → proposal → specs → design・tasks（同時刻）。
- A・B、C・D、F を並列レビューし、採用する指摘の根拠を再確認した。

## validate Result

報告なし。終了コード 0。

```text
Change 'upgrade-pi-host-1-12-0' is valid
```

## Intent Comparison

- **Original Request → intent.md**: A1〜A6、変更範囲、完了条件は、依頼本文と指定された版更新手順から追跡可能。
- **intent.md → proposal.md**: 固定版更新、今回限りの門の例外、上流変更記録、`@` の扱いの変更は追跡可能。
- **範囲外**: 自己更新 smoke の移行元を手順書指定の `0.9.14` から適用時点の最新リリースへ変更することは、依頼から導けない。R-1。
- Next candidates: なし。
- Lines: **23 / 60 行**。上限以内。

48 時間の門の例外は利用者が明示した決定であり、未確認の前提として扱わない。

## Seams

None

既存のホスト依存の版更新と既存関数の修正であり、新しいモジュール境界、公開 interface、拡張点、外部依存、ホストソース変更はない。

`/tmp` の config 写しも今回限りの導入手段であり、製品に残る設定の継ぎ目ではない。

## Findings

### [R-1] Blocker | A6・C5・D2・E2

- Target: `proposal.md` Impact、`design.md` D5、`tasks.md` 6.4
- Problem: 自己更新 smoke に指定した最新リリースは、既存スクリプトが移行元として拒否するため、計画どおりでは必ず失敗する。
- Evidence:
  - D5: 「適用時点の公開済み最新リリース」
  - 6.4: 「現時点では `spirits-v0.10.6`」
  - `scripts/self-update-smoke.sh:372–374`:

    ```sh
    grep -q "spirits 0.9.14" "$WORK_DIR/old-version.out" || {
        echo "Error: the old launcher is not the real spirits-v0.9.14 migration source." >&2
        exit 1
    ```

- Compared with: `docs/spirits-host-upgrade.md:435–437,456` は `spirits-v0.9.14` を指定し、他版による代替を禁止している。`openspec/specs/host-upgrade/spec.md:224–228` も同じ移行元を指定している。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: proposal・D5・6.4 の移行元を公開済み `spirits-v0.9.14` の実コンパイル済み起動役に戻し、既存 smoke の判定は変更しない。最新リリースを移行元にする変更を残す場合は、利用者が `intent.html` で intent を改訂して再レビューする。(rule 1, 5)

### [R-2] Major | D6・E3

- Target: `tasks.md` グループ 2・3
- Problem: 意図表示の修正が終わる前に拡張 bundle を生成できるため、修正前のコードを使った実測結果が残り得る。
- Evidence: グループ 3 は「待つグループ: 1」。3.2 で bundle を生成するが、2.1 の `target.ts` の変更を待たない。
- Compared with: `scripts/build-managed-pi-inputs.ts:97,407` の bundle 入口は `packages/spirits/src/index.ts` であり、その 68 行目が `./harness/intent/target.ts` を直接 import している。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 3.2 を 2.1・2.2 の完了後に置き、グループ 3 の待ち先に 2 を加える。(rule 4)

### [R-3] Major | D6・E1

- Target: `tasks.md` グループ 5・6・7
- Problem: 手順 5 の起動役生成より先に手順 6 の互換性実測が置かれ、その成功を待たずに手順 7・8 へ進める。
- Evidence:
  - 5.1: 「手順 6」
  - 6.1: 「手順 5」
  - グループ 6: 「待つグループ: 3」
  - グループ 7: 「待つグループ: 2, 4, 6」
- Compared with: `intent.md` In and Out of Scope の「手順 1〜9 を順に実行」、`docs/spirits-host-upgrade.md` の「そこで中止し、固定値をコミットしない」。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 現行 6.1 の後に 5.1、その後に 6.2〜6.4、最後にグループ 7 を置き、移動先の番号と待つグループをその順に振り直す。(rule 4)

### [R-4] Major | D2・D6

- Target: `tasks.md` 8.1・8.2
- Problem: 他文書を更新する前に旧固定値ゼロを要求し、更新後には存在が必要な検索結果までゼロ件と指定している。
- Evidence:
  - 8.1: 「旧固定値 […] が歴史注記と fixture 以外で 0 件」
  - 8.2: 「8.1 の検索コマンドが全対象文書で 0 件」
- Compared with: `docs/spirits-host-upgrade.md:519–529` では、検索対象に 8.2 の文書が含まれ、3 件目の検索は各文書 **1 件以上**が合格。2 件目の `1.5.0` についても今回据え置く Bun の固定版が実際に存在する (`packages/spirits/src/constants.ts:966`)。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 文書横断の検索確認を 8.2 の更新後に移し、旧 Pi 固定値の残存ゼロ、据え置く Bun 固定値と歴史・fixture の区別、npm 関連語の各文書 1 件以上を検索別に明記する。(rule 1, 4)

### [R-5] Major | D3・D4

- Target: `tasks.md` 3.2・8.1
- Problem: 新しい tarball の digest は検証するが、手順 4 が要求する直前リリースの manifest との比較が検証条件にない。
- Evidence: absent (searched: `tasks.md` 全文の「直前」「旧値」「manifest」「digest」)。3.2 は新しい tarball と今回生成した manifest の一致を確認する。
- Compared with: `docs/spirits-host-upgrade.md` 手順 4 は「直前のリリースの manifest に記録された同値」を取得し、変更の有無を実測記録に並べるよう要求している。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 3.2 で直前リリースの Pi・Bun 両 tarball の SHA256 と今回値を比較し、8.1 にその差分を記録する。(rule 1)

### [R-6] Major | C3・D4

- Target: `design.md` Risks / Trade-offs、`tasks.md` 冒頭・1.3
- Problem: 型検査失敗時の復帰は規定されているが、その後の組み立て・互換性実測・対話検証などで失敗した場合に固定値を戻す手順がタスクに反映されていない。
- Evidence: 1.3 は「`packages/spirits/package.json` と `bun.lock` を同じ基点 […] へ対で戻した」とする。手順 4〜9 の失敗に対応する復帰条件は absent (searched: `tasks.md` 全文の「戻す」「戻した」「中止」「失敗」)。
- Compared with: `docs/spirits-host-upgrade.md`「失敗時の中止」は「2〜9 のいずれかで失敗したら、`packages/spirits/package.json` と `PINNED_PI` の変更を戻す」としている。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 手順 2〜9 の共通失敗条件として、そこで中止し、今回変更した package.json・bun.lock・PINNED_PI を同じ基点に戻すことを design と tasks に明記する。無関係な差分には触れない。(rule 1)

### [R-7] Minor | A5

- Target: `proposal.md` Impact「固定値・配布物への影響」
- Problem: overlay と manifest 自体のサイズ実測まで約束しているが、手順書とタスクの記録対象に含まれていない。
- Evidence: 「overlay […]、拡張 bundle、起動役 […]、Bootstrap […]、manifest の SHA256 とサイズ」
- Compared with: `tasks.md` 3.2・6.1 と `docs/spirits-host-upgrade.md` の実測表では、overlay は版と SHA256、manifest は記録値の一致を確認する。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: proposal の実測対象を既存手順の資産別の記録項目に合わせ、overlay と manifest 自体のサイズ測定を約束しない。(rule 1, 4)

### [R-8] Minor | B5

- Target: `specs/opsx-intent/spec.md`「ホームの短縮形だけを展開する」
- Problem: `~` 単体と `~rin/intent.md` の違いが要件本文にはあるが、境界を示すシナリオにはない。
- Evidence: シナリオの入力は `~/openspec/changes/add-one/intent.md` と `a@b/intent.md` のみ。
- Compared with: `tasks.md` 2.2 と `packages/spirits/test/harness-intent-transcript.test.ts:894–898` は両方の境界を扱っている。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: 既存のホーム短縮形シナリオに `~` 単体の展開と `~rin/intent.md` の不変を加える。テスト件数は増やさない。(rule 4)

### [R-9] Minor | C5

- Target: `design.md` Context・D3
- Problem: 対象版の file tools の挙動について、依頼で与えられた前提と公式 artifact での確認済み事実が区別されていない。
- Evidence: Context は「host の file tools は先頭の `@` をパスの一部として扱うようになった」と断定する一方、D3 は「対象版の公式 artifact で実測して前提を確かめる」としている。
- Compared with: `openspec/config.yaml` の design 規則は、対象版の公式 artifact または公式モードで確認していないホスト挙動を未解決事項に残すよう求めている。
- Confidence: confirmed
- Ruling: mechanical
- Fix direction: `@` 保持を A6 由来の前提と明記し、対象版での実測確認を 2.2 で確定する未確認事項として区別する。(rule 2)

## Findings Not Counted

なし。

## User Decisions

None

対象版、門の例外、`@` の扱いは既決である。自己更新 smoke の移行元も指定された手順書と既存スクリプトから決定できる。

## Viewpoint Check

問題なし:

- A1、A2、A3、A4
- B1、B2、B3、B4、B6、B7、B8、B9、B10、B11、B12、B13
- C1、C2、C4
- D1、D5、D7
- F1、F2、F3、F4、F5、F6

`opsx-intent` の ADDED 要件名は現行要件と重複せず、他 change との競合もない。archive 時の要件消失・衝突は検出しなかった。

## Summary

| 項目 | 結果 |
|---|---|
| Blocker | 1 件（R-1） |
| Major | 5 件（R-2〜R-6） |
| Minor | 3 件（R-7〜R-9） |
| Findings Not Counted | 0 件 |
| needs decision | なし |
| Seams | 0 件 |
| validate --strict | PASS |
| **Implementation start** | **NO** |

**開始を止める理由は R-1。** 最新リリースの起動役を渡す計画と、`0.9.14` 以外を拒否する smoke の実装が両立しない。

未確認事項:

- `minimumReleaseAgeExcludes` の実 install での適用結果。
- 公式 `1.12.0` artifact における file tools の挙動、型差分、digest、互換性実測結果。
- 公開済み `0.9.14` 資産の取得可否。

いずれも今回の読み取り専用レビューでは実行していない。

## Fix Instructions

```text
/opsx-update upgrade-pi-host-1-12-0
レビュー指摘のうち以下だけを change の成果物へ反映する。記載のない変更は行わない。intent.md は変更しない。

## Fix artifacts
- [R-1] proposal.md Impact、design.md D5、tasks.md 6.4: 最新リリースを移行元にすると既存 smoke が拒否する。公開済み spirits-v0.9.14 の実コンパイル済み起動役を移行元に戻す。既存 smoke の判定は変更しない。(rule 1, 5)
- [R-2] tasks.md グループ 2・3: 修正前の bundle が生成され得る。3.2 を 2.1・2.2 の完了後に置き、グループ 3 の待ち先に 2 を加える。(rule 4)
- [R-3] tasks.md グループ 5・6・7: 手順 5〜8 の順序が保証されていない。現行 6.1 → 5.1 → 6.2〜6.4 → グループ 7 の順に並べ、番号と待つグループを振り直す。(rule 4)
- [R-4] tasks.md 8.1・8.2: 文書更新前に横断検索を要求し、存在が必要な検索までゼロ件としている。横断検索を全対象文書の更新後に移し、旧 Pi 固定値の残存ゼロ、据え置く Bun 固定値と歴史・fixture の区別、npm 関連語の各文書 1 件以上を検索別に明記する。(rule 1, 4)
- [R-5] tasks.md 3.2・8.1: 直前リリースの manifest との digest 比較が欠落している。Pi・Bun 両 tarball の SHA256 を直前値と比較し、差分を実測記録に残す。(rule 1)
- [R-6] design.md Risks / Trade-offs、tasks.md: 手順 2〜9 の共通失敗条件として、そこで中止し、今回変更した package.json・bun.lock・PINNED_PI を同じ基点に戻すことを明記する。無関係な差分には触れない。(rule 1)
- [R-7] proposal.md Impact: 実測対象を既存手順の資産別記録項目に合わせ、overlay と manifest 自体のサイズ測定を約束しない。(rule 1, 4)
- [R-8] specs/opsx-intent/spec.md: 既存のホーム短縮形シナリオに ~ 単体の展開と ~rin/intent.md の不変を追加する。テスト件数は増やさない。(rule 4)
- [R-9] design.md Context・D3: @ 保持を A6 由来の前提と明記し、公式 artifact による確認を 2.2 で確定する未確認事項として区別する。(rule 2)

## When done
- 範囲の基準は intent.md とする。基準から導けない変更は追加せず、次の候補として報告する。
- openspec validate upgrade-pi-host-1-12-0 --strict を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は行わない。
```