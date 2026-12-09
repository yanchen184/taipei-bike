# save Specification

## Purpose

瀏覽器 localStorage 存檔：內容、即時與每 10 秒自動存、損毀處理與版本 1 升版 2（00-rules §4）。

## Requirements

### Requirement: 存檔內容

存檔 SHALL 放在 localStorage，含暱稱、拜訪紀錄、累計里程與腳踏車組裝。

#### Scenario: 讀回相同

- **WHEN** 寫入存檔後讀回
- **THEN** 內容與寫入時相同

### Requirement: 自動存檔

拜訪紀錄變動時 SHALL 立即存檔，並每 10 秒自動存一次。

#### Scenario: 拜訪即存

- **WHEN** 拜訪新住家
- **THEN** 存檔立即包含該戶

### Requirement: 損毀與升版

存檔損毀或版本不符時 SHALL 改用新存檔並告知玩家；版本 1 SHALL 升到版本 2 並保留暱稱、拜訪與里程。

#### Scenario: 版本 1

- **WHEN** 讀入版本 1 存檔
- **THEN** 升為版本 2、資料保留、組裝用預設
