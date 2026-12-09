# race-finish Specification

## Purpose

腳踏車競速的收尾：通過最後檢查點的完成判定、已完成與未完成選手的名次計算、三種比賽結束時機、成績表內容，以及回到城市與退出比賽（00-rules §11）。

## Requirements

### Requirement: 完成與名次

通過最後檢查點 SHALL 記錄完成時間；名次依完成時間，未完成者依檢查點數與距離排在後面。

#### Scenario: 未完成排後

- **WHEN** 一人完成一人未完成
- **THEN** 完成者名次在前

### Requirement: 結束時機

比賽 SHALL 在全員完成、第一位完成後 30 秒、開賽後 5 分鐘三者先到時結束。

#### Scenario: 30 秒

- **WHEN** 第一位完成後 30 秒仍有人未完成
- **THEN** 比賽結束，未完成者顯示「未完成」

### Requirement: 成績表

成績表 SHALL 顯示名次、名字（AI 為 AI n）、組裝與完成時間，並有「回到城市」；房主另有「再來一局」。

#### Scenario: 回到城市

- **WHEN** 按回到城市
- **THEN** 回到自由逛街，玩家站在腳踏車旁
