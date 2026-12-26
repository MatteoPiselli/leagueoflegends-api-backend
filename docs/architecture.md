# Architecture backend

Voir aussi : [acces.md](acces.md) (connexion, liste d'accès, protection de l'API) et [esport.md](esport.md) (données esport).

## Contexte

SummonerFinder est une app **privée** : une clé Riot personnelle, utilisée par le propriétaire et une liste fermée d'invités (amis, recruteurs). Elle n'est pas destinée au public et ne demandera pas de clé production.

## État avant la refonte (audit du 2026-12-21)

Ce code a été remplacé le 2026-12-26. Cette partie est gardée pour mémoire, elle ne décrit plus l'app.

Express 4.16.4, JavaScript CommonJS, Mongoose 8, `fetch` natif vers l'API Riot, déploiement Vercel (`vercel.json` au format legacy), API ouverte à tous.

```mermaid
flowchart LR
  R[routes/*] --> C[controllers/*]
  C --> S[services/x/xService]
  S --> AS[xApiService]
  S --> DS[xDbService]
  S -. contourne .-> M
  AS --> A[api/*Api]
  DS --> M[database/models/*]
  U[utils/riotRateLimit] --> A
```

Problèmes majeurs de cet ancien code :

- **Budget Riot** : 101 appels pour une requête de stats champions (limite 100 / 2 min), 429 avalés (`utils/riotRateLimit.js:14`), pause de 120 s incompatible avec Vercel.
- **Sécurité** : API publique sans rate limit, sans validation, injection NoSQL via `req.query.queueType` (`championDbService.js:7`), paramètres non encodés dans les URL Riot, clé Riot en query string.
- **Couches** : `*ApiService` passe-plats, doublon `championApi` / `matchApi`, services qui importent directement le modèle `Summoner`.
- **Erreurs** : try/catch recopié dans chaque controller, message Riot renvoyé au client, pas de 404.
- **Données** : pas d'index unique, pas de TTL, historique de matchs figé, masteries qui s'accumulent.
- **Tests** : 6 fichiers d'intégration vides, CI qui ne lance pas les tests.

## Architecture

Backend en TypeScript, organisé par domaine, en production depuis le 2026-12-26. Seul le serveur Next appelle ce backend.

```
src/
  app.ts                    # point d'entrée Vercel : importe express, `export = app`
  create-app.ts             # configureApp() ajoute middlewares et routes ; createApp() pour les tests
  local.ts                  # écoute locale, `yarn dev` (remplace bin/www)
  config/env.ts             # variables validées au démarrage (zod)
  lib/
    db.ts                   # connexion Mongo mise en cache (serverless)
    cache.ts · errors.ts · owner.ts · schemas.ts · stats.ts      # outils partagés par les modules
    riot/client.ts          # X-Riot-Token, EUW fixe (euw1 / europe), retry sur 429 (Retry-After)
    riot/rate-limiter.ts    # file d'attente qui respecte les limites de la clé
    esport/                 # leaguepedia.ts, http.ts, types.ts
  middlewares/
    internal-auth.ts        # header X-Internal-Token obligatoire
    require-owner.ts        # routes d'admin : X-User-Id = discord:<OWNER_DISCORD_ID>
    error-handler.ts · not-found.ts · validate.ts · rate-limit.ts
  modules/
    summoner/ ranked/ matches/ masteries/ champion-stats/ profile-insights/ refresh/ esport/ access/
      *.routes.ts · *.controller.ts · *.service.ts · *.repository.ts
      *.model.ts · *.schema.ts · *.types.ts      # seulement ceux dont le module a besoin
  scripts/                  # rattrapage des icônes de profil, lancé à la main
tests/
  unit/ · integration/      # Supertest + mongodb-memory-server
```

```mermaid
flowchart LR
  NEXT[Serveur Next] -->|X-Internal-Token| MW[internal-auth + rate-limit + validate]
  MW --> CT[controller]
  CT --> SV[service]
  SV --> RP[repository]
  RP --> DB[(MongoDB)]
  SV --> RC[lib/riot/client]
  RC --> RIOT[API Riot EUW]
  SV --> EC[lib/esport/leaguepedia]
  EC --> LP[API Leaguepedia]
  CT -. erreur .-> EH[error-handler]
```

### Pile

Express 5.3, zod 4.6, Mongoose 9.13, TypeScript 6.0, Jest 30 + ts-jest 29, Supertest 7, mongodb-memory-server 12, helmet 9, express-rate-limit 8, ESLint 9 + typescript-eslint 8. Modules CommonJS (`"type": "commonjs"`, `module: nodenext`), Node 22.

- TypeScript 7 est écarté tant que ts-jest (`<7`) et typescript-eslint (`<6.1`) ne le supportent pas.
- ESLint 10 est écarté : une de ses dépendances (`hookified`) exige Node 22.18, le poste local est en 22.14.
- `vercel.json` ne contient que la région, Paris (`cdg1`) : sans elle, les fonctions tournent à Washington et chaque appel à Riot EUW et à la base traverse l'Atlantique (environ 0,1 s par aller-retour). Pas de `builds` ni de `routes`, qui repasseraient Vercel en mode ancien et couperaient la détection d'Express.
- Vercel détecte Express sans configuration dans `src/app.ts`, à condition que ce fichier importe lui-même `express` (sinon : `No entrypoint found which imports express`). Le serveur local s'appelle `local.ts` et non `server.ts`, car `src/server.ts` fait aussi partie des points d'entrée que Vercel détecte.
- Les variables d'environnement sont lues par `node --env-file` (pas de `dotenv`) et validées par zod au premier usage. Le message d'erreur ne cite que les noms des variables.
- `ORIGIN` disparaît : plus de CORS, le navigateur n'appelle jamais le backend.
- Tests : le driver MongoDB 7 charge `os` par un `import()` dynamique, que le bac à sable CJS de Jest refuse sans `--experimental-vm-modules` (métadonnées vides, connexion refusée). `yarn test` lance donc Jest avec ce flag, ce qui couvre tous les clients MongoDB créés pendant les tests.

### Règles

- Le controller valide (schéma zod), appelle le service et renvoie `{ data }`. Aucune logique métier.
- Le service décide entre cache et Riot selon `updatedAt` et la durée de cache de la ressource.
- Le repository est le seul à toucher Mongoose.
- Toute erreur remonte au `error-handler`, qui renvoie `{ error: { code, message } }` sans détail Riot.
- Aucun appel au backend sans `X-Internal-Token` valide ; CORS désactivé.

### Durées de cache

| Donnée | Durée | Remarque |
|---|---|---|
| Summoner | 24 h | |
| Ranked | 10 min | chaque appel Riot enregistre un relevé de LP (voir plus bas) |
| Maîtrises | 1 h | top 3, remplacé en entier à chaque rafraîchissement |
| Liste des matchs | 5 min | |
| Détail d'un match | permanent | un match terminé ne change plus |
| Rangs des joueurs d'un match | permanent | relevés une fois, à la première demande de `/ranks` (voir « Module matches ») |
| Esport | 15 min | voir [esport.md](esport.md) |

« Mettre à jour » ignore ces durées, avec un délai minimum de 2 minutes par joueur.

### Module refresh (« Mettre à jour »)

`POST /api/summoners/:puuid/refresh` rafraîchit le profil, le classé (avec un relevé de LP), les maîtrises et les trois listes de matchs (Solo/Duo, Flex, Normal), dont le filtre « toutes » est la réunion. Réponse : `{ summoner, ranked, masteries }`, ce qu'affiche l'en-tête du profil ; le front recharge ensuite les autres vues, qui lisent le cache tout juste rempli.

- Le délai de 2 minutes ne passe pas par un compteur à part : pendant le rafraîchissement, chaque cache n'est jugé frais que s'il a moins de 2 minutes. Un second clic dans ce délai répond avec les mêmes données sans appeler Riot, et sans erreur à gérer côté front.
- Le profil est lu en premier : un PUUID inconnu s'arrête là (404 `SUMMONER_NOT_FOUND`).
- Un match n'appartient qu'à une file : les trois listes se lisent en même temps sans qu'un match soit demandé deux fois à Riot.
- Au pire 7 appels Riot plus les nouveaux matchs, pour un joueur toutes les 2 minutes ; la file d'attente du client Riot absorbe le reste.

### Données dérivées

Tout est calculé à partir des matchs déjà en base, sans appel Riot en plus :

- **Stats par champion** : 20 derniers matchs de la file choisie (Solo/Duo, Flex, Normal), ou 40 derniers de ces trois files réunies. Chaque match n'est demandé qu'une fois à Riot (`matchId` unique).
- **Résumé** : winrate, KDA, CS/min, série en cours sur les 20 derniers matchs.
- **Performance par rôle** et **« Joué avec »** (partenaires fréquents parmi les coéquipiers).
- **Regroupement par jour** avec le bilan V/D.

### LP par match et par groupe de matchs

Riot ne fournit ni historique de LP ni gain de LP par partie. Le backend enregistre un relevé `{ puuid, queue, tier, division, lp, wins, losses, at }` à chaque récupération du ranked chez Riot (aucun appel en plus, aucune tâche planifiée : un relevé automatique par joueur épuiserait la clé).

Entre deux relevés consécutifs d'une file, la différence de LP est certaine, sur une échelle continue (les changements de division comptent). Elle est attribuée aux matchs joués entre les deux, ensemble : un **groupe**. La réponse de `/matches` les donne dans `lpGroups: [{ matchIds, lpChange }]`. Un match seul entre deux relevés est un groupe d'un match et reçoit aussi `lpChange`. Quand plusieurs matchs séparent deux relevés, seul leur total est connu : aucun n'a de `lpChange`, et le frontend l'ajoute au total du jour quand tous les matchs du groupe sont du même jour. Pas d'estimation par match, pas de courbe des LP.

Règle exacte (`modules/matches/lp-change.ts`), pour chaque paire de relevés consécutifs d'une file :

1. les deux relevés ont au plus 7 jours d'écart et des parties ont été comptées : `wins` et `losses` n'ont pas baissé et leur somme a augmenté ;
2. le groupe est fait des matchs connus en base de cette file pour ce joueur, terminés après le premier relevé et au plus tard au second, à condition que tout match terminé dans les 15 min avant le premier relevé appartienne déjà à un groupe précédent (Riot met à jour le classement avec un peu de retard : un tel match pourrait être la partie comptée) ; s'ils n'expliquent pas les compteurs, on essaie avec les matchs de ces 15 min en plus ;
3. le groupe est gardé s'il compte autant de victoires et autant de défaites que les compteurs ont bougé, et aucun remake.

Le gain vaut alors `position(après) − position(avant)`, avec `position = tier × 400 + division × 100 + lp` (Iron IV = 0) et `2800 + lp` pour Master, Grandmaster et Challenger. Un match que deux groupes réclament est ambigu : les deux groupes sont abandonnés. Tout le reste (match absent de la base, placements, nouvelle saison) ne donne rien. Ce qui a bougé les LP sans partie entre les deux relevés (esquive, déclin) est compris dans le total du groupe. Les relevés lus remontent à 30 jours avant le plus ancien match de la liste ; seuls les groupes qui contiennent un match de la liste sont renvoyés, et un groupe peut nommer un match plus ancien que la liste.

```mermaid
flowchart LR
  A[deux relevés consécutifs] -->|parties comptées ?| B{les matchs connus entre les deux<br/>donnent les mêmes V et D ?}
  B -->|non, même avec les 15 min,<br/>ou match des 15 min non attribué| X[rien]
  B -->|oui| C{un remake, ou un match<br/>déjà dans un autre groupe ?}
  C -->|oui| X
  C -->|non| D[groupe : lpChange = position après − position avant]
  D -->|un seul match| E[lpChange sur le match]
```

### Middlewares

Ordre dans `create-app.ts` : helmet → `internal-auth` → limites → `express.json` (10 ko) → `/api/health` → `ensureDb` → routes → `not-found` → `error-handler`. Le jeton est vérifié avant de lire le corps ou d'ouvrir la base.

- **`internal-auth`** : `X-Internal-Token` comparé à `INTERNAL_API_TOKEN` par `timingSafeEqual` sur les empreintes SHA-256 (même longueur des deux côtés). Sinon 401 `UNAUTHORIZED`.
- **`rate-limit`** : deux compteurs d'une minute en mémoire, donc par instance Vercel. 60 requêtes par appelant (clé `X-User-Id` transmis par Next, sinon l'IP, IPv6 regroupé en /56) et 300 pour toute l'instance, une limite qui tient même si le jeton fuit et que l'appelant change d'identité. Au-delà : 429 `RATE_LIMITED` avec `Retry-After`. `trust proxy` vaut 1 (le proxy de Vercel).
- **`validate(schemas, handler)`** : parse `params`, `query` et `body` avec zod et passe l'entrée typée au contrôleur. Échec : 400 `VALIDATION_ERROR`, avec `details: [{ location, path, message }]`. Seules les valeurs parsées atteignent le contrôleur.
- **`error-handler`** : `{ error: { code, message, details? } }`. Seuls les messages d'`AppError` partent au client ; les erreurs de body-parser deviennent `INVALID_JSON` (400) ou `PAYLOAD_TOO_LARGE` (413) ; tout le reste donne 500 `INTERNAL_ERROR` et part dans les logs.

### Client Riot

`lib/riot/client.ts` est le seul point d'accès à l'API Riot (`riot.get(routing, path)`).

- Hôtes fixes : `euw1` (summoner, league, maîtrises) et `europe` (compte, matchs). La clé part dans l'en-tête `X-Riot-Token`, jamais dans l'URL ni dans les logs.
- Les chemins se construisent avec le gabarit `riotPath`, qui encode chaque valeur (`Nom#TAG`, espaces, accents, `../`).
- File d'attente en mémoire par hôte (`rate-limiter.ts`) : 20 requêtes/s et 100 requêtes/2 min, les limites d'une clé personnelle. Les créneaux sont attribués dans l'ordre ; si le prochain créneau libre est à plus de 10 s, 503 `RIOT_RATE_LIMITED` (avec `retryAfterSeconds`) plutôt qu'une fonction Vercel qui attend.
- 429 : l'hôte est bloqué pendant `Retry-After` si Riot indique une limite d'application (`X-Rate-Limit-Type: application` ou absent) ; une limite de méthode ou de service ne bloque que l'appel en cours ; un seul nouvel essai si l'attente est de 5 s au plus, sinon 503. 5xx : un nouvel essai, puis 502 `RIOT_UNAVAILABLE`. 401/403 : 502 et un log qui pointe la clé (absente, invalide ou expirée). 404 : `RiotNotFoundError`, que chaque service traduit (joueur inconnu, etc.). Délai de 8 s par appel, sinon 504 `RIOT_TIMEOUT`.
- Aucune réponse de Riot n'est renvoyée telle quelle au client.
- Limite connue : la file vit dans chaque instance Vercel. Plusieurs instances simultanées peuvent dépasser ensemble le budget de la clé ; le chemin 429 reste alors le garde-fou (voir Questions ouvertes).

### Module summoner

| Route | Rôle |
|---|---|
| `GET /api/summoners/by-riot-id/:gameName/:tagLine` | joueur par Riot ID (`Nom#TAG` découpé par Next) |
| `GET /api/summoners/:puuid` | joueur par PUUID, pour les autres pages du profil |

- Réponse `{ data: { puuid, gameName, tagLine, profileIconId, summonerLevel, updatedAt } }`, sans champ interne.
- Cache 24 h : la base répond si le joueur a été mis à jour il y a moins de 24 h, sinon `account-v1` (europe) puis `summoner-v4` (euw1), et le joueur est enregistré par `puuid`.
- Les Riot ID sont insensibles à la casse : la recherche passe par `riotIdKey` (`nom#tag` en minuscules) ; la réponse garde l'orthographe de Riot.
- Un Riot ID peut passer d'un compte à un autre : la recherche prend le document le plus récent.
- 404 `SUMMONER_NOT_FOUND` si Riot ne connaît pas ce Riot ID ou si le compte n'a pas de profil EUW. 400 si le Riot ID ou le PUUID est mal formé, avant tout appel Riot.

### Module ranked

`GET /api/summoners/:puuid/ranked` renvoie `{ data: { solo, flex, updatedAt } }`. Chaque file vaut `{ queue, tier, division, lp, wins, losses, hotStreak }` ou `null` si le joueur n'y est pas classé.

- Cache 10 min (collection `rankeds`, un document par `puuid`, remplacé en entier), sinon `league-v4 /entries/by-puuid` (euw1).
- Seules Solo/Duo (`RANKED_SOLO_5x5` → `solo`) et Flex (`RANKED_FLEX_SR` → `flex`) sont gardées.
- Chaque appel Riot ajoute un relevé par file classée dans `lp_snapshots` `{ puuid, queue, tier, division, lp, wins, losses, at }`, `at` étant l'heure de l'appel. Les relevés servent à calculer les LP par match (voir « LP par match et par groupe de matchs »).
- 404 `SUMMONER_NOT_FOUND` si Riot ne connaît pas ce PUUID.

### Module masteries

`GET /api/summoners/:puuid/masteries` renvoie `{ data: { champions: [{ championId, level, points, lastPlayedAt }], updatedAt } }`, les 3 meilleurs champions en premier.

- Cache 1 h, sinon `champion-mastery-v4 /by-puuid/{puuid}/top?count=3` (euw1).
- Un document par joueur avec le top 3 en tableau, remplacé en entier : un champion sorti du top ne reste pas en base. Cela remplace l'index `masteries { puuid, championId }` prévu au départ par `masteries.puuid` unique.
- Le nom et l'image du champion viennent de Data Dragon côté Next, à partir de `championId`.

### Module matches

| Route | Rôle |
|---|---|
| `GET /api/summoners/:puuid/matches?queue=all\|solo\|flex\|normal&count=1…100` | derniers matchs, du plus récent au plus ancien : 20 sans `count`, 100 au plus ; `hasMore` dit s'il en existe de plus anciens, dans la limite de 100 |
| `GET /api/matches/:matchId` | un match (`EUW1_…`) |
| `GET /api/matches/:matchId/ranks` | les rangs de ses joueurs : `{ ranks, recordedAt }` |

- La liste des identifiants (`match-v5 /by-puuid/{puuid}/ids`, europe) est mise en cache 5 min par joueur et par file (`match_lists`), 100 identifiants par file : c'est le plus que Riot donne en un appel, et un appel coûte autant pour 100 que pour 40. Files : Solo/Duo 420, Flex 440, Normal 400 (draft).
- « Charger plus de matchs » passe par `count` : le frontend demande 30, 40… jusqu'à 100. La liste d'identifiants est déjà en cache, donc un clic ne coûte que les matchs pas encore en base (10 d'habitude).
- Une réponse ne demande jamais plus de 20 matchs à Riot (`LIST_FETCH_BUDGET`) : si la taille demandée en exigerait davantage (adresse écrite à la main, base vide), la liste s'arrête avant le premier match qu'elle ne peut pas payer et répond `hasMore: true`. L'appel suivant avance de 20. Le budget de la clé (100 appels par 2 minutes) ne peut donc pas partir en une requête. Les vues de statistiques gardent leur taille fixe (20, ou 40 pour `all`) et ne passent pas par ce plafond.
- `all` veut dire Solo/Duo, Flex et Normal réunis, rien d'autre : ni ARAM, ni Arena, ni mode temporaire. Riot n'a pas ce filtre, donc la liste `all` n'est pas demandée : c'est la réunion des trois listes de file, triée par numéro de match (Riot numérote dans l'ordre de création), les 100 plus récents gardés. Elle a l'âge de la plus ancienne des trois, et rien n'est enregistré pour elle. Chaque file garde 100 identifiants pour que les 100 premiers de la réunion soient toujours les bons, même quand une seule file les fournit tous.
- Le détail d'un match est stocké pour toujours (`matches`, `matchId` unique) : seuls les matchs absents de la base sont demandés à Riot, en parallèle, dans la limite de la file du client Riot. L'écriture (`$setOnInsert`) supporte deux requêtes simultanées.
- Chaque match garde les 10 participants avec les champs affichés (Riot ID, icône de profil (`null` pour les matchs enregistrés avant le 2026-12-23 que le rattrapage n'a pas repris), champion, rôle, KDA, CS, or, dégâts, vision, objets, sorts, rune principale, arbre secondaire) et un indicateur `remake`.
- Chaque match Solo/Duo ou Flex de la liste reçoit `lpChange` quand il est seul entre deux relevés ; la réponse porte aussi `lpGroups`, les LP par groupe de matchs (voir « LP par match et par groupe de matchs »).
- Un match listé que Riot ne sert plus est ignoré ; une autre erreur Riot fait échouer la requête. 404 `SUMMONER_NOT_FOUND` pour un PUUID inconnu, 404 `MATCH_NOT_FOUND` pour un match inconnu.

#### Rangs des joueurs d'un match

Riot ne donne pas le rang qu'un joueur avait pendant une partie. `GET /api/matches/:matchId/ranks` lit donc le rang actuel de chaque joueur la première fois que le détail du match est ouvert, et le garde pour toujours avec le match. Ce n'est pas le rang du jour de la partie : pour un match ancien ouvert tard, c'est celui du jour de l'ouverture, daté par `recordedAt`.

- Réponse : `{ data: { ranks, recordedAt } }`. `ranks` suit `participants` (même longueur, même ordre) ; chaque case vaut `{ tier, division }` tels que Riot les donne (`GOLD`, `I`), ou `null` pour un joueur non classé dans la file lue ou que Riot ne trouve plus.
- File lue : Flex pour un match Flex (`queueId` 440), Solo/Duo pour tous les autres, matchs normaux compris.
- Les rangs passent par le service ranked (`getRanked`), en parallèle : un appel Riot par joueur à la première demande (plus la lecture du match s'il n'est pas encore en base), aucun pour un joueur dont le classement a moins de 10 min. Chaque appel enregistre son relevé de LP, comme d'habitude.
- Une fois tous lus, `ranks` et `ranksAt` sont écrits sur le match, seulement s'il n'en a pas : quand deux requêtes arrivent ensemble, la première écriture gagne et les deux répondent ce qui est en base. Les demandes suivantes ne coûtent aucun appel Riot.
- Si Riot échoue pour un seul joueur (limite, panne), la requête échoue avec l'erreur habituelle et rien n'est écrit : une liste incomplète gardée pour toujours ne serait jamais complétée. Les classements déjà lus restent dans le cache de 10 min, donc le nouvel essai ne redemande que ce qui manque.
- Un match déjà en base n'est pas relu chez Riot. Une fois relevés, `ranks` et `ranksAt` sortent aussi dans `GET /api/matches/:matchId` et dans la liste des matchs ; avant, les deux champs sont absents.

```mermaid
flowchart TD
  A[GET /matches/:matchId/ranks] --> B{le match a ses rangs ?}
  B -->|oui| R[réponse, aucun appel Riot]
  B -->|non| C[classement de chaque joueur<br/>par le service ranked, cache 10 min]
  C --> D{une erreur autre que<br/>joueur introuvable ?}
  D -->|oui| X[erreur, rien n'est écrit]
  D -->|non| E[écriture si le match n'a pas de rangs]
  E --> F[relecture du match]
  F --> R
```

### Module champion-stats

`GET /api/summoners/:puuid/champion-stats?queue=all|solo|flex|normal` (Solo/Duo par défaut) renvoie `{ data: { queue, games, champions, updatedAt } }`.

- Calculé sur les 20 derniers matchs de la file, ou sur les 40 derniers de Solo/Duo, Flex et Normal réunis avec `all` (l'ARAM et les autres modes ne comptent pas), obtenus par le service matches : aucun appel Riot en plus de la liste et des matchs absents.
- Par champion : parties, victoires, défaites, winrate (%), moyennes de kills, morts et assists, KDA `(K + A) / M` sur l'ensemble (`null` sans mort, affiché « Parfait »), CS par minute.
- Tri : le plus joué d'abord, puis le meilleur winrate. Les remakes ne comptent pas.
- Les briques communes sont dans `modules/matches/played-games.ts` (`playedGames` : parties comptées du joueur, sans remake ; `gameStats` : V/D, winrate, moyennes, KDA, CS/min ; `groupBy`) et `lib/stats.ts` (arrondis). Elles servent aussi au résumé du profil. Le service lit les matchs par `getMatches`, sans le calcul des LP.

### Module profile-insights

`GET /api/summoners/:puuid/insights?queue=all|solo|flex|normal` (toutes files par défaut) renvoie `{ data: { queue, summary, byRole, playedWith, byDay, updatedAt } }`. `summary`, `byRole` et `byDay` portent sur les 20 derniers matchs du filtre ; `playedWith` aussi, sauf avec `all` où il porte sur 40. Aucun appel Riot en plus de la liste et des matchs absents.

- `summary` : V/D, winrate, moyennes K/D/A, KDA, CS/min et `streak` (série en cours depuis le match le plus récent, `{ result: "win" | "loss", count }`, `null` sans partie).
- `byRole` : mêmes stats par poste (`TOP`, `JUNGLE`, `MIDDLE`, `BOTTOM`, `UTILITY`), le plus joué d'abord ; les parties sans poste sont ignorées.
- `playedWith` : coéquipiers (même équipe, pas les adversaires) vus dans au moins 2 parties, avec le bilan commun ; 5 au plus, le plus fréquent d'abord ; Riot ID le plus récent. `profileIconId` est l'icône que le coéquipier porte dans son match le plus récent en base qui en a une, quelle que soit la file et quel que soit le joueur pour qui le match a été enregistré (`null` sinon) : la même sous tous les filtres, lue en base sans appel Riot, un seul match lu par coéquipier (index `participants.puuid`, `endedAt`). Ce n'est pas forcément son icône du jour, Riot n'est pas interrogé pour elle.
- `byDay` : parties regroupées par jour, coupé à minuit heure de Paris, jour le plus récent d'abord, avec le bilan V/D et les `matchId` du jour.
- Remakes exclus partout.

### Connexion MongoDB

`lib/db.ts` ouvre une seule connexion par instance (modèle serverless de la doc Mongoose) : les appels concurrents partagent la même promesse, un échec est oublié pour que l'appel suivant réessaie. Base `summonerfinder-v2` imposée par `dbName`, quel que soit le chemin de `CONNECTION_STRING` ; l'ancienne base `summonerFinder` reste intacte sur le même cluster. `serverSelectionTimeoutMS` à 5 s au lieu de 30 s, `maxPoolSize` à 3 (chaque instance a son pool). Le middleware `ensureDb` passe devant toutes les routes sauf `/api/health`.

`strictQuery` est activé : un filtre sur un champ absent du schéma est ignoré. `sanitizeFilter` n'est pas activé globalement, car les dépôts utilisent `$gt` / `$lt` ; la protection contre l'injection d'opérateurs vient de zod, qui ne laisse passer que des types primitifs.

### Index MongoDB

- `summoners.puuid` unique
- `summoners { riotIdKey, updatedAt: -1 }` (non unique : un Riot ID peut changer de compte, le plus récent l'emporte)
- `matches.matchId` unique
- `matches { participants.puuid, queueId, endedAt: -1 }` (matchs d'un joueur : LP, stats par champion, résumé)
- `matches { participants.puuid, endedAt: -1 }` (dernier match connu d'un coéquipier, pour son icône)
- `match_lists { puuid, queue }` unique
- `masteries.puuid` unique (un document par joueur, top 3 en tableau)
- `rankeds.puuid` unique
- `lp_snapshots { puuid, queue, at }`
- `esport_cache.key` unique
- `access_entries { type, identifier }` unique
- `access_requests.identifier` unique

## Décisions

- 2026-12-21 — Refonte en phases : 0 socle, 1 backend, 2 frontend, 3 contrat d'API.
- 2026-12-21 — Réécriture complète sur une branche `refonte` (PR des tâches vers `refonte`, bascule unique vers `main`), preview Vercel pour tester.
- 2026-12-21 — TypeScript, Express 5, zod, `mongodb-memory-server` (versions à confirmer sur Context7).
- 2026-12-21 — On reste sur Vercel serverless. Nouvelle base MongoDB ; l'ancienne sera supprimée après la bascule.
- 2026-12-21 — Région EUW uniquement, pas de paramètre de région.
- 2026-12-21 — Durées de cache du tableau ci-dessus ; stats champions sur 20 matchs.
- 2026-12-21 — Clé Riot personnelle, pas de clé production : app privée, backend accessible seulement depuis le serveur Next.
- 2026-12-21 — Pas de statistiques de méta (winrate / pickrate par patch) : impossible correctement sans clé production.
- 2026-12-21 — Pas de courbe des LP. LP par match affiché seulement quand il est certain.
- 2026-12-21 — Les noms des dépôts ne changent pas ; le CLAUDE.md sera corrigé.
- 2026-12-21 — L'app actuelle reste en ligne telle quelle jusqu'à la bascule.
- 2026-12-21 — Pile de la section « Pile » validée (versions vérifiées sur npm et Context7). ESLint 9 au lieu de 10 (Node local 22.14).
- 2026-12-21 — Point d'entrée Vercel `src/app.ts` (Express sans configuration), serveur local `src/local.ts`.
- 2026-12-21 — Phase 1 en branches empilées, une PR par tâche vers `refonte`, fusionnées dans l'ordre.
- 2026-12-21 — L'ancien code JS est supprimé dès le squelette TypeScript.
- 2026-12-21 — Middlewares dans l'ordre ci-dessus ; limites 60/min par appelant et 300/min par instance ; `X-User-Id` transmis par Next comme clé de limite.
- 2026-12-21 — `vercel.json` minimal : région Paris (`cdg1`), choix de Matteo ; détection automatique d'Express conservée.
- 2026-12-21 — « Mettre à jour » : chaque cache du joueur est frais 2 min seulement ; pas de 429, un second clic sert les mêmes données.
- 2026-12-21 — Module access : voir [acces.md](acces.md) (contrôle en POST, admin propriétaire).
- 2026-12-21 — Module esport : voir [esport.md](esport.md) (calendrier et résultats par Leaguepedia, cache dans `esport_cache`).
- 2026-12-21 — Module profile-insights : une route pour résumé, rôles, « Joué avec » (2 parties communes minimum, 5 au plus) et jours (minuit heure de Paris).
- 2026-12-21 — Module champion-stats : 20 derniers matchs de la file choisie (Solo/Duo par défaut, pas de filtre « toutes »), remakes exclus, KDA `null` sans mort.
- 2026-12-21 — Module matches : liste de 20 identifiants en cache 5 min par filtre, détail stocké pour toujours, LP par match selon la règle de `lp-change.ts` (fenêtre de 15 min avant le relevé, match ambigu sans gain).
- 2026-12-21 — Module masteries : un document par joueur avec le top 3 en tableau, au lieu d'un document par champion ; index `masteries.puuid` unique.
- 2026-12-21 — Module ranked : un document par joueur remplacé à chaque appel Riot, un relevé de LP par file classée à chaque appel ; files gardées : Solo/Duo et Flex.
- 2026-12-21 — Module summoner : recherche insensible à la casse par `riotIdKey`, cache 24 h, route par PUUID en plus de la route par Riot ID.
- 2026-12-21 — Client Riot : file 20/s et 100/2 min par hôte, attente max 10 s, un seul nouvel essai sur 429 court ou 5xx, délai 8 s.
- 2026-12-21 — Connexion MongoDB mise en cache par instance, base `summonerfinder`, `strictQuery` activé, validation zod contre l'injection d'opérateurs.
- 2026-12-22 — La base de la refonte s'appelle `summonerfinder-v2` : l'ancienne base `summonerFinder` est sur le même cluster et MongoDB refuse deux noms qui ne diffèrent que par la casse, donc toute écriture échouait.
- 2026-12-23 — Module champion-stats : le filtre `all` est accepté, à la demande de Matteo (« Toutes » doit donner les champions toutes files confondues) ; remplace « pas de filtre toutes » du 2026-12-21. Solo/Duo reste le défaut.
- 2026-12-23 — Matchs : l'icône de profil de chaque participant (`profileIcon` de Riot) est gardée dans `participants.profileIconId`, `null` pour les matchs enregistrés avant. « Joué avec » rend l'icône du match commun le plus récent qui en a une.
- 2026-12-23 — À la demande de Matteo, les champions « toutes files » portent sur 40 matchs au lieu de 20 : la liste `all` garde 40 identifiants, les autres vues (liste des matchs, insights, refresh) lisent les 20 premiers. Coût : un joueur jamais vu demande 20 matchs de plus à Riot, soit 42 appels (compte, liste, 40 matchs) sur les 100 permis par 2 minutes ; deux joueurs nouveaux d'affilée passent, le troisième reçoit un 503 `RIOT_RATE_LIMITED` et doit réessayer. Les matchs reçus avant l'échec sont enregistrés quand même : le nouvel essai ne redemande que ceux qui manquent.
- 2026-12-23 — Rattrapage unique des icônes de profil : `src/scripts/backfill-profile-icons.ts` relit chez Riot les matchs enregistrés sans icône, un appel toutes les 2,5 s (la moitié du budget de la clé au plus), et réécrit leurs participants. C'est la seule écriture sur un match déjà enregistré. Se lance avec `yarn build` puis `node --env-file=.env dist/scripts/backfill-profile-icons.js` ; peut être interrompu et relancé. Un match en échec est nommé et laissé pour un lancement suivant ; cinq échecs de suite arrêtent le script.
- 2026-12-23 — À la demande de Matteo, le filtre « toutes » ne réunit que Solo/Duo, Flex et Normal, pour tout le profil (liste des matchs, champions, résumé, rôles, jours, « Joué avec ») : l'ARAM, l'Arena et les autres modes n'y sont plus. La liste `all` est la réunion des trois listes de file, qui gardent 40 identifiants chacune ; le rafraîchissement lit trois listes au lieu de quatre. Remplace « les modes sans classement comptent aussi » du même jour. Les documents `all` déjà présents dans `match_lists` ne sont plus lus.
- 2026-12-23 — À la demande de Matteo, « Joué avec » porte sur 40 matchs avec « toutes » (20 par file sinon) ; résumé, rôles et jours restent sur 20.
- 2026-12-23 — À la demande de Matteo, l'icône d'un coéquipier dans « Joué avec » est celle de son match le plus récent en base, toutes files confondues, et non plus celle du dernier match commun de la vue : la vue Normal montrait des icônes plus anciennes que la vue Flex pour le même joueur. Écarté : demander l'icône du jour à Riot, jusqu'à 5 appels par affichage sur les 100 permis par 2 minutes.
- 2026-12-23 — À la demande de Matteo, la liste des matchs se prolonge (« Charger plus de matchs ») : `count` de 1 à 100 sur `/matches`, 100 identifiants gardés par file, `hasMore` dans la réponse, et jamais plus de 20 matchs demandés à Riot par réponse, pour ménager le quota de la clé. Remplace « pagination non prévue en V1 ».
- 2026-12-23 — À la demande de Matteo, LP par groupe de matchs : quand plusieurs matchs séparent deux relevés, leur total est renvoyé dans `lpGroups` pour le total du jour. Relevé automatique écarté (il épuiserait la clé Riot), estimation par match écartée (ce ne serait pas un chiffre réel).
- 2026-12-24 — À la demande de Matteo, rangs des joueurs d'un match : relevés à la première ouverture du détail (`GET /api/matches/:matchId/ranks`), puis gardés pour toujours avec le match dans `ranks` et `ranksAt`. File Flex pour un match Flex, Solo/Duo sinon ; `null` pour un joueur non classé ou introuvable ; rien n'est écrit si un seul classement manque. C'est la deuxième écriture permise sur un match enregistré, après le rattrapage des icônes.
- 2026-12-26 — Bascule faite : la réécriture est sur `main` et en production, `refonte` est supprimée. L'ancienne base `summonerFinder` et la variable `ORIGIN` restent quelques jours, pour pouvoir revenir en arrière.

## Questions ouvertes

- File Riot partagée entre instances : faut-il un compteur commun (MongoDB) ou lire les en-têtes `X-App-Rate-Limit-Count` de Riot pour suivre le vrai budget ? À trancher si des 429 apparaissent en production ou avec une clé de production.
