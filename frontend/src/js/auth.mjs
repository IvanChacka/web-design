/**
 * auth.mjs — 登录 / 注册系统
 *
 * 用户存储:
 *   后端: server.js -> users.json（持久化）
 *   前端: localStorage 辅助缓存
 *
 * 流程:
 *   进入页面 → 检查 localStorage 是否有 token（已登录）→
 *     有 → 验证 token → 无 → 显示登录弹窗
 *
 * 默认初始用户: zhdl / zhdl666（写入后端 users.json）
 */

const AUTH_KEY = 'zhdl_auth_token';
const API_BASE = '';  // 同源请求

// ---- 生成简易 token ----
function makeToken(username) {
  return btoa(JSON.stringify({ u: username, t: Date.now() }));
}

// ---- 服务端 API ----
async function apiLogin(username, password) {
  const r = await fetch(API_BASE + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return r.json();
}

async function apiRegister(username, password) {
  const r = await fetch(API_BASE + '/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return r.json();
}

// ---- 登录 ----
async function loginUser(username, password) {
  try {
    const result = await apiLogin(username, password);
    if (result.ok) {
      const token = makeToken(username);
      localStorage.setItem(AUTH_KEY, token);
      return result;
    }
    return result;
  } catch (e) {
    // 服务端不可用时 fallback 到 localStorage
    console.warn('Server login failed, using localStorage fallback:', e.message);
    const users = getLocalUsers();
    const user = users.find(u => u.username === username && u.password === password);
    if (!user) return { ok: false, msg: '用户名或密码错误' };
    const token = makeToken(username);
    localStorage.setItem(AUTH_KEY, token);
    return { ok: true, msg: '登录成功' };
  }
}

// ---- 注册 ----
async function registerUser(username, password) {
  try {
    return await apiRegister(username, password);
  } catch (e) {
    console.warn('Server register failed, using localStorage fallback:', e.message);
    const users = getLocalUsers();
    if (users.find(u => u.username === username)) {
      return { ok: false, msg: '用户名已存在' };
    }
    users.push({ username, password });
    saveLocalUsers(users);
    return { ok: true, msg: '注册成功' };
  }
}

// ---- 本地存储辅助（fallback） ----
const USERS_KEY = 'zhdl_users';

function getLocalUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || [];
  } catch { return []; }
}

function saveLocalUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function initLocalFallback() {
  if (!localStorage.getItem(USERS_KEY)) {
    saveLocalUsers([
      { username: 'zhdl', password: 'zhdl666' },
    ]);
  }
}

initLocalFallback();

// ---- 检查是否已登录 ----
function isLoggedIn() {
  const token = localStorage.getItem(AUTH_KEY);
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token));
    return !!payload.u;
  } catch {
    return false;
  }
}

// ---- 登出 ----
function logout() {
  localStorage.removeItem(AUTH_KEY);
}

// ---- 获取当前用户名 ----
function currentUser() {
  const token = localStorage.getItem(AUTH_KEY);
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token));
    return payload.u;
  } catch {
    return null;
  }
}

// ---- 渲染登录 / 注册弹窗 ----
function renderAuthModal() {
  const modal = document.createElement('div');
  modal.id = 'auth-modal';
  modal.style.cssText = `
    position: fixed; inset: 0; z-index: 9999;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0,0,0,0.7);
    backdrop-filter: blur(4px);
    font-family: 'Segoe UI', system-ui, sans-serif;
  `;

  modal.innerHTML = `
    <div class="auth-card" style="
      background: linear-gradient(135deg, #0b1a2e 0%, #1a2d42 100%);
      border: 1px solid rgba(100,180,255,0.25);
      border-radius: 16px;
      padding: 40px 36px 32px;
      width: 380px;
      max-width: 90vw;
      box-shadow: 0 20px 60px rgba(0,0,0,0.6), 0 0 40px rgba(0,120,255,0.1);
      color: #e0e8f0;
      transition: all 0.3s;
    ">
      <div style="text-align:center;margin-bottom:24px;">
        <div style="font-size:28px;font-weight:700;letter-spacing:2px;color:#7abfff;">ZHDL</div>
        <div style="font-size:13px;color:#8899aa;margin-top:4px;">智能航运气象系统</div>
      </div>
      <div id="auth-msg" style="
        display:none;
        text-align:center;
        padding:8px 12px;
        border-radius:8px;
        margin-bottom:16px;
        font-size:13px;
      "></div>

      <!-- 登录表单 -->
      <div id="login-form">
        <div style="margin-bottom:16px;">
          <label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">用户名</label>
          <input id="auth-username" type="text" placeholder="请输入用户名"
            style="
              width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);
              border:1px solid rgba(255,255,255,0.1);border-radius:8px;
              color:#e0e8f0;font-size:14px;outline:none;
              transition:border-color 0.2s;
              box-sizing:border-box;
            "
            autocomplete="username"
          >
        </div>
        <div style="margin-bottom:20px;">
          <label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">密码</label>
          <input id="auth-password" type="password" placeholder="请输入密码"
            style="
              width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);
              border:1px solid rgba(255,255,255,0.1);border-radius:8px;
              color:#e0e8f0;font-size:14px;outline:none;
              transition:border-color 0.2s;
              box-sizing:border-box;
            "
            autocomplete="current-password"
          >
        </div>
        <button id="auth-login-btn" style="
          width:100%;padding:10px 0;border:none;border-radius:8px;
          background:linear-gradient(135deg,#1a6bff,#0d4fcc);
          color:#fff;font-size:15px;font-weight:600;cursor:pointer;
          transition:all 0.2s;
        ">登 录</button>
        <div style="text-align:center;margin-top:16px;">
          <a id="auth-to-register" href="#" style="color:#5a9eff;font-size:13px;text-decoration:none;">没有账号？去注册 →</a>
        </div>
      </div>

      <!-- 注册表单 -->
      <div id="register-form" style="display:none;">
        <div style="margin-bottom:16px;">
          <label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">姓名</label>
          <input id="reg-username" type="text" placeholder="请输入姓名"
            style="
              width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);
              border:1px solid rgba(255,255,255,0.1);border-radius:8px;
              color:#e0e8f0;font-size:14px;outline:none;
              transition:border-color 0.2s;
              box-sizing:border-box;
            "
            autocomplete="off"
          >
        </div>
        <div style="margin-bottom:16px;">
          <label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">密码</label>
          <input id="reg-password" type="password" placeholder="请设置密码"
            style="
              width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);
              border:1px solid rgba(255,255,255,0.1);border-radius:8px;
              color:#e0e8f0;font-size:14px;outline:none;
              transition:border-color 0.2s;
              box-sizing:border-box;
            "
            autocomplete="new-password"
          >
        </div>
        <div style="margin-bottom:20px;">
          <label style="display:block;font-size:13px;color:#8899aa;margin-bottom:4px;">确认密码</label>
          <input id="reg-password2" type="password" placeholder="再次输入密码"
            style="
              width:100%;padding:10px 14px;background:rgba(255,255,255,0.06);
              border:1px solid rgba(255,255,255,0.1);border-radius:8px;
              color:#e0e8f0;font-size:14px;outline:none;
              transition:border-color 0.2s;
              box-sizing:border-box;
            "
            autocomplete="new-password"
          >
        </div>
        <button id="auth-register-btn" style="
          width:100%;padding:10px 0;border:none;border-radius:8px;
          background:linear-gradient(135deg,#1a6bff,#0d4fcc);
          color:#fff;font-size:15px;font-weight:600;cursor:pointer;
          transition:all 0.2s;
        ">注 册</button>
        <div style="text-align:center;margin-top:16px;">
          <a id="auth-to-login" href="#" style="color:#5a9eff;font-size:13px;text-decoration:none;">← 返回登录</a>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // ---- 事件绑定 ----
  const msgEl = modal.querySelector('#auth-msg');
  const loginForm = modal.querySelector('#login-form');
  const registerForm = modal.querySelector('#register-form');

  let pending = false;

  function showMsg(text, isError = true) {
    msgEl.style.display = 'block';
    msgEl.textContent = text;
    msgEl.style.background = isError
      ? 'rgba(255,60,60,0.15)'
      : 'rgba(60,200,120,0.15)';
    msgEl.style.color = isError ? '#ff6b6b' : '#5edc8a';
  }

  function hideMsg() {
    msgEl.style.display = 'none';
  }

  function setLoading(loading) {
    pending = loading;
    const loginBtn = modal.querySelector('#auth-login-btn');
    const regBtn = modal.querySelector('#auth-register-btn');
    loginBtn.disabled = loading;
    regBtn.disabled = loading;
    loginBtn.style.opacity = loading ? '0.6' : '1';
    regBtn.style.opacity = loading ? '0.6' : '1';
    if (loading) {
      loginBtn.textContent = '登录中...';
      regBtn.textContent = '注册中...';
    } else {
      loginBtn.textContent = '登 录';
      regBtn.textContent = '注 册';
    }
  }

  // 切换表单
  modal.querySelector('#auth-to-register').addEventListener('click', (e) => {
    e.preventDefault();
    hideMsg();
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
  });
  modal.querySelector('#auth-to-login').addEventListener('click', (e) => {
    e.preventDefault();
    hideMsg();
    registerForm.style.display = 'none';
    loginForm.style.display = 'block';
  });

  // 登录
  modal.querySelector('#auth-login-btn').addEventListener('click', async () => {
    if (pending) return;
    const username = modal.querySelector('#auth-username').value.trim();
    const password = modal.querySelector('#auth-password').value;

    if (!username || !password) {
      showMsg('请填写用户名和密码');
      return;
    }

    setLoading(true);
    const result = await loginUser(username, password);
    setLoading(false);

    if (result.ok) {
      showMsg('登录成功，正在进入...', false);
      setTimeout(() => {
        modal.remove();
        document.dispatchEvent(new CustomEvent('auth-logged-in', { detail: { username } }));
      }, 600);
    } else {
      showMsg(result.msg);
    }
  });

  // 回车登录
  modal.querySelector('#auth-password').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') modal.querySelector('#auth-login-btn').click();
  });

  // 注册
  modal.querySelector('#auth-register-btn').addEventListener('click', async () => {
    if (pending) return;
    const username = modal.querySelector('#reg-username').value.trim();
    const password = modal.querySelector('#reg-password').value;
    const password2 = modal.querySelector('#reg-password2').value;

    if (!username) {
      showMsg('请填写姓名');
      return;
    }
    if (!password) {
      showMsg('请设置密码');
      return;
    }
    if (password !== password2) {
      showMsg('两次密码输入不一致');
      return;
    }
    if (password.length < 4) {
      showMsg('密码长度至少4位');
      return;
    }

    setLoading(true);
    const result = await registerUser(username, password);
    setLoading(false);

    if (result.ok) {
      showMsg(result.msg + '，请登录', false);
      registerForm.style.display = 'none';
      loginForm.style.display = 'block';
      modal.querySelector('#auth-username').value = username;
      modal.querySelector('#auth-password').value = '';
    } else {
      showMsg(result.msg);
    }
  });

  return modal;
}

// ---- 检查并启动认证 ----
function checkAuth() {
  if (!isLoggedIn()) {
    renderAuthModal();
    return false;
  }
  return true;
}

// ---- 在页面上添加登出按钮 ----
function addLogoutButton() {
  const btn = document.createElement('button');
  btn.id = 'logout-btn';
  btn.textContent = '退出 ' + (currentUser() || '');
  btn.style.cssText = `
    position: fixed; top: 12px; right: 16px; z-index: 9998;
    padding: 6px 16px; border: 1px solid rgba(255,255,255,0.15);
    border-radius: 20px; background: rgba(0,0,0,0.35);
    color: #8899aa; font-size: 13px; cursor: pointer;
    backdrop-filter: blur(4px); transition: all 0.2s;
    font-family: inherit;
  `;
  btn.addEventListener('mouseenter', () => {
    btn.style.background = 'rgba(255,60,60,0.2)';
    btn.style.color = '#ff6b6b';
  });
  btn.addEventListener('mouseleave', () => {
    btn.style.background = 'rgba(0,0,0,0.35)';
    btn.style.color = '#8899aa';
  });
  btn.addEventListener('click', () => {
    logout();
    location.reload();
  });
  document.body.appendChild(btn);
}

export { checkAuth, addLogoutButton, currentUser, logout };
