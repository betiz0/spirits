## Deep Verification Report: run-launcher-on-bundled-bun

- Verification target: 58b10bdf98f61d7603444ba1aefca61440f2e54c..58b10bdf98f61d7603444ba1aefca61440f2e54c (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、ルートで `bun run check`、`bash scripts/test-clean-env.sh`、`bash scripts/test-dotenv-smoke.sh dist/spirits-linux-x64`、`sh scripts/self-update-smoke.sh /tmp/spirits-provenance-0.9.14/spirits-linux-x64 dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate run-launcher-on-bundled-bun --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/run-launcher-on-bundled-bun/d-verify9.md`、同ディレクトリの `d-verify1.md`〜`d-verify10.md` を照合)

### Verdict
PASS WITH WARNINGS

過去の CRITICAL 7 件と SPEC 2 件はすべて解消。WARNING は W-3 が解消し、W-1、W-2、W-4、W-5 が残る。悪化なし。直前の d-verify10 は C-7 の修正報告であり、変更全体に対する前回判定は d-verify9。今回、公開前の版検査で不正な接頭辞が拒否されることを再現した。archive 可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2586 / failure 0（169 ファイル、11530 assertions）。clean-env でも 2586 / 0、installer 165 / 0、tmux-verify 185 / 0。check、dotenv、実更新は exit 0 |
| convention check | success 9 / failure 0（規約単体 7 pass） |
| unverified | None |
| requirements | as intended 22 / of 22 |
| scenarios | behaviour confirmed 108 / of 108, tests substantive 79 / of 108（未変更分は前回判定を継承） |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 7 (with Decision 7 / without 0), price unrealized 2 |
| duplication | new duplication 3（配信、拒否文、manifest 解決。C-7 修正による追加なし） |
| tasks | completed 16 / of 16 |

`spec-driven` の proposal、4 delta specs、design、tasks は done。`main` の merge-base と HEAD は同一。前回も同じ HEAD の未コミット検証で、前回ツリーとの差分は分離できない。過去の指摘箇所と d-verify10 が変更を明記した `.github/workflows/spirits-release.yml` を再検証し、その他の未変更部分は機械的停止条件を除いて前回結論を継承した。シナリオ数は binary-distribution 49、host-upgrade 11、managed-pi 32、self-update 16。

隔離 HOME でテストを実行し、過去ログの代用なし。既存 dist の入口・helper・managed 資産・テーマ計8個の sidecar が一致。旧版の SHA256 は移行証跡の `478d50801e7edfd5efda0009dfe18f3468db4329315be805618aafc88b7780b4` と一致。実更新と無 set での既定・隔離起動が成功し、最終表示は `spirits 0.9.15-smoke (Bun 1.5.0)`。シェル構文検査と `git diff --check HEAD` も成功。公開ジョブは差分照合と判定式の実行で検証し、公開操作は行っていない。

規約正本は `git show HEAD:docs/architecture/convention-registry.md` と同一。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP はすべて SHALL。依存・所属・ホスト境界・解決・循環・重複を `test/architecture-conventions.test.ts` でも再実行し、検査・許可表の緩和なし。旧 `isCompiledRun` の単体検査削除は D5 の判定廃止に対応する。

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | シェルと一時 JS | boundary | `scripts/build-binaries.ts:590` | D1 | ARCH-PI-BOUNDARY | W-1 |
| N-2 | JS 前の runtime・引数判定 | boundary | `scripts/build-binaries.ts:324` | D2、D6 | None | W-4 |
| N-3 | helper 入口と引数型 | boundary / abstract type | `packages/spirits/bin/bootstrap-helper.ts:19` | D3 | ARCH-SPIRITS-LAYER | None |
| N-4 | Bootstrap 準備・repair | boundary | `packages/spirits/src/managed-pi/bootstrap.ts:28` | D3、D4 | ARCH-LAYER | W-5 |
| N-5 | 共通準備 | boundary | `packages/spirits/src/managed-pi/prepare.ts:24` | D3 | ARCH-DUP | W-2 |
| N-6 | installed 入口と context | boundary / abstract type | `packages/spirits/bin/installed-spirits.ts:9` | D5 | ARCH-PI-BOUNDARY | None |
| N-7 | build から host・install・guards への参照 | boundary | `scripts/build-binaries.ts:45` | D2、D7、D8 | ARCH-SRC-DEV | None |

### Findings

#### CRITICAL
None

#### WARNING
- **[W-1] 未解消：初回起動先、stdin、シグナル終了時の検査不足**
  - Location: `scripts/self-update-smoke.sh:315-332`、`scripts/test-dotenv-smoke.sh:141-152`、`scripts/build-binaries.ts:554-561,589-595`
  - Evidence: 初回の終了成功、一式の状態、別呼出しの版は確認するが、初回出力自体が Pi の版であること、stdin の到達、シグナル終了後の残留を判別しない。今回の成功もこの検査不足を解消しない。
  - Fix target: Implementation
  - Recommendation: 既存 smoke 内で初回出力の Pi 版、stdin、終了値、シグナル終了後の一時ディレクトリ不在を照合する（規則2）。
- **[W-2] 未解消：共通準備の使い分けのない選択肢**
  - Location: `packages/spirits/src/managed-pi/prepare.ts:35,80`、`packages/spirits/src/managed-pi/bootstrap.ts:94`、`packages/spirits/src/managed-pi/default-route.ts:189`
  - Evidence: 両呼出元とも `installMissing: true` 固定で、取得可否は `canInstall` だけで決まる。
  - Fix target: Implementation
  - Recommendation: `installMissing` と両指定を外し、`canInstall` で判定する（規則4）。
- **[W-4] 未解消：配信・版情報と更新拒否文の重複**
  - Location: `.github/workflows/spirits-ci.yml:115-146`、`.github/workflows/spirits-release.yml:96-127,155,175`、`scripts/build-binaries.ts:502-515`、`packages/spirits/src/update/guards.ts:53`
  - Evidence: C-7 の行頭照合は直ったが、ローカル配信手順は二重で、公開ノートは一式ではなくビルド機の `bun --version` を読む。両者は現在ともに 1.5.0。JS の拒否文だけを変えても入口には反映されない。
  - Fix target: Implementation
  - Recommendation: 隔離版確認を共用し、そこで得た Bun 版をノートに使い、拒否文は既存 formatter から生成する（規則4）。
- **[W-5] 未解消：明示導入時の manifest 選択の重複**
  - Location: `packages/spirits/src/managed-pi/bootstrap.ts:45-60`、`packages/spirits/src/managed-pi/command.ts:68-85`
  - Evidence: override の空値判定、タグ選択、取得・解析、基準 URL 算出が二重で、CLI のミラー解決だけを変更すると helper に旧規則が残る。
  - Fix target: Implementation
  - Recommendation: 明示導入の取得元解決に既存 `fetchManagedManifest` を使う（規則4）。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 手順書の検証用入口の実測値と現物が不一致のまま** (reference: WARNING / reason: Out of reverification scope)
  - Location: `docs/spirits-host-upgrade.md:704`
  - Reason: 記録は 115,299 バイト・`bb1b97e5…`、今回の同じ検証版は 114,423 バイト・`02de044bc4debbe99cfa666f1a628da0c57a48e37350aac469e1870c8bae997e`。d-verify9 から同じ差が残り、d-verify10 の修正は公開 workflow のみ。次の実測記録更新時に同一ビルドのサイズと SHA256 を一緒に転記する（規則2）。

### Unverified Items
None

### Intent Comparison
- traceable: A2–A4 にシェル入口、JS、runtime 検査と環境隔離、A5 に Bootstrap、installer、自己更新、既定・隔離起動、A6 に版表示と公開ゲートが対応。C-7 の修正は A6 と D8 の公開前検査の復元。新規依存、ホスト版変更、対応環境拡大なし。next candidate / out of scope なし。
- Lines: 23 / 60、超過なし。

### Comparison with verify1
verify1 のパス指定がないため省略。以下は指定された d-verify 履歴との比較。d-verify1・3・6・7・9 は深い検証、2・4・5・8・10 は修正経過または修正結果として扱い、修正報告の PASS を全体判定には使っていない。

- **C-7 解消（d-verify9 → 10）**。`.github/workflows/spirits-release.yml:123-127` の先頭行に対する Bash 式をそのまま実行。`spirits 0.9.15-smoke (Bun 1.5.0)` は exit 0、`not-` 接頭辞、版のドットを `x` に置換、閉じ括弧の後への ` extra` 追加はそれぞれ exit 1。base の行頭条件が復元され、Bun 表示も照合される。
- **C-1 解消維持**。`scripts/install.sh:349-358` → `packages/spirits/bin/bootstrap-helper.ts:45-57` → `packages/spirits/src/managed-pi/bootstrap.ts:45-85` は指定版 manifest と `--install-current` で同一 id でも再導入・検証する。通常準備とは別で、旧拡張の残留を防ぐ。
- **C-2 解消維持**。`scripts/build-binaries.ts:524-552` で拒否形、offline、platform、配置先の検査が取得より先。無 set・書込不可の要求ゼロを含む dotenv smoke が成功。
- **C-3 解消維持**。d-verify1・3・6・7 の不完全記録、エスケープキー、JSON 外の空白、NUL の問題に対し `scripts/build-binaries.ts:324-395` はリンク先を限定し、タブ・CR・LF の正規化後に `LC_ALL=C grep -aEq` で旧形状全体だけを認定する。不明な記録では実測 runtime が正常なら JS に委ね、異常なら取得せず拒否。`scripts/test-dotenv-smoke.sh:434-533` の正常旧形状と不正入力の回帰検査が今回も成功。
- **C-4 解消維持**。`scripts/build-binaries.ts:397-465` の失敗出口に repair、rollback、状態別の導入・更新案内があり、`scripts/test-dotenv-smoke.sh:581-609` の照合・取得失敗検査が成功。
- **C-5 解消維持**。`.github/workflows/spirits-release.yml:129-144` は実 0.9.14 の sidecar 照合後、直接実行せず smoke に渡す。`scripts/self-update-smoke.sh:336-347` はコピー先に実行権限を付けてから版を確認。公開前の実更新ゲートと再更新後の経路確認が残り、実旧版で今回も成功。
- **C-6 解消維持**。`docs/spirits-host-upgrade.md:498-514,704-705` に旧形式の残存確認、入口と helper の件数・名前・サイズ・digest の手順と記録がある。後続の生成物との差は別件 X-1。
- **S-1、S-2 解消維持**。`scripts/build-binaries.ts:77` 以降に独立 tarball 指定や不要な公開 API はなく、`specs/binary-distribution/spec.md:144-145` は識別子と埋め込み版を配布メタデータに限定して許可している。
- **W-3 解消維持**。`packages/spirits/README.md:346`、`docs/architecture/fixed-value-constants.md:120-137` の初回準備と資産の説明は修正済み。W-1、W-2、W-4、W-5 は上記のとおり未解消、悪化なし。

### Failure Patterns
公開ゲートと単体 smoke の実行条件の差 | review, apply | 公開ゲートの版検査を変えるときは正しい出力だけでなく従来拒否した行頭違いの出力も実際の判定式に通す。 | C-7

### Next Steps
- PASS WITH WARNINGS: archive 可。未解消の WARNING 4 件はいずれも Implementation で、今回の修正必須項目ではない。

### Fix Instructions
修正必須項目、Documents only の WARNING、利用者判断が必要な項目はいずれもないため、apply 用の指示はなし。