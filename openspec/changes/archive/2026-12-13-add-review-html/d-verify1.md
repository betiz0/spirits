## Deep Verification Report: add-review-html

- 検証対象: `401f5adf573f5d0f2a5cdb7d040ef0b73b907ccf` (origin/main の merge-base)..`401f5adf573f5d0f2a5cdb7d040ef0b73b907ccf` (HEAD)、未コミット変更あり。対象の検証レポートは実装証拠から除外。
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh` を実行。全体実行の時間上限で中断した tmux スイートは `bash scripts/test-clean-env.sh tmux-verify` で先頭から再実行し、`check` も同じ隔離環境で単独再実行した。
- strict 検証: `openspec validate add-review-html --strict` 成功。`status` / `instructions apply` も成功。現行 spec の MODIFIED 対象 2 要件と既存 7 シナリオの見出しが保持され、新 capability の同名本仕様は未作成。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし）。
- verify1 レポート: `openspec/changes/add-review-html/verify1.md`（Phase C で開いた）。
- モード: 通常。検証開始時と判定直前の作業ツリーの指紋は一致。`suite-run.log` による補完なし。

### 判定
**FAIL / BLOCKED — archive 不可。** 全スイートは通ったが、選択を切り替えると取り消した案が修正指示に残る。加えて、引用・選択肢の読み取り、暗黙のコピー、ファイルの書き込み境界に問題がある。規約と設計の未決着も残る。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2101 成功 / 0 失敗（144 ファイル、9435 expect）。installer 97 成功 / 0 失敗、tmux 185 成功 / 0 失敗。Biome・2 つの型検査も成功 |
| 規約検査 | 正本の機械検査 8 規約で報告 0。実リポジトリ検査で循環 0、重複基数 0。`ARCH-LAYER-UNKNOWN` の本文と検査の差は別途 C-8 / S-1 |
| 未検証 | 拒否で残ったスイートなし。実ブラウザとモデル生成の観測範囲は下記 |
| 要件 | 要件全体が意図どおりと確認 6 / 全 12（ADDED 10、MODIFIED 2）。一部不一致・未観測の要件は 6 |
| シナリオ | 挙動を確認 40 / 全 46、既存テストのアサーションがシナリオを直接または組み合わせで押さえるもの 25 / 全 46 |
| spec 外の変更 | 挙動変化あり 1 件（明示操作前のコピー）/ なし 0 件。下記の既知の逸脱は各要件へ紐付け |
| 継ぎ目 | 追加 14 群（Decision あり 13 / なし 1）、対価が未実現 2 群 |
| 重複 | 新たな意味上の重複 7 件（機械判定の同一本文の重複は 0） |
| タスク | チェック済み 19 / 全 19、未チェック 0。全タスクに対応物はあるが、一部の完了条件は未充足（C-1〜8、W-2〜4） |

### 要件・シナリオの照合
行は各 delta spec の行番号。数は「挙動を確認 / 全数」「テストが実質的 / 全数」。対話 run は fake host の実行と本番の登録順の追跡、HTTP は実待ち受け、ブラウザ用コードは生成した module を最小 DOM で実行した結果とソースで判断した。PC・スマホでの実機操作とは区別する。

| 要件 | 挙動 | テスト | 確認経路・不足 |
|---|---:|---:|---|
| 作成（review:9） | 6/6 | 4/6 | `input → agent_end → before_settle → settled`、中断 / error / settle 前は書かない。実待ち受けと URL 通知を同じケースで確かめておらず、上書きの 2 回目は同じ本文（W-3）。 |
| 対象の一致（review:47） | 5/5 | 5/5 | 明示引数から CLI、なし / 解決失敗の通知、非 TUI、最終 symlink 拒否は確認。要件のシナリオ外の失敗や store 境界には C-5〜7。 |
| 単一ファイル（review:81） | 2/3 | 2/3 | 外部参照なし。エスケープ済み表示と JSON を確認。ブラウザの再読み込み時のフォーム復元は未観測（W-2）。 |
| 意図の表示（review:103） | 4/4 | 3/4 | `<pre>` と相対リンク、欠位 / symlink、送信手段なし。全文を比較するテストではない（W-3）。 |
| 質問形式（review:128） | 2/3 | 1/3 | 整形済みの Q と機械的 R の基本経路は動く。欠落・崩れた選択肢、引用や判断材料との境界、切替後の選択に C-1〜3。 |
| 修正用の文の形（review:154） | 3/3 | 1/3 | 先頭行、自由入力の独立したフェンス、Q の後の全体指示をコードで確認。自分の案と補足、回答と全体指示をそれぞれ同時に入れるテストがない。 |
| 修正用の文の内容（review:176） | 2/2 | 0/2 | 正常に構造化された入力では説明・対象・方向・制約を末尾まで組み立てる。併用ケースと末尾位置のアサーションはない。 |
| 文を作るとコピー（review:190） | 4/4 | 0/4 | 出力・明示コピー・空入力・機械的 R のみ・Clipboard 欠位時の選択を module で確認。加えて「作る」だけでも OS クリップボードを変更する（C-4）。 |
| 取得（review:216） | 4/4 | 2/4 | 実 HTTP で更新・query を確認。既定ポートのままの 200 と、解決済み change にレビューだけが無い 404 がテストにない（W-3）。 |
| 配信を起こさない（review:244） | 2/2 | 1/2 | `servedUrls` は listen しない。同じ待ち受けが応答。`file://` を実ブラウザで開く操作は未観測。 |
| 意図 HTML の取得の拒否（intent:5） | 6/6 | 6/6 | 基点と同じパス制限と CLI 解決、通常ファイル判定、意図とレビュー同一 HTTP 待ち受けの実テスト。 |
| 推奨と選択肢の形（review skill:5） | 0/4 | 0/4 | モデルが担う 3 本の指示は `SKILL.md:350` 付近に残る。1.3 配布テストは指示の存在を検証するが、モデル出力は未観測。残る 1 本は引用抽出の実装に反例あり（C-3）。 |

### 継ぎ目一覧
一つの責務を成立させる import 群（型 import を含む）は同じ行にまとめた。外部依存、package / lock の差分、フォーク元の変更はない。

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `harness/review/`、`html.ts`、entry → review の任意登録 | 境界 | `packages/spirits/src/index.ts:44,288` | 1 | ARCH-LAYER-UNKNOWN、ARCH-SPIRITS-LAYER | C-8 / S-1 |
| N-2 | `html.ts` → `paste.js` の text loader、テストからの module import | 境界 | `packages/spirits/src/harness/review/html.ts:54`、`packages/spirits/src/harness/review/paste.js:116` | 1、5 | ARCH-RESOLVE | なし |
| N-3 | `paste.d.ts` の text / module 両面と `ReviewChoice`・`ReviewQuestionAnswer`・`ReviewMechanicalFinding`・`ReviewTextTemplate`・`ReviewTextInput`・`ReviewTextResult` | 抽象型 | `packages/spirits/src/harness/review/paste.d.ts:12-89` | 5（tasks 3.2） | ARCH-PI-BOUNDARY | なし |
| N-4 | `ReviewQuestion` / `ReviewFinding` の型公開 | 抽象型 | `packages/spirits/src/harness/review/html.ts:71,87` | なし（5 はデータ構造を決めるが、外部へ公開する用途は記録なし） | なし | S-2 |
| N-5 | `ReviewHtmlOptions` と phase・CLI・配信 URL の注入。review → intent/target の `IntentStepPhase` は型のみ、ほか review → shared の `ChangeRootAnswer` と通知関数 | 抽象型 / 境界 | `packages/spirits/src/harness/review/html.ts:49-53,490`、`packages/spirits/src/index.ts:290` | 1、2、3、4 | ARCH-SPIRITS-LAYER、ARCH-RESOLVE | なし |
| N-6 | `input` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:530` | 4 | ARCH-PI-BOUNDARY | C-7 |
| N-7 | `agent_end` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:541` | 3、7 | ARCH-PI-BOUNDARY | W-1 |
| N-8 | `agent_before_settle` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:553` | 3 | ARCH-PI-BOUNDARY | W-1 |
| N-9 | `agent_settled` 購読 | 拡張点 | `packages/spirits/src/harness/review/html.ts:559` | 3 | ARCH-PI-BOUNDARY | W-1 |
| N-10 | `IntentHtmlPage` と要求の `page`、第 2 の許可ファイル名（propose / apply の 2 呼び出しは intent 固定） | 抽象型 / 境界 | `packages/spirits/src/shared/intent-html-serving.ts:25-34`、`packages/spirits/src/harness/intent/serve.ts:77,297` | 2 | ARCH-SPIRITS-LAYER | W-6 |
| N-11 | サーバー登録がオブジェクトを返し、レビューは `servedUrls` だけを読む | 拡張点 | `packages/spirits/src/harness/intent/serve.ts:61,210,281`、`packages/spirits/src/index.ts:266,294` | 2 | ARCH-SPIRITS-LAYER | W-6（読む口の製品呼び出しは一つだが、起動を渡さない対価は実現） |
| N-12 | `shared/regular-file.ts`、serve / review → 共通の読み取り、review → 新規の書き込み | 境界 | `packages/spirits/src/shared/regular-file.ts:26,41,52` | 7 | ARCH-SPIRITS-LAYER、ARCH-DUP | C-5、C-6 |
| N-13 | `shared/run-answer.ts`、verify / review → 共通の抽出、抽出 → 既存 host 型 | 境界 | `packages/spirits/src/shared/run-answer.ts:15,18,27` | 3、7 | ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-DUP | なし：verify が使った抽出そのものを移設 |
| N-14 | テスト → レビュー形式フィクスチャ（`FixtureQuestion` を含む） | 境界 | `packages/spirits/test/review-fixtures.ts:12,22`、`packages/spirits/test/harness-review-html.test.ts:37` | 5（tasks 5.0） | ARCH-SRC-DEV | なし（dev のみ） |

### 指摘

#### CRITICAL
- **[C-1] 別のラジオを選んでも、前に書いた「自分の案」が修正指示へ混入する**
  - 場所: `packages/spirits/src/harness/review/html.ts:419-444`、`packages/spirits/src/harness/review/paste.js:78-90`。
  - 根拠: 生成済み module を最小 DOM で実行。「自分の案」に入力後、既存の案へ切り替えると自由欄は disabled になる。しかし出力には「選んだ選択肢」と前の「自分の案」がともに入った。末尾の制約により両方が利用者の決定として渡る。
  - 満たされていない条件: 各 Q の回答は作成時に選択されている案だけでなければならない。
  - 修正先: 実装。
  - 推奨: DOM から回答を採るとき、選択肢のある Q では「自分の案」が現在選択されているときだけその値を渡し、選択肢のない Q の自由入力は引き続き採る。切替後の出力をテストする。対象外にすると通常の選び直しで以前の案も渡り、FAIL は変わらない。

- **[C-2] 選択肢欄にない番号付き行や要判断の指摘が修正の候補になる**
  - 場所: `packages/spirits/src/harness/review/html.ts:143-219`。
  - 根拠: `parseReviewQuestions` は `- 選択肢:` の範囲を読まず Q 全行を走査し、区切りのない行も説明なしの選択肢にする。実行では、選択肢を持たず判断材料だけに番号付き行がある Q にラジオ候補が生じた。`parseMechanicalFindings` は `includes("機械的")` なので「要判断（機械的に決められない）」も機械的な一覧に入り、回答なしで貼り付け文に入る。
  - 満たされていない条件: 選べる候補はその Q の選択肢欄の有効な択だけ、自動掲載は判断区分が機械的な R だけであること。
  - 修正先: 実装。
  - 推奨: 選択肢欄内で名前・説明がそろう番号付き行だけを採り、一つも無ければ自由入力へ退避する。判断区分は表記上の装飾を除いて区分そのものを比較する。対象外にすると判断材料を回答にでき、要判断の指摘が自動で渡るため FAIL は変わらない。

- **[C-3] 有効な Markdown フェンスで引用された見出しを除外できない**
  - 場所: `packages/spirits/src/harness/review/html.ts:109-124`、`openspec/changes/add-review-html/specs/sprt-opsx-review-change/spec.md:23`。
  - 根拠: 終了フェンスの判定は元の行をバッククォートだけの正規表現で比較する。実行で、インデントした終了行の後ろにある実際の Q が消え、チルダのフェンスに引用した Q がフォームに現れた。既存 fixture の引用が別節にあるため、フェンスを無視する実装でもそのテストの除外条件は通り得る。
  - 満たされていない条件: Q / R を探す節内の有効な引用は除外し、その引用を閉じた後の実際の見出しは採らなければならない。
  - 修正先: 実装。
  - 推奨: 開始時のマーカー種別と長さを覚え、有効なインデント・末尾空白を含む終了行で閉じる。引用と実項目を同じ対象節に置いた fixture で両方を検査する。対象外にすると通常の Markdown 引用で回答の欠落・偽の回答欄が残り、FAIL は変わらない。

- **[C-4] 「修正用の文を作る」だけで明示操作の前にクリップボードを上書きする**
  - 場所: `packages/spirits/src/harness/review/html.ts:450-487`、`openspec/changes/add-review-html/specs/opsx-review-html/spec.md:196-214`。
  - 根拠: 作成のハンドラが出力をセットした直後にも `copy()` を呼ぶ。生成済み module でコピーを押す前に `writeText` が 1 回呼ばれた。依頼は作った文を読み、利用者がコピーボタンでコピーする。生成時の OS クリップボード変更は許可されていない。
  - 満たされていない条件: 生成とコピーは別操作とし、クリップボードへの書き込みまたは失敗時の全選択はコピー操作に限定すること。
  - 修正先: 実装。
  - 推奨: 作成は文・状態表示だけを更新し、`copy()` はコピー操作のハンドラに残す。対象外にすると確認前の文がクリップボードに残る spec 外挙動を維持するので FAIL は変わらない。

- **[C-5] 書き込み対象と結果が確定する前に既存ファイルを破壊できる**
  - 場所: `packages/spirits/src/shared/regular-file.ts:52-64`、`packages/spirits/src/harness/review/html.ts:609-612`。
  - 根拠: 読み取りと違って書き込みは開いたハンドルの通常ファイル判定がなく、開いた瞬間に `O_TRUNC` が作用する。`O_NOFOLLOW` は最終シンボリックリンクだけを拒否し、共有 inode や非通常ファイルを検証しない。また書き込み途中のエラーから戻っても既存ページが空または不完全な状態になり得る。これは「通常ファイルへの安全な書き込み」「失敗では何もしない」と異なる。防御側のソースレビューのみ。
  - 満たされていない条件: 既存のリンク・非通常ファイルやディレクトリ外の内容を変えず、書き込み完了前の失敗でも既存 `review.html` を破損させないこと。
  - 修正先: 実装。
  - 推奨: 対象の種類を変更前に検証し、既存のシンボリックリンクや非通常ファイルを拒否しつつ、同じディレクトリ内で完成した通常ファイルだけを安全に差し替える。既存 inode を直接切り詰めない。対象外にすると生成が失敗しても旧ページや別の内容を保つ保証がなく、FAIL は変わらない。

- **[C-6] 意図の読み取り I/O エラーを欠位と同じに扱い、誤った表示のページを保存する**
  - 場所: `packages/spirits/src/shared/regular-file.ts:26-43`、`packages/spirits/src/harness/review/html.ts:609-615`、`openspec/changes/add-review-html/specs/opsx-review-html/spec.md:51,105-107`。
  - 根拠: 通常ファイルが存在していても読み取り権限が無い場合、例外を `undefined` にまとめるため「intent.md なし」のページを書き、成功通知が出る。欠位・非通常ファイルではページを出し、ほかの読み取り失敗では通知も出さず何もしない、という二つの規則が区別されていない。
  - 満たされていない条件: 意図が存在しない / 非通常と、存在する通常ファイルを読めない失敗を区別してページの更新を決めなければならない。
  - 修正先: 実装。
  - 推奨: 読み取り結果で欠位・非通常とその他の I/O エラーを分け、レビューだけ後者で作成前に戻る。HTTP 側の既存の 404 マッピングは維持する。対象外にすると意図ありの change が「なし」と表示されるため FAIL は変わらない。

- **[C-7] 明示 store のレビューを同名の既定 change に書き、修正文も別の対象を名指す**
  - 場所: `packages/spirits/src/harness/review/html.ts:535,602`、`packages/spirits/src/verify/change-root.ts:114`、`openspec/changes/add-review-html/proposal.md:37`。
  - 根拠: スキルは利用者が store を指定した場合にその store をレビューする。HTML 側は第 1 引数だけを保持し store を `resolveChangeRoot` に渡さない。既定ルートにも同じ名前がある場合、その `review.html` を別のレビューで上書きし、既定側の意図と store 側のレビューを組み合わせる。proposal もこの経路を記載するが、通知のパスは書いた後にしか見えない。
  - 満たされていない条件: レビューした change と別の場所には書かず、別の change 用の修正文を生成してはならない。
  - 修正先: 実装。
  - 推奨: 少なくとも明示 store を指定した run は生成対象外として未解決通知で止め、既定側への書き込みに落とさない。store を扱えるようにする必要はない。生成対応を対象外にしても安全にスキップできるが、誤書き込み防止まで対象外にして現状を残すなら FAIL は変わらない。

- **[C-8] 新規ディレクトリについて規約本文の必須条件を検査が検出しない**
  - 場所: `docs/architecture/convention-registry.md:91-97`、`packages/spirits/test/architecture/check.ts:82`、`packages/spirits/src/harness/review/html.ts:1`。
  - 根拠: 正本の SHALL 節は、`src/` に新しいディレクトリを足す場合に「同じ変更で所属表を更新しない限り通らない」と明記する。`harness/review/` が新設された一方、所属表は無変更で、検査は既登録の親 `harness/` に割り当てて問題なしとする。層間依存違反ではなく、本文が追加要求する新規ディレクトリの検知漏れ（S-1）。
  - 満たされていない条件: 新規ディレクトリの扱いが正本の必須文と実際の判定で一致しなければならない。
  - 修正先: 実装 / 規約。
  - 推奨: 現行本文を採るなら `harness/review/` の所属を明示し、親に含まれていても未登録の新規境界を検出する検査を揃える。親の登録で十分と利用者が決めるなら S-1 のとおり正本を更新する。対象外にして現行文と検査を残す場合は FAIL は変わらない。

#### WARNING
- **[W-1] 完了以外の settle でスロットが残る**
  - 場所: `packages/spirits/src/harness/review/html.ts:518,553-566`、`openspec/changes/add-review-html/design.md:43`。
  - 根拠: 非 completed で ID が消え、`aborted: true` でも `delete` の前に戻る。繰り返すと runtime に不要な回答を保持する。既存の非書き込みテスト自体は通る。
  - 修正先: 実装。
  - 推奨: outcome と ID を別に記録し、成功判定より先に全 settle で状態を消費する。対象外にすると中断・エラーごとの滞留が残るが、現在の判定は変わらない。

- **[W-2] レビュー UI のイベントはリポジトリのテストで実行されない**
  - 場所: `packages/spirits/test/harness-review-html.test.ts:89,195`、`packages/spirits/src/harness/review/html.ts:411-487`。
  - 根拠: HTML の文字列と純粋関数のテストでは DOM から値を採る箇所、作成・空・機械的 R のみ、Clipboard の成功 / 失敗を通らない（C-1、C-4）。この検証では module の挙動を最小 DOM で観測したが、実ブラウザでのフォーム状態の復元、スマホ幅、`file://`、TUI への貼り付けは未観測。モデル出力の 3 本にも実機観測はないが、そこに自動テストは求めない。
  - 修正先: 実装（テスト）。
  - 推奨: 既存の intent 側の module 実行型テストと同じ水準で、レビュー側の作成・コピーと失敗時選択を出力で検証し、再読み込みによる状態復元は Workflow follow-up のブラウザ操作で確かめる。対象外にすると UI の回帰をリポジトリの自動テストでは拾えないが、現在の判定は変わらない。

- **[W-3] HTTP・上書き・全文のテストが名前ほどに条件を押さえていない**
  - 場所: `packages/spirits/test/harness-intent-html-serve.test.ts:130-149,561-580,635-649`、`packages/spirits/test/harness-review-html.test.ts:161-166,334-361,506-519`。
  - 根拠: 既定を謳うテストはポートを上書きする。404 ケースの `review.html` は通常ファイルのままで、`linked.html` はそもそも許可名ではない。URL の実待ち受けケースは起動前の URL を渡し、通知の URL を検査しない。再レビューは同じ本文を使うのでファイルの更新がなくても通り、意図は全文でなく 1 行だけ比較している。既存テストの削除やガードの弱体化は差分に見つからなかった。
  - 修正先: 実装（テスト）。
  - 推奨: 解決済みの change で対象名そのものの欠位・非通常を作り、2 回目は異なる本文で通知と置き換えを検査する。実待ち受けから URL を取得し通知を比較する。既定値は競合を避けられる隔離環境で確認する。対象外にする場合は tasks 2.2 / 4.2 / 5.2 の保証範囲を下げることになり、現在の判定は変わらない。

- **[W-4] 計画と案内に採用しなかった構成・表示方法が残る**
  - 場所: `openspec/changes/add-review-html/proposal.md:32`、`openspec/changes/add-review-html/design.md:54-59`、`openspec/changes/add-review-html/tasks.md:23,47`、`docs/spirits-design.md:149`。
  - 根拠: proposal は `config.ts` と信頼待ち受けを挙げるが変更なし。Decision 5 と task の全文 JSON 記述に対し、実装は構造化データだけを JSON に入れ、全文はエスケープ済み `<pre>` に置く。これは二重埋め込みを避ける妥当な形。製品設計書は「意図欄も無い」「CLI 解決不能で通知なし」とするが、現実には表示欄と対象未解決通知がある。8.4 の旧計測と本 run は 1 ケース分異なる。
  - 修正先: 文書のみ。
  - 推奨: 採用済み配信条件・全文の表示と埋め込みの分担・通知条件に記述を揃え、旧テスト測定値は履歴と明記するか現測に更新する。対象外にすると古い説明は残るが、現在の判定は変わらない。

- **[W-5] 意味上の重複が 7 箇所ある**
  - 場所: `packages/spirits/src/harness/intent/html.ts:129,245,285,322`、`packages/spirits/src/harness/review/html.ts:224,292,450,553`、`packages/spirits/src/harness/intent/paste.js:55,111`、`packages/spirits/src/harness/review/paste.js:53,63`、`packages/spirits/src/constants.ts:595,1687`。
  - 根拠: HTML エスケープ、JSON の `<` 無害化、コピーとフォールバック、入力の trim、フェンス長、update のコマンド名、settle 二境界の計 7 件。エスケープ・JSON・settle の重複は Decision 1 で説明済み。コマンド名の変更をルーティング側だけに行うと、生成文の先頭が開始コマンドと食い違い、現テストは生成側の定数を期待値にも使うため見逃す。
  - 修正先: 実装（既知の重複は文書のみでも可）。
  - 推奨: update の starter と出力の先頭だけは同じ定義を参照する。他はコピーなどの重複を Decision 1 の許容範囲に列挙し、機能別のテストを揃える。対象外にすると値・振る舞いの修正箇所が複数残るが、現在の判定は変わらない。

- **[W-6] 待ち受け起動の型が、実際には使わない review の起動まで表す**
  - 場所: `packages/spirits/src/shared/intent-html-serving.ts:25-34`、`packages/spirits/src/harness/intent/serve.ts:193-210`、`packages/spirits/test/harness-intent-html-serve.test.ts:575`。
  - 根拠: 製品の `ensureStarted` 呼び出しは両方 `page: "intent"` 固定。既存のサーバーオブジェクトには読み取り口が必要だが、起動要求への `page` と `servedUrls` の汎用の注入は、それぞれ製品で 1 種の値・1 呼び出ししか使わない。テストの中には `review` で起動しており、本番と異なる前提になる。
  - 修正先: 実装。
  - 推奨: 起動側は intent 専用に保ち、必要なページ種別は読み取り側にだけ残し、テストも意図から起動する。対象外にすると現状の広い型のまま運用することになり、現在の判定は変わらない。

#### SPEC
- **[S-1] 新しいサブディレクトリを親の登録だけで受け入れるか、規約と検査で決める必要がある**
  - 場所: `docs/architecture/convention-registry.md:20,91-97`、`openspec/changes/add-review-html/design.md:26`。
  - 根拠: 前方一致の所属表と今回の Decision 1 は既登録の親でよいと読む一方、正本は新規ディレクトリの明示更新を必須と言う。検査は前者しか判定しない（C-8）。
  - 修正先: 規約 / 検査。
  - 推奨: 残すなら Decision 1 と正本で親の登録で足りる範囲を明記し、対応する検査例を揃える。例外を取り除くなら新規ディレクトリを所属表で明示し、検査を必須文に合わせる。対象外にすると正文と実際の検査の差が残り、BLOCKED は変わらない。

- **[S-2] Q / R の抽出結果を公開型にする Decision がない**
  - 場所: `packages/spirits/src/harness/review/html.ts:71,87`、`openspec/changes/add-review-html/design.md:54-59`。
  - 根拠: TS で構造化する理由はあるが、型を export して他モジュールに依存を許す理由はない。現在、他モジュールは型名を import しない（N-4）。
  - 修正先: design / 実装。
  - 推奨: 公開を取り除くなら 2 型をファイル内に閉じ、既存の描画出力でテストする。残すなら design に公開の消費者、対価、撤回条件を追記する。対象外にすると未承認の公開面が残り、BLOCKED は変わらない。

- **[S-3] 対象一致の差分 spec に store での生成対象外が表現されていない**
  - 場所: `openspec/changes/add-review-html/specs/opsx-review-html/spec.md:47-54`、`openspec/changes/add-review-html/proposal.md:37`。
  - 根拠: spec は「対象 change」を限定しないが、一方の proposal / design では生成と配信を repo-local に限定している。既存スキルは store を明示でき、C-7 の選択が archive 後の要件として検証できない。
  - 修正先: spec。
  - 推奨: 意図どおり対象外とするなら、明示 store では既定ルートにフォールバックせず生成しないことをシナリオに置く。正式に含める場合は review と update の同一 store を要件にする。変更からこの取り決め自体を対象外にすると誤解が残り、BLOCKED は変わらない。

#### SUGGESTION
- **[G-1] 使わない `cwd` 引数が実際の CLI 解決地点を紛らわしくする**
  - 場所: `packages/spirits/src/harness/review/html.ts:571,588-603`、`packages/spirits/src/index.ts:250-260`。
  - 根拠: 解決の作業ディレクトリは entry が注入する resolver の `sessionCwd` が決め、`ctx.cwd` は使われない。
  - 修正先: 実装。
  - 推奨: `writeReviewPage` の未使用の引数だけを削る。対象外にすると余分な引数は残るが、挙動も判定も変わらない。

### 判定に数えない指摘
- **[X-1] store のレビューも HTML で生成・配信すること**（参考: SUGGESTION / 置き理由: 次の候補）
  - 場所: `openspec/changes/add-review-html/proposal.md:37`、`openspec/changes/add-review-html/design.md:51-52`。
  - 理由: store の完全対応は依頼・完了条件にない。次の候補とする場合は対象 store を解決と貼り付けに同じ形で持たせる。今回は対象外のままでよく、生成対応をしないこと自体は判定に影響しない。別 change への誤書き込みを止める指摘は C-7 に残す。

### 未検証の項目
環境に拒否されて残った必須スイートはない。最初の tmux 実行はツールの全体時間上限で打ち切られたが、同じ隔離環境で tmux 全件を再実行して 185 / 0。実ブラウザの操作と新スキルによる実モデル出力は観測していない。前者はタスクの利用者向け Workflow follow-up、後者は本文を確認したがシナリオ確認数には入れていない。

### 意図からの照合
- 4 項目の本文は **30 行**（Anchor 10、やること・やらないこと 12、完了条件 5、未決事項 3）。上限 60 行を超えない。
- `index.ts`、レビューの終了購読・対象解決・共用抽出は A-1〜3。既存 listener、共有ページ種別、intent / apply の接続変更は A-4。レビュー HTML の表示、抽出、構築、テンプレートは A-5〜8、配布スキルの差分は A-9、フォーム送信や意図編集を持たない境界は A-10。テスト・設計書・既存 verify 側の同一抽出への置換はこれらの検証または共用処理で、別機能は足していない。
- C-4 は A-8 / A-10 の受け渡し経路に関係するが、作成のみでクリップボードを更新する操作は依頼の原文から辿れない。意図照合を理由に判定は下げない。`intent.html` / apply の製品経路はレビュー URL の追加を除いて通常の回帰テストが通った。

### verify1 との突き合わせ
- verify1 W-1 を W-1 として採用。C-1 の切替はスロット滞留とは別の、生成 UI の状態の問題。
- verify1 W-2 は採用し、既存 intent 側にも UI 検査がないという説明は不採用。`packages/spirits/test/harness-intent-html.test.ts` は intent 用 module の操作を検証する。レビュー専用の機械的 R のみでの画面出力も合わせ、実質的な自動検査数を再計上した。
- verify1 の未使用 `cwd` は G-1 として採用。proposal の旧記述と測定差は W-4 として採用し、測定差そのものはテスト失敗に数えない。
- verify1 が正常とした上書き・review の 404・引用ケースは、アサーションと fixture を照合すると前提を作っていなかった（W-3、C-3）。C-1〜8 は、生成済み module の操作、抽出器の境界、CLI と実ファイルへの書き込み経路、規約本文とガードを追うと初めて確認できる。verify1 の Ready for archive は採用しない。

### 次の手順
- FAIL: 下の修正指示を apply に渡し、再検証する。今回は実装・テスト・計画ファイルを編集していない。
- BLOCKED: S-1 の所属規則、S-2 の型公開、S-3 の store 対象外の表現を利用者が決める。archive は両方の判定が解消するまで行わない。

### 修正指示
- **[C-1]** `packages/spirits/src/harness/review/html.ts:442`：現在選択されている回答だけを渡す。無効の「自分の案」は渡さず、選択の切替を生成文で検証する。
- **[C-2]** `packages/spirits/src/harness/review/html.ts:176-219`：選択肢欄内の有効な選択肢だけを取り、機械的な R は区分を比較して抽出する。ほかの番号付き行・要判断の説明文が候補にならないことを確かめる。
- **[C-3]** `packages/spirits/src/harness/review/html.ts:109`：有効な Markdown フェンス内の同形見出しを除外し、閉じた後の見出しは読む。対象節の内部に引用を置いて検証する。
- **[C-4]** `packages/spirits/src/harness/review/html.ts:461`：作成では表示だけを更新し、コピーとそのフォールバックは明示したコピー操作に限定する。
- **[C-5]** `packages/spirits/src/shared/regular-file.ts:52`：別の内容や非通常ファイルを変更せず、完了前の失敗で旧ページを壊さない通常ファイルの置き換えにする。最終シンボリックリンク拒否を維持する。
- **[C-6]** `packages/spirits/src/shared/regular-file.ts:26`：欠位・非通常の取得結果と、その他の読み取りエラーを区別し、レビュー側は後者で書き込み・通知をしない。既存 HTTP の 404 判定は維持する。
- **[C-7]** `packages/spirits/src/harness/review/html.ts:535,602`：明示 store が付くレビューを既定ルートの同名 change に書かない。store 対応を追加しないなら対象未解決として止める。
- **[C-8]** `docs/architecture/convention-registry.md:91-97`：現行の必須文を保つ限り新規境界の明示所属と検査を揃える。親の登録を認める変更を選ぶ場合は、先に S-1 の判断を得る。