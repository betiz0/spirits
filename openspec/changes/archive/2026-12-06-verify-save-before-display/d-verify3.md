## Deep Verification Report: verify-save-before-display

- 検証対象: `160778bb9068384c90ae8a7504a8124457479854`（`origin/main` との基点と HEAD は同一、未コミット変更あり）
- テストコマンド: 隔離 `HOME` で `bash scripts/test-clean-env.sh check test install` と `bash scripts/test-clean-env.sh tmux-verify`
- strict 検証: `openspec validate verify-save-before-display --strict`（成功）
- 規約正本: `docs/architecture/convention-registry.md`（基点からの変更なし、SHA-256 一致）
- verify1 レポート: 指定なし
- モード: 再検証（前回: `openspec/changes/verify-save-before-display/d-verify2.md`）

### 判定

**FAIL / BLOCKED — archive 不可。** 前回の5件のうち C-6・W-1・S-2 は解消。C-1 は通知と再選択禁止の実装を確認したが、同梱手順との矛盾が残る。C-4 は再生成プロンプトのシナリオに矛盾が残る。

### 集計

| 観点 | 結果 |
|---|---|
| strict 検証 | 成功 |
| テスト | Bun 1,824 成功 / 0 失敗、installer 97 / 0、tmux runner 125 / 0。`bun run check` 成功 |
| 規約検査 | 6 成功 / 0 失敗（全テストに内包）。重複基数 0、例外表・検査の緩和なし |
| 未検証 | なし |
| 要件・シナリオ | 全11要件・61シナリオ。再検証範囲のみ照合し、全件の挙動・テスト対応率は再集計していない |
| spec 外の変更 | 対象に帰属する独立した変更は挙動変化あり0件 / なし0件。同居する role settings と tsrepl の別変更を除外 |
| 継ぎ目 | 今回の再検証範囲で2組（Decision あり2 / なし0、対価未実現0）。以前の継ぎ目の評価は引き継ぐ |
| 重複 | 今回の追加0件。対象決定の重複1件が残存（S-3） |
| タスク | チェック済み11 / 11。1.3・1.4・2.4・4.1 の修正経路を確認。3.1 の手順には S-3 が残る |

前回も未コミット状態だったため、同じ HEAD から前回の作業ツリーは復元できない。前回記録のファイル・指摘箇所と対応する修正を比較し、範囲外の結論は引き継いだ。固定ホスト互換ランナーは今回再実行せず、08:10 UTC の成果物 `compat-verify-report-evidence.json` の16判定を確認した。モデルの対象選択を実測した証拠ではない。

### 前回指摘の再検証

| ID | 結果 | 確認内容 |
|---|---|---|
| C-1 | 一部解消 | `verify/register.ts:250–265` が明示名不一致と CLI 失敗を別候補へ切り替えず1回表示し、理由を section へ渡す。`constants.ts:1135–1145` の再選択禁止もテストで確認。手順の独立した選択は残る（S-3） |
| C-4 | 一部解消 | 差分 spec の「未保存で run が終わろうとする」「督促の後も保存されない」には未試行条件が入ったが、「検証プロンプトが再生成される」には入っていない（下記 C-4） |
| C-6 | 解消 | `constants.ts:1027–1095` で通知の外部文字列をエスケープし、`verify/tool.ts:109–117` で失敗理由と本文を stderr に出す前に処理する。回帰テストは制御文字が生で届かず、本文の改行は保持されることを確認 |
| W-1 | 解消 | `scripts/managed-pi-compat/verify-report.ts:510–515,636–643` が `[autoSelectSince, candidatesSince)` 内の通知を1件、その後を0件と別々に検査する。後続の通知で段内の欠落を埋められない |
| S-2 | 解消 | `intent.md:12–22` は会話推定を除外し、督促を保存未試行に限定した。Anchor と原文は残っている |

この表の `verify/` と `constants.ts` は `packages/spirits/src/` 以下。

### 継ぎ目一覧

| # | 継ぎ目 | 種別 | 場所 | 対応する Decision | 関係する規約 ID | 指摘 |
|---|---|---|---|---|---|---|
| N-1 | 既存 `offer()` の結果型を `register` が受け取り、失敗の種類を表示に使う | 型の境界 | `packages/spirits/src/verify/pin.ts:46`、`packages/spirits/src/verify/register.ts:257` | 1・6 | `ARCH-LAYER` | なし |
| N-2 | 通知と失敗表示で共有する端末制御文字のエスケープ | モジュール境界 | `packages/spirits/src/constants.ts:1027`、`packages/spirits/src/verify/tool.ts:110` | 3 | `ARCH-SPIRITS-LAYER` | なし |

新規依存パッケージやホストへのソース変更なし。再選択禁止は既存の `before_agent_start` section の指示追加であり、新しい購読口ではない。

### 指摘

#### CRITICAL

- **[C-4] 再生成プロンプトの検証では、保存に失敗した同じ run に継続と終了の両方を要求する。**
  - 場所: `openspec/changes/verify-save-before-display/specs/verification-report-saving/spec.md:173–178,188–206`、`openspec/specs/verification-report-saving/spec.md:197–203`、`packages/spirits/src/verify/register.ts:299–312,346–353`。
  - 根拠: 対象を固定した再生成プロンプトの run で保存に失敗すると、レポートは未保存のまま。そのため175行のシナリオでは継続1回、203行のシナリオでは継続なしとなる。実装は失敗で保存義務を消費して継続しない。また印字・JSON は未試行でも通知のみであり、継続を求める肯定シナリオにはモード条件も必要。
  - 修正先: spec。
  - 推奨: 再生成シナリオの継続条件を「対話または RPC で、保存を一度も試みていない」に絞り、通常の未保存シナリオにも対話可能の条件を入れる。再生成シナリオの「継続」を対象外にするなら、そのシナリオは保存先の保持だけを検査し、督促条件は共通要件へ委ねる。矛盾する両方の記述を残したままでは判定は変わらない。

#### WARNING

なし。

#### SPEC

- **[S-3] 固定した対象だけを使うという指示と、同梱 d-verify の対象決定手順が揃っていない（C-1 の残り）。**
  - 場所: `packages/spirits/src/constants.ts:1135–1145`、`packages/spirits/src/harness/bundled-skills/sprt-opsx-verify-deep/SKILL.md:57–62`、`openspec/changes/verify-save-before-display/design.md:84–86`、`openspec/changes/verify-save-before-display/specs/verification-report-saving/spec.md:33–41,106–107`。
  - 根拠: 開行で A を固定したあとに一覧の唯一の変更が B に入れ替わると、section は A を使うよう指示するが、同梱手順の独立した選択規則は B を指す。Section の優先でモデルへの指示は強くなったが、`verify/tool.ts:93–101` は本文の対象を照合せず A に保存する。設計は「指示であって硬性停止ではない」と明記しており、差分 spec の無条件の停止・対象一致保証とは強さが異なる。生成プロンプトを編集しない決定は維持できる。
  - 修正先: 同梱手順・spec。
  - 推奨: 保存手段が有効な場合、同梱手順は製品の section の決定だけを使い、独立した一覧選択は行わない。spec ではモデルへの指示と、製品が強制する pin・保存拒否・通知を分ける。モデル側の強制停止を対象外にするなら、生成手順やモデルが指示に従わない可能性を明記し、保存先固定だけが強制される形に揃える。

#### SUGGESTION

なし。

### 判定に数えない指摘

なし。

### 未検証の項目

環境に拒否されたスイートはなし。モード別表示と固定ホスト互換の観測は既存の成果物を参照したもの。今回の全テストの成功や、モデルが指示に従うことの証拠とは区別した。

### 意図からの照合

表示境界の修正は A1、対象通知と引き継ぎは A2–A4、互換検査は対応する挙動に辿れる。4項目の本文は18行 / 上限60行。範囲外の変更は確認されなかった。

### verify1 との突き合わせ

指定なしのため省略。

### 次の手順

C-4 の両立しないシナリオを修正し、S-3 の対象決定手順と保証範囲を揃えてから再検証する。それまでは archive に進まない。