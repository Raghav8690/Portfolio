import './styles.css';

// list.html is fully rendered at build time by scripts/generate-list.mjs
// (plain HTML, works with no JS). This only adds the footer year.
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());
