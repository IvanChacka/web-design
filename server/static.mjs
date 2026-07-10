/**
 * 静态文件服务
 *
 * 安全地读取并返回 ROOT 目录下的静态文件。
 * 路径穿越保护：确保解析后的路径仍以 ROOT 开头。
 */
import { readFileSync, statSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import MIME from './mime.mjs';

const ROUTE_ALIASES = [
  ['/global-screen/', '/global-repo-temp/docs/global-screen/'],
  ['/china-screen/', '/global-repo-temp/docs/china-screen/'],
  ['/province-screen/', '/global-repo-temp/docs/province-screen/'],
  ['/bigbig_screen/', '/global-repo-temp/docs/global-screen/'],
  ['/two_bigscreen/', '/global-repo-temp/docs/china-screen/'],
  ['/screen/', '/global-repo-temp/docs/province-screen/'],
];

function rewriteRequestPath(urlPath) {
  for (const [fromPrefix, toPrefix] of ROUTE_ALIASES) {
    const barePrefix = fromPrefix.slice(0, -1);
    if (urlPath === barePrefix) {
      return toPrefix;
    }

    if (urlPath.startsWith(fromPrefix)) {
      return toPrefix + urlPath.slice(fromPrefix.length);
    }
  }

  return urlPath;
}

export default function serveStatic(root) {
  return (req, res) => {
    const rawPath = req.url.split('?')[0] || '/';
    const requestPath = rewriteRequestPath(rawPath);
    let filePath = join(root, requestPath);
    filePath = normalize(filePath);

    // 路径穿越防护
    if (!filePath.startsWith(root)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    try {
      const stat = statSync(filePath);

      if (stat.isDirectory()) {
        // 自动寻找 index.html
        const idx = join(filePath, 'index.html');
        if (existsSync(idx)) {
          filePath = idx;
        } else {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
      }

      const ext = extname(filePath).toLowerCase();
      const contentType = MIME[ext] || 'application/octet-stream';
      let content = readFileSync(filePath);

      // TEMP: 覆盖搜索栏 z-index 使其始终可见（不修改原始文件）
      if (requestPath.endsWith('/tem/styles.css') || requestPath.endsWith('/styles.css')) {
        const extra = '\n/* inject: force search bar on top */\n#search-container { z-index: 99999 !important; }\n';
        content = Buffer.concat([content, Buffer.from(extra, 'utf-8')]);
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  };
}
