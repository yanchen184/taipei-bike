# homes Specification

## Purpose

城裡可拜訪住家的完整流程：步行到大門 2 m 內進門、由住戶 seed 決定的室內格局、住戶打招呼、回到戶外，以及拜訪手冊蓋章與統計（00-rules §3）。

## Requirements

### Requirement: 進門

步行到可拜訪住家大門 2 m 內時 SHALL 顯示含門牌的提示，按 E 進入室內；開車時不能進門。

#### Scenario: 進門提示

- **WHEN** 步行到大門 1.5 m 處
- **THEN** 畫面顯示「按 E 拜訪」與門牌

### Requirement: 室內格局

同一戶的室內格局 SHALL 由該戶 seed 決定，每次進入都相同。

#### Scenario: 格局不變

- **WHEN** 同一戶進入兩次
- **THEN** 家具與顏色完全相同

### Requirement: 出門

在室內大門 2 m 內按 E SHALL 回到戶外公寓大門外。

#### Scenario: 回戶外

- **WHEN** 室內大門旁按 E
- **THEN** 玩家出現在公寓大門外

### Requirement: 拜訪手冊

每戶第一次拜訪時 SHALL 蓋章，重複拜訪不重複計算；手冊顯示「已拜訪 x / 全部」與門牌。

#### Scenario: 不重複

- **WHEN** 拜訪同一戶兩次
- **THEN** 已拜訪數只加一
