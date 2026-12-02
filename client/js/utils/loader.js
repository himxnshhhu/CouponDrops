/**
 * HTML fragment loader.
 *
 * Any element with a `data-include="path/to/file.html"` attribute is replaced
 * by the contents of that file. Includes may be nested (pages/home.html pulls
 * in components/footer.html). Paths are relative to index.html, so the site
 * works from a domain root, a sub-path (GitHub Pages project sites) or a local
 * static server alike.
 */

const MAX_DEPTH = 5;

async function fetchFragment(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to load ${path} (HTTP ${res.status})`);
  return res.text();
}

async function resolveIncludes(root, depth) {
  const nodes = Array.from(root.querySelectorAll('[data-include]'));
  if (!nodes.length) return;
  if (depth > MAX_DEPTH) throw new Error('data-include nesting too deep');

  // Fetch in parallel, then swap in document order so the DOM order is stable.
  const htmls = await Promise.all(nodes.map(n => fetchFragment(n.getAttribute('data-include'))));
  nodes.forEach((node, i) => {
    const tpl = document.createElement('template');
    tpl.innerHTML = htmls[i];
    node.replaceWith(tpl.content);
  });
  await resolveIncludes(root, depth + 1);
}

/** Resolve every data-include in the document. */
export function loadFragments(root = document.body) {
  return resolveIncludes(root, 0);
}
