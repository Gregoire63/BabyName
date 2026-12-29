/**
 * +1 à un compteur du jour (migration 0015). Le tunnel de vente : « offre »
 * quand la feuille Débloquer s'ouvre, « debloquer » quand on touche son
 * bouton. Les notifications des apps (usePush) : « push_dispo » ou
 * « push_indispo », une fois par jour et par téléphone (le natif répond-il ?) ;
 * « push_propose », quand la question du premier mur s'ouvre (FeuilleRappel) ;
 * puis, à chaque geste « Me prévenir », « push_geste » et son issue :
 * « push_ok », « push_refus », « push_echec_natif » (pas de jeton du
 * téléphone), « push_echec_serveur » (jeton refusé par api/appareils). Sans
 * eux, un iPhone qui échoue ne se voit nulle part : le natif ne dit pas
 * pourquoi, et la page n'a rien à montrer.
 *
 * « avis_demande » : la note sur le store, proposée après un accord (useAvis).
 *
 * Rien n'est gardé de qui l'envoie : la session sert seulement à ne pas
 * laisser n'importe qui gonfler les chiffres (la limite de débit ne garde
 * qu'une empreinte signée du compte, le temps de sa fenêtre). La plateforme
 * se lit dans l'agent de l'app des stores, pas dans le corps : web sinon.
 */
const EVENEMENTS = new Set([
  'offre', 'debloquer', 'avis_demande',
  'push_dispo', 'push_indispo', 'push_propose', 'push_geste', 'push_ok', 'push_refus', 'push_echec_natif', 'push_echec_serveur',
])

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
