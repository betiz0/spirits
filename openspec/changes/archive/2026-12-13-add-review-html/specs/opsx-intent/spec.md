# Spec Delta

## MODIFIED Requirements

### Requirement: 意図編集 HTML の取得の拒否

システムは、`/<change>/intent.html` と `/<change>/review.html` 以外のパス、解決できない change、要求されたファイルが無いとき、通常のファイルでないとき、change のディレクトリの外を指すパスに対して 404 を返さなければならない。(MUST)
意図編集 HTML は上のすべてで今までどおりに答え、そこに `review.html` を同じ規則で加える。両方のページは同じ待ち受けが、同じアドレス・ポートの設定 (`SPIRITS_INTENT_HTML_ADDRESS` と `SPIRITS_INTENT_HTML_PORT`) で配信する。
ディレクトリの一覧を返してはならない。(MUST NOT)

#### Scenario: 解決できない change は 404
- **WHEN** openspec CLI が解決できない change 名で `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: intent.html 以外のパスは 404
- **GIVEN** change が解決できる
- **WHEN** `GET /<change>/intent.md`、`GET /<change>/proposal.md` または `GET /<change>/` を送る
- **THEN** 状態は 404 であり、change 名の一覧は返らない

#### Scenario: ファイルが無いときは 404
- **GIVEN** change は解決できるが、そのディレクトリに `intent.html` が無い
- **WHEN** `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: 通常のファイルでないときは 404
- **GIVEN** 解決したディレクトリの `intent.html` がディレクトリまたはシンボリックリンクである
- **WHEN** `GET /<change>/intent.html` を送る
- **THEN** 状態は 404 である

#### Scenario: 外を指すパスは 404
- **WHEN** `..` または `%2e%2e` を含むパスを GET する
- **THEN** 状態は 404 であり、change のディレクトリの外のファイルは返らない

#### Scenario: review.html が intent.html と同じ応答規則で返る
- **GIVEN** 意図編集 HTML の書き込みで既に動いている待ち受けがあり、change が解決でき、そのディレクトリに通常ファイルの `intent.html` と `review.html` がある
- **WHEN** `GET /<change>/intent.html` と `GET /<change>/review.html` を送る
- **THEN** 両方とも状態は 200 で、本文はそれぞれのファイルの内容である
