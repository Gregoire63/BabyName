/**
 * « Ajouter aux favoris » de Google : l'outil où chacun met un site en favori
 * (developers.google.com/search/docs/appearance/favorites, relue le
 * 21/12/2026 ; ex-« sources préférées »). Un site en favori ressort plus
 * souvent, pour cette personne, dans « À la une », et en lien avec un badge
 * « Favori » dans les aperçus IA et le mode IA.
 *
 * Le lien profond seulement, jamais le bouton de Google : il charge un script
 * de news.google.com à chaque page, et le site promet « sans pistage » (pas
 * de requête vers un tiers au chargement). Le libellé est imposé par Google :
 * « Ajouter aux favoris », « Add to favorites ».
 *
 * Servi par LienFavoris.vue (le site) et par le lien court
 * babynamed.fr/favoris (server/routes/favoris.ts, bio TikTok, vidéos).
 */
export const FAVORIS_GOOGLE = 'https://www.google.com/preferences/favorites?q=babynamed.fr'
