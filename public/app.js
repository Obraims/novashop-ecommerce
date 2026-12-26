/* NovaShop storefront — vanilla JavaScript, no build step. */
(() => {
  'use strict';

  const STORAGE = { token: 'novashop_token', user: 'novashop_user', cart: 'novashop_cart' };

  const $ = (id) => document.getElementById(id);

  const els = {
    accountBtn: $('accountBtn'),
    signOutBtn: $('signOutBtn'),
    cartBtn: $('cartBtn'),
    cartCount: $('cartCount'),
    productGrid: $('productGrid'),
    resultCount: $('resultCount'),
    emptyState: $('emptyState'),
    resetFiltersBtn: $('resetFiltersBtn'),
    categoryChips: $('categoryChips'),
    searchInput: $('searchInput'),
    sortSelect: $('sortSelect'),
    liveBadge: $('liveBadge'),
    liveText: $('liveText'),
    overlay: $('overlay'),
    cartDrawer: $('cartDrawer'),
    cartItems: $('cartItems'),
    cartEmpty: $('cartEmpty'),
    cartFoot: $('cartFoot'),
    shipProgress: $('shipProgress'),
    shipMessage: $('shipMessage'),
    shipBar: $('shipBar'),
    cartSubtotal: $('cartSubtotal'),
    cartShipping: $('cartShipping'),
    cartTotal: $('cartTotal'),
    checkoutBtn: $('checkoutBtn'),
    authModal: $('authModal'),
    authForm: $('authForm'),
    authTitle: $('authTitle'),
    authSubtitle: $('authSubtitle'),
    authError: $('authError'),
    authSubmit: $('authSubmit'),
    loginTab: $('loginTab'),
    registerTab: $('registerTab'),
    nameField: $('nameField'),
    nameInput: $('nameInput'),
    emailInput: $('emailInput'),
    passwordInput: $('passwordInput'),
    productModal: $('productModal'),
    productModalBody: $('productModalBody'),
    ordersModal: $('ordersModal'),
    ordersList: $('ordersList'),
    toast: $('toast'),
  };

  const state = {
    token: localStorage.getItem(STORAGE.token) || '',
    user: readJSON(localStorage.getItem(STORAGE.user)),
    catalog: new Map(),
    products: [],
    categories: [],
    shipping: { flat: 5.99, freeOver: 75 },
    cart: loadCart(),
    filter: { q: '', category: 'all', sort: 'featured' },
    authMode: 'login',
    authReason: '',
    orders: [],
  };

  // ---------- Helpers ----------
  function readJSON(raw) {
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function loadCart() {
    const raw = readJSON(localStorage.getItem(STORAGE.cart));
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item) => item && typeof item.productId === 'string' && Number.isInteger(item.qty) && item.qty > 0 && item.qty <= 99
    );
  }

  function saveCart() {
    localStorage.setItem(STORAGE.cart, JSON.stringify(state.cart));
  }

  function money(value) {
    return `$${Number(value || 0).toFixed(2)}`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function cap(value) {
    return String(value).charAt(0).toUpperCase() + String(value).slice(1);
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · ${date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  }

  let toastTimer;
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2800);
  }

  // ---------- Overlays ----------
  const panels = () => [els.cartDrawer, els.authModal, els.productModal, els.ordersModal];

  function openPanel(panel) {
    panels().forEach((p) => p.classList.toggle('hidden', p !== panel));
    els.overlay.classList.remove('hidden');
    document.body.classList.add('no-scroll');
    const target = panel.querySelector('input, select, button:not([data-close])');
    if (target) setTimeout(() => target.focus({ preventScroll: true }), 30);
  }

  function closeOverlays() {
    panels().forEach((p) => p.classList.add('hidden'));
    els.overlay.classList.add('hidden');
    document.body.classList.remove('no-scroll');
  }

  // ---------- Catalog ----------
  async function loadProducts({ silent = false } = {}) {
    const params = new URLSearchParams();
    if (state.filter.category !== 'all') params.set('category', state.filter.category);
    if (state.filter.q.trim()) params.set('q', state.filter.q.trim());
    if (state.filter.sort !== 'featured') params.set('sort', state.filter.sort);

    try {
      const res = await fetch(`/api/products?${params.toString()}`);
      if (!res.ok) throw new Error('Could not load products');
      const data = await res.json();
      state.products = Array.isArray(data.products) ? data.products : [];
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      if (data.shipping) state.shipping = data.shipping;
      state.products.forEach((product) => state.catalog.set(product.id, product));
      if (!silent) renderChips();
      renderProducts(data.total);
      renderCart();
    } catch (err) {
      if (!silent) showToast(err.message || 'Could not load products');
    }
  }

  function renderChips() {
    const categories = ['all', ...state.categories];
    els.categoryChips.innerHTML = categories
      .map((category) => {
        const active = state.filter.category === category;
        return `<button type="button" class="chip ${active ? 'active' : ''}" data-category="${escapeHtml(category)}" aria-pressed="${active}">${category === 'all' ? 'All products' : escapeHtml(cap(category))}</button>`;
      })
      .join('');
  }

  function renderProducts(total) {
    const count = typeof total === 'number' && state.products.length > 0 ? total : state.products.length;
    els.resultCount.textContent = count === 1 ? '1 product' : `${count} products`;
    els.emptyState.classList.toggle('hidden', state.products.length > 0);
    els.productGrid.classList.toggle('hidden', state.products.length === 0);
    els.productGrid.innerHTML = state.products.map(productCardHtml).join('');
  }

  function productCardHtml(p) {
    const out = p.stock <= 0;
    const low = !out && p.stock <= 5;
    const stockText = out ? 'Sold out' : low ? `Only ${p.stock} left` : `In stock (${p.stock})`;
    return `<article class="product-card ${out ? 'is-out' : ''}">
      <button class="card-media" type="button" data-open-product="${escapeHtml(p.id)}" aria-label="View ${escapeHtml(p.name)}">
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.onerror=null;this.src='/images/placeholder.svg'" />
        ${p.badge ? `<span class="badge">${escapeHtml(p.badge)}</span>` : ''}
      </button>
      <div class="card-body">
        <span class="card-cat">${escapeHtml(p.category)}</span>
        <h3 class="card-name"><button type="button" data-open-product="${escapeHtml(p.id)}">${escapeHtml(p.name)}</button></h3>
        <div class="rating"><span class="star" aria-hidden="true">★</span> ${Number(p.rating).toFixed(1)} <span class="muted">(${escapeHtml(p.reviewCount)})</span></div>
        <div class="card-foot">
          <div class="price">
            ${p.compareAtPrice ? `<span class="compare">${money(p.compareAtPrice)}</span>` : ''}
            <span class="now">${money(p.price)}</span>
          </div>
          <button type="button" class="add-btn" data-add="${escapeHtml(p.id)}" ${out ? 'disabled' : ''}>${out ? 'Sold out' : 'Add'}</button>
        </div>
        <span class="stock ${low || out ? 'low' : ''}">${stockText}</span>
      </div>
    </article>`;
  }

  function openProduct(id) {
    const p = state.catalog.get(id);
    if (!p) return;

    els.productModalBody.innerHTML = `
      <div class="pm-grid">
        <div class="pm-media">
          <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" onerror="this.onerror=null;this.src='/images/placeholder.svg'" />
        </div>
        <div class="pm-info">
          <span class="card-cat">${escapeHtml(p.category)}</span>
          <h2 id="pmName">${escapeHtml(p.name)}</h2>
          <div class="rating"><span class="star" aria-hidden="true">★</span> ${Number(p.rating).toFixed(1)} <span class="muted">· ${escapeHtml(p.reviewCount)} reviews</span></div>
          <p class="pm-desc">${escapeHtml(p.description)}</p>
          <div class="pm-price">
            ${p.compareAtPrice ? `<span class="compare">${money(p.compareAtPrice)}</span>` : ''}
            <span class="now">${money(p.price)}</span>
          </div>
          <p class="stock ${p.stock <= 5 ? 'low' : ''}">${p.stock <= 0 ? 'Sold out' : p.stock <= 5 ? `Only ${p.stock} left` : `${p.stock} in stock`}</p>
          <div class="pm-actions">
            <div class="qty-picker" role="group" aria-label="Quantity">
              <button type="button" data-pm-dec aria-label="Decrease quantity">−</button>
              <span id="pmQty">1</span>
              <button type="button" data-pm-inc aria-label="Increase quantity">+</button>
            </div>
            <button type="button" class="btn primary" id="pmAdd" ${p.stock <= 0 ? 'disabled' : ''}>${p.stock <= 0 ? 'Sold out' : 'Add to cart'}</button>
          </div>
          <ul class="pm-perks">
            <li>Free shipping over ${money(state.shipping.freeOver)}</li>
            <li>30-day returns</li>
            <li>Live stock updates</li>
          </ul>
        </div>
      </div>`;

    const max = Math.min(99, Math.max(0, p.stock));
    let qty = 1;
    const qtyEl = $('pmQty');
    els.productModalBody.querySelector('[data-pm-dec]').addEventListener('click', () => {
      qty = Math.max(1, qty - 1);
      qtyEl.textContent = String(qty);
    });
    els.productModalBody.querySelector('[data-pm-inc]').addEventListener('click', () => {
      qty = Math.min(max || 1, qty + 1);
      qtyEl.textContent = String(qty);
    });
    $('pmAdd').addEventListener('click', () => {
      if (p.stock <= 0) return;
      const added = addToCart(p.id, qty, { silent: true });
      if (!added) return;
      closeOverlays();
      openCart();
    });

    openPanel(els.productModal);
  }

  // ---------- Cart ----------
  function cartQty() {
    return state.cart.reduce((sum, item) => sum + item.qty, 0);
  }

  function cartLines() {
    return state.cart
      .map((item) => {
        const product = state.catalog.get(item.productId);
        return product ? { ...item, product, lineTotal: product.price * item.qty } : null;
      })
      .filter(Boolean);
  }

  function cartTotals(lines) {
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100;
    const shipping = lines.length === 0 ? 0 : subtotal >= state.shipping.freeOver ? 0 : state.shipping.flat;
    return { subtotal, shipping, total: Math.round((subtotal + shipping) * 100) / 100 };
  }

  function addToCart(productId, qty = 1, { silent = false } = {}) {
    const product = state.catalog.get(productId);
    if (!product) return false;
    if (product.stock <= 0) {
      showToast(`${product.name} is sold out`);
      return false;
    }
    const existing = state.cart.find((item) => item.productId === productId);
    const current = existing ? existing.qty : 0;
    const max = Math.min(99, product.stock);
    if (current >= max) {
      showToast(`Only ${product.stock} of ${product.name} available`);
      return false;
    }
    const next = Math.min(max, current + qty);
    if (existing) existing.qty = next;
    else state.cart.push({ productId, qty: next });
    saveCart();
    renderCart();
    if (!silent) showToast(`${product.name} added to cart`);
    return true;
  }

  function changeCartQty(productId, delta) {
    const item = state.cart.find((entry) => entry.productId === productId);
    if (!item) return;
    const product = state.catalog.get(productId);
    if (delta > 0) {
      const max = Math.min(99, product ? product.stock : 99);
      if (item.qty >= max) {
        showToast(product ? `Only ${product.stock} of ${product.name} available` : 'Quantity limit reached');
        return;
      }
      item.qty += 1;
    } else {
      item.qty -= 1;
    }
    if (item.qty <= 0) state.cart = state.cart.filter((entry) => entry.productId !== productId);
    saveCart();
    renderCart();
  }

  function removeFromCart(productId) {
    state.cart = state.cart.filter((entry) => entry.productId !== productId);
    saveCart();
    renderCart();
  }

  function renderCart() {
    const lines = cartLines();
    const count = cartQty();
    els.cartCount.textContent = String(count);

    els.cartItems.innerHTML = lines
      .map(
        ({ product: p, qty, lineTotal }) => `<div class="cart-item">
          <img src="${escapeHtml(p.image)}" alt="" onerror="this.onerror=null;this.src='/images/placeholder.svg'" />
          <div class="ci-info">
            <strong>${escapeHtml(p.name)}</strong>
            <span class="muted">${money(p.price)} each</span>
            <div class="qty-picker small" role="group" aria-label="Quantity for ${escapeHtml(p.name)}">
              <button type="button" data-cart-dec="${escapeHtml(p.id)}" aria-label="Decrease quantity">−</button>
              <span>${qty}</span>
              <button type="button" data-cart-inc="${escapeHtml(p.id)}" aria-label="Increase quantity">+</button>
            </div>
          </div>
          <div class="ci-right">
            <strong>${money(lineTotal)}</strong>
            <button type="button" class="link-btn" data-cart-remove="${escapeHtml(p.id)}">Remove</button>
          </div>
        </div>`
      )
      .join('');

    const totals = cartTotals(lines);
    els.cartSubtotal.textContent = money(totals.subtotal);
    els.cartShipping.textContent = lines.length === 0 ? '—' : totals.shipping === 0 ? 'Free' : money(totals.shipping);
    els.cartTotal.textContent = money(totals.total);
    els.checkoutBtn.textContent = state.token ? 'Checkout' : 'Sign in to checkout';
    els.checkoutBtn.disabled = lines.length === 0;
    els.cartEmpty.classList.toggle('hidden', lines.length > 0);
    els.cartFoot.classList.toggle('hidden', lines.length === 0);
    els.cartItems.classList.toggle('hidden', lines.length === 0);

    if (lines.length === 0) {
      els.shipProgress.classList.add('hidden');
    } else {
      els.shipProgress.classList.remove('hidden');
      const remaining = Math.max(0, state.shipping.freeOver - totals.subtotal);
      els.shipMessage.innerHTML =
        remaining > 0
          ? `Add <strong>${money(remaining)}</strong> more for free shipping`
          : 'You unlocked <strong>free shipping</strong> 🎉';
      els.shipBar.style.width = `${Math.min(100, (totals.subtotal / state.shipping.freeOver) * 100)}%`;
    }
  }

  function openCart() {
    renderCart();
    openPanel(els.cartDrawer);
  }

  async function checkout() {
    const lines = cartLines();
    if (lines.length === 0) return;

    if (!state.token) {
      openAuth('login', 'Sign in to place your order.', 'checkout');
      return;
    }

    els.checkoutBtn.disabled = true;
    els.checkoutBtn.textContent = 'Placing order…';
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
        body: JSON.stringify({ items: lines.map((line) => ({ productId: line.productId, qty: line.qty })) }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        clearSession();
        openAuth('login', 'Your session expired. Sign in again to check out.', 'checkout');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not place the order');

      state.cart = [];
      saveCart();
      renderCart();
      closeOverlays();
      showToast(`Order ${data.order.id} confirmed · ${money(data.order.total)}`);
      await loadProducts({ silent: true });
      await loadOrders();
      openOrders();
    } catch (err) {
      showToast(err.message || 'Could not place the order');
      await loadProducts({ silent: true });
    } finally {
      els.checkoutBtn.disabled = cartLines().length === 0;
      els.checkoutBtn.textContent = state.token ? 'Checkout' : 'Sign in to checkout';
    }
  }

  // ---------- Auth ----------
  function openAuth(mode = 'login', message = '', reason = '') {
    state.authReason = reason;
    switchAuthTab(mode);
    els.authError.textContent = message;
    els.authError.classList.toggle('info', Boolean(message));
    openPanel(els.authModal);
  }

  function switchAuthTab(mode) {
    state.authMode = mode;
    const isRegister = mode === 'register';
    els.loginTab.classList.toggle('active', !isRegister);
    els.registerTab.classList.toggle('active', isRegister);
    els.loginTab.setAttribute('aria-selected', String(!isRegister));
    els.registerTab.setAttribute('aria-selected', String(isRegister));
    els.nameField.classList.toggle('hidden', !isRegister);
    els.authTitle.textContent = isRegister ? 'Create your account' : 'Welcome back';
    els.authSubtitle.textContent = isRegister
      ? 'One account for checkout, order history and faster repeat orders.'
      : 'Sign in to check out and see your orders.';
    els.authSubmit.textContent = isRegister ? 'Create account' : 'Sign in';
    els.passwordInput.setAttribute('autocomplete', isRegister ? 'new-password' : 'current-password');
    els.authError.textContent = '';
    els.authError.classList.remove('info');
  }

  async function submitAuth(event) {
    event.preventDefault();
    const isRegister = state.authMode === 'register';
    const payload = {
      email: els.emailInput.value.trim(),
      password: els.passwordInput.value,
    };
    if (isRegister) payload.name = els.nameInput.value.trim();
    els.authError.classList.remove('info');

    if (!payload.email || !payload.password) {
      els.authError.textContent = 'Enter your email and password.';
      return;
    }
    if (isRegister && payload.password.length < 6) {
      els.authError.textContent = 'Password must be at least 6 characters.';
      return;
    }

    els.authSubmit.disabled = true;
    try {
      const res = await fetch(`/api/auth/${isRegister ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');

      state.token = data.token;
      state.user = data.user;
      localStorage.setItem(STORAGE.token, data.token);
      localStorage.setItem(STORAGE.user, JSON.stringify(data.user));
      els.authForm.reset();
      closeOverlays();
      updateAuthUI();
      renderCart();
      showToast(isRegister ? `Welcome to NovaShop, ${data.user.name}!` : `Welcome back, ${data.user.name}!`);

      const resumeCheckout = state.authReason === 'checkout';
      state.authReason = '';
      await loadOrders();
      if (resumeCheckout && state.cart.length > 0) openCart();
    } catch (err) {
      els.authError.textContent = err.message || 'Authentication failed';
    } finally {
      els.authSubmit.disabled = false;
    }
  }

  function updateAuthUI() {
    const loggedIn = Boolean(state.token && state.user);
    if (loggedIn) {
      const first = String(state.user.name || 'there').split(' ')[0];
      els.accountBtn.textContent = `Hi, ${first}`;
      els.accountBtn.title = 'View your orders';
    } else {
      els.accountBtn.textContent = 'Sign in';
      els.accountBtn.title = 'Sign in or create an account';
    }
    els.signOutBtn.classList.toggle('hidden', !loggedIn);
  }

  function clearSession() {
    state.token = '';
    state.user = null;
    state.orders = [];
    localStorage.removeItem(STORAGE.token);
    localStorage.removeItem(STORAGE.user);
    updateAuthUI();
    renderCart();
  }

  function signOut() {
    clearSession();
    closeOverlays();
    showToast('You have been signed out');
  }

  async function refreshSession() {
    try {
      const res = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${state.token}` } });
      if (res.status === 401) {
        clearSession();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      state.user = data.user;
      localStorage.setItem(STORAGE.user, JSON.stringify(data.user));
      updateAuthUI();
      await loadOrders();
    } catch {
      /* offline — keep the cached session */
    }
  }

  // ---------- Orders ----------
  async function loadOrders() {
    if (!state.token) return;
    try {
      const res = await fetch('/api/orders', { headers: { Authorization: `Bearer ${state.token}` } });
      if (res.status === 401) {
        clearSession();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      state.orders = Array.isArray(data.orders) ? data.orders : [];
    } catch {
      /* keep previous orders */
    }
  }

  async function openOrders() {
    if (!state.token) {
      openAuth('login');
      return;
    }
    openPanel(els.ordersModal);
    els.ordersList.innerHTML = '<p class="muted">Loading your orders…</p>';
    await loadOrders();
    renderOrders();
  }

  function renderOrders() {
    if (state.orders.length === 0) {
      els.ordersList.innerHTML = `<div class="orders-empty">
        <div class="orders-empty-icon" aria-hidden="true">📦</div>
        <h3>No orders yet</h3>
        <p class="muted">When you place an order, it will appear here with its items and total.</p>
        <button type="button" class="btn primary" data-close>Start shopping</button>
      </div>`;
      return;
    }

    els.ordersList.innerHTML = state.orders
      .map(
        (order) => `<article class="order-card">
          <header class="order-head">
            <div>
              <strong>${escapeHtml(order.id)}</strong>
              <span class="muted">${escapeHtml(formatDate(order.createdAt))}</span>
            </div>
            <span class="pill">${escapeHtml(order.status)}</span>
          </header>
          <ul class="order-items">
            ${(order.items || [])
              .map(
                (item) => `<li>
                  <img src="${escapeHtml(item.image || '/images/placeholder.svg')}" alt="" onerror="this.onerror=null;this.src='/images/placeholder.svg'" />
                  <div>
                    <strong>${escapeHtml(item.name)}</strong>
                    <span class="muted">Qty ${escapeHtml(item.qty)} × ${money(item.price)}</span>
                  </div>
                  <span>${money(item.price * item.qty)}</span>
                </li>`
              )
              .join('')}
          </ul>
          <footer class="order-foot">
            <span class="muted">Subtotal ${money(order.subtotal ?? order.total)} · Shipping ${order.shipping ? money(order.shipping) : 'Free'}</span>
            <strong>${money(order.total)}</strong>
          </footer>
        </article>`
      )
      .join('');
  }

  // ---------- Real-time stock updates ----------
  function setLive(isLive) {
    els.liveBadge.classList.toggle('is-live', isLive);
    els.liveText.textContent = isLive ? 'Live stock updates' : 'Syncing stock';
  }

  function applyStockUpdates(updates) {
    let changed = false;
    for (const update of updates) {
      const product = state.catalog.get(update.id);
      if (product && Number.isFinite(update.stock) && product.stock !== update.stock) {
        product.stock = update.stock;
        changed = true;
      }
    }
    if (!changed) return;

    renderProducts();
    let clamped = false;
    for (const item of state.cart) {
      const product = state.catalog.get(item.productId);
      if (product && product.stock > 0 && item.qty > product.stock) {
        item.qty = product.stock;
        clamped = true;
      } else if (product && product.stock <= 0) {
        item.qty = 1;
        clamped = true;
      }
    }
    if (clamped) saveCart();
    renderCart();
  }

  function connectLive() {
    if (!('EventSource' in window)) {
      setLive(false);
      return;
    }
    try {
      const source = new EventSource('/api/events');
      source.addEventListener('connected', () => setLive(true));
      source.addEventListener('stock:updated', (event) => {
        try {
          const data = JSON.parse(event.data);
          applyStockUpdates(Array.isArray(data.products) ? data.products : []);
        } catch {
          /* ignore malformed frames */
        }
      });
      source.onerror = () => setLive(false);
    } catch {
      setLive(false);
    }
  }

  // ---------- Filters ----------
  function setCategory(category) {
    state.filter.category = category;
    renderChips();
    loadProducts();
  }

  let searchTimer;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filter.q = els.searchInput.value;
      loadProducts();
    }, 220);
  }

  function resetFilters() {
    state.filter = { q: '', category: 'all', sort: 'featured' };
    els.searchInput.value = '';
    els.sortSelect.value = 'featured';
    renderChips();
    loadProducts();
  }

  // ---------- Events ----------
  function bindEvents() {
    els.cartBtn.addEventListener('click', openCart);
    els.checkoutBtn.addEventListener('click', checkout);
    els.signOutBtn.addEventListener('click', signOut);
    els.accountBtn.addEventListener('click', () => {
      if (state.token && state.user) openOrders();
      else openAuth('login');
    });

    els.overlay.addEventListener('click', closeOverlays);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !els.overlay.classList.contains('hidden')) closeOverlays();
    });

    document.addEventListener('click', (event) => {
      const closer = event.target.closest('[data-close]');
      if (closer) {
        closeOverlays();
        return;
      }

      const addBtn = event.target.closest('[data-add]');
      if (addBtn) {
        addToCart(addBtn.dataset.add, 1);
        return;
      }

      const openBtn = event.target.closest('[data-open-product]');
      if (openBtn) {
        openProduct(openBtn.dataset.openProduct);
        return;
      }

      const chip = event.target.closest('[data-category]');
      if (chip) {
        setCategory(chip.dataset.category);
        return;
      }

      const categoryLink = event.target.closest('[data-category-link]');
      if (categoryLink) {
        setCategory(categoryLink.dataset.categoryLink);
        return;
      }

      const cartInc = event.target.closest('[data-cart-inc]');
      if (cartInc) {
        changeCartQty(cartInc.dataset.cartInc, 1);
        return;
      }

      const cartDec = event.target.closest('[data-cart-dec]');
      if (cartDec) {
        changeCartQty(cartDec.dataset.cartDec, -1);
        return;
      }

      const cartRemove = event.target.closest('[data-cart-remove]');
      if (cartRemove) {
        removeFromCart(cartRemove.dataset.cartRemove);
        return;
      }

      const authTab = event.target.closest('[data-auth-tab]');
      if (authTab) {
        switchAuthTab(authTab.dataset.authTab);
      }
    });

    els.authForm.addEventListener('submit', submitAuth);
    els.searchInput.addEventListener('input', onSearchInput);
    els.sortSelect.addEventListener('change', () => {
      state.filter.sort = els.sortSelect.value;
      loadProducts();
    });
    els.resetFiltersBtn.addEventListener('click', resetFilters);
  }

  // ---------- Boot ----------
  async function init() {
    bindEvents();
    updateAuthUI();
    renderCart();
    await loadProducts();
    if (state.token) await refreshSession();
    connectLive();
    setInterval(() => {
      if (document.visibilityState === 'visible') loadProducts({ silent: true });
    }, 30000);
  }

  init();
})();
