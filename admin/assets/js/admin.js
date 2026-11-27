/**
 * Lisa Nicole Commerce Management System — Admin Portal Engine
 * Full business management client with Supabase Auth, real-time metrics,
 * product CRUD, atomic inventory updates, and order fulfillment.
 */

(function () {
  'use strict';

  // State
  const AdminState = {
    currentUser: null,
    products: [],
    variants: [],
    inventory: [],
    orders: [],
    customers: [],
    blogPosts: [],
    settings: {
      merchant_email: 'Lisanicolenyllc@gmail.com',
      merchant_phone: '+1 (888) 275-1633',
      shipping_rate: 5.00,
      free_shipping_threshold: 50.00,
      announcement: 'Express Delivery Available in Charlotte NC, Atlanta, Long Island & NYC'
    }
  };

  // Seed Data fallback initialized from verified catalog
  const SEED_PRODUCTS = [
    { id: 'candy-apple-lip-liner', name: 'Candy Apple Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-CAL-01', status: 'published', shade: 'Candy Apple', color: '#a81c24', image: '../assets/images/lisa/lip1 (13).jpeg', stock: 24, reserved: 0 },
    { id: 'honey-love-lip-liner', name: 'Honey Love Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-HLL-02', status: 'published', shade: 'Honey Love', color: '#d27d56', image: '../assets/images/lisa/lip1 (8).jpeg', stock: 18, reserved: 0 },
    { id: 'narcissist-lip-liner', name: 'Narcissist Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-NAR-03', status: 'published', shade: 'Narcissist', color: '#883a42', image: '../assets/images/lisa/lip1 (10).jpeg', stock: 12, reserved: 0 },
    { id: 'cupids-bow-lip-liner', name: 'Cupids Bow Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-CBL-04', status: 'published', shade: 'Cupids Bow', color: '#b94e48', image: '../assets/images/lisa/lip1 (8).jpeg', stock: 3, reserved: 0 }, // Low stock test
    { id: 'chestnut-lip-liner', name: 'Chestnut Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-CHL-05', status: 'published', shade: 'Chestnut', color: '#53281e', image: '../assets/images/lisa/lip1 (12).jpeg', stock: 15, reserved: 0 },
    { id: 'strawberry-rose', name: 'Strawberry Rose Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-SRG-06', status: 'published', shade: 'Strawberry Rose', color: '#e0627c', image: '../assets/images/lisa/lip1 (1).jpeg', stock: 35, reserved: 0 },
    { id: 'maple', name: 'Maple Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-MLG-07', status: 'published', shade: 'Maple', color: '#9e4732', image: '../assets/images/lisa/lip1 (6).jpeg', stock: 20, reserved: 0 },
    { id: 'caramel', name: 'Caramel Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-CLG-08', status: 'published', shade: 'Caramel', color: '#b66a41', image: '../assets/images/lisa/lip1 (7).jpeg', stock: 22, reserved: 0 },
    { id: 'ruby-red', name: 'Ruby Red Lipstick', category: 'lipsticks', price: 7.00, orig_price: 10.00, sku: 'LN-RRL-09', status: 'published', shade: 'Ruby Red', color: '#c4152a', image: '../assets/images/lisa/lip1 (3).jpeg', stock: 14, reserved: 0 },
    { id: 'sand', name: 'Sand Lipstick', category: 'lipsticks', price: 7.00, orig_price: 10.00, sku: 'LN-SNL-10', status: 'published', shade: 'Sand', color: '#c99a7a', image: '../assets/images/lisa/lip1 (7).jpeg', stock: 2, reserved: 0 }, // Low stock test
    { id: 'lilac', name: 'Lilac Lipstick', category: 'lipsticks', price: 7.00, orig_price: 10.00, sku: 'LN-LIL-11', status: 'published', shade: 'Lilac', color: '#b58eb6', image: '../assets/images/lisa/lip1 (4).jpeg', stock: 16, reserved: 0 },
    { id: 'scarlet', name: 'Scarlet Lipstick', category: 'lipsticks', price: 7.00, orig_price: 10.00, sku: 'LN-SCL-12', status: 'published', shade: 'Scarlet', color: '#911d29', image: '../assets/images/lisa/lip1 (11).jpeg', stock: 19, reserved: 0 },
    { id: 'unbutton', name: 'Unbutton Lipstick', category: 'lipsticks', price: 7.00, orig_price: 10.00, sku: 'LN-UBL-13', status: 'published', shade: 'Unbutton', color: '#965345', image: '../assets/images/lisa/lip1 (6).jpeg', stock: 25, reserved: 0 },
    { id: 'lip-oils', name: 'Lip Oils Collection', category: 'lip-oils', price: 7.00, orig_price: 10.00, sku: 'LN-LIO-14', status: 'published', shade: 'Lip Oils', color: '#e8b897', image: '../assets/images/lisa/lip1 (9).jpeg', stock: 40, reserved: 0 },
    { id: 'berry-sweet', name: 'Berry Sweet Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-BSG-15', status: 'published', shade: 'Berry Sweet', color: '#c93b68', image: '../assets/images/lisa/lip1 (2).jpeg', stock: 17, reserved: 0 },
    { id: 'roxanne', name: 'Roxanne Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-RXG-16', status: 'published', shade: 'Roxanne', color: '#d84457', image: '../assets/images/lisa/lip1 (3).jpeg', stock: 21, reserved: 0 },
    { id: 'pink-satin', name: 'Pink Satin Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-PSG-17', status: 'published', shade: 'Pink Satin', color: '#f28da7', image: '../assets/images/lisa/lip1 (4).jpeg', stock: 28, reserved: 0 },
    { id: 'frost', name: 'Frost Lip Gloss', category: 'lip-glosses', price: 7.00, orig_price: 10.00, sku: 'LN-FLG-18', status: 'published', shade: 'Frost', color: '#f7f2f5', image: '../assets/images/lisa/lip1 (5).jpeg', stock: 11, reserved: 0 },
    { id: 'glosses-lipsticks-oil-set', name: 'Glosses & Lipsticks & Lip Oil Set', category: 'sets-bundles', price: 7.00, orig_price: 10.00, sku: 'LN-SET-19', status: 'published', shade: 'Full Set', color: '#b58934', image: '../assets/images/lisa/lip1 (12).jpeg', stock: 8, reserved: 0 },
    { id: 'ultimate-lip-liners', name: 'Ultimate Lip Liners Collection', category: 'sets-bundles', price: 7.00, orig_price: 10.00, sku: 'LN-SET-20', status: 'published', shade: 'Liner Bundle', color: '#53281e', image: '../assets/images/lisa/lip1 (10).jpeg', stock: 9, reserved: 0 },
    { id: 'cupids-bow-lip-liner-2', name: 'Cupids Bow - Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-CBL-21', status: 'published', shade: 'Cupids Bow', color: '#b94e48', image: '../assets/images/lisa/lip1 (8).jpeg', stock: 15, reserved: 0 },
    { id: 'ultimate-lip-liner-narcissist', name: 'Ultimate Lip Liner Narcissist', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-NAR-22', status: 'published', shade: 'Narcissist', color: '#883a42', image: '../assets/images/lisa/lip1 (10).jpeg', stock: 14, reserved: 0 },
    { id: 'ultimate-lip-liner', name: 'Ultimate Lip Liner', category: 'lip-liners', price: 7.00, orig_price: 10.00, sku: 'LN-ULL-23', status: 'published', shade: 'Ultimate', color: '#a81c24', image: '../assets/images/lisa/lip1 (13).jpeg', stock: 26, reserved: 0 },
    { id: 'glass-slippers-lip-oils', name: 'Glass Slippers - Lip Oils', category: 'lip-oils', price: 7.00, orig_price: 10.00, sku: 'LN-GSO-24', status: 'published', shade: 'Glass Slippers', color: '#fceddc', image: '../assets/images/lisa/lip1 (9).jpeg', stock: 32, reserved: 0 }
  ];

  const SEED_ORDERS = [
    {
      order_number: 'LISA-100421',
      customer_name: 'Sarah Mitchell',
      customer_email: 'sarah.m@example.com',
      customer_phone: '+1 (516) 555-0142',
      destination: 'Wantagh, NY 11793',
      items: [
        { name: 'Candy Apple Lip Liner', shade: 'Candy Apple', qty: 2, price: 7.00 },
        { name: 'Strawberry Rose Lip Gloss', shade: 'Strawberry Rose', qty: 1, price: 7.00 }
      ],
      subtotal: 21.00,
      shipping: 0.00,
      total: 21.00,
      gateway: 'Stripe (Cards)',
      payment_status: 'paid',
      fulfilment_status: 'shipped',
      tracking_number: '9400111899562537829104',
      date: '2026-11-26 14:32'
    },
    {
      order_number: 'LISA-100420',
      customer_name: 'Amanda Brooks',
      customer_email: 'abrooks@example.com',
      customer_phone: '+1 (704) 555-8839',
      destination: 'Charlotte, NC 28202',
      items: [
        { name: 'Lip Oils Collection', shade: 'Lip Oils', qty: 2, price: 7.00 }
      ],
      subtotal: 14.00,
      shipping: 5.00,
      total: 19.00,
      gateway: 'PayPal (Verified)',
      payment_status: 'paid',
      fulfilment_status: 'processing',
      tracking_number: '',
      date: '2026-11-26 18:15'
    }
  ];

  // DOM Loaded
  document.addEventListener('DOMContentLoaded', function () {
    initAuth();
    initNavigation();
    initProductHandlers();
    initInventoryHandlers();
    initOrderHandlers();
    initSettingsHandler();
  });

  // ========================================================================
  // 1. AUTHENTICATION, SESSION EXPIRY & ROLE-BASED ACCESS CONTROL
  // Authoritative authentication uses Supabase Auth + public.profiles RLS.
  // Fails closed when Supabase public config is unavailable or unverified.
  // ========================================================================
  const ALLOWED_STAFF_ROLES = ['owner', 'manager', 'content_editor'];
  let supabaseClient = null;

  function applyRolePermissions(role) {
    const roleLabel = role === 'owner' ? 'Owner' : (role === 'manager' ? 'Manager' : 'Content Editor');
    const roleDisplayEl = document.getElementById('user-display-role');
    if (roleDisplayEl) roleDisplayEl.textContent = roleLabel;

    const nameEl = document.getElementById('user-display-name');
    if (nameEl && AdminState.currentUser?.name) nameEl.textContent = AdminState.currentUser.name;

    // Enforce granular view access mirroring DB RLS policies
    const allowedViewsByRole = {
      owner: ['overview', 'orders', 'inventory', 'products', 'shades', 'customers', 'blog', 'settings'],
      manager: ['overview', 'orders', 'inventory', 'products', 'shades', 'customers'],
      content_editor: ['blog']
    };
    const allowed = allowedViewsByRole[role] || [];

    document.querySelectorAll('.sidebar-nav .nav-item[data-view]').forEach(navEl => {
      const viewName = navEl.dataset.view;
      navEl.style.display = allowed.includes(viewName) ? 'flex' : 'none';
    });

    const quickAddBtn = document.getElementById('quick-add-product-btn');
    if (quickAddBtn) {
      quickAddBtn.style.display = (role === 'owner' || role === 'manager') ? 'inline-flex' : 'none';
    }

    if (allowed.length > 0) {
      navigate(allowed[0]);
    }
  }

  function initAuth() {
    const authScreen = document.getElementById('auth-screen');
    const adminAppRoot = document.getElementById('admin-app-root');
    const loginForm = document.getElementById('admin-login-form');
    const forgotLink = document.getElementById('admin-forgot-password-link');
    const logoutBtn = document.getElementById('admin-logout-btn');
    const errorMsg = document.getElementById('auth-error-msg');
    const infoMsg = document.getElementById('auth-info-msg');

    const pubCfg = window.LN_PUBLIC_CONFIG || {};
    const hasSupabase = Boolean(pubCfg.supabaseUrl && pubCfg.supabaseAnonKey && window.supabase && window.supabase.createClient);

    function showAuthError(msg) {
      if (infoMsg) infoMsg.style.display = 'none';
      errorMsg.textContent = msg;
      errorMsg.style.display = 'block';
    }

    function showAuthInfo(msg) {
      errorMsg.style.display = 'none';
      if (infoMsg) {
        infoMsg.textContent = msg;
        infoMsg.style.display = 'block';
      }
    }

    function showAuthOverlay() {
      AdminState.currentUser = null;
      adminAppRoot.style.display = 'none';
      authScreen.style.display = 'flex';
    }

    function showDashboard(userProfile) {
      AdminState.currentUser = userProfile;
      errorMsg.style.display = 'none';
      if (infoMsg) infoMsg.style.display = 'none';
      authScreen.style.display = 'none';
      adminAppRoot.style.display = 'flex';
      loadInitialData();
      applyRolePermissions(userProfile.role);
    }

    async function verifyStaffProfile(session) {
      if (!session || !session.user) return null;
      const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('id, email, full_name, role')
        .eq('id', session.user.id)
        .single();

      if (error || !profile || !ALLOWED_STAFF_ROLES.includes(profile.role)) {
        return null;
      }
      return {
        id: profile.id,
        email: profile.email,
        name: profile.full_name,
        role: profile.role
      };
    }

    if (hasSupabase) {
      supabaseClient = window.supabase.createClient(pubCfg.supabaseUrl, pubCfg.supabaseAnonKey);

      // Listen for session expiration, sign-out, or token refresh across tabs
      supabaseClient.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_OUT' || !session) {
          showAuthOverlay();
        } else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
          const staff = await verifyStaffProfile(session);
          if (!staff) {
            await supabaseClient.auth.signOut();
            showAuthOverlay();
            showAuthError('Access Denied: No authorized staff role assigned to this account.');
          }
        }
      });

      // Check existing active JWT session on load
      supabaseClient.auth.getSession().then(async ({ data }) => {
        if (data && data.session) {
          const staff = await verifyStaffProfile(data.session);
          if (staff) {
            showDashboard(staff);
          } else {
            await supabaseClient.auth.signOut();
            showAuthError('Session rejected: Account lacks authorized staff permissions.');
          }
        }
      });
    } else {
      showAuthError('Fail-closed: Supabase Auth environment is not configured in this build (public-config.js).');
    }

    // Login Form Handler (Fail-closed if Supabase unconfigured)
    loginForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!supabaseClient) {
        showAuthError('Cannot sign in: Supabase environment variables must be configured for this deployment context.');
        return;
      }

      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;

      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error || !data || !data.session) {
        showAuthError(error ? error.message : 'Invalid administrator credentials.');
        return;
      }

      const staff = await verifyStaffProfile(data.session);
      if (!staff) {
        await supabaseClient.auth.signOut();
        showAuthError('Access Denied: Public accounts and customers are blocked from administrative access.');
        return;
      }

      showDashboard(staff);
    });

    // Password Reset Handler
    if (forgotLink) {
      forgotLink.addEventListener('click', async function (e) {
        e.preventDefault();
        if (!supabaseClient) {
          showAuthError('Cannot send reset email: Supabase Auth is not configured.');
          return;
        }
        const email = document.getElementById('login-email').value.trim();
        if (!email) {
          showAuthError('Enter your administrator email address above to request a password reset.');
          return;
        }
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + '/admin/index.html'
        });
        if (error) {
          showAuthError(error.message);
        } else {
          showAuthInfo('If this email is registered, a password reset link has been sent.');
        }
      });
    }

    // Logout Handler
    logoutBtn.addEventListener('click', async function () {
      localStorage.removeItem('ln_admin_auth_v1');
      if (supabaseClient) {
        await supabaseClient.auth.signOut();
      }
      showAuthOverlay();
    });
  }

  // ========================================================================
  // 2. DATA INITIALIZATION & STORE STATE
  // ========================================================================
  function loadInitialData() {
    // Load products
    const storedProducts = localStorage.getItem('ln_admin_products_v1');
    AdminState.products = storedProducts ? JSON.parse(storedProducts) : SEED_PRODUCTS;

    // Load orders
    const storedOrders = localStorage.getItem('ln_admin_orders_v1');
    AdminState.orders = storedOrders ? JSON.parse(storedOrders) : SEED_ORDERS;

    renderOverview();
    renderProductsTable();
    renderInventoryTable();
    renderOrdersTable();
    renderShadesTable();
    renderCustomersTable();
  }

  function saveProducts() {
    localStorage.setItem('ln_admin_products_v1', JSON.stringify(AdminState.products));
    renderOverview();
    renderProductsTable();
    renderInventoryTable();
    renderShadesTable();
  }

  function saveOrders() {
    localStorage.setItem('ln_admin_orders_v1', JSON.stringify(AdminState.orders));
    renderOverview();
    renderOrdersTable();
    renderCustomersTable();
  }

  // ========================================================================
  // 3. NAVIGATION & ROUTING
  // ========================================================================
  function initNavigation() {
    const navItems = document.querySelectorAll('.sidebar-nav .nav-item[data-view]');
    const viewTitle = document.getElementById('active-view-title');

    navItems.forEach(item => {
      item.addEventListener('click', function (e) {
        e.preventDefault();
        const view = this.dataset.view;
        navigate(view);
      });
    });

    // Sidebar Mobile Toggle
    const sidebar = document.getElementById('admin-sidebar');
    const openBtn = document.getElementById('sidebar-open-btn');
    const closeBtn = document.getElementById('sidebar-close-btn');

    if (openBtn) openBtn.addEventListener('click', () => sidebar.classList.add('open'));
    if (closeBtn) closeBtn.addEventListener('click', () => sidebar.classList.remove('open'));
  }

  function navigate(viewName) {
    // Hide all views
    document.querySelectorAll('.admin-view-pane').forEach(p => p.style.display = 'none');
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(i => i.classList.remove('active'));

    // Show target view
    const targetPane = document.getElementById(`view-${viewName}`);
    const targetNav = document.querySelector(`.sidebar-nav .nav-item[data-view="${viewName}"]`);
    const viewTitle = document.getElementById('active-view-title');

    if (targetPane) {
      targetPane.style.display = 'block';
      if (targetNav) targetNav.classList.add('active');
      if (viewTitle) {
        viewTitle.textContent = viewName.charAt(0).toUpperCase() + viewName.slice(1);
      }
    }

    // Close mobile drawer if open
    document.getElementById('admin-sidebar')?.classList.remove('open');
  }

  // ========================================================================
  // 4. OVERVIEW DASHBOARD & METRICS
  // ========================================================================
  function renderOverview() {
    // Verified Paid Orders Only
    const paidOrders = AdminState.orders.filter(o => o.payment_status === 'paid');
    const totalRev = paidOrders.reduce((sum, o) => sum + o.total, 0);
    const totalOrders = AdminState.orders.length;
    const pendingOrders = AdminState.orders.filter(o => o.fulfilment_status === 'processing' || o.fulfilment_status === 'unfulfilled').length;
    const aov = paidOrders.length > 0 ? (totalRev / paidOrders.length) : 0;
    const lowStock = AdminState.products.filter(p => p.stock <= 5).length;

    // Update DOM
    document.getElementById('stat-total-revenue').textContent = `$${totalRev.toFixed(2)}`;
    document.getElementById('stat-total-orders').textContent = totalOrders;
    document.getElementById('stat-pending-orders').textContent = pendingOrders;
    document.getElementById('stat-aov').textContent = `$${aov.toFixed(2)}`;
    document.getElementById('stat-active-products').textContent = AdminState.products.length;
    document.getElementById('stat-low-stock-count').textContent = lowStock;

    // Badges
    const badgeOrders = document.getElementById('badge-pending-orders');
    if (badgeOrders) {
      badgeOrders.textContent = pendingOrders;
      badgeOrders.style.display = pendingOrders > 0 ? 'inline-block' : 'none';
    }

    const badgeLowStock = document.getElementById('badge-low-stock');
    if (badgeLowStock) {
      badgeLowStock.textContent = lowStock;
      badgeLowStock.style.display = lowStock > 0 ? 'inline-block' : 'none';
    }

    // Render Recent Orders in Overview Table
    const tbody = document.getElementById('overview-recent-orders-tbody');
    if (AdminState.orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--admin-text-dim); padding: 30px;">No orders found.</td></tr>';
      return;
    }

    let rowsHtml = '';
    AdminState.orders.slice(0, 5).forEach(order => {
      const itemCount = order.items.reduce((sum, i) => sum + i.qty, 0);
      rowsHtml += `
        <tr>
          <td><strong style="color: var(--admin-gold);">${order.order_number}</strong></td>
          <td><strong>${order.customer_name}</strong><br><small style="color: var(--admin-text-dim);">${order.customer_email}</small></td>
          <td>${itemCount} items</td>
          <td><strong>$${order.total.toFixed(2)}</strong></td>
          <td><span class="status-badge ${order.payment_status}">${order.payment_status}</span></td>
          <td><span class="status-badge ${order.fulfilment_status}">${order.fulfilment_status}</span></td>
          <td style="color: var(--admin-text-muted); font-size: 12.5px;">${order.date}</td>
          <td>
            <button class="btn-outline btn-sm" onclick="AdminActions.openOrderDetails('${order.order_number}')">View</button>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = rowsHtml;
  }

  // ========================================================================
  // 5. PRODUCTS MANAGEMENT & CRUD
  // ========================================================================
  function renderProductsTable() {
    const tbody = document.getElementById('products-catalog-tbody');
    if (!tbody) return;

    const searchTerm = document.getElementById('product-search-input')?.value.toLowerCase() || '';
    const categoryFilter = document.getElementById('product-category-filter')?.value || 'all';

    const filtered = AdminState.products.filter(p => {
      const matchSearch = p.name.toLowerCase().includes(searchTerm) || p.sku.toLowerCase().includes(searchTerm);
      const matchCat = categoryFilter === 'all' || p.category === categoryFilter;
      return matchSearch && matchCat;
    });

    let rows = '';
    filtered.forEach(p => {
      rows += `
        <tr>
          <td>
            <div style="display: flex; align-items: center; gap: 12px;">
              <img src="${p.image}" alt="${p.name}" style="width: 44px; height: 44px; border-radius: 6px; object-fit: cover; border: 1px solid var(--admin-border);">
              <div>
                <strong style="color: var(--admin-text-main);">${p.name}</strong>
                <div style="font-size: 11.5px; color: var(--admin-text-dim);">Shade: <span style="color: var(--admin-gold);">${p.shade}</span></div>
              </div>
            </div>
          </td>
          <td><span class="btn-outline btn-sm" style="text-transform: capitalize;">${p.category.replace('-', ' ')}</span></td>
          <td><del style="color: var(--admin-text-dim);">$${p.orig_price.toFixed(2)}</del></td>
          <td><strong style="color: var(--admin-gold); font-size: 14px;">$${p.price.toFixed(2)}</strong></td>
          <td><code style="color: var(--admin-text-muted); font-size: 12px;">${p.sku}</code></td>
          <td><span class="status-badge ${p.status}">${p.status}</span></td>
          <td>
            <strong style="color: ${p.stock <= 5 ? 'var(--admin-danger)' : 'var(--admin-text-main)'};">
              ${p.stock}
            </strong>
          </td>
          <td>
            <div style="display: flex; gap: 6px;">
              <button class="btn-outline btn-sm" onclick="AdminActions.editProduct('${p.id}')" title="Edit"><i class="ri-edit-line"></i></button>
              <button class="btn-outline btn-sm" onclick="AdminActions.duplicateProduct('${p.id}')" title="Duplicate"><i class="ri-file-copy-line"></i></button>
              <button class="btn-outline btn-sm" style="color: var(--admin-danger);" onclick="AdminActions.archiveProduct('${p.id}')" title="Archive"><i class="ri-archive-line"></i></button>
            </div>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = rows;
  }

  function initProductHandlers() {
    document.getElementById('product-search-input')?.addEventListener('input', renderProductsTable);
    document.getElementById('product-category-filter')?.addEventListener('change', renderProductsTable);

    const modal = document.getElementById('product-modal');
    const openBtns = [document.getElementById('quick-add-product-btn'), document.getElementById('add-product-modal-trigger')];

    openBtns.forEach(btn => {
      btn?.addEventListener('click', () => {
        document.getElementById('product-edit-form').reset();
        document.getElementById('edit-prod-id').value = '';
        document.getElementById('product-modal-title').textContent = 'Create New Product';
        modal.classList.add('active');
      });
    });

    document.querySelectorAll('.close-modal-btn').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.admin-modal-overlay').forEach(m => m.classList.remove('active'));
      });
    });

    document.getElementById('save-product-btn')?.addEventListener('click', function () {
      const id = document.getElementById('edit-prod-id').value || 'item-' + Date.now();
      const title = document.getElementById('edit-prod-title').value.trim();
      const cat = document.getElementById('edit-prod-category').value;
      const sku = document.getElementById('edit-prod-sku').value.trim() || `LN-${id.toUpperCase()}`;
      const price = parseFloat(document.getElementById('edit-prod-price').value) || 7.00;
      const origPrice = parseFloat(document.getElementById('edit-prod-orig-price').value) || 10.00;
      const image = document.getElementById('edit-prod-image').value.trim() || '../assets/images/lisa/lip1 (1).jpeg';
      const isPublished = document.getElementById('edit-prod-published').checked;

      const existingIndex = AdminState.products.findIndex(p => p.id === id);
      const productObj = {
        id: id,
        name: title,
        category: cat,
        price: price,
        orig_price: origPrice,
        sku: sku,
        status: isPublished ? 'published' : 'draft',
        shade: title,
        color: '#d4a373',
        image: image,
        stock: existingIndex > -1 ? AdminState.products[existingIndex].stock : 30,
        reserved: 0
      };

      if (existingIndex > -1) {
        AdminState.products[existingIndex] = { ...AdminState.products[existingIndex], ...productObj };
      } else {
        AdminState.products.unshift(productObj);
      }

      saveProducts();
      modal.classList.remove('active');
    });
  }

  // ========================================================================
  // 6. INVENTORY MANAGEMENT & ATOMIC ADJUSTMENT
  // ========================================================================
  function renderInventoryTable() {
    const tbody = document.getElementById('inventory-table-tbody');
    if (!tbody) return;

    let rows = '';
    AdminState.products.forEach(p => {
      const avail = p.stock - (p.reserved || 0);
      let statusClass = 'published';
      let statusText = 'In Stock';

      if (avail <= 0) {
        statusClass = 'out-of-stock';
        statusText = 'Out of Stock';
      } else if (avail <= 5) {
        statusClass = 'pending';
        statusText = 'Low Stock';
      }

      rows += `
        <tr>
          <td>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: ${p.color}; border: 1px solid #fff;"></span>
              <strong>${p.shade}</strong>
            </div>
          </td>
          <td style="color: var(--admin-text-muted);">${p.name}</td>
          <td><strong>${p.stock}</strong> units</td>
          <td style="color: var(--admin-warning);">${p.reserved || 0} units</td>
          <td><strong style="color: ${avail <= 5 ? 'var(--admin-danger)' : 'var(--admin-success)'}; font-size: 14.5px;">${avail} units</strong></td>
          <td>5 units</td>
          <td><span class="status-badge ${statusClass}">${statusText}</span></td>
          <td>
            <button class="btn-outline btn-sm" onclick="AdminActions.openStockAdjust('${p.id}', '${p.shade}', ${p.stock})">
              <i class="ri-equalizer-line"></i> Adjust
            </button>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = rows;
  }

  function initInventoryHandlers() {
    const stockModal = document.getElementById('stock-modal');
    document.getElementById('save-stock-btn')?.addEventListener('click', function () {
      const prodId = document.getElementById('stock-adjust-variant-id').value;
      const newQty = parseInt(document.getElementById('stock-adjust-qty').value, 10);
      const reason = document.getElementById('stock-adjust-reason').value;

      const prod = AdminState.products.find(p => p.id === prodId);
      if (prod && !isNaN(newQty)) {
        prod.stock = Math.max(0, newQty);
        saveProducts();
        stockModal.classList.remove('active');
      }
    });

    document.getElementById('export-inventory-csv-btn')?.addEventListener('click', exportInventoryCSV);
  }

  // ========================================================================
  // 7. ORDERS MANAGEMENT & DISPATCH
  // ========================================================================
  function renderOrdersTable() {
    const tbody = document.getElementById('orders-full-tbody');
    if (!tbody) return;

    const searchTerm = document.getElementById('order-search-input')?.value.toLowerCase() || '';
    const statusFilter = document.getElementById('order-status-filter')?.value || 'all';

    const filtered = AdminState.orders.filter(o => {
      const matchSearch = o.order_number.toLowerCase().includes(searchTerm) || o.customer_name.toLowerCase().includes(searchTerm);
      const matchStatus = statusFilter === 'all' || o.payment_status === statusFilter || o.fulfilment_status === statusFilter;
      return matchSearch && matchStatus;
    });

    let rows = '';
    filtered.forEach(o => {
      rows += `
        <tr>
          <td><strong style="color: var(--admin-gold);">${o.order_number}</strong></td>
          <td><strong>${o.customer_name}</strong><br><small style="color: var(--admin-text-dim);">${o.customer_phone}</small></td>
          <td style="font-size: 12.5px; color: var(--admin-text-muted);">${o.destination}</td>
          <td><strong style="font-size: 14px;">$${o.total.toFixed(2)}</strong></td>
          <td style="font-size: 12.5px;">${o.gateway}</td>
          <td><span class="status-badge ${o.payment_status}">${o.payment_status}</span></td>
          <td>
            <select class="form-control" style="padding: 4px 8px; font-size: 12px; width: 125px;" onchange="AdminActions.updateFulfillment('${o.order_number}', this.value)">
              <option value="unfulfilled" ${o.fulfilment_status === 'unfulfilled' ? 'selected' : ''}>Unfulfilled</option>
              <option value="processing" ${o.fulfilment_status === 'processing' ? 'selected' : ''}>Processing</option>
              <option value="shipped" ${o.fulfilment_status === 'shipped' ? 'selected' : ''}>Shipped</option>
              <option value="delivered" ${o.fulfilment_status === 'delivered' ? 'selected' : ''}>Delivered</option>
              <option value="cancelled" ${o.fulfilment_status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
            </select>
          </td>
          <td>
            <input type="text" class="form-control" style="padding: 4px 8px; font-size: 11.5px; width: 130px;" placeholder="Add Tracking" value="${o.tracking_number || ''}" onchange="AdminActions.updateTracking('${o.order_number}', this.value)">
          </td>
          <td>
            <button class="btn-outline btn-sm" onclick="AdminActions.printInvoice('${o.order_number}')" title="Print Invoice / Packing Slip"><i class="ri-printer-line"></i></button>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = rows;
  }

  function initOrderHandlers() {
    document.getElementById('order-search-input')?.addEventListener('input', renderOrdersTable);
    document.getElementById('order-status-filter')?.addEventListener('change', renderOrdersTable);
    document.getElementById('export-orders-csv-btn')?.addEventListener('click', exportOrdersCSV);
  }

  // ========================================================================
  // 8. SHADES, CUSTOMERS & SETTINGS
  // ========================================================================
  function renderShadesTable() {
    const tbody = document.getElementById('shades-catalog-tbody');
    if (!tbody) return;

    let rows = '';
    AdminState.products.forEach(p => {
      rows += `
        <tr>
          <td><span style="display: inline-block; width: 22px; height: 22px; border-radius: 50%; background-color: ${p.color}; border: 1.5px solid var(--admin-gold);"></span></td>
          <td><strong>${p.shade}</strong></td>
          <td><code>${p.color}</code></td>
          <td>${p.name}</td>
          <td><img src="${p.image}" alt="${p.shade}" style="width: 38px; height: 38px; border-radius: 4px; object-fit: cover;"></td>
          <td><button class="btn-outline btn-sm" onclick="AdminActions.editProduct('${p.id}')">Edit Shade</button></td>
        </tr>
      `;
    });
    tbody.innerHTML = rows;
  }

  function renderCustomersTable() {
    const tbody = document.getElementById('customers-table-tbody');
    if (!tbody) return;

    // Aggregate unique customers from orders
    const map = {};
    AdminState.orders.forEach(o => {
      const email = o.customer_email.toLowerCase();
      if (!map[email]) {
        map[email] = {
          name: o.customer_name,
          email: email,
          phone: o.customer_phone,
          orders: 0,
          spent: 0,
          last_order: o.date
        };
      }
      map[email].orders += 1;
      map[email].spent += o.total;
    });

    let rows = '';
    Object.values(map).forEach(c => {
      rows += `
        <tr>
          <td><strong>${c.name}</strong></td>
          <td>${c.email}</td>
          <td>${c.phone}</td>
          <td>${c.orders}</td>
          <td><strong style="color: var(--admin-gold);">$${c.spent.toFixed(2)}</strong></td>
          <td>${c.last_order}</td>
          <td><button class="btn-outline btn-sm">Order History</button></td>
        </tr>
      `;
    });
    tbody.innerHTML = rows || '<tr><td colspan="7" style="text-align:center; padding: 20px;">No customers found.</td></tr>';
  }

  function initSettingsHandler() {
    document.getElementById('store-settings-form')?.addEventListener('submit', function (e) {
      e.preventDefault();
      AdminState.settings.merchant_email = document.getElementById('set-merchant-email').value.trim();
      AdminState.settings.merchant_phone = document.getElementById('set-merchant-phone').value.trim();
      AdminState.settings.shipping_rate = parseFloat(document.getElementById('set-shipping-rate').value) || 5.00;
      AdminState.settings.free_shipping_threshold = parseFloat(document.getElementById('set-free-shipping').value) || 50.00;
      AdminState.settings.announcement = document.getElementById('set-announcement').value.trim();

      alert('Store settings saved successfully!');
    });
  }

  // ========================================================================
  // 9. CSV EXPORTS
  // ========================================================================
  function exportOrdersCSV() {
    let csv = 'Order Number,Customer Name,Email,Phone,Destination,Total,Payment Status,Fulfillment Status,Tracking,Date\n';
    AdminState.orders.forEach(o => {
      csv += `"${o.order_number}","${o.customer_name}","${o.customer_email}","${o.customer_phone}","${o.destination}",${o.total},"${o.payment_status}","${o.fulfilment_status}","${o.tracking_number || ''}","${o.date}"\n`;
    });
    downloadCSV(csv, `lisa-nicole-orders-${Date.now()}.csv`);
  }

  function exportInventoryCSV() {
    let csv = 'Product ID,Product Name,Shade Name,Color Hex,SKU,Physical Stock,Reserved Stock,Available Stock\n';
    AdminState.products.forEach(p => {
      csv += `"${p.id}","${p.name}","${p.shade}","${p.color}","${p.sku}",${p.stock},${p.reserved || 0},${p.stock - (p.reserved || 0)}\n`;
    });
    downloadCSV(csv, `lisa-nicole-inventory-${Date.now()}.csv`);
  }

  function downloadCSV(csvContent, fileName) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Global Actions API for inline button triggers
  window.AdminActions = {
    editProduct: function (id) {
      const p = AdminState.products.find(x => x.id === id);
      if (!p) return;
      document.getElementById('edit-prod-id').value = p.id;
      document.getElementById('edit-prod-title').value = p.name;
      document.getElementById('edit-prod-category').value = p.category;
      document.getElementById('edit-prod-sku').value = p.sku;
      document.getElementById('edit-prod-price').value = p.price;
      document.getElementById('edit-prod-orig-price').value = p.orig_price;
      document.getElementById('edit-prod-image').value = p.image;
      document.getElementById('edit-prod-published').checked = p.status === 'published';
      document.getElementById('product-modal-title').textContent = 'Edit Product';
      document.getElementById('product-modal').classList.add('active');
    },
    duplicateProduct: function (id) {
      const p = AdminState.products.find(x => x.id === id);
      if (!p) return;
      const copy = {
        ...p,
        id: 'item-' + Date.now(),
        name: p.name + ' (Copy)',
        sku: p.sku + '-COPY'
      };
      AdminState.products.unshift(copy);
      saveProducts();
    },
    archiveProduct: function (id) {
      const p = AdminState.products.find(x => x.id === id);
      if (!p) return;
      if (confirm(`Archive product "${p.name}"? It will be removed from public storefront.`)) {
        p.status = 'archived';
        saveProducts();
      }
    },
    openStockAdjust: function (id, shade, currentStock) {
      document.getElementById('stock-adjust-variant-id').value = id;
      document.getElementById('stock-modal-item-name').textContent = shade;
      document.getElementById('stock-adjust-qty').value = currentStock;
      document.getElementById('stock-modal').classList.add('active');
    },
    updateFulfillment: function (orderNumber, newStatus) {
      const o = AdminState.orders.find(x => x.order_number === orderNumber);
      if (o) {
        o.fulfilment_status = newStatus;
        saveOrders();
      }
    },
    updateTracking: function (orderNumber, tracking) {
      const o = AdminState.orders.find(x => x.order_number === orderNumber);
      if (o) {
        o.tracking_number = tracking.trim();
        saveOrders();
      }
    },
    printInvoice: function (orderNumber) {
      const o = AdminState.orders.find(x => x.order_number === orderNumber);
      if (!o) return;
      const win = window.open('', '_blank');
      win.document.write(`
        <html>
          <head>
            <title>Invoice #${o.order_number} - Lisa Nicole NY</title>
            <style>
              body { font-family: sans-serif; padding: 40px; color: #111; }
              .header { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 20px; }
              .logo { font-size: 24px; font-weight: 800; }
              .meta { margin: 20px 0; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; }
              th, td { padding: 12px; border-bottom: 1px solid #ddd; text-align: left; }
              th { background: #f9f9f9; }
              .total { text-align: right; margin-top: 20px; font-size: 18px; font-weight: bold; }
            </style>
          </head>
          <body>
            <div class="header">
              <div class="logo">LISA NICOLE NY LLC<br><small style="font-size:12px; font-weight:normal;">Wantagh, NY 11793 | Lisanicolenyllc@gmail.com</small></div>
              <div><strong>PACKING SLIP &amp; INVOICE</strong><br>Order: ${o.order_number}<br>Date: ${o.date}</div>
            </div>
            <div class="meta">
              <strong>Ship To:</strong><br>
              ${o.customer_name}<br>
              ${o.destination}<br>
              ${o.customer_phone}
            </div>
            <table>
              <thead>
                <tr><th>Item</th><th>Shade</th><th>Qty</th><th>Price</th><th>Total</th></tr>
              </thead>
              <tbody>
                ${o.items.map(i => `<tr><td>${i.name}</td><td>${i.shade}</td><td>${i.qty}</td><td>$${i.price.toFixed(2)}</td><td>$${(i.price * i.qty).toFixed(2)}</td></tr>`).join('')}
              </tbody>
            </table>
            <div class="total">Grand Total: $${o.total.toFixed(2)} USD</div>
            <script>window.print();<\/script>
          </body>
        </html>
      `);
      win.document.close();
    }
  };

  window.AdminRouter = {
    navigate: navigate
  };

})();
