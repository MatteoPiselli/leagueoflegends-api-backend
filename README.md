# SummonerFinder — backend

API privée de SummonerFinder, un site de stats League of Legends pour les joueurs EUW. Elle interroge l'API Riot, garde les réponses dans MongoDB et ne répond qu'au serveur Next du frontend (header `X-Internal-Token`). L'app tourne sur une clé Riot personnelle, d'où l'accès sur invitation (voir [docs/acces.md](docs/acces.md)).

Stack : Node.js 22, Express 5, TypeScript, Mongoose 9, zod 4, Jest 30 et Supertest. Déploiement sur Vercel (fonctions à Paris).

## Démarrer

```bash
yarn install
cp .env.example .env   # puis remplir les valeurs
yarn dev               # http://localhost:3000, rechargement auto
```

| Variable | Rôle |
|---|---|
| `CONNECTION_STRING` | URI MongoDB (`mongodb://` ou `mongodb+srv://`) |
| `RIOT_API_KEY` | clé Riot personnelle |
| `INTERNAL_API_TOKEN` | secret partagé avec le serveur Next, 32 caractères minimum |
| `OWNER_DISCORD_ID` | identifiant Discord du propriétaire |
| `PORT` | port local, 3000 par défaut |

Les variables sont validées au démarrage (`src/config/env.ts`) : une valeur manquante arrête le serveur avec un message clair.

## Scripts

| Commande | Effet |
|---|---|
| `yarn dev` | serveur local (`src/local.ts`) |
| `yarn lint` / `yarn typecheck` | ESLint 9, TypeScript sans émission |
| `yarn build` | compile dans `dist/` |
| `yarn test` | tests unitaires et d'intégration (MongoDB en mémoire, aucun `.env` requis) |
| `yarn test:coverage` | idem avec la couverture et ses seuils, comme la CI |

## Routes

Toutes demandent `X-Internal-Token`. Réponse `{ data }`, ou `{ error: { code, message } }`.

| Route | Contenu |
|---|---|
| `GET /api/health` | état du service |
| `GET /api/summoners/by-riot-id/:gameName/:tagLine` | joueur par Riot ID |
| `GET /api/summoners/:puuid` | joueur par PUUID |
| `GET /api/summoners/:puuid/ranked` | Solo/Duo et Flex |
| `GET /api/summoners/:puuid/masteries` | top 3 des maîtrises |
| `GET /api/summoners/:puuid/matches?queue=&count=` | derniers matchs (20 par défaut, 100 au plus), avec les LP gagnés ou perdus, par match ou par groupe de matchs (`lpGroups`) |
| `GET /api/summoners/:puuid/champion-stats?queue=` | stats par champion |
| `GET /api/summoners/:puuid/insights?queue=` | résumé, rôles, « Joué avec », bilan par jour |
| `POST /api/summoners/:puuid/refresh` | bouton « Mettre à jour » |
| `GET /api/matches/:matchId` | détail d'un match |
| `GET /api/matches/:matchId/ranks` | rangs des joueurs d'un match, relevés à la première demande puis gardés avec le match |
| `GET /api/esport/:league/schedule` | matchs à venir et résultats esport, par Leaguepedia |
| `POST /internal/access/check` | contrôle d'accès, appelé par Auth.js |
| `GET`, `POST /internal/access/entries`, `DELETE /internal/access/entries/:id` | liste d'invitations, réservée au propriétaire |

## Organisation

```
src/
  app.ts          point d'entrée Vercel
  create-app.ts   middlewares et routes
  config/         variables d'environnement
  lib/            client Riot, esport, base, erreurs, outils partagés
  middlewares/    jeton interne, limites, validation, erreurs
  modules/<nom>/  routes, contrôleur, service, dépôt, modèle, schémas
tests/
  unit/           un dossier par module, plus lib et middlewares
  integration/    Supertest + mongodb-memory-server, un fichier par module
```

La conception (caches, LP par match, limites Riot, index) est dans [docs/architecture.md](docs/architecture.md), l'esport dans [docs/esport.md](docs/esport.md).
