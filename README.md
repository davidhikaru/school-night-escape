# 夜巡：最後一堂自習

以 HTML Canvas、CSS、原生 ES Modules 與 Web Audio API 製作的第一人稱校園潛行遊戲。遊戲場景與音效皆由程式即時繪製、合成，不需要外部圖片或音檔。

## 操作方式

- 手機：建議橫向遊玩。左側搖桿移動／平移，右側拖曳轉向，長按「蹲下」屏息。
- 桌面：`WASD` 移動、滑鼠或方向鍵／`Q` 轉向、`Shift`／`Space` 蹲下、`X` 衝刺、`F` 切換全螢幕、`P` 暫停、`E` 閱讀瞄準中的公告。中文輸入法開啟時仍可用實體鍵位操作。
- 遊戲開始時會嘗試進入全螢幕並鎖定橫向。Android 的 Chrome 可隱藏網址列進入全螢幕；若第一次沒成功，之後任何遊玩觸控都會自動再請求。iPhone 上的 Chrome 與 Safari 都無法由網頁隱藏工具列，開始後會改為貼齊可視畫面。
- 結算畫面可產生直式限時動態圖，並用系統分享選單傳到 Instagram 等 App；若裝置不支援檔案分享，會改為下載圖片。

## 本機執行

以支援 ES Modules 的靜態伺服器開啟專案根目錄，例如：

```sh
python3 -m http.server 8000
```

接著瀏覽 `http://localhost:8000/`。直接以 `file://` 開啟可能會被瀏覽器的模組安全限制阻擋。

## GitHub Pages 部署

1. 將 `index.html`、`style.css`、`config.js`、`entities.js`、`audio.js`、`game.js` 與 `manifest.webmanifest` 放在儲存庫根目錄。
2. 將變更推送至 GitHub。
3. 在儲存庫 **Settings → Pages** 選擇 **Deploy from a branch**，指定部署分支與 `/(root)`，再儲存。
4. 等待部署完成，使用 Pages 提供的 HTTPS 網址開啟遊戲。

專案的 CSP 由 HTML meta 標籤提供基本限制。若要補齊 `X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy` 或 `frame-ancestors` 等 HTTP 安全標頭，請改用支援自訂回應標頭的託管平台；GitHub Pages 不提供一般性的自訂 HTTP 標頭設定。
