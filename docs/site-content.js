// Public content only; never send account cookies to the marketing endpoint.
const origin = location.hostname === 'layermatrix3.github.io' ? 'https://klassendeck.alwaysdata.net' : '';
try {
  const response = await fetch(origin + '/api/public/site', { credentials: 'omit', cache: 'no-store' });
  if (response.ok) {
    const data = await response.json();
    for (const [field, id] of Object.entries({ headline: 'site-headline', description: 'site-description', announcement: 'site-announcement' })) {
      const element = document.getElementById(id);
      if (element && typeof data[field] === 'string' && data[field].trim()) {
        element.textContent = data[field];
        element.hidden = false;
      }
    }
    for (const [path, enabled, title] of [['/registrieren', data.registrationsOpen, 'Registrierung pausiert'], ['/pro', data.proRequestsOpen, 'Neue Pro-Anfragen pausiert']]) {
      if (enabled === false) {
        for (const link of document.querySelectorAll('a[href]')) {
          if (new URL(link.href).pathname !== path) continue;
          link.textContent = title;
          if (path === '/registrieren') { link.removeAttribute('href'); link.setAttribute('aria-disabled', 'true'); }
        }
      }
    }
  }
} catch { /* Static default copy remains available even when the backend is offline. */ }
