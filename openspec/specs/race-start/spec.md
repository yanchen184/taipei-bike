# race-start Specification

## Purpose

腳踏車競速的開賽流程：單人與連線的 AI 數量限制、只有房主能開賽、玩家隨機抽起跑格、整備後 3 秒倒數，以及房主隨時重開一局（00-rules §8）。

## Requirements

### Requirement: 開賽

單人 SHALL 可選 0–5 台 AI；連線時只有房主看得到開始按鈕，AI 上限為 6 − 房內人數。

#### Scenario: 非房主

- **WHEN** 非房主玩家在城市中
- **THEN** 看到「等待房主開始比賽」

### Requirement: 起跑格

每局玩家 SHALL 從「玩家數＋AI 數」個起跑格中隨機抽格，其餘由前往後給 AI；室內玩家 SHALL 被移出參賽。

#### Scenario: 隨機起跑

- **WHEN** 同房多局開賽
- **THEN** 玩家起跑格順序隨局變化

### Requirement: 倒數

整備結束後 SHALL 倒數 3 秒，倒數期間不能騎，倒數結束才開始計時。

#### Scenario: 倒數不能騎

- **WHEN** 倒數中按 W
- **THEN** 腳踏車不移動

### Requirement: 重開一局

房主 SHALL 可隨時開新一局並作廢進行中的一局；伺服器拒絕時 SHALL 顯示錯誤且原局照常。

#### Scenario: 重開

- **WHEN** 房主比賽中按再來一局
- **THEN** 所有人移到新一局起跑格
