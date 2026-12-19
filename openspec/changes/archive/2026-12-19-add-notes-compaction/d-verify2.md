## Deep Verification Report: add-notes-compaction

- Verification target: 020bc0b126e8d42344721895e22ac9d8a006d6d0..020bc0b126e8d42344721895e22ac9d8a006d6d0（base == HEAD、uncommitted changes: yes。前回レポート保存後に更新されたのは `specs/continual-harness/spec.md` と `design.md` のみ）
- Test command: `bash scripts/test-clean-env.sh check test`（= `bun run check` + `cd packages/spirits && bun test`）
- strict validation: `openspec validate add-notes-compaction --strict`（success / exit 0）
- Convention registry: `docs/architecture/convention-registry.md`（changes since the base: no）
- verify1 report: `openspec/changes/add-notes-compaction/verify1.md`
- Mode: reverification（previous report: `openspec/changes/add-notes-compaction/d-verify1.md`）

### Verdict
PASS

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2507 / failure 0（`bun run check` exit 0、bun test 2507 pass / 0 fail / 11176 expect / 167 files [123.34s]、scrubbed 環境 = CI 同等。working tree fingerprint `0469c182cfee80c3b2815c09ca281ffb966728e804df2c72809d9afd63b666ea`） |
| convention check | success（`test/architecture-conventions.test.ts` は全テストスイート内に含まれ pass。must 慣例の判定方法がスイート外にあるものは無し） |
| unverified | None |
| requirements | as intended 9 / of 9（ADDED 7 + MODIFIED 2。前回から変更なし） |
| scenarios | behaviour confirmed 45 / of 45、tests substantive 45 / of 45（「実体が通常ファイルでなければ書かない」は、コミットレベルの symlink/ディレクトリ拒否テストと run レベルの rewrite 失敗通知テストの合成で THEN「失敗が知らされる」を満たす） |
| out-of-spec changes | behaviour changed none |
| seams | added 4（with Decision 4 / without 0）、price unrealized 0 |
| duplication | new duplication 0（`ARCH-DUP` の基数 0 はスイートで検証済み） |
| tasks | completed 19 / of 19 |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | 専用モジュール `notes-compaction.ts` | boundary | `packages/spirits/src/harness/notes-compaction.ts:1` | D1 N-1 | ARCH-SPIRITS-LAYER（harness→host/shared のみ。routing・rlm への import 無し） | None |
| N-2 | `session_start` 購読 | extension point | `packages/spirits/src/harness/install.ts:117` | D1 N-2 | None | None |
| N-3 | `memory/archive/` サブディレクトリ | boundary | `packages/spirits/src/harness/paths.ts:66` | D1 N-3 | None | None |
| N-4 | `resolveChildModel` の options 注入 | extension point | `install.ts:71` / `index.ts:424,439` | D1 N-4 | ARCH-SPIRITS-LAYER（注入で回避） | None |

- 前回レポートから変更なし。`AtomicRewriteFailpoint`（`shared/regular-file.ts` のテスト seam）は B-7 の seam 定義には該当せず、task 2.2/2.4 が実経路での失敗再現を要求したもの。

### Findings

#### CRITICAL
None

#### WARNING
None

#### SPEC
None

#### SUGGESTION
- **[G-1] `commitNotesCompaction` の操作入力行の存在確認は先頭一致から導かれる（防御的冗長）**（前回 G-1 を継承）
  - Location: `packages/spirits/src/harness/notes-compaction.ts:809-815`
  - Evidence: 先頭一致（`current[i] === snapshot[i]` for all i < snapshot.length）が成立すれば `remaining.has(snapshot[n-1])` は常に真。spec が両方の確認を課しているので実装自体は正しい
  - Recommendation: spec 要求の防御的確認であることを 1 行コメントで明記し、将来「死んだ分岐」として削除されるのを防ぐ
- **[G-2] S-1 修正で追加した 1 行が (SHALL)/(MUST) の強度印を欠く**（新規）
  - Location: `openspec/changes/add-notes-compaction/specs/continual-harness/spec.md:13`
  - Evidence: 同要求の他の「システムは」文はすべて (SHALL)/(MUST) を付ける一方、追加行だけ付いていない（`grep -v "(SHALL)\|(MUST)"` で 1 行のみ）。strict 検証は通る
  - Recommendation: 同要求の表記に合わせ、文末へ適切な強度印（例: `(MUST)`）を付ける

### Findings Not Counted
- **[X-1] `note()` の追記は symlink を追跡して開く（`open(file, "a+")`）**（reference: WARNING / reason: Rare composition）
  - Location: `packages/spirits/src/harness/memory.ts:124`
  - Reason: 利用者が `notes.md` を symlink に差し替えた構成でのみ起き、base 実装と同じ挙動（本変更は同じ open をキューで包んだだけ）。整理側の読み書き（trigger/commit）は `O_NOFOLLOW` 系で実体を確認済みで、spec は note の追記に実体確認を要求しない

### Unverified Items
None（strict 検証、`bun run check`、全テストスイート、慣例検査をすべて実行済み。check exit 0、bun test 2507 pass / 0 fail / 11176 expect / 167 files [123.34s]、"all suites passed with no spirits or pi variables"）

### Intent Comparison
intent.md あり。差分の挙動変更はすべて Anchor / In scope / Completion Criteria のいずれかに追跡できた（行への名前付与=A2、TUI 起動の裏整理=A3、archive と前回時刻=A4、英語指示・操作規則・`(×n)`=A5、1 行の知らせ=A3/A5、docs/README 一致=In scope）。前回 W-1 だった `bun.lock` のドリフトは作業ツリーから解消済みで、追跡できない差分は残っていない。
- Lines: 4 項目（Anchor / In and Out of Scope / Completion Criteria / Open Questions）合計 30 行で、60 行上限内

### Comparison with verify1
前回レポート（d-verify1.md）の Phase C を引き継ぐ。verify1 W1（symlink/directory の無音スキップ）は S-1 として spec 側に裁定され、今回その修正（起動条件へのスキップ行の追加・シナリオ WHEN の書き換え・design D5 の列挙修正）が反映されて解消した。verify1 W2（bun.lock の推移的ドリフト）は `git status bun.lock` が空で解消。verify1 S1（入力行チェックの冗長性）は G-1 として継承。verify1 が「Ready for archive」と判断したのは S-1 の spec 欠落を見落としたためで、今回の再検証では S-1 解消により FAIL から PASS に戻る。

### Failure Patterns
None

### Next Steps
- PASS: may go to archive

### Fix Instructions
修正対象の CRITICAL・decided SPEC・Documents only の WARNING は 1 件も無いため、fix instructions は作成しない（G-1・G-2 は SUGGESTION、X-1 は Findings Not Counted）。前回の S-1（decided SPEC）と W-1 はどちらも解消を確認した。