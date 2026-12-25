# ことだま天文台

言葉を短冊に書いて空へ放つと、文字が光の粒にほどけ、AI（Google Gemini）がその言葉から惑星をひとつ生み出します。地形、色、神話、住人、音楽まで、すべて言葉から決まります。

## できること

- **言葉から惑星を作る**: AIの返事を受信しながら、名前と神話が書かれ、渦の色が変わっていきます
- **住人と話す**: その星の住人になりきったAIと会話できます
- **星をぶつける**: 2つの星を衝突させると、両方の性質が混ざった星が生まれます
- **星の音楽**: 星ごとに違う環境音楽をその場で合成します
- **リンクで共有、画像で保存**: リンクには星のデータだけが入り、APIキーと会話は入りません

## GitHub Pagesで公開する

1. GitHubで新しいリポジトリ（Public）を作る
2. 「uploading an existing file」を開き、このフォルダーの**中身をすべて**ドラッグして「Commit changes」を押す
3. **Settings → Pages** を開く
4. Source を「Deploy from a branch」、Branch を `main`、フォルダーを `/docs` にして「Save」を押す
5. 数分後、`https://ユーザー名.github.io/リポジトリ名/` で開ける

`docs` に完成版が入っているので、ビルドは不要です。

## APIキー

[Google AI Studio](https://aistudio.google.com/apikey) で無料で作れます。公開したページの「APIキー」から入力してください。

- **キーをコードに書いたり、GitHubに上げたりしないでください。** 遊ぶ人がそれぞれ自分のキーを入力する作りです。
- キーは通常、タブを閉じると消えます。「このブラウザに保存する」を選ぶと残ります。
- 保存したキーは、同じ `ユーザー名.github.io` にある別のページからも読める場所に入ります。信頼できないコードを同じアカウントで公開しないでください。
- 無料枠で送った内容はGoogleの製品改善に使われます。個人情報は書かないでください。
- 標準は `gemini-3.5-flash-lite` です。上限や混雑のときは、無料枠のある別のモデルへ自動で切り替えます。モデルの一覧は `src/gemini.ts` の `FREE_MODELS` で変えられます。
- 課金を有効にしたプロジェクトのキーを使うと、料金がかかることがあります。

## 改造する

Node.js 22以降が必要です。`index.html` を直接ダブルクリックしても動きません。

```
npm install
npm run dev      # 手元で動かす
npm run build    # docs を作り直す
```

| ファイル | 内容 | 技術 |
|---|---|---|
| `src/gemini.ts` | AIへの指示、逐次受信、モデルの切り替え | Gemini API、SSE、構造化出力 |
| `src/shaders.ts` | 惑星、大気、環、光の粒の描画 | GLSL |
| `src/sky.ts` | 3D空間、衝突などの演出 | Three.js / WebGL |
| `src/music.ts` | 環境音楽の自動生成 | Web Audio API |
| `src/star.ts` | 星のデータ、共有リンク | Compression Streams |
| `src/store.ts` | 星図とAPIキーの保存 | IndexedDB / Web Storage |
| `src/main.ts` | 画面の操作、音声入力 | TypeScript、Web Speech API |
