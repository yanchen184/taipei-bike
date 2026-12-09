# characters-vehicles Specification

## Purpose

玩家步行、上下車、開車、碰撞、相機、喇叭，以及自由逛街時召喚與騎乘自己組裝的腳踏車、進入商店改裝（00-rules §2）。

## Requirements

### Requirement: 步行

步行 SHALL 依相機方向移動，速度 4 m/s，按住 Shift 為 7 m/s，且不能穿過建築物。

#### Scenario: 跑步

- **WHEN** 玩家按住 W 與 Shift
- **THEN** 移動速度為 7 m/s

### Requirement: 上下車與叫車

玩家距自己的車 3 m 內按 E SHALL 上車，超過 3 m 不會上車；按 Q 車子 SHALL 出現在最近路面。

#### Scenario: 距離太遠

- **WHEN** 玩家離車 4 m 按 E
- **THEN** 不會上車

### Requirement: 開車

開車最高速度 SHALL 為 22 m/s，倒車最高 6 m/s，靜止時轉向不會原地旋轉。

#### Scenario: 極速

- **WHEN** 按住 W 長時間加速
- **THEN** 速度不超過 22 m/s

### Requirement: 碰撞與擺正

撞到建築或邊界牆時車 SHALL 被推回物體外且速度變為反向 30%；按 R SHALL 將車移到最近路面並擺正。

#### Scenario: 撞牆反彈

- **WHEN** 車以 10 m/s 撞牆
- **THEN** 車在牆外且速度為反向 3 m/s

### Requirement: 自由騎車

步行在戶外按 B 時 SHALL 在最近路面召喚存檔組裝的腳踏車並直接騎上，一人同時最多一台；開車、室內、比賽中不能召喚。

#### Scenario: 重新召喚

- **WHEN** 騎車時再按 B
- **THEN** 舊車消失、新車出現在最近路面

### Requirement: 商店

自由逛街時 SHALL 有「進入商店」按鈕，預算 1000 元，按「裝上」存進存檔；比賽中不顯示。

#### Scenario: 超過預算

- **WHEN** 選擇總價超過 1000 元的零件
- **THEN** 不能裝上
