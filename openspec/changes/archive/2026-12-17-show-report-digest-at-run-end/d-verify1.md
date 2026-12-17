## Deep Verification Report: show-report-digest-at-run-end

- 検証対象: `66c599387367ab292d2e185c3818b6cdd3fc0124..66c599387367ab292d2e185c3818b6cdd3fc0124`（`origin/main` との merge-base、未コミット変更あり）
- テストコマンド: `HOME=/tmp/spirits-deep-digest-verify bash scripts/test-clean-env.sh`（check / test / install / tmux-verify）
- strict 検証: `openspec validate show-report-digest-at-run-end --strict`（成功、`Change 'show-report-digest-at-run-end' is valid`）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし。検査自体も変更なし）
- verify1 レポート: `openspec/changes/show-report-digest-at-run-end/verify1.md`（独立検証後に参照）
- モード: 通常

### 判定
FAIL — CRITICAL 5 件、決定の SPEC 1 件。archive 不可。

### 集計
| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 2323 成功 / 0 失敗、installer 132 成功 / 0 失敗、tmux runner 185 成功 / 0 失敗。biome・両 TypeScript 検査も成功。全 4 スイート exit 0 |
| 規約検査 | 7 成功 / 0 失敗（全テストに含む。`HOME=/tmp/spirits-deep-digest-verify bash scripts/test-clean-env.sh -- bun test --cwd packages/spirits test/architecture-conventions.test.ts` でも確認。未許可依存・未所属・循環・重複基数の逸脱なし） |
| 未検証 | なし |
| 要件 | 実装が意図どおり 4 / 全 6（深い検証の要点とレビューの予算超過時の扱いに不一致。既存保証の欠落は別途 C-5） |
| シナリオ | 条件を満たす挙動 36 / 全 40、実質的な自動テスト 33 / 全 40（部分的な表明は W-5 に分離） |
| spec 外の変更 | 挙動変化あり 0 件 / なし 1 件（別作業の未追跡 ADR、W-6） |
| 継ぎ目 | 製品側 21 件（モジュール 3、import の辺 10、ファイル間で公開するデータ型 7、renderer 登録 1。Decision あり 21 / なし 0、対価が未実現 0） |
| 重複 | 新たな重複 2 件（W-1、W-2。`ARCH-DUP` の検出閾値より短い） |
| タスク | チェック済み 18 / 18、実装・成果物は全件に存在。2.1・3.1 の境界に下記の不足がある |

#### 挙動とテストの証拠

- 検証の表示: `verify/register.ts:1062` が保存成功時だけ `{path, deep}` を入れ、`verify/transcript.ts:97` が終端で取り出し消費してファイルを読む。自動保存・フォールバックは同じ保存枠を使わず、中断は表示を飛ばし `agent_settled` が枠を消す。既定系列は `digest` がない。`verify-report-register.test.ts:1663` は 2 回保存しても最後のファイルの entry だけになることを表明し、`verify-report-transcript.test.ts:305,331,356,384,402,432` はステップ終了後・中断と次 run・督促・自動保存・明示失敗を通す。非 TUI は entry を追加せず、保存結果と保存先行指示は `verify/tool.ts` の基点と同じ経路を通る。
- レビューの表示: `harness/review/html.ts:414–454` が `agent_before_settle` の `completed` を使い、settle で slot を消費してから TUI だけで要点を作る。対象解決より前で、HTML 書き込みとは別 try。名前なし・store 付き・2 度の settle・エラー・中断・非 TUI・append 失敗は `harness-review-html.test.ts:797–896` で表明。節不足なら builder が `undefined` を返して HTML の処理は継続する。レビューの最終回答を書き換える経路はない。
- 描画・履歴: 固定 Pi 1.10.0 の `interactive-mode.js:3327,3626,3978` は現在の展開状態を生成時にも渡し、操作で同じ entry を再描画し、再開時は `buildContextEntries()` を使う。両テストは実ホストパッケージの `SessionManager` と context 投影で custom entry がモデル向けメッセージにならないことを確認。タスク 6.3 に添付された `evidence/tmux/01-deep-digest-collapsed.txt`、`02-deep-full-expanded.txt`、`03-review-digest.txt` で折り畳み・Ctrl+O 後・最終回答後の順序も確認した（記録の fixture は実 renderer を使うが製品の両 skill 自体は起動していない。この run で再撮影はしていない）。
- 予算: Bun の読み取り専用プローブで、フィクスチャではなく archive の元ファイルも実装に入力した。`d-verify1.md` は予算部 1,073 文字・23 ID・末尾のフェンスと本文が一致（ファイル末尾の空白を除く）。`review.html` から復元した最終回答は 1,857 文字・18 ID と Q-1 の両選択肢を保ち、統合なし。合成テストは超過→統合→まだ超過の経路と欠けた節を通すが、複数の条件が重なる場合の不足は C-1〜C-4・S-1 のとおり。
- 基点との差分を確認した。assertion の削除・skip/only の追加なし。従来の「閉じた entry は全文」のテストは Decision 2 の動作変更に対応して深い系列と既定系列・旧記録を分けた。層・循環・ホスト公開面・重複の許可表や判定方法に緩和はない。依存宣言、ロックファイル、ホスト本体、`index.ts` は不変。

### 継ぎ目一覧

同じ設計判断に属する辺とデータ型をまとめた。テストからの import とホストの既存 session API を使うテスト用 FakePi は製品側の件数に含めない。

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | Markdown 共有モジュール。`review/html`・`review/digest`・`verify/digest` → `shared/markdown-sections`（1 境界・3 辺） | 境界 | `packages/spirits/src/shared/markdown-sections.ts:37`、`harness/review/html.ts:50`、両 `digest.ts` の import | 1 | ARCH-SPIRITS-LAYER、ARCH-RESOLVE、ARCH-CYCLE | W-1、W-2、W-3 |
| N-2 | `MarkdownLine`、`MarkdownSection`、`ReviewBlock`、従来 HTML 内にあった `ReviewQuestion`・`ReviewFinding`（5 型） | データ型 | `packages/spirits/src/shared/markdown-sections.ts:37,87,162,236,252` | 1、5 | ARCH-SPIRITS-LAYER | なし |
| N-3 | 検証要点モジュール。`verify/transcript` → `verify/digest`、`verify/digest` → `constants`（1 境界・2 辺） | 境界 | `packages/spirits/src/verify/transcript.ts:33`、`packages/spirits/src/verify/digest.ts:27` | 4、5、6 | ARCH-RESOLVE、ARCH-CYCLE | C-1、C-2 |
| N-4 | レビュー要点モジュール。`review/html` → `review/digest`、`review/digest` → `constants`・`types/host`・Pi coding agent・Pi TUI（1 境界・5 辺、`types/host` は型のみ） | 境界 | `packages/spirits/src/harness/review/html.ts:56`、`packages/spirits/src/harness/review/digest.ts:24–51` | 5、6、7、8 | ARCH-SPIRITS-LAYER、ARCH-PI-BOUNDARY、ARCH-RESOLVE、ARCH-CYCLE | S-1、W-3 |
| N-5 | 保存枠 `SavedReportSlot`（`register` → `transcript` の既存の辺。`takeSavedSlot` は枠を取得する既存接点の型変更） | データ型 | `packages/spirits/src/verify/transcript.ts:59`、`packages/spirits/src/verify/register.ts:116,1062` | 2、3 | ARCH-RESOLVE | なし |
| N-6 | `ReviewDigestTranscriptData` とレビュー要点の entry renderer 登録（1 型・1 登録） | データ型／拡張点 | `packages/spirits/src/harness/review/digest.ts:54`、`packages/spirits/src/harness/review/html.ts:378` | 7、8 | ARCH-PI-BOUNDARY | なし |

共有走査は兄弟層間の直接依存を避け、レビューは slot の購読を増やさず、既存検証 renderer も 1 本のまま。公開された形は呼出側・描画側間を渡るデータで、実装を差し替えるための抽象型ではない。新しい層・外部依存・設定・コマンドはない。

### 指摘

#### CRITICAL

- **[C-1] 利用者の判断が要る SPEC から問いと選択肢が消える。**
  - 場所: `packages/spirits/src/verify/digest.ts:59–103`
  - 根拠: 判断欄の値を装飾込みで完全一致させるため、読み取り専用プローブで判断欄の値を太字にしただけで `S-1` が通常の 1 行になり、問いも選択肢も出なかった。また、entry の中の箇条書きに Markdown リンクを置くと括弧内の文言を別 ID と誤認し、その後ろの判断欄と元の SPEC が切り離される。綺麗な裸の判断欄だけを使う `test/verify-report-digest.test.ts:84` では差が出ない。
  - 満たされていない条件: 「判断が要る SPEC は省略しない」ためには、SPEC の実際の判断欄を所属 entry の中で読み、その entry の問いと全選択肢を保つ必要がある。
  - 修正先: 実装。
  - 推奨: 報告書式のトップレベルの指摘 ID 行だけで entry を区切り、その中の判断欄（行末形式も含む）の値を Markdown 強調を除いて照合する（規則 1・4）。

- **[C-2] 深い検証の指摘要約が Markdown の途中で切れる。**
  - 場所: `packages/spirits/src/verify/digest.ts:59,84–86`
  - 根拠: 太字見出しの要約を `[^*]*` で取るため、コードスパンに普通の glob を含む見出しでは最初の `*` で止まる。Bun 実測で `path/*` 以降の要約が消え、出力が閉じ記号のない `path/` までになった。ID の後が別の強調で始まる場合には見出し文があるのに ID だけになった。
  - 満たされていない条件: 1 件 1 行の要約は、決められた見出しに含まれる Markdown 記号ではなく、外側の見出しの境界まで保たなければならない。
  - 修正先: 実装。
  - 推奨: 要約を外側の太字見出しの終端まで取り、見出し内のコードや強調の `*` を終端として扱わない。要約が取れないときだけ ID のみにする（規則 1・4）。

- **[C-3] 保存先の制御文字が新しい折り畳み見出しにそのまま渡る。**
  - 場所: `packages/spirits/src/verify/transcript.ts:161–173`、`openspec/changes/show-report-digest-at-run-end/design.md:99`
  - 根拠: `verify/change-root.ts:101` の CLI 由来パスは保存結果・entry まで維持される。Decision 8 は表示境界で無害化するとしているが、`path` は両見出しで生のまま `Text` に入る。公式 Pi の renderer を通して、保存先に含めた制御文字が折り畳み・展開の描画文字列の両方に残ることを確認した（端末へは送信していない）。全文側は基点から同様だが、差分は新しい見出し経路でも同じ入力を処理するため既存不一致へは除外しない。
  - 満たされていない条件: 外部由来の保存先は、どの展開状態でも端末用の見出しに制御文字を持ち込んではならない。
  - 修正先: 実装。
  - 推奨: 生の保存データは触らず、見出しに使う `path` を描画前に `escapeTerminalControlChars(path)` で一度だけ無害化し、両状態で同じ値を使う（規則 2・3）。

- **[C-4] CRLF の修正指示は抽出できても折り畳み表示では貼り付け本文が変わる。**
  - 場所: `packages/spirits/src/verify/digest.ts:116–119`、`packages/spirits/src/verify/transcript.ts:169`、`packages/spirits/src/constants.ts:1312–1319`
  - 根拠: Decision 1 の走査は CRLF を認識し、読み戻したフェンス本文は `digest` 内で原文と一致した。しかし公式 Pi の Markdown renderer に渡す直前に LF だけを改行として保持するため、CRLF ファイルの貼り付け行に文字列 `\x0d` が描かれたことを確認した。LF の fixture で builder の `endsWith` だけを見る `test/verify-report-digest.test.ts:60–65` はこれを区別しない。
  - 満たされていない条件: 「修正指示は元のフェンスごと末尾に出る」表示では、CRLF の行境界を可視文字に変えて貼り付け本文を変更してはならない。
  - 修正先: 実装。
  - 推奨: 保存内容と entry の原文は保持したまま、折り畳み本文の描画時に CRLF を LF に揃えてから既存の制御文字無害化を行う（規則 1・2・4）。

- **[C-5] MODIFIED で変更対象外の既存保証が要件本文から落ちる。**
  - 場所: `openspec/changes/show-report-digest-at-run-end/specs/verification-report-saving/spec.md:5–6`、`openspec/specs/verification-report-saving/spec.md:378–379`
  - 根拠: 現行本文にある、モードを限定しない「保存成功時のツール結果は保存済み本文と保存先パスを運ぶ」と「本文をすでに画面へ出している run では別ブロックを描画しない」が置換本文にない。RPC/JSON と自動保存・中断・失敗の個別シナリオは残るが、元の一般義務を残すものではない。`verify/tool.ts:141–145` の成功結果は現に不変で、intent は保存結果や既定系列を変えない。strict は通るが、archive すると当該要件の本文が置き換わる。
  - 満たされていない条件: 深い系列の TUI 描画以外の既存ツール結果と非重複表示の義務が、本仕様に残らなければならない。
  - 修正先: spec。
  - 推奨: MODIFIED の要件本文にこの 2 つの現行義務を復元し、深い系列の描き分けはそのまま残す（規則 1・2）。

#### WARNING

- **[W-1] 元の節を引用する処理が 2 か所にある。**
  - 場所: `packages/spirits/src/verify/digest.ts:116`、`packages/spirits/src/harness/review/digest.ts:91`
  - 根拠: 元文字列の範囲を切って trim し、見出しを付ける関数が同一。片側だけ範囲や端の扱いを直すと、同じ共有走査を使っても表示の引用方法が分かれる。
  - 修正先: 実装。推奨: 引用形が共通である間は既存 `shared/markdown-sections.ts` に 1 つ置く（規則 4）。
- **[W-2] レビュー見出しの重大度の切り方を再分離した。**
  - 場所: `packages/spirits/src/harness/review/digest.ts:70`、`packages/spirits/src/shared/markdown-sections.ts:304`
  - 根拠: HTML 側と要点側が同じ `|` の前を別々に読む。見出しの読み方を HTML 側だけ変えると、HTML の重大度と要点の統合判定が食い違う。現行の正規形式では一致する。
  - 修正先: 実装。推奨: 既存の shared レビュー読み取り側で重大度を一度だけ取り出し、両方で使う（規則 4）。
- **[W-3] proposal/tasks の import 条件が採用した一方向依存と食い違う。**
  - 場所: `openspec/changes/show-report-digest-at-run-end/proposal.md:31`、`tasks.md:5,30`（同ディレクトリ）、`packages/spirits/src/harness/review/html.ts:56`
  - 根拠: タスク 1.1 は間に import がないと読めるが、D1・D7 は `html.ts` から要点を呼ぶ。実装はその 1 方向で、戻る辺と循環はない。層検査が同層内の正当な辺を報告しないことは import 不在の証明ではない。
  - 修正先: 文書のみ。推奨: proposal と tasks の該当箇所を「`html.ts` → `digest.ts` のみ、逆向きおよび循環なし」に揃える（規則 2）。
- **[W-4] 利用者向け説明が節のない正常終了にも要点を約束している。**
  - 場所: `README.md:128`、`README.ja.md:127`、`README.zh.md:127`、`README.de-CH.md:127`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:439`
  - 根拠: README は正常終了したレビューに要点が出ると書くが、例えば奏功した run が報告の代わりに対象を問い合わせた場合は総評・指摘がなく出ない。深い検証スキルの表示説明も判定・指摘がないと全文へ戻る条件を書いていない。
  - 修正先: 文書のみ。推奨: README 各版のレビュー表示と深い検証スキルの表示説明に、それぞれ必要な節がない場合の既存の劣化規則を一言足す。保存先行・再出力禁止などの指示は変えない（規則 2）。
- **[W-5] 7 シナリオでテストの表明が期待結果の一部に留まる。**
  - 場所: `packages/spirits/test/verify-report-transcript.test.ts:137–176,566`、`packages/spirits/test/verify-report-tool.test.ts:206`、`packages/spirits/test/harness-review-html.test.ts:852`、`packages/spirits/test/harness-review-digest.test.ts:92–101`
  - 根拠: 検証の「保存成功時の読み戻し」は保存時点と終端で同じ本文なので成功時の出所を区別せず、「生成時点ですでに展開」は renderer 直呼びなので host が生成時に渡す状態を測らない。「RPC と JSON」「print」「モード別の出所」は保存ツール戻り値や session entry の有無までで実イベント／stdout の表明はない。レビューの非 TUI も出力の不変までは照合せず、節不足では builder しか試さず HTML 経路の継続を同じ入力で表明しない。静的なホスト経路の確認と既存の表示証拠はこれらのテスト表明とは分けた。
  - 修正先: 実装（テスト）。推奨: 後続の検証強化では、既存の fixture に終端での読み戻し差分・生成時設定・モード出力・節不足時の HTML 継続の表明を加える。今回の修正指示には入れない。
- **[W-6] 対象外の未追跡 ADR が作業ツリーに同居している。**
  - 場所: `docs/decisions/m5-gate.md:1`
  - 根拠: セル評価と rlm の Go/No-Go 集計であり、intent の要点表示から辿れない。実行挙動の変更はない。
  - 修正先: 対象変更なし。推奨: 別作業の文書として今回の差分に取り込まない（規則 5）。

#### SPEC

- **[S-1] 予算超過時と概要欠落時が重なると、同じ Major / Minor に個別行と統合行を要求する。**
  - 場所: `openspec/changes/show-report-digest-at-run-end/specs/opsx-review-digest/spec.md:43,55–66`、`packages/spirits/src/harness/review/digest.ts:69–77,123–127`
  - 根拠: 「問題」のない R は ID だけの行にするとする一方、超過時は Major と Minor の個別行を一括統合するとし、優先順がない。実測では「問題」なしの Major `R-1` と「問題」ありの Minor `R-2` を投入すると、超過しても `- R-1` と `- Major・Minor: 1 件 (R-2)` に分かれた。intent の Anchor 5 は超過段階で Major/Minor の全 ID を統合する方針で、統合しても ID を失う必要はない。
  - 修正先: spec とその適用箇所。推奨: 個別表示時は問題文がなければ ID だけ、超過時は重大度が Major/Minor と分かる全件を件数と ID の統合行に含める、と明記し、統合対象を問題文の有無で分けない（規則 1・4）。
  - 判断: 決定。

#### SUGGESTION
なし。

### 判定に数えない指摘
なし。

### 未検証の項目
なし。strict、全スイートと must 規約検査に実行拒否はなかった。スイート結果を過去ログで補っていない。

### 意図からの照合

- Anchor 1–3・5–7: `verify/{register,transcript,digest}.ts`、保存節の説明文、対応テスト。系列・表示時に読み戻す経路・展開・抽出は辿れる。C-1〜C-5 には通常の表示または保持すべき仕様との不一致がある。
- Anchor 1–2・4–6: `harness/review/{html,digest}.ts`、`shared/markdown-sections.ts`、`constants.ts` とレビュー／共通テスト。既存 HTML の解析を移し、レビュー結果の抽出と run 終端の表示に再利用している。S-1 は超過段階と個別表示の境界。実装のファイル境界は 2 系列の表示に必要な範囲で、設定・コマンド・新しい層は増えない。
- 完了条件: README 4 版・`docs/spirits-design.md` と互換ランナーの申告更新、両実測サンプル、添付 tmux 記録、全スイート・strict 成功に対応。無関係な未追跡 ADR は W-6 のみ。対象コードに「やらないこと」に反する別機能は見つからなかった。
- 4 項目の行数: 28 / 上限 60。超過なし。

### verify1 との突き合わせ

- verify1 の見出しパスの指摘を採用し、WARNING から C-3 に変更した。根拠は design との不一致だけでなく、追加された描画経路で制御文字が端末用コンポーネントから残って出ることを確認したため。設計から無害化の義務を消す案は採らない。
- 別作業 ADR が対象外である点は一致（W-6）。この run では staging も変更もしない。
- C-1・C-2・C-4・S-1 は正規フィクスチャの存在と各ケース名だけでは発見できず、文中の Markdown、CRLF の保存済み本文、条件の組合せを実装へ渡すと現れた。C-5 は strict と要件名の一致では見えず、MODIFIED の本文を現行仕様と比較して確認した。テストと strict の成功には一致するが、「Ready for archive」は採用しない。

### 次の手順

修正指示の項目だけを apply で直し、本レポートを前回レポートとして再検証する。archive は進めない。

### 修正指示

~~~text
/skill:openspec-apply-change show-report-digest-at-run-end
深い検証の指摘のうち、下の項目だけを直す。下に無い修正・リファクタ・テストの追加はしない。intent.md は変えない。

## 決めた事項
- [S-1] `openspec/changes/show-report-digest-at-run-end/specs/opsx-review-digest/spec.md:43,61`、`packages/spirits/src/harness/review/digest.ts:69`：個別表示で問題文がなければ ID だけ、超過統合時には重大度が Major/Minor と分かる全件を件数と ID の行に含める。仕様と統合対象の判定を揃える（規則 1・4）。
- [C-5] `openspec/changes/show-report-digest-at-run-end/specs/verification-report-saving/spec.md:6`：現行の保存成功ツール結果（本文とパス）と画面に本文が既出の run の重複禁止を MODIFIED の本文に復元する（規則 1・2）。

## 実装を直す
- [C-1] `packages/spirits/src/verify/digest.ts:59–103`：トップレベルの指摘 ID 行だけで entry を区切り、同じ entry の判断欄を Markdown 強調を除いて照合し、問いと全選択肢を残す（規則 1・4）。
- [C-2] `packages/spirits/src/verify/digest.ts:59,84`：見出し内の `*` で要約を打ち切らず、外側の太字見出しの終端まで保つ（規則 1・4）。
- [C-3] `packages/spirits/src/verify/transcript.ts:161–173`：表示専用に保存先パスを一度無害化し、両状態の見出しに使う。保存結果は変えない（規則 2・3）。
- [C-4] `packages/spirits/src/verify/transcript.ts:169`：折り畳み描画の前に CRLF を LF に揃えてから既存の無害化を通し、フェンスの貼り付け本文に可視 `\x0d` を入れない。保存内容と entry 原文は変えない（規則 1・2・4）。

## 文書を直す
- [W-3] `openspec/changes/show-report-digest-at-run-end/proposal.md:31`、同 `tasks.md:5,30`：Decision 1・7 に沿い、`html.ts` から `digest.ts` への一方向のみ、逆向き・循環なしと記す（規則 2）。
- [W-4] `README.md:128` と各翻訳版、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:439`：必要な節がないレビューは要点なし、必要な節がない深い検証は全文、を表示説明に追記する。モデルへの手順は変えない（規則 2）。

## 直さないもの
- 次の候補: W-1、W-2、W-5、W-6。

## 完了したら
- `openspec validate show-report-digest-at-run-end --strict` と隔離 HOME で `bash scripts/test-clean-env.sh` を実行し、項目ごとに変えたファイルと結果を報告する。
- git 操作・openspec archive・openspec sync はしない。
~~~