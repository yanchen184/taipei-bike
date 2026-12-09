# multiplayer Specification

## Purpose

Firebase 連線房間：4 碼房號、同 seed 同城、位置同步、同戶可見、離線清除、房主轉移與安全規則（00-rules §6）。

## Requirements

### Requirement: 房間

建立房間 SHALL 取得 4 碼房號；房號不存在或已滿 6 人時 SHALL 顯示錯誤。

#### Scenario: 房間已滿

- **WHEN** 第 7 人加入
- **THEN** 顯示房間已滿

### Requirement: 位置同步

玩家位置、朝向、狀態 SHALL 每秒同步約 10 次，其他玩家平滑補間並顯示暱稱。

#### Scenario: 看到對方移動

- **WHEN** 玩家 A 移動
- **THEN** 玩家 B 畫面上 A 的角色與暱稱跟著移動

### Requirement: 可見範圍

同一戶室內的玩家 SHALL 互相看得到，戶外與室內 SHALL 互相看不到。

#### Scenario: 室內外隔離

- **WHEN** A 在室內、B 在戶外
- **THEN** 雙方看不到彼此

### Requirement: 離線與房主

玩家離開後 SHALL 在 10 秒內從他人畫面消失；房主離開時房主 SHALL 交給最早加入的玩家。

#### Scenario: 房主轉移

- **WHEN** 房主關閉頁面
- **THEN** 最早加入的玩家成為房主

### Requirement: 安全規則

未登入 SHALL 不能讀寫房間，玩家 SHALL 只能寫自己的資料，且不能改房間 seed 與建立者。

#### Scenario: 寫他人

- **WHEN** 玩家寫入他人的玩家資料
- **THEN** 伺服器拒絕
