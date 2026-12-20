# Intent: bundle-bun-in-managed-set

## Anchor

- A1: managed 一式に Bun 1.5.0（Bun 公式リリースの Linux x64 配布物）を加え、ほかの一式の要素と同じく版と SHA256 を固定し、取得・検証・repair の対象にする。
- A2: 版は Pi と同じく固定値として持ち、ホストの版と同じ場所で管理する。
- A3: tsrepl の子プロセスは、managed 経路で起動したときだけ一式の Bun 1.5.0 で起動する。managed 一式が無い実行（開発時の bun test など）では今と同じ process.execPath を使う。
- A4: 子の起動引数（--no-env-file、run -）と、標準入力で本体を渡す仕組みは変えない。
- A5: 一式の Bun の場所は既存の managed の layout と子の環境の仕組みで渡し、新しい層は作らない。
- A6: Bun の基準版を 1.5.0 にする。対象は .github/workflows/spirits-ci.yml と spirits-release.yml の bun-version、README 各言語と packages/spirits/README.md の推奨版と出力例、docs/spirits-design.md のランタイムの行と開発 CI のベースライン、binary-distribution spec の開発時ゲートの警告の閾値（1.4.2 → 1.5.0）。
- A7: 旧版の起動役からの自己更新、manifest の読み込み、互換ランナーなど、既存の spec の約束は崩さない。

## In and Out of Scope

In scope:

- managed 一式への Bun 1.5.0 の同梱（取得・検証・repair の対象として）。
- Bun 1.5.0 の版と SHA256 を固定値としてホストの版と同じ場所に置くこと。
- managed 経路の tsrepl 子を一式の Bun 1.5.0 で起動すること。managed 一式が無い実行では process.execPath のまま。
- Bun の基準版を 1.5.0 へ上げ、A6 の対象箇所を更新すること。

Out of scope:

- Pi を npm 版にして同梱の Bun で動かすこと（Pi は今の公式バイナリのまま）。
- 起動役をコンパイル済みの単一バイナリからスクリプトへ置き換えること。
- OpenSpec の同梱。
- 最低版（engines の >=1.4.0、開発時ゲートの 1.4.0 未満の拒否）、@types/bun、bun.lock。
- 過去の記録（docs/spirits-m1・m2・m3、spirits-host-upgrade.md の測定記録、同梱スキル内の As checked on Bun 1.4.2）。
- ブランチ管理・git 操作・archive・sync。

## Completion Criteria

- managed 一式の取得・検証・repair が Bun 1.5.0 を含むことが、既存の managed 検証の観測で確認できる。
- managed 経路で起動した tsrepl 子が一式の Bun 1.5.0 で動くことが、テストまたは観測で確認できる。
- managed 一式が無い実行（bun test）で tsrepl 子が process.execPath のまま動くことが、既存テストで確認できる。
- .github/workflows の bun-version、README の推奨版と出力例、docs/spirits-design.md の行、binary-distribution spec の閾値が 1.5.0 になっている。
- 既存の spec の約束（自己更新・manifest・互換ランナー）に違反しない。

## Open Questions

- 同梱する Bun 1.5.0 の Linux x64 配布物の具体的な取得先 URL と SHA256。
- 同梱 Bun を managed root のどのパスに置くか（既存 layout に合わせるか、新しい場所を足すか）。
- 同梱 Bun を持たない旧版の起動役から自己更新したときの、managed 一式の Bun の扱い。
- managed 経路の tsrepl 子が一式の Bun を使うことを、互換ランナーのどの項目で観測するか。

## Original Request

`````

「Bun の基準版のズレ」について、方針を次のとおり決めた。前に出した「1.4.4 に揃えるパッチ」と「利用者の環境の bun に任せる change」は、どちらも行わない。 最終的には、spirits の一式（Pi・Bun・OpenSpec・spirits）を固定して同梱し、Pi も同梱の Bun で動かす。今回はその 1 段目として、次の内容で change を propose する（名前の案: bundle-bun-in-managed-set）。 決まっていること: 1. managed 一式に Bun 1.5.0（Bun 公式リリースの Linux x64 の配布物）を加える。ほかの一式の要素と同じく、版と SHA256 を固定し、取得・検証・repair の対象にする。版は Pi と同じく固定値として持ち、ホストの版と同じ場所で管理する。 2. tsrepl の子プロセスは、managed 経路で起動したときは一式の Bun 1.5.0 で起動する。managed 一式が無い実行（開発時の bun test など）では、今と同じ process.execPath を使う。子の起動引数（--no-env-file、run -）と、標準入力で本体を渡す仕組みは変えない。一式の Bun の場所は、既存の managed の layout と子の環境の仕組みを使って渡し、新しい層は作らない。 3. Bun の基準版を 1.5.0 にする。対象は .github/workflows/spirits-ci.yml と spirits-release.yml の bun-version、README 各言語と packages/spirits/README.md の推奨版と出力例、docs/spirits-design.md のランタイムの行と開発 CI のベースライン、binary-distribution spec の開発時ゲートの警告の閾値（1.4.2 → 1.5.0）。 4. 旧版の起動役からの自己更新、manifest の読み込み、互換ランナーなど、既存の spec の約束は崩さない。 対象外（今回は変えない。後の段で扱う）: - Pi を npm 版にして同梱の Bun で動かすこと（Pi は今の公式バイナリのまま） - 起動役をコンパイル済みの単一バイナリからスクリプトへ置き換えること - OpenSpec の同梱 - 最低版（engines の >=1.4.0、開発時ゲートの 1.4.0 未満の拒否）、@types/bun、bun.lock - 過去の記録（docs/spirits-m1・m2・m3、spirits-host-upgrade.md の測定記録、同梱スキル内の As checked on Bun 1.4.2） tasks にはブランチ管理・git 操作・archive・sync を入れない。既存の spec の約束で必要な確認より多い計測やテストも入れない。propose まで行って止まること。

`````
