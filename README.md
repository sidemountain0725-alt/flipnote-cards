# FlipNote Cards

フォルダごとに「オモテ / ウラ」の2面カードを保存する、スマホ向けのシンプルなリッチテキスト単語帳です。

## 実装済み機能

- Googleログイン（Firebase Authentication）
- Firestoreへの永続保存
- フォルダ作成 / 名前変更 / 削除
- フォルダ内カード一覧
- 全カードのオモテ / ウラ一斉切替
- 個別カードをタップして表裏切替
- カード作成 / 編集 / 削除 / 別フォルダへの移動
- カード本文の改行
- 太字
- 文字色（黒 / 赤 / 青 / 緑 / 黄）
- 蛍光ペン（赤 / 黄 / 緑 / 青）
- 初回ユーザー用デフォルトフォルダ「一時保存」とサンプルカード

## デフォルトカード

初回ログイン時に、フォルダが1つもない場合のみ作成されます。

**フォルダ:** `一時保存`

**オモテ**

```text
⭐︎
brings about a major change
```

`brings about` に緑の蛍光ペン。

**ウラ**

```text
✔︎
大きな変化をもたらす
```

`もたらす` に緑の蛍光ペン。

## Firebaseの設定

### 1. Firebaseプロジェクトを作成

Firebase Console でプロジェクトを作成します。

### 2. Authenticationを有効化

Authentication > Sign-in method から **Google** を有効にします。

GitHub Pagesで公開する場合は、Authentication > Settings > Authorized domains に公開ドメインを追加してください。

例:

```text
yourname.github.io
```

### 3. Firestore Databaseを作成

Cloud Firestore を作成します。

このリポジトリの `firestore.rules` の内容を Firestore の Rules に設定してください。

### 4. Webアプリを登録

Firebase Console > プロジェクト設定 > マイアプリ からWebアプリを追加し、表示された設定値を `firebase-config.js` に入力します。

```js
window.FIREBASE_CONFIG = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};
```

FirebaseのWeb設定値はクライアントアプリで使う識別用設定です。データ保護は `firestore.rules` で行います。

## GitHub Pagesで公開

1. このフォルダ内のファイルをGitHubリポジトリのルートへアップロード
2. `firebase-config.js` を自分のFirebase設定に変更
3. GitHubリポジトリの **Settings > Pages** を開く
4. **Deploy from a branch** を選択
5. `main` / `(root)` を選んで保存
6. 発行された `https://<ユーザー名>.github.io/<リポジトリ名>/` を開く

## セキュリティ

このアプリではカード本文をHTMLとして保存しますが、保存時・表示時に許可タグと装飾を限定する簡易サニタイズを行っています。また、Firestore Security Rules により、ログインユーザーは自分の `users/{uid}` 配下のみ読み書きできます。

## 補足

リッチテキスト編集はブラウザ互換性を優先して `document.execCommand()` を利用しています。将来、大規模な編集機能を追加する場合は TipTap / ProseMirror などへの置き換えを検討できます。
