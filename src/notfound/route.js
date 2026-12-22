/** The site has a single page, so any other path is a 404. */
export function isHome(pathname, base = '/') {
  const trim = (path) => path.replace(/index\.html$/, '').replace(/\/+$/, '');
  return trim(pathname) === trim(base);
}
