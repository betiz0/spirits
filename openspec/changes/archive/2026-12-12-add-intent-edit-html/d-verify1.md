## Deep Verification Report: add-intent-edit-html

- 検証対象: `fd61984a803d45e555a86dd469dbde762e90160a..fd61984a803d45e555a86dd469dbde762e90160a`（基点 `origin/main`、未コミット変更あり。追跡済み差分 14 ファイル、新規ソース 5・テスト 3、変更成果物。verify 系列は独立検証から除外）
- テストコマンド: `bash scripts/test-clean-env.sh check test`、`bash scripts/test-clean-env.sh install tmux-verify`。作業ツリーのインストール済み Pi パッケージは 1.6.0 だったため、一時コピーを `bun install --frozen-lockfile --ignore-scripts` で構築し、隔離 HOME と Pi / Pi TUI 1.8.0 でも `check test` を再実行した。
- strict 検証: `openspec validate add-intent-edit-html --strict`（終了 0、「変更 'add-intent-edit-html' は有効です」）。`status` と `instructions apply` は repo-local / spec-driven、4 成果物、22/22 完了を返した。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし、検査・許可表・基数も変更なし）
- verify1 レポート: `openspec/changes/add-intent-edit-html/verify1.md`（独立検証後に参照）
- モード: 通常

### 判定

**FAIL / BLOCKED / UNVERIFIED — archive 不可。**

全自動スイートは成功した。別に実行した確認では、意図表示が縮退しても HTML が書かれること、固定ホストの貼り付けではタブや CRLF を含む原文の改訂が拒否されること、追加依頼だけの適用でも未編集の本文が変わることを確認した。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1990 成功 / 0 失敗（140 ファイル、8933 アサーション、固定版環境 118.02 秒。作業ツリーでも同数）。installer 97 / 0、tmux-verify 185 / 0。静的検査 3 段とも報告なし |
| 規約検査 | `architecture-conventions.test.ts` 6 成功 / 0 失敗。層違反・循環・厳密重複の検出 0。`paste.js` と `.d.ts` は登録済みディレクトリ内であり、JS 本体に import がないことも確認 |
| 未検証 | 1 件（U-1: 実ブラウザ） |
| 要件 | 意図どおりと確認 5 / 全 14（全要件の経路を照合。失敗・仕様不明・実機確認待ちは成功に含めない） |
| シナリオ | 期待する挙動を確認 32 / 全 38、既存の自動テストが期待結果を実質検証 29 / 全 38 |
| spec 外の変更 | 独立した挙動追加 0 / 無関係な非挙動変更 0。既存本文を書き換える副作用は C-3 に集約 |
| 継ぎ目 | 14 件（Decision あり 12 / なし 2）、対価が実現していないもの 2（N-3、N-14） |
| 重複 | 6 組（語句・書式の定数、SHA 算出、フェンス判定、changeRoot 応答型、節の戻り値型、`intent.md` のファイル名。規約の厳密重複とは集計方法が異なる） |
| タスク | チェック済み 22 / 全 22。実装箇所は全件対応づけたが、5.2・7.1 等の完了条件を満たさない経路あり |
| 指摘 | CRITICAL 6 / SPEC 5 / WARNING 3 / SUGGESTION 0 / 判定外 1 |

#### 要件・シナリオ照合

コード・実測の欄は、部分一致ではなく期待結果を確認できたシナリオだけを計上した。通常の LF 入力で確認したシナリオに成功を計上しても、タブ・CRLF や未編集部分の保持を含めた要件全体の成功とはしない。

| 要件 | 挙動 / 実質テスト / 全 | 根拠 |
|---|---:|---|
| 意図の改訂 | 0 / 0 / 3 | 同梱 `sprt-opsx-intent/SKILL.md:20` に上書き禁止、両改訂方法、後続検証の指示あり。`sprt-opsx-review-change/SKILL.md:60-63` は現行 disk の意図を照合に使う。直接編集・HTML 改訂後それぞれのモデルによる照合と、案内を実際に返す場面は未観測。モデル指示に自動テスト追加は要求しない |
| 意図編集 HTML の作成 | 5 / 5 / 5 | `html.ts:349-372` は記録後の settled だけで消費、TUI は名前一致後に書いて通知。Bun で正常・中断・エラー・before のみ・次の propose の上書き、apply 側で再生成を確認 |
| 対象の一致 | 3 / 2 / 3 | `target.ts:158-180` は観測優先、`html.ts:391-397` は別場所・CLI 失敗を拒否。非 TUI は解決前に終了。archive テストは CLI 不在の代理であり、非 0 応答の経路を通さない（W-1） |
| best-effort | 2 / 1 / 3 | HTML 層だけの拒否を `extension-degradation.test.ts:305` で検査。書込み拒否は捕捉して従来の表示処理を変えないが、その表示のアサーションなし。一部の表示購読が拒否されるとページが出る（C-1）。途中失敗の無変更も未保証（C-6） |
| 単一ファイル化 | 1 / 1 / 1 | `html.ts:187-248` はインライン CSS・module・JSON のみ、外部参照なし。`file://` とレイアウトの実ブラウザ確認は U-1 |
| 編集欄 | 2 / 2 / 2 | `harness-intent-html.test.ts:246-328` は生成 module をスタブ DOM で動かし、本文を 4 欄、原文を `pre`、追記を別欄に置くことを確認 |
| 行数の警告 | 1 / 2 / 2 | スタブ DOM は通常の箇条書きで表示・再計算・超過時の組み立てを検査。純関数は 60/61 を検査。フェンス内コメントを含む 61 行では警告されない（C-2） |
| 改版標識 | 1 / 1 / 1 | `html.ts:107,152,400` の算出・埋め込みと、apply 後の新しい標識を確認 |
| 貼り付け用の文の組み立て | 2 / 2 / 2 | 無変更なら空、追記だけなら原文末尾にフェンス 1 個というシナリオを確認。組み直しでは未編集の本文も整形される（C-3） |
| 貼り付け用の文の形 | 1 / 1 / 2 | LF の 1 欄編集でも 5 節と標識を囲む。生成時 JSON のエスケープと出力フェンスは別々に検査されるが、生成後の出力を HTML に埋めるという WHEN は製品経路にない（S-4） |
| 貼り付け用の文の受け渡し | 2 / 2 / 2 | `harness-intent-html.test.ts:347` で結果の表示、clipboard stub の書込みと失敗時の `select()`。ブラウザに入力を保存する API は不使用 |
| コマンドの受け取り | 3 / 3 / 3 | ホストの最初のスペースでの分割と純関数・登録ハンドラを照合。通常の LF の 28 行は固定版 Editor 経由でも適用。規定外の短い囲みを受理（C-4）、元データを運べない入力あり（C-5） |
| 改訂の判定 | 5 / 5 / 5 | 古い標識、欠落・順序違い、原文削除、タブ置換を拒否。追加フェンス内部の `## Anchor` は節でない。追記なしを受理するかの要件文が曖昧（S-3） |
| 成功時の挙動 | 4 / 2 / 4 | 通常の 2 ファイルと通知、次の 1 行だけ、古い標識で無変更、HTML 再生成だけの失敗で Markdown を保持する分岐を追跡。テストの HTML 失敗は描画関数の throw、古い標識は既存 HTML を置かない（W-1）。保存済み・HTML 失敗時の次の手順は S-5 |

### 継ぎ目一覧

同じ決定で増えた関数・型・テストの import は境界ごとに束ねた。`entry → harness / verify / commands` と各層から `shared` への向きは既存許可内。兄弟層同士の import、パッケージ追加、新規ディレクトリ、ホストの変更はない。

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | HTML 生成・節型・ハッシュの入口。entry から import | 境界 / 抽象型 | `packages/spirits/src/harness/intent/html.ts:45,66,107,138`、`packages/spirits/src/index.ts:43` | 4・6・9・11 | ARCH-SPIRITS-LAYER | W-3 |
| N-2 | `html → paste.js` の text import、テスト用の通常 import、sibling 宣言と `IntentPaste*` / `IntentCountable` | 境界 / 抽象型 | `packages/spirits/src/harness/intent/html.ts:38`、`packages/spirits/src/harness/intent/paste.d.ts:13` | 5・10 | ARCH-RESOLVE、ARCH-LAYER-UNKNOWN | W-3 |
| N-3 | `entry / transcript / html → target`。対象追跡器を 2 消費者に共有 | 境界 / 抽象型 | `packages/spirits/src/harness/intent/target.ts:92,117`、`packages/spirits/src/index.ts:223` | 2・3 | ARCH-SPIRITS-LAYER、ARCH-CYCLE | C-1（表示縮退時に共有の前提が崩れる） |
| N-4 | tracker の `IntentStepPhase` / `IntentExec` / 設定・CLI 応答型（既存購読から移動した依存を entry が組む） | 抽象型 | `packages/spirits/src/harness/intent/target.ts:50-77`、`packages/spirits/src/index.ts:227-232` | 2・3 | ARCH-PI-BOUNDARY、ARCH-SPIRITS-LAYER | W-3 |
| N-5 | HTML の `agent_before_settle` 購読 | 拡張点 | `packages/spirits/src/harness/intent/html.ts:351` | 1 | ARCH-PI-BOUNDARY | なし |
| N-6 | HTML の `agent_settled` 購読 | 拡張点 | `packages/spirits/src/harness/intent/html.ts:358` | 1 | ARCH-PI-BOUNDARY | W-2 |
| N-7 | 拡張コマンド登録 | 拡張点 | `packages/spirits/src/commands/register.ts:539` | 7・11 | ARCH-PI-BOUNDARY | なし |
| N-8 | 生成元から browser への JSON / module の受け渡し | 境界 | `packages/spirits/src/harness/intent/html.ts:152,173,245` | 4・5・6・10 | なし | S-4 |
| N-9 | browser から command への貼り付け書式 | 境界 | `packages/spirits/src/harness/intent/paste.js:161-170`、`packages/spirits/src/commands/intent-apply.ts:109` | 7・8・11 | なし | C-3、C-4、C-5 |
| N-10 | entry の CLI runner / `resolveChangeRoot` を HTML とコマンドに注入 | 境界 | `packages/spirits/src/index.ts:243-264,288` | 3・7 | ARCH-SPIRITS-LAYER | W-3 |
| N-11 | entry からコマンドに `renderIntentHtml` を注入 | 境界 | `packages/spirits/src/index.ts:289`、`packages/spirits/src/commands/register.ts:160,551` | 11 | ARCH-SPIRITS-LAYER | なし |
| N-12 | `commands/register → intent-apply`。解析・副作用の分離、`IntentApply{Payload,Rejection,Result}` と FS のテスト入口 | 境界 / 抽象型 | `packages/spirits/src/commands/intent-apply.ts:47-65,109,180`、`packages/spirits/src/commands/register.ts:45` | 7・11・12 | ARCH-LAYER-UNKNOWN、ARCH-CYCLE | C-6、S-5 |
| N-13 | entry から `readIntentSections` / `IntentSectionReader` を追加注入 | 抽象型 / 境界 | `packages/spirits/src/index.ts:290`、`packages/spirits/src/commands/intent-apply.ts:72-86` | なし（6 の共有方針のみ、7・11 の注入一覧にない） | ARCH-SPIRITS-LAYER | S-1 |
| N-14 | `sha256Of?` オプションを 2 箇所で公開。どちらにも値が渡らない | 拡張点 | `packages/spirits/src/commands/register.ts:161`、`packages/spirits/src/commands/intent-apply.ts:197-203` | なし | ARCH-SPIRITS-LAYER | S-2、W-3 |

### 指摘

#### CRITICAL

- **[C-1] 意図表示だけが縮退しても HTML が書かれる。**
  - 場所: `packages/spirits/src/index.ts:223-234,261-265`、`packages/spirits/src/harness/intent/transcript.ts:76-87`。
  - 根拠: 表示の `input` と `tool_call` は `agent_before_settle` より先に登録される。ホストが最初の before 購読だけ拒否しても、entry の `intentTracker` と生き残った観測購読が残る。実際にこの順で拒否し、観測→正常終了を流すと、表示 entry 0、HTML あり、HTML 通知あり、エラー 0 だった。「意図表示の購読が無い run では HTML も作らない」に反する。`extension-degradation.test.ts:481` は件数だけ、`harness-intent-html.test.ts:654` は表示登録全体を省くので再現しない。
  - 満たされていない条件: 表示登録全体が成功した場合に限って、HTML の settle がその tracker を使えること。
  - 修正先: 実装。
  - 推奨: 表示登録が完了してから tracker を HTML に渡すか、登録完了フラグで発火を止める。最初の before 購読だけ拒否した実配線に観測と settle を流し、意図表示の縮退通知 1 件・HTML なしを確認する。対象外にすると、仕様で挙げた縮退時の余計な書込み・通知が残り、現行仕様では FAIL は変わらない。

- **[C-2] 実際は 61 行でも 59 行と表示される。**
  - 場所: `packages/spirits/src/harness/intent/paste.js:63-72`、`openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:127-141`。
  - 根拠: 57 本文行、シェルフェンスの開閉 2 行、フェンス内の `#` コメント 2 行で計 61 行。実測は `{lines:59,over:false}`。節の見出しは `html.ts:66-90` が既に本文から除外しており、フェンス内のコメントは見出しではない。既存の 60/61 テストにはフェンス内コメントがない。
  - 満たされていない条件: 見出しと空行だけを除外し、フェンス内の非空本文を含めた合計が 60 を超える場合に警告すること。
  - 修正先: 実装。
  - 推奨: 節の構造と本文を区別して数え、`#` の先頭一致で本文を除外しない。60/61 とフェンス内コメント、超過時の組み立てを一緒に固定する。対象外にすると同じファイルでレビューとブラウザが異なる件数を使い、現行仕様では FAIL は変わらない。

- **[C-3] 追記だけでも未編集の Markdown を黙って変更する。**
  - 場所: `packages/spirits/src/harness/intent/paste.js:103-106,161-169`、`packages/spirits/src/commands/intent-apply.ts:244`。
  - 根拠: `sectionText` が全欄に先頭・末尾の空白除去をかけ、5 節外の冒頭は再構築しない。追加の依頼だけを入力して成功した実測で、編集していない Anchor の `    command --flag  ` が `command --flag` になり、インデントによる Markdown のコード表示が失われた。本 change の実ファイルから組み立てても冒頭の `# Intent` が落ちた。組み立て・apply のテストは未編集欄の一部文字列しか固定しない。
  - 満たされていない条件: 全文を書き戻しても、利用者が編集していない本文・非編集領域を意図せず変更しないこと。
  - 修正先: 実装。
  - 推奨: 元の節境界・冒頭を保持し、編集された欄と明示的な原文追記だけを差し替える。値をトリムせず次の見出しに必要な改行だけを補う。対象外にすると HTML 以外で付けたタイトルや Markdown の意味が変わる。同じ機能を現行意図で出す限り FAIL は変わらない。

- **[C-4] 全文より短い外側フェンスを受理する。**
  - 場所: `packages/spirits/src/commands/intent-apply.ts:109-132`、`openspec/changes/add-intent-edit-html/tasks.md:34`。
  - 根拠: parser は行全体が閉じフェンスかだけを見て、本文中の最長バッククォート連を比較しない。開閉 3、本文にインラインの 5 連を持つ入力を実行し `kind: ok` を確認した。タスク 7.1 の「内容より短いフェンスは不一致」と、規定外の形を拒む受け取り条件に反する。正規の builder はこの形を作らないが、コマンドの入力検査の約束である。
  - 満たされていない条件: 受理した外側フェンスは、取り出した本文中のすべてのバッククォート連より長いこと。
  - 修正先: 実装。
  - 推奨: 本文抽出後、改訂処理へ進む前に開き側の長さと最長連を比較し、同長・短い場合は書かずに理由を返す。対象外にすると builder と parser の許容する書式が異なるままで、現行タスクでは FAIL は変わらない。

- **[C-5] 固定ホストが原文を変換するため、無改変でも正規の貼り付けを適用できない。**
  - 場所: `packages/spirits/src/harness/intent/html.ts:282-293,310`、`packages/spirits/src/commands/intent-apply.ts:237-239`、固定 Pi TUI 1.8.0 の `dist/components/editor.js:936,1052,1121`、`openspec/changes/add-intent-edit-html/design.md:153-165`。
  - 根拠: 固定版の公開 `Editor` に生成した 28〜29 行を bracketed paste し、Enter の submit を取得してから実 apply に渡した。タブなし LF は成功。原文にタブ 1 個または CRLF があると、直接渡せば双方成功する同じ文が、Editor 経由ではタブ→空白・CRLF→LF となり、直接編集案内で拒否された（書込み 0）。原文変換の拒否自体は spec どおりだが、変換は利用者の手編集ではなく、正規の経路で必ず起きる。既存の成功テストの `\t` 付きフィクスチャも Editor を通していない。Decision 8 はこの条件を設計の見直し条件に挙げている。
  - 満たされていない条件: 正規のブラウザ→Pi 入力→apply の経路で、保護する原文の内容を正確に運ぶか disk から保持できること。
  - 修正先: 実装と、採る形式に対応する spec。
  - 推奨: 改版照合と無正規化を残し、転送層で可逆にエスケープするか、原文を転送せず照合した disk から保持する案を選ぶ。固定版 Editor を通しタブ・CRLF を含む成功ケースを確認する。対象外にするなら、対応する原文を LF・タブなしに明示的に限定し、ページでコピー前に直接編集を案内する。現行の範囲のまま除外すれば FAIL は変わらない。

- **[C-6] 書き込み失敗時に既存ファイルを保つ保証がない。**
  - 場所: `packages/spirits/src/harness/intent/html.ts:401-404`、`packages/spirits/src/commands/intent-apply.ts:201-203,243-258`。
  - 根拠: 既定の `writeFile` で宛先を直接開くと、既存ファイルは書込み完了前に切り詰められる。開けた後の書込みエラーでは、新規 HTML に空や途中のファイルが残るか、既存 HTML / 正本が欠けうる。同じ例外処理は自動生成で無通知、apply の正本書込みでは「何も変わっていない」、HTML 書込みでは「古い」と通知する。書けないと無変更のシナリオを、chmod で open 前に拒否するテストだけでは保証できない。
  - 満たされていない条件: 書込み完了前にエラーが発生しても対象に新規・途中のファイルを残さず、既存内容が失われないこと。
  - 修正先: 実装。
  - 推奨: 同じディレクトリの一時ファイルを完全に書いた後だけ置換し、失敗時は一時ファイルを除去する。HTML 単独の失敗で正本を戻さない順序は維持し、同梱スキル向けの差分比較・冪等書込みとは共通化しない。対象外にすると容量・I/O 障害時に正本やページが壊れうるため、無変更を約束する限り FAIL は変わらない。
  - 要確認: OS の容量不足による部分書込みは未注入。隔離 FS で open 後に書込み失敗を発生させ、既存ファイルの全バイトと一時ファイルの残存を検査する。

#### WARNING

- **[W-1] 一部のシナリオは、期待する副作用の組み合わせまで検査していない。** 場所: `packages/spirits/test/harness-intent-html.test.ts:587,627,654`、`packages/spirits/test/commands-intent-apply.test.ts:382,450`。archive のケースは CLI 不在を模擬、書込み拒否は従来の表示 entry を未検査、古い標識は既存ページを置かず、HTML 単独失敗は renderer の throw のみ。修正先: 実装（テスト）。推奨: `status` の非 0、失敗時の表示 entry、既存ページのバイト不変、HTML 宛先の実書込み失敗をそれぞれ確認する。対象外にすると現在の代理条件だけが残り、総合判定は変わらない。C-1 の部分登録再現はこの警告に含めず、修正必須とする。
- **[W-2] settled の登録順に関する計画が古い。** 場所: `openspec/changes/add-intent-edit-html/design.md:237`、`openspec/changes/add-intent-edit-html/tasks.md:29-30,66`、`packages/spirits/src/index.ts:260-291`。実際は routing → HTML → commands → verify。`before_settle` は記載どおり。登録位置を採用した経緯は follow-up にあるが本文と矛盾する。修正先: 文書のみ。推奨: 6.2 と継ぎ目表を実順に直し、成功時や拒否時に必要なのが件数・順序のどちらかを明記する。対象外にすると古い順序の記録が残り、総合判定は変わらない。
- **[W-3] 層を分けた結果、同じ定義が複数箇所に残る。** 場所: `packages/spirits/src/harness/intent/paste.js:22-31` と `packages/spirits/src/constants.ts:488,1462-1477`（コマンド名・標識など）、`packages/spirits/src/commands/intent-apply.ts:69-96,203,213` と `packages/spirits/src/harness/intent/html.ts:45,95-109` / `packages/spirits/src/harness/intent/target.ts:31,57` / `packages/spirits/src/verify/change-root.ts:34-39`（型・フェンス・ハッシュ・ファイル名）。例えば片側でフェンスの閉じ方を直すと、ページの節切りと apply の囲み検証が異なる規則になる。digest の違いはどのページも stale にしうる。型を構造で受けること自体は層を保つために妥当。修正先: 実装。推奨: まず実際に渡すページ定数の二重定義を減らし、同じフェンス規則・ハッシュの所有者を決める。別の抽象層は作らず、兄弟層間 import を避ける。対象外にすると 6 組の変更点を同期し続ける必要があるが、現時点の重複だけで判定は変わらない。

#### SPEC

- **[S-1] `readIntentSections` の境界が Decision にない。** 場所: `openspec/changes/add-intent-edit-html/design.md:199-214`、`packages/spirits/src/index.ts:290`、`packages/spirits/src/commands/intent-apply.ts:86`（N-13）。Decision 6 は走査規則の共有を決めているが、Decision 11 の実装形は注入 2 本のみ。tasks の follow-up は実態の記録で選択の承認ではない。修正先: design。推奨: 残すなら Decision 11 と継ぎ目表に、第 3 の注入の対価（重複しない節走査）と撤回条件を書く。取り除くなら節パーサーの所有場所を両層が参照できる既存の共有層へ移して注入を外す。対象外にすると未判断の層間契約が残り BLOCKED は変わらない。
- **[S-2] SHA-256 の未使用注入口が設計なしで公開される。** 場所: `packages/spirits/src/commands/register.ts:161,546-551`、`packages/spirits/src/commands/intent-apply.ts:197-203`（N-14）。登録型に設定しても渡されず、apply の注入も全呼び出しで未設定。修正先: design または実装。推奨: 取り除くなら両オプションを落とし、既存の共通場所から同じ算出を呼ぶ。残すなら変える必要のある理由、所有者、撤回条件を design に追記し、注入を実配線・テストで使う。対象外にすると実際には効かないオプションが残り BLOCKED は変わらない。
- **[S-3] 原文を変えない場合もフェンス 1 個が必要なのか不明。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:174-177,224-226`、`openspec/changes/add-intent-edit-html/design.md:155`。差分は「その後ろに…1 個だけ」を必須と読めるが、完了条件だけの編集で追記はない。Decision 8 と実装は完全一致も受理する。「何も書かなければならない。(MUST NOT)」も禁止文としては不明瞭。修正先: spec。推奨: 「完全一致、または既存内容をそのまま保って有効なフェンスを 1 個だけ追記」「いずれも満たさなければ何も書いてはならない」と明記する。対象外にすると archive 後も追記なしの許否が読み手次第になり BLOCKED は変わらない。
- **[S-4] 貼り付け文を HTML に再度埋め込むというシナリオが実際の経路と違う。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:179-182`、`packages/spirits/src/harness/intent/html.ts:173,310`。生成時の本文は JSON としてエスケープするが、編集後の文は DOM の `textarea.value` に入れるだけ。後者は要素を閉じない設計として妥当。修正先: spec。推奨: 生成時の JSON 復元と、生成後に入力した値を壊さず `textarea` に表示する経路を別の観測条件として書く。対象外にすると実製品にない操作をシナリオに残すため BLOCKED は変わらない。
- **[S-5] HTML 再生成だけが失敗した場合に `/opsx-update` を入力欄へ入れる条件が不明。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:254-271`、`packages/spirits/src/commands/register.ts:553-563`。要件の「最後に」は正本が保存された場合すべてとも読める。実装とテストは完全成功だけに限定し、部分成功では警告だけ出す。修正先: spec。推奨: 次の 1 行を入れるのが完全成功のみか、正本保存済みの部分成功も含むか決め、WHEN と THEN に明記する。対象外にすると古い HTML を見ながら進む条件が不明のままで BLOCKED は変わらない。

#### SUGGESTION

なし。

### 判定に数えない指摘

- **[X-1] 同一 change を別セッションで同時改訂する場合の排他**（参考: WARNING / 置き理由: まれな構成）。場所: `packages/spirits/src/commands/intent-apply.ts:215-244`、`openspec/changes/add-intent-edit-html/design.md:254`。理由: 同じ SHA を両セッションが読み、片方の保存までにもう片方が照合すると後勝ちになり得る。通常手順は 1 人 1 change、成果物に同時改訂シナリオはない。推奨: 同時改訂を支援する別変更で排他下の照合・保存を設ける。対象外にする場合は単独利用前提で、既存判定は変わらない。C-6 の通常の単独書込みの失敗とは別。

### 未検証の項目

- **[U-1] 実ブラウザでの `file://` 表示・狭幅レイアウト・クリップボード不可時の選択**。理由: 実行可能な Chromium / Chrome / Firefox が環境にない。生成 module を実行したスタブ DOM と CSS 検査は済んだが、ブラウザによる module のロード、textarea の実動作、幅と選択状態を代替しない。決着に必要なもの: 実ブラウザで生成ファイルを直接開き、狭幅・ネットワークアクセスなし・編集からコピーまたは全選択まで確認する。TUI 部品の複数行 submit は固定版の公開 Editor で実測済みだが、実ブラウザとの連結はこの項目に残る。

### 意図からの照合

- 4 項目は 44 行（Anchor 4、やること・やらないこと 28、完了条件 7、未決事項 5）。上限 60 内。依頼の原文は除外。
- `target.ts`・既存表示の配線・`html.ts` のイベントは Anchor 1 と「確定後に同じ対象へ書く」、HTML / paste / コマンドと定数・同梱スキルは「4 欄の編集→LLM なしの書戻し」と改訂規則、テスト・配布検査は完了条件。4 README と設計書の説明は同じ経路の説明。差分に HTTP 配信、store の持ち回り、update 後の自動再生成、別コマンド、保存 API、レビュー手順の変更はない。
- C-1 は既存表示と共有する縮退の契約を、C-3 は追記だけ・編集した全文という契約をそれぞれ破る。意図外の機能追加としては数えず、本来の重大度を保持した。

### verify1 との突き合わせ

- 警告 1（注入数）は採用し、判断記録のない追加境界として S-1 に変更。未使用 SHA の提案 1 は採用し、S-2 と W-3 に分離した。
- 警告 2（順序）を W-2 として採用。警告 3（行数）は 61→59・警告なしを実測したため C-2 に引き上げた。
- 警告 4（実機）は、LF の複数行入力とタブ/CRLF 変換を Pi TUI 1.8.0 の Editor で実測して C-5 に具体化した。実ブラウザ側は U-1 のまま。verify1 の「36 直接」を 29 としたのは、代理条件や前後の副作用を検査しないものを、シナリオ全体のテストには数えなかったため。
- 提案 2（未注入の登録テスト）は不採用。本番 entry は 3 依存を全て渡し、手で省いた構成は当 change の通常利用を代表しない。提案 3（本仕様と順番矛盾）は不採用。本仕様 `openspec/specs/opsx-intent/spec.md:45` は 5 項目の集合を列挙し、順序を規定しない。提案 4（未追跡ファイルのコミット）は不採用。対象に未追跡を含めて検証しており、コミットは製品挙動や archive の判定条件ではない。
- C-1・C-3・C-4・C-6 は、新規ファイルとテストの対応を確認するだけでは見つからない。拒否の時点、未編集のバイト、parser が受理する入力、ファイルの open 後の失敗まで追った結果である。

### 次の手順

- FAIL: C-1〜C-6 を apply で修正して再検証する。C-5 の転送方式変更は原文の比較要件を変えない範囲を先に選び、必要なら差分 spec を合わせる。
- BLOCKED: S-1〜S-5 について利用者の判断を得る。採用する境界と文言を決めるまで archive しない。
- UNVERIFIED: 実ブラウザが使える環境で U-1 を測り、再検証する。別環境のスイート結果で補う場合は、対象変更の `suite-run.log` に作業ツリー指紋とコマンド・件数を記録する。

### 修正指示

- **[C-1]** `packages/spirits/src/index.ts:223-234`：意図表示の登録がすべて成功するまでは、HTML 層に tracker を公開しない。一部の購読だけ残るホストで観測→settle を検査する。
- **[C-2]** `packages/spirits/src/harness/intent/paste.js:63-72`：空行と見出しだけを除き、フェンス内の `#` を含む非空本文を数える。61 行で警告し、組み立ては継続するテストを足す。
- **[C-3]** `packages/spirits/src/harness/intent/paste.js:103-106,161-169`：編集しなかった節と冒頭を保持し、編集した箇所と追記だけを変更する。Markdown の空白に意味がある本文で確認する。
- **[C-4]** `packages/spirits/src/commands/intent-apply.ts:109-132`：本文中の最長バッククォート連より外側フェンスが長いことを、書込み前に検証する。
- **[C-5]** `packages/spirits/src/commands/intent-apply.ts:237-239`：原文を無正規化で保つ。可逆な転送形式か SHA-256 照合済みの disk の原文を用いる方式を選び、固定ホストの Editor を通したタブ・CRLF の正常改訂を確認する。
- **[C-6]** `packages/spirits/src/commands/intent-apply.ts:243-258`、`packages/spirits/src/harness/intent/html.ts:401-404`：新しい内容を完全に書き終わるまで対象を置換せず、失敗時は対象を保存前のままにする。HTML のみ失敗した場合は、保存済みの正本を戻さない。
