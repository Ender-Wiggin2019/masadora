<div align="center">
  <img src="./docs/assets/logo-mark.png" alt="Masadora Logo" width="124" height="124" />
  <h1>Masadora（玛莎多拉）</h1>
  <p>
    <strong>AI 原生通用卡牌抽包、全幅异画与 WebGL 全息展示基建 &amp; SDK</strong>
  </p>
  <p>
    为<strong>任意</strong>卡牌桌游或卡牌项目一键赋能：物理撕拉 3D 箔光卡包、单上下文 WebGL GLSL 全息箔光、默认开启的<strong>全幅异画（Full-Art）</strong>、零闪烁解码预加载、硬壳集卡书、可插拔纯浏览器 / 服务端存储槽，以及端到端 AI Agent Skills。
  </p>
  <p>
    <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./skills/masadora-architect/SKILL.md">搭建 Skill</a> · <a href="./skills/masadora-art-studio/SKILL.md">生图 Skill</a>
  </p>
</div>

---

## 实机效果预览（试点 #1 — Ark Nova 纯浏览器接入）

以下截图全部来自真实接入的 Ark Nova 纯浏览器异画工坊（IndexedDB 存储 + WebGL 箔光 + 全幅异画）：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-shop.webp" alt="3D 箔光卡包商店与实时概率" />
      <br /><sub><b>3D 箔光卡包柜台与实时概率</b> — 弹簧倾角、免费卡包、每日补给与 JSON 备份</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-opening.webp" alt="物理撕拉拆包舞台" />
      <br /><sub><b>全屏撕拉拆包仪式</b> — 横向撕口发光轨迹、蓄力解码预加载与程序化 Web Audio 音效</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-fullart-reveal.webp" alt="极光彩虹全幅异画揭晓" />
      <br /><sub><b>极光彩虹全幅异画（默认开启）</b> — 满版无界插画、文字可读性压暗蒙层与彩虹 WebGL 箔光</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-binder.webp" alt="硬壳双页集卡书" />
      <br /><sub><b>防剧透硬壳集卡书</b> — 未获得迷雾占位、已装备角标与零开销静态缩略图模式</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-inspector.webp" alt="3D 鉴赏弹窗与工艺切换" />
      <br /><sub><b>3D 鉴赏与工艺切换</b> — 悬停动态 WebGL 折射、3D 翻转卡背与全站实时装备</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-mobile.webp" alt="移动端响应式体验" width="235" />
      <br /><sub><b>移动端优先交互</b> — 390px 零横向溢出，支持触屏手势撕开卡包</sub>
    </td>
  </tr>
</table>

---

## 一句话 AI 端到端搭建

Masadora 内置两个官方 Agent Skills：

```bash
# 将官方 Skills 安装到你的项目目录（或 --target global）
npx masadora skills install --target project
```

随后只需对 AI 说一句：

> *"基于这个项目的卡牌数据，用 Masadora 帮我做一套纯浏览器抽卡和全幅异画系统。"*

- **`masadora-architect`**：自动扫描现有卡牌数据与卡牌组件，提出主题灵感、第一弹卡池、工艺梯度（默认含**全幅异画**）与回流循环，以 HOC / 外壳层方式无侵入接入，并完成桌面与移动端浏览器实测。
- **`masadora-art-studio`**：自动规划每张卡的画面与 UI 安全区、执行先导可读性验收，默认调用已安装的 **`imagegen` skill**（若环境不可用会主动询问用户），并通过 `masadora art export / verify` 批量导出校验 WebP 与卡包透明通道。

---

## 默认开启全幅异画支持（Full-Art）

- **`@masadora/core`**：`createStandardFinishes()` 默认内置 `full-art`（极光彩虹全幅异画）梯度，传入 `{ fullArt: false }` 可关闭；提供 `isFullArtFinish()` 统一判定。
- **`@masadora/react`**：提供 `<FullArtCardFrame>` 与 `withCardEffects({ resolveFullArt })`，自动处理满版 `object-cover` 铺底、上下对比度压暗蒙层（`dual / bottom / dark / light`）以及 `data-masadora-full-art="true"` 钩子，无需重写原游戏卡牌组件。
- **`masadora-art-studio` Skill**：`fullArt` 选项默认开启（`true`），自动按整张卡牌竖版比例构图并预留顶部徽标与底部文字安全区。

---

## 4 种渐进式接入方式

1. **纯特效 SDK**：`@masadora/engine` + `@masadora/react`（适合已有抽卡后端的项目）
2. **纯浏览器客户端（推荐静态站 / 嵌入式异画）**：加装 `@masadora/storage`（IndexedDB + Web Locks + 跨标签页同步 + 每日补给 + JSON 导入导出）
3. **嵌入已有服务端**：通过 `createHttpSlot` / `createCustomSlot` 对接既有接口，或挂载 `@masadora/server`
4. **独立全栈**：结合 `@masadora/server` + `@masadora/server-adapters`（Node 22 内置 `node:sqlite` 或 Cloudflare Workers D1）与 `ModeSwitchManager`

---

## 快速开始

### 从源码 / 本地构建立即使用（无需等待 npm 发布）

```bash
git clone https://github.com/Ender-Wiggin2019/masadora.git
cd masadora && pnpm install && pnpm build

# 将官方 Skills 安装到任意卡牌项目
node packages/cli/dist/bin.js skills install --target project
```

### 发布至 npm 后一键安装

```bash
pnpm add @masadora/core @masadora/engine @masadora/react @masadora/storage
npx masadora init my-card-packs --template standalone-browser
```

更多发布与 npm 配置详见 [docs/publishing.md](./docs/publishing.md)。

## 开源协议

MIT © 2026 Masadora Contributors
