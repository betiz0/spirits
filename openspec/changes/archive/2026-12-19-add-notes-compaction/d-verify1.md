## Deep Verification Report: add-notes-compaction

- Verification target: 020bc0b126e8d42344721895e22ac9d8a006d6d0..020bc0b126e8d42344721895e22ac9d8a006d6d0（base == HEAD、uncommitted changes: yes。未追跡の実装 `harness/notes-compaction.ts` と新規テスト 6 ファイルを含む）
- Test command: `bash scripts/test-clean-env.sh check test`（= `bun run check` + `cd packages/spirits && bun test`）
- strict validation: `openspec validate add-notes-compaction --strict`（success / exit 0）
- Convention registry: `docs/architecture/convention-registry.md`（changes since the base: no）
- verify1 report: `openspec/changes/add-notes-compaction/verify1.md`
- Mode: normal

### Verdict
FAIL（decided SPEC が 1 件。CRITICAL は無し。修正は spec/design の文言 1 か所のみ）

### Totals
| Viewpoint | Result |
|---|---|
| strict validation | success |
| test | success 2507 / failure 0（`bun run check` exit 0、bun test 2507 pass / 0 fail / 167 files、scrubbed 環境 = CI 同等） |
| convention check | success（`test/architecture-conventions.test.ts` は全テストスイート内に含まれ pass。must 慣例の判定方法がスイート外にあるものは無し） |
| unverified | None |
| requirements | as intended 9 / of 9（ADDED 7 + MODIFIED 2。全要求の実装経路を確認） |
| scenarios | behaviour confirmed 45 / of 45、tests substantive 44 / of 45（symlink/directory シナリオは書き換え段階の競合経路が run レベルのテスト無し。コミットレベルの拒否はテスト済み） |
| out-of-spec changes | behaviour changed none（非コードの依存ドリフト 1 件は W-1 として計上） |
| seams | added 4（with Decision 4 / without 0）、price unrealized 0 |
| duplication | new duplication 0（`ARCH-DUP` の基数 0 はスイートで検証済み。rlm との子セッション三件套の呼び出し重複は D1 で代替検討済み・層制約による意図的なもの） |
| tasks | completed 19 / of 19（チェック済み 19 件すべてに対応実装とテストを特定） |

### Seams
| # | Seam | Kind | Location | Matching Decision | Related convention ID | Finding |
|---|---|---|---|---|---|---|
| N-1 | 専用モジュール `notes-compaction.ts` | boundary | `packages/spirits/src/harness/notes-compaction.ts:1` | D1 N-1 | ARCH-SPIRITS-LAYER（harness→host/shared のみ。routing・rlm への import 無しを確認） | None |
| N-2 | `session_start` 購読 | extension point | `packages/spirits/src/harness/install.ts:117` | D1 N-2 | None | None |
| N-3 | `memory/archive/` サブディレクトリ | boundary | `packages/spirits/src/harness/paths.ts:66` | D1 N-3 | None | None |
| N-4 | `resolveChildModel` の options 注入 | extension point | `install.ts:71` / `index.ts:424,439` | D1 N-4 | ARCH-SPIRITS-LAYER（注入で回避） | None |

- 価格の実現: N-4 は rlm と整理で 1 つの解決インスタンスを共有（`index.ts` の同一 `childModelResolver` を両方へ。`spirits/auto` シナリオのテストが一致を検証）。新規 interface の単一実装・単一 caller の拡張点は無かった。`AtomicRewriteFailpoint`（`shared/regular-file.ts` のテスト seam）は B-7 の seam 定義には該当せず、task 2.2/2.4 が実経路での失敗再現を要求したもの。

### Findings

#### CRITICAL
None

#### WARNING
- **[W-1] `bun.lock` に本変更と無関係な推移的依存のドリフトが作業ツリーに混入している**
  - Location: `bun.lock`（diff +26 版本上げ / `@smithy/core` のネスト解決追加 / `@stablelib/base64`・`fast-sha256` 消滅、aws-sdk・smithy・babel・ws・lru-cache・standardwebhooks など）
  - Evidence: proposal の「依存: 新しい依存は無し」に対し、`package.json` の変更は 0 で lock のみ更新。host pins（`@earendil-works/*`・`typebox`）は差分 0 で不変（確認済み）。どのタスク・要求にも紐づかない。テスト実行環境の更新（Bun 1.4.2→1.5.0）に伴う再解決とみられ、実挙動の破綻は示せない（コード差分はゼロ）
  - Fix target: Implementation（コミット範囲）
  - Recommendation: `bun.lock` を HEAD へ戻し、本変更のコミットには明示パスで除外してStage する（rule 1: proposal が「依存無し」と決めている）。ドリフト自体を採用するなら `PI_ALLOW_LOCKFILE_CHANGE=1` 付きの別変更として着地させる（pre-commit ガードと同じ扱い）

#### SPEC
- **[S-1] 「実体が通常ファイルでなければ書かない」シナリオと「notes.md 整理の起動条件」に、起動時点で `notes.md` が symlink・ディレクトリ・読めない場合の帰属が無い（ambiguity/gap）**
  - Location: `openspec/changes/add-notes-compaction/specs/continual-harness/spec.md`（シナリオ「実体が通常ファイルでなければ書かない」＝ THEN の「失敗が知らされる」、および要求「notes.md 整理の起動条件」のスキップ列挙）
  - Evidence: 起動時点 symlink の場合、`readNotesCompactionTrigger`（`notes-compaction.ts:245`）が `notes-unreadable` で `{start:false}` → `runNotesCompaction`（`notes-compaction.ts:590`）が `{kind:"skipped"}` → `notesCompactionNotice` が undefined を返し (`install.ts:130`) 何も通知されない。シナリオの THEN「失敗が知らされる」は出発点読みでは当たらない一方、要求「起動条件」のスキップ列挙（条件不足/他 reason/他モード/モデル無し）にも読めないファイルは無い。書き換え段階で実体の非通常を発見する経路は `commitNotesCompaction` → stage `rewrite` 失敗で警告が発火し（コミットレベルの symlink 拒否は `harness-notes-compaction-files.test.ts` が検証。run レベルの競合テストは無し）、安全側の MUST（書かない・実体を変えない）はどちらの読みでも成立。design D5 の括弧書き「archive が書けない(…`notes.md` が symlink…))」も実装と不整合（出発点 symlink は archive 作成まで到達せず、symlink な `notes.md` は archive 作成を失敗させない）
  - Fix target: spec
  - Recommendation: 要求「notes.md 整理の起動条件」へ「`notes.md` が読めない（存在しない・通常ファイルでない・読み取りに失敗した）ときは起動せず、知らせない」を追加し、シナリオ「実体が通常ファイルでなければ書かない」の WHEN を「整理が走った後に（書き換えの時点で）実体が symlink またはディレクトリである」へ改め、design D5 の「archive が書けない」列挙から「`notes.md` が symlink」を落とす（rule 1: intent.md Out of scope の「通常の使い方で起きない構成のための仕組みとテストは足さない」、rule 3: 通常利用で到達しない宛先には仕組みを足さず約束を絞る）。実装側の変更は不要
  - Ruling: decided

#### SUGGESTION
- **[G-1] `commitNotesCompaction` の操作入力行の存在確認は先頭一致から導かれる（防御的冗長）**
  - Location: `packages/spirits/src/harness/notes-compaction.ts:809-815`
  - Evidence: 先頭一致（`current[i] === snapshot[i]` for all i < snapshot.length）が成立すれば `remaining.has(snapshot[n-1])` は常に真。spec が両方の確認を課している（MUST「各操作の入力行が残っていることを確かめなければならない」）ので実装自体は正しい
  - Recommendation: spec 要求の防御的確認であることを 1 行コメントで明記し、将来「死んだ分岐」として削除されるのを防ぐ（verify1 S1 と同一。承認）

### Findings Not Counted
- **[X-1] `note()` の追記は symlink を追跡して開く（`open(file, "a+")`）**（reference: WARNING / reason: Rare composition）
  - Location: `packages/spirits/src/harness/memory.ts:124`
  - Reason: 利用者が `notes.md` を symlink に差し替えた構成でしか起きず、base 実装と同じ挙動（本変更は同じ open をキューで包んだだけ）。整理側の読み書き（trigger/commit）は `O_NOFOLLOW` 系で実体を確認しており、spec は note の追記に実体確認を要求していない。統一するなら `appendRegularFileLine`（`shared/regular-file.ts`）へ寄せるのが次の候補

### Unverified Items
None（strict 検証、`bun run check`、全テストスイート、慣例検査すべて実行済み。scrubbed 環境での実行ログ: check exit 0、bun test 2507 pass / 0 fail / 11176 expect / 167 files [125.28s]、"all suites passed with no spirits or pi variables"）

### Intent Comparison
intent.md あり。差分の挙動変更はすべて Anchor / In scope / Completion Criteria のいずれかに追跡できた（行への名前付与=A2、TUI 起動の裏整理=A3、archive と前回時刻=A4、英語指示・操作規則・`(×n)`=A5、1 行の知らせ=A3/A5、docs/README 一致=In scope）。`bun.lock` のドリフトだけはどの項目にも追跡できないが、既存の W-1 が同じ項目を扱っているので重複出さない（W-1 は Out of scope に矛盾するかは列挙外のため判断しない）。
- Lines: 4 項目（Anchor / In and Out of Scope / Completion Criteria / Open Questions）合計 30 行で、60 行上限内

### Comparison with verify1
- verify1 W1（symlink/directory の無音スキップ、WARNING・第一候補は実装修正）: 挙動の観察（`notes-unreadable` でスキップ、通知無し）は承認。ただし修正の方向は verify2 で S-1 として spec 側に決定（rule 1 = intent.md Out of scope の「通常の使い方で起きない構成のための仕組みとテストは足さない」、rule 3 = 通常利用で到達しない宛先は約束を絞る）。これにより判定は verify1 の "Ready for archive" から FAIL へ変わる（decided SPEC のルール上の帰結。安全 MUST は両読みで成立しているので実装修正は要求しない）
- verify1 W2（`bun.lock` の推移的ドリフト）: 承認。本レポートの W-1 と同一・同一推奨
- verify1 S1（入力行チェックの冗長性）: 承認。G-1 として継承
- verify2 のみ: design D5 の括弧書き「archive が書けない(`notes.md` が symlink…)」の実装不整合（S-1 に包含）。verify1 は D1〜D9 を「followed」と一括判定しており、D5 のこの列挙を実装の到達経路と突き合わせなかった（キーワードレベルの整合確認で見落ちる型）
- 深刻度の食い違いは上記 W1→S-1 の 1 件で、verify2 の裁定を採る

### Next Steps
- FAIL: S-1 の Fix Instructions を apply で適用（spec・design の文言のみ）後、再検証モードで回す
- W-1 は apply では直さない（git 操作が必要なため）: コミット時に `bun.lock` をステージから除外する（または HEAD へ戻す）。ロック更新を望むなら別変更で `PI_ALLOW_LOCKFILE_CHANGE=1`
- 再検証時には `openspec validate add-notes-compaction --strict` の再実行が必要（テストは spec 文言のみの変更では再実行不要だが、前回レポート保存時の HEAD・fingerprint との差分確認は行う）

### Fix Instructions

~~~text
/skill:openspec-apply-change add-notes-compaction
Of the deep verification findings, fix only the items below. Do not make any fix, refactor, or test addition not listed below. Do not change intent.md.

## Decisions
- [S-1] `openspec/changes/add-notes-compaction/specs/continual-harness/spec.md`: 起動時点で `notes.md` が symlink・ディレクトリ・読めない場合の扱いが要求「notes.md 整理の起動条件」のスキップ列挙に無く、シナリオ「実体が通常ファイルでなければ書かない」の THEN「失敗が知らされる」は出発点読みでは無音スキップになる。要求「notes.md 整理の起動条件」へ「notes.md が読めない（存在しない・通常ファイルでない・読み取りに失敗した）ときは起動せず、知らせない」の 1 行を追加し、シナリオ「実体が通常ファイルでなければ書かない」の WHEN を「整理が走った後に（書き換えの時点で）notes.md の実体が symlink またはディレクトリである」へ改める（rule 1、rule 3）。実装・テストの変更はしない
## Fix documents
- [S-1 付随] `openspec/changes/add-notes-compaction/design.md` D5: 「archive が書けない(名前の衝突、notes.md が symlink、書き込み不可)」の列挙から「notes.md が symlink」を落とす（出発点の symlink は trigger でスキップされ archive 作成まで到達せず、symlink な notes.md は archive 作成を失敗させない。実装の到達経路と食い違う為）
## Not Fixing
- Commit scope (outside apply): W-1（bun.lock を本変更のコミットから除外/HEAD へ戻す。git 操作は apply 側の作業ではない）
- Suggestions: G-1
- Next candidates: X-1
## When done
- Run `openspec validate add-notes-compaction --strict` and `bash scripts/test-clean-env.sh check test`, and report per item the files changed and the result.
- Do not run git operations, openspec archive, or openspec sync.
~~~