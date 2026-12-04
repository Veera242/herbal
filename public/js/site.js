(() => {
  const burger = document.querySelector('.burger');
  if (burger) burger.onclick = () => burger.setAttribute('aria-expanded', document.body.classList.toggle('menu'));

  const track = (id, qty, unit) => {
    const body = new URLSearchParams({ id: id || '', qty: qty || 0, unit: unit || '' });
    try { navigator.sendBeacon ? navigator.sendBeacon('/t', body) : fetch('/t', { method: 'POST', body, keepalive: true }); } catch (e) {}
  };
  // Any other WhatsApp link (floating button, CTA) counts as a general enquiry.
  document.querySelectorAll('a[href^="https://wa.me/"]:not(.enquire)').forEach((a) => a.addEventListener('click', () => track()));

  // Quantity stepper: keeps the WhatsApp enquiry message in sync with the chosen quantity.
  document.querySelectorAll('.qty-pick').forEach((pick) => {
    const box = pick.parentElement;
    const input = pick.querySelector('input');
    const link = box.querySelector('.enquire');
    const sync = () => {
      let n = Math.round(Number(input.value));
      if (!Number.isFinite(n) || n < 1) n = 1;
      n = Math.min(n, 100000);
      input.value = n;
      const url = new URL(link.href);
      url.searchParams.set('text', `Hello, I would like to enquire about ${link.dataset.name}. Quantity needed: ${n} ${link.dataset.unit}`);
      link.href = url.toString();
    };
    pick.querySelector('.minus').onclick = () => { input.value = Number(input.value) - 1; sync(); };
    pick.querySelector('.plus').onclick = () => { input.value = Number(input.value) + 1; sync(); };
    input.addEventListener('change', sync);
    link.addEventListener('click', () => { sync(); track(link.dataset.id, input.value, link.dataset.unit); });
  });

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Split headings into masked words (keeps <em> and other inline tags).
  const splitWords = (el) => {
    let i = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.append(' '); return; }
            const w = document.createElement('span'); w.className = 'w';
            const inner = document.createElement('span'); inner.textContent = part; inner.style.setProperty('--i', i++);
            w.append(inner); frag.append(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) walk(child);
      });
    };
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    walk(el);
    el.classList.add('words');
  };
  document.querySelectorAll('.hero h1, .head h2, .split h2, .supply-intro h2, .cta h2, .page-head h1, .detail h1').forEach(splitWords);

  // Image curtain reveals (the element takes over from the plain fade).
  document.querySelectorAll('.cat, .pic, .collage img, .detail .shot, .cta').forEach((el) => {
    el.classList.remove('reveal'); el.classList.add('mask');
  });

  // Stagger cards that sit side by side in a grid.
  document.querySelectorAll('.grid, .cats, .features, .process').forEach((g) => {
    [...g.children].forEach((c, n) => { c.style.transitionDelay = (n % 4) * 90 + 'ms'; });
  });

  // A fully clipped element never reports as visible, so masked images are
  // watched through their (unclipped) parent and switched on together.
  const watch = new Map();
  const add = (key, el) => { if (!watch.has(key)) watch.set(key, []); watch.get(key).push(el); };
  document.querySelectorAll('.reveal, .words').forEach((el) => {
    const host = el.closest('.mask');
    // Content inside a masked block starts with it, just after the curtain opens.
    if (host && host !== el) { el.style.setProperty('--base', '450ms'); add(host.parentElement, el); }
    else add(el, el);
  });
  document.querySelectorAll('.mask').forEach((el) => add(el.parentElement, el));
  const show = (els) => els.forEach((n) => n.classList.add('in', 'split-in'));
  if (reduce || !('IntersectionObserver' in window)) {
    watch.forEach(show);
  } else {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      show(watch.get(e.target) || []);
      io.unobserve(e.target);
    }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    watch.forEach((_, key) => io.observe(key));
  }

  // Gentle parallax on large images.
  if (!reduce) {
    const layers = [
      ...[...document.querySelectorAll('.hero > img')].map((el) => [el, 0.25]),
      ...[...document.querySelectorAll('.cta img, .page-head img')].map((el) => [el, 0.12]),
      ...[...document.querySelectorAll('.collage img + img')].map((el) => [el, -0.08])
    ];
    layers.forEach(([el]) => el.setAttribute('data-parallax', ''));
    let ticking = false;
    const update = () => {
      const vh = window.innerHeight;
      layers.forEach(([el, k]) => {
        const r = el.parentElement.getBoundingClientRect();
        if (r.bottom < -100 || r.top > vh + 100) return;
        const offset = (r.top + r.height / 2 - vh / 2) * -k;
        el.style.translate = `0 ${offset.toFixed(1)}px`;
      });
      ticking = false;
    };
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  // Enquiry popup (opened by the icon above the WhatsApp button)
  const trigger = document.querySelector('.enq-float');
  const modal = document.querySelector('.enq-modal');
  if (trigger && modal && typeof modal.showModal === 'function') {
    const form = modal.querySelector('form');
    const err = modal.querySelector('.enq-error');
    const body = modal.querySelector('.enq-body');
    const thanks = modal.querySelector('.enq-done');
    const send = modal.querySelector('.enq-send');
    const close = () => modal.close();
    const open = (auto) => {
      if (modal.open || document.querySelector('dialog[open]')) return;
      body.hidden = false; thanks.hidden = true; err.hidden = true;
      const msg = form.elements.message;
      if (trigger.dataset.product && !msg.value) msg.value = trigger.dataset.product + ' - quantity: ';
      modal.showModal();
      if (!auto) setTimeout(() => form.elements.name.focus(), 60); // don't pop the keyboard on phones for the automatic open
    };
    trigger.addEventListener('click', (e) => { e.preventDefault(); open(false); });

    // Open by itself when the website is opened: once per visit (browser session), not on every page,
    // and never on the Contact page (it already has the form).
    const KEY = 'enqAutoShown';
    let seen = false;
    try { seen = sessionStorage.getItem(KEY) === '1'; } catch (x) { seen = true; }
    if (!seen && trigger.dataset.auto === 'yes') {
      const show = () => setTimeout(() => {
        const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (document.visibilityState !== 'visible' || typing) return;
        open(true);
        try { sessionStorage.setItem(KEY, '1'); } catch (x) {}
      }, 1500);
      // Start counting once the page is visible, without waiting for every banner photo to download.
      if (document.readyState !== 'loading') show(); else document.addEventListener('DOMContentLoaded', show, { once: true });
    }
    modal.querySelectorAll('.enq-close, .enq-close-2').forEach((b) => b.addEventListener('click', close));
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); }); // click outside
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = form.elements;
      const problem = !f.name.value.trim() ? 'Please enter your name.'
        : !/^[+\d][\d\s-]{7,}$/.test(f.phone.value.trim()) ? 'Please enter a valid phone number.'
        : !f.message.value.trim() ? 'Please tell us the products and quantity you need.' : '';
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      err.hidden = true; send.disabled = true; send.textContent = 'Sending…';
      try {
        const r = await fetch('/contact', { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams(new FormData(form)) });
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data.ok) throw new Error(data.error || 'Could not send. Please try again.');
        relayEnquiry(form, 'Popup form');
        form.reset(); body.hidden = true; thanks.hidden = false;
      } catch (x) {
        err.textContent = x.message || 'Could not send. Please try again.'; err.hidden = false;
      } finally { send.disabled = false; send.textContent = 'Send enquiry'; }
    });
  }

  // Email the enquiry to the team through FormSubmit (from the visitor's browser).
  function relayEnquiry(form, source) {
    const meta = document.querySelector('meta[name="enq-relay"]');
    if (!meta || !meta.content) return;
    const [to, cc] = meta.content.split('|');
    const f = form.elements;
    if (f.website && f.website.value) return; // bot trap filled
    const fd = new FormData();
    fd.append('Name', f.name.value.trim());
    fd.append('Phone', f.phone.value.trim());
    fd.append('Email', (f.email && f.email.value.trim()) || '-');
    fd.append('Products and quantity', f.message.value.trim());
    fd.append('Sent from', source + ' · ' + location.pathname);
    fd.append('_subject', 'New enquiry from ' + f.name.value.trim() + ' - ' + (document.title.split('|').pop() || 'Website').trim());
    fd.append('_template', 'table');
    fd.append('_captcha', 'false');
    if (cc) fd.append('_cc', cc);
    if (f.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value.trim())) fd.append('_replyto', f.email.value.trim());
    try { fetch('https://formsubmit.co/ajax/' + encodeURIComponent(to), { method: 'POST', body: fd, mode: 'no-cors', keepalive: true }); } catch (x) {}
  }
  window.__relayEnquiry = relayEnquiry;
  // Contact page form (normal page submit): relay when the details look valid, then let it submit.
  const contactForm = document.querySelector('form[action="/contact"]:not(.enq-form)');
  if (contactForm) contactForm.addEventListener('submit', () => {
    const f = contactForm.elements;
    if (f.name.value.trim() && f.message.value.trim() && /^[+\d][\d\s-]{7,}$/.test(f.phone.value.trim())) relayEnquiry(contactForm, 'Contact page');
  });

  // Blog share buttons: add this page's address.
  document.querySelectorAll('[data-share]').forEach((a) => { a.href += encodeURIComponent((a.classList.contains('share-wa') ? '' : '') + location.href); });

  // Home blog slider: arrows, dots, swipe (native scroll) and gentle auto-advance.
  document.querySelectorAll('[data-slider]').forEach((slider) => {
    const track = slider.querySelector('.slider-track');
    const slides = [...track.children];
    const dots = [...slider.querySelectorAll('.slider-dots button')];
    const prev = slider.querySelector('.prev'), next = slider.querySelector('.next');
    if (slides.length < 2) return;
    const current = () => Math.round(track.scrollLeft / (slides[0].offsetWidth + 24));
    const go = (i) => { const n = (i + slides.length) % slides.length; track.scrollTo({ left: slides[n].offsetLeft - slides[0].offsetLeft, behavior: 'smooth' }); };
    const sync = () => { const i = Math.min(current(), slides.length - 1); dots.forEach((d, k) => d.classList.toggle('on', k === i)); };
    prev.addEventListener('click', () => go(current() - 1));
    next.addEventListener('click', () => go(current() + 1));
    dots.forEach((d, k) => d.addEventListener('click', () => go(k)));
    let t; track.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(sync, 60); }, { passive: true });
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(current() + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(current() - 1); } });
    // Auto-advance every 7 s while visible; pause on hover/touch; off for reduced motion.
    if (!reduce) {
      let timer = null, paused = false, visible = false;
      const tick = () => { if (!paused && visible && document.visibilityState === 'visible') go(current() + 1); };
      const start = () => { clearInterval(timer); timer = setInterval(tick, 7000); };
      ['mouseenter', 'touchstart', 'focusin'].forEach((ev) => slider.addEventListener(ev, () => { paused = true; }, { passive: true }));
      ['mouseleave', 'focusout'].forEach((ev) => slider.addEventListener(ev, () => { paused = false; }));
      if ('IntersectionObserver' in window) new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(slider);
      start();
    }
  });
})();
