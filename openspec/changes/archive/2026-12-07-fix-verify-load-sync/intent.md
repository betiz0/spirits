# Intent

## Anchor

1. 依頼「上記内容でpropose」は、直前の会話の警告 "spirits: verification report saving is unavailable in this runtime." の原因分析を指す。対象はこの誤った劣化警告のみ。
2. 原因 (原文の分析どおり): registerVerifyReportSaving の末尾の syncActive() が拡張のロード窓中に pi.getActiveTools() を呼び、ホスト (pi-1.6.0) の notInitialized スタブが必ず throw する。
3. 原文の分析は誤った劣化報告だと確定している: throw は登録の最終行で起き、レイヤー自体は生きている。ロード時の sync は成否にかかわらず無意味。
4. 原文の分析が修正の方向を示す: 初期 sync をロード完了後に遅延する、またはロード中の throw を許容する。
5. この警告は利用者が実セッションで観測したもので、依頼の起点。

## やること・やらないこと

やること:

- verify レイヤーの登録処理が拡張のロード窓中にホスト制限 API を呼ばないようにする (Anchor 2, 4)。誤った警告をなくす (Anchor 1, 3, 5)。
- 本当の登録失敗に対する optional() ラッパーの1回通知はそのまま保つ。
- ロード中に throw するホストを再現する回帰テストを足す (bun test)。

やらないこと:

- optional() / DEGRADED_NOTICE 自体の挙動・文言の変更 (未決事項を参照)。
- 他レイヤーの修正込み: 調査で getActiveTools/setActiveTools の利用は verify レイヤーのみと決まった。
- ホストの成果物・ピン留め版の変更。
- 正常なホストでの、警告が消えること以外の利用者から見える挙動の変更。

## 完了条件

- 公式ホストモード (隔離環境) で拡張 bundle を読み込んだとき「verification report saving is unavailable」通知が出ない (実測)。
- 新規テストが通る: getActiveTools/setActiveTools がロード中に throw するホストでも、劣化通知はなく、ロード完了後に保存手段がステップどおり有効化・無効化される。
- bun test (packages/spirits) と bun run check がともに exit 0。

## 未決事項

- optional() ラッパーの「部分的な登録失敗」の粒度 (throw が最終行なのにレイヤー全体が unavailable と報告される点) の改善は、今回の変更の範囲外の境目。判断は利用者に委ねる。

## 依頼の原文

propose の引数:

```
上記内容でpropose
```

注: 「上記内容」とはセッション内の直前の応答 (原因分析) を指す。要点は次のとおり (添付は無い。ワークフローの定型文は含めない):

- 警告 "spirits: verification report saving is unavailable in this runtime." の原因はコードとピン留めされたホストバイナリの両方で確認済み。
- 1. 警告は optional() ラッパー由来: 登録中の throw が機能名を pending に入れ、2 つ目の session_start ハンドラが1回だけ通知を出す。
- 2. throw の発生箇所は登録末尾の syncActive() で、冒頭の pi.getActiveTools() に当たる。
- 3. ホスト (pi-1.6.0) の createExtensionRuntime は getActiveTools/setActiveTools を notInitialized スタブとして初期化し、"Extension runtime not initialized. Action methods cannot be called during extension loading." を投げる。実装への差し替えは全拡張のロード完了後。
- 4. これは誤った劣化報告: throw は registerVerifyReportSaving の最終行で、save ツール、イベントハンドラ、verify-target プロンプト section、wired = true はすべてその前に登録済みで、レイヤー自体は生きている。
- 5. ロード時の sync は無意味: ロード時点では検証ステップが開いておらず (stepPrefix は undefined)、当方のツールも active リストにない。
- 6. syncActive() が導入された時点からの既知の既存の状態で、未修正。
- 7. 修正の方向: 最初の syncActive() を最初の session_start まで遅延させる (ロード完了後)、またはロード中の throw を許容する。