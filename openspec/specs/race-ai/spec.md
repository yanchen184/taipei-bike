# race-ai Specification

## Purpose

AI 騎士：決定性移動、避撞、難度分級的配車與騎法、卡住處理、房主計算與同步、體力配速與跟車（00-rules §10）。

## Requirements

### Requirement: 決定性與完賽

給定賽道、起跑格與時間步 AI 位置 SHALL 完全確定，每台 AI SHALL 能在 5 分鐘內騎完賽道。

#### Scenario: 多 seed 完賽

- **WHEN** 多個 seed 模擬 AI
- **THEN** 每台 AI 都在 5 分鐘內完賽

### Requirement: 難度

AI SHALL 用 1000 元預算組車，AI 5 依賽道挑最適組裝且騎法最強，AI 1 最弱。

#### Scenario: 預算

- **WHEN** 任一 seed 的 AI 組裝
- **THEN** 總價不超過 1000 元

### Requirement: 卡住

AI 3 秒移動不到 3 m SHALL 視為卡住並移回最後經過的路口，摔車時間不算、被擋等待只算 1/10。

#### Scenario: 卡住移回

- **WHEN** AI 被困 3 秒
- **THEN** 移回最後路口並朝向下一段

### Requirement: 配速與跟車

AI 3–5 SHALL 不騎到沒力並在終點前衝刺；AI 3–5 SHALL 跟在夠快的前車後方 2.5 m 吃破風。

#### Scenario: AI 1 沒力

- **WHEN** 模擬 AI 1 多局
- **THEN** 每局都會騎到沒力
