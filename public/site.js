const header = document.querySelector('.masthead');
const menu = document.querySelector('.menu');
const links = [...document.querySelectorAll('nav a')];
const sections = links.map(link => document.querySelector(link.hash));
let current = 0;

function updateHeader() {
  header.classList.toggle('scrolled', scrollY > 20);
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
  const index = atEnd ? sections.length - 1 : sections.findLastIndex(section => section.getBoundingClientRect().top <= innerHeight * .4);
  if (index < 0 || index === current) return;
  links[current].removeAttribute('aria-current');
  links[index].setAttribute('aria-current', 'location');
  current = index;
}
updateHeader();
window.addEventListener('scroll', updateHeader, { passive: true });
window.addEventListener('resize', updateHeader);

function toggleMenu(open) {
  header.classList.toggle('expanded', open);
  menu.setAttribute('aria-expanded', open);
  menu.setAttribute('aria-label', open ? 'סגירת תפריט' : 'פתיחת תפריט');
  if (open) links[0].focus({ preventScroll: true });
}
menu.addEventListener('click', () => toggleMenu(!header.classList.contains('expanded')));
document.addEventListener('click', event => {
  if (header.classList.contains('expanded') && !menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('expanded')) {
    toggleMenu(false);
    menu.focus();
  }
});
document.addEventListener('focusin', event => {
  if (header.classList.contains('expanded') && !header.contains(event.target)) toggleMenu(false);
});

const music = document.querySelector('#score');
const sound = document.querySelector('#sound');
const soundState = sound.querySelector('.sound-state');
let soundEnabled = false;

function syncSound() {
  sound.setAttribute('aria-pressed', soundEnabled);
  soundState.textContent = soundEnabled ? 'צליל פעיל' : 'צליל כבוי';
  if (soundEnabled && !document.hidden) {
    music.play().catch(error => {
      if (error.name === 'AbortError') return;
      soundEnabled = false;
      sound.setAttribute('aria-pressed', 'false');
      soundState.textContent = 'הצליל לא זמין';
    });
  } else {
    music.pause();
  }
}
sound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  syncSound();
});
document.addEventListener('visibilitychange', syncSound);
