/**
 * 封面导航逻辑
 *
 * 管理封面 → 子应用切换、iframe 加载、浏览器历史、导航条。
 */

// 子应用注册表：由 index.html 中的 data-* 属性填充
const APP_PATHS = {};

let currentAppUrl = null;

export function registerApp(url, info) {
  APP_PATHS[url] = info;
}

export function getRegisteredApps() {
  return APP_PATHS;
}

export function navigateTo(url, options = {}) {
  const {
    cover,
    container,
    frame,
    navbar,
    navbarTitle,
    loading,
    onCoverHide,
  } = options;

  if (url === currentAppUrl) return;
  currentAppUrl = url;

  const info = APP_PATHS[url] || { title: '应用', icon: '' };

  cover.classList.add('hidden');
  if (onCoverHide) onCoverHide();
  loading.classList.add('active');
  container.classList.add('active');
  navbar.classList.add('show');
  navbarTitle.textContent = `${info.icon} ${info.title}`;

  window.history.pushState({ app: url, title: info.title }, '', '?app=' + encodeURIComponent(url));

  frame.onload = () => { loading.classList.remove('active'); };
  frame.src = url;
}

export function goBackToCover(options = {}) {
  const { frame, container, navbar, cover } = options;
  frame.src = 'about:blank';
  container.classList.remove('active');
  navbar.classList.remove('show');
  cover.classList.remove('hidden');
  currentAppUrl = null;
  window.history.pushState({ cover: true }, '', '/');
}

export function handlePopState(e, options = {}) {
  const { cover, container, frame, navbar, navbarTitle, loading } = options;

  if (e.state && e.state.app) {
    const url = e.state.app;
    currentAppUrl = url;
    const info = APP_PATHS[url] || { title: '应用', icon: '' };

    cover.classList.add('hidden');
    loading.classList.add('active');
    container.classList.add('active');
    navbar.classList.add('show');
    navbarTitle.textContent = `${info.icon} ${info.title}`;

    frame.onload = () => { loading.classList.remove('active'); };
    frame.src = url;
  } else {
    frame.src = 'about:blank';
    container.classList.remove('active');
    navbar.classList.remove('show');
    cover.classList.remove('hidden');
    currentAppUrl = null;
  }
}

export function handleInitialUrl(options = {}) {
  const params = new URLSearchParams(window.location.search);
  const appParam = params.get('app');
  if (appParam) {
    navigateTo(appParam, options);
  }
}
