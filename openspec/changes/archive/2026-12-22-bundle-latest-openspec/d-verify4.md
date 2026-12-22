## Deep Verification Report: bundle-latest-openspec

- Verification target: 46edfc79b3a28ade1453cff87c0f68277d2051e3..46edfc79b3a28ade1453cff87c0f68277d2051e3 (uncommitted changes: yes)
- Test command: `HOME=/tmp/tmp.ruAgDgUP04 bash scripts/test-clean-env.sh check test install tmux-verify`、`HOME=/tmp/tmp.ruAgDgUP04 bash scripts/test-clean-env.sh -- sh scripts/self-update-smoke.sh /tmp/old-0914/spirits dist/spirits-linux-x64 0.9.15-smoke`
- strict validation: `openspec validate bundle-latest-openspec --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/bundle-latest-openspec/d-verify3.md`)

### Verdict
PASS WITH WARNINGS

前回の修正対象 C-1 は解消。別名だけの一覧では archive を要求せず、後続の正しい行があればその digest を選んだ。修正対象外だった W-1～W-3 は未解消。CRITICAL 0 件、SPEC 0 件、WARNING 3 件。archive 可。

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2614 / failure 0（Bun）、install 171/0、tmux-verify 185/0、移行 smoke 1/0、check 終了 0 |
| convention check | success 9 / failure 0（全 suite 内の SHALL 規約） |
| unverified | None |
| requirements | as intended 8 / of 8（別に REMOVED 1 件） |
| scenarios | behaviour confirmed 36 / of 36, tests substantive 30 / of 36 |
| out-of-spec changes | behaviour changed 0 / none 0 |
| seams | added 5 (with Decision 5 / without 0), price unrealized 0 |
| duplication | new duplication 2（配置先の条件と help 標識。前回から増加なし） |
| tasks | completed 9 / of 9 |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | GitHubRepository と配布元 | abstract type | `packages/spirits/src/constants.ts:52` | D2・D5 | ARCH-SPIRITS-LAYER | None |
| N-2 | 配布元・タグ・年齢・時計を受ける resolver | extension point | `packages/spirits/src/update/release.ts:39` | D2 | ARCH-LAYER | None |
| N-3 | 配置処理から resolver への依存 | boundary | `packages/spirits/src/update/openspec-artifact.ts:39` | D2 | ARCH-CYCLE | None |
| N-4 | OpenSpec Releases API と同一 release の SHA256SUMS | external dependency | `packages/spirits/src/update/openspec-artifact.ts:189` | D2・D3 | None | None |
| N-5 | 複数 entry の取得処理と入力型 | boundary | `packages/spirits/src/update/download.ts:79` | D3 | ARCH-DUP | None |

2 配布元が既存 resolver を使い、検証済み digest によるストリーム取得を共用する。C-1 の修正は行解析だけで、新しい境界はない。規約正本は base と一致。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の所属・依存・公開面・解決・循環・重複検査は成功。許可表・基数変更なし。

### Findings

#### CRITICAL
現存なし。

**[C-1] 解消：SHA256SUMS のファイル名とモード欄の区別**

- Location: `packages/spirits/src/update/download.ts:55,67-75,99-105`、`openspec/changes/bundle-latest-openspec/specs/binary-distribution/spec.md:34-36,124-126`
- Evidence: 現行モジュールをキャッシュと別の識別子で読み直し、関数本体がディスク上と一致することを確認して実行した。固定の空白 1 文字とモード欄 1 文字だけを消費し、行全体を trim しない。`n = openspec-linux-x64.tar.gz`、先頭の digest を a 64 桁とし、続く文字列が `"  n backup"`、`"  n "`、`"   n"`、`"  *n"` の各行は単独で全て undefined。CRLF の後に b 64 桁と `"  n"` を置くと全て b を返した。正しい `"  n"` と `" *n"` はいずれも a を返した。`downloadChecksummedArtifact` にも各行を渡し、別名だけなら一覧の 1 要求で欠落エラー、正しい 2 形式なら archive 要求まで進むことを確認した。通信は fixture で、archive 応答は要求到達を確認するための 404。実 archive の検証・配置は全 suite で成功した。

前回解消済みの C-2（`openspec-artifact.ts:85-99` の実行可否）、C-3（`bootstrap.ts:191-198` から各要求への上限伝播）、C-4（`openspec-artifact.test.ts:364-387` の既存 CLI 上の rename 失敗検査）も維持。移行 smoke は 0.9.14 からの初回 0 要求・既存保持、次回取得・置換、Pi 1.10.0 と Bun 1.5.0 の動作を確認した。

#### WARNING
- **[W-1] 未解消：本体配置を省略する installer の取得成功結果が未検査**
  - Location: `scripts/install.test.sh:957-971`、`scripts/install.sh:408-412`
  - Evidence: 同版を配置済みの HOME で VERSION を省くケースは取得失敗のみ。実装は成功時も共通の自動取得処理を呼ぶ。base の旧 28g は空の HOME に版を指定しており、名称に反して同版省略経路の成功検査ではなかった。
  - Fix target: Implementation
  - Recommendation: 同版の既設 HOME で VERSION を省き、取得成功時に本体不変と CLI 配置を同時に確認する（規則 2）。
- **[W-2] 未解消：取得失敗後の CLI 選択と他機能の利用が未検査**
  - Location: `packages/spirits/test/managed-pi-bootstrap.test.ts:512-528,645-689`
  - Evidence: ファイル保持と起動要求を検査するが、PATH は `/bin` で spawn はフラグだけを返すため、拡張の検出結果と他機能の登録を観察していない。
  - Fix target: Implementation
  - Recommendation: 失敗後の HOME で fake host に拡張を登録し、PATH 上の有効 CLI の有無による供給差と他機能の登録維持を確認する（規則 2）。
- **[W-3] 未解消：後段機能への非依存を確認する静的検査の範囲が限定的**
  - Location: `openspec/changes/bundle-latest-openspec/specs/binary-distribution/spec.md:48-54`、`packages/spirits/bin/bootstrap.ts:12-36`、`scripts/install.sh:269-289`
  - Evidence: 実装に禁止参照はない。層間 import の検査はシェルのコマンド参照や JS 内の登録ツール名の直接参照を検出しない。
  - Fix target: Implementation
  - Recommendation: 既存の起動役契約検査で JS エントリと installer の禁止参照も対象にする（規則 2）。

前回解消済みの W-4 は `docs/spirits-design.md:148` に配置済みと実行中の起動役の区別が残り、再発なし。

#### SPEC
None

#### SUGGESTION
None

### Findings Not Counted
- **[X-1] 適格な release が 2 ページ目以降だけにある場合** (reference: WARNING / reason: Rare composition)
  - Location: `packages/spirits/src/update/release.ts:24-25,171-185`
  - Reason: 先頭 100 件が全て非対象になる場合に限る。前回の扱いを継承し、この構成が必要になった時点で適格な先頭まで次ページを読む対応を別途扱う（規則 5）。

### Unverified Items
None

### Intent Comparison
no intent.md

前回と同じ main の HEAD で双方とも未コミットのため、前回時点だけの差分は復元できない。前回の対象と指摘箇所を候補にし、変更のない範囲の結論は継承した。proposal の Why / What Changes を基準に、定数・release・run・managed の URL は D2・D5、取得検証は D3、起動役・installer は D1・D4、テストと移行は 1.1・1.2・2.1・2.2、設計・README・Purpose は 1.3・2.3・2.4 に対応する。同意検査の変更は明示された BREAKING に対応し、説明のない検査緩和なし。

挙動／実質検査／総数は binary-distribution 25/22/25、self-update 8/7/8、openspec-integration 3/1/3。C-1 の該当 entry 選択と欠落時の拒否の 2 件を挙動確認に戻した。一時的な再現検査は自動テスト件数に加算していない。年齢境界・除外条件・適格版なし・検証失敗・展開と配置・リンク拒否・通常起動と更新失敗時の取得抑止・starter 不在時の扱いに関する前回の結論は維持。過去の実行ログは使用していない。

### Comparison with verify1
軽量検証レポートの指定がないため省略。`d-verify3.md` を前回の深い検証として比較した。

### Failure Patterns
ファイル名全体の照合漏れ | review, apply | 区切りとモード欄だけを消費し、前後の空白や先頭の記号が異なる名前を対象として扱わないことを確かめる。 | C-1

### Next Steps
PASS WITH WARNINGS: archive 可。文書のみの修正対象はない。

### Fix Instructions
修正必須項目と利用者の判断を要する項目はない。W-1、W-2、W-3、X-1 は今回の修正対象外。