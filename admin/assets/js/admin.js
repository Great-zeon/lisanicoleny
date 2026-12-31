/**
 * Lisa Nicole Commerce Management System — Admin Portal Engine
 * Full business management client with Supabase Auth, real-time metrics,
 * product CRUD, atomic inventory updates, and order fulfillment.
 */

(function () {
  'use strict';

  // HTML Escaping Helper
  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // State
  const AdminState = {
    currentUser: null,
    products: [],
    variants: [],
    inventory: [],
    orders: [],
    customers: [],
    blogPosts: [],
    notifications: []
  };

  // DOM Loaded
  document.addEventListener('DOMContentLoaded', function () {
    initAuth();
    document.getElementById('close-order-details').addEventListener('click', () => {
      document.getElementById('order-details-modal').classList.remove('active');
    });
    document.getElementById('overview-period').addEventListener('change', renderOverview);
    document.getElementById('overview-recent-orders-tbody').addEventListener('click', event => {
      const order = event.target.closest('[data-order-ref]');
      if (order && AdminState.currentUser) AdminActions.openOrderDetails(order.dataset.orderRef);
    });
    document.getElementById('admin-data-retry').addEventListener('click', loadInitialData);
    initNavigation();
    initRecordActions();
    initProductHandlers();
    initInventoryHandlers();
    initOrderHandlers();
    initBlogHandlers();
    initNotificationHandlers();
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

    document.getElementById('notifications-btn').hidden = role === 'content_editor';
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
    const app = document.getElementById('admin-app-root');
    const form = document.getElementById('admin-login-form');
    const email = document.getElementById('login-email');
    const password = document.getElementById('login-password');
    const submit = form.querySelector('button[type=submit]');
    const message = document.getElementById('auth-message');
    const config = window.LN_PUBLIC_CONFIG || {};
    // Supabase clears the invitation fragment when it initializes the session.
    const callback = new URLSearchParams(location.hash.slice(1));
    let inviteToken = callback.get('type') === 'invite' ? callback.get('access_token') : null;
    let validation = 0;
    let recovery = false;
    let locallySignedOut = false;

    function clearPrivateState() {
      app.hidden = true;
      authScreen.hidden = false;
      AdminState.currentUser = null;
      document.getElementById('admin-write-status').textContent = '';
      AdminState.ordersAvailable = false;
      for (const key of ['products', 'orders', 'notifications', 'blogPosts', 'customers', 'variants', 'inventory']) {
        AdminState[key] = [];
      }
      app.querySelectorAll('tbody').forEach(body => body.replaceChildren());
      document.getElementById('order-details-body').replaceChildren();
      document.getElementById('notifications-modal-body')?.replaceChildren();
      document.querySelectorAll('.admin-modal-overlay').forEach(dialog => {
        dialog.classList.remove('active');
        dialog.querySelectorAll('form').forEach(form => form.reset());
      });
      for (const key of ['auth', 'orders', 'products', 'blog']) {
        try { localStorage.removeItem(`ln_admin_${key}_v1`); } catch {}
      }
    }

    function announce(text) {
      message.textContent = text;
      message.hidden = !text;
    }

    function setRecovery(active) {
      recovery = active;
      email.required = !active;
      email.closest('.form-group').hidden = active;
      password.autocomplete = active ? 'new-password' : 'current-password';
      submit.textContent = active ? 'Set new password' : 'Sign in';
    }

    async function verify(session) {
      const request = ++validation;
      clearPrivateState();
      submit.disabled = true;
      announce('Checking your staff session…');
      try {
        if (!session?.access_token) {
          announce('');
          return;
        }
        if (!Number.isFinite(session.expires_at) || session.expires_at <= Date.now() / 1000) {
          announce('Your session has expired. Please sign in again.');
          return;
        }
        const { data, error } = await supabaseClient.auth.getUser(session.access_token);
        if (error || !data?.user?.id || data.user.id !== session.user?.id) {
          throw new Error('Invalid staff session');
        }
        const profileResult = await supabaseClient.from('profiles')
          .select('id, full_name, role').eq('id', data.user.id).single();
        if (request !== validation) return;
        const profile = profileResult.data;
        if (profileResult.error || profile?.id !== data.user.id || !ALLOWED_STAFF_ROLES.includes(profile.role)) {
          throw new Error('Unauthorized staff identity');
        }
        AdminState.currentUser = { id: profile.id, name: profile.full_name || 'Staff', role: profile.role };
        applyRolePermissions(profile.role);
        if (profile.role !== 'content_editor') renderOverview();
        loadInitialData();
        authScreen.hidden = true;
        app.hidden = false;
        announce('');
      } catch {
        if (request === validation) announce('Staff access could not be verified. Please sign in again.');
      } finally {
        if (request === validation) submit.disabled = false;
      }
    }

    clearPrivateState();
    if (!config.supabaseUrl || !config.supabaseAnonKey || !window.supabase?.createClient) {
      announce('Staff sign-in is temporarily unavailable.');
      submit.disabled = true;
      return;
    }
    try {
      supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
    } catch {
      announce('Staff sign-in is temporarily unavailable.');
      return;
    }
    submit.disabled = true;
    announce('Checking your staff session…');
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (locallySignedOut && event !== 'SIGNED_OUT') return;
      const acceptingInvite = inviteToken && session?.access_token === inviteToken &&
        (event === 'SIGNED_IN' || event === 'INITIAL_SESSION');
      if (event === 'PASSWORD_RECOVERY' || acceptingInvite) {
        inviteToken = null;
        ++validation;
        clearPrivateState();
        setRecovery(true);
        announce('Choose a new password for your staff account.');
        submit.disabled = false;
      } else if (event === 'SIGNED_OUT') {
        setRecovery(false);
        void verify(null);
      } else if (!recovery && ['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
        // Supabase auth callbacks cannot await other Supabase calls under the auth lock.
        const request = ++validation;
        setTimeout(() => {
          if (request === validation) void verify(session);
        }, 0);
      }
    });

    let signingIn = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (signingIn) return;
      signingIn = true;
      locallySignedOut = false;
      submit.disabled = true;
      announce(recovery ? 'Updating password…' : 'Signing in…');
      try {
        if (recovery) {
          const { error } = await supabaseClient.auth.updateUser({ password: password.value });
          if (error) throw error;
          const { error: signOutError } = await supabaseClient.auth.signOut({ scope: 'local' });
          if (signOutError) throw signOutError;
          setRecovery(false);
          announce('Password updated. Sign in with your new password.');
        } else {
          const { error } = await supabaseClient.auth.signInWithPassword({
            email: email.value.trim(), password: password.value
          });
          if (error) throw error;
        }
      } catch {
        announce('We could not complete that request. Check your details and try again.');
      } finally {
        password.value = '';
        signingIn = false;
        submit.disabled = false;
      }
    });

    document.getElementById('admin-forgot-password-link').addEventListener('click', async (event) => {
      event.preventDefault();
      if (!email.value.trim()) {
        announce('Enter your staff email address first.');
        email.focus();
        return;
      }
      try {
        await supabaseClient.auth.resetPasswordForEmail(email.value.trim(), {
          redirectTo: new URL('index.html', location.href).href
        });
        announce('If this email is registered, a password reset link will be sent.');
      } catch {
        announce('Password reset is temporarily unavailable.');
      }
    });

    document.getElementById('admin-logout-btn').addEventListener('click', async () => {
      locallySignedOut = true;
      ++validation;
      clearPrivateState();
      try {
        const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
        if (error) throw error;
        announce('You are signed out.');
      } catch {
        announce('The sign-out could not be confirmed. Close this tab and try again.');
      }
    });
  }

  // ========================================================================
  // 2. DATA INITIALIZATION & ROLE-SCOPED SUPABASE SYNC
  // ========================================================================
  async function loadInitialData() {
    const identity = AdminState.currentUser;
    const role = identity?.role;
    const canCommerce = role === 'owner' || role === 'manager';
    const sandboxOrders = window.LN_PUBLIC_CONFIG?.resolvedEnv === 'staging' &&
      window.LN_PUBLIC_CONFIG?.sandboxCheckoutEnabled === true;
    const canBlog = role === 'owner' || role === 'content_editor';

    const status = document.getElementById('admin-data-status');
    const retry = document.getElementById('admin-data-retry');
    status.textContent = 'Loading workspace…';
    retry.hidden = true;
    let failed = false;
    if (supabaseClient) {
      try {
        if (canCommerce) {
          const [prodRes, ordRes, notifRes, customersRes] = await Promise.all([
            supabaseClient.from('products').select('id, name, slug, description, is_featured, price_cents, sale_price_cents, sku, status, categories(slug), product_variants(id, shade_name, color_hex, sku, price_override_cents, image_url, inventory(quantity, reserved_quantity))'),
            supabaseClient.from('orders').select('id, order_number, customer_name, customer_email, customer_phone, total_cents, subtotal_cents, shipping_cents, payment_status, fulfilment_status, tracking_number, created_at, order_items(product_id, product_name_snapshot, shade_name_snapshot, quantity, unit_price_cents), order_addresses(shipping_city, shipping_state, shipping_postal_code)').eq('is_test_order', sandboxOrders).order('created_at', { ascending: false }).limit(100),
            supabaseClient.from('notifications').select('id, type, title, message, is_read, created_at').order('created_at', { ascending: false }).limit(25),
            supabaseClient.rpc('read_commerce_customers', { p_sandbox: sandboxOrders })
          ]);

          if (AdminState.currentUser !== identity) return;
          failed = [prodRes, ordRes, notifRes, customersRes].some(result => result.error || !Array.isArray(result.data));
          AdminState.ordersAvailable = !ordRes.error && Array.isArray(ordRes.data);
          if (!prodRes.error && Array.isArray(prodRes.data)) {
            AdminState.products = prodRes.data.map(p => {
              const v = Array.isArray(p.product_variants) ? p.product_variants[0] : null;
              const inv = v && Array.isArray(v.inventory) ? v.inventory[0] : (v && v.inventory ? v.inventory : null);
              return {
                id: p.id,
                slug: p.slug,
                variant_id: v ? v.id : null,
                variants: p.product_variants || [],
                name: p.name,
                description: p.description || '',
                featured: Boolean(p.is_featured),
                category: p.categories ? p.categories.slug : 'lip-glosses',
                price: ((p.sale_price_cents != null ? p.sale_price_cents : p.price_cents) / 100),
                orig_price: (p.price_cents / 100),
                sku: p.sku || p.slug.toUpperCase(),
                status: p.status,
                shade: v ? v.shade_name : p.name,
                color: v ? v.color_hex : '#d4a373',
                image: v && v.image_url ? (v.image_url.startsWith('http') || v.image_url.startsWith('../') ? v.image_url : '../' + v.image_url) : '../assets/images/lisa/lip1 (1).jpeg',
                stock: inv ? inv.quantity : 0,
                reserved: inv ? inv.reserved_quantity : 0
              };
            });
          }

          if (!ordRes.error && Array.isArray(ordRes.data)) {
            AdminState.orders = ordRes.data.map(o => {
              const addr = Array.isArray(o.order_addresses) ? o.order_addresses[0] : o.order_addresses;
              const dest = addr ? `${addr.shipping_city || ''}, ${addr.shipping_state || ''} ${addr.shipping_postal_code || ''}`.trim() : 'US Delivery';
              return {
                id: o.id,
                order_number: o.order_number,
                customer_name: o.customer_name,
                customer_email: o.customer_email,
                customer_phone: o.customer_phone || '',
                destination: dest || 'US Delivery',
                items: (o.order_items || []).map(i => ({
                  productId: i.product_id,
                  name: i.product_name_snapshot,
                  shade: i.shade_name_snapshot,
                  qty: i.quantity,
                  price: (i.unit_price_cents || 0) / 100
                })),
                subtotal: (o.subtotal_cents || 0) / 100,
                shipping: (o.shipping_cents || 0) / 100,
                total: (o.total_cents || 0) / 100,
                gateway: sandboxOrders ? 'PayPal Sandbox' : 'Online Checkout',
                payment_status: o.payment_status,
                fulfilment_status: o.fulfilment_status,
                tracking_number: o.tracking_number || '',
                date: o.created_at || ''
              };
            });
          }

          if (!notifRes.error && Array.isArray(notifRes.data)) {
            AdminState.notifications = notifRes.data;
          }
          if (!customersRes.error && Array.isArray(customersRes.data)) AdminState.customers = customersRes.data;
        }

        if (canBlog) {
          const blogRes = await supabaseClient
            .from('blog_posts')
            .select('id, title, slug, excerpt, content, author_name, status, published_at, created_at')
            .order('created_at', { ascending: false });
          if (AdminState.currentUser !== identity) return;
          failed ||= Boolean(blogRes.error || !Array.isArray(blogRes.data));
          if (!blogRes.error && Array.isArray(blogRes.data)) {
            AdminState.blogPosts = blogRes.data;
          }
        }
      } catch (err) {
        failed = true;
      }
    }

    if (AdminState.currentUser !== identity) return;
    status.textContent = failed ? 'Some workspace records could not be loaded.' : '';
    retry.hidden = !failed;
    if (canCommerce) {
      renderOverview();
      renderProductsTable();
      renderInventoryTable();
      renderOrdersTable();
      renderShadesTable();
      renderCustomersTable();
      renderNotificationsIndicator();
    }

    if (canBlog) {
      renderBlogTable();
    }
  }

  async function persistCommerce(button, operation, modal) {
    const status = document.getElementById('admin-write-status');
    const staff = AdminState.currentUser;
    if (!staff || button?.disabled) return;
    if (button) button.disabled = true;
    status.textContent = 'Saving…';
    try {
      await operation();
      if (AdminState.currentUser !== staff) return;
      await loadInitialData();
      if (AdminState.currentUser !== staff) return;
      status.textContent = 'Saved and confirmed.';
      modal?.classList.remove('active');
    } catch {
      if (AdminState.currentUser === staff) {
        status.textContent = 'Could not confirm this change. Refresh before retrying, then check the values or ask a store administrator.';
        renderOrdersTable();
      }
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function saveProductRecord(productId, variantId, product, variant) {
    const saved = await supabaseClient.rpc('save_commerce_product', {
      p_product_id: productId, p_variant_id: variantId, p_product: product, p_variant: variant
    });
    if (saved.error || !saved.data) throw new Error('Product save failed');
    const result = await supabaseClient.from('products')
      .select('id,name,description,is_featured,price_cents,sale_price_cents,sku,status,product_variants(id,shade_name,color_hex,sku,image_url,price_override_cents)')
      .eq('id', saved.data).single();
    if (result.error || result.data?.name !== product.name || result.data?.status !== product.status ||
        !result.data.product_variants?.some(record =>
          (!variantId || record.id === variantId) && record.shade_name === variant.shade_name &&
          record.image_url === (variant.image_url || null) && record.color_hex === variant.color_hex &&
          record.sku === (variant.sku || null) && record.price_override_cents === variant.price_override_cents)) {
      throw new Error('Product readback did not match');
    }
  }

  function inventoryEntries() {
    return AdminState.products.flatMap(product => product.variants.map(variant => {
      const stock = Array.isArray(variant.inventory) ? variant.inventory[0] : variant.inventory;
      return {
        ...product, variant_id: variant.id, shade: variant.shade_name,
        color: variant.color_hex, image: variant.image_url || product.image,
        stock: stock?.quantity ?? 0, reserved: stock?.reserved_quantity ?? 0
      };
    }));
  }

  function setVariantFields(variant) {
    const set = (id, value) => { document.getElementById(id).value = value ?? ''; };
    set('edit-prod-shade', variant?.shade_name);
    set('edit-prod-color', variant?.color_hex || '#d4a373');
    set('edit-prod-variant-sku', variant?.sku);
    set('edit-prod-override', variant?.price_override_cents == null ? '' : variant.price_override_cents / 100);
    set('edit-prod-image', variant?.image_url);
  }

  function setVariantOptions(product, selectedId) {
    const select = document.getElementById('edit-prod-variant');
    select.replaceChildren();
    for (const variant of product?.variants || []) select.add(new Option(variant.shade_name, variant.id));
    select.add(new Option('Add new shade', ''));
    select.value = selectedId || product?.variants[0]?.id || '';
    setVariantFields(product?.variants.find(variant => variant.id === select.value));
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

    // Sidebar Mobile Toggle + Backdrop + Escape
    const sidebar = document.getElementById('admin-sidebar');
    const backdrop = document.getElementById('admin-sidebar-backdrop');
    const openBtn = document.getElementById('sidebar-open-btn');
    const closeBtn = document.getElementById('sidebar-close-btn');

    const main = document.querySelector('.admin-main');
    const mobile = matchMedia('(max-width: 991px)');
    let open = false;

    function setSidebarOpen(isOpen) {
      const wasOpen = open;
      open = mobile.matches && isOpen;
      sidebar.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
      openBtn.setAttribute('aria-expanded', String(open));
      sidebar.inert = mobile.matches && !open;
      main.inert = open;
      if (open) {
        sidebar.setAttribute('role', 'dialog');
        sidebar.setAttribute('aria-modal', 'true');
        closeBtn.focus();
        setTimeout(() => {
          if (open && !sidebar.contains(document.activeElement)) closeBtn.focus();
        }, 320);
      } else {
        sidebar.removeAttribute('role');
        sidebar.removeAttribute('aria-modal');
        if (wasOpen && mobile.matches) setTimeout(() => { if (!open) openBtn.focus({ preventScroll: true }); }, 50);
      }
    }

    openBtn.addEventListener('click', () => setSidebarOpen(true));
    closeBtn.addEventListener('click', () => setSidebarOpen(false));
    backdrop.addEventListener('click', () => setSidebarOpen(false));
    mobile.addEventListener('change', () => setSidebarOpen(false));
    sidebar.addEventListener('click', event => {
      if (event.target.closest('[data-view]')) setSidebarOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && open) setSidebarOpen(false);
      if (event.key === 'Tab' && open) trapTab(event, sidebar);
    });
    setSidebarOpen(false);
    initDialogs();
  }

  function focusableElements(container) {
    return [...container.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
      .filter(element => element.getClientRects().length && !element.closest('[inert], [hidden]'));
  }

  function trapTab(event, container) {
    const items = focusableElements(container);
    const first = items[0];
    const last = items.at(-1);
    if (!first) return;
    if (!container.contains(document.activeElement) || (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  function initDialogs() {
    let active = null;
    let opener = null;
    const dialogs = [...document.querySelectorAll('.admin-modal-overlay')];
    const sync = () => {
      const dialog = dialogs.find(entry => entry.classList.contains('active')) || null;
      if (dialog === active) return;
      if (dialog) {
        opener = document.activeElement;
        focusableElements(dialog)[0]?.focus();
      } else if (opener?.getClientRects().length) {
        opener.focus();
      }
      active = dialog;
    };
    const observer = new MutationObserver(sync);
    dialogs.forEach(dialog => observer.observe(dialog, { attributes: true, attributeFilter: ['class'] }));
    document.addEventListener('keydown', event => {
      if (!active) return;
      if (event.key === 'Escape') active.classList.remove('active');
      if (event.key === 'Tab') trapTab(event, active);
    });
  }

  function navigate(viewName) {
    const targetNav = document.querySelector(`.sidebar-nav .nav-item[data-view="${CSS.escape(viewName)}"]`);
    if (!AdminState.currentUser || !targetNav || targetNav.style.display === 'none') return;

    // Hide all views
    document.querySelectorAll('.admin-view-pane').forEach(p => p.style.display = 'none');
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
      item.classList.remove('active');
      item.removeAttribute('aria-current');
    });

    // Show target view
    const targetPane = document.getElementById(`view-${viewName}`);
    const viewTitle = document.getElementById('active-view-title');

    if (targetPane) {
      targetPane.style.display = 'block';
      targetNav.classList.add('active');
      targetNav.setAttribute('aria-current', 'page');
      if (viewTitle) {
        viewTitle.textContent = viewName.charAt(0).toUpperCase() + viewName.slice(1);
      }
    }


  }

  // ========================================================================
  // 4. OVERVIEW DASHBOARD & METRICS
  // ========================================================================
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const reportDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const fulfillmentColors = {
    Unfulfilled: '#e8d9c3', Processing: '#bd8b37', Shipped: '#96775f',
    Delivered: '#537561', Cancelled: '#a36a65', Other: '#777777'
  };

  let overviewRequest = 0;
  async function renderOverview() {
    const request = ++overviewRequest;
    const identity = AdminState.currentUser;
    const range = Number(document.getElementById('overview-period').value);
    let report = null;
    if (supabaseClient && identity) {
      try {
        const result = await supabaseClient.rpc('read_commerce_report', { p_days: range });
        if (!result.error) report = result.data;
      } catch { /* The covered recent-order feed can still render. */ }
    }
    if (request !== overviewRequest || AdminState.currentUser !== identity) return;
    const today = report?.today || reportDay.format(new Date());
    const start = new Date(`${today}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - range + 1);
    const days = Array.from({ length: range }, (_, index) =>
      new Date(start.getTime() + index * 86400000).toISOString().slice(0, 10));
    const orderFeed = window.LN_PUBLIC_CONFIG?.sandboxCheckoutEnabled ? [] : AdminState.orders;
    const oldest = orderFeed.at(-1)?.date;
    const covered = !window.LN_PUBLIC_CONFIG?.sandboxCheckoutEnabled && AdminState.ordersAvailable &&
      (orderFeed.length < 100 || (oldest && reportDay.format(new Date(oldest)) < days[0]));
    const available = Boolean(report || covered);
    const orders = covered ? orderFeed.filter(order => {
      const day = order.date && reportDay.format(new Date(order.date));
      return day >= days[0] && day <= today;
    }) : [];
    const paid = orders.filter(order => order.payment_status === 'paid');
    const total = report ? report.total_cents / 100 : paid.reduce((sum, order) => sum + order.total, 0);
    const orderCount = report?.orders ?? orders.length;
    const paidCount = report?.paid ?? paid.length;
    const customers = new Set(orders.map(order => order.customer_email?.trim().toLowerCase()).filter(Boolean));
    const metrics = {
      'stat-total-revenue': usd.format(total),
      'stat-total-orders': orderCount,
      'stat-aov': paidCount ? usd.format(total / paidCount) : '—',
      'stat-customers': report?.customers ?? customers.size
    };
    for (const [id, value] of Object.entries(metrics)) {
      document.getElementById(id).textContent = available ? value : '—';
    }

    const pending = orderFeed.filter(order => ['processing', 'unfulfilled'].includes(order.fulfilment_status)).length;
    for (const [id, count] of [
      ['badge-pending-orders', pending],
      ['badge-low-stock', AdminState.products.filter(product => product.stock <= 5).length]
    ]) {
      const badge = document.getElementById(id);
      if (badge) {
        badge.textContent = count;
        badge.style.display = count ? 'inline-block' : 'none';
      }
    }

    const unavailable = !AdminState.ordersAvailable
      ? 'Order data is currently unavailable.'
      : 'The recent-order feed does not cover this full period.';
    const empty = (icon, heading, detail) => `<div class="overview-empty"><i class="${icon}" aria-hidden="true"></i>
      <strong>${heading}</strong><p>${detail}</p></div>`;
    const trend = document.getElementById('revenue-chart');
    if (!paidCount) {
      trend.innerHTML = empty('ri-bar-chart-line', available ? 'No paid orders yet' : 'Trend unavailable',
        available ? 'Paid order activity will appear here.' : unavailable);
    } else {
      const totals = new Map(days.map(day => [day, (report?.daily[day] || 0) / 100]));
      if (!report) paid.forEach(order => {
        const day = reportDay.format(new Date(order.date));
        totals.set(day, totals.get(day) + order.total);
      });
      const maximum = Math.max(...totals.values(), 1);
      const coordinates = [...totals.values()].map((value, i) => `${(i * 600 / (range - 1)).toFixed(2)},${(130 - 121 * value / maximum).toFixed(2)}`);
      trend.innerHTML = `<svg class="trend-plot" viewBox="0 0 600 135" role="img" aria-label="Paid order trend">
        <path class="chart-grid-lines" d="M0 18H600 M0 55H600 M0 92H600 M0 130H600"/>
        <polygon class="chart-area" points="0,130 ${coordinates.join(' ')} 600,130"/>
        <polyline class="chart-line" points="${coordinates.join(' ')}"/>
        </svg><div class="chart-labels"><span>${days[0]}</span><span>${today}</span></div>
        <details class="chart-data"><summary>View daily totals</summary><dl>${[...totals].map(([day, amount]) =>
          `<div><dt>${day}</dt><dd>${usd.format(amount)}</dd></div>`).join('')}</dl></details>`;
    }

    const status = document.getElementById('status-chart');
    const counts = new Map();
    const statusEntries = report ? Object.entries(report.statuses) : orders.map(order => [order.fulfilment_status, 1]);
    statusEntries.forEach(([status, count]) => {
      const key = String(status || 'other');
      const title = key.charAt(0).toUpperCase() + key.slice(1);
      const label = Object.hasOwn(fulfillmentColors, title) ? title : 'Other';
      counts.set(label, (counts.get(label) || 0) + count);
    });
    let offset = 0;
    const segments = [...counts].map(([label, count]) => {
      const start = offset;
      offset += count / orderCount * 100;
      return `${fulfillmentColors[label]} ${start}% ${offset}%`;
    });
    status.innerHTML = counts.size ? `<div class="status-body">
      <div class="status-donut" aria-hidden="true" style="background:conic-gradient(${segments.join(',')})">
        <span><strong>${orderCount}</strong>Orders</span></div>
      <ul class="status-legend">${[...counts].map(([label, count]) =>
        `<li><span class="status-key" style="background:${fulfillmentColors[label]}"></span>
        <span>${label}</span><strong>${count}</strong><span>${(count / orderCount * 100).toFixed(0)}%</span></li>`).join('')}</ul></div>`
      : empty('ri-pie-chart-line', available ? 'No orders in this period' : 'Status unavailable',
        available ? 'Fulfillment activity will appear here.' : unavailable);

    const ranks = new Map((report?.top_products || []).map(product => [product.product_id, {
      name: product.name, units: product.units, amount: product.cents / 100
    }]));
    if (!report) paid.forEach(order => order.items.forEach(item => {
      if (!item.productId) return;
      const rank = ranks.get(item.productId) || { name: item.name, units: 0, amount: 0 };
      rank.units += item.qty;
      rank.amount += item.qty * item.price;
      ranks.set(item.productId, rank);
    }));
    document.getElementById('best-selling-products').innerHTML = ranks.size
      ? '<ul class="rank-list">' + [...ranks].sort((a, b) => b[1].units - a[1].units).slice(0, 4).map(([id, rank]) => {
        const product = AdminState.products.find(product => product.id === id);
        return `<li>${product?.image ? `<img src="${escapeHtml(product.image)}" alt="">` : ''}
          <div><strong>${escapeHtml(rank.name)}</strong><small>${rank.units} sold</small></div>
          <strong>${usd.format(rank.amount)}</strong></li>`;
      }).join('') + '</ul>'
      : empty('ri-shopping-bag-3-line', available ? 'No product sales to rank' : 'Product rankings unavailable',
        available ? 'Paid items linked to your catalog will appear here.' : unavailable);

    const tbody = document.getElementById('overview-recent-orders-tbody');
    tbody.innerHTML = orderFeed.length ? orderFeed.slice(0, 5).map(order => {
      const date = order.date ? new Date(order.date).toLocaleDateString('en-US', { timeZone: 'America/New_York' }) : '—';
      return `<tr><td data-label="Order"><strong>${escapeHtml(order.order_number)}</strong></td><td data-label="Customer">${escapeHtml(order.customer_name)}</td>
        <td data-label="Total"><strong>${usd.format(order.total)}</strong><small>${order.items.reduce((sum, item) => sum + item.qty, 0)} items</small></td>
        <td data-label="Payment"><span class="status-badge ${escapeHtml(order.payment_status)}">${escapeHtml(order.payment_status)}</span></td>
        <td data-label="Fulfillment"><span class="status-badge">${escapeHtml(order.fulfilment_status)}</span></td><td data-label="Date">${date}</td>
        <td data-label="Details"><button type="button" class="overview-link" data-order-ref="${escapeHtml(order.order_number)}">View</button></td></tr>`;
    }).join('') : `<tr><td colspan="7">${empty('ri-shopping-cart-2-line',
      AdminState.ordersAvailable ? 'No orders yet' : 'Recent orders unavailable',
      AdminState.ordersAvailable ? 'New orders will appear here.' : 'Check the workspace status and try again.')}</td></tr>`;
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
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" style="width: 44px; height: 44px; border-radius: 6px; object-fit: cover; border: 1px solid var(--admin-border);">
              <div>
                <strong style="color: var(--admin-text-main);">${escapeHtml(p.name)}</strong>
                <div style="font-size: 11.5px; color: var(--admin-text-dim);">Shade: <span style="color: var(--admin-gold);">${escapeHtml(p.shade)}</span></div>
              </div>
            </div>
          </td>
          <td><span class="btn-outline btn-sm" style="text-transform: capitalize;">${escapeHtml(p.category.replace('-', ' '))}</span></td>
          <td><del style="color: var(--admin-text-dim);">$${p.orig_price.toFixed(2)}</del></td>
          <td><strong style="color: var(--admin-gold); font-size: 14px;">$${p.price.toFixed(2)}</strong></td>
          <td><code style="color: var(--admin-text-muted); font-size: 12px;">${escapeHtml(p.sku)}</code></td>
          <td><span class="status-badge ${escapeHtml(p.status)}">${escapeHtml(p.status)}</span></td>
          <td>
            <strong style="color: ${p.stock <= 5 ? 'var(--admin-danger)' : 'var(--admin-text-main)'};">
              ${p.stock}
            </strong>
          </td>
          <td>
            <div style="display: flex; gap: 6px;">
              <button class="btn-outline btn-sm" data-record-action="editProduct" data-record="${escapeHtml(p.id)}" title="Edit" aria-label="Edit"><i class="ri-edit-line"></i></button>
              <button class="btn-outline btn-sm" data-record-action="duplicateProduct" data-record="${escapeHtml(p.id)}" title="Duplicate" aria-label="Duplicate"><i class="ri-file-copy-line"></i></button>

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
        setVariantOptions();
        document.getElementById('product-modal-title').textContent = 'Create New Product';
        modal.classList.add('active');
      });
    });

    document.querySelectorAll('.close-modal-btn').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.admin-modal-overlay').forEach(m => m.classList.remove('active'));
      });
    });

    document.getElementById('edit-prod-variant').addEventListener('change', event => {
      const product = AdminState.products.find(item => item.id === document.getElementById('edit-prod-id').value);
      setVariantFields(product?.variants.find(variant => variant.id === event.target.value));
    });
    document.getElementById('save-product-btn')?.addEventListener('click', event => {
      if (!document.getElementById('product-edit-form').reportValidity()) return;
      const field = id => document.getElementById(id).value.trim();
      const cents = value => value === '' ? null : Math.round(Number(value) * 100);
      const product = {
        name: field('edit-prod-title'), description: field('edit-prod-desc'),
        category: field('edit-prod-category'), sku: field('edit-prod-sku'),
        price_cents: cents(field('edit-prod-orig-price')), sale_price_cents: cents(field('edit-prod-price')),
        status: document.getElementById('edit-prod-archived').checked ? 'archived' :
          document.getElementById('edit-prod-published').checked ? 'published' : 'draft',
        featured: document.getElementById('edit-prod-featured').checked
      };
      const variant = {
        shade_name: field('edit-prod-shade'), color_hex: field('edit-prod-color'),
        sku: field('edit-prod-variant-sku'), price_override_cents: cents(field('edit-prod-override')),
        image_url: field('edit-prod-image')
      };
      void persistCommerce(event.currentTarget, () => saveProductRecord(
        field('edit-prod-id') || null, field('edit-prod-variant') || null, product, variant
      ), modal);
    });
  }

  // ========================================================================
  // 6. INVENTORY MANAGEMENT & ATOMIC ADJUSTMENT
  // ========================================================================
  function renderInventoryTable() {
    const tbody = document.getElementById('inventory-table-tbody');
    if (!tbody) return;

    let rows = '';
    inventoryEntries().forEach(p => {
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
              <span style="display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: ${/^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '#d4a373'}; border: 1px solid #fff;"></span>
              <strong>${escapeHtml(p.shade)}</strong>
            </div>
          </td>
          <td style="color: var(--admin-text-muted);">${escapeHtml(p.name)}</td>
          <td><strong>${p.stock}</strong> units</td>
          <td style="color: var(--admin-warning);">${p.reserved || 0} units</td>
          <td><strong style="color: ${avail <= 5 ? 'var(--admin-danger)' : 'var(--admin-success)'}; font-size: 14.5px;">${avail} units</strong></td>
          <td>5 units</td>
          <td><span class="status-badge ${statusClass}">${statusText}</span></td>
          <td>
            <button class="btn-outline btn-sm" data-record-action="openStockAdjust" data-record="${escapeHtml(p.variant_id)}" data-shade="${escapeHtml(p.shade)}" data-stock="${p.stock}">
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
    document.getElementById('save-stock-btn')?.addEventListener('click', event => {
      const variantId = document.getElementById('stock-adjust-variant-id').value;
      const previous = Number(document.getElementById('stock-adjust-expected').value);
      const quantity = document.getElementById('stock-adjust-qty').valueAsNumber;
      const reason = document.getElementById('stock-adjust-reason').value.trim();
      if (!Number.isInteger(quantity) || quantity < 0 || !reason) return;
      void persistCommerce(event.currentTarget, async () => {
        const saved = await supabaseClient.rpc('adjust_commerce_inventory', {
          p_variant_id: variantId, p_expected_quantity: previous, p_quantity: quantity, p_reason: reason
        });
        if (saved.error) throw new Error('Stock adjustment failed');
        const result = await supabaseClient.from('inventory').select('quantity').eq('variant_id', variantId).single();
        if (result.error || result.data?.quantity !== quantity) throw new Error('Stock readback did not match');
      }, stockModal);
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
      const matchSearch = o.order_number.toLowerCase().includes(searchTerm) || o.customer_name.toLowerCase().includes(searchTerm) || o.customer_email.toLowerCase().includes(searchTerm);
      const matchStatus = statusFilter === 'all' || o.payment_status === statusFilter || o.fulfilment_status === statusFilter;
      return matchSearch && matchStatus;
    });

    let rows = '';
    filtered.forEach(o => {
      rows += `
        <tr>
          <td><strong style="color: var(--admin-gold);">${escapeHtml(o.order_number)}</strong></td>
          <td><strong>${escapeHtml(o.customer_name)}</strong><br><small style="color: var(--admin-text-dim);">${escapeHtml(o.customer_phone)}</small></td>
          <td style="font-size: 12.5px; color: var(--admin-text-muted);">${escapeHtml(o.destination)}</td>
          <td><strong style="font-size: 14px;">$${o.total.toFixed(2)}</strong></td>
          <td style="font-size: 12.5px;">${escapeHtml(o.gateway)}</td>
          <td><span class="status-badge ${escapeHtml(o.payment_status)}">${escapeHtml(o.payment_status)}</span></td>
          <td>
            <select class="form-control" style="padding: 4px 8px; font-size: 12px; width: 125px;" aria-label="Fulfillment for ${escapeHtml(o.order_number)}" data-fulfillment-ref="${escapeHtml(o.order_number)}">
              <option value="unfulfilled" ${o.fulfilment_status === 'unfulfilled' ? 'selected' : ''}>Unfulfilled</option>
              <option value="processing" ${o.fulfilment_status === 'processing' ? 'selected' : ''}>Processing</option>
              <option value="shipped" ${o.fulfilment_status === 'shipped' ? 'selected' : ''}>Shipped</option>
              <option value="delivered" ${o.fulfilment_status === 'delivered' ? 'selected' : ''}>Delivered</option>
              <option value="cancelled" ${o.fulfilment_status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
            </select>
          </td>
          <td>
            <input type="text" class="form-control" style="padding: 4px 8px; font-size: 11.5px; width: 130px;" placeholder="Add Tracking" value="${escapeHtml(o.tracking_number || '')}" aria-label="Tracking for ${escapeHtml(o.order_number)}" data-tracking-ref="${escapeHtml(o.order_number)}">
          </td>
          <td>
            <button class="btn-outline btn-sm" data-record-action="printInvoice" data-record="${escapeHtml(o.order_number)}" title="Print Invoice / Packing Slip" aria-label="Print packing slip"><i class="ri-printer-line"></i></button>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = rows;
  }

  function initOrderHandlers() {
    document.getElementById('order-search-input')?.addEventListener('input', renderOrdersTable);
    document.getElementById('customers-table-tbody')?.addEventListener('click', event => {
      const customer = event.target.closest('[data-customer-orders]');
      if (!customer) return;
      const input = document.getElementById('order-search-input');
      input.value = customer.dataset.customerOrders;
      document.querySelector('.sidebar-nav [data-view="orders"]')?.click();
      renderOrdersTable();
      input.focus();
    });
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
          <td><span style="display: inline-block; width: 22px; height: 22px; border-radius: 50%; background-color: ${/^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '#d4a373'}; border: 1.5px solid var(--admin-gold);"></span></td>
          <td><strong>${escapeHtml(p.shade)}</strong></td>
          <td><code>${/^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '#d4a373'}</code></td>
          <td>${escapeHtml(p.name)}</td>
          <td><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.shade)}" style="width: 38px; height: 38px; border-radius: 4px; object-fit: cover;"></td>
          <td><button class="btn-outline btn-sm" data-record-action="editProduct" data-record="${escapeHtml(p.id)}">Edit Shade</button></td>
        </tr>
      `;
    });
    tbody.innerHTML = rows;
  }

  function renderCustomersTable() {
    const tbody = document.getElementById('customers-table-tbody');
    if (!tbody) return;

    let rows = '';
    AdminState.customers.forEach(c => {
      rows += `
        <tr>
          <td><strong>${escapeHtml(c.name)}</strong></td>
          <td>${escapeHtml(c.email)}</td>
          <td>${escapeHtml(c.phone)}</td>
          <td>${c.orders}</td>
          <td><strong style="color: var(--admin-gold);">${usd.format(c.spent_cents / 100)}</strong></td>
          <td>${escapeHtml(c.last_order)}</td>
          <td><button type="button" class="btn-outline btn-sm" data-customer-orders="${escapeHtml(c.email)}">Order History</button></td>
        </tr>
      `;
    });
    tbody.innerHTML = rows || '<tr><td colspan="7" style="text-align:center; padding: 20px;">No customers found.</td></tr>';
  }

  // ========================================================================
  // 8B. BLOG CMS & NOTIFICATIONS HANDLERS
  // ========================================================================
  function renderNotificationsIndicator() {
    const unreadCount = (AdminState.notifications || []).filter(n => !n.is_read).length;
    const dot = document.getElementById('notification-dot');
    if (dot) dot.style.display = unreadCount > 0 ? 'block' : 'none';
  }

  function renderNotificationsModal() {
    const body = document.getElementById('notifications-modal-body');
    if (!body) return;
    const list = AdminState.notifications || [];
    if (!list.length) {
      body.innerHTML = '<p style="color: var(--admin-text-muted);">No store notifications yet.</p>';
      return;
    }
    body.innerHTML = list.map(n => `
      <div style="padding: 12px; border: 1px solid var(--admin-border); border-radius: 8px; margin-bottom: 10px; background: ${n.is_read ? 'transparent' : 'var(--admin-gold-subtle)'};">
        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:4px;">
          <strong style="color: var(--admin-text-main);">${escapeHtml(n.title)}</strong>
          <small style="color: var(--admin-text-dim);">${escapeHtml((n.created_at || '').slice(0, 10))}</small>
        </div>
        <div style="font-size: 13px; color: var(--admin-text-muted);">${escapeHtml(n.message)}</div>
      </div>
    `).join('');
  }

  function initNotificationHandlers() {
    document.getElementById('notifications-btn')?.addEventListener('click', () => {
      renderNotificationsModal();
      document.getElementById('notifications-modal')?.classList.add('active');
    });
    document.getElementById('mark-all-alerts-read-btn')?.addEventListener('click', async event => {
      if (!supabaseClient) return;
      const unreadIds = AdminState.notifications.filter(n => !n.is_read).map(n => n.id);
      if (!unreadIds.length) return;
      await persistCommerce(event.currentTarget, async () => {
        const { data, error } = await supabaseClient.from('notifications').update({ is_read: true })
          .in('id', unreadIds).select('id');
        if (error || data?.length !== unreadIds.length) throw new Error('Notifications could not be updated.');
      });
      renderNotificationsModal();
    });
  }

  function renderBlogTable() {
    const tbody = document.getElementById('blog-posts-tbody');
    if (!tbody) return;
    if (!AdminState.blogPosts.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 24px; color: var(--admin-text-dim);">No blog articles loaded yet. Click "New Article" to draft one.</td></tr>';
      return;
    }
    tbody.innerHTML = AdminState.blogPosts.map(b => `
      <tr>
        <td><strong>${escapeHtml(b.title)}</strong><br><small style="color: var(--admin-text-dim);">/${escapeHtml(b.slug)}</small></td>
        <td>Esthetics &amp; Beauty</td>
        <td style="font-size: 12.5px; color: var(--admin-text-muted);">${escapeHtml((b.published_at || b.created_at || '').slice(0, 10))}</td>
        <td><span class="status-badge ${escapeHtml(b.status)}">${escapeHtml(b.status)}</span></td>
        <td>${escapeHtml(b.author_name || 'Lisa Nicole')}</td>
        <td>
          <button type="button" class="btn-outline btn-sm" data-record-action="editBlogPost" data-record="${escapeHtml(b.id)}" aria-label="Edit article ${escapeHtml(b.title)}"><i class="ri-edit-line" aria-hidden="true"></i></button>
        </td>
      </tr>
    `).join('');
  }

  function initBlogHandlers() {
    const modal = document.getElementById('blog-modal');
    document.getElementById('new-blog-post-btn')?.addEventListener('click', () => {
      document.getElementById('blog-edit-form')?.reset();
      document.getElementById('edit-blog-id').value = '';
      document.getElementById('blog-modal-title').textContent = 'Create New Article';
      modal?.classList.add('active');
    });

    document.getElementById('save-blog-btn')?.addEventListener('click', async event => {
      const id = document.getElementById('edit-blog-id').value;
      const title = document.getElementById('edit-blog-title').value.trim();
      const rawSlug = document.getElementById('edit-blog-slug').value.trim();
      const status = document.getElementById('edit-blog-status').value;
      const excerpt = document.getElementById('edit-blog-excerpt').value.trim();
      const content = document.getElementById('edit-blog-content').value.trim();
      if (!title || !content) {
        alert('Article title and content are required.');
        return;
      }
      const slug = rawSlug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const record = { title, slug, excerpt, content, status, author_name: 'Lisa Nicole' };

      await persistCommerce(event.currentTarget, async () => {
        if (!supabaseClient) throw new Error('Article storage is unavailable.');
        const query = supabaseClient.from('blog_posts');
        const result = await (id ? query.update(record).eq('id', id) : query.insert(record)).select('id').single();
        if (result.error || !result.data) throw new Error('The article could not be saved.');
      }, modal);
    });
  }

  function initSettingsHandler() {
    const form = document.getElementById('store-settings-form');
    if (!form) return;
    form.querySelectorAll('input, textarea, button, select').forEach(control => { control.disabled = true; });
    form.addEventListener('submit', event => event.preventDefault());
  }

  // ========================================================================
  // 9. CSV EXPORTS
  // ========================================================================
  function exportOrdersCSV() {
    let csv = 'Order Number,Customer Name,Email,Phone,Destination,Total,Payment Status,Fulfillment Status,Tracking,Date\n';
    AdminState.orders.forEach(o => {
      csv += `"${escapeHtml(o.order_number)}","${escapeHtml(o.customer_name)}","${o.customer_email}","${escapeHtml(o.customer_phone)}","${escapeHtml(o.destination)}",${o.total},"${escapeHtml(o.payment_status)}","${o.fulfilment_status}","${escapeHtml(o.tracking_number || '')}","${o.date}"\n`;
    });
    downloadCSV(csv, `lisa-nicole-orders-${Date.now()}.csv`);
  }

  function exportInventoryCSV() {
    let csv = 'Product ID,Product Name,Shade Name,Color Hex,SKU,Physical Stock,Reserved Stock,Available Stock\n';
    AdminState.products.forEach(p => {
      csv += `"${p.id}","${escapeHtml(p.name)}","${escapeHtml(p.shade)}","${/^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '#d4a373'}","${escapeHtml(p.sku)}",${p.stock},${p.reserved || 0},${p.stock - (p.reserved || 0)}\n`;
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

  function initRecordActions() {
    const workspace = document.getElementById('admin-app-root');
    const actions = {
      editProduct: button => AdminActions.editProduct(button.dataset.record),
      duplicateProduct: button => AdminActions.duplicateProduct(button.dataset.record),

      openStockAdjust: button => AdminActions.openStockAdjust(
        button.dataset.record, button.dataset.shade, Number(button.dataset.stock)
      ),
      printInvoice: button => AdminActions.printInvoice(button.dataset.record),
      editBlogPost: button => AdminActions.editBlogPost(button.dataset.record)
    };
    workspace.addEventListener('click', event => {
      const button = event.target.closest('[data-record-action]');
      if (AdminState.currentUser && button && Object.hasOwn(actions, button.dataset.recordAction)) {
        actions[button.dataset.recordAction](button);
      }
    });
    workspace.addEventListener('change', event => {
      const input = event.target;
      if (!AdminState.currentUser) return;
      const reference = input.dataset.fulfillmentRef || input.dataset.trackingRef;
      const order = AdminState.orders.find(item => item.order_number === reference);
      if (!order) return;
      const status = input.dataset.fulfillmentRef ? input.value : order.fulfilment_status;
      const tracking = input.dataset.trackingRef ? input.value.trim() : order.tracking_number;
      void persistCommerce(input, async () => {
        const saved = await supabaseClient.rpc('update_commerce_fulfillment', {
          p_order_id: order.id, p_expected_status: order.fulfilment_status,
          p_expected_tracking: order.tracking_number || null, p_new_status: status, p_tracking: tracking || null
        });
        if (saved.error) throw new Error('Fulfillment save failed');
        const result = await supabaseClient.from('orders').select('fulfilment_status,tracking_number').eq('id', order.id).single();
        if (result.error || result.data?.fulfilment_status !== status ||
            (result.data.tracking_number || '') !== tracking) throw new Error('Order readback did not match');
      });
    });
  }

  // Global Actions API for inline button triggers
  window.AdminActions = {
    editProduct: function (id) {
      const p = AdminState.products.find(x => x.id === id);
      if (!p) return;
      document.getElementById('edit-prod-id').value = p.id;
      document.getElementById('edit-prod-title').value = p.name;
      document.getElementById('edit-prod-desc').value = p.description || '';
      document.getElementById('edit-prod-featured').checked = Boolean(p.featured);
      document.getElementById('edit-prod-category').value = p.category;
      document.getElementById('edit-prod-sku').value = p.sku;
      document.getElementById('edit-prod-price').value = p.price;
      document.getElementById('edit-prod-orig-price').value = p.orig_price;
      setVariantOptions(p);
      document.getElementById('edit-prod-published').checked = p.status === 'published';
      document.getElementById('edit-prod-archived').checked = p.status === 'archived';
      document.getElementById('product-modal-title').textContent = 'Edit Product';
      document.getElementById('product-modal').classList.add('active');
    },
    duplicateProduct: function (id) {
      this.editProduct(id);
      document.getElementById('edit-prod-id').value = '';
      document.getElementById('edit-prod-title').value += ' (Copy)';
      document.getElementById('edit-prod-sku').value = '';
      document.getElementById('edit-prod-variant-sku').value = '';
      document.getElementById('edit-prod-variant').replaceChildren(new Option('New shade', ''));
      document.getElementById('edit-prod-published').checked = false;
      document.getElementById('edit-prod-archived').checked = false;
      document.getElementById('product-modal-title').textContent = 'Duplicate Product';
    },
    openStockAdjust: function (id, shade, currentStock) {
      document.getElementById('stock-adjust-variant-id').value = id;
      document.getElementById('stock-adjust-expected').value = currentStock;
      document.getElementById('stock-modal-item-name').textContent = shade;
      document.getElementById('stock-adjust-qty').value = currentStock;
      document.getElementById('stock-modal').classList.add('active');
    },
    openOrderDetails: async function (orderNumber) {
      const order = AdminState.orders.find(record => record.order_number === orderNumber);
      if (!order) return;
      const modal = document.getElementById('order-details-modal');
      document.getElementById('order-details-heading').textContent = `Order ${order.order_number}`;
      document.getElementById('order-details-body').innerHTML = `
        <dl class="order-summary">
          <div><dt>Customer</dt><dd>${escapeHtml(order.customer_name)}</dd></div>
          <div><dt>Payment</dt><dd>${escapeHtml(order.payment_status)}</dd></div>
          <div><dt>Fulfillment</dt><dd>${escapeHtml(order.fulfilment_status)}</dd></div>
          <div><dt>Total</dt><dd>${usd.format(order.total)}</dd></div>
          <div><dt>Tracking</dt><dd>${escapeHtml(order.tracking_number || 'Pending')}</dd></div>
        </dl>
        <ul class="rank-list">${order.items.map(item => `<li><div><strong>${escapeHtml(item.name)}</strong>
          <small>${item.qty} × ${usd.format(item.price)}</small></div></li>`).join('')}</ul>
        <details class="order-history"><summary>Order history</summary>
          <div role="status">Loading order history…</div></details>
        <button type="button" class="btn-outline btn-sm order-print">Print packing slip</button>`;
      modal.querySelector('.order-print').onclick = () => this.printInvoice(orderNumber);
      modal.classList.add('active');
      const history = modal.querySelector('.order-history div');
      try {
        const result = await supabaseClient.from('order_status_history')
          .select('new_payment_status,new_fulfilment_status,notes,created_at')
          .eq('order_id', order.id).order('created_at', { ascending: false }).limit(50);
        if (result.error || !Array.isArray(result.data)) throw new Error('History unavailable');
        history.replaceChildren();
        if (!result.data.length) history.textContent = 'No recorded changes.';
        else {
          const list = document.createElement('ul');
          for (const entry of result.data) {
            const row = document.createElement('li');
            const changes = [entry.new_payment_status, entry.new_fulfilment_status, entry.notes].filter(Boolean);
            row.textContent = [new Date(entry.created_at).toLocaleString(), ...changes].join(' · ');
            list.append(row);
          }
          history.append(list);
        }
      } catch {
        history.textContent = 'Order history is currently unavailable.';
      }
    },
    editBlogPost: function (id) {
      const b = AdminState.blogPosts.find(x => String(x.id) === String(id));
      if (!b) return;
      document.getElementById('edit-blog-id').value = b.id;
      document.getElementById('edit-blog-title').value = b.title || '';
      document.getElementById('edit-blog-slug').value = b.slug || '';
      document.getElementById('edit-blog-status').value = b.status || 'published';
      document.getElementById('edit-blog-excerpt').value = b.excerpt || '';
      document.getElementById('edit-blog-content').value = b.content || '';
      document.getElementById('blog-modal-title').textContent = 'Edit Article';
      document.getElementById('blog-modal')?.classList.add('active');
    },
    printInvoice: function (orderNumber) {
      const o = AdminState.orders.find(x => x.order_number === orderNumber);
      if (!o) return;
      const win = window.open('', '_blank');
      if (!win) return;
      win.document.write(`
        <html>
          <head>
            <title>Invoice #${escapeHtml(o.order_number)} - Lisa Nicole NY</title>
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
              <div><strong>PACKING SLIP &amp; INVOICE</strong><br>Order: ${escapeHtml(o.order_number)}<br>Date: ${escapeHtml(o.date)}</div>
            </div>
            <div class="meta">
              <strong>Ship To:</strong><br>
              ${escapeHtml(o.customer_name)}<br>
              ${escapeHtml(o.destination)}<br>
              ${escapeHtml(o.customer_phone)}
            </div>
            <table>
              <thead>
                <tr><th>Item</th><th>Shade</th><th>Qty</th><th>Price</th><th>Total</th></tr>
              </thead>
              <tbody>
                ${o.items.map(i => `<tr><td>${escapeHtml(i.name)}</td><td>${escapeHtml(i.shade)}</td><td>${i.qty}</td><td>$${i.price.toFixed(2)}</td><td>$${(i.price * i.qty).toFixed(2)}</td></tr>`).join('')}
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
