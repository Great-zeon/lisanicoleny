/* Mobile navigation and independently operable submenu disclosures. */
(function () {
  const menu = document.querySelector('.wionmenu-wrapper');
  if (!menu) return;
  const toggles = [...document.querySelectorAll('.wionmenu-toggle')];
  const panel = menu.querySelector('.wionmenu-area') || menu;
  const mobile = matchMedia('(max-width: 991px)');
  let opener;

  menu.id ||= 'mobile-navigation';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Mobile navigation');
  const submenus = [...menu.querySelectorAll('li > ul')].map((submenu, index) => {
    const link = submenu.parentElement.querySelector(':scope > a');
    if (!link) return null;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wionmean-expand';
    button.setAttribute('aria-label', `Submenu for ${link.textContent.trim()}`);
    submenu.id = `mobile-submenu-${index}`;
    submenu.classList.add('wionsubmenu');
    submenu.parentElement.classList.add('wionitem-has-children');
    button.setAttribute('aria-controls', submenu.id);
    button.setAttribute('aria-expanded', 'false');
    submenu.hidden = true;
    link.after(button);
    button.addEventListener('click', () => {
      submenu.hidden = !submenu.hidden;
      submenu.classList.toggle('wionopen', !submenu.hidden);
      submenu.parentElement.classList.toggle('wionactive', !submenu.hidden);
      button.setAttribute('aria-expanded', String(!submenu.hidden));
    });
    return { submenu, button };
  }).filter(Boolean);

  function setOpen(open) {
    const wasOpen = !menu.inert;
    menu.inert = !open;
    menu.classList.toggle('wionbody-visible', open);
    panel.setAttribute('aria-modal', String(open));
    toggles.forEach(toggle => toggle.setAttribute('aria-expanded', String(open)));
    if (open) {
      panel.querySelector('button, a[href]')?.focus();
    } else {
      submenus.forEach(({ submenu, button }) => {
        submenu.hidden = true;
        submenu.classList.remove('wionopen');
        submenu.parentElement.classList.remove('wionactive');
        button.setAttribute('aria-expanded', 'false');
      });
      if (wasOpen && opener?.getClientRects().length) opener.focus();
    }
  }

  menu.inert = true;
  toggles.forEach(toggle => {
    toggle.setAttribute('aria-controls', menu.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => {
      if (menu.contains(toggle)) setOpen(false);
      else {
        opener = toggle;
        setOpen(true);
      }
    });
  });
  menu.addEventListener('click', event => {
    if (event.target === menu) setOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (menu.inert) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
    if (event.key === 'Tab') {
      const items = [...panel.querySelectorAll('a[href], button:not([disabled])')].filter(item => item.getClientRects().length);
      const first = items[0];
      const last = items.at(-1);
      if (first && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
  });
  mobile.addEventListener('change', () => setOpen(false));
})();
