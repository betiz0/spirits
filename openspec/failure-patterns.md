# 失敗の型

CRLF の改行 | propose, review, apply | 本文を行で扱う処理は、LF と CRLF で同じ結果にする | add-intent-edit-html, add-review-html, show-report-digest-at-run-end | 2026-12-17
画面に出す外部由来の文字列 | propose, review, apply | CLI の出力・パス・名前は、画面や通知に出すすべての経路で escapeTerminalControlChars を通す | verify-save-before-display, add-openspec-bootstrap, show-report-digest-at-run-end | 2026-12-17
ファイルの実体の確認 | propose, review, apply | 利用者のファイルを読み書きする処理は、リンクと通常ファイル以外を区別し、既存の内容を壊さない。shared/regular-file.ts を使う | add-project-role-settings, add-intent-edit-html, serve-intent-html, add-review-html, add-openspec-bootstrap, add-spirits-apply, bundle-latest-openspec | 2026-12-22
静的観点の適用範囲の欠落 | review, apply | 審査手順の適用範囲を規定するときは外部指示を取得できる場合とできない場合の両方で観点一覧の末尾まで対象に含むことを照合する。 | add-output-language | 2026-12-18
外部 API の例外範囲 | review, apply | 正規化後の表示名取得も例外を投げるため、代替値を返す処理は変換の全段階を覆うことを確認する。 | reinforce-output-language | 2026-12-20
旧形式の判別と移行処理の接続漏れ | review, apply | 旧形式を読めることだけで完了とせず、移行を担う入口から起動して取得回数と保存状態の変化を確かめる。 | bundle-bun-in-managed-set, run-launcher-on-bundled-bun | 2026-12-22
旧形式の移行と取得可能な起動条件 | review, apply | 旧形式の再導入を加える際は取得元を持たない起動方式でも導入済み一式を取得なしで起動できることを確かめる。 | bundle-bun-in-managed-set | 2026-12-20
明示導入と既存状態の再利用 | propose, review, apply | 同じ識別子で内容が異なる版を配置し、対象版の実データに切り替わることを確認する。 | run-launcher-on-bundled-bun | 2026-12-21
取得前の拒否条件の接続漏れ | review, apply | 前段で取得を追加したときは後段の拒否条件を無状態でも取得前に適用する。 | run-launcher-on-bundled-bun | 2026-12-21
復旧案内の分岐漏れ | review, apply | 処理を前段に移したときは失敗理由と状態に応じて実行できる復旧手順を全出口で保つ。 | run-launcher-on-bundled-bun | 2026-12-21
公開ゲートと単体 smoke の実行条件の差 | review, apply | 公開ジョブで実際に取得した直後の権限と配置から必須 smoke に到達することを確認する。 | run-launcher-on-bundled-bun, fix-deep-verify-report-window | 2026-12-24
配布物変更と実測記録の同期漏れ | propose, review, apply | 成果物の変更時は生成手順だけでなく現行表と照合手順も同じビルドに合わせる。 | run-launcher-on-bundled-bun | 2026-12-21
ファイル名全体の照合漏れ | review, apply | 区切りとファイル名の境界を形式どおりに読み、空白やモード記号を含む別名が対象に化けないことを確かめる。 | bundle-latest-openspec | 2026-12-22
追加要求への無通信上限の伝播漏れ | propose, review, apply | 既存処理に通信を追加するときは呼び出し元の無通信上限が全要求に届くことを追う。 | bundle-latest-openspec | 2026-12-22
失敗検査と保護対象の不一致 | review, apply | 配置失敗の検査では仕様が保護する実ファイルを置いたまま失敗を起こし内容を比較する。 | bundle-latest-openspec | 2026-12-22
差分履歴と有効状態の混同 | review, apply | 置換・削除を含む履歴を使い、基準時点と現在の有効状態をそれぞれ一度だけ計上することを確認する。 | choose-clear-or-compact-on-role-switch | 2026-12-23
代替先なしでの通常通知への落下 | review, apply | 内部要求の通知抑止は代替先の有無ではなく要求の種類で分け、対象内・候補なしでも通知件数を確認する。 | choose-clear-or-compact-on-role-switch | 2026-12-23
保存成功と処理完了の混同 | review, apply | 書き込み成功後も中断とエラーの両方で次の実行が復元できることを確認する。 | fix-deep-verify-report-window | 2026-12-24
途中版による完成枠の消費 | review, apply | 草稿を明示保存または代替保存した後に完成版が届くところまで追う。 | fix-deep-verify-report-window | 2026-12-24
明示保存と自動保存の抑止期間のずれ | review, apply | 同じ処理の複数の終端通知と次の処理を分けて明示保存済みの応答が重複しないことを確認する。 | fix-deep-verify-report-window | 2026-12-24
入口別の失敗検証の欠落 | review, apply | 共通処理の単体確認だけで済ませず各入口の失敗段階ごとに表示と終了値と復元後の状態を照合する。 | fix-release-dir-commit-cross-device | 2026-12-25
指定環境と代替実測の混同 | propose, review, apply | 実装の環境で実行できない確認はタスクの完了条件に入れず、代わりに実行できる確認を書き、残りは未確認の事実として Workflow follow-up に書く。 | fix-release-dir-commit-cross-device, add-numbered-review-reports | 2026-12-25
調査対象と必須読み取りの不一致 | propose, review, apply | 前回指摘が空でも変更成果物を読むことを対象選定と読み取り手順の両方で確かめる。 | add-numbered-review-reports | 2026-12-25
引き継ぎに必要な参照元の除外 | review, apply | 再掲する各項目について元の本文を持つ節まで読み取りが許されているかを確認する。 | add-numbered-review-reports | 2026-12-25
未完了タスクの例外と一律判定の競合 | review, apply | 例外を加えるときは既存の各判定箇所から同じ例外判定へ進むことを確認する。 | keep-unrunnable-checks-out-of-tasks | 2026-12-25
修正指示への必須訂正の転記漏れ | review, apply | 修正指示だけを受け取った実装者が同じ指摘に必要な全訂正を実行できるか確認する。 | keep-unrunnable-checks-out-of-tasks | 2026-12-25
前提失敗後の旧検証結果の流用 | apply | 前提の検査が失敗したら停止し、解消後に依存する検査を順に実行して各 run の証跡を残す。 | upgrade-pi-host-1-12-0 | 2026-12-27
指定名と実行時識別子の混同 | apply | 実行ごとに生成される識別子をログから取得し、証跡の保存名と回収確認のキーを同じ実名に揃える。 | upgrade-pi-host-1-12-0 | 2026-12-27
未認識の診断と正常なゼロ件の混同 | review, apply | 解析できた件数がゼロでも診断と集計が正常な無警告出力かを確認してから比較する。 | add-complexity-ratchet | 2026-12-27
複数指標の逆方向変動時の報告漏れ | review, apply | 指標ごとの増減を独立に判定し、一方の超過が他方の引き下げ指示を消さないことを確かめる。 | add-complexity-ratchet | 2026-12-27
全件実行時だけの子プロセス起動失敗 | apply | 子プロセスを使う検査は単体成功で済ませず隔離環境の全件実行で終了理由と結果を確認する。 | converge-deep-verify-fixes | 2026-12-31
必須コマンドと一律禁止の競合 | propose, review, apply | 貼付文の必須操作を禁止事項と突き合わせ、必要な読み取りだけを例外としコマンドは単一定義から展開する。 | converge-deep-verify-fixes | 2026-12-30
原因統合より先に行う計上先の振り分け | propose, review, apply | 変更有無や基点の取得可否で分ける前に未解消指摘への原因統合を適用する。 | converge-deep-verify-fixes | 2026-12-31
観測間の親終了による子孫の追跡漏れ | propose, review, apply | 親子関係を観測する前に親が終了する順序を作り、入口の終了直後に未観測の子孫も残らないことを確かめる。 | speed-up-test-loop | 2027-01-02
準備完了前の読み取りと中断 | review, apply | 経過時間や別プロセスの目印ではなく、対象自身の PID 公開やリスナー登録を待ってから操作する。 | speed-up-test-loop | 2027-01-02
修正後の反復検証と記録の欠落 | apply | 最終修正後に指定回数の全件検査を行い、各回の件数・失敗数・終了コードを記録してから完了にする。 | speed-up-test-loop | 2027-01-02
