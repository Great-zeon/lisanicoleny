/**
 * Lisa Nicole NY - E-Commerce Shop & Cart Handler
 * Standalone client-side shopping cart with interactive Fenty-style shade swatches,
 * Local cart persistence and shopping bag UI.
 */

(function () {
  'use strict';

  // Cart Storage Key
  const STORAGE_KEY = 'lisa_ny_shop_cart_v1';

  // State
  let cart = [];
  let cartOpener = null;
  let priorOverflow = '';

  // Initialize on DOM Ready
  document.addEventListener('DOMContentLoaded', function () {
    initStagingIndicator();
    loadCart();
    initCartDrawerUI();
    initSwatchSelectors();
    initCategoryFilters();
    updateCartUI();
    if (getPublicConfig().catalogEnabled) void loadPublishedCatalog();
    if (getPublicConfig().sandboxCheckoutEnabled) initSandboxCheckout();
  });

  // ==========================================
  // STAGING ENVIRONMENT IDENTIFICATION & BANNER
  // ==========================================
  function getPublicConfig() {
    return window.LN_PUBLIC_CONFIG || {
      deployContext: 'unconfigured',
      branch: 'unconfigured',
      resolvedEnv: 'unconfigured',
      isStaging: true,
      stripePublishableKey: null,
      paypalClientId: null,
      paypalEnvironment: 'unconfigured'
    };
  }

  function isStagingEnvironment() {
    const cfg = getPublicConfig();
    if (cfg.resolvedEnv === 'production' && cfg.isStaging === false) {
      const host = (window.location.hostname || '').toLowerCase();
      // Even if built as prod, guard localhost/preview hosts defensively on UI banner
      return host === 'localhost' || host === '127.0.0.1' || host.includes('netlify.app') || host.startsWith('staging.');
    }
    return true;
  }

  function escapeHtml(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initStagingIndicator() {
    // Removed per owner preference: sandbox mode is understood and top reminder banner is disabled.
    return;
  }

  // ==========================================
  // EXACT SHADE TO PRODUCT IMAGE MAPPING TABLE
  // ==========================================
  const SHADE_IMAGE_MAP = {
    'Candy Apple': 'assets/images/lisa/lip1 (13).jpeg',
    'Candy Apple Lip Liner': 'assets/images/lisa/lip1 (13).jpeg',
    'Honey Love': 'assets/images/lisa/lip1 (8).jpeg',
    'Honey Love Lip Liner': 'assets/images/lisa/lip1 (8).jpeg',
    'Narcissist': 'assets/images/lisa/lip1 (10).jpeg',
    'Narcissist Lip Liner': 'assets/images/lisa/lip1 (10).jpeg',
    'Cupids Bow': 'assets/images/lisa/lip1 (8).jpeg',
    'Cupids Bow Lip Liner': 'assets/images/lisa/lip1 (8).jpeg',
    'Chestnut': 'assets/images/lisa/lip1 (12).jpeg',
    'Chestnut Lip Liner': 'assets/images/lisa/lip1 (12).jpeg',
    'Strawberry Rose': 'assets/images/lisa/lip1 (1).jpeg',
    'Maple': 'assets/images/lisa/lip1 (6).jpeg',
    'Caramel': 'assets/images/lisa/lip1 (7).jpeg',
    'Ruby Red': 'assets/images/lisa/lip1 (3).jpeg',
    'Sand': 'assets/images/lisa/lip1 (7).jpeg',
    'Lilac': 'assets/images/lisa/lip1 (4).jpeg',
    'Scarlet': 'assets/images/lisa/lip1 (11).jpeg',
    'Unbutton': 'assets/images/lisa/lip1 (6).jpeg',
    'Lip Oils': 'assets/images/lisa/lip1 (9).jpeg',
    'Berry Sweet': 'assets/images/lisa/lip1 (2).jpeg',
    'Roxanne': 'assets/images/lisa/lip1 (3).jpeg',
    'Pink Satin': 'assets/images/lisa/lip1 (4).jpeg',
    'Frost': 'assets/images/lisa/lip1 (5).jpeg',
    'Glosses and Lipsticks and Lip oil set': 'assets/images/lisa/lip1 (12).jpeg',
    'Ultimate Lip Liners': 'assets/images/lisa/lip1 (10).jpeg',
    'Glass Slippers': 'assets/images/lisa/lip1 (9).jpeg',
    'Glass Slippers - Lip Oils': 'assets/images/lisa/lip1 (9).jpeg'
  };

  /**
   * Resolve Exact Product Image for a Shade
   */
  function getShadeImage(shadeName, fallbackImg) {
    if (shadeName && SHADE_IMAGE_MAP[shadeName]) {
      return SHADE_IMAGE_MAP[shadeName];
    }
    if (fallbackImg && !fallbackImg.includes('service/') && !fallbackImg.includes('portfolio/') && !fallbackImg.includes('thumb')) {
      return fallbackImg;
    }
    return 'assets/images/lisa/lip1 (1).jpeg';
  }

  /**
   * Load Cart from LocalStorage & Sanitize Image URLs
   */
  function loadCart() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      cart = stored ? JSON.parse(stored) : [];
      
      // Auto-sanitize cart items to guarantee exact shade image mapping
      cart.forEach(item => {
        if (!item.variantId) item.image = getShadeImage(item.shadeName, item.image);
      });
    } catch (e) {
      console.error('Failed to load cart from storage', e);
      cart = [];
    }
  }

  /**
   * Save Cart to LocalStorage
   */
  function saveCart() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      console.error('Failed to save cart to storage', e);
    }
    updateCartUI();
  }

  /**
   * Initialize Swatch Selection (Fenty Beauty Style)
   */
  function initSwatchSelectors() {
    document.body.addEventListener('click', function (e) {
      const swatch = e.target.closest('.shade-swatch');
      if (!swatch) return;

      const productCard = swatch.closest('.product-card, .product-quick-view-container');
      if (!productCard) return;

      // 1. Remove active state from all sibling swatches
      const allSwatches = productCard.querySelectorAll('.shade-swatch');
      allSwatches.forEach(s => s.classList.remove('active'));

      // 2. Add active state to clicked swatch
      swatch.classList.add('active');

      // 3. Extract swatch data & resolve exact shade product image
      const shadeName = swatch.dataset.shadeName || 'Default';
      const shadeColor = swatch.dataset.shadeColor || '#d4a373';
      const swatchImg = getShadeImage(shadeName, swatch.dataset.productImg);

      // 4. Update Shade Name Text Label
      const shadeLabel = productCard.querySelector('.selected-shade-name');
      if (shadeLabel) {
        shadeLabel.textContent = shadeName;
      }

      // 5. Update Main Product Image to match selected shade
      const mainImg = productCard.querySelector('.product-main-img');
      if (mainImg) {
        mainImg.src = swatchImg;
      }

      // 6. Update Add to Cart Button Data Attributes
      const addBtn = productCard.querySelector('.btn-add-to-cart');
      if (addBtn) {
        addBtn.dataset.itemShade = shadeName;
        addBtn.dataset.itemShadeColor = shadeColor;
        addBtn.dataset.itemImg = swatchImg;
      }
    });

    // Add to Cart Button Click Handler
    document.body.addEventListener('click', function (e) {
      const addBtn = e.target.closest('.btn-add-to-cart');
      if (!addBtn) return;

      e.preventDefault();
      
      const productCard = addBtn.closest('.product-card, .product-quick-view-container');
      const id = addBtn.dataset.itemId || 'item-' + Date.now();
      const name = addBtn.dataset.itemName || 'Lip Product';
      const price = parseFloat(addBtn.dataset.itemPrice || '7.00');
      const origPrice = parseFloat(addBtn.dataset.itemOrigPrice || '10.00');
      const shadeName = addBtn.dataset.itemShade || 'Default';
      const shadeColor = addBtn.dataset.itemShadeColor || '#d4a373';
      
      const img = addBtn.dataset.variantId ? addBtn.dataset.itemImg : getShadeImage(shadeName, addBtn.dataset.itemImg);

      addToCart({
        id: id,
        variantId: addBtn.dataset.variantId || null,
        name: name,
        price: price,
        origPrice: origPrice,
        shadeName: shadeName,
        shadeColor: shadeColor,
        image: img,
        quantity: 1
      });

      // Button feedback animation (WCAG AA contrast with white text)
      const origText = addBtn.innerHTML;
      addBtn.innerHTML = `<i class="ri-check-line" aria-hidden="true"></i> Added (${escapeHtml(shadeName)})`;
      addBtn.style.backgroundColor = '#047857';
      addBtn.style.color = '#ffffff';

      setTimeout(function () {
        addBtn.innerHTML = origText;
        addBtn.style.backgroundColor = '';
        addBtn.style.color = '';
      }, 1500);

      // Open Cart Drawer
      openCartDrawer();
    });
  }

  /**
   * Add Item to Cart
   */
  function addToCart(item) {
    // Unique key combines item ID and selected shade name
    const itemKey = `${item.id}_${item.shadeName}`;
    const existingIndex = cart.findIndex(i => item.variantId
      ? i.variantId === item.variantId : `${i.id}_${i.shadeName}` === itemKey);

    if (existingIndex > -1) {
      cart[existingIndex].quantity += 1;
    } else {
      cart.push({
        ...item,
        key: itemKey
      });
    }

    saveCart();
    
    // Toast Alert if Swal available
    if (typeof Swal !== 'undefined') {
      const Toast = Swal.mixin({
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true
      });
      Toast.fire({
        icon: 'success',
        title: `Added "${item.name} (${item.shadeName})" to Bag`
      });
    }
  }

  /**
   * Remove Item from Cart
   */
  function removeFromCart(itemKey) {
    cart = cart.filter(i => (i.key || `${i.id}_${i.shadeName}`) !== itemKey);
    saveCart();
  }

  /**
   * Update Quantity
   */
  function updateQuantity(itemKey, delta) {
    const item = cart.find(i => (i.key || `${i.id}_${i.shadeName}`) === itemKey);
    if (!item) return;

    item.quantity += delta;
    if (item.quantity <= 0) {
      removeFromCart(itemKey);
    } else {
      saveCart();
    }
  }

  function catalogImage(value) {
    if (!value) return '';
    try {
      const parsed = new URL(value, location.href);
      if (parsed.origin === location.origin && parsed.pathname.startsWith('/assets/')) return parsed.href;
      if (parsed.protocol === 'https:') return parsed.href;
    } catch {}
    return '';
  }

  async function loadPublishedCatalog() {
    const grid = document.querySelector('.shop-products-section .row.g-4');
    if (!grid) return;
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Loading the catalog…';
    grid.replaceChildren(status);
    const config = getPublicConfig();
    try {
      if (!config.supabaseUrl || !config.supabaseAnonKey) throw new Error('Catalog is unavailable');
      const response = await fetch(new URL('/rest/v1/rpc/read_published_catalog', config.supabaseUrl), {
        method: 'POST', headers: { apikey: config.supabaseAnonKey, 'Content-Type': 'application/json' }, body: '{}'
      });
      if (!response.ok) throw new Error('Catalog request failed');
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error('Invalid catalog response');

      const group = new Map();
      for (const row of rows) {
        if (!group.has(row.product_id)) group.set(row.product_id, []);
        group.get(row.product_id).push(row);
      }
      const filterSlugs = {
        'lip-glosses': 'lip-gloss', 'lip-liners': 'lip-liner', 'lip-oils': 'lip-oil',
        lipsticks: 'lipstick', 'sets-bundles': 'bundle'
      };
      grid.replaceChildren();
      document.querySelector('.shop-filter-btn[data-filter="all"]').textContent = `All Products (${group.size})`;
      for (const variants of group.values()) {
        const first = variants[0];
        const wrapper = document.createElement('article');
        wrapper.className = 'col-xl-4 col-lg-4 col-md-6 col-sm-12 shop-product-item';
        wrapper.dataset.category = filterSlugs[first.category] || '';
        wrapper.innerHTML = `<div class="product-card">
          <div class="product-img-wrap"><img class="product-main-img" alt="" loading="lazy" decoding="async" hidden></div>
          <h3 class="product-title">${escapeHtml(first.name)}</h3>
          ${first.description ? `<p>${escapeHtml(first.description)}</p>` : ''}
          <div class="product-price-box"><span class="current-price"></span></div>
          <label class="swatch-section">Shade <select aria-label="Shade for ${escapeHtml(first.name)}"></select></label>
          <div class="product-card-footer"><button type="button" class="btn-add-to-cart"></button></div>
        </div>`;
        const select = wrapper.querySelector('select');
        for (const variant of variants) {
          select.add(new Option(variant.shade_name + (variant.available ? '' : ' · Out of stock'), variant.variant_id));
        }
        function renderVariant() {
          const variant = variants.find(record => record.variant_id === select.value);
          const image = catalogImage(variant.image_url);
          const picture = wrapper.querySelector('img');
          picture.hidden = !image;
          if (image) picture.src = image;
          wrapper.querySelector('.current-price').textContent = '$' + (variant.price_cents / 100).toFixed(2);
          const add = wrapper.querySelector('button');
          add.disabled = !variant.available;
          add.textContent = variant.available ? 'Add to Bag' : 'Out of stock';
          Object.assign(add.dataset, {
            itemId: variant.variant_id, variantId: variant.variant_id, itemName: variant.name,
            itemPrice: variant.price_cents / 100, itemOrigPrice: variant.regular_price_cents / 100,
            itemShade: variant.shade_name, itemShadeColor: variant.color_hex, itemImg: image
          });
        }
        select.addEventListener('change', renderVariant);
        renderVariant();
        grid.append(wrapper);
      }
      if (!group.size) {
        status.textContent = 'No products are available right now.';
        grid.append(status);
      }
      const variants = new Map(rows.map(row => [row.variant_id, row]));
      const productSlugs = new Map();
      for (const row of rows) {
        const key = row.slug + '\n' + row.shade_name;
        productSlugs.set(key, productSlugs.has(key) ? null : row);
      }
      for (const item of cart) {
        const record = item.variantId ? variants.get(item.variantId) : productSlugs.get(item.id + '\n' + item.shadeName);
        item.unavailable = !record?.available;
        if (record) Object.assign(item, {
          variantId: record.variant_id, price: record.price_cents / 100, name: record.name,
          shadeName: record.shade_name, image: catalogImage(record.image_url)
        });
      }
      saveCart();
    } catch {
      status.textContent = 'The catalog is temporarily unavailable. Please try again later.';
      grid.replaceChildren(status);
    }
  }

  /**
   * Initialize Category Filters
   */
  function initCategoryFilters() {
    const filterBtns = document.querySelectorAll('.shop-filter-btn');
    if (!filterBtns.length) return;

    filterBtns.forEach(btn => {
      btn.addEventListener('click', function () {
        const filter = this.dataset.filter || 'all';

        filterBtns.forEach(b => b.classList.remove('active'));
        this.classList.add('active');

        const items = document.querySelectorAll('.shop-product-item');
        items.forEach(item => {
          if (filter === 'all' || item.dataset.category === filter) {
            item.style.display = 'block';
            item.classList.add('animate-fadeIn');
          } else {
            item.style.display = 'none';
          }
        });
      });
    });
  }

  function initSandboxCheckout() {
    const cfg = getPublicConfig();
    if (cfg.resolvedEnv !== 'staging' || cfg.paypalEnvironment !== 'sandbox' || !cfg.paypalClientId) return;
    const notice = document.querySelector('.cart-shipping-notice');
    if (!notice) return;
    notice.removeAttribute('role');
    notice.innerHTML = `
      <strong>PayPal sandbox checkout</strong>
      <form id="sandbox-checkout-form">
        <label>Test name <input name="name" required maxlength="120" autocomplete="off"></label>
        <label>Test email <input name="email" required maxlength="254" type="email" autocomplete="off"></label>
        <label>Test street address <input name="address" required maxlength="200" autocomplete="off"></label>
        <label>Test city <input name="city" required maxlength="100" autocomplete="off"></label>
        <label>State <input name="state" required pattern="[A-Z]{2}" maxlength="2" autocomplete="off"></label>
        <label>ZIP code <input name="postal_code" required pattern="[0-9]{5}(-[0-9]{4})?" autocomplete="off"></label>
      </form>
      <p id="sandbox-checkout-status" role="status"></p>
      <div id="sandbox-paypal-buttons"></div>
      <button type="button" id="sandbox-capture-retry" hidden>Check payment status</button>`;

    const storageKey = 'lisa_sandbox_checkout';
    const form = document.getElementById('sandbox-checkout-form');
    const status = document.getElementById('sandbox-checkout-status');
    const retry = document.getElementById('sandbox-capture-retry');
    const buttons = document.getElementById('sandbox-paypal-buttons');
    let active = null;
    try { active = JSON.parse(sessionStorage.getItem(storageKey)); } catch { /* Storage may be unavailable. */ }
    retry.hidden = !active?.approved;
    buttons.hidden = Boolean(active?.approved);
    form.addEventListener('submit', event => event.preventDefault());

    async function checkoutRequest(endpoint, payload) {
      const response = await fetch('/.netlify/functions/' + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { ok: response.ok, data: await response.json() };
    }

    async function checkPayment() {
      if (!active?.approved || retry.disabled) return;
      retry.disabled = true;
      status.textContent = 'Checking payment…';
      try {
        const { data } = await checkoutRequest('paypal-capture-order', {
          checkoutId: active.checkoutId, sessionSecret: active.sessionSecret
        });
        if (data.status === 'paid') {
          status.textContent = 'Sandbox payment confirmed.';
          sessionStorage.removeItem(storageKey);
          active = null;
          retry.hidden = true;
          return;
        }
        if (['declined', 'cancelled', 'expired'].includes(data.status)) {
          const messages = {
            declined: 'Sandbox payment was declined.',
            cancelled: 'Sandbox checkout was cancelled.',
            expired: 'The stock hold expired. Start a new sandbox checkout.'
          };
          status.textContent = messages[data.status];
          sessionStorage.removeItem(storageKey);
          active = null;
          retry.hidden = true;
          buttons.hidden = false;
          return;
        }
        if (['stock_review', 'capture_mismatch', 'capture_conflict', 'review'].includes(data.status)) {
          status.textContent = 'Your sandbox payment needs staff review.';
          return;
        }
        status.textContent = data.status === 'pending' ? 'Sandbox payment is pending.' :
          'Payment could not be confirmed. Check its status again before starting another checkout.';
      } catch {
        status.textContent = 'Payment status is currently unavailable. Try checking again.';
      } finally {
        retry.disabled = false;
      }
    }
    retry.addEventListener('click', checkPayment);

    const sdk = document.createElement('script');
    const sdkUrl = new URL('https://www.paypal.com/sdk/js');
    sdkUrl.search = new URLSearchParams({ 'client-id': cfg.paypalClientId, currency: 'USD', components: 'buttons' });
    sdk.src = sdkUrl.href;
    sdk.onerror = () => { status.textContent = 'PayPal Sandbox could not load.'; };
    sdk.onload = () => {
      if (!window.paypal) return;
      window.paypal.Buttons({
        async createOrder() {
          if (!form.reportValidity()) throw new Error('Test shipping details are required.');
          if (!cart.length || cart.some(item => !item.variantId)) throw new Error('Add staging catalog items to the bag.');
          const items = cart.map(item => ({ variant_id: item.variantId, quantity: item.quantity }));
          const buyer = Object.fromEntries(new FormData(form));
          const bytes = new TextEncoder().encode(JSON.stringify({ items, buyer }));
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const requestDigest = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
          if (!active || requestDigest !== active.requestDigest) {
            active = {
              checkoutId: crypto.randomUUID(), approved: false, requestDigest,
              sessionSecret: Array.from(crypto.getRandomValues(new Uint8Array(32)), value =>
                value.toString(16).padStart(2, '0')).join('')
            };
            sessionStorage.setItem(storageKey, JSON.stringify(active));
          }
          const { ok, data } = await checkoutRequest('paypal-create-order', {
            checkoutId: active.checkoutId, sessionSecret: active.sessionSecret, items, buyer
          });
          if (!ok || !data.orderID) {
            if (typeof data.error === 'string') status.textContent = data.error;
            throw new Error('Sandbox checkout is unavailable.');
          }
          return data.orderID;
        },
        async onApprove() {
          active.approved = true;
          sessionStorage.setItem(storageKey, JSON.stringify(active));
          buttons.hidden = true;
          retry.hidden = false;
          await checkPayment();
        },
        onCancel() { status.textContent = 'Sandbox checkout was cancelled. You can try again.'; },
        onError() {
          if (!status.textContent) status.textContent = 'Sandbox checkout could not continue. Check the bag and test shipping details.';
        }
      }).render(buttons).catch(() => { status.textContent = 'PayPal Sandbox could not display its buttons.'; });
    };
    document.head.append(sdk);
  }

  /**
   * Initialize Dynamic Cart Drawer HTML & Event Listeners
   */
  function initCartDrawerUI() {
    // Inject Drawer Markup into Body if not exists
    if (!document.getElementById('shop-cart-drawer')) {
      const drawerHtml = `
        <div id="shop-cart-overlay" class="shop-cart-overlay" aria-hidden="true"></div>
        <div id="shop-cart-drawer" class="shop-cart-drawer" inert role="dialog" aria-modal="true" aria-labelledby="cart-drawer-heading">
          <div class="cart-drawer-header">
            <div class="cart-drawer-title">
              <h5 id="cart-drawer-heading">Your Shopping Bag</h5>
              <span id="cart-drawer-count-badge" class="cart-badge">0 items</span>
            </div>
            <button type="button" id="cart-drawer-close" class="cart-close-btn" aria-label="Close shopping bag">&times;</button>
          </div>

          <div id="cart-drawer-body" class="cart-drawer-body">
            <!-- Dynamic Cart Items Rendered Here -->
          </div>

          <div class="cart-drawer-footer">
            <div class="cart-summary-row">
              <span>Subtotal:</span>
              <strong id="cart-subtotal-val">$0.00</strong>
            </div>
            <div class="cart-shipping-notice" role="status">
              <strong>Online checkout is temporarily unavailable</strong>
              <p>Your bag is saved on this device. You can keep browsing and return to it later.</p>
            </div>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML('beforeend', drawerHtml);
    }

    // Drawer Event Listeners
    const closeBtn = document.getElementById('cart-drawer-close');
    const overlay = document.getElementById('shop-cart-overlay');

    if (closeBtn) closeBtn.addEventListener('click', closeCartDrawer);
    if (overlay) overlay.addEventListener('click', closeCartDrawer);
    const drawer = document.getElementById('shop-cart-drawer');
    document.addEventListener('keydown', function (event) {
      if (!drawer?.classList.contains('open')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCartDrawer();
      }
      if (event.key !== 'Tab') return;
      const controls = [...drawer.querySelectorAll('a[href], button:not([disabled]):not([hidden]), input:not([disabled]), iframe')];
      const first = controls[0];
      const last = controls.at(-1);
      if (!drawer.contains(document.activeElement) || (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    });

    // Open Trigger from navbar bag icons
    document.querySelectorAll('.open-cart-drawer-trigger').forEach(trigger => {
      trigger.setAttribute('aria-controls', 'shop-cart-drawer');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.addEventListener('click', function (e) {
        e.preventDefault();
        openCartDrawer();
      });
    });

    // Cart Quantity & Removal Event Delegation inside Drawer Body
    const drawerBody = document.getElementById('cart-drawer-body');
    if (drawerBody) {
      drawerBody.addEventListener('click', function (e) {
        const itemKey = e.target.closest('[data-cart-item-key]')?.dataset.cartItemKey;
        if (!itemKey) return;

        if (e.target.closest('.qty-minus-btn')) {
          updateQuantity(itemKey, -1);
        } else if (e.target.closest('.qty-plus-btn')) {
          updateQuantity(itemKey, 1);
        } else if (e.target.closest('.item-remove-btn')) {
          removeFromCart(itemKey);
        }
      });
    }

  }

  /**
   * Open Cart Drawer
   */
  function openCartDrawer() {
    const drawer = document.getElementById('shop-cart-drawer');
    const overlay = document.getElementById('shop-cart-overlay');
    if (!drawer || drawer.classList.contains('open')) return;
    cartOpener = document.activeElement;
    priorOverflow = document.body.style.overflow;
    drawer.inert = false;
    drawer.classList.add('open');
    overlay?.classList.add('open');
    document.body.style.overflow = 'hidden';
    document.querySelectorAll('.open-cart-drawer-trigger').forEach(trigger => trigger.setAttribute('aria-expanded', 'true'));
    document.getElementById('cart-drawer-close')?.focus({ preventScroll: true });
  }

  /**
   * Close Cart Drawer
   */
  function closeCartDrawer() {
    const drawer = document.getElementById('shop-cart-drawer');
    const overlay = document.getElementById('shop-cart-overlay');
    if (!drawer?.classList.contains('open')) return;
    drawer.classList.remove('open');
    drawer.inert = true;
    overlay?.classList.remove('open');
    document.body.style.overflow = priorOverflow;
    document.querySelectorAll('.open-cart-drawer-trigger').forEach(trigger => trigger.setAttribute('aria-expanded', 'false'));
    cartOpener?.focus({ preventScroll: true });
  }

  /**
   * Update Cart UI & Render Items
   */
  function updateCartUI() {
    const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    // 1. Update Badge Counts on Navbar & Drawer
    document.querySelectorAll('.cart-badge-count').forEach(el => {
      el.textContent = totalCount;
      el.style.display = totalCount > 0 ? 'inline-block' : 'none';
    });

    const drawerBadge = document.getElementById('cart-drawer-count-badge');
    if (drawerBadge) drawerBadge.textContent = `${totalCount} item${totalCount === 1 ? '' : 's'}`;

    // 2. Update Subtotal & Draft Shipping
    const subtotalEl = document.getElementById('cart-subtotal-val');
    if (subtotalEl) subtotalEl.textContent = `$${subtotal.toFixed(2)}`;
    // 3. Render Cart Drawer Body
    const drawerBody = document.getElementById('cart-drawer-body');
    if (!drawerBody) return;

    if (cart.length === 0) {
      drawerBody.innerHTML = `
        <div class="cart-empty-state">
          <div class="empty-bag-icon"><i class="ri-shopping-bag-3-line" aria-hidden="true"></i></div>
          <p>Your shopping bag is empty.</p>
          <a href="shop.html" class="wiondefault-btn btn-sm mt-2">Browse Shop</a>
        </div>
      `;
      return;
    }


    let itemsHtml = '';
    cart.forEach(item => {
      const safeName = escapeHtml(item.name);
      const safeShade = escapeHtml(item.shadeName);
      const key = escapeHtml(item.key || `${item.id}_${item.shadeName}`);
      const lineTotal = (item.price * item.quantity).toFixed(2);
      itemsHtml += `
        <div class="cart-item-row" data-cart-item-key="${key}">
          <div class="cart-item-img-wrap">
            <img src="${escapeHtml(item.image)}" alt="${safeName}">
          </div>
          <div class="cart-item-details">
            <h6 class="cart-item-title">${safeName}</h6>
            <div class="cart-item-shade-tag">
              <span class="shade-dot" style="background-color: ${escapeHtml(item.shadeColor)};"></span>
              <small>${safeShade}</small>
            </div>
            <div class="cart-item-price-line">
              <span>$${item.price.toFixed(2)}</span>
              ${item.origPrice > item.price ? `<del class="text-muted ms-1">$${item.origPrice.toFixed(2)}</del>` : ''}
            </div>
            <div class="cart-item-controls">
              <div class="qty-btn-group">
                <button type="button" class="qty-btn qty-minus-btn" aria-label="Decrease quantity of ${safeName}" title="Decrease">-</button>
                <span class="qty-val">${item.quantity}</span>
                <button type="button" class="qty-btn qty-plus-btn" aria-label="Increase quantity of ${safeName}" title="Increase">+</button>
              </div>
              <button type="button" class="item-remove-btn" aria-label="Remove ${safeName} from bag" title="Remove item">&times;</button>
            </div>
          </div>
          ${item.unavailable ? '<small>Currently unavailable</small>' : ''}
          <div class="cart-item-line-total">
            $${lineTotal}
          </div>
        </div>
      `;
    });

    drawerBody.innerHTML = itemsHtml;
  }

  // Expose global methods if needed
  window.LisaShopCart = {
    openDrawer: openCartDrawer,
    closeDrawer: closeCartDrawer,
    addToCart: addToCart
  };
})();
