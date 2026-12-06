## Deep Verification Report: verify-save-before-display

- 検証対象: `160778bb9068384c90ae8a7504a8124457479854`（`origin/main`、基点と HEAD は同一。未コミット変更あり）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh`、同 `check` および `tmux-verify` の単独実行
- strict 検証: `openspec validate verify-save-before-display --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし）
- verify1 レポート: 指定なし
- モード: 再検証（前回: `openspec/changes/verify-save-before-display/d-verify1.md`）

### 判定

**FAIL / BLOCKED — archive 不可。** 前回8件のうち4件を解消、4件は未解消。今回、端末への出力処理に CRITICAL 1件を追加した。strict 検証・全テストは成功した。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1,818 成功 / 0 失敗、installer 97 / 0、tmux runner 125 / 0。`bun run check` 成功 |
| 規約検査 | 6 成功 / 0 失敗（Bun 全テストに内包）。重複の基数 0、許可表・検査の緩和なし |
| 未検証 | なし |
| 要件・シナリオ | 現行差分は11要件・61シナリオ。前回指摘と変更箇所を再検証し、全件の確認率は再集計していない |
| spec 外の変更 | 対象に帰属する独立した挙動変更 0件 / 非挙動変更 0件。同居する role settings と tsrepl の別変更は除外 |
| 継ぎ目 | 今回の追加3組、Decision あり3 / なし0、対価未実現0 |
| 重複 | 対象を決める処理の重複1件が残存（C-1） |
| タスク | チェック済み10 / 10。1.3 の理由表示は一部未達（C-1）、4.1 の通知検査は範囲が広い（W-1） |

全スイートの初回実行は、Bun と installer の完走後、tmux スイート中にコマンドの180秒上限に達した。tmux は隔離環境で単独再実行し125件すべて成功。規約正本は基点と現在の SHA-256 が一致した。前回が未コミット状態のため、HEAD から前回の作業状態を復元できない。前回レポートの指摘箇所と今回の修正ファイルを照合し、それ以外の結論は引き継いだ。

### 前回指摘の再検証

| ID | 結果 | 確認内容 |
|---|---|---|
| C-1 | 未解消（一部修正） | 対象の prompt section と省略時の候補・理由通知は追加された。ただし無効な明示名は理由を通知せず、モデル側に独立した対象選択も残る |
| C-2 | 解消 | `packages/spirits/src/verify/tool.ts:35` と同梱 `SKILL.md:376` は本文を先に渡し、成功後は保存先と判定だけと明記。ツールガイド・引数の回帰テストも成功 |
| C-3 | 解消 | `packages/spirits/src/verify/tool.ts:99` で失敗済み本文を再書き込み前に拒否。登録済みツールを二度呼ぶ `packages/spirits/test/verify-report-nudge.test.ts:173` が再試行の拒否・未保存・非督促を検査。ステップを開き直すと記録は消え、内部の採番競合処理は不変 |
| C-4 | 未解消（一部修正） | 旧2要件は `MODIFIED` に入ったが、差分内の未保存シナリオに失敗後の督促要求が残る |
| C-5 | 解消 | `openspec/changes/verify-save-before-display/mode-split-verify.md:73` に、同じ実機RPC run の候補提示・質問・終了・未保存を記録。質問は fake provider の定型応答で、モデルが指示に自律的に従う証拠ではない |
| W-1 | 未解消（一部修正） | 1件の件数検査になったが、集計の終端がステージに限定されていない |
| S-1 | 解消 | 失敗時の非対話モードの配送を `design.md:66` で stderr と定義。`packages/spirits/src/verify/tool.ts:112` と print / JSON のテストが理由・本文の配送を確認 |
| S-2 | 未解消 | proposal と design に利用者決定が記録されたが、範囲の正本となる `intent.md` の本文には逆の条件が残っている |

### 継ぎ目一覧

前回の4組（一覧結果の型、`autoSelect`、pin の import、`onSaveFailed`）は Decision 1・2・4 に対応。今回の追加は次のとおり。

| # | 継ぎ目 | 種別 | 場所 | Decision | 規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | `verify/prompt.ts` と `register → prompt`、prompt が読む対象状態 | 境界 | `packages/spirits/src/verify/register.ts:46`、`packages/spirits/src/verify/prompt.ts:27` | 6 | `ARCH-LAYER-UNKNOWN`、`ARCH-SPIRITS-LAYER` | C-1 |
| N-2 | 検証中だけ対象を渡す `before_agent_start` | 拡張点 | `packages/spirits/src/verify/prompt.ts:44` | 6 | `ARCH-PI-BOUNDARY` | C-1 |
| N-3 | 保存ツールとステップ状態の間の失敗本文記録・stderr 配送 | 拡張点 | `packages/spirits/src/verify/tool.ts:69`、`packages/spirits/src/verify/register.ts:344` | 4 | なし | C-6 |

N-1・N-2 は両検証コマンドへ対象を渡し、N-3 はツールの保存結果を既存のステップ寿命に結び付ける。新規依存パッケージ、ホストへのソース差分、規約の例外追加はない。

### 指摘

#### CRITICAL

- **[C-1] 無効な明示名では理由を表示せず、モデルによる再選択も残る。**
  - 場所: `packages/spirits/src/verify/register.ts:144`、`:239`、`:254`、`packages/spirits/src/verify/pin.ts:101`、`packages/spirits/test/verify-report-register.test.ts:444`。
  - 根拠: `/opsx-verify nope` で一覧に `alpha` だけがあっても、`offer()` は候補不一致を呼び出し元へ返さない。一覧取得失敗も同様。実行前通知はなく、section は理由のない `unsettled` になり、テストは通知ゼロを期待している。差分 spec の「解決できない対象は停止する」は理由または候補の表示を要求する。また、同梱 `SKILL.md:58` は product の選択を使わずに一覧を取り直すため、開行と再取得の間で唯一の変更が A から B に入れ替わると、pin は A のままモデルの手順は B を選べる。既定 verify の生成プロンプトにも会話からの再選択が残る（`.pi/prompts/opsx-verify.md:20`、`:28`）。
  - 修正先: 実装・手順。
  - 推奨: 明示名の解決結果にも理由を持たせ、既存の通知と section の分岐を使う。section では固定済みの対象だけを使い、生成手順や取り直した一覧で再選択しないと明示する。対象外にするなら、未解決時の理由表示と検証・保存の対象一致の保証を縮小する必要があり、現行 spec のまま判定は変わらない。

- **[C-4] archive 後の督促シナリオは、保存失敗後に「継続する」と「継続しない」を同時に要求する。**
  - 場所: `openspec/changes/verify-save-before-display/specs/verification-report-saving/spec.md:188`、`:203`。
  - 根拠: 失敗直後の固定済み run は「まだレポートが保存されていない」にも「明示的に失敗した」にも該当する。前者の THEN は一度継続、後者は継続なし。実装は後者を採る。旧 d-verify の成功時チャット全文要求の置換は確認済み。
  - 修正先: spec。
  - 推奨: 188行の GIVEN を「保存を一度も試みていない、継続可能な run」に限定し、193行の未保存通知も失敗時の表示と重ならないよう限定する。対象外にするなら両立しないシナリオを本仕様へ持ち込むことになり、archive 不可は変わらない。

- **[C-6] 未検証の名前・失敗理由を端末にそのまま書く。**
  - 場所: `packages/spirits/src/verify/change-root.ts:147`、`:177`、`packages/spirits/src/constants.ts:1028`、`:1043`、`:1059`、`packages/spirits/src/verify/register.ts:103`、`packages/spirits/src/verify/tool.ts:112`。
  - 根拠: 隔離ディレクトリで `openspec list --json` が改行を含むディレクトリ名をそのまま返すことを確認した。パーサーは空でない文字列を通し、通知はそれをエスケープせず stderr へ書く。CLI の失敗理由と保存失敗時の出力も同じ書き込み口を通る。端末へ stderr を接続していれば、データに含まれる制御文字がテキストではなく端末操作として解釈され得る。
  - 修正先: 実装。
  - 推奨: 表示境界で名前・診断の制御文字を可視エスケープし、stderr の複数行本文も改行を保ちつつ端末操作文字を無害化する。CLI が返す不正な名前を使う回帰テストを追加する。対象外にするなら当該出力を安全な固定メッセージに縮める必要があり、生出力を残す限り判定は変わらない。

#### WARNING

- **[W-1] 通知件数の検査が `auto-select` ステージで閉じていない。**
  - 場所: `scripts/managed-pi-compat/verify-report.ts:454`、`:468`、`:503`、`:627`。
  - 根拠: `.some()` はなくなったが、`autoSelectSince` からストリーム末尾までを検索する。`auto-select` で通知0件、次の `candidates` で対象名付きの自動選択通知が誤って1件出た場合でも判定を通せる。
  - 修正先: テスト。
  - 推奨: `autoSelectSince` 以上 `candidatesSince` 未満で1件と検査し、後続ステージの自動選択通知は別に0件と検査する。対象外にするなら、互換検査で保証できるのは両ステージ合計の件数まで。現在の archive 不可は変わらない。

#### SPEC

- **[S-2] `intent.md` が、採用済みの対象選択・督促条件と矛盾する。**
  - 場所: `openspec/changes/verify-save-before-display/intent.md:12`、`:15`、`:22`、`openspec/changes/verify-save-before-display/proposal.md:28`。
  - 根拠: proposal と design に「会話推定なし」「明示失敗では督促しない」と決定を記録した一方、範囲の基準となる `intent.md` は会話推定を完了条件に含め、督促を変えないとしている。スキーマの `artifactPaths` 外であることは、検証時に `intent.md` を範囲の基準とする規則を変えない。
  - 修正先: 計画成果物。
  - 推奨: 依頼の原文と Anchor の経緯を残し、`やること・やらないこと` と `完了条件` だけを採用済みの判断へ揃える。対象外にするなら、どの記述が範囲の正本になるかを利用者が明示する必要があり、今のままでは範囲の矛盾が残る。

#### SUGGESTION

なし。

### 判定に数えない指摘

なし。同居する別 change の差分は対象に算入していない。

### 未検証の項目

環境に拒否されたスイートはなし。モード別の固定ホスト実測と互換ランナー15判定は成果物の記録を照合したもので、今回の再実行結果ではない。

### 意図からの照合

保存先行と表示は A1、単一対象の選択は A2、候補表示は A3、pin と store の引き継ぎは A4 に辿れる。会話推定の廃止と失敗時の非督促は S-2 のとおり。4項目の本文は18行 / 上限60行、超過なし。

### verify1 との突き合わせ

verify1 は指定されていないため省略。

### 次の手順

C-1・C-4・C-6 を apply で修正し、S-2 の正本を揃えたうえで再検証する。W-1 は互換検査のステージ境界を修正する。今回は archive しない。