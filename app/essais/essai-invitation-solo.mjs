/**
 * Seul dans une liste gratuite : l'invitation de l'autre parent, et un mur
 * qui ne laisse pas repartir les mains vides.
 *  - au 50e prénom jugé, sous un vote, la feuille « Choisir à deux » s'ouvre,
 *    une fois par liste (pas au rechargement, pas au vote suivant) ;
 *  - le mur montre les coups de cœur (chacun ouvre sa fiche) et le bouton
 *    pour inviter, qui rouvre la même feuille.
 */
import { readFileSync } from 'node:fs'
import { lancer, onglet, compteur, BASE, entrerComme } from './navigateur.mjs'

const { ok, ko, dit } = compteur()
const nav = await lancer()
const { page } = await onglet(nav)
const erreurs = []
page.on('pageerror', e => { erreurs.push(e.message); console.log('   [err]', e.message) })

await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
await entrerComme(page, 'Paul')
await page.waitForSelector('.bento', { timeout: 20000 })

const gid = await page.evaluate(() => fetch('/api/groupes', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nom: 'Seul' })
}).then(r => r.json()).then(j => j.id))
// Des prénoms du bout du catalogue : la pile, elle, commence par les courants.
const noms = JSON.parse(readFileSync(new URL('../public/data/catalogue.json', import.meta.url))).cols.l.slice(-400)
const voter = (liste, valeur) => page.evaluate(async ([g, l, v]) => {
  let n = 0
  for (const p of l) {
    const r = await fetch(`/api/groupes/${g}/vote`, { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prenom: p, valeur: v }) })
    if (r.ok) n++
  }
  return n
}, [gid, liste, valeur])
const n49 = await voter(noms.slice(0, 49), 2)
dit(n49 === 49, `49 votes posés par l'API (${n49})`)

await page.goto(`${BASE}/g/${gid}/swipe`, { waitUntil: 'networkidle' })
await page.waitForSelector('.carte.fiche:not(.derriere) .nom', { timeout: 25000 })
await page.waitForTimeout(1200)
dit(!await page.locator('[aria-modal="true"]').count(), 'pas de feuille au chargement, à 49')

await page.getByRole('button', { name: 'Oui' }).first().click()
await page.waitForTimeout(1800)
const feuille = page.locator('[aria-modal="true"]', { hasText: 'Choisir à deux' })
dit(await feuille.count() === 1, 'au 50e : « Choisir à deux » s’ouvre')
dit(await feuille.locator('text=/rejoindre|Partager|Copier/i').count() > 0, 'avec l’invitation (lien / partage)')
await page.screenshot({ path: '/tmp/claude-0/invite-50.png' })
await feuille.getByRole('button', { name: 'Plus tard' }).click()
await page.waitForTimeout(900)
dit(!await page.locator('[aria-modal="true"]').count(), '« Plus tard » la ferme')

await page.getByRole('button', { name: 'Oui' }).first().click()
await page.waitForTimeout(1500)
dit(!await page.locator('[aria-modal="true"]').count(), 'pas de nouveau au 51e')

// Jusqu'au mur : le reste du départ et du jour, par l'API.
const q = await page.evaluate(g => fetch(`/api/groupes/${g}`).then(r => r.json()), gid)
const reste = Number(q.quota?.reste ?? 0)
await voter(noms.slice(60, 60 + reste), 1)
await page.goto(`${BASE}/g/${gid}/swipe`, { waitUntil: 'networkidle' })
await page.waitForSelector('.vide h2', { timeout: 25000 })
await page.waitForTimeout(1200)
// Revenir sur une liste bloquée peut ouvrir l'offre (pas en dev sans vente).
if (await page.locator('[aria-modal="true"]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(800) }
const puces = page.locator('.vide .puce')
dit(await puces.count() === 8, `le mur montre 8 coups de cœur (${await puces.count()})`)
dit(await page.locator('.vide .plus').count() === 1, 'et « + n » pour le reste')
await page.screenshot({ path: '/tmp/claude-0/mur.png', fullPage: true })
await puces.first().click()
await page.waitForTimeout(1200)
dit(await page.locator('[aria-modal="true"]').count() === 1, 'une puce ouvre la fiche')
await page.keyboard.press('Escape'); await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Inviter l’autre parent' }).click()
await page.waitForTimeout(1200)
dit(await page.locator('[aria-modal="true"]', { hasText: 'Choisir à deux' }).count() === 1, 'le mur rouvre « Choisir à deux »')

dit(!erreurs.length, `aucune erreur de page (${erreurs.length})`)
await nav.close()
console.log(`\n${ok.length} OK, ${ko.length} ECHEC`)
process.exit(ko.length ? 1 : 0)
