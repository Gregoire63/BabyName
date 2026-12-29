import type { Textes } from '../composables/useLangue'

export default {
  fr: {
    titre: 'On vous prévient demain ?',
    texte: '{n} nouveaux prénoms vous attendent demain matin. Un message, et vous reprenez où vous en étiez.',
    detail: 'On vous écrit aussi quand un prénom vous plaît à tous les deux, ou quand l’autre parent prend de l’avance. Ça se coupe dans Mon compte.',
    oui: 'Me prévenir demain matin',
    non: 'Plus tard'
  },
  en: {
    titre: 'Shall we remind you tomorrow?',
    texte: '{n} new names will be waiting tomorrow morning. One message, and you pick up where you left off.',
    detail: 'We also write when you both like the same name, or when the other parent gets ahead. You can turn it off in My account.',
    oui: 'Remind me tomorrow morning',
    non: 'Later'
  }
} satisfies Textes
