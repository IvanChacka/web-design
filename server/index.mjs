/**
 * ZHDL Portal Server — 统一门户入口
 *
 * ┌──────────────┐     ┌──────────────────┐     ┌─────────────┐
 * │  浏览器      │────▶│  portal-server   │────▶│ 静态文件    │
 * │ localhost:8080│     │   (本文件)       │     │ /index.html │
 * │              │     │                  │     │ /tem/ ...   │
 * │              │     │  /api/* ────────▶│     │ API 后端    │
 * │              │     │                  │     │ :3001       │
 * └──────────────┘     └──────────────────┘     └─────────────┘
 */
import { createServer } from 'node:http';
import config from './config.mjs';
import serveStatic from './static.mjs';
import createProxy from './proxy.mjs';
import handleLocalApi from './local-api.mjs';

const staticHandler = serveStatic(config.root);
const proxyHandler = createProxy(config.apiTarget, config.apiPrefix);

// 全局异常吞掉，防止进程意外退出
process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException:', err.message);
});
process.on('unhandledRejection', (err) => {
  console.error('[server] unhandledRejection:', err?.message || err);
});

const server = createServer((req, res) => {
  if (req.url.startsWith(config.apiPrefix)) {
    if (handleLocalApi(req, res)) {
      return;
    }
    proxyHandler(req, res);
  } else {
    staticHandler(req, res);
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[server] 端口 ${config.port} 已被占用，请先停掉其他进程`);
    process.exit(1);
  }
  console.error('[server] listen error:', err.message);
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  console.log(`╔══════════════════════════════════════════╗`);
  console.log(`║  ZHDL Portal                            ║`);
  console.log(`║  Serving  → http://localhost:${config.port}        ║`);
  console.log(`║  API      → ${config.apiTarget}${' '.repeat(Math.max(0, 28 - config.apiTarget.length))}║`);
  console.log(`║  Root     → ${config.root}  ║`);
  console.log(`╚══════════════════════════════════════════╝`);
});
