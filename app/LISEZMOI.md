# babyNamed — développement local

## Démarrer

```bash
npm install
npm run dev
```

Et c'est tout. Pas de `.env`, pas de Docker, pas de compte Cloudflare.

`nuxt dev` passe par wrangler, qui simule en local la plateforme de
production — dont la base **D1** (du SQLite), dans `.data/wrangler`. Au
premier lancement, l'app y applique les migrations
(`server/assets/migrations/`) et la remplit avec deux comptes et une liste
déjà entamée. Le terminal affiche alors :

```
  Base de developpement semee (D1 simulee par wrangler, dossier .data/wrangler).
  Liste « Notre liste », code d'invitation dec0de00.
  Comptes : Paul, Alice, Mamie (observatrice, code ab5e0bad) — /connexion, bloc « Base locale ».
```

Sur <http://localhost:3000/connexion>, le bloc **Base locale — entrer comme**
connecte d'un geste Paul, Alice ou Mamie (`/api/dev/entrer`, en
développement seulement : ces comptes n'ont ni passkey ni, sauf Alice,
d'adresse). Ouvrez Alice dans une fenêtre privée : le vote aveugle se teste
à deux, sur la même base.

Aux lancements suivants, le terminal rappelle l'âge du jeu d'essai et les
comptes — et signale un jeu **périmé** : on ne sème qu'une base vide, donc une
base semée avant un changement de `server/utils/semence.ts` garde l'ancien jeu
(monter `VERSION_SEMENCE` à chaque changement de ce fichier).

### Gérer la base locale sans arrêter le serveur

**Mon compte → Outils de développement** (accueil, sous votre nom) :

| Geste | Effet |
|---|---|
| Base neuve | vide toutes les tables et ressème le jeu d'essai du jour ; on repart de la connexion |
| Nouvelle journée | efface les compteurs du jour : le filet quotidien revient, comme demain matin |
| Quotas à zéro | départ et jour à zéro, pour tout le monde |
| Débloquer / Rebloquer | passe une liste en payée (« offerte ») ou la rend gratuite, sans Stripe |

La feuille « Débloquer cette liste » a aussi, en dev, **Débloquer sans payer**.

Ces gestes passent par `/api/dev/base`, qui répond **404 en production**. Le
serveur de dev parle toujours à la base locale — sauf si l'on ajoutait
`"remote": true` à la liaison `DB` de `wrangler.jsonc` : ne jamais le faire,
« Base neuve » viderait la production.

`npm run dev:neuf` fait la même chose que « Base neuve », serveur arrêté.

## Ce qu'il y a dans le jeu d'essai

| | |
|---|---|
| Paul | 27 votes, 2 favoris (Alma, Nine), une famille écartée d'un geste (`kevi`) et des non un par un ; un veto sur Brandon, au format d'avant les graphies |
| Alice | 19 votes, un veto sur Jayden (et ses 8 graphies), **Mathilde « déjà pris »** (« ma sœur »), un commentaire sur Louise ; adresse vérifiée `alice@exemple.test` (lien de connexion : la boîte de dev le reçoit) |
| Mamie | **observatrice** : 6 votes, dont un **non à Louise**, qui reste un accord |
| en commun | 9 prénoms, plus des désaccords francs (Marius, Hector : Paul oui, Alice non) pour remplir « À revoir » |
| listes | « Notre liste » débloquée (code `dec0de00`), « Essai gratuit » et « Autre essai » au quota 3/jour pour taper dans le mur en trois swipes |
| cadeau | un code payé pour de faux, **`BEBE-2345-CADE`**, de la part de Mamie : `/?cadeau=BEBE2345CADE` |
| écrans | Accueil · Swipe · Classement (Communs · À revoir · Mes choix · Portrait) · La liste |

Paul a exactement **12 oui**, soit le seuil du portrait de goûts, et Alice
n'en a que 5 de visibles pour lui : c'est ce qui permet de vérifier que le
portrait parle d'un côté et **se tait** de l'autre au lieu d'inventer.

`Kevin` est volontairement jugé « non » **avant** le balayage de sa famille :
c'est le cas limite qui vérifie qu'un choix individuel survit à la remise en
jeu d'une famille.

## Les essais

`essais/` contient une quarantaine d'essais de bout en bout — vrai navigateur, vrai
serveur, vraie base — soit près de 600 assertions. Ils ne testent pas des
fonctions, ils testent des promesses : « le refus ne se dit jamais », « un
observateur ne casse pas un accord », « aucun champ de carte bancaire dans
l'app », « effacer son compte n'efface pas celui de l'autre », « chaque écran
passe les critères WCAG AA ».

```bash
npm i -D playwright axe-core && npx playwright install chromium
sh essais/relance.sh essais/essai-paiement.mjs
```

`essais/LISEZMOI.md` dit ce que chacun garde, et pourquoi les chiffres de la
semence (12 oui pour Paul, 5 visibles pour Alice) ne se changent pas à la
légère.

## Si le dev refuse de démarrer

Symptômes : `Failed to fetch dynamically imported module .../pages/index.vue`,
et des `.vue` servis en `text/css`. C'est un **service worker** resté installé
sur `localhost:3000` — typiquement après un `npm run preview`, qui sert la
version construite sur le même port que `npm run dev`.

Le worker met en cache-d'abord tout `/_nuxt/`. En production ce sont des noms
hachés, donc immuables ; en dev c'est l'espace de modules de Vite. Il servait
du vieux, Vite recevait n'importe quoi, et l'app ne démarrait plus.

Depuis, le plugin PWA ne s'enregistre plus en dev et désinstalle ce qui
traîne, et `sw.js` exige une vraie empreinte dans le nom de fichier. Si vous
tombez sur un navigateur encore dans l'ancien état, collez ceci dans la
console de `localhost:3000` :

```js
navigator.serviceWorker.getRegistrations()
  .then(rs => Promise.all(rs.map(r => r.unregister())))
  .then(() => caches.keys())
  .then(ks => Promise.all(ks.map(k => caches.delete(k))))
  .then(() => location.reload())
```

## Pourquoi D1

La base est **Cloudflare D1** : du SQLite, dans le même compte que l'app.
Rien à réveiller (Neon s'endormait après cinq minutes sans requête, et la
requête suivante attendait), aucune connexion à ouvrir et fermer à chaque
requête, sept jours de retour arrière inclus (*Time Travel*), gratuit dans
les limites ci-dessous, et un seul prestataire.

En local, c'est le **même moteur** : wrangler fait tourner D1 dans workerd,
comme en ligne. Une requête qui passe en local passe en production.

Trois règles d'écriture, toutes dans `server/utils/db.ts` :

- **pas de transaction ouverte** : on envoie un lot (`lot([...])`), exécuté
  d'un bloc, tout ou rien — et en un seul aller-retour ;
- **les dates sont du texte** ISO 8601 en UTC, au format de
  `Date.toISOString()` : `${MAINTENANT}` et `${decale('-1 day')}` dans le SQL,
  `jourParis()` pour le jour de Paris (SQLite ne connaît pas les fuseaux) ;
- **ni booléens ni JSON natifs** : 0/1 et du texte, remis en forme en sortie
  (`BOOLEENS`, `JSONS`) pour que l'API réponde comme avant. Une liste en
  paramètre : `prenom in ${DANS(3)}`.

Paramètres `?1`, `?2`… ; une contrainte d'unicité se reconnaît avec
`estDoublon(err)`.

Limites du plan gratuit (voir « Héberger sur Cloudflare ») : 5 millions de
lignes lues et 100 000 écrites par jour, 500 Mo par base. D1 compte les
lignes **parcourues**, pas renvoyées : une requête qui balaie une table sans
index coûte toute la table, et chaque index d'une table est une ligne écrite
de plus. D'où les clés primaires qui commencent par la liste (`groupe_id`,
`user_id`, …) — et les bulletins.

### Les votes : un bulletin par personne et par liste

Une ligne par vote coûtait trop cher en lignes : un swipe en écrivait trois
(la table et deux index), plus quatre par graphie du même prénom, plus le
quota — 5,5 en moyenne, 19 sur un prénom à cinq graphies — et la page des
accords relisait les votes de la liste pour chaque accord.

Depuis la migration 0005, les votes d'un membre sur une liste tiennent en
**une ligne** (`bulletins`) : deux objets JSON, `positifs` (oui, neutres) et
`negatifs` (non), chaque entrée `"Chloé": [valeur, instant, balayage?]`, plus
les compteurs du quota (`depart`, `jour`, `n_jour`).

- **Un vote = une instruction** (`SQL_VOTER`, `server/utils/votes.ts`) : les
  graphies, le balayage d'une famille et le quota s'y décident en SQL, sans
  faire transiter le bulletin par le Worker. Une ligne écrite, graphies
  comprises.
- **Les lectures se font dans le Worker**, sur le JSON (accords, votes
  visibles, écartés, export) : en SQL, `json_each` compterait chaque prénom
  comme une ligne lue. Les accords ne lisent que les `positifs` des
  décideurs — les non, qui sont la plupart des votes, ne sont pas parcourus.
- Le **départ consommé** = l'archive (`gestes_depart` d'`utilisateurs` et de
  `groupes`, alimentée par le déclencheur quand un bulletin disparaît) + la
  somme des bulletins. Le **filet** ne garde que le dernier jour de chaque
  liste : le quota ne lit que le jour même.
- `nb` compte les **prénoms jugés** (migration 0006) : le prénom de la carte,
  ou chaque nom d'une famille écartée, pas les graphies qui l'ont suivi
  (`ph:…`). Un swipe sur Louise, c'est « 1 jugé », pas 3.

Mesuré en local (même moteur que D1) sur une liste de trois membres, environ
2 000 prénoms jugés chacun (lignes lues / écrites) :

| | avant | après |
|---|---|---|
| un swipe, liste débloquée | 13 / 5,5 | 22 / 1 |
| un swipe à cinq graphies | 18 / 19 | 29 / 1 |
| un swipe, liste gratuite | 18 / 5 à 9 | 45 / 1 |
| accueil (`/api/groupes`) | 17 700 | 80 |
| la liste (`/api/groupes/1`) | 4 900 | 61 |
| les votes visibles | 12 400 | 16 |
| les accords | 956 000 | 30 |

Sur le plan gratuit : environ **100 000 swipes par jour** au lieu de
18 000 (les écritures bornent), et ouvrir une liste ne coûte plus un
cinquième du budget quotidien de lectures, mais 190 lignes.

À surveiller : le temps de calcul du Worker (10 ms par requête sur le plan
gratuit). `/api/groupes/:id/votes` renvoie tous les votes visibles : au-delà
de quelques milliers de prénoms jugés par membre, c'est la requête la plus
lourde — elle l'était déjà.

## Travailler sur la vraie base

Depuis le poste, avec wrangler (connecté une fois par `npx wrangler login`) :

```bash
# une requête
npx wrangler d1 execute DB --remote --config wrangler.jsonc --command "select count(*) from utilisateurs"
# une copie complète, en SQL
npx wrangler d1 export DB --remote --config wrangler.jsonc --output sauvegarde.sql
```

Ou dans le tableau de bord : *Storage & Databases → D1 → babynamed → Console*.
**Vous écrivez alors dans la base de production.** Retour arrière en cas de
fausse manœuvre : `npx wrangler d1 time-travel restore DB --timestamp=…`
(sept jours).

## Héberger sur Cloudflare

L'app tourne sur **Cloudflare Workers** : l'API et la coquille de l'app dans
le Worker (pas de démarrage à froid), les fichiers statiques — fiches
prénoms, JavaScript, catalogue — servis directement par Cloudflare, sans
passer par lui. Coût : **0 €** dans les limites du plan gratuit :

| | Gratuit | Au-delà |
|---|---|---|
| Requêtes au Worker (API + pages de l'app ; pas les fichiers statiques) | 100 000 / jour | Workers Paid, 5 $/mois |
| Temps de calcul | 10 ms par requête | 30 s |
| D1 | 5 M lignes lues, 100 000 écrites / jour, 500 Mo par base | idem, plus larges |

Passé une limite du jour, les requêtes échouent jusqu'à minuit UTC : si
l'app décolle, passer à Workers Paid (une vente par mois le paie). Les
conditions de Cloudflare autorisent l'usage commercial du plan gratuit ; elles
interdisent seulement de collecter des numéros de carte sur le site — ce que
l'app ne fait jamais (page de paiement Stripe).

### Première mise en place (une fois)

1. **Domaine** : acheter `babynamed.fr` chez un registrar qui vend les `.fr`
   (OVH, Gandi, Infomaniak… — Cloudflare n'en vend pas), puis *Cloudflare →
   Add a domain* (plan Free) et remplacer chez le registrar les serveurs DNS
   par ceux que Cloudflare donne.
2. **La base, dans l'Union européenne** — irréversible, à ne pas rater :

   ```bash
   npx wrangler login
   npx wrangler d1 create babynamed --jurisdiction eu
   ```

   Recopier l'identifiant affiché (`database_id`) dans `wrangler.jsonc`, à la
   place des zéros, et pousser. Ce n'est pas un secret. Si wrangler propose
   d'ajouter la base à la configuration, répondre non : la liaison `DB`
   existe déjà, seul l'identifiant change. (Par le tableau de bord, c'est
   *Storage & Databases → D1 → Create*, juridiction **EU** : elle ne se
   change plus ensuite.)
3. **Le Worker, relié au dépôt** : *Workers & Pages → Create → Import a
   repository* → le dépôt GitHub du projet :

   | | |
   |---|---|
   | Nom du projet | `babynamed` (le même que `name` dans `wrangler.jsonc`) |
   | Root directory | `app` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |
   | Branche de production | `main` ; **builds des autres branches : désactivés** (elles partageraient la vraie base) |

   Chaque `git push` sur `main` construit et déploie, comme avant.
4. **Les secrets** : *Worker → Settings → Variables and Secrets* (type
   *Secret*), ou `npx wrangler secret put NOM` :
   `NUXT_SESSION_SECRET` (le même qu'avant garde les sessions ouvertes… sur
   l'ancien domaine seulement, donc au choix), `NUXT_EMAIL_CLE` (le mot de
   passe de la boîte OVH qui envoie),
   `NUXT_STRIPE_SECRET_KEY`, `NUXT_STRIPE_WEBHOOK_SECRET`,
   `NUXT_STRIPE_PRICE_ID`, `NUXT_STRIPE_PRICE_ID_CADEAU`, et `CRON_SECRET`
   si l'on veut pouvoir lancer la purge à la main. Le reste (`NUXT_PUBLIC_SITE_URL`, prix, expéditeur) est
   déjà dans `wrangler.jsonc`.
5. **Le schéma** : rien à faire — la première requête applique les
   migrations. (Ou avant : `npm run base:migrer`.)
6. **Les données d'avant** : voir « Quitter Vercel et Neon » ci-dessous.
7. **Le domaine sur le Worker** : décommenter `routes` dans `wrangler.jsonc`
   (ou *Worker → Settings → Domains & Routes → Add → Custom domain*), puis
   une règle de redirection `www.babynamed.fr` → `babynamed.fr` (*Rules →
   Redirect Rules*). Une fois le domaine vérifié : `"workers_dev": false`.
8. **Robots d'IA** : *Security → Bots* — vérifier que le blocage des robots
   d'IA est **désactivé** et que le `robots.txt` « géré » par Cloudflare est
   coupé : Cloudflare les propose (et les active parfois d'office sur un
   nouveau domaine), et ils fermeraient la porte que les fiches ouvrent.
9. **Stripe** : pointer le webhook sur `https://babynamed.fr/api/paiement/webhook`
   (même événements), et remplacer l'adresse du site dans *Settings →
   Business → Public details* (voir « Brancher Stripe »).
10. **L'e-mail** : la boîte OVH, son mot de passe en secret, DKIM et DMARC
    dans le DNS Cloudflare — voir « Connexion sans mot de passe ». Sans lui,
    personne ne peut s'inscrire.
11. **Les sauvegardes** : voir « Sauvegardes chez OVH » ci-dessous.

Avant le domaine, l'adresse d'essai `babynamed.<compte>.workers.dev` marche
entièrement (connexion, passkeys, liens) : l'app prend l'adresse de la
requête, forcément l'un des noms du Worker. Une passkey créée là-bas ne
vaudra pas sur `babynamed.fr`.

La purge RGPD tourne chaque nuit toute seule : *Cron Trigger* du Worker
(`triggers.crons` dans `wrangler.jsonc`) qui lance la tâche
`server/tasks/purge.ts` (`scheduledTasks` dans `nuxt.config.ts` — les deux
expressions doivent rester identiques).

### Quitter Vercel et Neon

Dans cet ordre, avant d'annoncer la nouvelle adresse :

1. **Sauvegarder et copier**, dans `app/` après `npm install` :
   `NEON_URL="postgresql://…" npm run base:copier-neon`
   (PowerShell : `$env:NEON_URL="postgresql://…"; npm run base:copier-neon` ;
   l'URL : *Vercel → Storage → la base → .env.local*, la ligne
   `DATABASE_URL_UNPOOLED`). Deux fichiers dans `.data/`, d'une même photo
   de la base :
   - `neon-sauvegarde-<date>.json` : **toutes** les tables, toutes les
     lignes, telles quelles (le filet : même ce que D1 ne reprend pas y est) ;
   - `neon-vers-d1.sql` : la copie pour D1 (votes rangés en bulletins, vetos
     avec leurs graphies…). Le script nomme en finissant ce qu'il ne reprend
     pas.
2. **Importer**, dans la base D1 neuve : `npm run base:migrer`, puis
   `npx wrangler d1 execute DB --remote --config wrangler.jsonc --file .data/neon-vers-d1.sql`.
   Une garde, en tête du fichier, arrête l'import si la base a déjà des
   comptes (erreur « malformed JSON ») : pas de double import.
3. **Plus personne sur l'ancienne app** à partir de la photo : ce qui s'y
   écrit ensuite n'est pas copié (au besoin, vider D1 et refaire 1 et 2).
4. **Vérifier** sur `babynamed.fr` : `/api/sante` (avec le secret, voir
   « Vérifier »), une connexion par lien e-mail, un vote. Les sessions et
   les passkeys de `vercel.app` ne suivent pas : on se reconnecte une fois.
   (Les clés d'accès ne sont plus copiées : D1 ne les connaît plus depuis la
   migration 0007.)
5. **Effacer** `.data/neon-vers-d1.sql` ; la sauvegarde, la ranger hors du
   dépôt (elle contient des données personnelles), et l'effacer une fois D1
   vérifié.
6. **Supprimer** le projet Vercel (sinon chaque push y construit un code qui
   ne sait plus y tourner), puis la base Neon (*Vercel → Storage → la base →
   Settings*).

### En local, comme en ligne

`npm run preview` construit la version de production et la sert avec
wrangler, dans workerd — le même moteur que Cloudflare, base locale
comprise (`.wrangler/state`). `npm run deploy` construit et déploie depuis le
poste, sans passer par GitHub.

### Sauvegardes chez OVH

D1 garde 7 jours d'historique sur l'offre gratuite (*Time Travel*), dans le
même compte Cloudflare que la base. Une copie **ailleurs** part donc chaque
nuit sur l'hébergement gratuit d'OVH (100 Mo, compris avec le domaine) :
GitHub Actions exporte la base, la compresse, la **chiffre** avec une clé
publique `age`, et la dépose en SFTP dans `sauvegardes/`, hors de `www/`
(jamais servie sur le web). On garde les 30 dernières nuits et la première
de chacun des 12 derniers mois, dans un budget de 90 Mo (l'hébergement en
fait 100) : au-delà, les plus anciennes partent d'abord. Pour se faire une
idée, 200 couples à 600 swipes = une base de 81 Mo, une sauvegarde de 2 Mo. Le script : `scripts/sauvegarde-ovh.sh`
(comment restaurer, en tête) ; le calendrier :
`.github/workflows/sauvegarde-base.yml`, à la racine du dépôt. La politique
de confidentialité le dit : durées dans `CONSERVATION` (`historiqueJours`,
`sauvegardeNuits`, `sauvegardeMois`), GitHub et OVH dans `DESTINATAIRES`
(`shared/utils/editeur.ts`). Changer la rotation, c'est changer ces nombres.

Une fois :

1. **La clé** : `age-keygen -o babynamed-sauvegarde.key` sur son ordinateur
   (sous Windows : `winget install FiloSottile.age`).
   La clé **privée** va dans le gestionnaire de mots de passe (sans elle, les
   sauvegardes sont illisibles — c'est le but) ; la ligne `age1…` (publique)
   devient la variable `AGE_DESTINATAIRE` du dépôt GitHub.
2. **OVH** : *Hébergement → FTP-SSH* : activer le **SFTP** (le FTP simple
   ferait passer le mot de passe en clair) ; noter serveur et identifiant.
3. **Cloudflare** : un jeton d'API limité au compte et à D1 (*My Profile →
   API Tokens → Custom token*, permission *Account → D1 → Edit* ; essayer
   *Read* d'abord, garder *Edit* si l'export le refuse).
4. **GitHub** → *Settings → Secrets and variables → Actions* : secrets
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OVH_SFTP_HOTE`,
   `OVH_SFTP_UTILISATEUR`, `OVH_SFTP_MOT_DE_PASSE` ; variable
   `AGE_DESTINATAIRE`. Puis *Actions → Sauvegarde de la base → Run workflow*
   pour la première.

L'export bloque la base quelques secondes (d'où 03:41 UTC) et compte dans
les lignes lues du jour, une fois par nuit : négligeable.

## Référencement : moteurs et IA

`npm run build` lance `scripts/seo.mjs` **avant** `nuxt build`. Il écrit dans
`public/` (ignoré par git, régénéré à chaque déploiement) :

| Sortie | Rôle |
|---|---|
| `prenom/<slug>/` | une fiche statique par prénom : sens (avec sa certitude), origine, courbe INSEE (ou, pour un petit prénom, ses bébés par an en barres chiffrées, sans pourcentage), graphies, proches — 7 462 pages, dont les 859 sans sens ni origine en `noindex` et hors sitemap (constante `mince`) |
| `prenoms/…` | l'accueil des prénoms (les classements montrés par leurs trois premiers prénoms, filles et garçons ; les origines les plus représentées ; l'alphabet), les classements (tendances, rares, populaires : filles ou garçons d'un geste), la page des **origines** (de la plus représentée à la plus rare) et une page par origine et par lettre (en gras, les prénoms courants). « Offrir babyNamed » vient **après** le tableau : en tête, il repoussait le classement sous la ligne de flottaison |
| `choisir-un-prenom-a-deux/` | **la page de l'application** : fonctionnement, gratuit / payant, données, FAQ ; `WebApplication` + `FAQPage` en JSON-LD |
| `sitemap.xml`, `robots.txt`, `llms.txt` | pour les robots |

Pourquoi une page de l'application à part : `/` est l'app, une coquille
JavaScript. Google l'exécute ; la plupart des robots d'IA (GPTBot, ClaudeBot,
PerplexityBot) non — ils n'y voyaient rien. La coquille porte maintenant une
description et un `<noscript>` qui renvoie vers cette page.

Règles tenues par le script, et vérifiées par `essai-seo` :

- **Domaine** : `NUXT_PUBLIC_SITE_URL`, sinon `https://babynamed.fr`.
  Canoniques, sitemap et llms.txt en dépendent.
- **robots.txt** ferme `/?…` : les boutons des fiches mènent à l'app avec
  `?prenom=` — 7 000 variantes de la même coquille, en `nofollow` aussi. Aucun
  robot d'IA n'est écarté.
- **lastmod** du sitemap = la constante `MAJ`, pas la date du build : un
  lastmod qui change à chaque push est vite ignoré. À monter quand les données
  ou les gabarits changent.
- **Limites du gratuit** lues dans la migration, prix dans
  `NUXT_PUBLIC_PRIX_LISTE` : la page de l'app et llms.txt ne peuvent pas
  annoncer autre chose que ce que fait l'app.
- **Navigation** : les rubriques sous l'en-tête (Tendances, Top 100, Rares,
  Origines, A–Z ; la courante soulignée, le genre en cours gardé), le fil
  d'Ariane, un pied de page en colonnes. Chaque fiche dit dans quels
  classements elle figure, à quel rang, et y mène.
- **Téléphone** : rien ne dépasse à droite à 360 px (vérifié par
  `essai-seo`). Les tableaux tiennent en un mot par en-tête — années et unités
  dans la légende — et défilent dans leur carte si un écran plus étroit ne les
  contient pas.
- **Sélections** (tendances, rares) : un prénom par prononciation, la graphie
  en tête ; le top 100 garde les graphies séparées, comme l'INSEE.
- **llms.txt** (llmstxt.org) : un résumé Markdown pour les assistants qui le
  cherchent. Aucun grand moteur ne s'engage à le lire ; ce qui compte pour
  être cité par une IA, c'est une page lisible sans JavaScript, des robots
  non bloqués, l'index de Bing (qui nourrit ChatGPT et Copilot), et des
  mentions de l'app ailleurs sur le web.

`npm run seo` régénère en local ; `SEO_SORTIE=/tmp/seo npm run seo` écrit
ailleurs, pour relire sans toucher `public/`.

Après le premier déploiement :

1. **Google Search Console** : propriété « domaine » `babynamed.fr`,
   vérifiée par un enregistrement TXT dans le DNS Cloudflare, puis soumettre
   `/sitemap.xml`.
2. **Bing Webmaster Tools** : importer depuis Search Console. C'est l'index
   de ChatGPT (recherche) et de Copilot.
3. **Cloudflare → Security → Bots** : blocage des robots d'IA désactivé,
   `robots.txt` géré coupé (voir « Héberger sur Cloudflare »).

## Le payant

Une liste se débloque **une fois, pour tout le monde dessus**. Ce n'est pas un
abonnement et ce n'est pas un compte : deux parents sur la même liste paient
une fois à deux, et l'un des deux peut payer pour l'autre. Prix par défaut
`6 €`, affiché depuis `NUXT_PUBLIC_PRIX_LISTE`.

| Gratuit | Débloqué |
|---|---|
| les 19 608 prénoms, la recherche, les filtres | le tri sans plafond |
| les accords, le classement, « déjà pris » et les vetos | l'essai avec le nom de famille |
| origine, sens et courbe sur chaque fiche | la projection de classe complète |
| le deuxième parent | le portrait de goûts et la divergence |
| le volet « À revoir » | ce qui cause chaque désaccord |
| 150 prénoms au départ, puis 15/jour, sans fin (par personne) | les observateurs (grands-parents sans veto) |

### Le quota : un départ large, puis un filet

Il était de 20 prénoms par jour : deux minutes de tri, et le mur tombait
pendant la première soirée, **avant le premier accord**. Si chacun dit oui à
15-20 % des prénoms, entre un tiers et la moitié des couples n'avaient encore
aucun accord à ce moment-là — on faisait payer avant d'avoir rendu service,
au moment où l'envie de continuer était la plus forte.

| | Défaut | Colonne (par liste) |
|---|---|---|
| Départ, par personne (toutes ses listes gratuites) | 150 | `quota_depart` |
| Départ, par liste (tous membres) | 300 | `quota_depart_liste` |
| Filet quotidien, une fois le départ épuisé | 15 | `quota_par_jour` |

- Le mur tombe à la deuxième ou troisième soirée, accords à l'écran — et dit
  que demain ça repart : un mur définitif se quitte, il ne s'achète pas.
- Le dernier swipe du jour se sait d'avance (le serveur dit ce qui reste) :
  rien derrière la dernière carte, et le mur tombe dès qu'elle s'envole. On
  montrait la carte suivante le temps que le vote revienne, puis le mur la
  reprenait.
- Le départ par **liste** ferme la porte aux comptes jetables : sans e-mail,
  un compte se crée en trois secondes, et chaque compte invité rapportait
  150 prénoms.
- Pas de « quota total » sec : ceux qui ne paient pas doivent pouvoir finir,
  lentement. C'est eux qui font connaître l'app.
- Offrir une liste plus large : relever ses trois colonnes dans la console D1.

À mesurer après le lancement, sans rien ajouter (tout est déjà en base) :

```sql
-- qui arrive au bout du départ, et combien de listes se vendent
-- (départ consommé = archive du compte + ses bulletins, migration 0005)
select (select count(*) from (
          select u.id from utilisateurs u
            left join membres m on m.user_id = u.id
            left join bulletins b on b.groupe_id = m.groupe_id and b.user_id = m.user_id
           group by u.id
          having max(u.gestes_depart) + coalesce(sum(b.depart), 0) >= 150)) as au_bout_du_depart,
       (select count(*) from utilisateurs)                                     as comptes,
       (select count(*) from groupes where paye_le is not null and not offert) as listes_vendues,
       (select count(*) from groupes)                                          as listes;
```

Si beaucoup arrivent au bout du départ sans payer, le mur est trop tôt ou
l'offre trop faible ; si presque personne n'y arrive, le départ est trop
large et ne vend rien.

La projection de classe est le seul cas où le gratuit montre quand même un
chiffre : celui d'un palmarès public — une graphie, l'an dernier — en disant
ce qu'il rate. Cacher le chiffre ne convainc personne ; montrer l'écart, si.

### Brancher Stripe

Le compte Stripe « BabyNames » a déjà son catalogue, créé le 25 septembre 2026 :

| | |
|---|---|
| Produit | `prod_VKB9yYrGETljLP` — « babyNamed — liste débloquée » (renommé le 27 septembre 2026 : c'est ce nom que la page de paiement et la facture affichent) |
| Prix | `price_1UJWn1GaKiRYW6iYRjRPV7xn` — 6 € **TTC**, paiement unique, clé `babynames_liste` (une clé interne : elle peut rester) |
| Produit cadeau | `prod_VKwNmWd4gQ4IBg` — « babyNamed — liste à offrir » (créé le 27 septembre 2026) : les cadeaux se lisent à part dans les ventes |
| Prix cadeau | `price_1UKGV2GaKiRYW6iYqpmXEHlM` — 6 € **TTC** (inclusive), paiement unique, clé `babynamed_cadeau` |

Le prix est `tax_behavior: inclusive` : si la TVA s'applique un jour (Stripe
Tax ou Managed Payments), le client paie toujours 6 €, et c'est la marge qui
absorbe la taxe — pas l'affichage. En France, un prix affiché à un
particulier est TTC ; un « 6 € » qui devient « 7,20 € » à la caisse, c'est
un panier abandonné et une pratique trompeuse. Ce réglage ne se change plus
une fois posé : c'est voulu.

Pas de code fiscal sur le produit : il n'a aucun effet tant que ni Stripe Tax
ni Managed Payments ne sont allumés, et Stripe demande de ne pas le choisir à
la place du vendeur. Celui qui décrit l'app, vérifié dans l'API :
`txcd_10103000` — *Software as a service (SaaS) — personal use*. (Pas
`txcd_10701411`, « information services », qui exclut explicitement ce
qu'on consulte à travers un logiciel en ligne.)

Les secrets du Worker (*Worker → Settings → Variables and Secrets*, type
*Secret*, ou `npx wrangler secret put NOM`). Les deux variables de l'e-mail
de connexion sont décrites dans « Connexion sans mot de passe ».

| Variable | Valeur |
|---|---|
| `NUXT_STRIPE_SECRET_KEY` | une **clé restreinte** `rk_live_…` (Developers → API keys → Create restricted key) avec **une seule** permission : *Checkout Sessions → Write*. C'est tout ce que le serveur appelle (création et relecture de session) ; volée, elle ne permet ni rembourser, ni lire les clients, ni vider le compte. |
| `NUXT_STRIPE_PRICE_ID` | `price_1UJWn1GaKiRYW6iYRjRPV7xn` |
| `NUXT_STRIPE_PRICE_ID_CADEAU` | `price_1UKGV2GaKiRYW6iYqpmXEHlM` (« babyNamed — liste à offrir »). Oubliée, rien ne casse : les cadeaux passent sur le prix de la liste, et se confondent avec les ventes. |
| `NUXT_STRIPE_WEBHOOK_SECRET` | le `whsec_…` affiché à la création du webhook ci-dessous |
| `NUXT_PUBLIC_SITE_URL` | déjà dans `wrangler.jsonc` : `https://babynamed.fr` |
| `CRON_SECRET` | facultatif : le secret d'administration (`Authorization: Bearer …`). Ouvre `/api/admin/purger` (la purge à la main) et le détail de `/api/sante`. La purge de chaque nuit n'en a pas besoin. |
| `NUXT_STRIPE_TAX_RATE_ID` | **seulement si assujetti à la TVA** — voir « TVA » plus bas. |

**Toujours le domaine de production** pour le webhook :
`https://babynamed.fr/api/paiement/webhook`. Un webhook pointé ailleurs parle
à un code qui n'est peut-être pas celui de production — chaque paiement
serait encaissé et rien ne se débloquerait.

Le webhook existe : `we_1UJWzGGaKiRYW6iY3GrUaM1e`, pointé sur l'ancienne
adresse `vercel.app` — **à repointer** sur `babynamed.fr` au passage, version
`2026-08-26.dahlia` (la même que celle épinglée dans `server/utils/stripe.ts`).
Il écoute **quatre** événements :

| Événement | Effet |
|---|---|
| `checkout.session.completed` | débloque (carte, Apple Pay…) |
| `checkout.session.async_payment_succeeded` | débloque un paiement différé (prélèvement) — sans lui, on encaisse sans débloquer |
| `charge.refunded` | **re-verrouille** si le remboursement est **total** ; un remboursement partiel ne touche à rien |
| `charge.dispute.closed` | **re-verrouille** si le litige est **perdu** ; gagné, rien ne bouge |

Le lien entre un paiement et sa liste est `groupes.paiement_ref` (le `pi_…`),
noté au déblocage. Les votes ne bougent jamais : on retire le déblocage, pas
les données.

**Ce que l'API ne permet pas de régler — à faire dans le Dashboard, une fois :**

1. **Settings → Business → Public details**
   - Nom public : `babyNamed` ; **libellé de relevé** : `BABYNAMED`. Un débit
     qu'on ne reconnaît pas devient une contestation — 20 € de frais pour
     une vente de 6 €.
   - E-mail **et adresse** de support : Stripe les exige sur chaque reçu.
   - Site : `https://babynamed.fr` ; **politique de
     confidentialité** : `…/confidentialite` ; **conditions** : `…/conditions`.
2. **Settings → Business → Customer emails** : **Successful payments** et
   **Refunds** activés, langue par défaut français. *Indispensable* : c'est
   ce qui envoie la facture — et la facture est le « support durable » qui
   rend valable la renonciation au droit de rétractation (voir plus bas).
3. **Settings → Branding** : l'icône (le logo, 128 px minimum) et les
   couleurs `#1a234e` / `#ecbbb6`. La page de paiement reçoit déjà les
   couleurs par l'API (`branding_settings`) ; les reçus et factures, eux,
   ne lisent que ce réglage.
4. **Settings → Payment methods** : carte, Apple Pay, Google Pay et Link
   suffisent pour 6 €. Klarna, Amazon Pay et les moyens locaux étrangers
   peuvent être coupés (frais plus élevés, aucun gain pour un achat à 6 €) —
   facultatif.
5. **Sécurité** : double authentification sur le compte Stripe.

### La facture, et pourquoi elle compte

Chaque session demande une facture après paiement (`invoice_creation`,
0,4 % du montant chez Stripe : 2,4 centimes par liste). Elle part par e-mail
avec le reçu, et son pied porte :

- l'identité du vendeur (nom, SIRET, adresse, depuis `shared/utils/editeur.ts`) ;
- « TVA non applicable, art. 293 B du CGI » en franchise ;
- la confirmation **datée** que l'acheteur a demandé l'accès immédiat et
  renoncé à son droit de rétractation (art. L221-28 13°) ;
- la version des conditions acceptées, et le médiateur de la consommation.

Sans cette confirmation sur un support durable (art. L221-13), la
renonciation ne vaut rien : l'acheteur garde quatorze jours pour se faire
rembourser une liste déjà utilisée. Les reçus seuls ne la portent pas.

L'accord lui-même est recueilli **avant** le paiement : une case jamais
pré-cochée dans l'écran d'achat, que le serveur exige aussi (sans elle,
`400 consentement_requis`, et Stripe n'est même pas appelé). Il est gravé dans
les métadonnées de la session et du paiement (`conditions_version`,
`consentement_le`, `execution_immediate`) : en cas de litige, la preuve est
dans le Dashboard.

### TVA

`shared/utils/editeur.ts` → `tva: 'franchise'` par défaut (micro-entreprise
sous le seuil, mention de l'art. 293 B). **À vérifier sur une facture Tiime.**
Si l'entreprise est assujettie :

1. `tva: 'assujetti'` et `numeroTva: 'FR…'` dans `editeur.ts` ;
2. Stripe → Products → Tax rates → nouveau taux : « TVA », 20 %,
   **inclusive**, France ;
3. son id (`txr_…`) dans `NUXT_STRIPE_TAX_RATE_ID`.

Le prix reste 6 € TTC ; la facture affiche alors 1 € de TVA incluse.

### Tester sans sandbox

Le compte n'a que le mode live. Le trajet se vérifie quand même sans rien
payer — tout est prêt dans Stripe :

- coupon `liste-offerte` : 100 %, limité au produit de la liste débloquée ;
- code promo **`ESSAI-3HACXZ`** : deux utilisations, valable jusqu'au
  25 octobre 2026.

Passer par la caisse avec ce code : session réelle, webhook réel,
`no_payment_required`, liste débloquée et marquée offerte, facture à 0 € par
e-mail (qui doit montrer le pied de page légal). Ensuite, si l'on veut voir
une vraie carte passer : **un** paiement de 6 €, puis un remboursement
**total** depuis le Dashboard — la liste doit alors se **re-verrouiller**
(c'est le webhook `charge.refunded`). Les frais Stripe, eux, ne reviennent
pas : environ 0,34 €.

`essai-caisse.mjs` fait le même trajet hors ligne, contre un faux Stripe.

### Managed Payments, plus tard

Stripe peut devenir **vendeur officiel** (merchant of record) : il déclare la
TVA dans 80 pays, gère les litiges, le support et le droit de rétractation.
Pour 3,5 % de plus, et en collectant la TVA sur chaque vente.

| Par liste à 6 € (carte UE) | Checkout direct | Managed Payments |
|---|---|---|
| Franchise en base de TVA (art. 293 B) | **≈ 5,64 €** nets | ≈ 4,45 € (1 € de TVA collectée par Stripe) |
| Assujetti à la TVA | ≈ 4,64 € + tes déclarations | **≈ 4,45 €**, zéro déclaration |

(Checkout direct : 1,5 % + 0,25 € par carte européenne, plus 0,4 % pour la
facture — voir « La facture ».)

Tant que la micro-entreprise est en franchise, Checkout direct garde un euro
de plus par vente. Le jour où elle en sort, ou où les ventes à des
particuliers d'autres pays de l'UE approchent 10 000 € par an, Managed
Payments devient le bon choix. Le basculer :

1. Dashboard → Settings → Managed Payments → activer ;
2. donner au produit un code fiscal éligible (le Dashboard les étiquette) ;
3. `NUXT_STRIPE_MANAGED_PAYMENTS=1` dans les variables du Worker.

En Managed Payments, le code n'envoie ni facture, ni texte personnalisé, ni
habillage (Stripe les refuse, et émet lui-même reçus et factures en son nom) ;
`essai-caisse.mjs` passe dans les deux positions.

**Attention, constaté le 25/09/2026 contre l'API live** : le compte a Managed
Payments **activé par défaut** (Dashboard → Settings → Managed Payments). Une
session qui ne précise rien part donc en Managed Payments — et Stripe refuse
alors la facture et le texte personnalisé : plus aucune vente possible. Le code
envoie désormais `managed_payments[enabled]` **explicitement**, `false` sans la
variable, `true` avec : le réglage du Dashboard ne décide plus à notre place.
Autant le remettre sur « désactivé » par défaut dans le Dashboard pour que le
comportement affiché corresponde au comportement réel.

### Ce qui débloque, et ce qui ne débloque pas

Une liste est débloquée si et seulement si `groupes.paye_le` est rempli.
Tout — le quota, le nom de famille, la projection, le portrait, les
observateurs, le désaccord expliqué — lit ce seul champ, pour tout le monde
sur la liste.

Il n'est posé que par `livrer()` (`server/utils/stripe.ts`) et n'est retiré
que par `reprendrePaiement()` — webhook signé, remboursement total ou litige
perdu. `livrer()` n'a que deux appelants :

- **le webhook**, après vérification de la signature (HMAC-SHA256 du corps
  brut, moins de cinq minutes, temps constant, n'importe laquelle des
  signatures `v1` pendant une rotation du secret). Sans elle, l'URL du
  webhook suffirait à tout débloquer gratuitement ;
- **le retour du navigateur**, qui n'apporte qu'un identifiant de session :
  le serveur la relit chez Stripe avec la clé secrète, et vérifie qu'elle
  porte bien **cette** liste. C'est la ceinture en plus des bretelles — un
  secret de webhook mal recopié, et sans elle chaque acheteur paierait sans
  rien recevoir.

« Payé » ne veut pas dire `paid` : un code promo à 100 % donne une session à
0 € que Stripe termine avec `no_payment_required`. Tout ce qui n'est pas
`unpaid` se livre ; les listes à 0 € sont marquées `offert`.

`essai-caisse.mjs` fait tout ce trajet contre un faux Stripe : 45 assertions,
dont les trois défauts qu'il a trouvés en naissant (code à 100 % ignoré,
prélèvement jamais débloqué, rotation du secret qui rejetait tout), l'accord
exigé avant paiement, la facture, et les re-verrouillages (remboursement
total, litige perdu — mais pas un remboursement partiel ni un litige gagné).

### Offrir babyNamed : les codes cadeaux

Quelqu'un paie pour quelqu'un d'autre — les grands-parents, une amie, les
collègues. Le cadeau est aussi le meilleur canal d'acquisition : celui qui
offre fait entrer un couple qui ne connaissait pas l'app.

| Étape | Où | Ce qui se passe |
|---|---|---|
| Offrir | une **feuille** (`FeuilleOffrir.vue`), ouverte sur place depuis l'accueil et les réglages ; `/offrir`, **sans compte**, l'ouvre d'elle-même (liens : pages de classement du référencement, en tête et en bas, page de l'app, llms.txt, retour d'un paiement annulé) | nom et mot facultatifs, case d'accord, puis Stripe. Le code (12 caractères) est tiré à l'ouverture de la session et voyage dans ses métadonnées. |
| Recevoir le code | `/offrir/merci?session_id=…` et la **facture** Stripe (champ « Code cadeau ») | le serveur relit la session, enregistre le cadeau s'il est payé (`livrerCadeau`, comme le webhook), rend le code et un lien `/?cadeau=…` à transmettre. |
| L'ouvrir | le lien, ou le code tapé dans « Rejoindre une liste » ou « Débloquer » | le lien traverse la connexion ; la feuille « Un cadeau pour vous » dit de qui, le mot, et propose les listes **pas encore débloquées** ou une nouvelle (les questions habituelles, puis la liste arrive débloquée). |

En base (`cadeaux`, migration 0003) : l'empreinte du code, jamais le code ;
une ligne n'existe qu'une fois le paiement encaissé. Une liste débloquée par
un cadeau a `paye_le`, `offert = 0` et **la référence du paiement du
cadeau** : un remboursement total ou un litige perdu annule le code et,
s'il a servi, re-verrouille la liste (`reprendrePaiement`) — aucun événement
de webhook de plus à écouter.

Règles, et pourquoi :

- **Valable 2 ans** (`CONSERVATION.cadeauMois`) — aucune durée minimale en
  droit français, mais elle doit être annoncée : elle l'est sur la page, la
  facture et les conditions. Échu et inutilisé, il est effacé par la purge.
- **Rétractation** : rien n'est fourni à l'achat, l'acheteur garde ses 14
  jours tant que le code n'a pas servi ; en cochant, il demande le déblocage
  dès l'utilisation et perd alors ce droit (art. L221-28 13°). Une demande
  de rétractation : rembourser le paiement dans Stripe, le webhook annule le
  code.
- **Pas de code promo** sur un cadeau : un cadeau à 0 € serait un code à
  revendre.
- **Code perdu** : Stripe → Payments, chercher l'e-mail de l'acheteur → le
  code est dans les métadonnées du paiement et sur la facture.

En local : le jeu d'essai contient un code payé pour de faux,
**`BEBE-2345-CADE`** (`/?cadeau=BEBE2345CADE`, « de la part de Mamie »),
et la feuille « Offrir » a un bouton « Créer un code sans payer (base locale) ».

Offrir soi-même, sans passer par la caisse — pas d'écran d'administration :
c'est une surface d'attaque pour un geste qu'on fait trois fois par an. La
console D1 suffit (*Storage & Databases → D1 → babynamed → Console*) :

```sql
-- les listes, pour trouver la bonne
select id, nom, code_invitation, cree_le, paye_le, offert from groupes order by cree_le;

-- l'offrir (le code est celui affiché dans « La liste »)
update groupes set paye_le = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), offert = 1
 where code_invitation = 'XXXXXXXXXX' and paye_le is null
returning nom;
```

Pour un ami qui passera par la caisse : un **code promo à 100 %** dans Stripe
(Products → Coupons), il le saisit sur la page de paiement, la liste se
débloque et reste marquée offerte.

### Mettre en production

Le schéma vit dans `server/assets/migrations/` et s'applique tout seul (voir
« Schéma ») : pousser suffit. Avant d'ouvrir la vente :

1. Remplir `shared/utils/editeur.ts` (adresse, téléphone, médiateur).
   **Tant que SIRET, adresse ou téléphone manquent, le paiement reste fermé
   en production** (`503 vente_fermee`, « le paiement ouvre très bientôt » à
   l'écran) — l'app gratuite, elle, marche. Le médiateur ne ferme pas la
   caisse (une adhésion prend quelques jours, et il faut pouvoir tester avec
   le code promo), mais il est obligatoire avant la première vente réelle.
   `GET /api/sante` (avec le secret, voir « Vérifier ») → `legal.bloquants`
   et `legal.manquants`.
2. Les secrets de l'e-mail (`NUXT_EMAIL_CLE`, et l'expéditeur dans
   `wrangler.jsonc`) — voir « Connexion sans mot de passe ». Sans eux, l'app
   ne propose que la passkey : rien ne casse.
3. Offrir les listes qui ne doivent pas prendre le mur (ci-dessus).

Aucun numéro de carte ne passe par l'application : on demande une session à
Stripe, on envoie le navigateur sur *sa* page, c'est lui qui encaisse. Il n'y
a aucun champ de paiement dans le code, et l'essai le vérifie.

### Le désaccord expliqué

« Ce n'est peut-être pas Marius, c'est la longueur. » L'écran « À revoir »
disait qui avait dit quoi, jamais pourquoi — et la réponse était dans les
votes : quelqu'un qui dit non à Marius et oui à des prénoms de 1,8 syllabe
en moyenne ne refuse pas Marius, il refuse trois syllabes.

Rien de nouveau n'est révélé : c'est la même matière que `À revoir` affichait
déjà, lue autrement. Trois garde-fous, et ils comptent plus que la fonction :
on n'explique que le **non** (pointer ce que l'autre aime serait un
argumentaire contre lui) ; il faut **12 oui visibles** chez celui qui refuse ;
il faut **1,2 écart-type** sur un axe où il est réellement constant. Sinon
l'écran se tait — et dit une fois pourquoi, sans quoi la fonction a l'air
cassée. Une explication calculée sur cinq prénoms serait crédible et fausse,
le seul type d'erreur que personne ne remarque.

### « À revoir » : deux volets qui se replient

Les désaccords sont rangés en deux groupes : ceux que vous n'avez pas aimés,
ceux que l'autre n'a pas aimés. Avec des dizaines de prénoms, on ne s'y
retrouvait plus : chaque groupe se replie d'un toucher sur son en-tête
(`PanneauRevoir.vue`), qui garde le compte. L'en-tête reste collé en haut
pendant qu'on fait défiler son groupe : on le replie de n'importe où ;
replié de là, l'écran remonte au début du groupe au lieu de laisser au
milieu de l'autre. Ce qui est replié est retenu sur l'appareil, par liste
(`pr_<liste>_revoir_replies`, effacé avec la liste et à la déconnexion).
Motif ARIA « accordéon » : titre, bouton, `aria-expanded`, `aria-controls` ;
replié, le groupe n'est plus dans la page.

### Les accords : qui a dit quoi, et dans quel ordre

« 2 oui · 1 neutre » ne disait pas qui. Un accord porte désormais les voix
des décideurs (`voix`, dans `communsVisibles`) : un oui de tous se dit
« Oui à deux », carte mise en avant ; sinon une pastille par voix, ♥ Alice,
~ vous — les signes des boutons du tri. Sur un accord chacun a déjà jugé :
le vote aveugle tient. Mais seuls les décideurs lisent les noms ; un
observateur garde les nombres, la famille n'a pas à savoir lequel des deux
n'était que « neutre ».

**L'ordre se range au doigt** : la poignée ⠿ de chaque carte, ou au clavier
la poignée puis haut et bas. **Un seul ordre pour la liste**, pas un par
personne : c'est la courte liste du couple, la décider ensemble veut dire la
voir dans le même ordre (le dernier qui range a raison).
`groupes.ordre_communs` (migration 0010) garde le tableau entier des prénoms
(`PUT /api/groupes/:id/ordre-communs`, refusé à un observateur). Sans
rangement, l'ordre est celui du score : les oui de tous d'abord. Un accord
arrivé après le dernier rangement attend à la fin, marqué « nouveau ». Le
classement pondéré et les duels avaient été retirés parce que l'ordre fin ne
servait pas ; ranger soi-même les cinq derniers prénoms, si.

### Les observateurs

Deuxième code d'invitation, stocké dans `groupes.code_observateur` et créé à
la demande par `POST /api/groupes/:id/observateurs`. Le rôle vient du **code**,
jamais du corps de la requête : sinon l'invité modifie son lien et s'élit
parent, avec droit de veto sur des accords qui ne sont pas les siens.

Un observateur juge et son avis se lit, mais `v_matchs` l'exclut des deux
côtés — ses votes n'entrent pas dans le score, et le quorum ne l'attend pas.
`POST /api/groupes/:id/veto` lui répond `403`. Le jeu d'essai contient Mamie,
qui dit **non à Louise** : `essai-observateur.mjs` vérifie que Louise reste un
accord. Si elle disparaissait, le rôle ne servirait à rien et l'argument de
vente serait un mensonge que personne ne remarquerait avant d'avoir payé.

**Les cœurs.** Sur les accords (Classement › Communs), un observateur a un
bouton cœur, et chaque accord dit « Aimé par Mamie ». Pas de concept de plus :
le cœur, c'est son « oui » sur ce prénom (celui du tri, qui ne compte
toujours ni dans les accords ni dans leur ordre) ; le retirer le repasse en
« neutre », pour que le prénom ne revienne pas dans sa pile. Son « non », lui,
ne s'affiche pas sur les accords : sur la courte liste du couple, un refus de
la famille serait un veto par la bande. Vote à l'aveugle : un observateur ne
voit les cœurs des autres qu'après avoir donné son avis sur le prénom. Les
parents n'ont pas de bouton : ils ont déjà dit oui, c'est un accord.

### Les liens entrants

Deux liens ouvrent l'app ailleurs que sur l'accueil :

| Lien | Fabriqué par | Effet |
|---|---|---|
| `/rejoindre/<code>` | le partage d'une liste (réglages) | rejoint la liste et y entre |
| `/?prenom=louise` | le bouton des fiches publiques (`scripts/seo.mjs`) | ce prénom devient la première carte de la liste où l'on entre (celle en cours, ou celle qu'on crée) |

`/rejoindre/<code>` (`pages/rejoindre/[code].vue`) repart aussitôt vers
`/?code=…`, l'ancienne forme, qui marche toujours : des liens sont déjà
partagés. L'invitation a son adresse à elle parce que c'est l'une des deux
seules que l'app des stores ouvre elle-même (voir « Les apps des stores ») ;
un robot n'y entre pas (`robots.txt`).

Les deux traversent la connexion (`/connexion?code=…&prenom=…`) : c'est
justement quelqu'un qui n'a pas encore de compte qui les suit. Le slug se
résout par `trouverPrenom()` (`useCatalogue.ts`) : l'écriture exacte de la
fiche (`jean-baptiste`), sinon la forme collée, le plus donné à égalité.

Le prénom passe devant **même hors des filtres** — la connexion l'a promis —
et reste épinglé (stockage local, par liste) jusqu'à son jugement, rechargement
et mur du jour compris. Déjà jugé, en accord ou sous veto : un message, pas de
nouvelle carte. `ref=seo` n'est lu par rien : l'app ne mesure pas d'audience.

Les redirections **remplacent** l'entrée d'historique : sinon le bouton retour
ramène sur le lien, qui renvoie aussitôt dans la liste.

## Les apps des stores (iOS, Android)

Le dossier `mobile/` du dépôt est une coquille : une app qui affiche CE site
dans une vue web et lui prête le téléphone. Elle n'a pas d'écran à elle —
tout ce qui suit est donc ici, dans le site. Ce que la coquille fait, comment
la construire et ce qu'il faut regarder sur un vrai téléphone :
`mobile/LISEZMOI.md`.

Le site reconnaît l'app à ce qu'elle ajoute à son agent utilisateur,
`… babyNamedApp/1.0.0 (ios)` (`shared/utils/coquille.ts`, lu par l'app et par
le serveur). Ce n'est pas une sécurité : n'importe quel navigateur peut
s'annoncer ainsi, et n'y gagne que des écrans d'achat en moins.

### Ce qui s'y vend, et par qui

Apple et Google prennent une commission sur ce qui s'achète dans une app **et
sur ce vers quoi elle envoie**. D'où une caisse par endroit, et une seule :

| Où | Qui encaisse | À quel prix |
|---|---|---|
| le site (navigateur, PWA) | Stripe | celui du site (`NUXT_PUBLIC_PRIX_LISTE`) |
| l'app iOS | Apple, par l'achat intégré de l'App Store | celui d'App Store Connect : la page le demande au téléphone |
| l'app Android | personne : rien ne s'y vend | — |

Une liste débloquée, où que ce soit, l'est partout (c'est la même).

| Où | Quoi |
|---|---|
| `useVente()` (`composables/useCoquille.ts`) | `ouverte`, `moyen` (`stripe`, `apple`, ou rien), `prix`, `cadeaux`, `mention`. Chaque écran qui vend le lit : l'offre des réglages, le volet « Portrait » d'une liste gratuite, ce que la fête d'un accord propose de débloquer, « Offrir », le code cadeau de « Rejoindre », le mur du quota |
| `middleware/vente.global.ts` | `/offrir` n'existe pas dans les apps |
| `server/utils/vente.ts` | le serveur refuse (403) la caisse du site, l'achat d'un cadeau et l'usage d'un code venus d'une app — un bouton oublié dans un écran ne vendrait rien |
| le mur du quota | **Android** : « Swipes illimités : sur le site babynamed.fr. », sans lien ni bouton — ce que Google permet à une app où rien ne s'achète. **iOS** : l'offre de l'App Store ; ni le site, ni son prix |
| un code cadeau tapé quand même | « Un code cadeau s'utilise sur le site babynamed.fr, pas dans l'app. » |
| `components/legal/Conditions.vue` | **dans l'app iOS**, le texte ne présente que l'achat par l'App Store (son prix, le reçu et le remboursement chez Apple) : ni le prix du site, ni les codes cadeaux. Ailleurs, tout — l'achat de l'app iPhone compris |

Dans l'app iOS, **ne jamais montrer le prix du site ni dire qu'on achète
ailleurs**. Depuis le 1er octobre 2026 Apple le permet dans l'Union européenne,
mais sous un régime à part : une autorisation à demander, l'achat intégré
proposé à côté, les ventes déclarées, et une commission quand même
(`claude/apps-mobiles.md`, doc du projet). Sans lui, c'est le compte
développeur qu'on risque. Et ne jamais ouvrir une vente dans une app par une
simple mise en ligne du site : une app qui change de comportement après sa
validation, c'est le même risque.

### L'achat dans l'app iPhone

Apple encaisse ; le site ne reçoit ni carte ni adresse, seulement un **numéro
de transaction**. Trois acteurs, et aucun ne croit l'autre sur parole :

| | |
|---|---|
| le serveur (`server/utils/apple.ts`) | tire un **jeton** (UUID) pour la liste, avant l'achat ; relit lui-même chez Apple chaque transaction qu'on lui présente (App Store Server API, avec une clé que lui seul détient). C'est le jeton rendu par Apple qui dit quelle liste débloquer, jamais l'app |
| le natif (`mobile/src/achats.ts`) | ouvre la feuille d'achat d'Apple avec ce jeton ; garde la transaction « en suspens » tant qu'on ne lui a pas dit qu'elle est traitée |
| la page (`composables/useAchatApple.ts`) | passe les plats : elle ne décide ni du prix, ni de la liste, ni de ce qui est payé |

| Route | |
|---|---|
| `GET /api/achats-apple/etat` | l'app iOS peut-elle vendre, et quel produit ? Faux tant que la clé manque ou qu'Apple la refuse : l'app ne propose alors rien |
| `POST /api/groupes/:id/achat-apple` | avant la feuille d'Apple : prend la place (un seul paiement à la fois par liste, Stripe ou Apple), rend le jeton |
| `POST /api/achats-apple` | un numéro de transaction, relu chez Apple : `applique`, `avance`, `rembourse` ou `etrangere` |
| `POST /api/apple/notifications` | le courrier d'Apple (un achat qu'il vient d'encaisser, un remboursement). Une sonnette : on relit chez Apple, on ne le croit pas |

Ce que cela promet, et qu'`essai-apple` éprouve contre un faux Apple :

- **L'app fermée entre le paiement et le déblocage** ne perd rien. Le natif ne
  « finit » une transaction qu'après la réponse du serveur ; StoreKit la
  représente à chaque lancement, et le jeton dit encore pour quelle liste.
  Et sans attendre ce lancement : Apple annonce lui-même l'achat au serveur
  (`ONE_TIME_CHARGE`), qui le relit et débloque — l'autre parent voit la liste
  ouverte même si le téléphone de l'acheteur reste éteint. Ce courrier ne
  désigne rien : seul compte le jeton que rend Apple à la relecture.
- **Une transaction ne débloque qu'une liste, une fois**, qui que ce soit qui
  la présente ; un jeton ne sert qu'à un achat.
- **Deux parents, deux caisses** : un seul paie (la réservation de Stripe,
  migration 0009, vaut pour les deux). Un achat arrivé trop tard — la liste
  venait d'être débloquée par l'autre — n'est pas perdu : il reste
  **d'avance**, et débloque la prochaine liste de l'acheteur, dans l'app comme
  sur le site, avant toute caisse. On ne peut pas le rembourser nous-mêmes :
  seul Apple rembourse.
- **Un remboursement** accordé par Apple re-verrouille la liste (un
  remboursement total seulement, comme pour Stripe) ; annulé, il la rend.
- **Le bac à sable** (TestFlight, la validation d'Apple) débloque pour de bon,
  mais la liste est notée « offerte » : ce n'est pas une vente. Conséquence :
  quiconque installe l'app par TestFlight débloque gratuitement — pas de lien
  TestFlight public.
- **Tant que l'app n'est jamais sortie sur l'App Store, la production d'Apple
  refuse tout** : son API répond 401 à toute demande, même signée d'une bonne
  clé (ce n'est pas dans sa documentation ; ses ingénieurs le disent sur son
  forum, fils 751045 et 806452). Or c'est l'état dans lequel l'app est essayée
  puis validée. Un 401 de la production ne veut donc pas dire « clé fausse » :
  le serveur demande au bac à sable, ouvre la vente s'il accepte la clé, et y
  lit les achats. Une clé vraiment fausse est refusée des deux côtés. Et une
  transaction absente du bac à sable, quand la production n'a pas pu être
  interrogée, n'est pas dite « inconnue » mais « on ne sait pas » : l'app la
  garde. `/api/sante` (avec le secret) le montre : `achat_apple_cle_acceptee`
  ouvre la vente ; `achat_apple_production` est faux avant la sortie et **doit
  passer à vrai après** — sinon les vrais achats ne peuvent pas être vérifiés.
- **Apple en panne, clé refusée** : rien ne se débloque sur un doute, et la
  transaction reste en suspens. La vente elle-même ne s'ouvre que si Apple
  accepte la clé (le serveur la lui présente pour de bon, `appleRepond`), et
  sa feuille d'achat ne s'ouvre pas tant qu'on ne peut rien vérifier : mieux
  vaut pas d'offre qu'une offre qui encaisse sans débloquer.
- **On ne paie pas deux fois** : tant qu'un achat payé attend sa confirmation
  sur ce téléphone, la page n'en lance pas un second.
- **Payé, et la confirmation tarde** (Apple en retard côté serveur, le réseau
  coupé) : l'écran le dit, et la page y retourne d'elle-même — après 8 s,
  20 s, puis 60 s — sans attendre que l'app soit rouverte. Ensuite, c'est le
  prochain retour dans l'app qui reprend.
- Une transaction payée que le serveur **ne reconnaît pas** (le nom du produit
  a changé entre-temps) n'est pas close : elle reste présentable.

Pas de case d'accord dans l'app : l'achat se fait sur la feuille d'Apple, à
ses conditions, et c'est à Apple que se demandent annulation et remboursement.
La version des conditions n'est donc pas gravée dans l'achat ; c'est sa date
(`achats_apple.achete_le`, migration 0012) qui dit laquelle valait.

**Changer le prix** : dans App Store Connect, sur le produit. La page le
redemande au téléphone à chaque ouverture de l'app ; rien à changer ici.

### Le pont

La page et le natif se parlent par messages (`composables/useCoquille.ts`
tient la liste des verbes ; la même est dans `mobile/src/pont.ts`). Le natif
ne sait rien du produit : c'est la page qui décide.

| | |
|---|---|
| `plugins/coquille.client.ts` | « prête » (le natif retire son écran de démarrage et prend les couleurs du thème), un lien reçu pendant que l'app tourne, le retour au premier plan, le bouton « Retour » d'Android (la feuille ouverte, puis l'écran d'avant, puis la sortie) |
| `partagerLien()` | la feuille de partage du téléphone |
| `vibrer()` | le vibreur (une page n'en a pas sur iPhone) |
| `FeuilleCompte.vue` | « Télécharger mes données » : le fichier est lu puis confié au natif — suivi tel quel, le lien remplaçait l'app par du texte brut |
| `entrerApresConnexion()` | Android : la page se recharge pour de bon après la connexion, sinon le cookie de session n'atteint pas le disque à temps |
| `usePasskey.ts` | pas de passkey dans l'app Android (sa vue web ne sait pas) ; l'e-mail y suffit |
| `useTheme.ts` | **« Système » suit le téléphone, pas la vue web.** Celle d'Android répond à `prefers-color-scheme` d'après le thème de l'app qui l'héberge : sur un téléphone en sombre, elle disait « clair » (vu le 07/10/2026). Le natif, lui, le sait : il l'écrit dans son agent utilisateur (`… (android) apparence/sombre`), lu par le petit script de `<head>` **avant** le premier affichage, et le redit quand il change (`apparence`, puis `actif` au retour d'une veille). Un choix fait dans l'app (Clair, Sombre) passe toujours avant |

Le natif ne voit pas la page : chacun de ses messages lui revient avec un
accusé de réception, que poste le script même qui le remet. Le site n'a rien à
faire pour cela — mais `window.__babyNamedNatif` doit exister dès que le site
tourne, puisque c'est à sa présence que le natif reconnaît une page qui écoute
(`mobile/LISEZMOI.md`, « La page écoute-t-elle ? »).

### Les notifications

Ce qui se passe dans une de ses listes quand on n'y est pas : ce que le site
ne sait pas faire quand l'app est fermée. Cinq messages, pas un de plus
(`server/utils/push.ts`) :

| | Quand | Canal Android |
|---|---|---|
| « Nouvel accord » | un vote vient de faire un accord | `accords` : il sonne |
| « Alice a rejoint votre liste » | une arrivée (ou « suit maintenant », en lecture seule) | `accords` |
| « Alice a débloqué la liste : swipes illimités, pour vous aussi. » | la liste débloquée par quelqu'un d'autre — Stripe (retour ou webhook), l'App Store (l'app, le courrier d'Apple, un achat d'avance), un cadeau. Une fois : un rejeu ne redit rien | `activite` : sans bruit |
| « Alice a laissé un commentaire. » | un commentaire ; d'affilée, un seul message par demi-heure et par personne | `activite` |
| « Alice a jugé 25 prénoms de plus que vous. Les accords vous attendent. » | l'un **franchit un palier** d'avance (25, 50, 100…) sur quelqu'un qui décide et n'a pas trié aujourd'hui ; une fois par jour et par liste au plus | `activite` |

- **Pas chaque vote, pas les vetos (ils sont secrets), pas de rappel
  quotidien, pas de réclame.** Une notification qui ne dit rien de neuf
  apprend à les couper toutes, accords compris. Et pas « Alice a aimé un
  prénom que vous n'avez pas vu » : la pile de l'autre ne le lui montrerait
  pas plus tôt (chacun trie à l'aveugle), la promesse ne serait pas tenue.
- **Deux canaux** sur Android (`mobile/src/notifications.ts`) : on coupe
  l'activité dans les réglages du téléphone sans perdre les accords.
- **Sur un geste, jamais à l'ouverture** : « Me prévenir », dans « Mon
  compte » (sur l'accueil — ce n'est pas un réglage de liste), et le bouton de
  la fête d'un accord. Et rien ne s'enregistre sans ce geste, même sur un
  téléphone qui permet les notifications d'office (`usePush.ts` — cinq états,
  dont « refusé dans le téléphone », qui mène à ses réglages).
- **Jamais le prénom** : il s'afficherait sur un écran verrouillé. Ni le
  texte d'un commentaire.
- **Rien de plus à lire pour un vote ordinaire** : l'accord et l'avance se
  déduisent des lignes que le vote lit déjà (`SQL_VOTES_DU_PRENOM` : la voix,
  le nombre de prénoms jugés et le dernier vote de chaque membre). Les
  rythmes (commentaires, avance) tiennent dans la table `limites`
  (`premierDeLaFenetre`), qui ne s'écrit qu'au moment d'envoyer.
- Le téléphone donne un jeton, gardé dans `appareils` (migration 0011,
  `api/appareils`) : un jeton, un compte. Il part quand on coupe, à la
  déconnexion, avec « Déconnecter mes autres appareils », avec le compte, et
  quand le service le dit périmé.
- L'envoi (`server/utils/push.ts`) part **après** la réponse (`enFond`,
  `waitUntil`) : un vote n'attend jamais une notification. Il passe par le
  service d'Expo, qui remet à Apple ou à Google. Le vote sait s'il vient de
  faire un accord sans lecture de plus (`vientDeFaireUnAccord`).

### Les liens

L'app installée n'ouvre elle-même que **deux** adresses :
`/rejoindre/<code>` (une invitation) et `/connexion/app` (le lien de
connexion, quand il a été demandé depuis l'app). Tout le reste s'ouvre dans le
navigateur, app installée ou non : les pages publiques, un lien de connexion
demandé depuis le site, un lien cadeau, le retour d'un paiement. C'est voulu —
qui veut débloquer une liste depuis son téléphone doit pouvoir arriver sur le
site sans que l'app lui prenne le lien des mains.

Deux fichiers le disent aux téléphones, servis par
`server/routes/.well-known/` (404 tant que leurs variables manquent), et
`mobile/app.json` déclare les mêmes adresses : les trois doivent s'accorder.

`/connexion/app` ouvert par un navigateur (la messagerie a gardé le lien pour
elle, ou l'e-mail est lu sur un autre appareil) : la page le dit —
« Continuer dans ce navigateur ? » — et renvoie au code du même e-mail, à
taper dans l'app. Sans cela, on userait le lien dans le navigateur pendant que
l'app attend toujours (`pages/connexion/lien.vue`).

### Le compte de démonstration

Apple et Google valident l'app en y entrant, et on y entre par un e-mail
qu'ils ne peuvent pas lire. `server/utils/demo.ts` : une adresse
(`NUXT_DEMO_EMAIL`) et un code fixe à six chiffres (`NUXT_DEMO_CODE`, un
secret) qui tient lieu de code reçu. L'adresse doit être **impossible** — un
domaine réservé, `demo@babynamed.test` : personne ne peut la posséder, donc
aucun vrai compte ne peut s'ouvrir par mégarde avec ce code. Sans ces deux
valeurs, rien de ceci n'existe.

### Réglages

| Variable | Où | Pour quoi |
|---|---|---|
| `NUXT_APPLE_APP_ID` | `wrangler.jsonc` | `<équipe Apple>.fr.babynamed.app` : les liens ouvrent l'app iOS |
| `NUXT_ANDROID_EMPREINTES` | `wrangler.jsonc` | les empreintes SHA-256 du certificat (Google Play, clé d'envoi) : les liens ouvrent l'app Android |
| `NUXT_DEMO_EMAIL` | `wrangler.jsonc` | l'adresse du compte de démonstration |
| `NUXT_DEMO_CODE` | secret | son code |
| `NUXT_APPLE_IAP_CLE` | secret | l'achat dans l'app iPhone : la clé « Achats intégrés » d'App Store Connect (le contenu du fichier `.p8`), avec laquelle le serveur relit les achats chez Apple. À donner **par un tube**, pas en la collant (la question de `wrangler` ne garde que la première ligne) : `Get-Content AuthKey_….p8 -Raw \| npx wrangler secret put NUXT_APPLE_IAP_CLE` |
| `NUXT_APPLE_IAP_CLE_ID`, `NUXT_APPLE_IAP_EMETTEUR` | `wrangler.jsonc` | l'identifiant de cette clé, et celui de l'émetteur. Tant qu'il manque l'un des trois, l'app iPhone ne propose aucun achat |
| `NUXT_PUBLIC_APPLE_PRODUIT` | `wrangler.jsonc`, facultatif | le produit de l'App Store que l'app vend (défaut : `fr.babynamed.app.deblocage`) |
| `NUXT_APPLE_IAP_API`, `NUXT_APPLE_IAP_API_BAC` | essais | un faux Apple ; jamais en production |
| `NUXT_PUSH_JETON` | secret, facultatif | seulement si la « sécurité renforcée » des notifications est allumée dans le compte Expo |
| `NUXT_PUSH_URL` | essais | un faux service d'envoi ; jamais en production |

`essai-coquille` éprouve tout cela dans un navigateur qui se présente comme
l'app (son agent utilisateur, un faux pont natif), `essai-apple` l'achat de
l'app iPhone contre un faux Apple ; `essai-worker` le refait, pour ce qui en
dépend, dans le Worker de production. La marche à suivre côté Apple (le
produit, la clé, l'adresse du courrier) : `mobile/LISEZMOI.md`.

## Les prénoms qui ont déjà été des tempêtes

Une icône d'orage sur la carte, dans la rangée du haut à côté du genre. La
toucher ouvre sa feuille (`FeuilleTempete.vue`, comme « Voir plus » ouvre
les graphies) : quel ouragan, quand, où, **il y a combien d'années**, le
bilan, ce qui a marqué (une forêt, une rosace, un record), si le nom a été
**rayé des listes**, et un lien vers la source. La fiche du prénom redit la
même chose tout en haut (`DetailTempete.vue`, un seul gabarit). Irma, Hugo
ou Garance ne s'entendent plus tout à fait comme avant là où ils ont
frappé : mieux vaut le savoir en choisissant qu'à la première rentrée.

L'icône est un bouton : un geste qui commence dessus ne fait pas glisser la
carte, et son toucher n'ouvre pas la fiche. Le ton reste celui d'un
bulletin : le bilan une fois, pas le détail des victimes.

Seulement celles qui ont **marqué la France** (`app/utils/tempetes.ts`,
critères et sources en tête du fichier) :

- en métropole, au moins 3 morts, ou 250 000 foyers privés d'électricité, ou
  des dizaines de communes en catastrophe naturelle ;
- outre-mer, depuis 1980, au moins 3 morts, ou des dégâts à l'échelle d'une
  île (sans-abri par milliers, maisons par centaines, récoltes, eau) ;
- ailleurs, les quatre que tout le monde a vus aux informations : Katrina,
  Sandy, Milton, Melissa.

Soit 37 tempêtes et 36 prénoms : 29 cartes de la pile par défaut, 92
graphies en tout. Écartées exprès : celles à un ou deux morts (Louis,
Amélie, Mathis, Amy… : personne ne s'en souvient), les rôles indirects
(Leslie), les noms qui ne sont pas le prénom (Clotilda n'est pas Clotilde,
Tomas aurait marqué tous les Thomas), tout ce qui précède 1980.

**À l'oreille**, comme les votes : une tempête marque tout son groupe de
prononciation (`gp`). Eléanore « se dit comme la tempête Eleanor », Ugo
comme l'ouragan Hugo ; les accents ne comptent pas (Ciarán, Ciaran). C'est
rattaché au chargement du catalogue (`tp`, `useCatalogue.ts`), donc présent
sur la carte d'un groupe comme sur la fiche d'une graphie rare.

Ajouter une tempête : une entrée dans `TEMPETES` (bilan, ce qui a marqué,
`retire` si le NHC a rayé le nom, `source`) ; pour un même nom, la plus
marquante d'abord (c'est elle que l'icône annonce). Rien à toucher côté
serveur ni dans le catalogue.

## Retirer un prénom : déjà pris, ou veto

Deux raisons, deux gestes. Le bouton **« Veto »** ouvre la feuille « Mettre
un veto » (`FeuilleEcarter.vue`, depuis la carte comme depuis un accord), qui
demande pourquoi — « Déjà pris » ou « Autre raison » —, **sans rien cocher
d'avance** : cocher « déjà pris » par défaut ferait publier « mon ex » à qui
tape vite. Le mot « secret » n'apparaît plus à l'écran (il intriguait plus
qu'il n'aidait) ; ce qui compte au moment de choisir est dit en une phrase
sous « Autre raison » : ni votre nom, ni votre note.

Le mot : « Veto », pas « Bloquer ». « Bloquer » l'avait remplacé le
25/09/2026 ; il est reparti le 28 : à côté de « Débloquer cette liste » —
l'achat —, il laissait croire à un lien entre les deux, et le code comme
l'API disaient déjà `vetos`. Même raison pour « Favoris » (le bouton de la
carte) au lieu de « Gardés » dans Classement › Mes choix : un seul nom par
chose.

| | Déjà pris | Autre raison (le veto compté) |
|---|---|---|
| pour | la famille, les amis, quelqu'un qu'on connaît trop | un ex, ce qu'on ne veut pas expliquer |
| qui le voit | toute la liste (observateurs compris), avec l'auteur et sa note | personne : le prénom disparaît, sans nom |
| combien | sans quota (borne technique : 200 par liste) | `BLOCAGES_SECRETS` = 5 par personne et par liste |
| qui le retire | tout décideur (celui d'un autre demande confirmation) | son auteur seul, dans Classement › Mes choix |
| où | La liste › Déjà pris (on les tape AVANT de trier), ou la carte | la carte, ou un accord |
| table | `deja_pris` | `vetos` |

Les deux emportent les **graphies** (même prononciation, `gp` du catalogue) :
une ligne par graphie, rattachées à leur `tete`. Avant, un veto sur Chloé
faisait arriver Cloé à la carte suivante, et chaque graphie coûtait un veto —
avec deux vetos, un ex prénommé Chloé ne s'écartait tout simplement pas. Le
quota compte des têtes (trigger `trg_quota_veto`, migration 0002).

Pas de vetos illimités, même en payant : un secret illimité, c'est un droit
de censure invisible sur les goûts de l'autre, le contraire de ce que vend
l'app. Ce qui s'explique passe par « déjà pris », dont la transparence tient
lieu de limite.

Un « déjà pris » appartient à la liste : effacer son compte le laisse en
place, sans auteur ni note (`on delete set null` + `trg_deja_pris_sans_auteur`).

## Ajouter un prénom qui n'est pas au catalogue

Le catalogue, c'est ce que l'INSEE publie pour les trois dernières années :
le prénom d'une arrière-grand-mère (Jeannine), une graphie ancienne (Jerome,
sans ses accents) ou un prénom inventé n'y sont pas. La recherche du tri les
ajoute : tapé en entier et absent, **« Ajouter « Jeannine » »** apparaît sous
les résultats ; un second geste laisse un mot pour la liste (140 caractères)
et confirme — une faute de frappe ne part pas d'un seul toucher. S'il se dit
comme un prénom connu, celui-ci est proposé d'abord (« Jeanine, se dit
pareil »).

La carte passe **en tête de la pile de chaque membre**, hors filtres et avant
l'ordre par affinité (`ajoutsAJuger`, SectionTrier.vue) : quelqu'un l'a choisie
exprès. Ensuite c'est un prénom comme un autre — votes à l'aveugle, vetos,
« déjà pris », favoris, commentaires, accords ne connaissent qu'un prénom écrit.

| | |
|---|---|
| qui ajoute | qui décide (pas un observateur) ; 60 par heure et par personne |
| qui le voit | toute la liste, avec « ajouté par Alice » et son mot : une proposition n'est pas un vote, mais elle ne se cache pas |
| combien | 200 par liste (`AJOUTS_MAX`, trigger `trg_prenoms_ajoutes_plein`) |
| écriture | `ecrireAjout` (`shared/utils/ajouts.ts`), la même dans l'app et sur le serveur : « jeannine », « JEANNINE » et « Jeannine » font une carte ; l'apostrophe est celle de l'INSEE (M'Mah) |
| retrait | par son auteur, depuis la fiche, tant que **personne d'autre** ne l'a jugé (vote, veto, déjà pris, favori, commentaire) — ce qu'il y avait mis part avec ; ensuite il est à la liste (409 `deja_juge`) |
| compte effacé, liste quittée | la carte reste, sans auteur ni mot (`set null` + `trg_prenoms_ajoutes_sans_auteur`) |
| où | table `prenoms_ajoutes` (migration 0014) ; `POST` et `DELETE /api/groupes/:id/ajouts` ; `ajouts` dans l'état de la liste ; l'export RGPD |
| notification | « Alice a ajouté un prénom à trier. » — canal activité, une par demi-heure et par auteur, jamais le prénom |

**Ce que la carte montre à la place des chiffres du catalogue**
(`useAjouts.ts`) — rien d'inventé :

1. l'historique de l'INSEE pour cette écriture-là :
   `public/data/historique.json.gz`, les 29 555 prénoms publiés depuis 1900 et
   absents du catalogue, par décennie (239 Ko, chargé la première fois qu'une
   carte ajoutée s'affiche) — Jeannine : 218 695 bébés, surtout dans les
   années 1930, le dernier en 2015 ;
2. le prénom qui **se dit** pareil (la clé de prononciation du catalogue,
   `usePhonetique.ts`) : au catalogue d'abord, dans l'historique ensuite — ses
   chiffres à lui, sous son nom ;
3. sinon ceux qui s'écrivent presque pareil, avec leurs chiffres, et le fait
   qu'aucune naissance n'a été publiée depuis 1900.

Ni sens ni origine : une étymologie devinée pour un prénom inventé serait un
mensonge poli. Si l'historique n'a pas pu se charger, la carte ne dit rien de
son absence. Ces prénoms ne comptent ni dans l'ordre par affinité ni dans les
portraits de goûts : leurs chiffres sont des zéros.

`historique.json.gz` vient de `pipeline/export_historique.py`, à relancer à
chaque millésime de l'INSEE, après `export_catalogue.py` : il refuse de tourner
si un prénom donné ces trois dernières années manque au catalogue (les deux
fichiers ne seraient plus du même millésime).

Au retour sur l'app, la liste se relit (trente secondes au moins après son
dernier chargement) : la carte que l'autre vient d'ajouter est là, et la
notification y mène. `essai-ajout` tient tout ça.

## Données personnelles (RGPD)

Tout ce que la loi demande, fait dans l'app plutôt que promis dans un texte :

| Droit / obligation | Où |
|---|---|
| Information (art. 13) | `/confidentialite`, et deux lignes au moment de créer le compte |
| Accès, portabilité (art. 15, 20) | *Mon compte → Télécharger mes données* : `GET /api/moi/donnees`, un JSON lisible — tout ce qui concerne la personne, rien des autres |
| Rectification (art. 16) | *Mon compte → Nom affiché* ; le reste se modifie dans l'app |
| Effacement (art. 17) | *Mon compte → Supprimer mon compte* : `POST /api/moi/supprimer` (mot `SUPPRIMER` exigé), immédiat |
| Effacement d'une liste | *Réglages de la liste → Supprimer cette liste* : `POST /api/groupes/:id/supprimer` (mot `SUPPRIMER` exigé), réservé au propriétaire — le créateur, ou après son départ le plus ancien de ceux qui décident (`server/utils/proprietaire.ts`) —, immédiat, pour tous ses membres |
| Quitter une liste | *Réglages de la liste → Quitter cette liste* : `POST /api/groupes/:id/quitter` ; efface ce qu'on y a donné, laisse ses « déjà pris » et ses prénoms ajoutés sans auteur ; la liste part s'il n'y reste personne pour décider |
| Conservation limitée (art. 5.1.e) | purge chaque nuit : tâche `server/tasks/purge.ts`, lancée par le *Cron Trigger* du Worker ; à la main : `GET /api/admin/purger` avec `CRON_SECRET` |
| Minimisation | e-mail facultatif, enregistré seulement une fois prouvé, et qui ne sert qu'à la connexion ; liens et codes gardés en empreintes ; compteurs d'essais sur des empreintes chiffrées (jamais une IP en clair) ; police servie par l'app (plus d'IP envoyée à Google) |
| Consentement (art. 6.1.a, 7) | les notifications des apps iOS et Android : rien n'est enregistré sans un geste (« Me prévenir »), retiré d'un geste (`usePush`, `api/appareils`) |
| Registre (art. 30) | `docs/registre-des-traitements.md` |
| Traceurs (art. 82 loi I&L) | un cookie de session et du stockage local strictement nécessaires : **pas de bandeau**, et il ne doit jamais en falloir un. Ajouter une mesure d'audience ou un pixel changerait ça — et le registre. |

**Effacer un compte ne doit pas effacer celui des autres.** Avant le bloc RGPD
du schéma, `groupes.cree_par` était en cascade : effacer le créateur d'une
liste effaçait la liste — donc les votes de l'autre parent — et effacer
l'acheteur échouait (`paye_par` sans règle). Les deux passent à `NULL`. Une
liste où il ne reste personne part, payée ou non ; une liste partagée reste,
débloquée, à ceux qui y sont.

**Les durées** vivent dans `shared/utils/editeur.ts` (`CONSERVATION`) : 24 mois
sans ouvrir l'app, 62 jours pour les compteurs, 120 jours de cookie. La purge
et la page `/confidentialite` lisent la même constante. L'activité se note au
plus une fois par jour et par personne (`NOTER_ACTIVITE`, dans la garde des
routes) : c'est elle qui fait courir les 24 mois.

**Une session sur un autre appareil** survit dans le navigateur, pas dans la
base : la garde vérifie que le compte existe encore et répond `401` (cookie
retiré) au lieu de laisser une clé étrangère lever une `500`.

`essai-rgpd.mjs` exerce tout ça comme un utilisateur (37 assertions), avec
« Fantome », un compte semé inactif depuis 25 mois.

## Connexion sans mot de passe

Plus de clé d'accès à recopier, plus de mot de passe. La page `/connexion`
n'a que deux onglets, et ce sont deux **liens magiques** :

- **Inscription** : un prénom et une adresse e-mail. Le compte ne naît qu'une
  fois l'adresse prouvée, par le lien ou le code à 6 chiffres reçus
  (`inscription.post.ts`) ; avant, seule la demande existe (quinze minutes,
  `liens_connexion`, but « inscription »). Une adresse qui a déjà un compte
  reçoit un lien de **connexion** à ce compte — l'écran répond pareil, il ne
  dit à personne qui utilise l'app.
- **Connexion** : l'adresse, et le même lien doublé d'un code. Le code est
  indispensable : l'app installée sur l'écran d'accueil a ses propres
  cookies, et le lien s'ouvrirait dans le navigateur, pas dans elle.

Après l'un ou l'autre, à la **première connexion** d'un compte sans passkey,
l'app la propose (`ProposerPasskey.vue`) : Face ID, empreinte ou code du
téléphone, et plus d'e-mail à attendre la fois suivante. « Plus tard » est
retenu trente jours sur l'appareil ; la passkey reste à un geste sur
l'accueil (*Mon compte*) — plus dans les réglages d'une liste : le compte,
les passkeys, l'apparence et les notifications n'y sont plus, on les y
prenait pour des réglages de cette liste-là.

- **Le code se copie d'un geste.** Un e-mail ne sait rien faire quand on le
  touche (aucun script n'y tourne) : le code y est donc un **lien** vers
  `/connexion/code#c=123456` (`pages/connexion/code.vue`), qui le copie et
  le dit — à l'arrivée quand le navigateur le permet (Chrome), sinon d'un
  bouton (Safari, Firefox veulent un geste). La page ne valide rien et ne
  parle à aucun serveur : le code voyage après le « # », quitte l'adresse
  dès la lecture, et ne vaut rien sans l'adresse qui l'a reçu. Dans
  l'e-mail, il s'écrit d'un seul tenant (« 123456 ») : c'est ce que lisent
  les messageries qui proposent elles-mêmes de le copier (Gmail) et les
  claviers qui le proposent dans le champ (iPhone, `one-time-code`). Le
  champ, lui, accepte un code collé avec ses blancs.

- **La passkey** (WebAuthn) se range dans le trousseau (iCloud, Google,
  1Password…) et suit sur les autres appareils. La base ne garde que la clé
  **publique** ; rien de biométrique ne quitte le téléphone. Vérification
  confiée à `@simplewebauthn/server` (pas de cryptographie maison).
- Après une déconnexion, on revient sur l'onglet Connexion (`?mode=connexion`).
- La **clé d'accès** des premiers comptes n'existe plus (migration 0007,
  le 28/09/2026) : plus personne ne s'en servait, et le seul compte qui n'avait
  qu'elle a été rattaché à la nouvelle inscription de sa titulaire. Un compte
  sans adresse ni passkey n'existe que sur l'appareil de sa session :
  l'accueil l'affiche (« Ce compte n'existe que sur cet appareil »).
- `/api/auth/entrer` (un compte d'un prénom, sans adresse) et
  `/api/dev/entrer` (entrer comme un compte du jeu d'essai, par son prénom)
  ne répondent qu'en **développement** : les essais et les outils de dev
  s'en servent.

| Où | Quoi |
|---|---|
| `server/api/auth/inscription.post.ts` | la demande d'inscription (prénom + adresse) ; adresse déjà inscrite → lien de connexion |
| `server/api/auth/lien*.ts`, `code.post.ts`, `email.*.ts` | lien + code (15 min, un seul usage, 5 codes faux et le lien meurt, empreintes seulement) ; le code accepte inscription et connexion |
| `server/api/auth/passkey/*` | options et vérification (inscription, connexion) ; défi dans un cookie signé de 5 min |
| `server/utils/liens.ts`, `courriel.ts` | création/consommation des liens, naissance du compte (`ouvrirCompteInscrit`) ; envoi (OVH en SMTP, ou Brevo/Resend par API) |
| `app/components/FormulaireEmail.vue`, `ProposerPasskey.vue`, `MoyensConnexion.vue` | adresse → code (inscription, connexion, vérification) ; la passkey proposée ; *Mon compte → Se connecter* |
| `app/pages/connexion/lien.vue` | le lien de l'e-mail : jeton après le `#`, effacé de l'adresse, **un bouton** avant de le consommer (les robots des messageries ouvrent les liens) ; l'invitation ou le prénom qu'on suivait sont repris (`utils/entreeEnAttente`). La même page sous `/connexion/app`, quand le lien a été demandé depuis l'app des stores (`lienDe`, `server/utils/liens.ts`) |

**Le domaine, avant tout.** Une passkey est liée au domaine où elle est
créée : `babynamed.fr`. En changer plus tard rend les passkeys existantes
inutilisables. Il sert aussi à l'e-mail : `contact@babynamed.fr`.

**L'e-mail (la boîte OVH du domaine)** — le prestataire est nommé dans
`shared/utils/editeur.ts` (`COURRIEL`), et la politique de confidentialité le
cite d'elle-même. Par défaut, la messagerie Zimbra comprise avec
`babynamed.fr`, en SMTP depuis le Worker (sockets TCP de Cloudflare,
bibliothèque `worker-mailer`, port 465 chiffré). Rien de plus à payer :

1. Dans l'espace client OVH, créer la boîte (par exemple
   `contact@babynamed.fr`) et lui donner un mot de passe long, propre à elle.
2. En secret du Worker : `npx wrangler secret put NUXT_EMAIL_CLE` → ce mot
   de passe. L'adresse est `NUXT_EMAIL_EXPEDITEUR` dans `wrangler.jsonc`
   (`babyNamed <contact@babynamed.fr>` : la boîte elle-même, OVH refuse
   d'envoyer au nom d'une autre). Le serveur : `NUXT_EMAIL_SMTP`,
   `ssl0.ovh.net:465` par défaut.
3. DNS (zone Cloudflare) : les MX, le SPF et les deux CNAME **DKIM** d'OVH
   (espace client → E-mails → DKIM) ; ajouter un DMARC
   (`_dmarc` TXT `v=DMARC1; p=none; rua=mailto:contact@babynamed.fr`). Sans
   DKIM, Gmail range les codes en indésirables.
4. `/api/sante` (avec le secret) → `presence.courriel: true` ; s'inscrire avec sa propre
   adresse pour voir l'e-mail arriver.

Limites à connaître : les boîtes mutualisées d'OVH plafonnent l'envoi (de
l'ordre de 200 e-mails par heure sur MX Plan ; OVH ne publie pas de chiffre
pour Zimbra Starter). Au lancement, largement assez. Si ça coince (plafond,
indésirables), Brevo (français, 300 e-mails par jour gratuits) est prêt :
`COURRIEL.fournisseur = 'brevo'`, sa clé d'API dans `NUXT_EMAIL_CLE`, suivi
des clics coupé ; Resend de même (`'resend'`).

En local, sans clé, rien ne part : les e-mails arrivent dans une boîte de
développement (*Mon compte → Outils de développement*, ou
`/api/dev/courriels`). Alice a une adresse vérifiée, `alice@exemple.test`.
Les passkeys marchent sur `http://localhost:3000` (pas sur une adresse IP :
WebAuthn refuse `127.0.0.1` comme domaine).

**Recevoir les e-mails pour de vrai, en local** : une ligne dans `app/.env`
(jamais commité), puis relancer `npm run dev` :

```
NUXT_EMAIL_CLE=le-mot-de-passe-de-contact@babynamed.fr
```

L'e-mail part par la même boîte OVH qu'en ligne (expéditeur
`babyNamed <contact@babynamed.fr>` par défaut, serveur `ssl0.ovh.net:465`),
et son lien ramène au serveur local : il suit l'adresse de la page d'où l'on
a demandé le code. Sous `nuxt dev`, c'est `nodemailer` qui envoie (le Worker
utilise `worker-mailer`, qui a besoin des sockets de Cloudflare) : après une
mise à jour du dépôt, `npm install`. Le message reste aussi dans la boîte de
développement.

## Sécurité

Audit du 25 septembre 2026 : ce qui a été trouvé, et ce qui est en place.

| Risque | Parade |
|---|---|
| Deviner un code d'invitation (8 hexadécimaux : 4 milliards, une liste parmi mille tombe en une demi-journée à 100 essais/s) | nouveaux codes à 10 caractères (30^10) ; essais limités (10/h par compte, 30/h par IP) ; les anciens codes restent valables |
| Deviner un code reçu par e-mail (un million de valeurs) | 5 essais par lien, 10 par adresse et quart d'heure, 30 par IP |
| Créer des comptes ou des listes à la chaîne | 12 comptes/h par IP, 20 listes/jour par compte |
| Un observateur (lecture seule) récupérait le code qui fait entrer comme **membre** | les codes ne sont plus envoyés aux observateurs, ni créables par eux |
| Cookie volé ou téléphone perdu : une session signée ne se révoque pas | génération de sessions en base ; *Mon compte → Déconnecter mes autres appareils* |
| Requête forgée depuis un autre site (CSRF) | cookie `SameSite=Lax`, **et** refus des requêtes `Sec-Fetch-Site: cross-site` ou d'une autre `Origin` (`server/middleware/origine.ts`) |
| Script injecté (XSS) | Vue échappe tout (aucun `v-html`) ; **CSP à nonce** sur la coquille (`server/plugins/securite.ts`), CSP stricte sur les fiches statiques |
| Détournement de clic, reniflage de type, fuite d'adresse | `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS 2 ans (`server/entetes-securite.ts` ; sur les réponses du Worker par `server/middleware/entetes.ts`, sur les fichiers statiques par le `_headers` qu'écrit `modules/entetes-cache.ts`) |
| Écrire un mégaoctet par requête (prénom, filtres) | prénoms validés (60 caractères, lettres), filtres bornés à 4 Ko |
| Lien de connexion détourné par un en-tête `Host` forgé | sur Cloudflare, une requête n'atteint le Worker que par l'un de ses noms : l'adresse de la requête est sûre ; `X-Forwarded-Host` n'est jamais lu |
| `/api/admin/migrer` (du SQL derrière un secret en clair dans l'URL) | retirée |
| `/api/sante` publique renvoyait le message d'erreur du pilote de base | message générique en production |
| `/api/sante` publique détaillait la configuration (secrets posés, vente ouverte, médiateur manquant) | détail réservé au secret d'administration ; en public, `{ "ok": true }` |
| Nuxt 4.4.8 : failles connues (îlots serveur, cache de payload) | Nuxt 4.5.2, `npm audit` : 0 vulnérabilité |

Déjà bon avant l'audit, et vérifié : requêtes SQL paramétrées partout ;
vote aveugle appliqué côté serveur ; webhook Stripe signé et comparé en temps
constant ; aucune donnée de carte dans l'app ; routes de développement
absentes du build ; service worker qui ne met jamais `/api/` en cache.

La CSP ne s'applique qu'en production (Vite a ses propres scripts en
développement). Pour la vérifier : `npm run preview` (la version de
production dans workerd), puis ouvrir la page et regarder la console :
aucune ligne « Refused to… ».

`essai-connexion` couvre les passkeys (authentificateur virtuel de Chrome),
le lien et le code, la révocation, les limites (à leur valeur de production,
voir `essai-connexion.env`), l'origine, les observateurs, les tailles et les
en-têtes.

## Mentions légales et vente à des particuliers

`shared/utils/editeur.ts` est la **seule** source de l'identité du vendeur :
mentions légales, conditions, confidentialité, pied de facture Stripe et
`/api/sante` la lisent. Chaque champ obligatoire vide s'affiche en rouge
« à compléter » sur les pages publiques. À remplir avant de vendre :

- **SIRET, adresse professionnelle, téléphone** (LCEN, art. 6 III : le
  téléphone est exigé pour une personne physique) ;
- **médiateur de la consommation** — obligatoire pour vendre à des
  particuliers, même 6 € (art. L612-1 ; amende jusqu'à 3 000 € pour une
  personne physique). Adhérer à un médiateur agréé (liste sur
  economie.gouv.fr/mediation-conso), puis
  `mediateur: { nom, adresse, site, email, telephone }` ;
- **régime de TVA** (voir « TVA »).

La plateforme européenne de règlement en ligne des litiges (RLL/ODR) a fermé
le 20 juillet 2025 : son lien n'a plus à figurer nulle part.

Pages publiques, lisibles sans compte : `/mentions-legales`, `/confidentialite`,
`/conditions` (utilisation **et** vente), `/accessibilite`. Changer le texte des
conditions, c'est changer `VERSIONS_TEXTES.conditions` : la version acceptée
est gravée dans chaque paiement.

## Accessibilité

Visée : RGAA 4.1.2 (WCAG 2.1 AA). Déclaration volontaire publiée sur
`/accessibilite` — une microentreprise n'y est pas obligée, mais elle dit ce
qui marche et à qui écrire.

- Contrastes AA partout, thème sombre compris (`--doux`, `--oui`, `--non`,
  `--neutre` redescendus d'un cran).
- Clavier : focus visible, lien d'évitement, **tri aux flèches** (← non,
  → oui, ↓ neutre), volets du classement en vrais onglets (flèches, Début,
  Fin).
- Dialogues (`useDialogue`) : focus dedans, fond `inert`, Tab qui boucle,
  Échap qui ferme, focus rendu à la fermeture — feuilles, fiche, fête d'un
  accord, confirmation « écarter la famille ».
- Lecteurs d'écran : titre par écran annoncé (`NuxtRouteAnnouncer`), prénom
  suivant annoncé dans le tri, courbes décrites, états des filtres dits.
- Mouvement réduit : tout s'arrête, le fond qui respire compris (il reprend
  alors le lavis immobile). L'app n'est plus bloquée en portrait.

**Le fond qui respire** (`Ambiance.vue`) : le lavis menthe et pêche du haut
dérive doucement, et deux reflets, un menthe et un pêche, se croisent dans
le bas de l'écran. Un fond par page (il glisse avec elle pendant les
transitions, la page qui bouge est isolée), animé seulement en `translate`,
`scale`, `rotate` et `opacity` : le compositeur le déplace, **rien ne se
repeint** (`essai-ambiance` le mesure : zéro Paint en trois secondes). Il se
fige sous une feuille ou une fiche, dont le voile floute ce qui est
derrière.

`essai-accessibilite.mjs` passe axe-core (WCAG 2.0/2.1 A et AA) sur chaque
écran et chaque dialogue, en clair et en sombre, et vérifie au clavier ce
qu'aucun outil ne voit. Il lui faut axe-core : `npm i -D axe-core` (ou
`ESSAI_AXE=/chemin/axe.min.js`).

**Un dialogue ne s'ouvre jamais là où on ne le voit pas.** Il rend inerte tout
ce qui n'est pas lui : ouvert dans un onglet qu'on vient de quitter (inerte,
lui aussi) ou dans un volet replié, il fige la page entière — plus rien ne
répond, il faut recharger. C'était le cas de la fête d'un accord, qui attend
la réponse du serveur : un oui, un changement d'onglet avant qu'elle
n'arrive, et l'écran restait sur « Vous êtes d'accord » sans qu'aucun bouton
ne marche. Deux règles depuis :

- ce qui s'ouvre **après une réponse du serveur** est tenu par la liste,
  au-dessus des onglets : `g.feter()`, comme `g.ouvrirFiche()` et
  `g.ouvrirDebloquer()`. Une feuille rangée dans un onglet ne s'ouvre que
  d'un toucher dans cet onglet ;
- le dialogue du dessus **se ferme de lui-même** si un de ses ancêtres devient
  inerte (`useDialogue`) : la recherche restée ouverte dans le tri sous une
  fête dont on touche « Voir nos accords », par exemple.

`essai-fete` rejoue ces cas avec un serveur ralenti.

## Schéma

`server/assets/migrations/` fait foi : un fichier numéroté par changement
(`0001_initial.sql`, puis `0002_…`), **jamais modifié une fois poussé**. La
table `d1_migrations` (la même que wrangler) dit lesquels sont appliqués.

Ils s'appliquent tout seuls : au démarrage en local, et à la première
requête en production (`server/utils/db.ts`) — chaque fichier en un lot,
avec sa ligne de suivi : à moitié appliqué, il ne l'est pas du tout. Pour
les appliquer avant de pousser : `npm run base:migrer`.

SQLite n'a pas `alter table … add column if not exists` : une migration
s'écrit pour être jouée une fois, c'est la table de suivi qui l'empêche de
repasser.

Un déclencheur s'écrit avec `BEGIN` et `END;` **en majuscules**.
`npm run base:migrer` passe par l'API de D1, qui découpe le SQL elle-même
et ne reconnaît le corps d'un déclencheur qu'ainsi : en minuscules, elle
coupe au premier `;` du corps (« incomplete input »), alors que SQLite, le
local et l'app acceptent le fichier. `scripts/verifier-migrations.mjs`, lancé
par `npm run build`, refuse un fichier qui l'oublie.

## Ce qu'un bord d'écran change

Sur Android, avec la navigation par gestes, **un glissé parti du bord de
l'écran est le « retour » du système** : la page ne le reçoit jamais. La
tirette de l'accueil (le bord droit, pour retourner dans la liste en cours)
ne se tirait donc pas — elle faisait reculer, ou sortir de l'app (vu dans
Expo Go le 07/10/2026). Une page n'y peut rien ; elle peut ne pas exiger le
bord. On entre maintenant dans la liste par **un glissé vers la gauche parti
de n'importe où** sur l'accueil (`SectionAccueil.vue`), la tirette suit le
doigt et dit quand lâcher ouvrira ; elle reste, et se touche.

Trois gardes pour que faire défiler l'accueil n'ouvre jamais rien : le geste
se décide dans ses dix premiers pixels (vers la gauche, nettement plus couché
que debout) ; `touch-action: pan-y` laisse le défilement au navigateur, qui
annule alors le pointeur ; au lâcher, il faut être allé assez loin. Le doigt
seulement — à la souris, on sélectionne du texte. `essai-geste` le joue avec
de vrais points de contact (`glisserDuDoigt`), pas avec la souris.

Ce qui reste au système : un glissé parti du bord lui-même, sur Android. Pour
que la tirette s'y tire aussi, il faudrait que l'app native retire cette zone
aux gestes du système (`setSystemGestureExclusionRects`) — du code natif, à
compiler, pas dans Expo Go. Pas fait.

## Ce qu'un clavier de téléphone change

Deux choses qu'un navigateur d'ordinateur ne montre pas. Ensemble, elles
faisaient que la recherche d'un prénom n'affichait ses résultats qu'une fois
le clavier rangé (05/10).

**Il compose le mot avant de le valider.** Un clavier Android garde le mot
en cours « en composition » (souligné, les suggestions au-dessus) jusqu'à
l'espace, Entrée ou sa fermeture. Or `v-model` attend la fin d'une
composition pour mettre son modèle à jour : le champ affichait « mar », la
liste restait vide, et Entrée validait le mot puis prenait dans la foulée un
premier résultat que personne n'avait vu. Tout champ auquel l'écran **répond
pendant qu'on écrit** lit donc chaque `input` (`app/utils/frappe.ts`) :

```vue
<input :value="recherche" @input="recherche = frappe($event)">
```

C'est le cas de la recherche du tri, de « Déjà pris », des deux confirmations
`SUPPRIMER` et de l'adresse e-mail, dont le bouton se dégrise à la frappe. Un
champ qu'on ne lit qu'à l'envoi peut garder `v-model`.

**Il couvre le bas de l'écran, et ne le dit pas toujours.** Selon le
navigateur, la page est redimensionnée (Android, `interactive-widget=
resizes-content`), ou seule la « vue visible » rétrécit (iPhone), ou rien ne
bouge. `useClavier` compare le cadre des éléments fixes à la vue visible —
pas `innerHeight`, qui la suit parfois sans que la page change — et une
feuille s'arrête au ras du clavier. La recherche, elle, ne compte pas
là-dessus : sa feuille est **haute dès l'ouverture** (`<Feuille haute>`), le
champ épinglé en haut (slot `#fixe`), les résultats juste dessous. Rien ne
saute quand la liste s'allonge, et même sans aucun signal du navigateur les
premiers résultats sont au-dessus du clavier. Faire défiler la liste range le
clavier. **Entrée aussi, et elle ne choisit rien** : le premier résultat prend
le focus (au clavier, une seconde Entrée le choisit). Le prénom tapé en
entier est toujours la première ligne.

Sur les pages publiques, le grand champ de `/prenoms/` et de
`/chercher-un-prenom/` est dans le fil de la page, ses suggestions dessous.
Quand on y entre sur un téléphone, il monte en haut de l'écran, juste sous
l'en-tête (`scripts/recherche-client.js`). Sur un ordinateur, rien ne bouge.

`essai-recherche` et `essai-seo` gardent tout ça ; « Taper comme un
téléphone », dans essais/LISEZMOI.md, dit comment un essai compose un mot.

## Ce qui grossit avec l'usage

Une liste qui a servi n'est pas le jeu d'essai : des centaines de prénoms
jugés, des dizaines d'accords et de désaccords. Le 05/10, « à force de
naviguer », les swipes et les changements d'écran prenaient des secondes.
Rien ne fuyait (la mémoire est stable d'un aller-retour à l'autre) : c'est le
travail fait à chaque geste qui grossissait avec la liste. Mesuré sur le build
de production, processeur ralenti quatre fois (un téléphone moyen), 600
prénoms jugés par l'un et 480 par l'autre :

| | avant | après |
|---|---|---|
| écran figé à chaque swipe | 0,8 à 0,9 s | moins de 0,06 s |
| … une fois le classement ouvert | **8 s par swipe** | pareil qu'au-dessus |
| ouvrir « À revoir » | 7 à 8 s | 0,3 s |
| ouvrir « Mes choix » | 6 à 7 s | 0,1 s |
| ouvrir le classement | 0,9 s | 0,6 s |
| revenir à l'accueil, rentrer dans la liste | 1,2 à 1,6 s | 0,5 à 0,7 s |
| mémoire | 50 Mo | 15 Mo |

Cinq règles en sortent. Chacune a coûté des secondes :

- **Ce qui est gros n'est pas réactif.** Les 19 608 fiches du catalogue sont
  `markRaw` (useCatalogue.ts) ; les votes, les prénoms déjà jugés, les oui et
  les favoris sont des `shallowRef` (VueGroupe.vue). On les **remplace d'un
  bloc** (`x.value = nouveau`), on ne les modifie jamais sur place : l'écran
  ne le verrait pas. Dans un `ref`, chaque `p.sexe` lu par un filtre passait
  par Vue ; refaire la pile après un vote prenait un quart de seconde sur un
  ordinateur, et le catalogue pesait 35 Mo de plus.
- **Ce qu'on ne regarde pas ne travaille pas.** Les onglets d'une liste et
  les volets du classement restent montés une fois ouverts. `<EnVeille
  :actif>` leur sert l'état de la liste « en veille » (`enVeille`, dans
  etatGroupe.ts) : ils ne suivent les votes que pendant qu'on les regarde, et
  rattrapent d'un coup au retour. Un volet qui ne se sert pas de `actif` ne
  le reçoit pas en prop : il se redessinait à chaque changement de volet.
- **Pas de calcul sur tous les votes par ligne.** « À revoir » expliquait
  chaque désaccord en relisant tous les votes, deux fois par ligne
  (`expliquerDesaccords` le fait maintenant une fois pour toute la liste,
  mêmes phrases).
- **On ne range que ce qu'on montre.** La pile montre deux cartes :
  `premiers()` prend la tête de l'ordre sans trier les 7 500 autres, les
  filtres ne repassent pas sur le catalogue à chaque vote, et la note
  d'affinité se calcule une fois par prénom, pas à chaque comparaison.
- **Pas de règle que le navigateur doit revérifier sur toute la page.** Le
  fond se figeait par `body:has([aria-modal="true"])` : à chaque changement
  de la page, le navigateur la reparcourait en entier (33 000 nœuds sur une
  grosse liste). `useDialogue` pose `html.dialogue` à la place. Les cartes
  hors écran des longues listes ne sont ni stylées ni mises en page
  (`content-visibility: auto`).

`essai-fluidite` garde tout ça sur une liste semée de 450 + 360 votes.

Pour mesurer soi-même : « Mesurer sur une liste qui a servi », dans
essais/LISEZMOI.md — avec les deux pièges de l'outil qui ont d'abord fait
croire à une fuite de mémoire, puis à une feuille de recherche de huit
secondes.

## Ce que `nuxt dev` ne montre pas

`nuxt dev` tourne sous Node, fichier par fichier ; la production est un
Worker empaqueté par Nitro. Deux pannes n'ont existé que là : le corps d'un
`DELETE` perdu (d'où les routes en `POST`), et, le 28/09, aucune passkey ne
se créait (erreur 500). Nitro tient tout module pour « sans effet de bord »
sauf ceux listés dans `nitro.moduleSideEffects` : l'`import 'reflect-metadata'`
dont @simplewebauthn/server a besoin disparaissait du bundle. Il est listé
(nuxt.config.ts) et chargé au démarrage (`server/plugins/reflet-metadonnees.ts`).

Un changement de dépendance ou de configuration Nitro se vérifie donc sur le
build : `sh essais/relance-worker.sh essais/essai-worker.mjs` (voir
essais/LISEZMOI.md).

## Vérifier

`GET /api/sante` dit ce qui est branché sans révéler aucune valeur. En
production, le détail demande le secret d'administration (`CRON_SECRET`, le
même que pour la purge à la main) ; sans lui, la route répond seulement
`{ "ok": true }` (503 et `{ "ok": false }` si la base ne répond pas), de quoi
brancher une sonde de disponibilité. En développement, tout est lisible.

```powershell
curl.exe -H "Authorization: Bearer $env:CRON_SECRET" https://babynamed.fr/api/sante
```

```json
{ "presence": { "base": true, "base_variable": "DB (Cloudflare D1)", "secret_session": true,
                "paiement": true, "paiement_webhook": true, "purge_quotidienne": true },
  "legal": { "complet": false, "manquants": ["adresse", "telephone", "mediateur"],
             "bloquants": ["adresse", "telephone"], "vente_ouverte": false },
  "base": { "joignable": true, "moteur": "d1", "tables": 14,
            "migrations": { "appliquees": ["0001_initial.sql"], "rgpd.effacement_sans_cascade": true } } }
```

`legal.vente_ouverte: false` en production = le paiement est fermé tant que
`bloquants` n'est pas vide.

`"moteur": "d1"` partout : en local, c'est la D1 que simule wrangler.
