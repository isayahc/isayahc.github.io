// Shared navigation lives outside each simulation's viewport.
(() => {
  'use strict';
  const bar = document.querySelector('.project-bar');
  const back = bar.querySelector('.return');
  const embedded = location.href === 'about:srcdoc';
  const home = embedded ? null : new URL(back.href);
  const brand = document.createElement('a');
  brand.className = 'brand';
  brand.setAttribute('aria-label', 'Mapped Assembly home');
  brand.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M1 11 19 1l7 4L8 15v17l-7-4zM11 17 29 7l9 5v16l-7 4V16l-5 3v16l-6 4-9-5z"/></svg><span>Mapped Assembly<small>by Isayah Culbertson</small></span>';
  brand.href = embedded ? '#' : new URL('#main',home).href;
  if (embedded) brand.onclick = () => { back.click(); return false; };
  bar.prepend(brand);

  let label = back.textContent;
  if (!embedded) {
    // Only return to a known portfolio destination, including on direct visits.
    const from = new URLSearchParams(location.search).get('from');
    if (from === 'manufacturing') {
      back.hash = 'manufacturing';
      label = '← Back to manufacturing';
    }
    // Use the previous library entry only when its URL is verifiable.
    // New tabs and direct visits always have the real anchor as a fallback.
    if (back.hash === '#projects' && window.navigation?.currentEntry) {
      const previous = navigation.entries()[navigation.currentEntry.index-1];
      const root = new URL('.',home).href;
      if (previous?.url && [root,root+'index.html'].includes(previous.url.split(/[?#]/)[0])) {
        back.addEventListener('click',event => {
          if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          navigation.traverseTo(previous.key).finished.catch(() => location.assign(back.href));
        });
      }
    }
    const links = [['Library','#projects'],['About','#about'],['GitHub','https://github.com/isayahc']];
    for (const [title,path] of links) {
      if (back.hash === path) continue;
      const link = document.createElement('a');
      link.href = new URL(path,home).href;
      link.className = 'secondary';
      link.textContent = title;
      if (title === 'GitHub') {
        link.insertAdjacentHTML('beforeend','<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 13 13 3M4 3h9v9"/></svg>');
      }
      back.before(link);
    }
  }
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12H3m7-7-7 7 7 7"/></svg>Back<span></span>';
  back.querySelector('span').textContent = label.replace(/^← Back/, '');
  back.setAttribute('aria-label',label.replace(/^← /, ''));

  const frame = document.querySelector('iframe[data-game]');
  if (frame) {
    // Keep the original standalone builds untouched. Their legacy exits
    // must never open a second portfolio inside the game frame.
    function connect() {
      const doc = frame.contentDocument;
      if (!doc) return;
      for (const exit of doc.querySelectorAll('.portfolio-back')) {
        exit.href = back.href;
        exit.target = '_top';
        exit.style.display = 'none';
      }
      if (document.activeElement === document.body) frame.focus();
    }
    frame.addEventListener('load',connect);
    if (frame.contentDocument?.readyState === 'complete') connect();
  }
})();
