const header = document.querySelector('.masthead');
const menu = document.querySelector('.menu');
const nav = document.querySelector('nav');

function updateHeader() {
  header.classList.toggle('scrolled', scrollY > 20);
}
updateHeader();
window.addEventListener('scroll', updateHeader, { passive: true });

function toggleMenu(open) {
  header.classList.toggle('expanded', open);
  menu.setAttribute('aria-expanded', open);
  menu.setAttribute('aria-label', open ? 'סגירת תפריט' : 'פתיחת תפריט');

  if (open) nav.querySelector('a').focus({ preventScroll: true });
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

// Keep one set of controls within reach while reading the illustrated sections.
const controls = document.querySelector('.controls');
const tools = document.querySelector('.tools');
const heroFoot = document.querySelector('.hero-foot');
new IntersectionObserver(([hero]) => {
  const target = hero.isIntersecting ? heroFoot : tools;
  if (controls.parentElement === target) return;
  const focused = document.activeElement;
  target.append(controls);
  if (controls.contains(focused)) focused.focus({ preventScroll: true });
}).observe(document.querySelector('.hero'));

const music = document.querySelector('#score');
const sound = document.querySelector('#sound');
let soundEnabled = false;

function syncSound() {
  sound.setAttribute('aria-pressed', soundEnabled);
  sound.querySelector('.sound-state').textContent = soundEnabled ? 'צליל פעיל' : 'צליל כבוי';
  if (soundEnabled && !document.hidden) {
    music.play().catch(error => {
      if (error.name === 'AbortError') return;
      soundEnabled = false;
      sound.setAttribute('aria-pressed', 'false');
      sound.querySelector('.sound-state').textContent = 'הצליל לא זמין';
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

const credits = document.querySelector('#credits');
document.querySelector('[aria-controls="credits"]').addEventListener('click', () => credits.showModal());
credits.querySelector('.dismiss').addEventListener('click', () => credits.close());
credits.addEventListener('click', event => {
  if (event.target !== credits) return;
  const { left, right, top, bottom } = credits.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) credits.close();
});

const form = document.querySelector('form');
const submit = form.querySelector('button');
const error = document.querySelector('#error');
const thanks = document.querySelector('.thanks');
form.noValidate = true;

function fieldError(field, message) {
  error.textContent = message;
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-describedby', 'error');
  field.focus();
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  error.textContent = '';
  for (const input of form.querySelectorAll('input')) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
  const { name, email } = form.elements;
  if (name.value.trim().length < 2 || !/\p{L}/u.test(name.value)) {
    return fieldError(name, 'נא למלא שם מלא.');
  }
  if (!email.validity.valid || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.value)) {
    return fieldError(email, 'נא להזין כתובת דוא״ל תקינה, למשל name@example.org.');
  }
  submit.disabled = true;
  submit.firstChild.textContent = 'החתימה נשלחת…';
  try {
    const response = await fetch(form.action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.value, email: email.value }),
      signal: AbortSignal.timeout(12000),
    });
    if (response.status !== 204) throw new Error('Signature not accepted');
    form.reset();
    form.hidden = true;
    thanks.hidden = false;
    thanks.focus({ preventScroll: true });
  } catch {
    error.textContent = 'לא הצלחנו לאשר את החתימה. בדקו את החיבור ונסו שוב.';
  } finally {
    submit.disabled = false;
    submit.firstChild.textContent = 'הוסיפו את החתימה שלי ';
  }
});

document.querySelector('#share').addEventListener('click', async () => {
  const status = thanks.querySelector('[role="status"]');
  const link = new URL('#join', location.href).href;
  try {
    await navigator.clipboard.writeText(link);
    status.textContent = 'הקישור הועתק.';
  } catch {
    status.textContent = `אפשר להעתיק את הקישור: ${link}`;
  }
});
