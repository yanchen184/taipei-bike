# modes Specification

## Purpose

模式介面：自由逛街與腳踏車競速一次只進行一個，各自管理場景物件與 HUD（00-rules §5）。

## Requirements

### Requirement: 單一模式

同一時間 SHALL 只有一個模式在進行，開局啟用自由逛街。

#### Scenario: 開局

- **WHEN** 進入城市
- **THEN** 目前模式為自由逛街

### Requirement: 切換清除

切換模式時前一個模式的場景物件與 HUD SHALL 全部移除。

#### Scenario: 離開比賽

- **WHEN** 從比賽回到城市
- **THEN** 比賽的小地圖與 HUD 全部移除
