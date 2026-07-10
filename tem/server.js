var http = require('http');
var fs = require('fs');
var path = require('path');
var root = path.resolve(process.argv[2] || __dirname);
var port = parseInt(process.env.PORT || process.argv[3]) || 8080;
var zhdlRoot = path.resolve(__dirname, '..', 'frontend', 'src');

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.geojson': 'application/geo+json',
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
};

// ---- 用户存储 ----
var USERS_FILE = path.join(root, 'users.json');
var users = {};

function loadUsers() {
  try {
    var data = fs.readFileSync(USERS_FILE, 'utf8');
    users = JSON.parse(data);
  } catch (e) {
    users = { 'zhdl': 'zhdl666' };
    saveUsers();
  }
}

function saveUsers() {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
  } catch (e) {
    console.error('Failed to save users:', e.message);
  }
}

loadUsers();

// ---- 请求路由 ----
http.createServer(function(req, res) {
  var url = req.url.split('?')[0];

  // ---- API: 登录 ----
  if (url === '/api/login' && req.method === 'POST') {
    var body = '';
    req.on('data', function(c) { body += c; });
    req.on('end', function() {
      try {
        var data = JSON.parse(body);
        var u = data.username, p = data.password;
        if (users[u] && users[u] === p) {
          ok(res, { ok: true, msg: '登录成功' });
        } else {
          ok(res, { ok: false, msg: '用户名或密码错误' });
        }
      } catch (e) {
        ok(res, { ok: false, msg: '请求格式错误' });
      }
    });
    return;
  }

  // ---- API: 注册 ----
  if (url === '/api/register' && req.method === 'POST') {
    var body = '';
    req.on('data', function(c) { body += c; });
    req.on('end', function() {
      try {
        var data = JSON.parse(body);
        var u = data.username, p = data.password;
        if (!u || !p) {
          ok(res, { ok: false, msg: '请填写完整信息' });
          return;
        }
        if (users[u]) {
          ok(res, { ok: false, msg: '用户名已存在' });
          return;
        }
        users[u] = p;
        saveUsers();
        ok(res, { ok: true, msg: '注册成功' });
      } catch (e) {
        ok(res, { ok: false, msg: '请求格式错误' });
      }
    });
    return;
  }

  // ---- ZHDL 首页（/zhdl） ----
  if (url === '/zhdl' || url === '/zhdl/') {
    serveFile(path.join(zhdlRoot, 'index.html'), res);
    return;
  }

  // ---- ZHDL 静态资源（/zhdl/*） ----
  if (url.startsWith('/zhdl/')) {
    var rel = url.slice(6); // 去掉 "/zhdl"
    serveFile(path.join(zhdlRoot, rel), res);
    return;
  }

  // ---- 默认：从 root（D:\ivan\tem）服务 ----
  var filePath = path.join(root, url);
  filePath = path.normalize(filePath);
  if (!filePath.startsWith(root)) { res.writeHead(403); res.end(); return; }
  
  fs.stat(filePath, function(err, stat) {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      fs.stat(filePath, function(err2, stat2) {
        if (err2) { res.writeHead(404); res.end('Not found'); return; }
        serveFile(filePath, res);
      });
    } else {
      serveFile(filePath, res);
    }
  });
}).listen(port, function() {
  console.log('Server listening on http://localhost:' + port);
  console.log('Frontend: http://localhost:' + port + '/zhdl');
  console.log('Users:', Object.keys(users).join(', '));
});

function serveFile(fp, res) {
  var ext = path.extname(fp).toLowerCase();
  var ct = MIME[ext] || 'application/octet-stream';
  fs.readFile(fp, function(err, data) {
    if (err) { res.writeHead(500); res.end(); return; }
    res.writeHead(200, {
      'Content-Type': ct,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
    res.end(data);
  });
}

function ok(res, data) {
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(data));
}
