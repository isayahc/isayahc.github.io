const menu = document.querySelector('#menu');
const links = document.querySelector('#links');
const filters = document.querySelector('.filters');
const cards = document.querySelectorAll('[data-tags]');
const showcase = document.querySelector('#projects');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  links.classList.toggle('open', open);
}

menu.hidden = false;
menu.addEventListener('click', () => setMenu(!links.classList.contains('open')));
links.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && links.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});

// Preserve existing game and demo bookmarks as shareable filtered views.
function filterShowcase() {
  const options = [...filters.querySelectorAll('a')];
  const selected = options.find(link => link.hash === location.hash);
  if (!selected && location.hash) return;
  const active = selected || options[0];
  for (const option of options) {
    if (option === active) option.setAttribute('aria-current', 'true');
    else option.removeAttribute('aria-current');
  }
  for (const card of cards) {
    card.hidden = active !== options[0] && !card.dataset.tags.split(' ').includes(active.hash.slice(1));
  }
  if (selected) showcase.scrollIntoView();
}

filters.hidden = false;
filterShowcase();
window.addEventListener('hashchange', filterShowcase);
