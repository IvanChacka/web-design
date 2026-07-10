/** 
 * auth.mjs — 登录/注册系统 
 * 初始用户：zhdl / zhdl666（由后端 users.json 持久化） 
 */

const AUTH_KEY='zhdl_auth_token';

function makeToken(username) {
  return btoa(JSON.stringify({ u: username, t: Date.now() }));
}

async function apiLogin(username, password) {
  const r = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return r.json();
}

async function apiRegister(username, password) {
  const r = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return r.json();
}

async function apiRegisterStatus(username) {
  const r = await fetch('/api/register-status?username=' + encodeURIComponent(username));
  return r.json();
}

async function loginUser(username, password) {
  const result = await apiLogin(username, password);
  if (result.ok) {
    localStorage.setItem(AUTH_KEY, makeToken(username));
  }
  return result;
}

async function registerUser(username, password) {
  return await apiRegister(username, password);
}

function isLoggedIn() {
  const token = localStorage.getItem(AUTH_KEY);
  if (!token) return false;
  try { return !!JSON.parse(atob(token)).u; } catch { return false; }
}

function logout() {
  localStorage.removeItem(AUTH_KEY);
  location.reload();
}

function currentUser() {
  try { return JSON.parse(atob(localStorage.getItem(AUTH_KEY) || '')).u; } catch { return null; }
}

function renderAuthModal() {
  const modal = document.createElement('div');
  modal.id = 'auth-modal';
  modal.innerHTML = [
    '<div style="position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.7);backdrop-filter:blur(4px);font-family:Inter,Segoe UI,PingFang SC,sans-serif;">',
      '<div id="auth-card" style="background:linear-gradient(135deg,#0b1a2e 0%,#1a2d42 100%);border:1px solid rgba(100,180,255,0.25);border-radius:16px;padding:40px 36px 32px;width:380px;max-width:90vw;box-shadow:0 20px 60px rgba(0,0,0,0.6);color:#e0e8f0;transition:all 0.3s;">',
        '<div style="text-align:center;margin-bottom:24px;">',
          '<div style="font-size:28px;font-weight:700;letter-spacing:2px;color:#7abfff;">ZHDL</div>',
          '<div style="font-size:13px;color:#8899aa;margin-top:4px;">智能航运气象系统</div>',
        '</div>',
        '<div id="auth-msg" style="display:none;text-align:center;padding:8px 12px;border-radius:8px;margin-bottom:16px;font-size:13px;"></div>',
        '<div id="login-form">',
          '<div style="margin-bottom:16px;"><label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">用户名</label><input id="auth-username" type="text" placeholder="请输入用户名" style="width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:8px;color:#e0e8f0;font-size:14px;outline:none;transition:border-color 0.2s;box-sizing:border-box;" autocomplete="username"></div>',
          '<div style="margin-bottom:20px;"><label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">密码</label><input id="auth-password" type="password" placeholder="请输入密码" style="width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:8px;color:#e0e8f0;font-size:14px;outline:none;transition:border-color 0.2s;box-sizing:border-box;" autocomplete="current-password"></div>',
          '<button id="auth-login-btn" style="width:100%;padding:10px 0;border:none;border-radius:8px;background:linear-gradient(135deg,#1a6bff,#0d4fcc);color:#fff;font-size:15px;font-weight:600;cursor:pointer;transition:all 0.2s;">登 录</button>',
          '<div style="text-align:center;margin-top:16px;"><a id="auth-to-register" href="#" style="color:#5a9eff;font-size:13px;text-decoration:none;">没有账号？去注册 →</a></div>',
        '</div>',
        '<div id="register-form" style="display:none;">',
          '<div style="margin-bottom:16px;"><label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">姓名</label><input id="reg-username" type="text" placeholder="请输入姓名" style="width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:8px;color:#e0e8f0;font-size:14px;outline:none;transition:border-color 0.2s;box-sizing:border-box;" autocomplete="off"></div>',
          '<div style="margin-bottom:16px;"><label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">密码</label><input id="reg-password" type="password" placeholder="请设置密码" style="width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:8px;color:#e0e8f0;font-size:14px;outline:none;transition:border-color 0.2s;box-sizing:border-box;" autocomplete="new-password"></div>',
          '<div style="margin-bottom:20px;"><label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">确认密码</label><input id="reg-password2" type="password" placeholder="再次输入密码" style="width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:8px;color:#e0e8f0;font-size:14px;outline:none;transition:border-color 0.2s;box-sizing:border-box;" autocomplete="new-password"></div>',
          '<button id="auth-register-btn" style="width:100%;padding:10px 0;border:none;border-radius:8px;background:linear-gradient(135deg,#1a6bff,#0d4fcc);color:#fff;font-size:15px;font-weight:600;cursor:pointer;transition:all 0.2s;">注 册</button>',
          '<div style="text-align:center;margin-top:16px;"><a id="auth-to-login" href="#" style="color:#5a9eff;font-size:13px;text-decoration:none;">← 返回登录</a></div>',
        '</div>',
      '</div>',
    '</div>',
  ].join('\n');
  document.body.appendChild(modal);

  const msgEl = modal.querySelector('#auth-msg');
  const loginForm = modal.querySelector('#login-form');
  const registerForm = modal.querySelector('#register-form');
  let pending = false;

  function showMsg(text, isError) {
    if (isError === undefined) isError = true;
    msgEl.style.display = 'block'; msgEl.textContent = text;
    msgEl.style.background = isError ? 'rgba(255,60,60,0.15)' : 'rgba(60,200,120,0.15)';
    msgEl.style.color = isError ? '#ff6b6b' : '#5edc8a';
  }
  function hideMsg() { msgEl.style.display = 'none'; }
  function setLoading(v) {
    pending = v;
    modal.querySelector('#auth-login-btn').disabled = v;
    modal.querySelector('#auth-register-btn').disabled = v;
    modal.querySelector('#auth-login-btn').style.opacity = v ? '0.6' : '1';
    modal.querySelector('#auth-register-btn').style.opacity = v ? '0.6' : '1';
    modal.querySelector('#auth-login-btn').textContent = v ? '登录中...' : '登 录';
    modal.querySelector('#auth-register-btn').textContent = v ? '注册中...' : '注 册';
  }

  modal.querySelector('#auth-to-register').addEventListener('click', function(e) { e.preventDefault(); hideMsg(); loginForm.style.display = 'none'; registerForm.style.display = 'block'; });
  modal.querySelector('#auth-to-login').addEventListener('click', function(e) { e.preventDefault(); hideMsg(); registerForm.style.display = 'none'; loginForm.style.display = 'block'; });

  modal.querySelector('#auth-login-btn').addEventListener('click', async function() {
    if (pending) return;
    var u = modal.querySelector('#auth-username').value.trim();
    var p = modal.querySelector('#auth-password').value;
    if (!u || !p) return showMsg('请填写用户名和密码');
    setLoading(true);
    var r = await loginUser(u, p);
    setLoading(false);
    if (r.ok) {
      showMsg('登录成功，正在进入...', false);
      setTimeout(function() { modal.remove(); document.dispatchEvent(new CustomEvent('auth-done')); }, 500);
    } else {
      showMsg(r.msg);
    }
  });
  modal.querySelector('#auth-password').addEventListener('keydown', function(e) { if (e.key === 'Enter') modal.querySelector('#auth-login-btn').click(); });

  modal.querySelector('#auth-register-btn').addEventListener('click', async function() {
    if (pending) return;
    var u = modal.querySelector('#reg-username').value.trim();
    var p = modal.querySelector('#reg-password').value;
    var p2 = modal.querySelector('#reg-password2').value;
    if (!u) return showMsg('请填写姓名');
    if (!p) return showMsg('请设置密码');
    if (p !== p2) return showMsg('两次密码输入不一致');
    if (p.length < 4) return showMsg('密码长度至少4位');
    setLoading(true);
    var r = await registerUser(u, p);
    setLoading(false);
    if (r.ok && r.pending) {
      hideMsg();
      registerForm.style.display = 'none';
      var pd = document.createElement('div');
      pd.id = 'register-pending';
      pd.innerHTML = '<div style="text-align:center;padding:8px 0;"><div style="font-size:36px;margin-bottom:12px;">⏳</div><div style="font-size:16px;font-weight:600;color:#7abfff;margin-bottom:4px;">注册申请已提交</div><div style="font-size:13px;color:#8899aa;margin-bottom:16px;">等待赵刘中审批中...</div><div style="font-size:14px;color:#5edc8a;background:rgba(60,200,120,0.1);padding:8px 16px;border-radius:8px;display:inline-block;margin-bottom:12px;">👤 ' + u + '</div><div style="font-size:12px;color:#667788;"><span id="pending-dots">审批中</span></div><div style="margin-top:12px;"><a id="auth-to-login-from-pending" href="#" style="color:#5a9eff;font-size:13px;text-decoration:none;">← 返回登录</a></div></div>';
      loginForm.style.display = 'none';
      modal.querySelector('#auth-card').appendChild(pd);
      pd.querySelector('#auth-to-login-from-pending').addEventListener('click', function(e) { e.preventDefault(); pd.remove(); loginForm.style.display = 'block'; });

      var pt = setInterval(async function() {
        try {
          var sr = await apiRegisterStatus(u);
          var dots = document.getElementById('pending-dots');
          if (dots) { var t = dots.textContent; dots.textContent = t.indexOf('...') > 0 ? '审批中' : t + '.'; }
          if (sr.status === 'approved') {
            clearInterval(pt);
            pd.innerHTML = '<div style="text-align:center;padding:8px 0;"><div style="font-size:36px;margin-bottom:12px;">✅</div><div style="font-size:16px;font-weight:600;color:#5edc8a;margin-bottom:4px;">审批通过！</div><div style="font-size:13px;color:#8899aa;margin-bottom:16px;">账号 ' + u + ' 已注册成功，请登录</div><button id="pending-go-login" style="padding:8px 28px;border:none;border-radius:8px;background:linear-gradient(135deg,#1a6bff,#0d4fcc);color:#fff;font-size:14px;font-weight:600;cursor:pointer;">去登录</button></div>';
            pd.querySelector('#pending-go-login').addEventListener('click', function() { pd.remove(); loginForm.style.display = 'block'; modal.querySelector('#auth-username').value = u; modal.querySelector('#auth-password').value = ''; });
          }
        } catch(e) {}
      }, 5000);
    } else if (r.ok) {
      showMsg('注册成功，请登录', false);
      registerForm.style.display = 'none'; loginForm.style.display = 'block';
      modal.querySelector('#auth-username').value = u;
      modal.querySelector('#auth-password').value = '';
    } else {
      showMsg(r.msg);
    }
  });
}

function checkAuth() {
  if (!isLoggedIn()) { renderAuthModal(); return false; }
  return true;
}

function addLogoutButton() {
  var btn = document.createElement('button');
  btn.id = 'logout-btn';
  btn.textContent = '退出 ' + (currentUser() || '');
  Object.assign(btn.style, { position: 'fixed', top: '12px', right: '16px', zIndex: '9998', padding: '6px 16px', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '20px', background: 'rgba(0,0,0,0.35)', color: '#8899aa', fontSize: '13px', cursor: 'pointer', backdropFilter: 'blur(4px)', transition: 'all 0.2s', fontFamily: 'inherit' });
  btn.addEventListener('mouseenter', function() { btn.style.background = 'rgba(255,60,60,0.2)'; btn.style.color = '#ff6b6b'; });
  btn.addEventListener('mouseleave', function() { btn.style.background = 'rgba(0,0,0,0.35)'; btn.style.color = '#8899aa'; });
  btn.addEventListener('click', logout);
  document.body.appendChild(btn);
}

export { checkAuth, addLogoutButton, currentUser };
