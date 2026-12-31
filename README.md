# 北宋水運儀象臺 3D 互動模型

線上看：https://henrychao521.github.io/su-song-clock-tower/

用 3D 模型看北宋蘇頌的水運儀象臺怎麼運轉：水推動樞輪，擒縱一格一格放行，同時帶動報時木閣、渾象與渾儀。可以拆開、暫停、一格一格走，手機和電腦瀏覽器都能用。

- 史實依據：蘇頌《新儀象法要》（四庫全書本）。哪些照原書、哪些簡化，寫在網頁的說明裡；建築外觀是示意，不是復原圖。
- 3D 繪圖：Three.js r128（MIT，見 `vendor/three.LICENSE`）
- 模型解壓縮：meshoptimizer（MIT，見 `vendor/meshoptimizer.LICENSE`）
- 木紋與環境光：[Poly Haven](https://polyhaven.com)（CC0）
- 塔身與木閣用 Blender 建模、預先算好光影；木人、青銅龍柱、飛鳥浮雕是 AI 生成的造型，不是掃描，也不是文物照片
- 恆星與中國星官資料：d3-celestial（BSD-3-Clause，見 `vendor/d3-celestial.LICENSE`）

純靜態網頁，沒有建置步驟，也不連外部網站。

製作：趙珩宇（[livingtech.education](https://livingtech.education)）

## 時鐘頁

`clock/` 是即時時鐘：照裝置的當地時間運轉，照一晝夜百刻報時（一刻 14 分 24 秒），可當待機畫面。
