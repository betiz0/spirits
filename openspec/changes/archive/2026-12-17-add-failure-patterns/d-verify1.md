## Deep Verification Report: add-failure-patterns

- 検証対象: dc57e3bbb14dbccafe1c23a4634563fe5fe70f32..dc57e3bbb14dbccafe1c23a4634563fe5fe70f32（未コミット変更: あり、既定 main）
- テストコマンド: `HOME=/tmp/spirits-check-fp-659f4f8c bash scripts/test-clean-env.sh check test`、同じ HOME で `bash scripts/test-clean-env.sh install tmux-verify`
- strict 検証: `openspec validate add-failure-patterns --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更: なし、git show と全文一致）
- verify1 レポート: `openspec/changes/add-failure-patterns/verify1.md`
- モード: 通常

### 判定
FAIL

全スイートは成功したが、保管先の境界、既存データの保護、正常終了の確認に欠陥がある。通常の記録でも空行が増え、次回の全テストが失敗する。archive 不可。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功（spec-driven、3 delta） |
| テスト | Bun 成功 2382 / 失敗 0（160 files、10749 expect）、install 132/0、tmux-verify 185/0、check exit 0。過去ログ不使用 |
| 規約検査 | 成功 9 ID / 失敗 0（全テスト内、SHALL を必須として集計） |
| 未検証 | なし |
| 要件 | 意図どおり 3 / 全 8（供給、名前一覧、再検証節。保管形式・更新・失敗通知・塊の経路境界・読み取り専用には反例） |
| シナリオ | 挙動を確認 27 / 全 32、テストが実質的 28 / 全 32（指示本文の検査を含む） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 0 件（基点と同一内容の未追跡パッチは別記） |
| 継ぎ目 | 追加 4 件（Decision あり 3 / なし 1）、対価が未実現 0 件 |
| 重複 | 新たな重複 1 件（ARCH-DUP 対象群は 0） |
| タスク | 完了チェック 14 / 全 14、実装箇所あり。1.2、3.1、3.2、5.2 は下記の条件を満たさない |

作業ツリー指紋は差分確定後と判定前とも `659f4f8cff43cbc444bf1462b6bafbe26a7999adba467c4d2a194778ac8d2ccf`。以下の `src/` と `test/` は `packages/spirits/` 基準、変更成果物は `openspec/changes/add-failure-patterns/` 基準。

### 継ぎ目一覧
| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 行形式、選択、マージ、行のデータ型 Stored/ReportedFailurePattern・FailurePatternStage を共有 | 境界 | `src/shared/failure-patterns.ts:45,73,87,264` | D1–3、D6–8 | ARCH-SPIRITS-LAYER、ARCH-DUP | C-1、C-4、C-5 |
| N-2 | FailurePatternPromptOptions と step・briefing 読み取り、before_agent_start 購読 | 境界・拡張点 | `src/harness/openspec/failure-patterns.ts:51–100`、`src/index.ts:455` | D3、D5 | ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY | W-2 |
| N-3 | CLI からの ProjectRootReader を entry で共有し commands・verify・harness に渡す | 境界 | `src/verify/change-root.ts:57–95`、`src/index.ts:302,384,456,473` | D3、D5、D6 | ARCH-SPIRITS-LAYER | C-6 |
| N-4 | VerifyReportDeps に保存日を差し替える関数を公開 | 拡張点 | `src/verify/register.ts:366,472,831` | なし（D4 は本文保持、D2 は日付の意味のみ） | ARCH-SPIRITS-LAYER | S-2 |

N-1 の行型と N-2 の引数は値の形であり単一実装の抽象基底ではない。N-1 の選択を通常ステップと塊が共有し、N-2 は4ステップを分岐、N-3 は3層から利用。N-4 は日付を変えるテストで利用。保存イベントは既存購読の拡張。新しい層・ディレクトリ・外部依存・ホスト変更なし。ARCH-LAYER、ARCH-LAYER-UNKNOWN、ARCH-REPL、ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-SRC-DEV、ARCH-RESOLVE、ARCH-CYCLE、ARCH-DUP の許可表・検査・例外に変更なし。循環 []、重複基数 0 で再記録差分不要。既存テストの版番号と購読数の更新は新しい本文・購読に対応する等値比較で、削除・弱体化なし。

### 指摘

#### CRITICAL
- **[C-1] `openspec/` が外部へのリンクだとプロジェクト外のファイルを読み書きする**
  - 場所: `src/shared/failure-patterns.ts:168–180`、`src/verify/register.ts:829–838`、`src/commands/apply-prompt.ts:190–194`、`src/shared/regular-file.ts:26–32,111–116`
  - 根拠: CLI がルート P を返し `P/openspec` が外部 D へのリンクなら、join したパスの末端は D の通常ファイル。O_NOFOLLOW は末端しか拒否しない。供給ではその内容がプロンプトに入り、記録では D のファイルを作成・切り詰めできる。塊の既存文書用の中間経路検査をこのブロックは通らない。`specs/failure-patterns/spec.md:10`、`specs/spirits-apply/spec.md:6` に反する。
  - 満たされていない条件: 読み書きの前に保管ディレクトリの実体が解決済みルートの内側にあると確認していない。
  - 修正先: 実装
  - 推奨: 共通の保管先解決でルートと openspec ディレクトリの実体を照合し、外へ出る経路を開かず、供給は空、記録は失敗通知にする（規則 2、D6）。

- **[C-2] 既存ファイルの読み取り失敗を不在扱いし、原本を消せる**
  - 場所: `src/verify/register.ts:830–839`、`src/shared/regular-file.ts:26–43,111–116`、`src/shared/failure-patterns.ts:272`
  - 根拠: 読み取り失敗は原因によらず undefined。所有者に書き込み権だけある既存ファイルでは O_RDONLY が失敗し、新規用本文を作り、O_WRONLY|O_CREAT|O_TRUNC が成功する。旧行をすべて失い、通知も出ない。リンクとディレクトリで書き込み自体が拒否されるテストだけでは証明できない。
  - 満たされていない条件: 新規作成は ENOENT のときだけ、既存ファイルは通常ファイルと確認して原本を読み切ったときだけ更新できること。
  - 修正先: 実装
  - 推奨: 記録用の読み取りで不在とその他の失敗を区別し、不在時だけ排他的に新規作成、既在の読取失敗は書かず既存の1行通知へ送る（規則 2、D6）。

- **[C-3] 中断の有無が確定する前に記録が確定する**
  - 場所: `src/verify/register.ts:1061–1082,1126–1140`、`test/verify-report-failure-patterns.test.ts:109–115,278–295`
  - 根拠: `agent_before_settle(completed)` で保持を消費して書き込む。固定ホスト `packages/spirits/node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js:1673–1692,2133–2143,755–762` はこのハンドラの待機中にも中断を受け、後で `agent_settled(aborted:true)` を発火できる。さらに before 境界から継続もできる。後で保持を捨てても書いた行は残る。テストは正常時に before しか送らず、中断時には before を飛ばしている。
  - 満たされていない条件: 最終 outcome の成功と実際の `aborted !== true` が揃うまで保管に副作用を出さないこと。
  - 修正先: 実装
  - 推奨: before では outcome を保持するだけにし、`agent_settled` で最終成功かつ非中断のときだけ成功本文を一度反映する。既存テストの正常・中断のイベント列をこの二段階に合わせる（規則 1、A3・やらないこと、tasks 3.1）。

- **[C-4] 同じ新規名の複数行が別々の型として残る**
  - 場所: `src/shared/failure-patterns.ts:274–289,315–322`
  - 根拠: 同じ型に当たる C-1、C-2 を1件1行で報告できる。実関数に `A | apply | foo | C-1` と `A | review | bar | C-2` を渡すと空の保管に A が2行できた。追加分を rows に登録していない。次の change は先頭だけを更新し、一覧や選定には両方残る。
  - 満たされていない条件: 同一レポート内でも trimmed 完全一致の名前につき保管行は1行であること。
  - 修正先: 実装
  - 推奨: マージ中に初めて追加した名前もその場で既知にし、同じ本文の後続同名行は最初の工程・避け方を保って重ねて追加しない（規則 1、A3）。

- **[C-5] 既存行を更新するたびに末尾の空行が増える**
  - 場所: `src/shared/failure-patterns.ts:272,293–305`、`test/shared-failure-patterns.test.ts:268–307`
  - 根拠: 実際の seed 本文をメモリ上で既存名1件だけ更新したところ末尾 `2026-12-15\n` が `2026-12-15\n\n` になった。split が保持した終端の空要素にさらに LF を加えるため。逆に追加時は末尾の空行を全削除する。既存テストは特定の行番号だけを比較する。
  - 満たされていない条件: 対象行以外の空行・終端を含む既存本文を変更しないこと。
  - 修正先: 実装
  - 推奨: 元の行区切りと末尾を保持して対象行を置換し、新規行を足すときだけ必要な区切りを補う（規則 1、完了条件）。

- **[C-6] CLI の解決失敗で記録が無通知のまま以後も停止する**
  - 場所: `src/verify/change-root.ts:85–94`、`src/verify/register.ts:826–829`、`test/verify-report-change-root.test.ts:149–164`
  - 根拠: 最初の供給時に list がタイムアウトすると undefined の Promise が固定される。その後の対象固定と保存が成功しても、型を含む報告を root 未解決で黙って捨てる。再試行しないことをテストでも固定している。読者を渡していない場合とは異なり、本番は `src/index.ts:473` で渡す。
  - 満たされていない条件: 保存済みの有効な型を記録できない場合は1行知らせ、次の対象 run で解決し直せること。
  - 修正先: 実装
  - 推奨: 解決失敗を後続 run にキャッシュせず、設定済み reader が記録時に root を返せなければ既存の通知経路へ送る。失敗を永続化する期待値も修正する（規則 1、決めたこと6）。

- **[C-7] 正常な保管更新がこのリポジトリの全テストを壊す**
  - 場所: `test/shared-failure-patterns.test.ts:122–148`、`openspec/failure-patterns.md:3–5`
  - 根拠: 実ファイルの全行を初期3件の固定配列と完全一致させている。実マージにより既存名へ add-failure-patterns を加えただけで changes と date が変わり、この比較は偽になる。4件目の追加だけでも同じ。現在の成功は初期状態に限られる。
  - 満たされていない条件: 既定3型の可読性を検査しながら、仕様で要求した通常の記録後にも検査が通ること。
  - 修正先: 実装（既存テスト）
  - 推奨: 実保管から各 seed を名前で引き、工程・避け方・当初の change 集合の包含・有効な最終日を検査し、追記と日付更新を許す。初期値の完全一致は固定 fixture に限定する（規則 1、A3・A6・完了条件）。

#### WARNING
- **[W-1] Decision 3 が名前一覧にも 10/5 選定を要求している**
  - 場所: `design.md:33`
  - 根拠: 同じ段落の「工程・件数で絞らない」と「供給節と名前一覧は同じ 10/5 選定を使う」が矛盾。実装は正しく全名を列挙する。
  - 修正先: 文書のみ
  - 推奨: 10/5 を共有するのは3工程の独立節と塊の固定分と明記する（規則 1、A5）。
- **[W-2] 名前と避け方の行組み立てが二重化**
  - 場所: `src/shared/failure-patterns.ts:335`、`src/commands/apply-prompt.ts:196`
  - 根拠: 同じ `- 名前: 避け方` の反復が2か所にあり、表記変更を片側で行うと通常 apply と塊で異なる。現在の出力は同じ。
  - 修正先: 実装
  - 推奨: 既存の供給節組み立てに見出しと注意文を渡し、行の描画だけ共用する（規則 4）。
- **[W-3] 保存日を保存時でなく完了時に採る**
  - 場所: `src/verify/register.ts:751,831,1216,1307`
  - 根拠: 保持するのは本文だけ。日付をまたぐと、その前の保存にも後の完了日がまとめて付く。
  - 修正先: 実装
  - 推奨: 成功本文と一緒に各保存時のローカル日付を保持してマージに渡す（規則 2、D2）。
- **[W-4] モード判定が再検証の否定文も受理する**
  - 場所: `src/shared/failure-patterns.ts:194–195`
  - 根拠: `- モード: 再検証ではない` でも実関数は型を返した。正式な通常モードでは起きないが、壊れた値を拒否できない。
  - 修正先: 実装
  - 推奨: 再検証という値単独か定型の前回レポート注記付きに限定する（規則 2、D4）。

#### SPEC
- **[S-1] 複数工程の区切りが未指定で、指示どおりの行を失い得る**
  - 場所: `specs/sprt-opsx-verify-deep/spec.md:28`、`specs/failure-patterns/spec.md:10`、`src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:244,400`、`src/shared/failure-patterns.ts:115–122`
  - 根拠: 四項目間の区切りは指定しているが、工程内は `propose / review / apply` の列挙だけ。実関数で `A | propose / review | foo | C-1` は0件。依頼の seed と parser はカンマ区切り。
  - 修正先: spec と同梱スキル
  - 推奨: 両形式で複数工程は `, ` で並べると明記し、同梱テンプレートにも同じ例を置く（規則 1、A6）。
  - 判断: 決定
- **[S-2] 日付差し替え用の公開オプションに Decision がない**
  - 場所: `src/verify/register.ts:366,472`、`test/verify-report-failure-patterns.test.ts:70–75`、`design.md:35–36`（N-4）
  - 根拠: D4 は成功本文と境界の判断で、テストから時計を切り替える公開依存を選んだ判断ではない。異なる日付のマージは既に純粋関数の引数で検証できる。
  - 修正先: 実装
  - 推奨: 専用の時計注入を取り除き、既存の統合テストは実際の保存日を照合し、日を変える検証は既存のマージテストで維持する（規則 4）。
  - 判断: 決定

#### SUGGESTION
なし。

### 判定に数えない指摘
- **[X-1] 前回の英語化パッチが未追跡**（参考: SUGGESTION / 置き理由: 次の候補）
  - 場所: `spirits-apply-english.patch:1`
  - 理由: `git patch-id --stable` が基点の直前から基点への diff と同じ `e18ed65898862b9f999617b36b613a7e82a7a274`。今回の実装でない。所有者の作業物として残し、今回の変更には含めない（規則 5）。

### 未検証の項目
なし。全スイートを実行した。モデルの指示は同梱本文とテンプレート検査を根拠とし、新版での実モデル再検証を実行したとは扱っていない。

### 意図からの照合
- 辿れる: A1–2＝同梱 SKILL 1.18 と本文テスト、A3＝shared と verify の保持・記録・通知および保存テスト、A4–5＝index、change-root、harness、apply-prompt、定数と各テスト、A6＝seed と実ファイル検査。README 4言語・`docs/spirits-design.md:145–146,230,239` は文書完了条件。自動生成 HTML と進行ログは openspec 配下で逆検査から除外。次の候補は X-1 のみ。意図にない別機能の追加なし。中断時の記録禁止違反は C-3。
- 行数: Anchor 6、やること8、やらないこと7、完了条件7、計28/60行。未決事項3行を含めても31行。
- シナリオ照合: failure-patterns 13/17。seed・壊れ行・不在、単独新名、節なし・なし・通常、フェンス引用、工程別4件、名前のみ2件、書込拒否の通知は確認。既存名・再保存で他行不変、終了境界、既在で読めない場合に反例（35、40、54、102行）。最後のリンク・ディレクトリ自体のテストは実質的だが読取不可の通常ファイルを網羅しない。spirits-apply 7/7 は列挙された固定順・context・有無・欠落・change 内の経路・他ステップを確認。新しい保管経路の親は要件本文に対して C-1。deep 7/8 は保存手段・製品更新・再検証5件を本文、本文テストと自動保存経路で確認。読み取り専用の副作用境界には C-1。テストの不足は他行全体の比較2件、終了順序、読取専用の外部副作用の計4件。旧 MODIFIED 要件のシナリオ見出しは両方とも全て残る。
- 保存経路は tool 成功と auto の written（fallback 含む）を保持し、通常・既定 verify・store 指定・error を除外。候補の選別・日付10件→回数5件は実関数と11件のテストで確認。名前一覧は6件でも絞らない。塊の二重供給は両ハンドラを同時登録したテストで拒否。並行更新は D6 が明示した last-write-wins の範囲で、ロックは要求しない。

### verify1 との突き合わせ
verify1 の archive 可には同意しない。唯一の提案は X-1 として由来を確認し、削除は採らない。C-1、C-2、C-6 は末端リンク拒否と正常な root 解決だけでは保証できず、C-3 は host の二つのイベントを一つと扱ったため見逃した。C-4、C-5、C-7 は初期データ単発の成功と行単位比較では分からない。W-1～4、S-1～2 は実装箇所の対応だけでなく、文言間の比較・境界入力・公開依存の棚卸しで検出した。

### 次の手順
FAIL。下記だけを apply で直し、このレポートを前回の深い検証として再検証する。

### 修正指示
~~~text
/skill:openspec-apply-change add-failure-patterns
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。src/ と test/ は packages/spirits/ 基準。

## 決めた事項
- [S-1] specs/sprt-opsx-verify-deep/spec.md:28、specs/failure-patterns/spec.md:10、src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:244,400：複数工程は `, ` 区切りと明記し例も合わせる（規則 1）。
- [S-2] src/verify/register.ts:366,472：専用の時計注入を除き、既存統合テストは実際の保存日を確認し、異なる日付の検証は既存マージテストで保つ（規則 4）。
## 実装を直す
- [C-1] src/shared/failure-patterns.ts:168：共通の保管先解決で openspec の実体が解決済みルート内か確かめ、外部は開かず供給は空、記録は失敗通知とする（規則 2）。
- [C-2] src/verify/register.ts:830：不在だけを排他的な新規作成扱いとし、既存の通常ファイルを読み切れなければ書かず1行通知する（規則 2）。
- [C-3] src/verify/register.ts:1061,1140：before の outcome を保持し、agent_settled で最終成功かつ非中断のときだけ一度記録する。test/verify-report-failure-patterns.test.ts:109 の既存イベント列も合わせる（規則 1）。
- [C-4] src/shared/failure-patterns.ts:284：同一本文内で既に追加した名前を既知とし、最初の行を保って重複追加しない（規則 1）。
- [C-5] src/shared/failure-patterns.ts:272,301：既存の行区切り・末尾空行を保持し、新規行に必要な区切りだけ補う（規則 1）。
- [C-6] src/verify/change-root.ts:92、src/verify/register.ts:828：root の解決失敗を後続 run に固定せず、記録時の解決失敗は1行通知する。test/verify-report-change-root.test.ts:149 の失敗固定の期待値を合わせる（規則 1）。
- [C-7] test/shared-failure-patterns.test.ts:124：実保管では各 seed の工程・避け方・当初の change 集合の包含・有効な日付を確認し、仕様上の追記・更新を許す（規則 1）。
## 文書を直す
- [W-1] design.md:33：10/5 を共有するのは3工程の独立節と塊固定分。深い検証の名前一覧は全件と統一する（規則 1）。
## 直さないもの
- 次の候補: W-2、W-3、W-4、X-1
## 完了したら
- openspec validate add-failure-patterns --strict と隔離 HOME で bash scripts/test-clean-env.sh check test、bash scripts/test-clean-env.sh install tmux-verify を実行し、項目ごとに変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~