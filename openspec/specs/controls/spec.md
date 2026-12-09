# controls Specification

## Purpose

鍵盤操作總表與觸控裝置（pointer: coarse）的搖桿、視角拖曳與情境按鈕（00-rules §7）。

## Requirements

### Requirement: 鍵盤操作

各狀態（步行、開車、自由騎車、比賽騎車）的按鍵 SHALL 依操作總表運作，畫面下方提示只列當下可用按鍵。

#### Scenario: 比賽提示

- **WHEN** 比賽騎車中
- **THEN** 操作提示只列比賽騎車那一欄

### Requirement: 觸控搖桿

觸控裝置在畫面左半邊按住 SHALL 出現搖桿，推不到半徑 15% 不動、超出半徑視為推滿、步行推到 90% 以上跑步；桌機 SHALL 不顯示觸控操作。

#### Scenario: 死區

- **WHEN** 搖桿推到半徑 10%
- **THEN** 移動軸為 0

#### Scenario: 桌機

- **WHEN** 以滑鼠裝置開啟遊戲
- **THEN** 不顯示觸控操作

### Requirement: 觸控按鈕

畫面右側 SHALL 只列當下狀態有用的按鈕：步行為互動、叫車、視角、手冊；開車為下車、手煞車、喇叭、擺正；自由騎車為下車、重新召喚、視角、手冊；比賽為回檢查點、視角、選單。

#### Scenario: 上車換按鈕

- **WHEN** 步行時點互動上車
- **THEN** 按鈕換成下車、手煞車、喇叭、擺正

### Requirement: 觸控鍵盤相加

觸控與鍵盤的軸 SHALL 相加後限制在 -1 到 1，視窗失焦時觸控輸入歸零。

#### Scenario: 限制範圍

- **WHEN** 鍵盤 W 與搖桿推滿向前同時輸入
- **THEN** 前進軸為 1
