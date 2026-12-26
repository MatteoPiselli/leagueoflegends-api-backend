# SummonerFinder, backend

SummonerFinder est un site de statistiques League of Legends pour les joueurs du serveur EUW. On cherche un joueur par son Riot ID (`Nom#TAG`) et on voit son classement, ses champions et ses derniers matchs. L'accueil montre aussi le calendrier et les résultats esport.

L'app est privée. Elle utilise une clé Riot personnelle, que Riot n'autorise pas pour un site public, donc on y entre sur invitation, avec un compte Discord.

Le projet est réparti dans deux dépôts :

| Dépôt | Rôle |
|---|---|
| `leagueoflegends-api-backend` (celui-ci) | l'API Express, qui interroge Riot et Leaguepedia et garde les réponses dans MongoDB |
| [`leagueoflegends-api-frontend`](https://github.com/MatteoPiselli/leagueoflegends-api-frontend) | les écrans, la connexion Discord et le serveur Next ; son README décrit l'app vue par un utilisateur |

## Comment ça marche

```mermaid
flowchart LR
  N[Navigateur] --> S[Serveur Next]
  S -->|X-Internal-Token| B[Backend Express]
  B --> DB[(MongoDB)]
  B --> R[API Riot EUW]
  B --> L[Leaguepedia]
```

Seul le serveur Next appelle ce backend, avec un jeton secret dans l'en-tête `X-Internal-Token`. Sans lui, toute requête reçoit une 401. Ce n'est donc pas une API publique.

Pour chaque demande, le backend répond depuis MongoDB si la donnée est assez récente, sinon il interroge la source et enregistre la réponse :

| Donnée | Gardée |
|---|---|
| Joueur | 24 h |
| Classement | 10 min |
| Maîtrises | 1 h |
| Liste des matchs | 5 min |
| Match terminé, et rangs de ses joueurs | pour toujours |
| Calendrier esport | 15 min |

Les statistiques (résumé, champions, rôles, « Joué avec ») sont calculées à partir des matchs enregistrés.

Riot ne donne pas les LP gagnés par match. Le backend note les LP d'un joueur à chaque lecture de son classement et compare deux relevés. Il n'attribue un gain à un match que si c'est le seul joué entre les deux.

La clé Riot permet 20 appels par seconde et 100 par 2 minutes. Une file d'attente respecte ces limites dans chaque instance du serveur.

## Ce que le backend utilise

| Service | Usage |
|---|---|
| API Riot | comptes, joueurs, classements, maîtrises et matchs (`account-v1`, `summoner-v4`, `league-v4`, `champion-mastery-v4`, `match-v5`) |
| [Leaguepedia](https://lol.fandom.com) | matchs esport et logos d'équipe, sous licence CC BY-SA 3.0 |
| MongoDB | cache des réponses, relevés de LP, liste d'accès ; base `summonerfinder-v2` |
| Vercel | hébergement, fonctions à Paris |

Pile : Node.js 22, Express 5, TypeScript 6, Mongoose 9, zod 4. Tests avec Jest 30, Supertest et une base MongoDB en mémoire.

## Démarrer en local

Il faut Node 22, yarn, une base MongoDB et une clé Riot.

```bash
yarn install
cp .env.example .env   # puis remplir les valeurs
yarn dev               # http://localhost:3000, rechargement auto
```

| Variable | Rôle |
|---|---|
| `CONNECTION_STRING` | URI MongoDB (`mongodb://` ou `mongodb+srv://`) |
| `RIOT_API_KEY` | clé Riot |
| `INTERNAL_API_TOKEN` | secret partagé avec le serveur Next, 32 caractères minimum, la même valeur des deux côtés |
| `OWNER_DISCORD_ID` | identifiant Discord du propriétaire |
| `PORT` | port local, 3000 par défaut |

Les variables sont vérifiées par `src/config/env.ts`. S'il en manque une, l'erreur donne son nom, jamais les valeurs.

## Scripts

| Commande | Effet |
|---|---|
| `yarn dev` | serveur local avec rechargement (`src/local.ts`) |
| `yarn build` puis `yarn start` | compile dans `dist/`, puis lance le code compilé |
| `yarn lint` | ESLint |
| `yarn typecheck` | TypeScript, sans rien écrire |
| `yarn test` | tests unitaires et d'intégration, aucun `.env` requis |
| `yarn test:coverage` | les mêmes tests avec les seuils de couverture, comme la CI |

## Routes

Toutes demandent `X-Internal-Token`. La réponse est `{ data }`, ou `{ error: { code, message } }`.

| Route | Contenu |
|---|---|
| `GET /api/health` | état du service, sans toucher à la base |
| `GET /api/summoners/by-riot-id/:gameName/:tagLine` | joueur par Riot ID |
| `GET /api/summoners/:puuid` | joueur par PUUID |
| `GET /api/summoners/:puuid/ranked` | classement Solo/Duo et Flex |
| `GET /api/summoners/:puuid/masteries` | 3 meilleures maîtrises |
| `GET /api/summoners/:puuid/matches?queue=&count=` | derniers matchs (20 par défaut, 100 au plus), avec les LP par match ou par groupe de matchs |
| `GET /api/summoners/:puuid/champion-stats?queue=` | statistiques par champion |
| `GET /api/summoners/:puuid/insights?queue=` | résumé, rôles, « Joué avec », bilan par jour |
| `POST /api/summoners/:puuid/refresh` | bouton « Mettre à jour » |
| `GET /api/matches/:matchId` | détail d'un match |
| `GET /api/matches/:matchId/ranks` | rangs des joueurs d'un match, relevés à la première demande puis gardés |
| `GET /api/esport/:league/schedule` | matchs à venir et résultats d'une ligue |

`queue` vaut `all`, `solo`, `flex` ou `normal`. `all` réunit les trois autres, sans l'ARAM ni les modes temporaires.

Les routes d'accès sont sous `/internal/access`. Celles marquées « propriétaire » demandent aussi son identité dans `X-User-Id`.

| Route | Rôle |
|---|---|
| `POST /check` | cette personne a-t-elle accès ? |
| `POST /requests` | dépose une demande d'accès |
| `GET /requests` | demandes en attente (propriétaire) |
| `POST /requests/:id/accept`, `DELETE /requests/:id` | accepte ou refuse une demande (propriétaire) |
| `GET /entries`, `POST /entries`, `DELETE /entries/:id` | lit, complète ou réduit la liste des invités (propriétaire) |

## Organisation du code

```
src/
  app.ts          point d'entrée Vercel
  local.ts        serveur local
  create-app.ts   middlewares et routes
  config/         variables d'environnement
  lib/            client Riot, Leaguepedia, connexion à la base, cache, erreurs
  middlewares/    jeton interne, propriétaire, limites, validation, erreurs
  modules/<nom>/  routes, contrôleur, service, dépôt, modèle, schémas
  scripts/        rattrapage de données, lancé à la main
tests/
  unit/           un dossier par module, plus lib et middlewares
  integration/    Supertest et MongoDB en mémoire, un fichier par module
docs/             conception
tasks/            suivi du projet : tâches, décisions, leçons
```

## Mise en ligne

Une PR vers `main` lance la CI (lint, typage, build, tests avec couverture). Vercel met en production chaque fusion dans `main`.

## Pour aller plus loin

- [docs/architecture.md](docs/architecture.md) : règles du code, caches, calcul des LP, limites de Riot, index MongoDB
- [docs/acces.md](docs/acces.md) : connexion, invitations, protection de l'API
- [docs/esport.md](docs/esport.md) : données esport
- [tests/README.md](tests/README.md) : organisation des tests

SummonerFinder n'est pas affilié à Riot Games.
