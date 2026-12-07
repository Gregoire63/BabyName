/**
 * +1 à un compteur du tunnel de vente (migration 0015) : « offre » quand la
 * feuille Débloquer s'ouvre, « debloquer » quand on touche son bouton.
 *
 * Rien n'est gardé de qui l'envoie : la session sert seulement à ne pas
 * laisser n'importe qui gonfler les chiffres (la limite de débit ne garde
 * qu'une empreinte signée du compte, le temps de sa fenêtre). La plateforme
 * se lit dans l'agent de l'app des stores, pas dans le corps : web sinon.
 */
const EVENEMENTS = new Set(['offre', 'debloquer'])

export default defineEventHandler(async (e) => {
  const uid = await exigerUtilisateur(e)
  await limiter(e, 'compteur', uid, 60, 3600)
  const corps = await readBody<{ evenement?: unknown }>(e) ?? {}
  const evenement = typeof corps.evenement === 'string' && EVENEMENTS.has(corps.evenement) ? corps.evenement : null
  if (!evenement) throw createError({ statusCode: 400, statusMessage: 'evenement_invalide' })
  const plateforme = coquilleDepuis(getHeader(e, 'user-agent'))?.plateforme ?? 'web'
  await ecrire(
    `insert into compteurs (jour, plateforme, evenement, n) values (?1, ?2, ?3, 1)
     on conflict (jour, plateforme, evenement) do update set n = n + 1`,
    [jourParis(), plateforme, evenement])
  return { ok: true }
})
