import { provenanceValide } from '../utils/provenance'

/**
 * babynamed.fr/favoris : le lien court vers « Ajouter aux favoris » de Google
 * (shared/utils/favoris.ts), pour la bio TikTok et les vidéos. Sur le modèle
 * de babynamed.fr/app (server/routes/app.ts), mais la même adresse pour
 * tous : l'outil de Google se règle seul sur la langue du navigateur.
 *
 * `?ref=` dit d'où vient le lien (un mot : provenanceValide). Sans lui, c'est
 * TikTok. Un autre réseau : babynamed.fr/favoris?ref=instagram.
 *
 * Chaque passage laisse une ligne dans les journaux du Worker (Workers Logs,
 * chercher « [favoris] ») : la provenance, rien d'autre — ni adresse IP, ni
 * agent utilisateur, ni identifiant. Un compteur, pas un suivi. Les clics de
 * babynamed.fr/app restent seuls sous « [lien] ».
 */
export default defineEventHandler((e) => {
  // GET, et HEAD : des robots (l'aperçu d'un lien) vérifient une adresse par HEAD.
  if (e.method !== 'GET' && e.method !== 'HEAD') {
    setResponseHeader(e, 'allow', 'GET, HEAD')
    throw createError({ statusCode: 405, statusMessage: 'Method Not Allowed' })
  }
  const provenance = provenanceValide(getQuery(e).ref) ?? 'tiktok'
  if (e.method === 'GET') console.log(`[favoris] ${JSON.stringify({ provenance })}`)
  // Gardée par un cache, la redirection ne passerait plus par ici : plus de compte.
  setHeader(e, 'cache-control', 'no-store')
  setHeader(e, 'x-robots-tag', 'noindex')
  return sendRedirect(e, FAVORIS_GOOGLE, 302)
})
