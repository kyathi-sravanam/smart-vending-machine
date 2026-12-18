// Shared page frame: header + navigation. Each page calls layout.init('<key>').
const layout = {
  // `roles` limits an item to those roles; items without it are shown to everyone.
  NAV: [
    { key: 'route',     href: '/pages/operator.html',  en: 'My Route',  ja: '本日の巡回', roles: ['OPERATOR'] },
    { key: 'home',      href: '/index.html',           en: 'Dashboard', ja: 'ダッシュボード' },
    { key: 'visits',    href: '/pages/visits.html',    en: 'Visits',    ja: '巡回管理', roles: ['ADMIN'] },
    { key: 'analytics', href: '/pages/analytics.html', en: 'Analytics', ja: '売上分析' },
    { key: 'forecast',  href: '/pages/forecast.html',  en: 'Forecast',  ja: '需要予測' },
    { key: 'sales',     href: '/pages/sales.html',     en: 'Sales',     ja: '販売履歴' },
    { key: 'inventory', href: '/pages/inventory.html', en: 'Inventory', ja: '在庫' },
    { key: 'reports',   href: '/pages/reports.html',   en: 'Reports',   ja: 'レポート', roles: ['ADMIN'] },
    { key: 'machines',  href: '/pages/machines.html',  en: 'Machines',  ja: '自販機' },
    { key: 'products',  href: '/pages/products.html',  en: 'Products',  ja: '商品' },
    { key: 'pricing',   href: '/pages/pricing.html',   en: 'Pricing',   ja: '価格管理', roles: ['ADMIN'] },
    { key: 'locations', href: '/pages/locations.html', en: 'Locations', ja: '設置場所' },
  ],

  // Returns the logged-in user, or null (and redirects) if not allowed.
  init(activeKey, roles) {
    const user = auth.requireAuth(roles);
    if (!user) return null;

    // Static markup only (no user data), so innerHTML is safe here.
    const header = document.createElement('header');
    header.className = 'topbar';
    header.innerHTML = `
      <strong>Smart Vending <span class="jp">スマート自販機管理</span></strong>
      <div class="topbar-user">
        <span class="user-info"></span>
        <button type="button" class="btn btn-light logout">Log out <span class="jp">ログアウト</span></button>
      </div>`;
    header.querySelector('.user-info').textContent = `${user.name} (${user.role})`;
    header.querySelector('.logout').addEventListener('click', auth.logout);

    const nav = document.createElement('nav');
    nav.className = 'mainnav';
    for (const item of layout.NAV.filter((i) => !i.roles || i.roles.includes(user.role))) {
      const link = document.createElement('a');
      link.href = item.href;
      link.textContent = item.en;
      const ja = document.createElement('span');
      ja.className = 'jp';
      ja.textContent = item.ja;
      link.append(ja);
      if (item.key === activeKey) link.classList.add('active');
      nav.append(link);
    }

    document.body.prepend(header, nav);
    // CSS shows .admin-only elements only when body has this class.
    if (user.role === 'ADMIN') document.body.classList.add('is-admin');
    return user;
  },
};
