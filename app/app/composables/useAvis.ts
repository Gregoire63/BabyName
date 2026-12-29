import { useCoquille } from '~/composables/useCoquille'

/**
 * Demander une note sur le store, au bon moment : après la fête d'un accord,
 * à partir du troisième. L'app vient de rendre son service, trois fois.
 *
 * Une fois par téléphone, sans rien demander avant (« Vous aimez l'app ? »
 * pour n'envoyer noter que les contents : Apple l'interdit). C'est la fenêtre
 * du téléphone, qui décide seul de se montrer.
 *
 * Seulement dans une app qui connaît ce verbe (1.2.0) : une plus vieille
 * l'ignorerait, et l'occasion serait perdue pour rien.
 */
const SEUIL = 3
const DEPUIS = [1, 2, 0]
const CLE = 'bn-avis-demande'

export function versionSuffit(version: string): boolean {
  const v = version.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const a = v[i] || 0, b = DEPUIS[i]!
    if (a !== b) return a > b
  }
  return true
}

export function proposerAvis(nbAccords: number) {
  const { app, dire } = useCoquille()
  if (!app || nbAccords < SEUIL || !versionSuffit(app.version)) return
  try { if (localStorage.getItem(CLE)) return } catch { return }
  // Le temps que la fête s'efface ; pas par-dessus une autre feuille.
  setTimeout(() => {
    if (document.querySelector('[aria-modal="true"]') || !dire({ type: 'avis' })) return
    try { localStorage.setItem(CLE, '1') } catch { /* mémoire seule : le téléphone limite de son côté */ }
    $fetch('/api/compteurs', { method: 'POST', body: { evenement: 'avis_demande' } }).catch(() => null)
  }, 900)
}
