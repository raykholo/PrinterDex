// Parses a web server's directory index page (Apache/nginx autoindex) into entries under that page.
// Index pages HTML-escape names (a file called "A & B.pdf" is linked as A &amp; B.pdf).
export const unescapeHtml = (s) => s.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" })[e]);
const UNITS = { K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };

export function parseIndex(html, pageUrl) {
  const entries = [];
  const page = new URL(pageUrl);
  // Works for both autoindex styles: <pre> lines and <table> rows. The size follows the "YYYY-MM-DD HH:MM" date.
  const anchorRe = /<a href="([^"?#]+)"[^>]*>[^<]*<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(html))) {
    const href = unescapeHtml(m[1]);
    if (href === '../' || href.startsWith('..') || /^[a-z]+:/i.test(href)) continue;
    const url = new URL(href, page);
    if (!url.href.startsWith(page.href) || url.href === page.href) continue;
    const rest = html.slice(anchorRe.lastIndex).split(/<tr|\n/i)[0].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
    const sizeM = rest.match(/(?:\d{4}-\d{2}-\d{2}|\d{2}-[A-Za-z]{3}-\d{4}) \d{2}:\d{2}\s+(\d+(?:\.\d+)?)([KMGT]?)\b/);
    const dir = href.endsWith('/');
    const size = sizeM && !dir ? Math.round(Number(sizeM[1]) * (UNITS[sizeM[2]] || 1)) : null;
    entries.push({ url: url.href, dir, size, exact: !!sizeM && !sizeM[2] });
  }
  return entries;
}
