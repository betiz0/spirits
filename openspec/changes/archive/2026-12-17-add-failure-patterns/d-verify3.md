## Deep Verification Report: add-failure-patterns

- 検証対象: dc57e3bbb14dbccafe1c23a4634563fe5fe70f32..dc57e3bbb14dbccafe1c23a4634563fe5fe70f32（未コミット変更: あり、既定 main）
- テストコマンド: `HOME=/tmp/spirits-check-fp-1f102faf bash scripts/test-clean-env.sh`（check、test、install、tmux-verify の順）
- strict 検証: `openspec validate add-failure-patterns --strict`（成功、exit 0）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし、git show と一致）
- verify1 レポート: なし
- モード: 再検証（前回レポート: openspec/changes/add-failure-patterns/d-verify2.md）

### 判定
PASS WITH WARNINGS

前回の修正対象 C-2、C-5、C-7 は解消。前回「直さないもの」の W-2〜W-5 は未解消。追記時に既存の行や末尾空行を移動する問題とは別に、最終改行のない CRLF 原本で新規の区切りだけ LF になる（W-6）。archive に進める。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功、spec-driven、全成果物 done、3 delta |
| テスト | check 成功、Bun 成功 2382 / 失敗 0（160 files、10779 expect）、install 132/0、tmux-verify 185/0。過去ログ不使用 |
| 規約検査 | 成功 9 ID / 失敗 0（全テスト内） |
| 未検証 | なし |
| 要件 | 意図どおり 8 / 全 8 |
| シナリオ | 挙動を確認 32 / 全 32、テストが実質的 29 / 全 32。前回の不足4件中、初期集合の検査が解消。追記末尾・遅い中断・外部への副作用の検査範囲は従前どおり |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件 |
| 継ぎ目 | 追加 3 件（Decision あり 3 / なし 0）、対価が未実現 0 件 |
| 重複 | 新たな重複 1 件（基点比、W-2 継続。ARCH-DUP 対象群 0） |
| タスク | 完了 14 / 全 14。1.2、3.2、5.2 の前回残件を確認 |
| 指摘 | CRITICAL 0、WARNING 5、SPEC 0 |

前回も同一 HEAD の未コミット状態であり、HEAD 間の差分から前回の作業ツリーは復元できない。前回の対象・指摘位置から `src/shared/regular-file.ts`、`src/verify/register.ts`、`src/shared/failure-patterns.ts`、`test/shared-failure-patterns.test.ts` と各警告の経路を再検証した。変更のない供給・文書・モデル指示等の結論は前回から継承し、判定は再集計した。差分確定後と判定前の指紋はともに `1f102faf0ae5958bd44139bc7116004032dc06da3a5476258003e3f8cb35c52d`。以下 `src/` と `test/` は `packages/spirits/` 基準。

### 前回指摘の再検証
| ID | 状態 | 根拠 |
|---|---|---|
| C-2 | 解消 | `src/verify/register.ts:864–885` で unreadable は通知して終了、absent だけが排他作成へ進む。`src/shared/regular-file.ts:153–167` は O_WRONLY・O_CREAT・O_EXCL・O_NOFOLLOW・O_NONBLOCK で開き、競合ならハンドルを得ず false。切り詰めも再試行もなく1行通知。成功時は finally で閉じる。既読時だけ従来の更新。競合はフラグと分岐の確認で、実ファイルへの競合書込みは行っていない。 |
| C-5 | 解消 | `src/shared/failure-patterns.ts:335–352` は末尾探索で空文字と CR をともに飛ばす。作業ツリーの現行ソースを Bun で変換してメモリ上で実関数を実行し、前回の `# x\r\n\r\n` が `# x\r\nA | propose, review | foo | alpha | 2026-12-17\r\n\r\n` となること、LF でも同位置で末尾2改行が残ることを確認。古いモジュールを返した REPL のキャッシュは証拠から除外した。 |
| C-7 | 解消 | `test/shared-failure-patterns.test.ts:122–171` は先頭2型とも `show-report-digest-at-run-end` を含み、3・3・6件の初期名すべてを実ファイルの解析結果に対して包含検査。追加は許容し、暦日の再構成と元文字列の一致を検査。実 seed ケースも成功。 |
| W-2 | 未解消 | 2か所の描画ループが残る。 |
| W-3 | 未解消 | 成功時には本文のみを保持し、日付は完了時に1回取得。 |
| W-4 | 未解消 | モード判定は前方一致のまま。 |
| W-5 | 未解消 | 中断ケースは before(completed) を経由しない。 |

前回の未解消 SPEC はなし。以前に解消した C-1、C-3、C-4、C-6、W-1、S-1、S-2 の結論は継承。今回の修正で検査の削除・緩和、許可表変更、外部依存追加は認めない。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 共有の保管解決・行型・解析・マージ・選択 | 境界 | `src/shared/failure-patterns.ts:46–97,176,290,362`、`src/shared/regular-file.ts:61,153` | D1–3、D6–8 | ARCH-SPIRITS-LAYER、ARCH-DUP | W-2、W-4、W-6 |
| N-2 | ステップ別の before_agent_start 購読 | 境界・拡張点 | `src/harness/openspec/failure-patterns.ts:66–100`、`src/index.ts:455` | D3、D5 | ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY | なし |
| N-3 | CLI の ProjectRootReader を entry で共有 | 境界 | `src/verify/change-root.ts:74–112`、`src/index.ts:302,384,456,473` | D3、D5、D6 | ARCH-SPIRITS-LAYER | なし |

排他作成は既存 regular-file 境界に具体操作を足したもの。新しい実装切替・層・抽象型はない。共有処理は3兄弟層が利用し、ステップ購読は4工程に供給する。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の正本・検査に弱体化なし。

### 指摘

#### CRITICAL
なし。

#### WARNING
- **[W-2] 供給行の描画が二重**
  - 場所: `src/shared/failure-patterns.ts:382`、`src/commands/apply-prompt.ts:196`
  - 根拠: 独立節と塊がそれぞれ `- 名前: 避け方` を組み立てる。現在の表示は一致する。
  - 修正先: 実装
  - 推奨: 既存の節組み立てに見出しと注意文を渡し、行の描画を共用する（規則 4）。
- **[W-3] 保存日を完了時に一括取得する**
  - 場所: `src/verify/register.ts:765,872–875,1268`
  - 根拠: 保存から完了までに日付が変わると、前日に保存した本文にも完了日が付く。
  - 修正先: 実装
  - 推奨: 保存成功時のローカル日を各本文と一緒に保持し、マージに使う（規則 2、D2）。
- **[W-4] モードの否定文も通る**
  - 場所: `src/shared/failure-patterns.ts:214–215`
  - 根拠: `startsWith` は `再検証ではない` も受理する。定型の通常モードでは発生しない。
  - 修正先: 実装
  - 推奨: 再検証単独または定型の前回レポート注記付きだけを受理する（規則 2、D4）。
- **[W-5] 遅い中断のイベント順をテストしていない**
  - 場所: `test/verify-report-failure-patterns.test.ts:125–132,293–308`
  - 根拠: 中断テストは直接 settled(true) を送るため、before(completed) で早期に書いてしまう実装でも通る。現実装は settled で破棄する。
  - 修正先: 実装（既存テスト）
  - 推奨: 自動保存後の中断ケースで settled(true) の直前に before(completed) を送り、原本不変を確認する（規則 1）。
- **[W-6] 最終改行のない CRLF 原本に新しい LF が混ざる**
  - 場所: `src/shared/failure-patterns.ts:344–351`、`test/shared-failure-patterns.test.ts:278–293,333–342`
  - 根拠: 実 seed を CRLF 化して最終改行だけ除き、新名を追記すると `2026-12-15\nA | …` となった。挿入位置の直前の要素だけを見るため、末尾に区切りがないと既存の CRLF を推定できない。既存の区切りも末尾空行も失われず、新行の読取・回数や原本の他行は変わらない。C-5 の空行移動とは異なり、仕様に定めのない新規区切りの表記の問題。
  - 修正先: 実装
  - 推奨: 最終行に改行がなければ直近の既存の改行形式を挿入する区切りに使い、最終改行なしを維持する（規則 4）。

#### SPEC
なし。

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 未追跡の英語化パッチ**（参考: SUGGESTION / 置き理由: 次の候補）
  - 場所: `spirits-apply-english.patch:1`
  - 理由: `main^..main` と同じ patch-id `e18ed65898862b9f999617b36b613a7e82a7a274` を再確認。本変更には含めず残す（規則 5）。

### 未検証の項目
なし。全4スイートを隔離 HOME で実行した。モデル指示については前回の本文・テンプレート照合の結論を継承し、新たな外部モデル実行を証拠にはしていない。

### 意図からの照合
- 辿れる: 排他作成と競合時の1行通知は A3・記録失敗時の完了条件、末尾空行保持は A3・他行不変、初期集合と日付の検査は A6。A1–2 の再検証本文、A4–5 の供給、文書は前回の結論を継承。やらないことに反する変更なし。次の候補は X-1 のみ。
- 行数: Anchor 6、やること 8、やらないこと 7、完了条件 7、計 28/60 行。超過なし。

### verify1 との突き合わせ
verify1 のパス指定なしのため省略。再検証対象は `d-verify2.md`。

### 失敗の型
ファイルの実体の確認 | propose, review, apply | 不在からの新規作成は排他的に開き、確認後に現れた未読の原本を上書きしない。 | C-2
CRLF の改行 | propose, review, apply | 行の追記では LF と CRLF の双方で元の末尾空行を末尾に保つ。 | C-5
更新される実データの固定比較 | review, apply | 追記を許しながら初期集合の全要素の保持と日付の暦日としての妥当性を確認する。 | C-7

### 次の手順
PASS WITH WARNINGS。archive に進める。

### 修正指示
必須の修正、文書のみの修正、利用者の判断が要る項目はいずれもないため、apply 用の文は作成しない。

直さないもの: W-2、W-3、W-4、W-5、W-6、X-1。