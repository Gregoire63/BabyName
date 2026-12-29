/**
 * Le jour de fête d'un prénom (catalogue `fe`, pipeline/fetes.py) :
 *  - la carte le dit à la suite du sens : « … · fête le 15 mars » ;
 *  - la fiche, sous le nom : « Fille · fête le 15 mars » ;
 *  - le 1er du mois s'écrit « 1er » (Hugo, le 1er avril) ;
 *  - un prénom sans jour sûr n'affiche rien (Nathan) ;
 *  - en anglais : « name day in France: 15 March ».
 *
 *   sh essais/relance.sh essais/essai-jour-de-fete.mjs
 */
import { lancer, entrerComme, BASE } from './navigateur.mjs'

const ok = [], ko = []
const dit = (c, m) => { (c ? ok : ko).push(m); console.log((c ? '  OK   ' : '  ECHEC') + '  ' + m) }
const blanc = s => (s ?? '').replace(/\s+/g, ' ').trim()
const CAPS = process.env.ESSAI_CAPS || ''
const capture = async (page, nom) => { if (CAPS) await page.screenshot({ path: `${CAPS}/${nom}.png` }) }
const nav = await lancer()
const erreurs = []

async function ouvrir(locale) {
  const ctx = await nav.newContext({ locale, viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => {
    const c = () => { const s = document.createElement('style')
      s.textContent = '#nuxt-devtools-container,devframes-onboard{display:none!important;pointer-events:none!important}'
      document.head?.appendChild(s) }
    if (document.head) c(); else document.addEventListener('DOMContentLoaded', c)
  })
  const page = await ctx.newPage()
  page.on('pageerror', e => { erreurs.push(e.message); console.log('   [err]', e.message) })
  await page.goto(`${BASE}/connexion`, { waitUntil: 'networkidle' })
  await entrerComme(page, 'Paul')
  await page.waitForSelector('.bento', { timeout: 20000 })
  await page.locator('.bento .grande').first().click()
  await page.waitForSelector('.carte.fiche:not(.derriere) .nom', { timeout: 45000 })
  await page.waitForTimeout(600)
  return { ctx, page }
}

// Un prénom précis en première carte, par la loupe (comme essai-social) : on
// ne vote pas, rien ne change dans la liste.
async function pileSur(page, nom) {
  await page.getByRole('button', { name: /Chercher un prénom|Search for a name/ }).click()
  await page.waitForSelector('.feuille-corps input.chercher', { timeout: 10000 })
  await page.locator('input.chercher').fill(nom)
  await page.waitForTimeout(400)
  await page.locator('.trouve').filter({ has: page.locator(`.nom:text-is("${nom}")`) }).click()
  await page.waitForTimeout(800)
}
const carte = page => page.locator('.carte.fiche:not(.derriere)')
const jourCarte = async page => blanc(await carte(page).locator('.jour-fete').allInnerTexts().then(t => t.join(' ')))

// ---------- en français ------------------------------------------------------
{
  const { ctx, page } = await ouvrir('fr-FR')
  await pileSur(page, 'Louise')
  const j = await jourCarte(page)
  dit(/fête le 15 mars/.test(j), `Louise : la carte dit sa fête (« ${j} »)`)
  const ligne = blanc(await carte(page).locator('.ligne-sens').first().innerText().catch(() => ''))
  const sens = blanc(await carte(page).locator('.sens').first().innerText().catch(() => ''))
  dit(/»\s*·\s*fête le 15 mars$/.test(ligne) && !/fête/.test(sens),
      `à la suite du sens, hors du paragraphe du sens (« ${ligne} »)`)
  await capture(page, 'fete-carte-louise')

  await carte(page).locator('button[aria-label^="Infos sur"]').first().click()
  await page.waitForSelector('.feuille .tete .nom', { timeout: 10000 })
  await page.waitForTimeout(500)
  const sous = blanc(await page.locator('.feuille .tete p').first().innerText())
  dit(/^fille · fête le 15 mars$/i.test(sous), `la fiche, sous le nom : « ${sous} »`)
  await capture(page, 'fete-fiche-louise')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)

  await pileSur(page, 'Hugo')
  const h = await jourCarte(page)
  dit(/fête le 1er avril/.test(h), `le 1er du mois s'écrit « 1er » (Hugo : « ${h} »)`)
  await capture(page, 'fete-carte-hugo')

  await pileSur(page, 'Nathan')
  dit(await carte(page).locator('.jour-fete').count() === 0, 'Nathan, sans jour sûr : rien ne s’affiche')
  await ctx.close()
}

// ---------- en anglais -------------------------------------------------------
{
  const { ctx, page } = await ouvrir('en-GB')
  await pileSur(page, 'Louise')
  const j = await jourCarte(page)
  dit(/name day in France: 15 March/.test(j), `en anglais : « ${j} »`)
  await capture(page, 'fete-carte-louise-en')
  await ctx.close()
}

dit(erreurs.length === 0, `aucune erreur JS (${erreurs.length})`)
console.log(`\n${ok.length} OK, ${ko.length} échecs`)
if (ko.length) { console.log('\nÉCHECS :'); ko.forEach(m => console.log(' - ' + m)) }
await nav.close()
process.exit(ko.length ? 1 : 0)
