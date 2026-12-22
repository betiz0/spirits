## Deep Verification Report: run-launcher-on-bundled-bun

- Verification target: 58b10bdf98f61d7603444ba1aefca61440f2e54c..58b10bdf98f61d7603444ba1aefca61440f2e54c (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh`、`sh scripts/install.test.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、`sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate run-launcher-on-bundled-bun --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/run-launcher-on-bundled-bun/d-verify6.md`)

### Verdict
FAIL

C-3 の前回の再現例は解消したが、旧形式と確定できない保存記録から取得に進む問題が残る。GNU grep はバイナリ入力で NUL を区切りとして扱い、記録の一部だけで行全体の一致が成立する。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2586 / failure 0（169 ファイル、11530 assertions）。clean-env 全成功、installer 165 / 0、tmux-verify 185 / 0。check、dotenv、実更新は exit 0 |
| convention check | success 9 / failure 0（規約単体 7 pass） |
| unverified | None |
| requirements | as intended 21 / of 22（Bootstrap 取得条件を除く） |
| scenarios | behaviour confirmed 108 / of 108, tests substantive 79 / of 108（前回の明記例の集計を継承。C-3 は D2 の取得条件） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 7 (with Decision 7 / without 0), price unrealized 2 |
| duplication | new duplication 3（配信、拒否文、manifest 解決。前回から追加なし） |
| tasks | completed 16 / of 16（チェック数。3.2、6.1 の取得条件に C-3 が残る） |

`main` の merge-base と HEAD は同じ。spec-driven の全成果物は done。前回も同じ HEAD の未コミット検証で前回ツリーを復元できないため、前回の対象・指摘箇所を再検証候補とし、その他の結論を継承した。シナリオ内訳は binary-distribution 49、host-upgrade 11、managed-pi 32、self-update 16。過去ログでのテスト代替なし。隔離 HOME で実行し、入口と helper の sidecar が一致。旧版 SHA256 は `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4`。0.9.14 からの更新、無 set の既定・隔離起動とも成功。Pi 1.10.0、Bun 1.5.0。規約正本は base と同一で、ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の緩和なし。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | シェルと一時 JS | boundary | `scripts/build-binaries.ts:590` | D1 | ARCH-PI-BOUNDARY | W-1 |
| N-2 | JS 前の runtime・引数判定 | boundary | `scripts/build-binaries.ts:323` | D2、D6 | None | C-3、W-4 |
| N-3 | helper 入口と引数型 | boundary / abstract type | `packages/spirits/bin/bootstrap-helper.ts:19` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | Bootstrap 準備・repair | boundary | `packages/spirits/src/managed-pi/bootstrap.ts:28` | D3、D4 | ARCH-LAYER | W-5 |
| N-5 | 共通準備 | boundary | `packages/spirits/src/managed-pi/prepare.ts:24` | D3 | ARCH-DUP | W-2 |
| N-6 | installed 入口と context | boundary / abstract type | `packages/spirits/bin/installed-spirits.ts:9` | D5 | ARCH-PI-BOUNDARY | None |
| N-7 | build から host・install・guards への参照 | boundary | `scripts/build-binaries.ts:45` | D2、D7、D8 | ARCH-SRC-DEV | None |

### Findings

#### CRITICAL
- **[C-3] 未解消：NUL で区切られた不正な installed.json を旧形式と認定する**
  - Location: `scripts/build-binaries.ts:365-378,430,572-575`、`packages/spirits/src/managed-pi/verify.ts:137-145`、`openspec/changes/run-launcher-on-bundled-bun/design.md:48-54`
  - Evidence: 生成済み `dist/spirits-linux-x64` の正規表現を抽出し、入口と同じ `tr '\t\r\n' '   '` の出力を GNU grep 3.12 の `grep -Eq` にパイプした。schemaVersion=1、setId=`pi-npm-1.10.0`、piExecutableSha256、extensionSha256、overlaySha256 を順に `a` 64 字とした旧記録を用いた。1 とコンマの間の 0x00〜0x20 で通ったのは 09、0A、0D、20 のみ。前回の 0B、0C は拒否。一方、記録末尾に 0x00、末尾に 0x00 と `x`、先頭に `x` と 0x00 を付けた各入力を JSON.parse は拒否したが、tr と grep は全て exit 0。入口では `old` で return し、改変 Bun の検査を飛ばして通常起動でも `spirits_bootstrap prepare` が sidecar 取得に進む。取得分岐はコード追跡で確認した。比較実験で `grep -aEq` はこの3件を全て拒否し、正規旧2形状は受理、現行形は不一致だった。
  - Unmet condition: 同一 id の通常起動で runtime 実測より先に取得に進むには、保存記録の一部でなく全体が確定した旧形式でなければならない。
  - Fix target: Implementation
  - Recommendation: 現在の空白正規化を維持し、旧形式照合を `LC_ALL=C grep -aEq` にして入力全体を単一のテキスト行としてバイト単位で照合する。不一致は既存の実測分岐へ流す。上記 NUL 入力と改変 Bun で取得ゼロ、正規旧2形状で移行可能と確認する（規則2、D2）。

#### WARNING
- **[W-1] 未解消：初回の出力・stdin・シグナル終了後の掃除の検査不足**
  - Location: `scripts/self-update-smoke.sh:315-332`、`scripts/build-binaries.ts:558-561,593-595`
  - Evidence: 初回の終了成功と別呼出しの版を確認するが、初回出力の Pi 版、stdin、シグナル時の残留を照合していない。
  - Fix target: Implementation
  - Recommendation: 既存 smoke で初回出力の Pi 版、stdin、終了値、シグナル終了後の一時ディレクトリを照合する（規則2）。
- **[W-2] 未解消：共通準備で選択されないオプション**
  - Location: `packages/spirits/src/managed-pi/prepare.ts:35,80`、`packages/spirits/src/managed-pi/bootstrap.ts:94`、`packages/spirits/src/managed-pi/default-route.ts:189`
  - Evidence: 両呼出元とも `installMissing: true` 固定。
  - Fix target: Implementation
  - Recommendation: `installMissing` を除き `canInstall` で取得可否を決める（規則4）。
- **[W-4] 未解消：配信・版情報と拒否文が重複**
  - Location: `.github/workflows/spirits-ci.yml:115-126`、`.github/workflows/spirits-release.yml:96-107,156,175`、`scripts/build-binaries.ts:509`、`packages/spirits/src/update/guards.ts:56`
  - Evidence: 配信手順が二重でノートにはビルド機の Bun 版を使用。入口の拒否文は JS 側の変更が反映されない。
  - Fix target: Implementation
  - Recommendation: 隔離版確認を共用してその版をノートにも使い、拒否文は既存 formatter から生成する（規則4）。
- **[W-5] 未解消：明示導入時の manifest 選択の重複**
  - Location: `packages/spirits/src/managed-pi/bootstrap.ts:45-60`、`packages/spirits/src/managed-pi/command.ts:68-85`
  - Evidence: override 判定、タグ選択、取得・解析、基準 URL 算出が別々で、CLI 側の変更が helper に伝わらない。
  - Fix target: Implementation
  - Recommendation: 明示導入の取得元解決に既存 `fetchManagedManifest` を使う（規則4）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: A2–A4 に生成入口・一時 JS・runtime 検査、A5 に Bootstrap・installer・更新・既定/隔離経路、A6 に版表示・配布 workflow が対応する。空白正規化は A5 の旧形式移行と破損時の保護に対応。その他は前回結論を継承。next candidate / out of scope なし。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
verify1 の指定がないため比較を省略。指定された `d-verify6.md` は前回の深い検証として使用。C-3 の空白に関する修正は確認したが、同じ判定箇所で NUL による部分一致を確認した。前回 SPEC なし。W-1、W-2、W-4、W-5 は修正対象外で未解消。

### Failure Patterns
旧形式の判別と移行処理の接続漏れ | review, apply | 旧形式を認定する前に、バイナリ入力でも保存記録全体が正規の読み取り処理で受理されることを確認する。 | C-3

### Next Steps
- FAIL: C-3 のみ apply で修正し、再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change run-launcher-on-bundled-bun
深い検証の指摘のうち下記だけを修正する。記載のない修正・リファクタリング・テスト追加をせず、intent.md は変更しない。

## Fix implementation
- [C-3] `scripts/build-binaries.ts:370-371`: 同一 id の通常起動で、保存記録全体が確定した旧形式の場合だけ実測前の取得を許す。空白正規化は維持し、旧形式照合を `LC_ALL=C grep -aEq` にして NUL を行境界とせず、不一致時は既存の実測へ流す。旧記録の末尾に NUL、末尾に NUL と x、先頭に x と NUL を付けた各入力と改変 Bun で取得ゼロ、正規旧2形状では移行可能と確認する（規則2、D2）。
## Not Fixing
- Next candidates: W-1、W-2、W-4、W-5
## When done
- `openspec validate run-launcher-on-bundled-bun --strict`、`bun run check`、`cd packages/spirits && bun test`、ルートで `bash scripts/test-clean-env.sh`、`sh scripts/install.test.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、実 0.9.14 からの `sh scripts/self-update-smoke.sh <old-bin> dist/spirits-linux-x64 <ver>` を実行し、変更ファイルと結果を項目別に報告する。
- git 操作、openspec archive、openspec sync は行わない。
~~~