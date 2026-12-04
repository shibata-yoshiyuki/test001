# 通信の中継（Cloudflare TURN）の合言葉を配る Worker

スマホの4G/5G回線や会社・学校の回線では、ブラウザ同士が直接つながれないことがあります。そのときに通信を中継するのが Cloudflare の TURN です。

中継の鍵をゲームのページに書くと誰でも読めてしまうので、鍵はこの Worker（Cloudflare 上の小さなプログラム）にだけ置きます。ゲームは部屋を作る・入るときに `/ice` から「6時間だけ使える合言葉」をもらいます。

- 料金：TURN は毎月1,000GBまで無料です。このゲームなら10人全員が中継を使っても1時間に約1GBです。Worker も無料プラン（1日10万回まで）で足ります。ゲームが Worker を呼ぶのは、ページを開いたときと1時間に1回だけです。
- Worker に届かないときや合言葉をもらえないときは、ゲームは今までどおり PeerJS のふだんの設定でつなぎます。

## 置き方（Cloudflare のダッシュボードだけでできます）

1. **TURN の鍵を作る**：Cloudflare にログイン →「Realtime」→「TURN Server」→ 鍵を作る（Create）。
   - **Turn Token ID** と **API Token** が出ます。API Token はこのときにしか表示されないので、控えておきます。
2. **Worker を作る**：「Workers & Pages」→「Create」→ Worker を作る（Hello World のひな形でよい）。名前はたとえば `dotwalk-ice`。
3. **プログラムを貼る**：作った Worker の「Edit code」を開き、中身をすべて [ice-worker.js](ice-worker.js) の内容に置きかえて「Deploy」。
4. **鍵を入れる**：Worker の「Settings」→「Variables and Secrets」で、種類を **Secret** にして2つ追加し、もう一度 Deploy。
   - `TURN_KEY_ID` … 1 の Turn Token ID
   - `TURN_KEY_API_TOKEN` … 1 の API Token
5. **確かめる**：ブラウザで `https://dotwalk-ice.<あなたのサブドメイン>.workers.dev/ice` を開き、`{"iceServers":[...]}` が出ればOK。
   - `TURN_KEY_ID / TURN_KEY_API_TOKEN are not set` と出たら、4 を確認してください。
   - `cloudflare 401` などと出たら、鍵の値をまちがえています。
6. **ゲームにつなぐ**：`js/lobby.js` の `ICE_URL` に 5 の URL を入れて、ページの版（VERSION）を上げて公開します。ロビーの下に「通信：中継サーバーあり」と出れば使えています。

コマンドで出すときは、このフォルダで `npx wrangler deploy`、`npx wrangler secret put TURN_KEY_ID`、`npx wrangler secret put TURN_KEY_API_TOKEN` でも同じです（[wrangler.toml](wrangler.toml)）。

## 決まりごと

- 合言葉を渡すのは、ゲームのページ（`https://shibata-yoshiyuki.github.io`）と、テスト用の `http://localhost` からの問い合わせ、それと URL を直接開いたときだけです。ほかのサイトのページからは使えません（`ALLOWED`）。
- 合言葉の有効期限は6時間です（`TTL`。Cloudflare の上限は48時間）。Worker は同じ合言葉を1時間使い回します。
- ブラウザは53番ポートの中継に時間がかかってあきらめるので、その分は渡しません。
