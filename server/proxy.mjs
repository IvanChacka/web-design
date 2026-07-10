/**
 * API 反向代理
 *
 * 将 /api/* 请求透明转发到后端服务。
 * 支持请求体和响应流的管道传递，对业务逻辑完全透明。
 */
import { request as httpReq } from 'node:http';

export default function createProxy(apiTarget, apiPrefix) {
  const [hostname, port] = apiTarget.split(':');

  return (req, res) => {
    const options = {
      hostname,
      port: parseInt(port, 10) || 3001,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: apiTarget },
    };

    const proxy = httpReq(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    });

    proxy.on('error', (err) => {
      console.error(`[proxy] ${req.url} — ${err.message}`);
      if (!res.writableEnded) {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end('API server unavailable');
      }
    });

    req.pipe(proxy);
  };
}
