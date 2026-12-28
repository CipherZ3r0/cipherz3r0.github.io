document.addEventListener('DOMContentLoaded', function() {
  const toggle = document.getElementById('theme-toggle');
  const current = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', current);
  toggle.textContent = current === 'dark' ? '☀️' : '🌙';
  toggle.addEventListener('click', function() {
    const newTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    toggle.textContent = newTheme === 'dark' ? '☀️' : '🌙';
  });

  const checkIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  document.querySelectorAll('.copy-btn').forEach(function(btn) {
    const defaultIcon = btn.innerHTML;
    const defaultTitle = btn.getAttribute('title') || 'Copy';
    let resetTimer = null;

    btn.addEventListener('click', async function() {
      const target = btn.previousElementSibling;
      const text = target ? target.textContent.trim() : '';
      if (!text) return;

      try {
        await navigator.clipboard.writeText(text);
      } catch (err) {
        const tmp = document.createElement('textarea');
        tmp.value = text;
        tmp.setAttribute('readonly', '');
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }

      btn.innerHTML = checkIcon;
      btn.classList.add('copied');
      btn.setAttribute('title', 'Copied!');
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function() {
        btn.innerHTML = defaultIcon;
        btn.classList.remove('copied');
        btn.setAttribute('title', defaultTitle);
      }, 1500);
    });
  });
});