# 基于 AI 的 PSD → Cocos Creator 预制体自动生成方案

## 一、目标概述

实现从 **PSD 设计稿** 出发，自动生成 **Cocos Creator 预制体（Prefab）** 的完整流程，核心能力包括：

- 解析 PSD 的**层级结构**
- 构建适合游戏引擎的**中间表示（IR）**
- 通过 **AI + 规则** 识别并：
  - 合并冗余节点
  - 删除无用节点
  - 推断 UI 语义（如 Button、Icon+Text）
- 自动生成可直接使用的 Cocos Creator 预制体

> 核心原则：**AI 负责“理解与建议”，代码负责“确定性执行”**

---

## 二、总体流程架构

```
PSD 文件
  ↓
PSD 解析（psd-tools / psd.js）
  ↓
原始 Layer Tree
  ↓
中间表示（IR）
  ↓
AI 语义分析（合并 / 删除 / 组件推断）
  ↓
结构优化后的 Node Tree
  ↓
Cocos Creator Prefab 生成
```

---

## 三、第一步：PSD 层级解析（无 AI）

### 推荐工具

- **Node.js**
  - psd.js
  - ag-psd（推荐，结构更现代）
- **Python**
  - psd-tools

### 需要解析的核心信息

```json
{
  "id": "layer_12",
  "name": "btn_start",
  "type": "group | bitmap | text | shape",
  "visible": true,
  "opacity": 1.0,
  "blendMode": "normal",
  "bounds": { "x": 120, "y": 300, "w": 240, "h": 80 },
  "children": []
}
```

⚠️ 本阶段完全不引入 AI，确保结构 100% 准确。

---

## 四、第二步：建立中间表示（IR）

IR 是连接 **PSD** 与 **AI / Cocos** 的核心桥梁。

### IR 示例结构

```json
{
  "nodeType": "container | image | text",
  "name": "btn_start",
  "rect": { "x": 0, "y": 0, "w": 240, "h": 80 },
  "anchor": [0.5, 0.5],
  "children": [],
  "rawLayers": ["layer_12", "layer_13"],
  "tags": []
}
```

### IR 的作用

- 屏蔽 PSD 的脏细节
- 为 AI 提供稳定、可理解的输入
- 保证可无损映射到 Cocos Creator

---

## 五、第三步：AI 介入点设计

### 1️⃣ 冗余节点识别（合并建议）

典型冗余场景：

- 仅包含一个子节点的 group
- 仅用于对齐的空容器
- 被完全遮挡的层
- 无语义命名（如“图层 123 copy”）

#### AI 输入示例

```json
{
  "parent": "btn_start",
  "children": [
    { "name": "bg", "type": "image" },
    { "name": "icon", "type": "image" }
  ]
}
```

#### AI 输出示例

```json
{
  "merge": false,
  "reason": "Multiple semantic children"
}
```

或：

```json
{
  "merge": true,
  "target": "parent"
}
```

> ⚠️ AI 只输出“建议”，最终是否执行由规则系统决定。

---

### 2️⃣ 无用节点识别（删除建议）

综合以下信息判断：

- visible = false
- opacity < 0.05
- 尺寸 < 2px
- 命名包含：ref / guide / 标注
- 被其他层 100% 覆盖

采用 **规则优先 + AI 置信度补充** 的方式。

---

### 3️⃣ UI 语义与组件推断（高价值）

示例映射：

| PSD 结构 | Cocos 组件 |
|--------|-----------|
| bg + text | Button |
| icon + text | Sprite + Label |
| 多状态 group | Button / Toggle |

AI 输出示例：

```json
{
  "node": "btn_start",
  "suggestComponent": "Button",
  "confidence": 0.92
}
```

---

## 六、第四步：结构优化引擎（规则主导）

最终结构调整必须是**确定性逻辑**：

```ts
if (node.children.length === 1 && node.children[0].type === 'image') {
  flatten(node)
}
```

AI 提供：
- tags
- 建议
- 置信度

规则系统做最终裁决。

---

## 七、第五步：映射到 Cocos Creator 预制体

### IR → Cocos 映射表

| IR NodeType | Cocos Node / Component |
|-----------|------------------------|
| container | Node |
| image | Sprite |
| text | Label |
| mask | Mask |
| button | Button |

### 推荐生成方式

#### ✅ 方式一：Cocos Creator Editor 插件（推荐）

- JavaScript / TypeScript
- 使用 `Prefab` / `assetManager`
- 直接生成 `.prefab`

#### 方式二：生成 JSON 再导入（便于调试）

---

## 八、AI 模型选择建议

❌ 不推荐：直接用视觉模型解析 PSD  
✅ 推荐：**结构化数据 → LLM 语义判断**

| 任务 | 模型职责 |
|----|----|
| 冗余 / 删除判断 | LLM |
| 组件语义 | LLM |
| 坐标 / 层级 | 代码 |
| 最终生成 | 代码 |

---

## 九、MVP 实施路线（推荐）

### 阶段一（1~2 周）
- PSD → IR
- IR → Cocos Prefab
- 不使用 AI

### 阶段二
- AI 介入：
  - 删除无用层
  - 合并单层 group

### 阶段三
- AI 识别常见 UI 模式
- 自动组件绑定

---

## 十、可扩展方向

- 设计师 PSD 规范反向约束
- 多分辨率 / 自适应布局
- 多引擎支持（Unity / UE / Godot）
- 设计稿 diff → Prefab 增量更新

---

**结论**  
这是一个典型的“AI + 规则 + 工程化流水线”问题，成功关键不在模型强度，而在 **中间表示设计与裁决机制**。
