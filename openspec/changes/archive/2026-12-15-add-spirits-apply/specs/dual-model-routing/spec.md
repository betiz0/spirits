# Spec Delta

## MODIFIED Requirements

### Requirement: ワークフローのステップ別ロール
システムは、スラッシュコマンドで始まる作業区間をステップとして扱い、リクエストを開始コマンドとステップの対応表どおりのロールへ割り付けなければならない。(SHALL) 対応表は「ステップと開始コマンドの対応」シナリオに載る。ステップの既定ロールが「未指定」のステップはセッションのロックに従う。表に無い入力ではステップは始まらない。ステップのロールは、そのステップの設定、ステップの既定ロール、セッションのロックの順で決める。ここでいうステップの既定ロールは表の列のことであり、全体の既定ロール (`models.role`) とは別物である。

#### Scenario: ステップと開始コマンドの対応
- **WHEN** 入力に対してステップが始まるかを判断する
- **THEN** 次の表の対応が使われ、`opsx-apply` の開始コマンドは `/opsx-apply`、`/skill:openspec-apply-change`、`/skill:sprt-opsx-apply` の順で、新入口は末尾にある

| ステップ | 開始コマンド | ステップの既定ロール | 継続 |
|---|---|---|---|
| opsx-propose | `/opsx-propose`, `/skill:openspec-propose` | 未指定 | する |
| opsx-new | `/opsx-new`, `/skill:openspec-new-change` | 未指定 | する |
| opsx-continue | `/opsx-continue`, `/skill:openspec-continue-change` | 未指定 | する |
| opsx-ff | `/opsx-ff`, `/skill:openspec-ff-change` | 未指定 | する |
| opsx-apply | `/opsx-apply`, `/skill:openspec-apply-change`, `/skill:sprt-opsx-apply` | 未指定 | する |
| opsx-verify | `/opsx-verify`, `/skill:openspec-verify-change` | 未指定 | する |
| opsx-archive | `/opsx-archive`, `/skill:openspec-archive-change` | 未指定 | する |
| opsx-bulk-archive | `/opsx-bulk-archive`, `/skill:openspec-bulk-archive-change` | 未指定 | する |
| opsx-sync | `/opsx-sync`, `/skill:openspec-sync-specs` | 未指定 | する |
| opsx-update | `/opsx-update`, `/skill:openspec-update-change` | 未指定 | する |
| opsx-explore | `/opsx-explore`, `/skill:openspec-explore` | 未指定 | する |
| opsx-onboard | `/opsx-onboard`, `/skill:openspec-onboard` | 未指定 | する |
| sprt-opsx-review-change | `/skill:sprt-opsx-review-change` | strong | しない |
| sprt-opsx-verify-deep | `/skill:sprt-opsx-verify-deep` | strong | しない |
| sprt-architecture-guards | `/skill:sprt-architecture-guards` | 未指定 | する |

#### Scenario: 通常ステップは normal
- **GIVEN** 表のステップが走っており、そのステップの設定とステップの既定ロールが未指定で、normal がロックされている
- **WHEN** そのステップの実行中にリクエストする
- **THEN** normal の対象モデルへルートする

#### Scenario: 2 つのスキルは strong
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、normal がロックされている
- **WHEN** `/skill:sprt-opsx-review-change` または `/skill:sprt-opsx-verify-deep` の実行中にリクエストする
- **THEN** strong の対象モデルへルートする

#### Scenario: ステップ設定が既定とロックより優先される
- **GIVEN** `spirits/auto` が選択され、normal がロックされ、`opsx-propose` のロールが strong に設定されている
- **WHEN** `/opsx-propose` の実行中にリクエストする
- **THEN** strong の対象モデルへルートする

#### Scenario: 表に無いコマンドではステップが始まらない
- **WHEN** 表に無いスキル、テンプレート、および自然言語の入力をする
- **THEN** ステップは始まらず、リクエストはロックのロールへ割り付けられる

#### Scenario: 拡張から渡した開始コマンドも同じステップを開く
- **GIVEN** `spirits/auto` が選択され、strong の対象が設定され、`sprt-opsx-apply` がスキルとして読み込まれており、`/spirits-role opsx-apply role strong` が設定されている
- **WHEN** `/skill:sprt-opsx-apply <change名> <塊のタスク>` がセッションへ渡され、その run でリクエストする
- **THEN** `opsx-apply` のステップが始まり、そのリクエストは strong の対象モデルへルートされる
