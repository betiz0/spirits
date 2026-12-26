## Deep Verification Report: keep-unrunnable-checks-out-of-tasks

- Verification target: 7b7281a84c32e98d99856e66596f74758b293bfd..7b7281a84c32e98d99856e66596f74758b293bfd (uncommitted changes: yes)
- Test command: `cd packages/spirits && bun test`、`bun run check`（隔離 HOME）
- strict validation: `openspec validate keep-unrunnable-checks-out-of-tasks --strict` (success)
- Convention registry: `docs/architecture/convention-registry.md` (changes since the base: no)
- verify1 report: None
- Mode: reverification (previous report: `openspec/changes/keep-unrunnable-checks-out-of-tasks/d-verify1.md`)

### Verdict
PASS

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | 成功、終了コード 0 |
| test | 成功 2710 / 失敗 0（169 ファイル、12265 assertions）。`bun run check` も終了コード 0 |
| convention check | 成功 9 / 失敗 0（全テスト内） |
| unverified | None |
| requirements | 意図どおり 11 / 11 |
| scenarios | 本文で挙動確認 40 / 40、モデルの判断結果を直接試すテスト 0 / 40 |
| out-of-spec changes | 挙動変更 0 / 非変更 0 |
| seams | 追加 0（Decision あり 0 / なし 0）、対価未達 0 |
| duplication | 新規 0 |
| tasks | 完了 6 / 6 |

前回も同じ HEAD の未コミット状態で、前回作業ツリーとの直接比較はできない。HEAD との差分と未追跡の成果物を読み、前回の対象と指摘位置を再判定の基準にした。変更のない部分は前回の結論を引き継ぎ、前回未確認の 7 シナリオを再確認した。内訳は intent 2/2、review 8/8、deep 30/30。元依頼で実機観測を対象外としているため、モデルへの指示は本文で照合し、配布本文の固定テストとモデルの挙動試験を区別した。

`architecture-conventions.test.ts` が検査する SHALL 規約は ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP。規約・許可表・検査対象の変更なし。テストは実際の同梱本文を検査し、観測要件と版固定の更新は D4・D5 に対応する。テスト削除、skip、説明のない緩和なし。新しい依存、ホスト境界、入出力、並行処理、移行処理の変更なし。

### Seams
None

### Findings

#### CRITICAL
今回の未解消項目なし。

- **[C-1] resolved** — `packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:300` は、Workflow work 以外を一律 CRITICAL にせず、残りを同 `:308–317` の a〜c 判定へ渡す。実装・挙動を確認済みで、今回の `command -v podman` が 1 の 2.2、観測手段の欠如を今回のコマンドで示した 3.1 は、残りがその確認だけなら `Documents only` WARNING になる。`:182–184,238,253` でもチェックの有無、再検証、停止条件の扱いが一致する。単なる未実施、実装不在、必須検査は例外にならない。前回の競合する判定は残っていない。
- **[C-2] resolved** — 同 `SKILL.md:316,424,428` で、移動と確認済み・未確認の記載に加え、同じ確認を必須とする design の古い記述も同一 WARNING の修正指示に含める。記載外の修正禁止と両立し、実行指示・intent 変更・利用者への質問は不要。`packages/spirits/test/bundled-skills.test.ts:801–802,819–820` が修正指示と重要度の両節を固定している。

#### WARNING
なし。前回もなし。

#### SPEC
今回の未解消項目なし。

- **[S-1] resolved** — `openspec/changes/keep-unrunnable-checks-out-of-tasks/specs/sprt-opsx-review-change/spec.md:15–19` の GIVEN が、人の操作が必要で apply 内で用意できる手段も実行可能との記載もない場合に限定された。`packages/spirits/src/harness/bundled-skills/sprt-opsx-review-change/SKILL.md:232–235` の文面判定だけで実行不能と判定でき、スクリプトで準備可能な観測はこの例に入らない。

#### SUGGESTION
なし。

### Findings Not Counted
なし。

### Unverified Items
なし。

### Intent Comparison
- traceable: Anchor 2・D5 に同梱版 1.2 / 1.10 / 1.20 と既存テスト、Anchor 3・D1 に D2 と S-1、Anchor 4 に意図の両節、Anchor 5・D2 に C-1・C-2、Anchor 6・D4 に本文単独での受理と集計が対応する。Anchor 7・D3 の ADDED 5 件、MODIFIED 6 件を照合し、既存シナリオ名の欠落なし、要件本文は最大 498 字。`openspec/config.yaml:52` と `openspec/failure-patterns.md:24` はタスク 4.1・4.2 指定箇所のみで、型名・change 名・日付は不変。5.1 の 3 コマンドは今回すべて成功した。
- next candidate / out of scope: なし。保存処理、apply、判定の種類、テスト実行不能時の扱い、過去の change は変更なし。
- Lines: 22 / 60、超過なし。

### Comparison with verify1
今回は verify1 のパス指定がないため省略した。指定された `d-verify1.md` は前回の深い検証として照合した。

### Failure Patterns
未完了タスクの例外と一律判定の競合 | review, apply | 例外を加えるときは既存の各判定箇所から同じ例外判定へ進むことを確認する。 | C-1
修正指示への必須訂正の転記漏れ | review, apply | 修正指示だけを受け取った実装者が同じ指摘に必要な全訂正を実行できるか確認する。 | C-2

### Next Steps
PASS：archive に進める。

### Fix Instructions
修正項目も利用者の判断が必要な項目もないため、貼り付け用の指示は作成しない。