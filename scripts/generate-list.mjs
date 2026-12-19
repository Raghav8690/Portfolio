// Generates list.html (the plain-HTML fallback / SEO page) from
// src/data/portfolio.json — the single source of truth shared with the 3D scene.
// Runs automatically via the `prebuild` npm script.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(resolve(root, 'src/data/portfolio.json'), 'utf8'));
const { basics, projects, experience, skills, education, certifications, quick_stats } = data;

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const projectCard = (p) => `
      <article class="project-card">
        <p class="project-category">${esc(p.category)}${p.period ? ` · ${esc(p.period)}` : ''}</p>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.summary)}</p>
        <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <p class="tags">${p.stack.map((t) => `<span>${esc(t)}</span>`).join('')}</p>
        ${p.context ? `<p class="context">${esc(p.context)}</p>` : ''}
        <p class="project-links">${p.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join(' ')}</p>
      </article>`;

const expItem = (e) => `
        <li>
          <h3>${esc(e.title)} — ${esc(e.company)}</h3>
          <p class="meta">${esc(e.location)} · ${esc(e.period)}</p>
          <p class="tags">${e.tech.map((t) => `<span>${esc(t)}</span>`).join('')}</p>
          <ul>${e.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
        </li>`;

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(basics.name)} — ${esc(basics.role)}</title>
  <meta name="description" content="${esc(basics.summary)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(basics.name)} — ${esc(basics.role)}" />
  <meta property="og:description" content="${esc(basics.summary)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet" />
</head>
<body class="list-page">
  <header class="list-header">
    <p class="eyebrow">${esc(basics.location)}</p>
    <h1>${esc(basics.name)}</h1>
    <p class="role-line">${esc(basics.role)}</p>
    <p class="summary">${esc(basics.summary)}</p>
    <ul class="quick-stats">${quick_stats.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <nav class="cta-row" aria-label="Primary">
      <a class="btn" href="/">${'←'} Back to the 3D portfolio</a>
      <a class="btn btn-ghost" href="${esc(basics.resume_url)}" target="_blank" rel="noopener">Resume (PDF)</a>
      ${basics.links.map((l) => `<a class="btn btn-ghost" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('\n      ')}
    </nav>
  </header>

  <main>
    <section aria-labelledby="projects-h">
      <h2 id="projects-h">Projects</h2>
      <div class="project-grid">${projects.map(projectCard).join('\n      ')}</div>
    </section>

    <section aria-labelledby="experience-h">
      <h2 id="experience-h">Experience</h2>
      <ol class="timeline">${experience.map(expItem).join('')}</ol>
    </section>

    <section aria-labelledby="skills-h">
      <h2 id="skills-h">Skills</h2>
      ${skills.map((g) => `<h3>${esc(g.group)}</h3><p class="tags">${g.items.map((i) => `<span>${esc(i)}</span>`).join('')}</p>`).join('\n      ')}
    </section>

    <section aria-labelledby="education-h">
      <h2 id="education-h">Education</h2>
      <ul class="plain-list">
        ${education.map((e) => `<li><strong>${esc(e.degree)}</strong> — ${esc(e.institution)} (${esc(e.period)})<br /><span class="meta">${esc(e.meta)}</span></li>`).join('\n        ')}
      </ul>
    </section>

    <section aria-labelledby="certs-h">
      <h2 id="certs-h">Certifications &amp; Achievements</h2>
      <ul class="plain-list">${certifications.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>
    </section>

    <section aria-labelledby="contact-h">
      <h2 id="contact-h">Contact</h2>
      <p>Open to AI/ML internships, freelance builds and project collaborations.</p>
      <p><a href="mailto:${esc(basics.email)}">${esc(basics.email)}</a></p>
      <p class="project-links">${basics.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join(' · ')}</p>
    </section>
  </main>

  <footer><p>© <span id="year"></span> ${esc(basics.name)} · ${esc(basics.location)}</p></footer>
  <script type="module" src="/src/list.ts"></script>
</body>
</html>
`;

writeFileSync(resolve(root, 'list.html'), html);
console.log(`list.html generated from portfolio.json (${projects.length} projects)`);
