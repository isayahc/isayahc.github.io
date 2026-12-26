(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const menu = $('menu'), links = $('links');
  function setMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    links.classList.toggle('open', open);
    menu.textContent = open ? 'Close' : 'Menu';
  }
  menu.hidden = false;
  menu.onclick = () => setMenu(!links.classList.contains('open'));
  document.addEventListener('click', e => { if (!menu.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && links.classList.contains('open')) {
      setMenu(false); menu.focus();
    }
  });

  const rail = $('chapters').firstElementChild;
  const anchors = Array.from(rail.children);
  const sections = anchors.map(a => $(a.hash.slice(1)));
  let current = -1, ticking = false;
  function mark() {
    ticking = false;
    let i = sections.findLastIndex(section => section.getBoundingClientRect().top <= rail.offsetHeight + 80);
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) i = anchors.length - 1;
    if (i === current || i < 0) return;
    anchors[current]?.removeAttribute('aria-current');
    current = i;
    const a = anchors[i];
    a.setAttribute('aria-current','location');
    if (rail.scrollWidth > rail.clientWidth) {
      const r = rail.getBoundingClientRect(), b = a.getBoundingClientRect();
      rail.scrollLeft += b.left - r.left + (b.width - r.width)/2;
    }
  }
  function sync() {
    if (!ticking) {ticking=true;requestAnimationFrame(mark);}
  }
  window.addEventListener('scroll',sync,{passive:true});
  window.addEventListener('resize',sync);
  mark();

  const filters = [...document.querySelectorAll('.filters a')];
  const cards = [...$('catalog').children];
  const more = $('more'), search = $('query');
  let all = false, active = filters[0];
  function filter() {
    const group = active.dataset.filter;
    const query = search.value.toLowerCase().trim().split(/\s+/);
    const limit = group === 'all' && !all && !search.value.trim() ? 6 : cards.length;
    let count = 0;
    for (const option of filters) {
      if (option === active) option.setAttribute('aria-current','true');
      else option.removeAttribute('aria-current');
    }
    for (const card of cards) {
      const tags = card.dataset.tags, content = tags+' '+card.textContent.toLowerCase();
      const ok = (group === 'all' || tags.split(' ').includes(group)) && query.every(q => content.includes(q));
      if (ok) count++;
      card.hidden = !ok || count > limit;
    }
    $('matches').textContent = count ? (count>limit ? limit+' of ' : '') + count +
      (count===1 ? ' project' : ' projects') : 'No matching projects';
    more.hidden = count <= limit;
    more.textContent = 'Show all '+count+' projects';
    $('clear-search').hidden = count > 0;
    sync();
  }
  function bookmark() {
    const selected = filters.find(a => a.hash === location.hash);
    if (!selected) return;
    active = selected; all = false;
    filter();
  }
  $('catalog-controls').hidden = false;
  search.oninput = () => {all=false;filter();};
  more.onclick = () => {all=true;filter();cards[6].querySelector('a').focus({preventScroll:true});cards[6].scrollIntoView({block:'center'});};
  $('clear-search').onclick = () => {
    search.value='';active=filters[0];all=false;
    history.replaceState(null,'','#projects');
    filter();search.focus();
  };
  filters.forEach(link => link.onclick = e => {
    e.preventDefault();active=link;all=false;
    if(location.hash!==link.hash) history.pushState(null,'',link.hash);
    filter();
  });
  window.addEventListener('hashchange',bookmark);
  filter();bookmark();
  // The 3D page can be evicted from the browser cache while playing a game.
  // Keep the filter state on this history entry so it survives a return.
  $('catalog').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented || link.origin !== location.origin) return;
    history.replaceState({catalog:{filter:active.hash,all,query:search.value}},'');
  });
  const saved = history.state?.catalog;
  if (saved && performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
    active = filters.find(link => link.hash === saved.filter) || filters[0];
    all = saved.all;
    search.value = saved.query;
    filter();
  }
})();
