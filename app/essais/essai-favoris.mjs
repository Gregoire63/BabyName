/**
 * « Ajouter aux favoris » de Google (shared/utils/favoris.ts, LienFavoris.vue,
 * server/routes/favoris.ts) : le lien profond, et rien de Google au
 * chargement.
 *
 * Ce qui se vérifie ici :
 *  - sur le site, la connexion (l'accueil de qui n'a pas de compte) et
 *    l'accueil connecté montrent « Ajouter aux favoris » (« Add to
 *    favorites » en anglais), vers l'outil de Google pour babynamed.fr, dans
 *    un nouvel onglet, sans `opener` ;
 *  - le lien ouvre bien cette adresse (Google y est joué par l'essai : rien
 *    ne sort de la machine) ;
 *  - aucune requête vers Google, ni vers aucun autre site, au chargement de
 *    ces pages : le site promet « sans pistage » ;
 *  - dans l'app des stores : pas de lien ;
 *  - babynamed.fr/favoris redirige (302, sans cache, noindex) vers l'outil,
 *    HEAD compris, refuse POST, et chaque GET laisse une ligne « [favoris] »
 *    au journal du serveur, avec la provenance seule.
 *
 *   sh essais/relance.sh essais/essai-favoris.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import { lancer, ongletApp, compteur, BASE, entrerComme } from './navigateur.mjs'

const GOOGLE = 'https://www.google.com/preferences/favorites?q=babynamed.fr'
const JOURNAL = '/tmp/dev.log' // relance.sh y écrit la sortie de `nuxt dev`
const { ok, ko, dit } = compteur()
const nav = await lancer()
const erreurs = []
const local = u => { try { return ['127.0.0.1', 'localhost'].includes(new URL(u).hostname) } catch { return true } }

/** Un navigateur qui note toute requête hors du site ; Google y répond par une page vide. */
async function contexte(locale = 'fr-FR') {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale })
  const dehors = []
  ctx.on('request', r => { if (/^https?:/.test(r.url()) && !local(r.url())) dehors.push(r.url()) })
  await ctx.route(/^https:\/\/www\.google\.com\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Google</title>' }))
  const page = await ctx.newPage()
  page.on('pageerror', e => { erreurs.push(e.message); console.log('   [err]', e.message) })
  return { ctx, page, dehors }
}
/** Le lien des favoris sur la page : où il mène, comment, et ce qu'il dit. */
const lien = async page => {
  const a = page.locator('a.lien-favoris')
  if (!await a.count()) return null
  return a.first().evaluate(a => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel,
    texte: a.textContent.replace(/\s+/g, ' ').trim(), visible: !!a.offsetParent }))
}
const bienFait = (l, libelle) => !!l && l.href === GOOGLE && l.target === '_blank' && /\bnoopener\b/.test(l.rel)
  && l.texte.startsWith(libelle) && l.visible
async function entrer(page, qui) {
  await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await entrerComme(page, qui)
  await page.waitForSelector('.bento', { timeout: 20000 })
}

// ---- 1. Sans compte, en français : la connexion
{
  const { ctx, page, dehors } = await contexte('fr-FR')
  await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const l = await lien(page)
  dit(bienFait(l, 'Ajouter aux favoris'), `connexion : « Ajouter aux favoris » vers l’outil de Google, nouvel onglet, noopener (${JSON.stringify(l)})`)
  dit(dehors.length === 0, `connexion : aucune requête hors du site au chargement (${dehors.slice(0, 3).join(', ') || 'aucune'})`)
  const [onglet] = await Promise.all([page.waitForEvent('popup'), page.locator('a.lien-favoris').click()])
  await onglet.waitForLoadState()
  const sansOpener = await onglet.evaluate(() => window.opener === null)
  dit(onglet.url() === GOOGLE && sansOpener, `le lien ouvre l’outil de Google pour babynamed.fr (${onglet.url()}), sans accès à la page d’origine`)
  await ctx.close()
}

// ---- 2. Connecté : l'accueil
{
  const { ctx, page, dehors } = await contexte('fr-FR')
  await entrer(page, 'Paul')
  dehors.length = 0
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.bento', { timeout: 20000 })
  await page.waitForTimeout(500)
  const l = await lien(page)
  dit(bienFait(l, 'Ajouter aux favoris'), `accueil connecté : le même lien (${l?.texte})`)
  dit(dehors.length === 0, `accueil connecté : aucune requête hors du site au chargement (${dehors.slice(0, 3).join(', ') || 'aucune'})`)
  await ctx.close()
}

// ---- 3. En anglais : le libellé de Google, en anglais
{
  const { ctx, page } = await contexte('en-GB')
  await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 8000 }).catch(() => null)
  await page.waitForTimeout(500)
  const l = await lien(page)
  dit(bienFait(l, 'Add to favorites'), `en anglais : « Add to favorites » (${l?.texte})`)
  await ctx.close()
}

// ---- 4. Dans l'app des stores : rien
{
  const app = await ongletApp(nav, 'android')
  app.page.on('pageerror', e => { erreurs.push(e.message); console.log('   [err]', e.message) })
  await app.page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await app.page.waitForTimeout(500)
  const avant = await lien(app.page)
  await entrer(app.page, 'Paul')
  await app.page.waitForTimeout(500)
  const apres = await lien(app.page)
  dit(avant === null && apres === null, 'dans l’app des stores : ni à la connexion ni à l’accueil')
  await app.ctx.close()
}

// ---- 5. Le lien court babynamed.fr/favoris
{
  const lignes = () => existsSync(JOURNAL) ? readFileSync(JOURNAL, 'utf8').split('\n').filter(x => x.includes('[favoris]')) : null
  const avant = lignes()?.length ?? 0
  const r = await fetch(`${BASE}/favoris`, { redirect: 'manual' })
  dit(r.status === 302 && r.headers.get('location') === GOOGLE,
    `babynamed.fr/favoris : 302 vers l’outil de Google (${r.status} ${r.headers.get('location')})`)
  dit(/no-store/.test(r.headers.get('cache-control') ?? '') && /noindex/.test(r.headers.get('x-robots-tag') ?? ''),
    `sans cache (sinon plus de compte) et noindex (${r.headers.get('cache-control')} ; ${r.headers.get('x-robots-tag')})`)
  const r2 = await fetch(`${BASE}/favoris?ref=Instagram`, { redirect: 'manual' })
  const r3 = await fetch(`${BASE}/favoris?ref=${encodeURIComponent('<script>')}`, { redirect: 'manual' })
  const h = await fetch(`${BASE}/favoris`, { method: 'HEAD', redirect: 'manual' })
  const p = await fetch(`${BASE}/favoris`, { method: 'POST', redirect: 'manual' })
  dit(r2.status === 302 && r3.status === 302 && h.status === 302 && h.headers.get('location') === GOOGLE && p.status === 405,
    `une provenance, une provenance invalide et HEAD redirigent ; POST est refusé (${r2.status}, ${r3.status}, ${h.status}, ${p.status})`)
  await new Promise(f => setTimeout(f, 800))
  const nouvelles = (lignes() ?? []).slice(avant)
  dit(nouvelles.length === 3 && nouvelles.some(x => x.includes('{"provenance":"tiktok"}'))
      && nouvelles.some(x => x.includes('{"provenance":"instagram"}'))
      && nouvelles.every(x => /^\S*\s*\[favoris\] \{"provenance":"[a-z0-9-]+"\}\s*$/.test(x.replace(/\x1b\[[0-9;]*m/g, '').replace(/^.*?(\[favoris\])/, '$1'))),
    `chaque GET se compte au journal, la provenance seule, HEAD non (${nouvelles.length} ligne(s) : ${nouvelles.map(x => x.replace(/^.*?\[favoris\]/, '[favoris]').trim()).join(' | ')})`)
}

dit(erreurs.length === 0, `aucune erreur JS (${erreurs.length})`)
await nav.close()
console.log(`\n${ok.length} OK, ${ko.length} ECHEC`)
process.exit(ko.length ? 1 : 0)
