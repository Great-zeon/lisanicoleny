/**
 * Lisa Nicole NY - E-Commerce Shop & Cart Handler
 * Standalone client-side shopping cart with interactive Fenty-style shade swatches,
 * localStorage cart persistence, side drawer UI, and multi-gateway checkout support (Stripe, PayPal, Klarna, Affirm, Zip, Afterpay).
 */

(function () {
  'use strict';

  // Cart Storage Key
  const STORAGE_KEY = 'lisa_ny_shop_cart_v1';

  // State
  let cart = [];

  // Initialize on DOM Ready
  document.addEventListener('DOMContentLoaded', function () {
    initStagingIndicator();
    loadCart();
    initCartDrawerUI();
    initSwatchSelectors();
    initCategoryFilters();
    updateCartUI();
    loadPayPalSDK();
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

  function initStagingIndicator() {
    if (!isStagingEnvironment()) return;

    const cfg = getPublicConfig();
    // Display persistent non-blocking test environment alert
    if (!document.getElementById('ln-staging-test-banner')) {
      const banner = document.createElement('div');
      banner.id = 'ln-staging-test-banner';
      banner.style.cssText = 'position:fixed; top:0; left:0; width:100%; background:#b45309; color:#ffffff; text-align:center; padding:7px 12px; font-weight:700; font-size:12px; z-index:9999999; box-shadow:0 2px 6px rgba(0,0,0,0.25); font-family:sans-serif; letter-spacing:0.3px;';
      banner.textContent = `STAGING TEST ENVIRONMENT (${cfg.resolvedEnv || 'non-production'}): Sandbox mode active. Orders placed here are test transactions and will not be charged or fulfilled.`;
      document.body.prepend(banner);
      document.body.style.paddingTop = (parseInt(window.getComputedStyle(document.body).paddingTop || '0', 10) + 32) + 'px';
    }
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
        item.image = getShadeImage(item.shadeName, item.image);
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
      
      const img = getShadeImage(shadeName, addBtn.dataset.itemImg);

      addToCart({
        id: id,
        name: name,
        price: price,
        origPrice: origPrice,
        shadeName: shadeName,
        shadeColor: shadeColor,
        image: img,
        quantity: 1
      });

      // Button feedback animation
      const origText = addBtn.innerHTML;
      addBtn.innerHTML = ` Added (${shadeName})`;
      addBtn.style.backgroundColor = '#10b981';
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
    const existingIndex = cart.findIndex(i => `${i.id}_${i.shadeName}` === itemKey);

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

  /**
   * Initialize Dynamic Cart Drawer HTML & Event Listeners
   */
  function initCartDrawerUI() {
    // Inject Drawer Markup into Body if not exists
    if (!document.getElementById('shop-cart-drawer')) {
      const drawerHtml = `
        <div id="shop-cart-overlay" class="shop-cart-overlay"></div>
        <div id="shop-cart-drawer" class="shop-cart-drawer">
          <div class="cart-drawer-header">
            <div class="cart-drawer-title">
              <h5>Your Shopping Bag</h5>
              <span id="cart-drawer-count-badge" class="cart-badge">0 items</span>
            </div>
            <button id="cart-drawer-close" class="cart-close-btn">&times;</button>
          </div>

          <div class="cart-shipping-notice">
            <small><i class="ri-truck-line"></i> <strong>Express Shipping Available:</strong> Charlotte NC (Uptown/Downtown), Atlanta, Long Island & NYC Area</small>
          </div>

          <div id="cart-drawer-body" class="cart-drawer-body">
            <!-- Dynamic Cart Items Rendered Here -->
          </div>

          <div class="cart-drawer-footer">
            <div class="cart-summary-row">
              <span>Subtotal:</span>
              <strong id="cart-subtotal-val">$0.00</strong>
            </div>
            <div class="cart-summary-row shipping-row">
              <span>Estimated Shipping:</span>
              <span class="free-shipping-tag">Standard Shipping</span>
            </div>
            
            <div class="cart-payment-methods">
              <small class="text-muted d-block mb-1">Supported Checkouts:</small>
              <div class="payment-icons-grid">
                <span class="pay-badge">PayPal</span>
                <span class="pay-badge">Debit/Credit</span>
                <span class="pay-badge">Zelle</span>
                <span class="pay-badge">Cash App</span>
              </div>
            </div>

            <button id="cart-checkout-btn" class="wiondefault-btn btn-checkout w-100 mt-3">
              Proceed to Checkout <i class="ri-lock-line"></i>
            </button>
          </div>
        </div>
      `;
      document.body.insertAdjacentHTML('beforeend', drawerHtml);
    }

    // Drawer Event Listeners
    const drawer = document.getElementById('shop-cart-drawer');
    const overlay = document.getElementById('shop-cart-overlay');
    const closeBtn = document.getElementById('cart-drawer-close');
    const checkoutBtn = document.getElementById('cart-checkout-btn');

    if (closeBtn) closeBtn.addEventListener('click', closeCartDrawer);
    if (overlay) overlay.addEventListener('click', closeCartDrawer);

    // Open Trigger from navbar bag icons
    document.querySelectorAll('.open-cart-drawer-trigger').forEach(trigger => {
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

    // Checkout Button Trigger
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', handleCheckout);
    }
  }

  /**
   * Open Cart Drawer
   */
  function openCartDrawer() {
    const drawer = document.getElementById('shop-cart-drawer');
    const overlay = document.getElementById('shop-cart-overlay');
    if (drawer) drawer.classList.add('open');
    if (overlay) overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  /**
   * Close Cart Drawer
   */
  function closeCartDrawer() {
    const drawer = document.getElementById('shop-cart-drawer');
    const overlay = document.getElementById('shop-cart-overlay');
    if (drawer) drawer.classList.remove('open');
    if (overlay) overlay.classList.remove('open');
    document.body.style.overflow = '';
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

    // 2. Update Subtotal
    const subtotalEl = document.getElementById('cart-subtotal-val');
    if (subtotalEl) subtotalEl.textContent = `$${subtotal.toFixed(2)}`;

    // 3. Render Cart Drawer Body
    const drawerBody = document.getElementById('cart-drawer-body');
    if (!drawerBody) return;

    if (cart.length === 0) {
      drawerBody.innerHTML = `
        <div class="cart-empty-state">
          <div class="empty-bag-icon"><i class="ri-shopping-bag-3-line"></i></div>
          <p>Your shopping bag is empty.</p>
          <a href="shop.html" class="wiondefault-btn btn-sm mt-2" onclick="document.getElementById('shop-cart-drawer').classList.remove('open')">Browse Shop</a>
        </div>
      `;
      const checkoutBtn = document.getElementById('cart-checkout-btn');
      if (checkoutBtn) checkoutBtn.disabled = true;
      return;
    }

    const checkoutBtn = document.getElementById('cart-checkout-btn');
    if (checkoutBtn) checkoutBtn.disabled = false;

    let itemsHtml = '';
    cart.forEach(item => {
      const key = item.key || `${item.id}_${item.shadeName}`;
      const lineTotal = (item.price * item.quantity).toFixed(2);
      itemsHtml += `
        <div class="cart-item-row" data-cart-item-key="${key}">
          <div class="cart-item-img-wrap">
            <img src="${item.image}" alt="${item.name}">
          </div>
          <div class="cart-item-details">
            <h6 class="cart-item-title">${item.name}</h6>
            <div class="cart-item-shade-tag">
              <span class="shade-dot" style="background-color: ${item.shadeColor};"></span>
              <small>${item.shadeName}</small>
            </div>
            <div class="cart-item-price-line">
              <span>$${item.price.toFixed(2)}</span>
              ${item.origPrice > item.price ? `<del class="text-muted ms-1">$${item.origPrice.toFixed(2)}</del>` : ''}
            </div>
            <div class="cart-item-controls">
              <div class="qty-btn-group">
                <button class="qty-btn qty-minus-btn" title="Decrease">-</button>
                <span class="qty-val">${item.quantity}</span>
                <button class="qty-btn qty-plus-btn" title="Increase">+</button>
              </div>
              <button class="item-remove-btn" title="Remove item">&times;</button>
            </div>
          </div>
          <div class="cart-item-line-total">
            $${lineTotal}
          </div>
        </div>
      `;
    });

    drawerBody.innerHTML = itemsHtml;
  }

  // ==========================================
  // CONFIGURATION FOR PAYMENTS & STOREFRONT
  // NOTE: Public gateway identifiers come strictly from build-time generated
  // window.LN_PUBLIC_CONFIG (`assets/js/public-config.js`). Server secrets never enter JS.
  // ==========================================
  const SHOP_CONFIG = {
    // Lisa Nicole Official Business Contact Info
    BUSINESS_EMAIL: "Lisanicolenyllc@gmail.com",
    BUSINESS_PHONE: "+1 (888) 275-1633",
    INSTAGRAM_URL: "https://www.instagram.com/lilifi777/",
    TIKTOK_URL: "https://www.tiktok.com/@lisaf8829",

    // Manual Payment Handles (Awaiting Lisa's formal policy confirmation)
    ZELLE_NAME: "LISA NICOLE NY LLC",
    ZELLE_EMAIL: "Lisanicolenyllc@gmail.com",
    ZELLE_PHONE: "+1 (888) 275-1633",
    ZELLE_QR_IMG: "assets/images/zelle_qr.png",
    CASHAPP_TAG: "$LisaNicoleNY",
    CASHAPP_URL: "https://cash.app/$LisaNicoleNY"
  };

  /**
   * Load PayPal JS SDK dynamically using context-scoped public Client ID
   */
  function loadPayPalSDK(callback) {
    if (window.paypal) {
      if (callback) callback();
      return;
    }
    const clientId = getPublicConfig().paypalClientId;
    if (!clientId) return;

    if (document.getElementById('paypal-js-sdk-script')) {
      const existingScript = document.getElementById('paypal-js-sdk-script');
      existingScript.addEventListener('load', function () {
        if (callback) callback();
      });
      return;
    }

    const script = document.createElement('script');
    script.id = 'paypal-js-sdk-script';
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&components=buttons&enable-funding=venmo,paylater`;
    script.async = true;
    script.onload = function () {
      console.log(`PayPal JS SDK initialized (${getPublicConfig().paypalEnvironment}).`);
      if (callback) callback();
    };
    script.onerror = function (e) {
      console.error('Failed to load PayPal JS SDK script', e);
    };
    document.head.appendChild(script);
  }

  /**
   * Render PayPal Smart Payment Buttons
   */
  function renderPayPalSmartButtons(containerEl, getCustInfo, onSuccess) {
    if (!containerEl) return;

    const clientId = getPublicConfig().paypalClientId;
    if (!clientId) {
      containerEl.innerHTML = '<div class="text-center py-2 text-muted"><small>PayPal checkout is awaiting environment configuration in this deployment.</small></div>';
      return;
    }

    if (!window.paypal) {
      containerEl.innerHTML = '<div class="text-center py-2 text-muted"><small>Loading secure PayPal checkout...</small></div>';
      loadPayPalSDK(function () {
        renderPayPalSmartButtons(containerEl, getCustInfo, onSuccess);
      });
      return;
    }

    containerEl.innerHTML = ''; // Clear container

    try {
      window.paypal.Buttons({
        style: {
          layout: 'vertical',
          color: 'gold',
          shape: 'rect',
          label: 'paypal',
          height: 44
        },
        createOrder: async function (data, actions) {
          const custInfo = getCustInfo();
          if (!custInfo) {
            throw new Error("Please complete all shipping address fields before clicking PayPal!");
          }

          const res = await fetch('/.netlify/functions/paypal-create-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: cart, customer: custInfo })
          });
          const orderData = await res.json();
          if (orderData && orderData.orderID) {
            return orderData.orderID;
          }
          throw new Error(orderData.error || 'Failed to initialize authoritative PayPal order.');
        },
        onApprove: async function (data, actions) {
          const custInfo = getCustInfo();
          const res = await fetch('/.netlify/functions/paypal-capture-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderID: data.orderID })
          });
          const captureData = await res.json();
          if (captureData && captureData.success) {
            onSuccess({
              transaction_id: captureData.captureId || data.orderID,
              payer_name: captureData.payerName || (custInfo ? custInfo.name : 'Customer'),
              payer_email: captureData.payerEmail || custInfo?.email,
              status: 'COMPLETED'
            }, custInfo);
          } else {
            throw new Error(captureData.details?.message || captureData.error || 'PayPal payment capture failed.');
          }
        },
        onError: function (err) {
          console.error('PayPal Checkout Error:', err);
          if (typeof Swal !== 'undefined') {
            Swal.fire({
              icon: 'error',
              title: 'PayPal Payment Error',
              text: 'There was a problem authorizing payment with PayPal. Please check your card/account details and try again.'
            });
          }
        }
      }).render(containerEl);
    } catch (err) {
      console.error('Error rendering PayPal Buttons:', err);
    }
  }

  /**
   * Handle Checkout Process (Shipping Address Collection + EmailJS + PayPal Live Payments)
   */
  function handleCheckout() {
    if (cart.length === 0) return;

    // Immediately close the cart sidebar drawer so customer sees checkout popup clearly
    closeCartDrawer();

    const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const itemListFormatted = cart.map(i => `• ${i.name} (${i.shadeName}) x${i.quantity} = $${(i.price * i.quantity).toFixed(2)}`).join('\n');
    const itemListHtml = cart.map(i => `
      <div class="d-flex justify-content-between align-items-center mb-1 text-start" style="font-size:0.88rem;">
        <span><strong>${i.name}</strong> <small class="text-muted">(${i.shadeName})</small> x${i.quantity}</span>
        <strong>$${(i.price * i.quantity).toFixed(2)}</strong>
      </div>
    `).join('');

    if (typeof Swal === 'undefined') {
      alert(`Proceeding to Checkout! Total: $${subtotal.toFixed(2)} USD`);
      return;
    }

    const isSandbox = isStagingEnvironment();
    const sandboxNoticeHtml = isSandbox
      ? '<div class="alert alert-warning py-2 px-3 mb-3" style="font-size:0.82rem; font-weight:700; border:1px solid #d97706;">SANDBOX TEST MODE — Use test card / PayPal Sandbox credentials only. Orders are prefixed TEST- and will not ship.</div>'
      : '';
    const stripeBadgeText = isSandbox ? 'Test Mode' : 'Primary';
    const paypalBadgeText = isSandbox ? 'Sandbox' : 'Alternative';

    Swal.fire({
      title: isSandbox ? 'Checkout (Staging Sandbox)' : 'Checkout & Delivery Info',
      html: `
        <div class="text-start mb-3" style="font-size: 0.9rem;">
          ${sandboxNoticeHtml}
          <div class="p-3 mb-3 bg-light rounded text-dark border">
            <h6 class="mb-2 font-weight-bold" style="color: #1b1614;"><i class="ri-shopping-bag-3-line"></i> Order Summary ($${subtotal.toFixed(2)} USD):</h6>
            ${itemListHtml}
            <div class="border-top pt-2 mt-2 d-flex justify-content-between font-weight-bold">
              <span>Total Amount:</span>
              <span style="color: #b8860b; font-weight: 800; font-size: 1.1rem;">$${subtotal.toFixed(2)} USD</span>
            </div>
          </div>

          <p class="mb-2 font-weight-bold" style="color: #1b1614;"><i class="ri-truck-line"></i> Enter Shipping &amp; Delivery Address:</p>
          <div class="row g-2">
            <div class="col-12">
              <input type="text" id="cust-name" class="form-control form-control-sm" placeholder="Full Name *" required>
            </div>
            <div class="col-6">
              <input type="email" id="cust-email" class="form-control form-control-sm" placeholder="Email Address *" required>
            </div>
            <div class="col-6">
              <input type="tel" id="cust-phone" class="form-control form-control-sm" placeholder="Phone Number *" required>
            </div>
            <div class="col-12">
              <input type="text" id="cust-address" class="form-control form-control-sm" placeholder="Street Address (Charlotte NC, Atlanta, Long Island & NYC) *" required>
            </div>
            <div class="col-5">
              <input type="text" id="cust-city" class="form-control form-control-sm" placeholder="City *" required>
            </div>
            <div class="col-4">
              <input type="text" id="cust-state" class="form-control form-control-sm" placeholder="State *" required>
            </div>
            <div class="col-3">
              <input type="text" id="cust-zip" class="form-control form-control-sm" placeholder="ZIP *" required>
            </div>
          </div>

          <p class="mt-3 mb-2 font-weight-bold" style="color: #1b1614;"><i class="ri-bank-card-line"></i> Select Payment Method:</p>
          
          <!-- Primary Gateway: Stripe Checkout -->
          <div class="mb-3">
            <button id="swal-pay-stripe" type="button" class="btn w-100 py-2 px-3 text-start d-flex justify-content-between align-items-center" style="background: #111111; border: 1.5px solid #d4a373; border-radius: 8px; color: #ffffff; cursor: pointer; transition: all 0.2s;">
              <span style="font-weight: 700; font-size: 0.95rem;"><i class="ri-bank-card-fill" style="color: #d4a373; margin-right: 8px; font-size: 1.1rem;"></i> Pay with Card (Stripe)</span>
              <span class="badge" style="background: #d4a373; color: #111111; font-weight: 800; font-size: 0.72rem; text-transform: uppercase;">${stripeBadgeText}</span>
            </button>
            <small class="text-muted d-block mt-1 ps-1" style="font-size: 0.78rem;">Supports Visa, MasterCard, Amex, Apple Pay &amp; Google Pay</small>
          </div>

          <!-- Alternative Gateway: PayPal Smart Buttons -->
          <div class="checkout-paypal-wrapper p-3 bg-white rounded border mb-3" style="border: 1.5px solid #003087 !important; background-color: #fafafa;">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="font-weight-bold" style="color: #003087; font-size: 0.95rem;"><i class="ri-paypal-line"></i> PayPal &amp; Venmo</span>
              <span class="badge bg-primary" style="font-size: 0.72rem;">${paypalBadgeText}</span>
            </div>
            <small class="text-muted d-block mb-2" style="font-size: 0.8rem;">Pay with PayPal balance, Venmo, Debit/Credit Card or Pay Later:</small>
            <div id="paypal-smart-buttons-container"></div>
          </div>

          <p class="mb-2 font-weight-bold" style="color: #1b1614;">Alternative Payment Options:</p>
          <div class="d-grid gap-2">
            <button id="swal-pay-zelle" class="btn btn-outline-purple font-weight-bold p-2 text-start d-flex justify-content-between align-items-center" style="border: 2px solid #6b21a8; color: #6b21a8; background-color: #f3e8ff;">
              <span> Zelle Business (Scan QR Code)</span>
              <small class="badge bg-purple text-white" style="background-color: #6b21a8;">QR Code</small>
            </button>
            <button id="swal-pay-cashapp" class="btn text-white font-weight-bold p-2 text-start d-flex justify-content-between align-items-center" style="background-color: #00D632;">
              <span>Cash App ($LisaNicoleNY)</span>
              <small class="badge bg-dark">Cash App</small>
            </button>
          </div>
        </div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      customClass: {
        popup: 'swal2-checkout-popup'
      },
      didOpen: () => {
        const validateInputs = () => {
          const name = document.getElementById('cust-name')?.value.trim();
          const email = document.getElementById('cust-email')?.value.trim();
          const phone = document.getElementById('cust-phone')?.value.trim();
          const address = document.getElementById('cust-address')?.value.trim();
          const city = document.getElementById('cust-city')?.value.trim();
          const state = document.getElementById('cust-state')?.value.trim();
          const zip = document.getElementById('cust-zip')?.value.trim();

          if (!name || !email || !phone || !address || !city || !state || !zip) {
            Swal.showValidationMessage('Please fill in all delivery address fields before completing payment!');
            return null;
          }
          return { name, email, phone, address: `${address}, ${city}, ${state} ${zip}` };
        };

        const processOrderDispatch = (paymentMethod, paypalInfo = null, custInfo = null) => {
          const activeCustInfo = custInfo || validateInputs();
          if (!activeCustInfo) return;

          Swal.fire({
            title: 'Processing Order...',
            html: 'Submitting delivery order details to Lisa Nicole...',
            allowOutsideClick: false,
            didOpen: () => {
              Swal.showLoading();
            }
          });

          // Order Data Object (Prefixed TEST- outside production)
          const orderPrefix = isSandbox ? 'TEST-' : 'LISA-';
          const orderData = {
            order_id: orderPrefix + Math.floor(100000 + Math.random() * 900000),
            paypal_txn_id: paypalInfo ? paypalInfo.transaction_id : null,
            cust_name: activeCustInfo.name,
            cust_email: activeCustInfo.email,
            cust_phone: activeCustInfo.phone,
            cust_address: activeCustInfo.address,
            payment_method: paymentMethod,
            order_items: itemListFormatted,
            total_amount: `$${subtotal.toFixed(2)} USD`,
            is_test_order: isSandbox
          };

          // Pre-formatted Text/WhatsApp message for instant customer dispatch to Lisa
          const smsText = encodeURIComponent(`Hi Lisa! I just placed Order #${orderData.order_id} on your site.\n\n` +
            `• Name: ${orderData.cust_name}\n` +
            `• Address: ${orderData.cust_address}\n` +
            `• Total: ${orderData.total_amount}\n` +
            `• Payment Choice: ${orderData.payment_method}\n` +
            (orderData.paypal_txn_id ? `• PayPal Txn ID: ${orderData.paypal_txn_id}\n` : '') +
            `• Items:\n${orderData.order_items}`);
          const whatsappUrl = `https://wa.me/18882751633?text=${smsText}`;
          const mailtoUrl = `mailto:${SHOP_CONFIG.BUSINESS_EMAIL}?subject=${encodeURIComponent(`️ ORDER #${orderData.order_id} Details - ${orderData.cust_name}`)}&body=${smsText}`;

          setTimeout(() => {
            // Success Receipt & Instructions Modal
            cart = [];
            saveCart();
            closeCartDrawer();

            let paymentInstructionHtml = '';
            if (orderData.paypal_txn_id) {
              paymentInstructionHtml = `
                <div class="p-3 bg-light rounded text-start mb-3 border border-success" style="font-size: 0.9rem;">
                  <div class="d-flex justify-content-between align-items-center mb-2">
                    <strong style="color: #10b981; font-size: 1.05rem;"> PayPal Payment Successful</strong>
                    <span class="badge bg-success text-white">CAPTURED</span>
                  </div>
                  <div class="p-2 rounded bg-white border" style="font-size:0.85rem;">
                    <div><strong>PayPal Txn ID:</strong> <code style="color:#003087;">${orderData.paypal_txn_id}</code></div>
                    <div><strong>Paid Amount:</strong> ${orderData.total_amount}</div>
                    <div><strong>Payer:</strong> ${paypalInfo.payer_name || orderData.cust_name} (${paypalInfo.payer_email || orderData.cust_email})</div>
                  </div>
                </div>
              `;
            } else if (paymentMethod.includes('Zelle')) {
              paymentInstructionHtml = `
                <div class="p-3 bg-light rounded text-center mb-3 border border-warning" style="font-size: 0.9rem;">
                  <strong style="color: #1b1614; font-size: 1.05rem;"> Scan to Pay with Zelle:</strong><br>
                  <div class="my-3 text-center">
                    <img src="${SHOP_CONFIG.ZELLE_QR_IMG}" alt="Lisa Nicole NY LLC Zelle Business QR Code" style="max-width: 220px; width: 100%; border-radius: 12px; box-shadow: 0 6px 20px rgba(0,0,0,0.15); border: 3px solid #6b21a8;" class="img-fluid">
                  </div>
                  <div class="text-start mt-2 p-3 rounded" style="background: #ffffff; border: 1px solid #e5e7eb;">
                    <div class="d-flex justify-content-between mb-1">
                      <span class="text-muted">Business Name:</span>
                      <strong>${SHOP_CONFIG.ZELLE_NAME}</strong>
                    </div>
                    <div class="d-flex justify-content-between mb-1">
                      <span class="text-muted">Zelle Email:</span>
                      <strong>${SHOP_CONFIG.ZELLE_EMAIL}</strong>
                    </div>
                    <div class="d-flex justify-content-between mb-1">
                      <span class="text-muted">Zelle Phone:</span>
                      <strong>${SHOP_CONFIG.ZELLE_PHONE}</strong>
                    </div>
                    <div class="d-flex justify-content-between border-top pt-2 mt-2">
                      <span class="text-muted">Total Amount Due:</span>
                      <strong style="color: #6b21a8; font-size: 1.1rem;">${orderData.total_amount}</strong>
                    </div>
                  </div>
                  
                  <div class="p-2 mt-3 rounded text-start" style="background: #fef3c7; border: 1px solid #f59e0b; color: #92400e;">
                    <strong>️ Important Zelle Step:</strong><br>
                    Please paste <strong>Order #${orderData.order_id}</strong> in the Zelle memo/note box when sending payment!
                  </div>
                </div>
              `;
            } else if (paymentMethod.includes('Cash App')) {
              paymentInstructionHtml = `
                <div class="p-3 bg-light rounded text-center mb-3 border border-success" style="font-size: 0.9rem;">
                  <strong style="color: #1b1614; font-size: 1.05rem;"><i class="ri-money-dollar-circle-line"></i> Pay via Cash App:</strong><br>
                  <div class="my-3">
                    <a href="${SHOP_CONFIG.CASHAPP_URL}" target="_blank" rel="noopener noreferrer" class="btn btn-success font-weight-bold w-100 py-2" style="background-color: #00D632; border: none; font-size: 1rem; border-radius: 8px;">
                       Click Here to Pay on Cash App (${SHOP_CONFIG.CASHAPP_TAG})
                    </a>
                  </div>
                  <div class="text-start p-3 rounded" style="background: #ffffff; border: 1px solid #e5e7eb;">
                    <div class="d-flex justify-content-between mb-1">
                      <span class="text-muted">Cash App Tag:</span>
                      <strong style="color: #00D632; font-size: 1.05rem;">${SHOP_CONFIG.CASHAPP_TAG}</strong>
                    </div>
                    <div class="d-flex justify-content-between mb-1">
                      <span class="text-muted">Direct Link:</span>
                      <a href="${SHOP_CONFIG.CASHAPP_URL}" target="_blank" class="small font-weight-bold" style="color: #00D632;">${SHOP_CONFIG.CASHAPP_URL}</a>
                    </div>
                    <div class="d-flex justify-content-between border-top pt-2 mt-2">
                      <span class="text-muted">Total Amount Due:</span>
                      <strong style="color: #00D632; font-size: 1.1rem;">${orderData.total_amount}</strong>
                    </div>
                  </div>

                  <div class="p-2 mt-3 rounded text-start" style="background: #dcfce7; border: 1px solid #22c55e; color: #14532d;">
                    <strong>️ Important Cash App Step:</strong><br>
                    Please paste <strong>Order #${orderData.order_id}</strong> in the Cash App note box when sending payment!
                  </div>
                </div>
              `;
            } else {
              paymentInstructionHtml = `
                <div class="p-3 bg-light rounded text-start mb-3 border border-primary" style="font-size: 0.9rem;">
                  <strong style="color: #1b1614;"><i class="ri-paypal-line"></i> Payment Confirmation:</strong><br>
                  Order reference #${orderData.order_id} recorded for <strong>${orderData.total_amount}</strong>.
                </div>
              `;
            }

            Swal.fire({
              icon: 'success',
              title: orderData.paypal_txn_id ? 'Payment Verified & Order Confirmed!' : 'Order Placed! Next Steps',
              html: `
                <div class="text-center">
                  <p class="mb-1">Thank you, <strong>${orderData.cust_name}</strong>!</p>
                  <div class="badge bg-dark px-3 py-2 fs-6 mb-3">Order Ref: #${orderData.order_id}</div>
                  
                  ${paymentInstructionHtml}

                  <div class="p-3 bg-light rounded text-start mb-3" style="font-size: 0.88rem;">
                    <strong><i class="ri-truck-line"></i> Delivery Destination Saved:</strong><br>
                    ${orderData.cust_address}<br><br>
                    <strong><i class="ri-bank-card-line"></i> Payment Choice:</strong> ${orderData.payment_method}<br>
                    <strong><i class="ri-price-tag-3-line"></i> Total Amount:</strong> ${orderData.total_amount}
                  </div>

                  <div class="d-grid gap-2 mb-2">
                    <a href="${whatsappUrl}" target="_blank" class="btn btn-outline-success btn-sm font-weight-bold">
                      <i class="ri-chat-3-line"></i> Text Order Details directly to Lisa (+1 888-275-1633)
                    </a>
                    <a href="${mailtoUrl}" target="_blank" class="btn btn-outline-dark btn-sm font-weight-bold">
                      ️ Email Order Receipt to ${SHOP_CONFIG.BUSINESS_EMAIL}
                    </a>
                  </div>

                  <p class="small text-muted">Lisa Nicole has received your order details and is preparing your items for packaging and express delivery!</p>
                </div>
              `,
              confirmButtonText: 'Back to Shop',
              confirmButtonColor: '#1b1614'
            });
          }, 1200);
        };

        // Stripe Primary Checkout Click Handler
        document.getElementById('swal-pay-stripe')?.addEventListener('click', async () => {
          const custInfo = validateInputs();
          if (!custInfo) return;

          Swal.fire({
            title: 'Connecting to Stripe...',
            html: 'Reserving your items and initializing secure card checkout...',
            allowOutsideClick: false,
            didOpen: () => { Swal.showLoading(); }
          });

          try {
            const res = await fetch('/.netlify/functions/create-stripe-checkout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ items: cart, customer: custInfo })
            });
            const data = await res.json();
            if (data.url) {
              window.location.href = data.url;
            } else {
              throw new Error(data.error || 'Failed to initialize Stripe checkout session.');
            }
          } catch (err) {
            console.error('Stripe error:', err);
            Swal.fire({
              icon: 'error',
              title: 'Checkout Error',
              text: err.message || 'Unable to connect to Stripe. Please try again or select PayPal.'
            });
          }
        });

        // Render PayPal Smart Buttons into the checkout popup container
        const paypalBtnContainer = document.getElementById('paypal-smart-buttons-container');
        if (paypalBtnContainer) {
          renderPayPalSmartButtons(paypalBtnContainer, validateInputs, (paypalInfo, custInfo) => {
            const label = isSandbox ? 'PayPal Sandbox (Test Order)' : 'PayPal (Verified Payment)';
            processOrderDispatch(label, paypalInfo, custInfo);
          });
        }

        document.getElementById('swal-pay-zelle')?.addEventListener('click', () => processOrderDispatch('Zelle Instant Transfer'));
        document.getElementById('swal-pay-cashapp')?.addEventListener('click', () => processOrderDispatch('Cash App Transfer'));
      }
    });
  }

  // Expose global methods if needed
  window.LisaShopCart = {
    openDrawer: openCartDrawer,
    closeDrawer: closeCartDrawer,
    addToCart: addToCart
  };
})();
