# workshop Specification

## Purpose

整備站：賽道預覽、四部位零件、1000 元預算、性能計算、整備時間與成績表組裝（00-rules §12）。

## Requirements

### Requirement: 整備畫面

整備站 SHALL 左邊顯示本局賽道預覽，右邊四個部位各選一款零件並即時顯示性能與剩餘預算。

#### Scenario: 預覽

- **WHEN** 進入整備站
- **THEN** 看到路線、起點、檢查點、轉彎數與最長直線

### Requirement: 預算與性能

零件總價 SHALL 不超過 1000 元；四項性能 SHALL 等於基準（極速 12、加速 3、過彎 6、煞車 5）加上四個零件效果。

#### Scenario: 性能相加

- **WHEN** 選碳纖＋公路細胎＋單速＋平把
- **THEN** 極速為 16

### Requirement: 整備時間

連線整備 SHALL 固定 20 秒，時間到沿用帶入組裝；單人 SHALL 無時間限制按「出發」開跑。

#### Scenario: 連線逾時

- **WHEN** 連線整備 20 秒未改
- **THEN** 沿用帶入組裝進入倒數

### Requirement: 平衡

沒有任何一套合法組裝 SHALL 在所有賽道都最快。

#### Scenario: 多 seed

- **WHEN** 同一套騎法模擬多個 seed
- **THEN** 最快組裝至少有兩種
