/**
 * La section anglaise « French baby names » (/en/french-names/, 2 417 pages)
 * est supprimée depuis le 09/12/2026 (scripts/langues.mjs, EN_SECTION).
 * 410 Gone plutôt que 404 : Google retire une page « partie pour de bon »
 * plus vite, et sans la réessayer. Ses fichiers ne sont plus écrits : la
 * requête arrive donc ici, pas aux fichiers statiques.
 */
export default defineEventHandler((e) => {
  const chemin = e.path || ''
  if (!chemin.startsWith('/en/french-names')) return
  setResponseStatus(e, 410, 'Gone')
  setHeader(e, 'x-robots-tag', 'noindex')
  setHeader(e, 'content-type', 'text/html; charset=utf-8')
  setHeader(e, 'cache-control', 'public, max-age=86400')
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page removed · babyNamed</title></head>'
    + '<body style="font-family:system-ui,sans-serif;max-width:36em;margin:4em auto;padding:0 1em;color:#1a234e;background:#fbfaf9">'
    + '<h1>This page has been removed</h1><p><a href="/en/">babyNamed in English</a> · <a href="/prenoms/" hreflang="fr">Prénoms, en français</a></p></body></html>'
})
