# city Specification

## Purpose

台北東區風格的 4×4 街廓格狀城市：由 seed 決定、道路網連通、固定地標、紅綠燈、日夜循環與決定性的 NPC 交通（docs/spec/00-rules.md §1）。

## Requirements

### Requirement: Seed 決定城市

同一個 seed SHALL 產生完全相同的城市；連線房間內所有人 SHALL 共用房間的 seed。

#### Scenario: 同 seed 同城

- **WHEN** 以同一個 seed 產生兩次城市
- **THEN** 兩座城市的道路、街廓與住家完全相同

### Requirement: 道路與地標

城市 SHALL 為 4×4 街廓、東西南北各 5 條台北東區路名的道路，台北101、大安森林公園、東區商店街與文湖線高架 SHALL 在固定街廓。

#### Scenario: 101 固定位置

- **WHEN** 任意 seed 產生城市
- **THEN** 台北101 位於敦化南路與光復南路、信義路與和平東路之間的東南角街廓

### Requirement: 住家門牌

每戶可拜訪住家 SHALL 有「○○路 N 號 F 樓」門牌，全城不重複，且全城至少 20 戶。

#### Scenario: 門牌唯一

- **WHEN** 列出全城可拜訪住家
- **THEN** 門牌互不重複且數量至少 20

### Requirement: 紅綠燈

每個路口 SHALL 東西向與南北向輪流綠 8 秒、黃 2 秒，兩方向不會同時綠燈或黃燈。

#### Scenario: 不同時綠

- **WHEN** 任一時刻查詢同一路口兩方向燈號
- **THEN** 不會同時為綠燈或黃燈

### Requirement: 日夜循環

遊戲一天 SHALL 等於現實 10 分鐘，開局 08:00，19:00–06:00 為夜晚且路燈與窗戶亮起。

#### Scenario: 夜晚亮燈

- **WHEN** 遊戲時間到 20:00
- **THEN** 判定為夜晚，路燈與住家窗戶亮起

### Requirement: NPC 交通

NPC 汽機車位置 SHALL 只由 seed 與經過時間決定，遇紅燈或黃燈停在停止線前，前後車至少相距 6 m。

#### Scenario: 連線一致

- **WHEN** 兩個玩家以同 seed 同時間查詢 NPC
- **THEN** 看到的 NPC 位置與朝向相同
