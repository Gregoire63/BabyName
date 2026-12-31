// Le domaine public, pour les balises Open Graph de la coquille (meme regle que
// scripts/seo.mjs).
const SITE = (process.env.NUXT_PUBLIC_SITE_URL || 'https://babynamed.fr').replace(/\/$/, '')
// 160 caractères au plus (Bing le signale au-delà, Google coupe vers 155).
const DESCRIPTION = 'Choisir le prénom de bébé à deux sans s’influencer : chacun trie de son côté, '
  + 'babyNamed ne garde que les prénoms aimés par vous deux. Gratuit.'

export default defineNuxtConfig({
  compatibilityDate: '2025-09-01',
  ssr: false,                     // le catalogue est statique et embarque : aucun SSR utile
  // Pas pendant les essais : son panneau d'accueil est un role=dialog de plus.
  devtools: { enabled: !process.env.ESSAI },
  app: {
    // Un seul nom : la direction est portee par [data-sens] sur <html>, pose
    // par app/middleware/glisse.global.ts avant chaque navigation.
    pageTransition: { name: 'page', mode: 'default' },
    head: {
      htmlAttrs: { lang: 'fr' },
      // Le titre de la coquille : chaque page le remplace aussitot, mais c'est
      // lui que lisent les robots qui n'executent pas le JavaScript.
      title: 'babyNamed : choisir le prénom de bébé à deux',
      meta: [
        // resizes-content : sur Android, le clavier redimensionne la page au
        // lieu de se poser dessus — les feuilles restent visibles. iPhone
        // l'ignore ; useClavier y supplee.
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
        { name: 'theme-color', content: '#1a234e' },
        { name: 'description', content: DESCRIPTION },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'babyNamed' },
        { property: 'og:title', content: 'babyNamed : choisir le prénom de bébé à deux' },
        { property: 'og:description', content: DESCRIPTION },
        { property: 'og:image', content: `${SITE}/icone-512.png` },
        { property: 'og:locale', content: 'fr_FR' }
      ],
      // « / » est une coquille JavaScript : un robot qui ne l'execute pas
      // (la plupart des robots d'IA) n'y voyait rien. Il trouve ici de quoi
      // savoir ce qu'est l'app, et ou lire la suite.
      noscript: [{
        tagPosition: 'bodyOpen',
        innerHTML: '<h1>babyNamed : choisir le prénom de bébé à deux</h1>'
          + `<p>${DESCRIPTION}</p>`
          + '<p><a href="/choisir-un-prenom-a-deux/">Comment ça marche, prix et confidentialité</a> · '
          + '<a href="/prenoms/">Signification, origine et popularité des prénoms donnés en France</a></p>'
          + '<p>L’application elle-même demande JavaScript.</p>'
      }],
      // Le theme choisi dans les reglages (voir useTheme), pose AVANT le premier
      // affichage : sans lui, « Sombre » sur un telephone en clair clignotait
      // en clair a chaque ouverture, le temps que Vue demarre. Et, dans l'app
      // des stores, quand rien n'est choisi : l'apparence du telephone, que
      // l'app dit dans son agent utilisateur (shared/utils/coquille.ts) — sa
      // vue web, elle, ne la connait pas toujours. Rien d'autre.
      script: [{
        tagPosition: 'head',
        innerHTML: "(function(){var t=null;try{t=localStorage.getItem('pr_theme')}catch(e){}"
          + "var a=/\\bbabyNamedApp\\/[\\d.]+ \\((?:ios|android)\\) apparence\\/(sombre|claire)\\b/.exec(navigator.userAgent);"
          + "var d=t==='sombre'?'dark':t==='clair'?'light':a?(a[1]==='sombre'?'dark':'light'):'';"
          + "if(d)document.documentElement.setAttribute('data-theme',d)})()"
      }],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        // Nunito est servie par l'app (app/assets/fonts, @font-face dans
        // app.vue) : plus aucune requete vers Google a l'ouverture.
        { rel: 'icon', href: '/logo.png', type: 'image/png' },
        { rel: 'apple-touch-icon', href: '/logo.png' }
      ]
    }
  },
  // Les valeurs se posent sur le Worker : les secrets par `wrangler secret put`
  // (ou le tableau de bord Cloudflare), le reste dans wrangler.jsonc (vars).
  // La base n'est pas une valeur : c'est la liaison D1 « DB » de wrangler.jsonc.
  runtimeConfig: {
    sessionSecret: '',            // NUXT_SESSION_SECRET

    // Les e-mails d'inscription et de connexion (lien + code). Le prestataire
    // est nomme dans shared/utils/editeur.ts (COURRIEL) ; ici, le secret et
    // l'expediteur. Sans eux, personne ne peut s'inscrire : l'inscription se
    // valide par e-mail.
    emailCle: '',                 // NUXT_EMAIL_CLE         (OVH : mot de passe de la boite ; Brevo/Resend : cle d'API)
    // La boite elle-meme ; aussi posee dans wrangler.jsonc. Par defaut ici pour
    // qu'en local il ne manque que la cle (app/.env : NUXT_EMAIL_CLE=…).
    emailExpediteur: 'babyNamed <contact@babynamed.fr>', // NUXT_EMAIL_EXPEDITEUR
    emailSmtp: 'ssl0.ovh.net:465', // NUXT_EMAIL_SMTP       (OVH : serveur:port ; 465 = TLS d'emblee, 587 = STARTTLS)

    // Stripe. Ces trois valeurs ne sont JAMAIS dans le dépôt : elles se posent
    // en secrets du Worker, et la clé secrète ne quitte jamais le serveur. Le navigateur ne voit que l'URL de paiement que
    // Stripe renvoie — aucune donnée de carte ne traverse l'app.
    stripeSecretKey: '',          // NUXT_STRIPE_SECRET_KEY      (sk_live_… / sk_test_…)
    stripeWebhookSecret: '',      // NUXT_STRIPE_WEBHOOK_SECRET  (whsec_…)
    stripePriceId: '',            // NUXT_STRIPE_PRICE_ID        (price_…)
    // Le produit a part des cadeaux (« babyNamed — liste a offrir »), pour
    // les lire a part dans les ventes. Vide : le prix de la liste.
    stripePriceIdCadeau: '',      // NUXT_STRIPE_PRICE_ID_CADEAU (price_1UKGV2…)
    // Jamais a changer en production. Existe pour que les essais parlent a un
    // faux Stripe local : sans lui, tout le chemin du paiement echappait aux
    // essais — et c'est le seul chemin ou une erreur coute de l'argent.
    stripeApiBase: 'https://api.stripe.com/v1',   // NUXT_STRIPE_API_BASE
    // Stripe vendeur officiel (merchant of record) : TVA, litiges, support et
    // droit de retractation geres par Stripe, pour 3,5 % de plus. A n'allumer
    // qu'APRES l'avoir active dans le Dashboard (Parametres → Managed Payments)
    // et avoir donne un code fiscal eligible au produit — sinon Stripe refuse
    // la session et l'ecran d'achat affiche « momentanement indisponible ».
    stripeManagedPayments: '',    // NUXT_STRIPE_MANAGED_PAYMENTS=1
    // Seulement si l'on est assujetti a la TVA (voir shared/utils/editeur.ts) :
    // l'id du taux « TVA FR 20 % » inclusive cree dans le Dashboard (txr_…).
    stripeTaxRateId: '',          // NUXT_STRIPE_TAX_RATE_ID

    // La purge quotidienne (RGPD) tourne seule, chaque nuit (scheduledTasks
    // ci-dessous). CRON_SECRET ouvre en plus /api/admin/purger, pour la
    // declencher a la main, et le detail de /api/sante.
    cronSecret: '',               // CRON_SECRET (lu aussi tel quel)

    // Les notifications des apps des stores (server/utils/push.ts) partent
    // par le service d'acheminement d'Expo. Rien à poser pour que ça marche.
    // NUXT_PUSH_URL : pour les essais (un faux service local), jamais en
    // production. NUXT_PUSH_JETON : le jeton d'accès d'Expo, seulement si
    // l'« enhanced push security » est allumée dans le compte Expo (secret).
    pushUrl: '',                  // NUXT_PUSH_URL
    pushJeton: '',                // NUXT_PUSH_JETON
    // Les apps des stores, reconnues par le site (server/routes/.well-known) :
    // c'est ce qui fait qu'un lien babynamed.fr ouvre l'app installée. Rien de
    // secret ; à poser dans wrangler.jsonc (vars) une fois les apps créées.
    appleAppId: '',               // NUXT_APPLE_APP_ID        (ABCDE12345.fr.babynamed.app)
    androidPaquet: 'fr.babynamed.app', // NUXT_ANDROID_PAQUET
    androidEmpreintes: '',        // NUXT_ANDROID_EMPREINTES  (SHA-256 du certificat ; plusieurs : virgule)
    // Le compte de démonstration demandé par Apple et Google pour valider les
    // apps (server/utils/demo.ts) : une adresse en domaine réservé
    // (« demo@babynamed.test » : personne ne peut la posséder), et un code
    // fixe à 6 chiffres qui tient lieu de code reçu par e-mail. Le code est un
    // SECRET du Worker.
    demoEmail: '',                // NUXT_DEMO_EMAIL
    demoCode: '',                 // NUXT_DEMO_CODE
    // L'achat dans l'app iOS (server/utils/apple.ts) : le serveur relit
    // chaque transaction chez Apple, avec une clé d'App Store Connect
    // (Utilisateurs et accès → Intégrations → Achats intégrés). La clé — le
    // contenu du fichier .p8 — est un SECRET du Worker ; son identifiant et
    // celui de l'émetteur ne le sont pas. Sans les trois, l'app iOS ne
    // propose aucun achat.
    appleIapCle: '',              // NUXT_APPLE_IAP_CLE       (secret : le fichier .p8)
    appleIapCleId: '',            // NUXT_APPLE_IAP_CLE_ID    (dix caractères)
    appleIapEmetteur: '',         // NUXT_APPLE_IAP_EMETTEUR  (Issuer ID, un UUID)
    appleBundle: 'fr.babynamed.app', // NUXT_APPLE_BUNDLE     (l'identifiant de l'app iOS)
    // Jamais en production : pour que les essais parlent à un faux Apple
    // local (production, puis bac à sable), comme stripeApiBase.
    appleIapApi: '',              // NUXT_APPLE_IAP_API
    appleIapApiBac: '',           // NUXT_APPLE_IAP_API_BAC

    public: {
      siteUrl: '',                // NUXT_PUBLIC_SITE_URL
      prixListe: '6 €',           // NUXT_PUBLIC_PRIX_LISTE (le prix du site ; dans l'app iOS, c'est Apple qui dit le sien)
      // Le produit de l'App Store qui débloque une liste (un « consommable » :
      // il se rachète pour chaque liste). C'est la page qui le nomme à l'app.
      appleProduit: 'fr.babynamed.app.deblocage'   // NUXT_PUBLIC_APPLE_PRODUIT
    }
  },
  /**
   * Cloudflare Workers : l'API et la coquille dans le Worker, les fichiers
   * statiques servis directement par Cloudflare (sans le Worker), la base en
   * D1 (liaison DB, wrangler.jsonc). Pas de démarrage à froid.
   *
   * En développement, `nuxt dev` passe par wrangler, qui fournit les mêmes
   * liaisons en local : la base D1 locale vit dans .data/wrangler.
   */
  nitro: {
    preset: 'cloudflare_module',
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
      dev: { persistDir: '.data/wrangler' }
    },
    experimental: { tasks: true },
    // Au build, Nitro tient tout module pour « sans effet de bord », sauf
    // ceux listés ici : un `import 'reflect-metadata'` disparaissait donc du
    // Worker, et l'enregistrement d'une passkey plantait en production
    // (voir server/plugins/reflet-metadonnees.ts). La liste s'ajoute à celle
    // de Nitro.
    moduleSideEffects: ['reflect-metadata'],
    // La purge RGPD, chaque nuit à 3 h 17 UTC ; le rappel du matin
    // (tasks/rappel) à 7 h 31 UTC. Les MÊMES expressions doivent figurer dans
    // wrangler.jsonc (triggers.crons) : ce sont elles qui réveillent le Worker.
    scheduledTasks: { '17 3 * * *': ['purge'], '31 7 * * *': ['rappel'] }
  }
})
