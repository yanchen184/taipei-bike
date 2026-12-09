# lobby-cloud-save Specification

## Purpose

遊戲王大廳（game.yanchen.app）帳號登入、暱稱帶入規則、雲端存檔 API、合併與上傳節流、離線容錯（00-rules §13）。

## Requirements

### Requirement: 大廳登入

標題畫面 SHALL 可用大廳帳號登入，未登入以訪客遊玩；大廳票證 SHALL 驗證簽章、簽發者、遊戲與期限。

#### Scenario: 無效票證

- **WHEN** 帶過期票證呼叫 API
- **THEN** 回 401

### Requirement: 暱稱帶入

大廳已登入時暱稱 SHALL 預設帶入大廳名稱（截到 12 字）；存檔已有暱稱或玩家先輸入時 SHALL 以玩家暱稱為準。

#### Scenario: 玩家優先

- **WHEN** 存檔已有暱稱且大廳登入
- **THEN** 保留存檔暱稱

### Requirement: 雲端合併

雲端與本機合併時拜訪印章 SHALL 取聯集、里程取較大值、組裝以最新上傳為準。

#### Scenario: 印章不少

- **WHEN** 兩邊各有不同印章
- **THEN** 合併後含兩邊所有印章

### Requirement: 上傳與容錯

拜訪新住家或換組裝 SHALL 立刻上傳，其他變動最多每 60 秒一次；雲端失敗時 SHALL 照常遊玩並顯示「雲端存檔暫時無法同步」。

#### Scenario: 離線

- **WHEN** 存檔 API 回 500
- **THEN** 本機存檔不受影響並顯示提示

### Requirement: API 驗證

存檔 API SHALL 只收目前版本完整存檔，格式不符回 400、超過 16 KB 回 413，未帶票證回 401，不在允許清單來源回 403。

#### Scenario: 無票證

- **WHEN** 未帶票證呼叫存檔 API
- **THEN** 回 401
