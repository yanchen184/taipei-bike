# race-riding Specification

## Purpose

比賽騎車：組裝決定性能、碰撞與摔車、賽道生成、檢查點、導航、小地圖、體力、破風與後追（00-rules §9）。

## Requirements

### Requirement: 騎車性能

腳踏車極速、加速、過彎、煞車 SHALL 依組裝；倒退最高 3 m/s；靜止時不原地旋轉。

#### Scenario: 倒退上限

- **WHEN** 按住 S 倒退
- **THEN** 速度不超過 3 m/s

### Requirement: 碰撞與摔車

撞擊速度超過 1 m/s SHALL 摔車並倒地 2 秒不能操作；1 m/s 以下只反彈；低速硬轉連續晃 0.8 秒 SHALL 倒車。

#### Scenario: 撞牆摔車

- **WHEN** 以 5 m/s 撞牆
- **THEN** 摔車，2 秒後原地扶起

### Requirement: 賽道生成

賽道 SHALL 由房間 seed＋局數決定，沿 12–16 段相鄰路段、同路口不經過兩次，每 2 段一個檢查點。

#### Scenario: 同局同路線

- **WHEN** 同 seed 同局數產生兩次
- **THEN** 賽道完全相同

### Requirement: 檢查點與導航

檢查點 SHALL 依序在 8 m 內通過；HUD SHALL 顯示檢查點 x / N、時間、名次與下一路口轉向；按 R 回到最後通過的檢查點。

#### Scenario: 跳過不算

- **WHEN** 略過下一個檢查點直接到再下一個
- **THEN** 進度不增加

### Requirement: 體力

連續踩踏消耗 SHALL 每 4 秒翻倍，全滿一直踩約 8 秒耗光，耗光後到 30% 才能再踩；不踩時恢復 4% + 目前體力 25%。

#### Scenario: 沒力

- **WHEN** 體力耗光
- **THEN** 踩不動直到回到 30%

### Requirement: 破風與後追

前車 3 m 內破風全滿 SHALL 極速 +8%、消耗 −50%；落後領先者 40–200 m SHALL 線性給後追加成，滿時極速 +12%、消耗 −40%。

#### Scenario: 破風全滿

- **WHEN** 跟在前車正後方 2 m、速度 6 m/s
- **THEN** 極速加成 8%
