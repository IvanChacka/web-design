/**
 * 服务端配置
 *
 * 统一管理运行参数，方便在不同环境下切换。
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = resolve(fileURLToPath(import.meta.url), '..', '..');

export default {
  /** 静态文件根目录（相对于项目根） */
  root: __dirname,

  /** 监听端口 */
  port: parseInt(process.env.PORT, 10) || 8080,

  /** 监听地址 */
  host: process.env.HOST || '0.0.0.0',

  /** API 后端目标 */
  apiTarget: process.env.API_TARGET || 'localhost:3001',

  /** API 路径前缀 */
  apiPrefix: '/api/',
};
