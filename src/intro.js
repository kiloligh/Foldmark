// Run before first paint so returning readers go straight to their document.
(() => {
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  try {
    const theme = localStorage.getItem('foldmark.theme');
    root.toggleAttribute('data-dark', theme === 'dark' ||
      (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches));
    if (localStorage.getItem('foldmark.openingSeen')) return;
    localStorage.setItem('foldmark.openingSeen', '1');
  } catch {
    return;
  }
  if (reducedMotion.matches) return;

  root.setAttribute('data-opening', '');
  const events = new AbortController();
  function finish() {
    root.removeAttribute('data-opening');
    events.abort();
    clearTimeout(deadline);
  }
  const deadline = setTimeout(finish, 1600);
  const options = { capture: true, signal: events.signal };
  window.addEventListener('keydown', finish, options);
  window.addEventListener('pagehide', finish, options);
  window.addEventListener('beforeprint', finish, options);
  document.addEventListener('click', event => {
    if (event.target.closest('#intro')) finish();
  }, options);
  document.addEventListener('animationend', event => {
    if (event.target.id === 'intro' && event.animationName === 'intro-finish') finish();
  }, options);
  reducedMotion.addEventListener('change', event => {
    if (event.matches) finish();
  }, options);
})();
