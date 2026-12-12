## Deep Verification Report: add-intent-edit-html

- 検証対象: `fd61984a803d45e555a86dd469dbde762e90160a..fd61984a803d45e555a86dd469dbde762e90160a`（基点 `origin/main`、未コミット変更あり。前回も同じ HEAD の未コミット状態なので、前回レポートの指摘箇所と今回の tasks 11.1–11.8 を再検証の範囲とした。HEAD との差分だけで前回以降に変更されたとはみなしていない。）
- テストコマンド: `HOME=<一時 HOME> bash scripts/test-clean-env.sh check test install tmux-verify`。作業ツリーのインストール済みホストは 1.6.0 なので、隔離コピーを `bun install --frozen-lockfile --ignore-scripts` で構築し、Pi / Pi TUI **1.8.0** と Bun **1.4.2** で実行した。別途、生成物を headless Chromium **131.0.6778.85** で `file://` から開き、公開 Pi `Editor` のペーストと apply 関数まで追った。
- strict 検証: `openspec validate add-intent-edit-html --strict`（終了 0、変更は有効）。`status` は repo-local / spec-driven、`instructions apply` は 30/30 完了。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更なし。規約検査・許可表・基数も変更なし）。
- verify1 レポート: `openspec/changes/add-intent-edit-html/verify1.md`（前回の参照先として、独立検証の後で照合）。
- モード: 再検証（前回: `openspec/changes/add-intent-edit-html/d-verify1.md`）。

### 判定

**FAIL / BLOCKED — archive 不可。**

以前の再現条件では部分登録、タイトル・本文の空白保持、短いフェンスが直った。実ブラウザでは、本文の `#123` を落として 61 行の警告を出さず、編集していない CRLF 入りの欄から書き戻し文を作る。原文のタブ・CR を対象外とした新要件も、入力が元の文字を保持する場合にはコマンドが拒否しない。前回の SPEC 5 件は未解消。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1993 成功 / 0 失敗（140 ファイル、8948 アサーション、117.75 秒）。installer 97 / 0、tmux-verify 185 / 0。Biome と型検査 2 段は報告なし |
| 規約検査 | `architecture-conventions.test.ts` 6 成功 / 0 失敗。未解決 import、層違反、循環、厳密重複の増加は報告なし |
| 未検証 | なし。前回 U-1 は実ブラウザで解消。モデル指示の 3 シナリオは今回の変更箇所ではないため、前回の未観測という結論を引き継ぐ |
| 要件 | 意図どおり 7 / 全 14。変更候補以外は前回の照合を引き継いだ。個別シナリオが通っても、要件全体に反例または SPEC があるものは成功に含めない |
| シナリオ | 挙動確認 32 / 38、既存の自動テストが実質的 30 / 38。前回から縮退 +1、CRLF の無編集判定 −1。縮退の自動テスト +1 |
| spec 外の変更 | 独立して挙動を変える追加 0 / 非挙動 0。不正な書き戻しは C-2・C-3・C-5 で扱う |
| 継ぎ目 | 前回から引き継ぎ 14 件（Decision あり 12 / なし 2）、対価未実現 1（N-14。N-3 は縮退修正で解消）。今回の追加境界 0 |
| 重複 | 前回の 6 組が残る。行数側にもフェンス判定が増えたが既存の同じ規則の重複に含めた |
| タスク | チェック 30 / 30。11.2・11.3 の指定された回帰ケースは通るが、より一般の完了条件の残りは C-2・C-3。11.5 の文書は存在するが新要件に対する実装の反例は C-5 |
| 指摘 | CRITICAL 3 / WARNING 2 / SPEC 6 / SUGGESTION 0 / 判定外 1 |

B-1 の採用結果は Git メタデータと追跡済みの `node_modules` テストフィクスチャを含む隔離コピーのもの。準備中、不完全なコピーでは Git とフィクスチャの欠落がテストに影響した。元のツリーに対する失敗ではなく、完全なコピーで全件をやり直した。過去ログを実行結果に代用していない。

### 前回指摘の再検証

| 前回 ID | 状態 | 今回の証拠 |
|---|---|---|
| C-1 | 解消 | `packages/spirits/src/index.ts:223–238,267` は表示登録完了後にだけ tracker を公開する。`html.ts:372–386` で tracker なしを停止し、`packages/spirits/test/extension-degradation.test.ts:506–542` は最初の settle 購読のみ拒否しても HTML と通知が増えないことを実配線で検査。今回 pass |
| C-2 | 未解消（一部修正） | フェンス内コメント 2 行の例は実ブラウザで `61 / 60` と警告を確認。フェンス外の見出しでない `#123` はまだ脱落する（C-2） |
| C-3 | 未解消（一部修正） | 通常の LF では `# Intent`、4 空白インデント、行末 2 空白を保持し、追記だけが増えた。CRLF が編集欄にだけある場合は、操作していない欄を変更扱いして書き戻せる（C-3） |
| C-4 | 解消 | `packages/spirits/src/commands/intent-apply.ts:133–140` が最長連と開きフェンスを比較。`packages/spirits/test/commands-intent-apply.test.ts:228–242` は外側 3・5 を拒否し 6 で元の本文を得る。今回 pass |
| C-5 | 未解消（通常の貼り付けは文書化した範囲どおり） | 原文にタブまたは CRLF を含むページからの通常貼り付けは拒否・書込み 0 を再現。タブが残ったブラウザ出力または CRLF を保持した文をハンドラの形で渡すと、同じコマンド実装が両方を適用し書込み 2 件（C-5） |
| C-6 | 旧保証との差は解消 | `spec.md:84–92` と `design.md:187–188` が、宛先を開けない場合の無変更と open 後の I/O 障害を区別。`packages/spirits/src/constants.ts:1517–1525` は正本の内容確認を促し、無変更とは言わない。一時ファイルによる保護は追加されておらず、途中失敗で内容が欠けうるという事実は残る。仕様の残る曖昧さは S-6 |
| W-1 | 未解消 | 代理入力・未検査の副作用がある（W-1） |
| W-2 | 解消 | `design.md:243`、`tasks.md:30,66` と `packages/spirits/src/index.ts:223–320` の順が一致。`settled` は routing → intent html → commands → verify、`before_settle` は transcript → HTML → verify |
| W-3 | 未解消 | 定数・フェンス・SHA-256・構造型・ファイル名の重複が残る（W-3） |
| S-1 | 未解消 | 3 本目の節読取り注入を Decision 11 はまだ記録していない |
| S-2 | 未解消 | SHA-256 の未配線オプションが存続 |
| S-3 | 未解消 | 追記なしを許す実装と、1 個必須と読める仕様が存続 |
| S-4 | 未解消 | 選択欄の `.value` に書く実装に対し、仕様は生成後の文を HTML に埋め込むと書く |
| S-5 | 未解消 | HTML 再生成だけに失敗したとき、入力欄を更新する条件が未確定 |
| U-1 | 解消 | Chromium の生成ページは幅 375 CSS px で横方向の溢れなし、編集欄 4、原文は `pre`、ページの外部リクエスト・実行時例外 0。コピー成功側は API スタブ、不可側は API を無効にして実際の textarea の全選択（LF の例で 292/292 文字）を確認。生成文を実 `Editor` にペースト・送信し、コマンドの先頭スペース分割に相当する引数を apply に渡した（製品 TUI 全体を駆動したテストではない） |

この表の `design.md`・`spec.md`・`tasks.md` は対象変更ディレクトリのもの。その他の要件・継ぎ目は今回の候補箇所から外れるため、前回の結論を引き継いだ。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | HTML 生成・節型・ハッシュ | 境界 / 抽象型 | `packages/spirits/src/harness/intent/html.ts:45,66,107,144` | 4・6・9・11 | ARCH-SPIRITS-LAYER | W-3 |
| N-2 | `html → paste.js` の text import と型宣言 | 境界 / 抽象型 | `packages/spirits/src/harness/intent/html.ts:38`、`packages/spirits/src/harness/intent/paste.d.ts:13` | 5・10 | ARCH-RESOLVE、ARCH-LAYER-UNKNOWN | W-3 |
| N-3 | 共有 tracker | 境界 / 抽象型 | `packages/spirits/src/harness/intent/target.ts:92,117`、`packages/spirits/src/index.ts:223–238` | 2・3 | ARCH-SPIRITS-LAYER、ARCH-CYCLE | なし（旧 C-1 解消） |
| N-4 | tracker の設定・CLI 応答型 | 抽象型 | `packages/spirits/src/harness/intent/target.ts:50–77` | 2・3 | ARCH-PI-BOUNDARY、ARCH-SPIRITS-LAYER | W-3 |
| N-5 | HTML の `agent_before_settle` 購読 | 拡張点 | `packages/spirits/src/harness/intent/html.ts:372` | 1 | ARCH-PI-BOUNDARY | なし |
| N-6 | HTML の `agent_settled` 購読 | 拡張点 | `packages/spirits/src/harness/intent/html.ts:379` | 1 | ARCH-PI-BOUNDARY | なし（旧 W-2 解消） |
| N-7 | apply コマンド登録 | 拡張点 | `packages/spirits/src/commands/register.ts:539` | 7・11 | ARCH-PI-BOUNDARY | なし |
| N-8 | ブラウザ JSON / module | 境界 | `packages/spirits/src/harness/intent/html.ts:165–179,249–262` | 4・5・6・10 | なし | S-4 |
| N-9 | ブラウザ→コマンドの貼り付け書式 | 境界 | `packages/spirits/src/harness/intent/paste.js:190–204`、`packages/spirits/src/commands/intent-apply.ts:119–145` | 7・8・11 | なし | C-3、C-5 |
| N-10 | CLI runner と resolver の注入 | 境界 | `packages/spirits/src/index.ts:243–267,288` | 3・7 | ARCH-SPIRITS-LAYER | W-3 |
| N-11 | renderer の注入 | 境界 | `packages/spirits/src/index.ts:289`、`packages/spirits/src/commands/register.ts:551` | 11 | ARCH-SPIRITS-LAYER | なし |
| N-12 | apply モジュールと副作用の入口 | 境界 / 抽象型 | `packages/spirits/src/commands/intent-apply.ts:47–65,119,197`、`packages/spirits/src/commands/register.ts:45` | 7・11・12 | ARCH-LAYER-UNKNOWN、ARCH-CYCLE | S-5、S-6 |
| N-13 | 節読取りの注入 | 境界 / 抽象型 | `packages/spirits/src/index.ts:290`、`packages/spirits/src/commands/intent-apply.ts:86` | なし（6 の規則共有のみ） | ARCH-SPIRITS-LAYER | S-1 |
| N-14 | SHA-256 の上書きオプション | 拡張点 | `packages/spirits/src/commands/register.ts:161`、`packages/spirits/src/commands/intent-apply.ts:207–220` | なし | ARCH-SPIRITS-LAYER | S-2、W-3 |

### 指摘

#### CRITICAL

- **[C-2] 本文 61 行でも `#123` が見出し扱いされ、警告されない。**
  - 場所: `packages/spirits/src/harness/intent/paste.js:79–96`、`openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:130–143`。
  - 根拠: 57 本文行 + 見出しではない単独行 `#123` + 残り 3 欄に 1 行ずつで、非空本文は 61 行。Chromium の表示は `60 / 60 行`（警告なし）。比較用の 54 本文行 + シェルフェンスとコメント 4 行 + 他 3 欄では `61 / 60 行（上限を超えています）` になり、その後も組み立てられた。純関数テストはフェンス内を固定したが、本文と見出しのプレフィックス差は固定していない。
  - 満たされていない条件: 空行と実際の見出し以外の本文は、先頭文字によらず 60 行の計算に含まれること。
  - 修正先: 実装。
  - 推奨: 4 欄には既に構造見出しを渡していないので、まず空行以外の欄本文を数える規則に揃え、`#123` を含む 61 行で警告・組み立て継続を固定する。対象外にするなら Markdown の見出しではない行も除くと仕様を狭めることになり、現行仕様のままでは FAIL は変わらない。

- **[C-3] 編集欄に CRLF があると、無編集でも書き戻しを作る。**
  - 場所: `packages/spirits/src/harness/intent/html.ts:269–279,304–324`、`packages/spirits/src/harness/intent/paste.js:183–198`、`openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:155–163,188`。
  - 根拠: 原文と見出しは LF、Anchor 本文だけ CRLF の生成ページで、何も入力せず「貼り付け用の文を作る」を押した。ブラウザの textarea は初期値を LF にするが、`current()` は JSON の CRLF と比較するのでコマンド文ができた。公開 `Editor` へ貼って apply すると `applied`、書込み呼び出し 2 件。通常の LF で同じ操作は「変更はありません」、追加依頼だけなら元本文を保持した。ターミナルに既に貼ったテキストの正規化を許す文は、貼り付け文を作る前の誤検出を許していない。
  - 満たされていない条件: 画面上の 4 欄が初期状態で追加依頼も空なら、ブラウザによる初期値の改行変換だけで書き戻し文を生成しないこと。
  - 修正先: 実装。
  - 推奨: 代入後の textarea 値を変更比較の初期値にし、別に保持した元本文は未編集の欄を組み立てるときに使う。原文が LF で欄だけ CRLF のケースを固定する。対象外にするなら混在改行ファイルを HTML 改訂の対象から外す判断が必要で、除外を明記しない限り無編集で正本が変わり得て FAIL は変わらない。

- **[C-5] 原文のタブ・CR 非対応を仕様にしたが、コマンドはバイトが一致すれば受け付ける。**
  - 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:224–230`、`packages/spirits/src/commands/intent-apply.ts:246–262`、`packages/spirits/test/commands-intent-apply.test.ts:313–331,433–437`。
  - 根拠: 固定版 `Editor` を経た正規ペーストは拒否され直接編集を案内する。タブを保持した生成済みペースト文を `Editor` を経ずハンドラの引数形で渡すと成功。原文を CRLF のまま保った引数も成功した。比較は disk の適格性ではなく受信文との等値だけを調べる。既存成功テストも原文にタブを含む直接入力を認めている。
  - 満たされていない条件: 受信文が一致しても、disk の原文の節にタブまたは CR がある場合はコマンドが書込み前に拒否し、直接編集を案内すること。
  - 修正先: 実装（拒否を入力変換時だけに限る判断なら spec）。
  - 推奨: 現行要件を維持するなら disk 側の原文を取り出した直後にタブ・CR の有無を判定し、書込みなしで直接編集を案内する。正常 fixture と、バイト一致でも拒否する fixture を分ける。対象外にするなら MUST を「受信文が正規化されて一致しない場合」に限定し、一致した直接入力が通る現状を明記する。仕様を変えずに直接入力を対象外扱いしても FAIL は変わらない。

#### WARNING

- **[W-1] 一部のテストはシナリオの副作用まで検査しない。** 場所: `packages/spirits/test/harness-intent-html.test.ts:587–597,639–652`、`packages/spirits/test/commands-intent-apply.test.ts:401–412,469–485`。CLI の非 0 ではなく fake の応答不足、HTML open 拒否時の表示 entry 未確認、古い改版標識では既存 HTML のバイト未比較、部分成功は実書込みでなく renderer の throw。修正先: 実装（テスト）。推奨: それぞれ CLI 非 0、表示 entry、既存ページのバイト不変、実 HTML 宛先の open 拒否を固定する。対象外にするなら代理テストだけが残り、今回の判定は変わらない。
- **[W-3] 同じ定数と判定が複数箇所に残る。** 場所: `packages/spirits/src/harness/intent/paste.js:21–31,59–62,83–93,111–118`、`packages/spirits/src/constants.ts:488,1471–1485`、`packages/spirits/src/harness/intent/html.ts:95–109`、`packages/spirits/src/commands/intent-apply.ts:68–105,220,230`、`packages/spirits/src/{harness/intent/target.ts,verify/change-root.ts}:31–57`。コマンド名・標識、ハッシュ、フェンス規則、応答型、節型、ファイル名の 6 組。例えばコマンド定数だけ改名すると生成文は旧コマンドを呼ぶ。今回の最長連比較も `fenceFor` と同じ走査を持つ。修正先: 実装。推奨: コマンド名と標識はページデータから渡し、SHA とフェンス規則は既存層を壊さない単一の所有箇所に寄せる。対象外にするなら 6 組を同期して直す必要が残るが、今回の判定は変わらない。

#### SPEC

- **[S-1] `readIntentSections` の注入が設計判断にない。** 場所: `openspec/changes/add-intent-edit-html/design.md:205–220,246–247`、`packages/spirits/src/index.ts:290`、`packages/spirits/src/commands/intent-apply.ts:86`。tasks には実態の記録があるが Decision 11 が承認する注入は 2 本（N-13）。修正先: design / 実装。推奨: 残すなら Decision 11 と継ぎ目表に 3 本目の理由（節走査の重複防止）・撤回条件を追加する。取り除くなら節走査を両層から許可された共有の場所に寄せ、その注入を外す。対象外にすると未判断の契約が残り BLOCKED は変わらない。
- **[S-2] SHA-256 の未配線オプションが設計なしで公開される。** 場所: `packages/spirits/src/commands/register.ts:158–161,546–552`、`packages/spirits/src/commands/intent-apply.ts:207–220`（N-14）。登録時に渡しても apply へ運ばれず、apply の option も本番・テストで未設定。修正先: design / 実装。推奨: 取り除くなら両 option を削除し単一の digest を使う。残すなら必要な変種・対価・撤回条件を design に書き、実配線とテストで使う。対象外にすると効かない契約が残り BLOCKED は変わらない。
- **[S-3] 原文が完全一致しても追記フェンス 1 個が必要と読める。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:226–229`、`packages/spirits/src/commands/intent-apply.ts:162–166`。完了条件のみの編集には追記がないが実装と Decision 8 は受理する。「何も書かなければならない。(MUST NOT)」も禁止条件として曖昧。修正先: spec。推奨: 完全一致または有効な 1 ブロックの追記を許し、条件不成立時は「何も書いてはならない」とする。対象外にすると通常の 1 欄編集を許すかが不明なままで BLOCKED は変わらない。
- **[S-4] 実製品にない「生成後の貼り付け文を HTML に埋め込む」操作が残る。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:180–183`、`packages/spirits/src/harness/intent/html.ts:177–179,304–324`。生成元だけを JSON にエスケープし、操作後の文は textarea の `.value` へ代入する。修正先: spec。推奨: 初期本文の安全な復元と、操作結果がテキスト欄に壊れず表示されることを別々に記述する。対象外にすると実在しない観測手順が本仕様に残り BLOCKED は変わらない。
- **[S-5] HTML 再生成だけ失敗したとき、入力欄へ次の手順を入れるか未確定。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:257–274`、`packages/spirits/src/commands/register.ts:553–563`。「最後に」は正本保存済みの部分成功も含むと読めるが、実装が次の手順を入れるのは完全成功だけ。修正先: spec。推奨: 完全成功のみ prefill し、部分成功では警告だけという現状を選ぶなら両方の THEN に明記する。対象外にすると部分成功後に何が入力欄へ現れるかが不明で BLOCKED は変わらない。
- **[S-6] open 前後を区別した後も、既存ページの状態を説明する仕様が揃わない。** 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:84–92,258,271–274`、`openspec/changes/add-intent-edit-html/design.md:187,224`、`packages/spirits/src/commands/intent-apply.ts:265–275`。既存 HTML があって再生成時に開けなければ無変更だが、best-effort の THEN は事前に無いとは限定せず「HTML は無く」とする。逆に open 後の失敗は空・途中の可能性があるが、部分成功の通知は「古い」とだけ書く。修正先: spec。推奨: open 前は「生成・変更しない」、open 後の部分成功は「正本は保存済み、HTML は更新を保証しない」と明記する。一時ファイルを導入する判断とは分ける。対象外にすると利用者が旧版の存在や完全性を誤認でき、BLOCKED は変わらない。

#### SUGGESTION

なし。

### 判定に数えない指摘

- **[X-1] 同一 change への同時書込みの排他**（参考: WARNING / 置き理由: まれな構成）。場所: `packages/spirits/src/commands/intent-apply.ts:222–262`、`openspec/changes/add-intent-edit-html/design.md:260`。前回から変更されない単独利用前提で、別セッションが同時に同じ SHA を照合すると後勝ちになり得る。推奨: 同時編集を要件にする別変更で排他内の再照合を行う。対象外にすると単独利用前提のままで、今回の判定は変わらない。

### 未検証の項目

なし。実ブラウザ確認の証拠は U-1 の行に記載。OS の容量不足を実際に発生させる試験は、狭めた保証の受入条件ではない。旧 C-6 の説明はコードが既存宛先へ直接書くことに基づく。

### 意図からの照合

- 4 項目は 44 行（Anchor 4、やること・やらないこと 28、完了条件 7、未決事項 5）、上限 60 内。原文は除外。
- tracker 公開条件は「同じ対象」「既存表示を変えない」、行数判定は「4 項目と 60 行警告」、組み立てとフェンス・原文保護は「編集した全文を LLM を介さず戻す」、書込み通知は「書き込み失敗と成功を区別する」に対応する。追加の外部依存・新層・新しい永続データ・対象外機能への変更はない。C-3 は意図から辿れる機能が意図せず正本を更新するケースであり、別機能の追加として二重に数えない。

### verify1 との突き合わせ

購読順の指摘は解消、行数の指摘はフェンス内だけ解消。注入数と未使用 SHA は S-1・S-2 のまま。実ブラウザの証拠が得られた一方、以前のスタブ DOM では実際の textarea の改行正規化を模擬しておらず C-3 の反例が残った。verify1 の残りの採否は前回深い検証から変更なし。

### 次の手順

- **FAIL:** C-2・C-3・C-5 の条件を apply で満たし、再検証する。
- **BLOCKED:** S-1〜S-6 を残す形・仕様文を決めるまで archive しない。特に C-5 は「コマンドが常に拒否する」か「変換された本文の不一致だけを拒否する」かを先に決める。

### 修正指示

- **[C-2]** `packages/spirits/src/harness/intent/paste.js:79–96`：空行と実際の構造見出し以外を数え、見出しではない `#123` を含む 61 行で警告が出て組み立てを止めないことを固定する。
- **[C-3]** `packages/spirits/src/harness/intent/html.ts:269–279`、`packages/spirits/src/harness/intent/paste.js:183–198`：表示時の textarea 値で編集の有無を判定し、未編集の内容と表示用の正規化を区別する。原文は LF、編集欄だけ CRLF の生成ページで無編集の文が空になることを固定する。
- **[C-5]** `packages/spirits/src/commands/intent-apply.ts:246–262`：現行 spec を維持する場合、disk の原文にタブまたは CR があるファイルは入力がバイト一致しても書込み前に拒否し、直接編集を案内する。タブ・CR それぞれの一致入力で書込みがないことを固定する。