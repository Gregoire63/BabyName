/**
 * Sitemap TEMPORAIRE des pages passées en noindex (27/11/2026).
 *
 * Pourquoi : depuis la chute Google du 19/10, ~5 600 pages sont passées en
 * noindex (fiches minces, section anglaise le 08/11, élagage du 16/11). Elles
 * sont sorties du sitemap, et un domaine rétrogradé est peu exploré : au
 * 27/11, Google n'en avait relu que 807. Pour lui le site fait toujours
 * ~7 200 pages. Ce fichier les lui liste, datées du retrait, pour qu'il
 * vienne lire le noindex.
 *
 * Il n'est ni dans robots.txt ni dans IndexNow : on l'envoie à la main dans
 * la Search Console (Sitemaps), et on le RETIRE (RETIREES_ACTIF = false, puis
 * le supprimer de la Search Console) quand « Exclue par la balise noindex »
 * approche le nombre de pages listées ici. Un sitemap de pages en noindex
 * gardé longtemps serait un signal contradictoire.
 *
 * Lancé par `npm run build` après les scripts seo*.mjs : il lit les pages
 * écrites (SEO_SORTIE ou public/) et y écrit sitemap-retirees.xml.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, rmSync, statSync } from 'node:fs'
import { resolve, relative, sep } from 'node:path'

export const RETIREES_ACTIF = true
/**
 * La date annoncée : celle du retrait de chaque page. Les pages déjà en
 * noindex au 16/11 (plan B) gardent cette date (scripts/donnees/
 * retirees-2026-11-16.json) ; les autres sont sorties le 06/12 (sens écrit
 * par le LLM seul, scripts/indexation.mjs) ou après.
 */
const RETRAIT_PLAN_B = '2026-11-16'
const RETRAIT_LLM = '2026-12-06'
const DEJA = new Set(JSON.parse(readFileSync(resolve(import.meta.dirname, 'donnees/retirees-2026-11-16.json'), 'utf8')).urls)
const dateRetrait = u => u.startsWith('/en/french-names/') ? '2026-12-09' : DEJA.has(u) ? RETRAIT_PLAN_B : RETRAIT_LLM
const SITE = 'https://babynamed.fr'

const RACINE = resolve(import.meta.dirname, '..')
const PUBLIC = resolve(RACINE, 'public')
const SORTIE = process.env.SEO_SORTIE ? resolve(process.env.SEO_SORTIE) : PUBLIC
const FICHIER = resolve(SORTIE, 'sitemap-retirees.xml')

if (!RETIREES_ACTIF) {
  if (existsSync(FICHIER)) rmSync(FICHIER)
  console.log('[sitemap-retirees] désactivé')
  process.exit(0)
}

const NOINDEX = /<meta name="robots" content="[^"]*noindex/i
const urls = []
function parcourir(dossier) {
  for (const nom of readdirSync(dossier)) {
    const chemin = resolve(dossier, nom)
    if (statSync(chemin).isDirectory()) { parcourir(chemin); continue }
    if (nom !== 'index.html') continue
    const html = readFileSync(chemin, 'utf8')
    if (!NOINDEX.test(html.slice(0, 6000))) continue
    const rel = relative(SORTIE, dossier).split(sep).join('/')
    urls.push(rel ? `/${rel}/` : '/')
  }
}
parcourir(SORTIE)
// Les pages de la section anglaise, supprimées le 09/12 (410, scripts/langues.mjs) :
// listées à la date du retrait, pour que Google vienne constater leur disparition.
const RETRAIT_EN = '2026-12-09'
for (const u of DEJA) if (u.startsWith('/en/french-names/') && !urls.includes(u)) urls.push(u)
urls.sort()

// Les mêmes règles que robots.txt : une page bloquée ne serait de toute façon pas lue.
const bloquees = ['/g/', '/api/', '/connexion', '/rejoindre/']
const listees = urls.filter(u => !bloquees.some(b => u.startsWith(b)))

// Un sitemap compte 50 000 URL au plus : large ici, mais on le vérifie.
if (listees.length > 50000) throw new Error(`[sitemap-retirees] ${listees.length} URL : plus de 50 000`)
// Garde : aucune page du sitemap principal ne doit figurer ici (elles sont indexables).
const principal = readFileSync(resolve(SORTIE, 'sitemap.xml'), 'utf8')
const doublons = listees.filter(u => principal.includes(`<loc>${SITE}${u}</loc>`))
if (doublons.length) throw new Error(`[sitemap-retirees] ${doublons.length} pages en noindex ET au sitemap, ex. ${doublons.slice(0, 3).join(', ')}`)

writeFileSync(FICHIER, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listees.map(u => `<url><loc>${SITE}${u}</loc><lastmod>${dateRetrait(u)}</lastmod></url>`).join('\n')}
</urlset>
`)
console.log(`[sitemap-retirees] ${listees.length} pages en noindex ou supprimées listées (temporaire, à envoyer dans la Search Console)`)
