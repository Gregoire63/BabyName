/**
 * Le rappel du matin : « vos prénoms du jour sont là », pour qui a buté hier
 * sur le mur de la version gratuite (prevenirRetourDuJour, utils/push.ts).
 *
 * Lancé chaque matin par Cloudflare (Cron Trigger, voir scheduledTasks dans
 * nuxt.config.ts), vers 8 h 30 à Paris l'hiver, 9 h 30 l'été : le quota du
 * jour est là depuis minuit. Le bilan ne contient que des nombres.
 */
export default defineTask({
  meta: { name: 'rappel', description: 'Prévenir ceux qui ont atteint hier la limite du jour : leurs prénoms sont là' },
  async run() {
    const bilan = await prevenirRetourDuJour()
    console.info('[rappel]', JSON.stringify(bilan))
    return { result: bilan }
  }
})
