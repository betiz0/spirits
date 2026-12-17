## Deep Verification Report: add-failure-patterns

- 検証対象: dc57e3bbb14dbccafe1c23a4634563fe5fe70f32..dc57e3bbb14dbccafe1c23a4634563fe5fe70f32（未コミット変更: あり、既定 main）
- テストコマンド: `HOME=/tmp/spirits-check-fp-ee0ab9ee bash scripts/test-clean-env.sh check test`、同じ HOME で `bash scripts/test-clean-env.sh install tmux-verify`
- strict 検証: `openspec validate add-failure-patterns --strict`（成功、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし、git show と一致）
- verify1 レポート: なし（今回の指定なし）
- モード: 再検証（前回レポート: openspec/changes/add-failure-patterns/d-verify1.md）

### 判定
FAIL

前回の SPEC 2 件と文書の W-1 は解消。C-1、C-3、C-4、C-6 の実装も解消した。C-2 の排他作成、C-5 の CRLF 追記、C-7 の初期集合の検査が残る。全テスト成功だが archive 不可。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功（spec-driven、3 delta） |
| テスト | Bun 成功 2382 / 失敗 0（160 files、10774 expect）、install 132/0、tmux-verify 185/0、check 成功。過去ログ不使用 |
| 規約検査 | 成功 9 ID / 失敗 0（全テスト内、SHALL） |
| 未検証 | なし |
| 要件 | 意図どおり 6 / 全 8（保管の非破壊、更新時の他行不変に残件） |
| シナリオ | 挙動を確認 31 / 全 32、テストが実質的 28 / 全 32。新名追記に CRLF の反例。初期集合・追記末尾・遅い中断・外部への副作用の検査が不十分。指示本文の照合を含む |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 3 件（Decision あり 3 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 1 件（前回 W-2 を継続、ARCH-DUP 対象群 0） |
| タスク | 完了チェック 14 / 全 14、実装あり。1.2、3.2、5.2 に残件 |
| 指摘 | CRITICAL 3、WARNING 4、SPEC 0 |

前回も未コミットで同一 HEAD。前回の作業ツリーそのものは復元できないため、前回の指摘位置と修正対象を差分候補とした。その他の供給、保存、文書、シナリオは前回の結論を引き継ぎ、判定は今回の集計で出し直した。指紋は差分確定後・判定前とも `ee0ab9ee77c1786fd65dc4cf2805a072ca43b902e11644346ef9f472bc692d93`。以下 `src/`、`test/` は `packages/spirits/` 基準、変更文書は `openspec/changes/add-failure-patterns/` 基準。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 保管解決、行型・解析・マージ・選択。既存 regular-file 境界に不在と失敗を分ける値型と読取を追加 | 境界 | `src/shared/failure-patterns.ts:46,77,91,176,288,352`、`src/shared/regular-file.ts:47,61` | D1–3、D6–8 | ARCH-SPIRITS-LAYER、ARCH-DUP | C-2、C-5、W-2 |
| N-2 | FailurePatternPromptOptions と before_agent_start 購読 | 境界・拡張点 | `src/harness/openspec/failure-patterns.ts:66–100`、`src/index.ts:455` | D3、D5 | ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY | なし |
| N-3 | CLI の ProjectRootReader を entry で共有 | 境界 | `src/verify/change-root.ts:74–112`、`src/index.ts:302,384,456,473` | D3、D5、D6 | ARCH-SPIRITS-LAYER | なし |

N-1 の読取結果は実際に3状態を区別する値であり、新規の実装差し替え口ではない。N-2 は4ステップ、N-3 は3層が利用。前回 N-4 は削除。新規外部依存・ホスト変更・層なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の許可表・例外・基数・検査に変更なし。版・購読数の期待値更新は等値比較を維持。root の失敗固定を再試行へ変えた検査は C-6 の指示どおり。

### 前回指摘の再検証
| ID | 状態 | 根拠 |
|---|---|---|
| C-1 | 解消 | `src/shared/failure-patterns.ts:176–200` で両実体を解決し区切り付きルート外なら拒否。通常供給・塊とも同じ読取、`src/verify/register.ts:857–861` は通知して終了。末端は O_NOFOLLOW。 |
| C-2 | 未解消（一部解消） | `src/shared/regular-file.ts:61–80` は読取権限不足・非通常ファイルを unreadable とし finally で閉じる。従来の書込専用ファイル消失は解消。不在後の書込が非排他。 |
| C-3 | 解消（テスト残件 W-5） | `src/verify/register.ts:1093–1098,1111–1132,1186`。agent_end で自分の成功分を区別、before は結果だけを保持、settled の中断時は破棄、非中断時に一度消費。固定ホスト `dist/core/agent-session.js:1673–1695,2133–2143` の before 待機中の中断でも書かない。 |
| C-4 | 解消 | `src/shared/failure-patterns.ts:306–319`。実関数へ同名 A の propose, review / foo と apply / bar を渡し、最初の1行だけ残った。 |
| C-5 | 未解消（一部解消） | 実 seed の既存名更新は change 追加箇所以外が全文一致。既存行の CRLF も保持。追記側は下記反例。 |
| C-6 | 解消 | `src/verify/change-root.ts:93–112` が失敗した Promise を解除し、`src/verify/register.ts:851–856` が解決不能を通知。`test/verify-report-change-root.test.ts:149–175` は失敗2回と未解決→成功→再利用を実測。 |
| C-7 | 未解消（一部解消） | 正常な追加・日付変更は許容したが、当初の change 集合の一部まで検査から落ちた。 |
| W-1 | 解消 | `design.md:33` は10/5選択を独立3工程と塊だけに限定し、深い検証は全名。 |
| W-2、W-3、W-4 | 未解消 | 前回の修正指示では対象外。今回も同じ経路を確認。 |
| S-1 | 解消 | `specs/failure-patterns/spec.md:10`、`specs/sprt-opsx-verify-deep/spec.md:28`、同梱 `SKILL.md:244,400–401` に `, ` と項目区切りを明記。複数工程の行を実関数で読めた。 |
| S-2 | 解消 | `src/verify/register.ts:350–379,870` から時計注入が消え、`test/verify-report-failure-patterns.test.ts:64–69,211–220` はローカル日、純粋マージの別日検査は `test/shared-failure-patterns.test.ts:287–305` に残る。 |

### 指摘

#### CRITICAL
- **[C-2] 不在確認後に現れた原本を切り詰める**
  - 場所: `src/verify/register.ts:862–878`、`src/shared/regular-file.ts:148–154`
  - 根拠: ENOENT の後、利用者が保管ファイルを置いてから書込が走ると、未読のファイルにも O_CREAT | O_TRUNC が適用される。O_NOFOLLOW は通常ファイルを拒まない。D6 の既存原本同士の並行マージとは異なり、初回作成が未読の利用者ファイルを消す。排他作成は前回の明示指示。
  - 満たされていない条件: 不在からの新規作成は、書込先を開く瞬間にも不在の場合だけ成功すること。
  - 修正先: 実装
  - 推奨: 不在分岐だけ O_CREAT | O_EXCL と既存の安全フラグで開き、競合は書かず既存の1行通知に流す。既読原本の更新は現行どおりとする（規則 2、D6）。

- **[C-5] CRLF の末尾空行が追記の前に移動する**
  - 場所: `src/shared/failure-patterns.ts:333–342`
  - 根拠: 現行ソースを新規ロードして実マージを実行。`# x\r\n\r\n` に A を追加すると `# x\r\n\r\nA | propose, review | foo | alpha | 2026-12-17\n` になった。LF 版は `# x\nA …\n\n`。split 後の `\r` は空文字でないので末尾探索が止まり、新しい行の終端も LF になる。前回指示の「既存の行区切り・末尾空行を保持」を満たさない。
  - 満たされていない条件: 行を追加するときも元の終端列を末尾に残し、LF と CRLF で同じ位置に挿入すること。
  - 修正先: 実装
  - 推奨: 既存本文の末尾改行列を CRLF または LF 単位で切り分け、本文とその列の間に元の改行形式で新規行を挿入する（規則 1、他行不変）。

- **[C-7] seed の保持を検査する対象が2か所欠けた**
  - 場所: `test/shared-failure-patterns.test.ts:122–144,151–162`、`openspec/failure-patterns.md:3–4`
  - 根拠: 実データと依頼原文の最初の2型にはともに `show-report-digest-at-run-end` がある。SEED_ROWS は両方とも先頭2件しか要求せず、この履歴が消えて回数が3から2に減っても通る。前回の全件一致から追記を許す変更は必要だが、当初の集合の削除を許す理由はない。日付も `2026-99-99` を通す形式検査のみ。前回指定の包含・有効日付検査になっていない。初期履歴の検査の説明のない弱体化を停止条件とした。
  - 満たされていない条件: 通常の追記を許しながら、初期の各 change 名をすべて保持し、実在する保存日が読めることを検査すること。
  - 修正先: 実装（既存テスト）
  - 推奨: 既存の seed 検査で先頭2型の期待集合に `show-report-digest-at-run-end` を戻し、日付は暦日として往復一致を確認する。全ファイルの固定比較には戻さない（規則 1、A6）。

#### WARNING
- **[W-2] 供給行の描画が二重**
  - 場所: `src/shared/failure-patterns.ts:372`、`src/commands/apply-prompt.ts:196`
  - 根拠: 両方が `- 名前: 避け方` を独立して組み立てる。現状の表示は一致する。
  - 修正先: 実装
  - 推奨: 既存の節組み立てに見出しと注意文を渡し、行の描画を共用する（規則 4）。
- **[W-3] 日付を完了時に一括取得する**
  - 場所: `src/verify/register.ts:765,870–873,1262`
  - 根拠: 保持するのは本文のみ。日付境界をまたぐと前日の保存にも完了日が付く。
  - 修正先: 実装
  - 推奨: 保存成功ごとに本文とその時点のローカル日を保持してマージする（規則 2、D2）。
- **[W-4] モードの否定文も通る**
  - 場所: `src/shared/failure-patterns.ts:214–215`
  - 根拠: `- モード: 再検証ではない` で実関数が2行を返した。正式な通常モードでは起きない。
  - 修正先: 実装
  - 推奨: 値を再検証単独または定型の前回レポート注記付きに限定する（規則 2、D4）。
- **[W-5] 中断テストが前回 C-3 のイベント順を通らない**
  - 場所: `test/verify-report-failure-patterns.test.ts:125–132,293–308`
  - 根拠: 成功時は二段階だが、中断時は直接 settled(true) を送る。before(completed) で書いてしまう旧実装でもこの中断検査を通る。現実装の中断処理自体は正しい。
  - 修正先: 実装（既存テスト）
  - 推奨: 既存の自動保存後中断のケースで before(completed) を settled(true) の直前に送って原本不変を確認する（規則 1、前回 C-3）。

#### SPEC
なし。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 未追跡の英語化パッチ**（参考: SUGGESTION / 置き理由: 次の候補）
  - 場所: `spirits-apply-english.patch:1`
  - 理由: 基点直前から基点への diff と patch-id が同じ `e18ed65898862b9f999617b36b613a7e82a7a274`。本変更に含めずそのまま残す（規則 5）。

### 未検証の項目
なし。隔離 HOME で全スイートを順次実行。モデル指示は同梱本文とテンプレート検査を照合し、新版で外部モデルを起動したとは扱わない。

### 意図からの照合
- 辿れる: A1–2 に S-1 の同梱本文・仕様、A3 に読取の区別、保存先・終了境界・一意性・行末・再試行・時計注入廃止、A4–5 に root 共有と D3、A6 に実 seed 検査が対応。変更外の供給と4言語 README・設計文書の対応は前回結論を継承。自動生成 HTML・進行ログは openspec 配下。禁止された追加機能なし。次の候補は X-1 のみ。
- 行数: Anchor 6、やること8、やらないこと7、完了条件7、計28/60行。超過なし。

### verify1 との突き合わせ
今回は verify1 のパス指定なしのため省略。前回の深い検証 d-verify1.md のみを再検証に使用した。

### 失敗の型
ファイルの実体の確認 | propose, review, apply | 末端だけでなく保管ディレクトリの実体も許可範囲内か確認する。 | C-1
ファイルの実体の確認 | propose, review, apply | 不在と読取失敗を区別し、未読の原本を上書きしない。 | C-2
完了確定前の書き込み | review, apply | 中断や継続が可能なイベントでは候補だけを保持し、最終結果が確定してから反映する。 | C-3
同一バッチ内の重複 | review, apply | 新規に受理したキーも同じ処理中の重複判定に含める。 | C-4
CRLF の改行 | propose, review, apply | 行の置換と追加の両方で元の改行列と末尾の空行を保つ。 | C-5
一時失敗のキャッシュ | review, apply | 解決失敗を永続化せず次回の処理で再試行できるようにする。 | C-6
更新される実データの固定比較 | review, apply | 初期集合の保持と仕様で許される追記や更新を区別して検査する。 | C-7

### 次の手順
FAIL。下記の残件だけを apply で直し、このレポートを指定して再検証する。

### 修正指示
~~~text
/skill:openspec-apply-change add-failure-patterns
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。src/ と test/ は packages/spirits/ 基準。

## 実装を直す
- [C-2] `src/verify/register.ts:869–877`、`src/shared/regular-file.ts:148`：不在分岐の作成は開く瞬間にも不在である必要がある。既存の安全フラグに O_CREAT | O_EXCL を使った排他作成とし、競合は書かず既存の1行通知へ流す（規則 2）。
- [C-5] `src/shared/failure-patterns.ts:333–342`：CRLF 追記で末尾空行が移動する。既存末尾の改行列を CRLF または LF 単位で分離し、その直前に元の改行形式で新規行を挿入する（規則 1）。
- [C-7] `test/shared-failure-patterns.test.ts:122–162`：当初の change 集合をすべて保持し実在日を検査する。既存の先頭2型の期待集合に show-report-digest-at-run-end を戻し、日付は暦日として往復一致を確認する。追記は許す（規則 1）。
## 直さないもの
- 次の候補: W-2、W-3、W-4、W-5、X-1
## 完了したら
- `openspec validate add-failure-patterns --strict` と隔離 HOME で `bash scripts/test-clean-env.sh check test`、`bash scripts/test-clean-env.sh install tmux-verify` を実行し、項目ごとに変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~