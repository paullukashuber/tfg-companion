// Not a module, so that the colours are set before the page is first drawn.
document.documentElement.dataset.theme = (() => { try { return JSON.parse(localStorage.getItem('tfgc.theme')); } catch { return null; } })() === 'light' ? 'light' : 'dark';
