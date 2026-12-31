## Deep Verification Report: converge-deep-verify-fixes

- Verification target: 1dab7056ba006bda8eb54a9f8ac730f93a477088..1dab7056ba006bda8eb54a9f8ac730f93a477088 (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`（隔離 HOME で `bash scripts/test-clean-env.sh check test` 経由）
- strict validation: `openspec validate converge-deep-verify-fixes --strict`（成功）
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: `openspec/changes/converge-deep-verify-fixes/verify1.md`
- Mode: normal

### Verdict
FAIL

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、exit 0 |
| test | 成功 2733 / 失敗 3（170 ファイル、Bun 1.5.0）。`bun run check` は `tsc --noEmit` を含め成功 |
| convention check | 成功 10 / 失敗 0。全件テスト内の層・所属・境界・解決・循環・重複・複雑度検査で確認 |
| unverified | None |
| requirements | 意図どおり 2 / 3 |
| scenarios | 挙動確認 18 / 19、本文による実質検証 19 / 19。モデル指示のため実機生成を自動テスト扱いしていない |
| out-of-spec changes | 挙動変更 0 / 非挙動 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、効果未達 0 |
| duplication | 新規 1（C-2） |
| tasks | チェック済み 10 / 10。3.3 の成功は今回再現せず |

### Seams
None

### Findings

#### CRITICAL
- **[C-1] 全件実行でセル用子プロセスの3件が失敗** [needs confirmation]（既存障害の可能性あり）
  - Location: `packages/spirits/test/child-entry.test.ts:657,670,680`
  - Evidence: managed 経路の `set-bun` と環境変数が空の場合の `/usr/local/bin/bun` を期待した2件は、ともに起動失敗 `SIGABRT`。終了した子の再作成を調べるケースは最初の PID が `NaN`。同じ隔離 HOME で `bash scripts/test-clean-env.sh -- bun test ./packages/spirits/test/child-entry.test.ts` は31成功・0失敗。全件の失敗は取り消さない。
  - Unmet condition: タスク3.3の全件失敗ゼロを満たさない。
  - Fix target: Implementation
  - Recommendation: 同じ隔離環境の全件実行で子の起動失敗を切り分け、環境起因なら実行条件を復旧して全件成功を確認する。今回の変更でセル実装や期待値を変更しない（規則1）。
  - Needs confirmation: 全件時の子の標準エラーと資源制限を確認する。3件目も同じ原因かは未確定。
- **[C-2] 未検証時に指紋計算とその禁止を同時に指示する**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:145,455-459`
  - Evidence: 未検証だけが残る場合も438行が貼付文を生成させる。458行は `git rev-parse`、`git diff`、`git ls-files` を使い、459行は git 操作を一律禁止する。禁止を守ると前後の指紋が得られない。また `design.md:62` の単一定義と異なり145行を全文複製している。例えば tasks.md の除外を片側だけ変えると、同じ作業木でも作成側と採用側で指紋が異なる。`packages/spirits/test/bundled-skills.test.ts:976-981` は断片の有無だけを見ている。
  - Unmet condition: 未検証時に限り、B-1 と同じ計算を禁止事項に抵触せず実行できる貼付文になっていない。
  - Fix target: Implementation
  - Recommendation: When done のコマンド複製を、生成時に145行から change 名を代入した実行可能な全文を展開する指示に置き換える。未検証時はその指紋計算内の読み取りだけを禁止の例外とし、他の git 操作・archive・sync は禁止のままにする。本文確認テストは展開指示と限定条件に合わせる（規則1・2、Decision 4）。

#### WARNING
- **[W-1] 規則4との優先関係が明記されていない**
  - Location: `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:252,438`
  - Evidence: 両方の具体的な指示はあるが、`design.md:47` と Anchor 8 が指定する規則4の例外だとは書かれていない。具体的指示が無視された実例はない。
  - Fix target: Implementation
  - Recommendation: 該当する2文に規則4の例外である旨を付け、Deciding Rules 本体は維持する（規則1）。

#### SPEC
- **[S-1] テスト不足 WARNING の扱いが限定列挙と矛盾する**
  - Location: `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:7,21-23`
  - Evidence: 直す項目を3種に「限り」としながら、文書修正ではないテスト不足 WARNING を直す項目に載せる。さらに要件本文ではどの CRITICAL にも関係しない不足まで対象に読める。
  - Fix target: spec
  - Recommendation: 当該 CRITICAL を検査するテスト不足の WARNING だけを、当該項目と一緒に直す例外として列挙に組み込む（規則1）。
  - Ruling: decided
- **[S-2] 指紋計算の許可範囲とログ先頭行が不明確**
  - Location: `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:31,49-51`
  - Evidence: git 禁止と B-1 実行を併記し、本文は「1 行目に指紋とコマンド・結果」、シナリオは「1 行目に指紋、続けてコマンドと結果」と異なる。B-1 は先頭行を指紋と照合する。
  - Fix target: spec
  - Recommendation: 未検証時の B-1 指紋計算内の読み取りだけを git 禁止から明示的に除き、前後一致時に先頭行は指紋のみ、以降にコマンドと結果とする（規則1、Anchor 7・9）。
  - Ruling: decided
- **[S-3] 再検証の計上外の欄名が要件から消えている**
  - Location: `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:55`
  - Evidence: 本仕様 `openspec/specs/sprt-opsx-verify-deep/spec.md:468` は `### Findings Not Counted` を明記するが、置換後は先行する欄名なしで「同じ欄」を2回使う。変更ファイルの別原因の新指摘まで「他の新指摘」に読める。実装248・254・256行は計上範囲と欄を区別する。
  - Fix target: spec
  - Recommendation: 通常の計上対象・停止条件・原因統合を除いた新指摘の配置先を `### Findings Not Counted` と明記し、基点なしでも同じ優先順とする（規則2、Decision 3）。
  - Ruling: decided

#### SUGGESTION
None

### Findings Not Counted
None

### Unverified Items
None

### Intent Comparison
- traceable: `SKILL.md:7` とテストの版期待値2件は In scope の1.22化、248–256行は Anchor 5・6、438行は2–4・7、457–458行は7、テスト947行以降は4規則の本文確認に対応。Deciding Rules と出力見出し・欄に差分なし。未追跡の `.bun/install/cache` は Bun キャッシュで製品変更ではない。
- next candidate / out of scope: なし。新しい実装コード・依存・設定・ツールなし。
- Lines: 30 / 60、超過なし。

### Comparison with verify1
`openspec/changes/converge-deep-verify-fixes/verify1.md` 独自の指摘なし。17件との集計は最後の要件を7件としており、実数は5+5+9=19。今回は全件で3件失敗し、前回の成功で代替できない。本文の各句の存在だけでなく、同時に実行可能か、定義が1か所か、MODIFIED 後にも参照先が残るかを照合したため C-2、W-1、S-1〜S-3 を検出した。

### Next Steps
FAIL。以下のみを apply で扱い、このレポートを指定して再検証する。archive 不可。

### Fix Instructions
~~~text
/skill:openspec-apply-change converge-deep-verify-fixes
深い検証の指摘のうち、以下だけを直す。下に無い修正・リファクタ・テストの追加をしない。intent.md を変えない。

## Decisions
- [S-1] `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:7`: 直す項目の限定列挙に、当該 CRITICAL の検査に不足するテストの WARNING だけを一緒に直す例外として含める（規則1）。
- [S-2] `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:31`: 未検証時の B-1 指紋計算内の読み取りだけを git 禁止の例外とし、前後一致時に先頭行は指紋のみ、以降にコマンド・結果とする（規則1）。
- [S-3] `openspec/changes/converge-deep-verify-fixes/specs/sprt-opsx-verify-deep/spec.md:55`: 通常の計上対象・停止条件・原因統合を除く新指摘の配置先を `### Findings Not Counted` と明記し、基点なしでも優先順を保つ（規則2）。
## Fix implementation
- [C-1] `packages/spirits/test/child-entry.test.ts:657,670,680`: 全件で3件失敗、単体は成功。隔離 HOME の全件実行時に子の標準エラーと資源制限を確認し、環境起因なら実行条件を復旧して全件成功を確認する。セル実装・期待値は変更せず、再現が続けば結果を報告する（規則1）。
- [C-2] `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:455-459`: 指紋計算が禁止事項と競合し、定義が二重。未検証時のみ B-1 の145行から当該 change 名を埋めたコマンド全文を生成時に展開させ、その計算内の読み取りだけを許可する。他の git 操作・archive・sync の禁止は残す。`packages/spirits/test/bundled-skills.test.ts:976-981` の本文確認を展開指示と限定条件に合わせる（規則1・2）。
## Not Fixing
- Next candidates: W-1
## When done
- `openspec validate converge-deep-verify-fixes --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test` を実行し、項目ごとに変更ファイルと結果を報告する。
- git 操作、openspec archive、openspec sync は実行しない。
~~~