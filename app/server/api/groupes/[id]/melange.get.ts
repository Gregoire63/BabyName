/**
 * Les prénoms que l'autre parent a déjà jugés et pas moi, à glisser dans ma
 * pile (SectionTrier). Des oui ET des non, dans le désordre, sans dire
 * lesquels : le vote reste aveugle (server/utils/votes.ts, melange).
 */
export default defineEventHandler(async (e) => {
  const gid = groupeIdDepuisRoute(e)
  const moi = await exigerMembre(e, gid)
  if (moi.role === 'observateur') return { prenoms: [] }
  return { prenoms: await melangeVisible(gid, moi.user_id) }
})
