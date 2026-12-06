# Proposal

## Why

実セッションで "spirits: verification report saving is unavailable in this runtime." という警告が出ているが、これは誤った劣化報告である (intent Anchor 1, 3)。検証レポートの保存ツール、イベントハンドラ、検証対象プロンプト section はすべて登録済みで、レイヤーは動作している。原因は登録処理の末尾の `syncActive()` が拡張のロード窓中に `pi.getActiveTools()` を呼び、ホスト (pi-1.6.0) がロード中のこの呼び出しを必ず throw すること (Anchor 2)。`optional()` ラッパーはこの throw をレイヤーの失敗と解釈して1回通知を出し、利用者に検証レポート保存が使えないと誤認させる。ロード時の sync は成否にかかわらず無意味 (Anchor 3) なため修正は小規模で、利用者が実際に警告を見ている今が時機。

## What Changes

- `registerVerifyReportSaving` の登録末尾の `syncActive()` 呼び出しを除去する (packages/spirits/src/verify/register.ts、intent Anchor 2, 4)。初期の active 集合同期は既存の `session_start` ハンドラが担当する。このハンドラはコマンドサーフェースより後に登録されており、リロード時のステップ復元 (commands/register.ts:573-588) を経て実行されるため、復元された検証ステップでもツールは従来どおり有効化される。
- 除去箇所のコメントを「初期同期は `session_start` ハンドラが所有する」事実へ更新する。
- 回帰テストを追加する: `getActiveTools`/`setActiveTools` がロード窓中に throw するホスト (実ホストの `notInitialized` 挙動の再現) をFake subclass で読み込み、(a) "verification report saving" の劣化通知が出ないこと、(b) ロード完了後に保存ツールが検証ステップへ従って有効化・無効化されること (ステップを開く入力は拡張由来の入力経路で openspec CLI の実呼出を避ける)、(c) リロード時のステップ復元経路で `session_start` 直後 (次の入力より前) にツールが有効化されることを検査する。
- spec に新規要件「保存手段の登録はロード窓中のホスト能力に依存しない」を追加する (ADDED、独立要件。既存要件「検証ステップのあいだだけ保存手段を有効にする」の本文は変更せず、その有効化・無効化の規則を参照する): 登録がロード窓中に利用できないホスト API を要求しないこと、ロード完了後は既存要件どおり検証ステップへ従って有効化・無効化されること。シナリオは2件 (制限環境での読み込み、ロード完了後の有効化と無効化)。

やらないこと (intent.md「やらないこと」に従う):

- `optional()` / `DEGRADED_NOTICE` 自体の挙動・文言の変更。部分的登録失敗の報告粒度の改善は別変更の境目 (intent 未決事項)。
- 他レイヤーの修正。調査の結果、`getActiveTools`/`setActiveTools` の利用は verify レイヤーのみと決まった。
- ホストの成果物・ピン留め版の変更。

## Capabilities

### New Capabilities

(なし)

### Modified Capabilities

- `verification-report-saving`: 新規要件「保存手段の登録はロード窓中のホスト能力に依存しない」を追加する (既存要件「検証ステップのあいだだけ保存手段を有効にする」の本文は変更せず、その有効化・無効化の規則を参照する): ロード窓中にアクティブなツール集合の照会・変更を拒否するホストでも登録が完了し劣化通知が出ないこと、ロード完了後は既存要件どおり検証ステップへ従って有効化・無効化されること。

## Impact

- コード: packages/spirits/src/verify/register.ts (登録末尾の `syncActive()` 除去とコメント更新)。packages/spirits/test/ (回帰テスト追加。置き場所は design で決める)。
- ホストの公開面への依存 (使う exports): 新規依存なし。修正は `@earendil-works/pi-coding-agent` の `ExtensionAPI` から `getActiveTools`/`setActiveTools` を**ロード窓中に呼ばしない**ことへの適合。ロード完了後の呼び出し (イベントハンドラ内) は不変。ホスト挙動の根拠は pi-1.6.0 artifact の `createExtensionRuntime` (`notInitialized` スタブ) の実測。
- 固定値・配布物への影響: なし。`PINNED_PI`・checksum・overlay・host diff (0 件の維持) は不変。bundle 内で変わるのは register.ts のみ。
- 既存テスト: 影響なし。FakePi は `getActiveTools` が常に使えるため既存テストはロード時 sync を観測しておらず、その呼び出しは全ケースで no-op だった (ステップ非開・ツール非アクティブ)。`session_start` を fire する既存テスト (verify-report-register / verify-report-nudge) はハンドラ側の sync を検査しており不変。
- ドキュメント: 更新不要。`DEGRADED_NOTICE` の意味は index.ts の実装コメントのみに記述があり、docs/ にはこの警告の説明が無い。compat runner の判定もこの通知には触れていない (grep 確認済み)。