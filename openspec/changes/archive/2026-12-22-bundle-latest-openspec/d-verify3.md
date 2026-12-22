## Deep Verification Report: bundle-latest-openspec

- Verification target: 46edfc79b3a28ade1453cff87c0f68277d2051e3..46edfc79b3a28ade1453cff87c0f68277d2051e3 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.NGqaP5bGLR bash scripts/test-clean-env.sh check test install tmux-verify`、`HOME=/tmp/tmp.NGqaP5bGLR bash scripts/test-clean-env.sh -- sh scripts/self-update-smoke.sh /tmp/old-0914/spirits dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate bundle-latest-openspec --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/bundle-latest-openspec/d-verify1.md`)

### Verdict
FAIL

前回の CRITICAL 4 件中 3 件と文書の W-4 は解消。C-1 は ` backup` の再現例だけなら直ったが、別名の digest を採用する経路が残る。W-1～W-3 は前回の修正対象外で未解消。前回の SPEC はなし。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2614 / failure 0（Bun）、install 171/0、tmux-verify 185/0、移行 smoke 1/0、`bun run check` 終了 0 |
| convention check | success 9 / failure 0（SHALL、全 suite 内の実リポジトリ等の検査 7 件成功） |
| unverified | None |
| requirements | as intended 6 / of 8（ほか REMOVED 1 件） |
| scenarios | behaviour confirmed 34 / of 36, tests substantive 30 / of 36 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 5 (with Decision 5 / without 0), price unrealized 0 |
| duplication | new duplication 2（配置先条件、help 標識。前回から増加なし） |
| tasks | completed 9 / of 9 |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | GitHubRepository と配布元 | abstract type | `packages/spirits/src/constants.ts:52` | D2・D5 | ARCH-SPIRITS-LAYER | None |
| N-2 | 配布元・タグ・年齢・時計を受ける resolver | extension point | `packages/spirits/src/update/release.ts:39` | D2 | ARCH-LAYER | None |
| N-3 | 配置から既存 resolver への依存 | boundary | `packages/spirits/src/update/openspec-artifact.ts:39` | D2 | ARCH-CYCLE | None |
| N-4 | OpenSpec Releases API と同一 release の SHA256SUMS | external dependency | `packages/spirits/src/update/openspec-artifact.ts:189` | D2・D3 | None | C-1 |
| N-5 | 複数 entry から対象を選ぶ取得処理と入力型 | boundary | `packages/spirits/src/update/download.ts:76` | D3 | ARCH-DUP | C-1 |

前回と同じく 2 配布元で resolver を共用し、ダウンロードのストリーム検証も共用。今回の上限指定は既存の update 層を再利用する。新しい層・パッケージ・host 差分なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の所属、依存、公開面、解決、循環、重複検査に違反なし。規約本文は base と一致。

### Findings

#### CRITICAL
- **[C-1] 未解消：SHA256SUMS のファイル名の一部を区切りとして捨てる**
  - Location: `packages/spirits/src/update/download.ts:54,65-71,96-104`、`openspec/changes/bundle-latest-openspec/specs/binary-distribution/spec.md:34-36,124-126`
  - Evidence: 現行コードを新しいプロセスに読み込み、`n = openspec-linux-x64.tar.gz` として実関数を検査した。64 桁の a に `"  n backup"` を続けた行は正しく無視する。一方、`"  n "`（末尾空白）、`"   n"`（名前の先頭空白）、`"  *n"`（テキストモードで名前の先頭が `*`）は単独でも a を返し、CRLF の後に正しい b の行を置いても a を返した。`line.trim()` と `\s+\*?` が名前の一部を消す。実際に `downloadChecksummedArtifact` に末尾空白の行だけを返すとリストの次に archive も要求した。` backup` ではリストだけで欠落エラーになった。該当 entry が無いのに別名の digest で検証に進む点は前回と同じ。
  - Unmet condition: sha256sum の区切りとモード欄を除いたファイル名を、前後の空白や名前の一部の `*` を含めて保持していない。
  - Fix target: Implementation
  - Recommendation: 行末の改行だけを除き、64 桁の digest に続く空白 1 個とモード欄 1 文字（空白または `*`）だけを消費し、残りを加工せず対象名と照合する。別名を飛ばし、該当なしなら archive 要求前に失敗させる（規則 1）。

解消を確認した前回の CRITICAL：

- **[C-2] 解消**。`packages/spirits/src/update/openspec-artifact.ts:85-99` は `lstat` で未配置の ENOENT だけを許可し、通常ファイルは `access(..., fsConstants.X_OK)` の成功を要求する。非 root 所有者の 0641 は他人の実行ビットだけでは通らない。`scripts/install.sh:269-275` の `-x` と一致し、手動配置には適用しない。
- **[C-3] 解消**。`packages/spirits/bin/bootstrap.ts:191-198` の自動取得が `resolveIdleTimeoutMs(options.env)` を渡す。`packages/spirits/src/update/openspec-artifact.ts:177,189-207` から API、リスト、archive の全要求へ伝播する。手動は既定値のままで、自動失敗は警告のみ。
- **[C-4] 解消**。`packages/spirits/test/openspec-artifact.test.ts:168-171,364-387` は既存 CLI を 0755 で作り、staging 作成後に親を 0555 にし、実配置の EACCES と内容保持を検査して finally で権限を戻す。非 root（uid 1000）で `a failed rename over an existing executable CLI keeps that file` が成功。従来のディレクトリ宛ての検査も残る。

#### WARNING
- **[W-1] 未解消：最新版で本体配置を省略した installer の取得成功結果が未検査**
  - Location: `scripts/install.test.sh:957-971`、`scripts/install.sh:408-412`
  - Evidence: 既設 HOME で VERSION を省いたケースが注入するのは失敗だけ。実装は同じ自動取得関数を呼ぶ。
  - Fix target: Implementation
  - Recommendation: 同版の既設 HOME で VERSION 未指定かつ取得成功時に、本体不変と CLI 配置を同時に確認する（規則 2）。
- **[W-2] 未解消：失敗後の起動検査が CLI 選択と他機能の利用まで届かない**
  - Location: `packages/spirits/test/managed-pi-bootstrap.test.ts:512-528,645-689`
  - Evidence: 起動成功フラグ、要求、既存内容は検査するが、PATH は `/bin` で spawn を代替し、拡張の CLI 検出と他機能登録を観察しない。
  - Fix target: Implementation
  - Recommendation: 失敗後の HOME で拡張を fake host に登録し、PATH 上の有効 CLI の有無による供給差と他機能の登録維持を確認する（規則 2）。
- **[W-3] 未解消：静的非依存の検査範囲が限定される**
  - Location: `openspec/changes/bundle-latest-openspec/specs/binary-distribution/spec.md:48-54`、`packages/spirits/bin/bootstrap.ts:12-36`、`scripts/install.sh:269`
  - Evidence: 実装に禁止参照はないが、層間 import の検査だけではシェルのコマンドや JS 内の登録済みツール名の直接参照を検出しない。
  - Fix target: Implementation
  - Recommendation: 既存の起動役契約検査で JS エントリと installer の禁止参照も対象にする（規則 2）。

**[W-4] 解消**。`docs/spirits-design.md:148` は installer は配置した起動役、自己更新は実行中の起動役と明記し、旧版からの初回と次回を区別した。移行 smoke でも初回 0 要求・既存保持、次回 fixture 版への置換を確認した。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 適格な release が 2 ページ目以降だけにある場合** (reference: WARNING / reason: Rare composition)
  - Location: `packages/spirits/src/update/release.ts:24-25,171-185`
  - Reason: 前回と同じく先頭 100 件すべてが非対象の場合に限る。通常利用と指定シナリオにないため、必要になった時点で適格な先頭を得るまで次ページを読む対応を別途扱う（規則 5）。

### Unverified Items
None

### Intent Comparison
no intent.md

前回も同じ HEAD の未コミット変更で、前回時点だけの差分は復元できない。前回の対象と指摘箇所を候補にし、変更のない範囲は前回の結論を継承した。proposal の Why / What Changes に対し、定数と release・run・managed の URL は D2・D5、取得検証は D3、起動役と installer は D1・D4、実行検査は 1.1・1.2・2.1・2.2、設計・README・Purpose は 1.3・2.3・2.4 に対応。旧同意検査の変更は BREAKING に対応し、検査の緩和・規約例外の追加なし。

挙動／実質検査／総数は binary-distribution 23/22/25（C-1 の欠落・該当 entry 選択、W-1・W-3 の検査不足）、self-update 8/7/8（W-2）、openspec-integration 3/1/3（W-2）。前回から C-2 の保護 2 件と C-4 の検査 1 件を加算した。年齢境界、draft・prerelease 除外、メジャー更新、適格版なし、リンク拒否、通常起動と本体失敗時の抑止、starter 不在時の扱いの結論は維持。移行 smoke は旧版 0.9.14 から既存 dist の 0.9.15-smoke へ実行し、Pi 1.10.0・Bun 1.5.0 の起動を確認。過去のテストログは使用していない。

### Comparison with verify1
軽量検証レポートの指定がないため省略。指定された `d-verify1.md` は前回の深い検証として比較した。

### Failure Patterns
ファイル名全体の照合漏れ | review, apply | 区切りとファイル名の境界を形式どおりに読み、空白やモード記号を含む別名が対象に化けないことを確かめる。 | C-1
ファイルの実体の確認 | review, apply | 実行可能性は任意の実行ビットでなく実行する利用者のアクセス可否で判定する。 | C-2
追加要求への無通信上限の伝播漏れ | propose, review, apply | 既存処理に通信を追加するときは呼び出し元の無通信上限が全要求に届くことを追う。 | C-3
失敗検査と保護対象の不一致 | review, apply | 配置失敗の検査では仕様が保護する実ファイルを置いたまま失敗を起こし内容を比較する。 | C-4

### Next Steps
FAIL: archive 不可。C-1 のみを修正し、今回のレポートを指定して再検証する。

### Fix Instructions
~~~text
/skill:openspec-apply-change bundle-latest-openspec
深い検証の指摘のうち以下だけを修正する。記載のない修正、リファクタリング、テスト追加をしない。intent.md を変更しない。

## Fix implementation
- [C-1] `packages/spirits/src/update/download.ts:54,65-71`: `line.trim()` と可変長の空白消費が別名を対象名に変える。LF/CRLF だけを除き、64 桁の digest に続く空白 1 個とモード欄 1 文字（空白または `*`）だけを消費し、残りのファイル名を加工せず対象名と照合する。別名を飛ばし、該当なしなら archive 要求前に失敗させる（規則 1）。
## Not Fixing
- Next candidates: W-1, W-2, W-3, X-1
## When done
- `openspec validate bundle-latest-openspec --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test install tmux-verify`、`sh scripts/self-update-smoke.sh <公開0.9.14> <修正版起動役> <版>` を実行し、変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~