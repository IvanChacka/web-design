# 前端 — 封面门户

ZHDL 系统的统一入口。

## 构建

目前封面是纯静态 HTML + ES Modules，无需构建步骤，
直接由 `server/` 的静态文件服务分发。

### 本地开发

```bash
# 在项目根目录
npm run dev
```

## 技术栈

- 原生 ES Modules (`<script type="module">`)
- CSS 3D 粒子动画 canvas
- iframe 子应用容器
- History API 路由

## 子应用注册

子应用在 `src/index.html` 的 `.cover-btn` 上通过 `data-*` 属性注册：

```html
<button class="cover-btn"
  data-url="/tem/index.html"
  data-title="气象监控"
  data-icon="🌤">
</button>
```

`nav.mjs` 的 `registerApp()` 会自动读取并建立路由表。
