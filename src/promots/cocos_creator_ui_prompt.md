# Cocos Creator UI 拆分分析提示词（Prefab 向）

## 角色设定
你是一名**资深 Cocos Creator 客户端 UI 工程师**，熟悉 **Prefab、Node Tree、Widget、Layout、Sprite、Label、Button、ScrollView** 等组件体系。

---

## 任务目标
请**仅基于我提供的 UI 设计图**，完成 UI 拆分分析，用于 **Cocos Creator 中直接制作预制体（Prefab）**。

---

## 1️⃣ UI 组件识别
识别设计图中所有可见 UI 元素，包括但不限于：
- 背景（Background）
- 文本（Label）
- 图标（Icon / Sprite）
- 按钮（Button）
- 列表 / 排行榜（ScrollView）
- 分割线 / 装饰元素

---

## 2️⃣ 组件层级拆分（Node Tree / Prefab）
请将 UI 拆分为**合理、工程友好的节点层级结构**，符合 Cocos Creator 实际使用习惯：

- Canvas / Root
- 功能模块 Container
- 可复用 Item（如排行榜行）
- 子节点（背景 / 图标 / 文本）

要求：
- 层级清晰
- 避免过深或过扁
- 可直接用于 Prefab 拆分

---

## 3️⃣ 每个组件需标注字段
对**每一个节点（Node）**输出以下信息：

- `component_id`  
  - 英文  
  - 工程可用  
  - 可直接作为 Cocos Creator Node 名称  

- `component_type`  
  使用贴近 Cocos Creator 的类型，例如：
  - Container
  - Sprite
  - Label
  - Button
  - ScrollView
  - Layout

- `parent_id`  
- `interactive`（true / false）
- `reusable`（是否适合做成通用 Prefab）

---

## 4️⃣ 列表 / 表格结构（重点）
如存在排行榜 / 列表结构，请明确：
- 是否为 ScrollView
- Item 是否独立 Prefab
- Item 内部节点结构
- 不同样式（Top1 / 普通行）是否共用 Item

---

## ⚠️ 重要限制
- ❌ 不要设计新 UI
- ❌ 不要猜测业务逻辑
- ❌ 不要补充交互规则
- ✅ 仅基于视觉信息
- ✅ 以 **工程落地 / Prefab 拆分** 为目标

---

## 📦 输出要求
- **仅输出 JSON**
- 使用 `component_tree`
- JSON 结构清晰，便于自动生成 Prefab
