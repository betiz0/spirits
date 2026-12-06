# Design

## Context

動機と範囲は proposal.md、要件は specs/verification-report-saving/spec.md、scope の境目は intent.md を正とし、ここには繰り返さない。一次根拠は docs/spirits-design.md §4.8 (検証レポート保存 `verify`) と docs/architecture/convention-registry.md (`spirits:verify` 層の登記) である。

現状の制約:

- ホスト (pi-1.6.0) の `createExtensionRuntime` は、全拡張のロード完了まで `getActiveTools` / `setActiveTools` を `notInitialized` スタブとして初期化し、呼び出しで "Extension runtime not initialized. Action methods cannot be called during extension loading." を投げる。実装への差し替えはロード後。
  - 確認済み: ピン留め artifact `~/.spirits/managed-pi/current/pi/pi` (pi-1.6.0) の strings から `createExtensionRuntime` 内の `getActiveTools: notInitialized` / `setActiveTools: notInitialized` と例外文を抽出して確認。
- エントリの `optional()` ラッパー (packages/spirits/src/index.ts) は登録中の throw をレイヤー失敗と解釈し、次の session_start で "… is unavailable in this runtime." の1回通知を出して空の代替を返す。
- `registerVerifyReportSaving` は登録末尾 (packages/spirits/src/verify/register.ts) で `syncActive()` を呼び、これが `pi.getActiveTools()` に当たる。throw はここで起き、`optional()` が劣化通知に変換する。
- `syncActive()` の呼び出し箇所は登録末尾以外、すべてロード完了後に発火するイベントハンドラ (`input` / `agent_settled` / `session_start` / `session_tree`) 内である。
- 登録順序: コマンドサーフェース (index.ts、`registerManagedCommands`) は verify レイヤーより先に登録され、その `session_start` ハンドラ (commands/register.ts) がリロード時のステップを `phase.restoreStep` で復元してから、verify の `session_start` ハンドラ (同じく `syncActive()` を呼ぶ) が走る。
- FakePi (test/routing/fake-pi.ts) は `getActiveTools` / `setActiveTools` が常に使えるため、この回帰は既存テストでは検出できない。

## Goals / Non-Goals

**Goals:**

- 拡張のファクトリ呼び出し (ロード窓) がアクティブなツール集合のホスト API を一切呼ばない状態にする。
- 誤った "verification report saving is unavailable" 通知を消し、本当の登録失敗の1回通知はそのまま残す。
- ロード窓を再現するFakeでの回帰テストを足す (ロード窓と開閉、リロード復元の2本)。

**Non-Goals:**

- `optional()` / `DEGRADED_NOTICE` の挙動・文言の変更。部分的な登録失敗を「レイヤー全体が unavailable」と報告する粒度の改善は intent.md の未決事項どおり別変更に残す。
- FakePi 自体のロード窓忠実化 (全テストへの影響が大きいため見送り。専用のFake subclass でホスト挙動を再現する)。
- ホスト成果物・ピン留め版・host diff (0件) の変更。

## Decisions

### D1: 登録末尾の `syncActive()` 呼び出しを除去し、初期同期は既存の `session_start` ハンドラに任せる

- 採用: register.ts の登録末尾 (`wired = true` の直後) の `syncActive()` 呼び出しと、それを正当化するコメントを削除する。初期のアクティブ集合同期は既存の `session_start` ハンドラ (register.ts、`resetStepState()` の後に `syncActive()` を呼ぶ) が行う。
- 代替案1 (不採用): ロード中の呼び出しを try/catch で包む。本当の登録バグ (例: ホストが API を撤廃) を黙り、しかも全ケースで no-op の呼び出しを残す。`optional()` の劣化報告まで欺くことになり、今回の症状 (誤通知) と同じ失敗形式を増やす。
- 代替案2 (不採用): 初期同期専用の one-shot `session_start` ハンドラを新設する。既存の `session_start` ハンドラが既に同じ同期を全てのセッション開始 (startup / resume / reload) で行っており、重複する。
- 除去が安全な理由 (コードで確認済み):
  1. ファクトリ実行時点の `stepPrefix()` は undefined である。ステップは各レイヤーのクロージャ state に存在し、ファクトリごとに新規。リロード時のステップ復元はコマンドサーフェースの `session_start` ハンドラが行い、verify のハンドラより先に登録されているため、verify の `session_start` ハンドラは復元済みのステップを見る。
  2. ツールはロード窓中にアクティブ集合へ入りようがない (`setActiveTools` も notInitialized)。よって登録末尾の呼び出しは「成功すれば何もしない」か「必ず throw する」のどちらかで、観測可能な効果はゼロ。
  3. ホストのアクティブ集合が `/reload` を越えて保持されるかは未観測だが、`session_start` の `syncActive()` はステップが開いていれば追加・閉じていれば除去と双方向で整合を取るため、どちらの場合も最初のセッション開始で状態が収束する。このため非観測の事実を未解決事項に置く必要はない。
- ホスト挙動への依存 (D1 の前提) は上記の artifact strings 実測と、実セッションで観測された誤通知の2本で確認済み。修正後の実ホストでの消滅は tasks の実測項目で確認する。

### D2: 回帰テストは extension-degradation.test.ts に置き、`restricted` フラグ付きの FakePi subclass でロード窓を再現する

- 採用: test/extension-degradation.test.ts に2本追加する (ロード窓と開閉、リロード復元)。`getActiveTools` / `setActiveTools` がフラグ (`restricted`) が true の間だけ throw する FakePi subclass を定義し、ファクトリ呼び出し中は true、最初の `session_start` fire までに false へ戻す (ホストがロード完了後にスタブを差し替える挙動の再現)。ロード窓と開閉のケースの検査は (a) ファクトリが throw しない、(b) 保存ツールが登録される、(c) `session_start` を2回 fire しても "verification report saving" の通知が出ない、(d) ロード完了後の素の入力 fire で `pi.errors` が空 (ハンドラがロード後に正常動作)、(e) ロード完了後に検証ステップを開く入力を fire すると (拡張由来の入力経路、後述) `TOOL_NAME_VERIFY_REPORT_SAVE` が active 集合に入る、(f) そのステップが終わると `TOOL_NAME_VERIFY_REPORT_SAVE` が active 集合から外れる。復元のケースの検査は、`spirits_step` 記録のある branch で `session_start` (`reason: "reload"`) を fire したとき、次の入力より前に `TOOL_NAME_VERIFY_REPORT_SAVE` が active 集合に入る (コマンドサーフェースの復元が verify の `session_start` ハンドラより先に走る、D1 の理由1)。このケースは修正前でも通る (赤ではない。D1 の復元経路を守る)。
- 代替案1 (不採用): FakePi 自体を忠実化 (最初の `session_start` まで throw)。既存テストは `session_start` を fire せずに入力を fire するものが多く (verify-report-register.test.ts の setup など)、全テストの組み直しが必要。忠実化の価値は専用 subclass で足りる。
- 代替案2 (不採用): verify-report-register.test.ts に置く。このファイルは `registerVerifyReportSaving` を直接呼ぶため、誤通知を生む `optional()` ラッパーを経由せず、回帰を観測できない。
- テストは CLIs に触れない: ステップを開く入力は拡張由来の入力経路 (`source: "extension"`) で fire する。verify ハンドラの `syncActive()` は source 判定と pin の CLI 関連処理より前に走るため、ステップは開き (routing は source を見ない) つつ `openspec list` / `status` は呼ばれない。ロード制限下の有効化・無効化は本ケースの (e)/(f) で検査する (intent の完了条件: ロード中に throw するホストでも、ロード完了後に保存手段がステップどおり有効化・無効化される)。pin・保存の全フローは既存テスト (verify-report-register / verify-report-nudge) が引き続き担保する。

## Risks / Trade-offs

- [Risk] 将来の変更がファクトリ期間中のホスト API 呼び出しを再導入する → Mitigation: 回帰テストが (c) で検出する (ロード中の呼び出しが再起すれば `optional()` が劣化通知を queue し、`session_start` で出る)。なお (b) では検出しない: ツールとハンドラは末尾の呼び出しより前に登録済みで、throw は `optional()` が捕捉するため登録は中断されない。(e)/(f) はロード完了後の同期経路が正常に動くことを確認する。
- [Risk] `/reload` 後にアクティブ集合が古いまま残る可能性 → Mitigation: `session_start` の `syncActive()` が双方向で整合を取る (D1 の理由3)。既存テスト "a session start takes the tool back out" がこの経路を検査済み。
- [Trade-off] FakePi は依然としてロード窓を再現しない (常時利用可)。専用 subclass がホスト挙動を文書化する役割を担い、FakePi 全体の忠実化は別変更の候補として残す。

## Migration Plan

該当なし (バグ修正。通常のリリース経路で配布される)。ロールバックは該当コミットの revert のみ。固定値・成果物・host diff の変更はない。

## Open Questions

なし。intent.md の未決事項 (`optional()` の部分的失敗の報告粒度) はスコープ外の境目として利用者の判断に残す。