# Architecture backend

Voir aussi : [acces.md](acces.md) (connexion, liste d'accès, protection de l'API) et [esport.md](esport.md) (données esport).

## Contexte

SummonerFinder est une app **privée** : une clé Riot personnelle, utilisée par le propriétaire et une liste fermée d'invités (amis, recruteurs). Elle n'est pas destinée au public et ne demandera pas de clé production.

## État actuel (audit du 2026-12-21)

Express 4.16.4, JavaScript CommonJS, Mongoose 8, `fetch` natif vers l'API Riot, déploiement Vercel (`vercel.json` au format legacy), en ligne publiquement.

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

Problèmes majeurs :

- **Budget Riot** : 101 appels pour une requête de stats champions (limite 100 / 2 min), 429 avalés (`utils/riotRateLimit.js:14`), pause de 120 s incompatible avec Vercel.
- **Sécurité** : API publique sans rate limit, sans validation, injection NoSQL via `req.query.queueType` (`championDbService.js:7`), paramètres non encodés dans les URL Riot, clé Riot en query string.
- **Couches** : `*ApiService` passe-plats, doublon `championApi` / `matchApi`, services qui importent directement le modèle `Summoner`.
- **Erreurs** : try/catch recopié dans chaque controller, message Riot renvoyé au client, pas de 404.
- **Données** : pas d'index unique, pas de TTL, historique de matchs figé, masteries qui s'accumulent.
- **Tests** : 6 fichiers d'intégration vides, CI qui ne lance pas les tests.

## Cible

Réécriture complète sur la branche `refonte`, en TypeScript, organisée par domaine. Seul le serveur Next appelle ce backend.

```
src/
  app.ts                    # assemble middlewares et routes
  server.ts                 # écoute locale (remplace bin/www)
  config/env.ts             # variables validées au démarrage (zod)
  lib/
    db.ts                   # connexion Mongo mise en cache (serverless)
    riot/client.ts          # X-Riot-Token, EUW fixe (euw1 / europe), file d'attente, retry sur 429 (Retry-After)
    esport/client.ts        # API lolesports, Leaguepedia en secours
  middlewares/
    internal-auth.ts        # header X-Internal-Token obligatoire
    error-handler.ts · not-found.ts · validate.ts · rate-limit.ts
  modules/
    summoner/ ranked/ matches/ masteries/ champion-stats/ profile-insights/ esport/ access/
      *.routes.ts · *.controller.ts · *.service.ts · *.repository.ts
      *.model.ts · *.schema.ts · *.types.ts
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
  SV --> EC[lib/esport/client]
  EC --> LOL[API lolesports]
  CT -. erreur .-> EH[error-handler]
```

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
| Esport | 15 min | voir [esport.md](esport.md) |

« Mettre à jour » ignore ces durées, avec un délai minimum de 2 minutes par joueur.

### Données dérivées

Tout est calculé à partir des matchs déjà en base, sans appel Riot en plus :

- **Stats par champion** : 20 derniers matchs de la file choisie (Solo/Duo, Flex, Normal). Chaque match n'est demandé qu'une fois à Riot (`matchId` unique).
- **Résumé** : winrate, KDA, CS/min, série en cours sur les 20 derniers matchs.
- **Performance par rôle** et **« Joué avec »** (partenaires fréquents parmi les coéquipiers).
- **Regroupement par jour** avec le bilan V/D.

### LP par match

Riot ne fournit ni historique de LP ni gain de LP par partie. Le backend enregistre un relevé `{ puuid, queue, tier, division, lp, wins, losses, at }` à chaque récupération du ranked chez Riot (aucun appel en plus, aucune tâche planifiée).

Le gain d'un match est calculé en comparant deux relevés consécutifs sur une échelle continue (les changements de division comptent). Il n'est renvoyé **que si une seule partie classée de cette file** sépare les deux relevés (`wins + losses` a augmenté de 1 et un seul match de la file dans l'intervalle). Sinon, le champ est absent et rien n'est affiché. Pas de courbe des LP.

### Index MongoDB

- `summoners.puuid` unique
- `matches.matchId` unique
- `masteries { puuid, championId }` unique
- `lp_snapshots { puuid, queue, at }`
- `access_entries { type, identifier }` unique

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

## Questions ouvertes

- Versions exactes d'Express 5, zod et Mongoose à confirmer sur Context7 au début de la phase 1.
- Express 5 tourne-t-il tel quel sur Vercel avec `@vercel/node`, ou faut-il adapter le point d'entrée ? À vérifier au début de la phase 1.
