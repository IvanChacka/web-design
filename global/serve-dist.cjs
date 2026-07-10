const http = require('http')
const fs = require('fs')
const path = require('path')

const PORT = 5173
const DIST = path.join(__dirname, 'dist')

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const server = http.createServer((req, res) => {
  const fullUrl = req.url
  let url = fullUrl.split('?')[0]
  if (url === '/') url = '/index.html'
  const filePath = path.join(DIST, url)

  // API proxy to backend on 3001 — MUST forward full URL including query string
  if (url.startsWith('/api/')) {
    const opts = {
      hostname: '127.0.0.1',
      port: 3001,
      path: fullUrl,
      method: req.method,
      headers: { ...req.headers, host: '127.0.0.1:3001' },
    }
    const proxy = http.request(opts, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers)
      proxyRes.pipe(res)
    })
    proxy.on('error', () => {
      res.writeHead(502, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Backend unavailable' }))
    })
    req.pipe(proxy)
    return
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA fallback
      if (!url.startsWith('/assets/')) {
        fs.readFile(path.join(DIST, 'index.html'), (err2, indexData) => {
          if (err2) {
            res.writeHead(404)
            return res.end('Not found')
          }
          res.writeHead(200, { 'Content-Type': 'text/html' })
          res.end(indexData)
        })
        return
      }
      res.writeHead(404)
      return res.end('Not found')
    }
    const ext = path.extname(filePath).toLowerCase()
    const ct = MIME[ext] || 'application/octet-stream'
    const headers = {
      'Content-Type': ct,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
    }
    res.writeHead(200, headers)
    res.end(data)
  })
})

server.listen(PORT, () => {
  console.log(`Static server @ http://localhost:${PORT} (serving ${DIST})`)
})
