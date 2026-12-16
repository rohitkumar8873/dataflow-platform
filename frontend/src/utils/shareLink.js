// "/share/<catalog>/<token>" -> { catalog, token }, or null when the path is not a share link
export const parseSharePath = (pathname) => {
  const m = /^\/share\/([A-Za-z0-9_]+)\/([A-Za-z0-9_-]+)\/?$/.exec(pathname || '')
  return m ? { catalog: m[1], token: m[2] } : null
}
