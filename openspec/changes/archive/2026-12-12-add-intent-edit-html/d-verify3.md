## Deep Verification Report: add-intent-edit-html

- 検証対象: `fd61984a803d45e555a86dd469dbde762e90160a..fd61984a803d45e555a86dd469dbde762e90160a`（基点 `origin/main`、未コミット変更あり）。前回も同じ HEAD の未コミット状態だったため、前回指摘の場所と tasks §12 で変更が確認できた箇所を再検証し、残りの結論は引き継いだ。
- テストコマンド: `bash scripts/test-clean-env.sh check test install tmux-verify`。Git メタデータとテストフィクスチャを含む隔離コピーを `bun install --frozen-lockfile --ignore-scripts` で構築し、別 HOME、システムの Bun 1.4.2、固定 Pi / Pi TUI 1.8.0、`taskset -c 0-5` で実行。元の作業ツリーに入っていた Pi / Pi TUI 1.6.0 は使っていない。
- strict 検証: `openspec validate add-intent-edit-html --strict`（成功、終了 0）。`status` は repo-local / spec-driven、`instructions apply` は 45/45 完了。
- 規約正本: `docs/architecture/convention-registry.md`（基点から変更あり。既存 `spirits:shared` の所属表に `src/shared/` を 1 行追加。許可向き、例外、循環・重複の基数と検査本体は無変更）。
- verify1 レポート: 指定なし。
- モード: 再検証（前回: `openspec/changes/add-intent-edit-html/d-verify2.md`）。

### 判定

**FAIL / BLOCKED — archive 不可。** strict と全スイートは成功した。前回の行数と CRLF の無編集判定は解消。原文のタブ・CR については、現在の仕様が禁止する拒否を実装が行い、テストもその拒否を期待している。追記の拒否条件と HTML 再生成失敗時の保証に仕様の曖昧さが残る。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1997 成功 / 0 失敗（140 ファイル、8986 アサーション、116.58 秒）、installer 97 / 0、tmux-verify 185 / 0。Biome と TypeScript 2 段も終了 0 |
| 規約検査 | `architecture-conventions.test.ts` 6 成功 / 0 失敗（全件内と単独再実行で確認）。違反・循環・規約が数える厳密重複の増加なし |
| 未検証 | なし。比較に使った追加の画面操作は実ブラウザではなく、生成ページの実コードと textarea の改行変換を再現する DOM で実行 |
| 要件 | 意図どおり 11 / 全 14。モデル指示による「意図の改訂」は実機未観測の前回結論を継承。残りは改訂の判定と成功時の挙動 |
| シナリオ | 挙動確認 35 / 38（モデル指示 3 件は前回から未観測）、リポジトリのテストが実質的 30 / 38。臨時の挙動確認はテスト数に含めない。未充足のテストはモデル指示 3 件、W-1 の 4 件、特殊文字を含む組み立て結果を同じ画面で読む検査 1 件 |
| spec 外の変更 | 独立した挙動変更 0 件 / 非挙動変更 0 件。誤った拒否は改訂の要件との不一致として C-1 で数える |
| 継ぎ目 | 14 件（前回の 12 件を引継ぎ、節読取り・ハッシュの注入 2 件を除去、shared の 2 件を追加）。Decision あり 14 / なし 0、対価未実現 0 |
| 重複 | 手動確認で残る 2 組（フェンス長の走査、原文見出しの定義。W-2）。前者は設計で受け入れている |
| タスク | チェック 45 / 45。12.3 と 12.13 は記載どおりそれぞれコード・文面に入ったが、組み合わせると C-1 の不一致になる |
| 指摘 | CRITICAL 1 / WARNING 4 / SPEC 2 / SUGGESTION 0 / 判定外 1 |

全件は隔離環境を整え直して再実行した結果を採用した。準備中は REPL 由来の PATH が別の実行ファイルを起動し、残った子プロセスが次の試行で fork / spawn 拒否を起こした。該当プロセスを終了し、システムの PATH で全スイートを最初から実行して解消した。過去ログは代用していない。B-1 の作業ツリー指紋は開始時・判定前とも `a5bdba067111016cb6272436803963f24e8b51fb39b94442ab3b1f1f9de7fae7`。

### 前回指摘の再検証

| 前回 ID | 状態 | 今回の証拠 |
|---|---|---|
| C-2 | 解消 | `packages/spirits/src/harness/intent/paste.js:89` は空行だけを除く。生成ページの JS を動かし、40 行の初期値を `#123` を含む 61 行へ編集すると表示が `40 / 60 行` から `61 / 60 行（上限を超えています）` に変わり、貼り付け文もできた |
| C-3 | 解消（前回の反例） | `paste.js:66,142` は初期値の CRLF → LF を表示上の同値として扱う。原文・見出しは LF、欄だけ CRLF の生成ページで、無編集時は出力空、通知は「変更はありません。」。別欄を編集した組み立て文は未編集欄の CRLF を保持した。出力 textarea 以降の改行変換は別の挙動（W-3） |
| C-5 | 不一致が逆向きに残存 | 前回は「一致しても拒否」が仕様でコードが通した。今回は仕様が「含むだけでは拒否しない」に戻ったが、コードは一致を確かめる前に拒否する。前回の条件で再現（C-1） |
| W-1 | 未解消 | CLI の非 0 を応答欠落で代用するケース、表示 entry、既存 HTML のバイト比較、実宛先の open 拒否は現テストにもない |
| W-3 | 一部解消 | 共通の SHA・節・CLI 応答型・ファイル名、ブラウザに渡すコマンド定数へ集約。残る重複は W-2 |
| S-1 | 解消 | 節の読取り option を削除。HTML と apply は直接 `shared/intent-document.ts:81` を使う |
| S-2 | 解消 | 上書き option は 2 箇所ともなく、双方が `shared/intent-document.ts:65` の SHA-256 を使う |
| S-3 | 一部解消 | 完全一致と 1 個の追記の二択、および失敗時の両ファイルへの書込み禁止を明記した。後から追加した不一致時の文に比較対象の曖昧さが残る（S-1） |
| S-4 | 解消 | 差分 spec 116、182–185 行は初期値の復元と操作結果の表示を分けた。生成ページの実コードでバッククォート 5 連と `</script>` を入力すると、出力欄に両方が残りフェンスは 6 連になった |
| S-5 | 解消 | 差分 spec 262、276 行は両方が書けた場合だけ入力欄へ次の手順を入れる。`packages/spirits/src/commands/register.ts:553–566` の部分成功は通知だけで、回帰テストも入力欄への書込みなしを検査 |
| S-6 | 一部解消 | best-effort は open 失敗時に既存ページが残ると修正された。apply 後のページ状態について要件・シナリオ・通知の説明がなお不揃い（S-2） |
| X-1 | 判定外のまま | Decision 8・Risks と書込み箇所が単独利用の前提と後勝ちを記録。ロックは要求しない |

前回までに解消した部分登録・短い外側フェンス・購読順・正本 write 失敗の通知は、今回も該当コードと全件の回帰テストで確認できた。前回 U-1 の実 Chromium 観測はその時点の証拠として引き継いだ。今回の再現は DOM とコマンド引数を与える試験で、利用者の TUI セッション全体は駆動していない。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | HTML 生成入口 | 境界 | `packages/spirits/src/harness/intent/html.ts:92` | 4・6・9 | ARCH-SPIRITS-LAYER | なし |
| N-2 | HTML への JS text import と型宣言 | 境界 / 抽象型 | `packages/spirits/src/harness/intent/html.ts:46`、`packages/spirits/src/harness/intent/paste.d.ts:19` | 5・10 | ARCH-RESOLVE | なし |
| N-3 | 表示と HTML の共有 tracker | 境界 / 抽象型 | `packages/spirits/src/harness/intent/target.ts:92` | 2・3 | ARCH-SPIRITS-LAYER | なし |
| N-4 | tracker の設定とホスト実行型 | 抽象型 | `packages/spirits/src/harness/intent/target.ts:49–73` | 2・3 | ARCH-PI-BOUNDARY | なし |
| N-5 | 結果記録の購読 | 拡張点 | `packages/spirits/src/harness/intent/html.ts:324` | 1 | ARCH-PI-BOUNDARY | なし |
| N-6 | 確定時書込みの購読 | 拡張点 | `packages/spirits/src/harness/intent/html.ts:331` | 1 | ARCH-PI-BOUNDARY | なし |
| N-7 | apply のコマンド登録 | 拡張点 | `packages/spirits/src/commands/register.ts:541` | 7・11 | ARCH-PI-BOUNDARY | なし |
| N-8 | ブラウザ JSON / module | 境界 | `packages/spirits/src/harness/intent/html.ts:128,196–203` | 4・5・6・10 | なし | なし |
| N-9 | 貼り付け書式 | 境界 | `packages/spirits/src/harness/intent/paste.js:203–219`、`packages/spirits/src/commands/intent-apply.ts:94–124` | 7・8・11 | なし | C-1、S-1 |
| N-10 | CLI runner と resolver の注入 | 境界 | `packages/spirits/src/index.ts:249–263,289` | 3・7 | ARCH-SPIRITS-LAYER | なし |
| N-11 | renderer の注入 | 境界 | `packages/spirits/src/index.ts:290`、`packages/spirits/src/commands/register.ts:552` | 11 | ARCH-SPIRITS-LAYER | なし |
| N-12 | apply モジュールと副作用の入口 | 境界 / 抽象型 | `packages/spirits/src/commands/intent-apply.ts:58–76,177` | 7・11・12 | ARCH-LAYER-UNKNOWN、ARCH-CYCLE | S-2 |
| N-15 | 既存 shared に意図文書の境界を追加。commands/harness から値・型を import | 境界 / 抽象型 | `packages/spirits/src/shared/intent-document.ts:22,52,65,81`、`docs/architecture/convention-registry.md:57` | 6・11 | ARCH-SPIRITS-LAYER、ARCH-LAYER-UNKNOWN、ARCH-CYCLE | W-2 |
| N-16 | CLI 応答型を shared に移動。commands/harness/verify から型 import | 境界 / 抽象型 | `packages/spirits/src/shared/change-root-answer.ts:13`、`packages/spirits/src/verify/change-root.ts:26` | 11 | ARCH-SPIRITS-LAYER | なし |

N-13・N-14 は再検証で除去を確認。新規パッケージやホスト内部への依存、新しい層はない。shared 化の対価は、構造の変更を HTML と apply が同じ実装から受け取ること。実際に 2 本の注入が消え、`registry:layers` を広げずに両方が直接参照している。

### 指摘

#### CRITICAL

- **[C-1] 原文が一致しているのに、disk にタブまたは CR があるだけで改訂を拒否する。**
  - 場所: `packages/spirits/src/commands/intent-apply.ts:217–229`、`packages/spirits/test/commands-intent-apply.test.ts:475–492`、`openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:228–232`。
  - 根拠: SHA と 5 見出しが正しく完了条件だけ変えた文を組み立て、コマンド名を除いた引数を apply に渡した。LF の対照は `applied`・書込み 2 件。原文だけにタブ、または CRLF を入れた 2 件は、解析後の原文がいずれも disk と完全一致していたのに `INTENT_APPLY_REQUEST_UNEDITABLE_REASON`・書込み 0 件。仕様 232 行と Decision 8 はその文字の存在だけで拒否しないと明示する。通常のターミナルで変換後に拒否されることは正しいが、それは一致入力まで拒否する根拠にならない。
  - 満たされていない条件: 改版標識・見出しが正しい場合、disk の原文のタブ・CR の有無ではなく、受け取った原文の既存部分の厳密な一致と追記の形で書込みの可否を決めること。
  - 修正先: 実装・テスト。
  - 推奨: disk の文字だけを見る早期拒否を外し、既存の無正規化比較で判定する。タブ・CR を保持した一致入力は適用、空白・LF に変換された不一致入力は両ファイルを無変更で直接編集案内、と両側のテストを固定する。保持された入力を対象外にするなら、利用者の判断で仕様と設計にその拒否を明記する。現行仕様のまま対象外扱いしても FAIL は変わらない。

#### WARNING

- **[W-1] 一部の既存テストがシナリオの副作用を固定していない。**
  - 場所: `packages/spirits/test/harness-intent-html.test.ts:630–641,670–698`、`packages/spirits/test/commands-intent-apply.test.ts:433–444,525–543`。
  - 根拠: archive 相当は fake exec の応答欠落、propose の open 失敗は表示 entry を検査しない。古い SHA の試験は初めから HTML が無く、部分成功の試験は renderer が throw する形で実宛先の open 失敗を見ない。前回から検査の削除はない。
  - 修正先: 実装（テスト）。
  - 推奨: CLI 非 0、open 拒否後も表示 entry が出ること、保存済み HTML の不変、apply の HTML 宛先だけが open できないケースをそれぞれ固定する。対象外にすると代理テストだけが残る。判定は変わらない。
- **[W-2] フェンス長の走査と原文見出しのリテラルが残る。**
  - 場所: `packages/spirits/src/shared/intent-document.ts:52–56`、`packages/spirits/src/harness/intent/paste.js:111–119`、`packages/spirits/src/constants.ts:1463–1472`、`packages/spirits/src/commands/intent-apply.ts:217–227`。
  - 根拠: ブラウザに埋め込む JS は longest run を自分で数える。片方だけの規則変更で組み立て文を apply が拒否し得る（Decision 6 で負担を記録済み）。また、原文の見出しは配列末尾と定数に同じ文字列があり、配列側だけの改名では HTML は新見出しを使うのに apply が disk の原文を見つけられない。現行定義での実害はない。
  - 修正先: 実装。
  - 推奨: 見出し配列の末尾に原文見出しの定数を使い、ブラウザとサーバーの意図的な走査重複には生成文を実際に解析する境界テストを残す。対象外にすると片側だけを変更してはいけない箇所が残る。判定は変わらない。
- **[W-3] 無編集の判定と、編集後の改行保持が設計書で混同されている。**
  - 場所: `openspec/changes/add-intent-edit-html/design.md:103–105`、`openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:157–164,190`、`packages/spirits/src/harness/intent/paste.js:66,142–145`。
  - 根拠: 12.14 が LF に限定したのはシナリオの GIVEN だけで、要件文は無編集なら文を作らないことを無条件で要求する。実装は表示用の改行変換を比較時に吸収し、前回の混在改行でも出力しなかった。編集後の文が output textarea やターミナルで CR を失うことは、無編集の比較が誤る根拠にならない。
  - 修正先: 文書のみ。
  - 推奨: Decision 4 の「無編集でも変更あり」を削り、無編集判定と転送後のバイト保持を分けて説明する。無編集の保証自体を LF のみに狭めるなら、判定前に利用者と要件文を決め直す。文書の整合を対象外にすると誤った説明が残る。判定は変わらない。
- **[W-4] タスクの現行パスと注入の説明が古い。**
  - 場所: `openspec/changes/add-intent-edit-html/tasks.md:65,91`、`openspec/changes/add-intent-edit-html/design.md:226`。
  - 根拠: follow-up は節読取りを注入すると現在形で書くが実装から消えた。12.5 の `shared/intent-structure.ts` は実在せず、意図文書と CLI 応答型は別ファイルにある。設計の Decision 11 は実態どおり。
  - 修正先: 文書のみ。
  - 推奨: follow-up を「その時点の配線、12.6 で撤去」に更新し、12.5 を 2 ファイルの現行パスへ合わせる。対象外にするとタスクの記述から実装が辿れない。判定は変わらない。

#### SPEC

- **[S-1] 原文の不一致を判定する文が、許可した追記まで拒否すると読める。**（前回 S-3 の一部残存）
  - 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:228–231`、`packages/spirits/src/commands/intent-apply.ts:135–151`。
  - 根拠: 228 行は完全一致または後ろに 1 フェンスを許したが、231 行は「貼り付けた依頼の原文が disk と一致しないとき」と比較範囲を指定せず拒否を求める。1 個の追記をした節全体は disk と一致しないが、既存部分は一致する。コードと Decision 8 はそのケースを通す。
  - 修正先: spec。
  - 推奨: 231 行の比較対象を「依頼の原文の既存部分」とし、228 行の有効な追記を拒否しないことを明らかにする。拒否通知の追加要件を対象外にするなら、既存原文が変わったときに直接編集を案内する保証が弱くなるので、残すシナリオも合わせて決める。文を残したまま除外しても BLOCKED は変わらない。
- **[S-2] HTML の更新が保証されない場合に、成功時の挙動は「更新されない／古い」と約束する。**（前回 S-6 の一部残存）
  - 場所: `openspec/changes/add-intent-edit-html/specs/opsx-intent/spec.md:84–92,260,273–276`、`packages/spirits/src/commands/intent-apply.ts:244–254`、`packages/spirits/src/constants.ts:1572–1573`。
  - 根拠: 修正後の best-effort は open 前の無変更と open 後の途中状態を区別する。成功時の挙動には「更新されない」、シナリオ・通知には「HTML が古い」が残った。書込み副作用を差し替えた測定で、open を拒否して旧ページが残る場合と、open 後に途中の内容を置いて失敗する場合の両方が、正本を保存した後に同じ `the page is stale` の通知を返した。失敗したページは旧版として読めるとは限らず、初回なら存在しない場合もある。
  - 修正先: spec（通知を同期する場合は実装も）。
  - 推奨: 要件・シナリオ・通知を「正本は保存済み、HTML の再生成に失敗し、その内容や存在は保証しない」に揃える。途中失敗の保護を対象外にするのは現設計のままでよいが、保証文の修正まで対象外にすると食い違いが残り BLOCKED は変わらない。

#### SUGGESTION

なし。

### 判定に数えない指摘

- **[X-1] 同じ change の同時書込みに排他がない。**（参考: WARNING / 置き理由: まれな構成）
  - 場所: `packages/spirits/src/commands/intent-apply.ts:232–240`、`openspec/changes/add-intent-edit-html/design.md:174`。
  - 理由: この変更は 1 人 1 change の編集を前提とし、2 セッションが同じ SHA を照合して後勝ちになる構成を要件・シナリオにしていない。
  - 推奨: 同時編集を要件にする別変更で排他内の SHA 再照合を行う。今回の対象外にすると単独利用前提と後勝ちの挙動が残る。判定は変わらない。

### 未検証の項目

なし。実行を拒まれたままの必須スイートはない。モデル指示の 3 シナリオと前回のブラウザ実機観測は、未変更箇所の証拠と限界を引き継いだ。

### 意図からの照合

- 4 項目は 44 行（4 + 28 + 7 + 5、空行・4 見出し・依頼の原文を除外）。上限 60 内。
- HTML の発火・追跡器は「propose の正常完了・既存表示と同じ対象」、行数・正規化比較は「4 欄の編集と無編集時は文を作らない」、shared の定義と注入除去は「新しい層を作らず継ぎ目の判断を記録」、通知と書込み経路は「LLM を介さず正本へ戻す」に辿れる。W-1 の試験の副作用も完了条件にある。
- C-1 は原文保護の範囲内の振る舞いだが、原文が変わったときだけ拒否する条件を過剰に適用しているため別機能として二重計上しない。禁止された localhost 配信、レビュー・検証スキルの変更、update 後の自動再生成、ブラウザ側の保存や store 識別子の追加はない。

### verify1 との突き合わせ

verify1 のパス指定がないため省略。再検証は `d-verify2.md` との突き合わせを行った。

### 次の手順

- **FAIL:** C-1 を apply で修正する。上書き条件を変えるのではなく、受信した既存部分の厳密比較に戻す。
- **BLOCKED:** S-1・S-2 の仕様文について利用者の判断を得る。確定した仕様と実装を再検証するまで archive しない。

### 修正指示

- **[C-1]** `packages/spirits/src/commands/intent-apply.ts:217–229`：原文にタブ・CR がある事実だけでは拒否しない。disk 側の文字種の早期拒否をなくし、既存原文が一致または有効な追記のみなら適用する。`packages/spirits/test/commands-intent-apply.test.ts:475–492` を、タブ・CR を保った一致入力は書込み 2 件、不一致入力は書込み 0 件・直接編集案内をそれぞれ確認する形に直す。
- S-1・S-2 は新しい文言の判断前なので修正指示に含めない。