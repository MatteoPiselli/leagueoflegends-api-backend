# Backend — todo

Conception : [architecture.md](../docs/architecture.md) · [acces.md](../docs/acces.md) · [esport.md](../docs/esport.md).

## Phase 0 — Socle (terminée le 2026-12-21)

- [x] Corriger le CLAUDE.md racine : dépôts `leagueoflegends-api-backend` / `leagueoflegends-api-frontend` au lieu de `backend/` / `frontend/`
- [x] Créer la branche `refonte` depuis `main` et la pousser
- [x] Branche `chore/phase-0-socle` depuis `refonte`
- [x] Commiter `docs/` et `tasks/`
- [x] Ajouter `.env.example` : `RIOT_API_KEY`, `CONNECTION_STRING`, `INTERNAL_API_TOKEN`, `OWNER_DISCORD_ID`, `PORT` (valeurs vides)
- [x] Ajouter le champ `engines` (Node 22 LTS) et aligner la CI
- [x] Réactiver `yarn test` dans la CI et retirer les vérifications fragiles (`ci.yml:30-40`, `ci.yml:104`)
- [x] `/simplify` puis `/security-review`, commit, PR `chore/phase-0-socle` → `refonte`, en français

## Phase 1 — Réécriture backend (sur `refonte`, une PR par tâche)

Branches empilées : chaque branche part de la précédente, chaque PR vise `refonte` et se fusionne dans l'ordre (décision du 2026-12-21). Chaque tâche : code + tests unitaires + tests d'intégration Supertest (`mongodb-memory-server`), `yarn lint`, `yarn typecheck` et `yarn test` verts en local, `/simplify`, `/security-review`, commit, push, PR en français, CI verte.

Pile validée le 2026-12-21 : Express 5.3, zod 4.6, Mongoose 9.13, TypeScript 6.0, Jest 30 + ts-jest, Supertest 7, mongodb-memory-server 12, helmet 9, express-rate-limit 8, ESLint 10 + typescript-eslint, CommonJS.

- [x] 1. Squelette TypeScript (`feat/p1-squelette-ts`) — [PR #3](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/3), CI et preview Vercel verts
  - [x] Supprimer l'ancien code JS (`api/`, `controllers/`, `database/`, `routes/`, `services/`, `utils/`, `bin/`, `public/`, `app.js`, anciens tests) et ses dépendances (cors, cookie-parser, dotenv, morgan, debug, nodemon)
  - [x] `tsconfig.json`, `eslint.config.mjs`, `jest.config.js`, scripts `dev` / `build` / `typecheck` / `lint` / `test`
  - [x] `src/app.ts` (`export = app`, détecté par Vercel), `src/create-app.ts`, `src/local.ts` (écoute locale, `--env-file`), `src/config/env.ts` (zod)
  - [x] Route `GET /api/health` et premier test Supertest
  - [x] Helper de test `mongodb-memory-server`, cache du binaire MongoDB en CI
  - [x] `.env.example` : `ORIGIN` absent (plus de CORS), variables de `acces.md` utiles au backend
  - [x] CI : lint + typecheck + build + test ; ancien `vercel.json` (legacy, pointait vers `app.js`) supprimé, le nouveau arrive à la tâche 14
- [x] 2. `lib/db.ts` (`feat/p1-db`) — [PR #4](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/4), CI et preview Vercel verts
  - [x] Connexion mise en cache par instance (variable de module : suffit sur Vercel), échec oublié pour réessayer
  - [x] Middleware `ensureDb` devant toutes les routes sauf `/api/health`, nouvelle base `summonerfinder`
  - [x] Correctif du 2026-12-22 : base renommée `summonerfinder-v2`, l'ancienne `summonerFinder` du même cluster bloquait toutes les écritures (nom identique à la casse près)
  - [x] Tests unitaires (cache, appels concurrents, nouvel essai, `ensureDb`) et d'intégration (vraie connexion)
- [x] 3. Middlewares (`feat/p1-middlewares`) — [PR #5](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/5), CI et preview Vercel verts
  - [x] `internal-auth` (comparaison à temps constant sur empreintes SHA-256), vérifié avant le parsing du corps
  - [x] `error-handler` (`{ error: { code, message, details? } }`), `not-found`, `AppError`
  - [x] `validate(schemas, handler)` : zod sur params/query/body, entrée typée pour le contrôleur
  - [x] `rate-limit` : 60/min par appelant (`X-User-Id` ou IP), 300/min par instance ; helmet ; `trust proxy` 1
  - [x] Tests unitaires et d'intégration (401, 404, JSON invalide, 413, 429, en-têtes helmet, pas de CORS)
- [x] 4. `lib/riot/client.ts` (`feat/p1-riot-client`) — [PR #6](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/6), CI et preview Vercel verts
  - [x] `X-Riot-Token`, hôtes `euw1` / `europe`, gabarit `riotPath` qui encode les segments
  - [x] File d'attente 20/s et 100/2 min par hôte (`rate-limiter.ts`), attente max 10 s puis 503
  - [x] 429 : blocage selon `Retry-After`, un nouvel essai si ≤ 5 s ; 5xx : un nouvel essai ; délai 8 s (504)
  - [x] Erreurs Riot traduites en `AppError` sans détail, `RiotNotFoundError` pour les 404
  - [x] Tests unitaires (file, horloge simulée, fetch simulé)
- [x] 5. Module `summoner` (`feat/p1-summoner`) — [PR #7](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/7), CI et preview Vercel verts
  - [x] `GET /api/summoners/by-riot-id/:gameName/:tagLine` et `GET /api/summoners/:puuid`, entrées validées par zod
  - [x] Cache 24 h, `puuid` unique, recherche insensible à la casse (`riotIdKey`)
  - [x] 404 `SUMMONER_NOT_FOUND`, aucun champ interne dans la réponse
  - [x] Tests unitaires (schéma, service) et d'intégration (Supertest + MongoDB)
- [x] 6. Module `ranked` (`feat/p1-ranked`) — [PR #8](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/8), CI et preview Vercel verts
  - [x] `GET /api/summoners/:puuid/ranked` : Solo/Duo et Flex, `null` si non classé
  - [x] Cache 10 min, un document par joueur
  - [x] Relevé de LP dans `lp_snapshots` à chaque appel Riot
  - [x] Tests unitaires (service) et d'intégration (cache, relevés, 404, 400)
- [x] 7. Module `masteries` (`feat/p1-masteries`) — [PR #9](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/9), CI et preview Vercel verts
  - [x] `GET /api/summoners/:puuid/masteries` : top 3, cache 1 h
  - [x] Un document par joueur, top 3 remplacé en entier (index `masteries.puuid` unique, documenté)
  - [x] Tests unitaires (service) et d'intégration (cache, remplacement, 404, 400)
- [x] 8. Module `matches` (`feat/p1-matches`) — [PR #10](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/10), CI et preview Vercel verts
  - [x] `GET /api/summoners/:puuid/matches?queue=` : 20 derniers matchs, liste en cache 5 min par filtre
  - [x] `GET /api/matches/:matchId` : détail stocké pour toujours, seuls les matchs absents sont demandés à Riot
  - [x] LP par match quand il est certain (`lp-change.ts`), documenté avec un schéma
  - [x] Tests unitaires (règle de LP, conversion, schémas) et d'intégration (cache, filtre, LP, 404, 400, 503)
- [x] 9. Module `champion-stats` (`feat/p1-champion-stats`) — [PR #11](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/11), CI et preview Vercel verts
  - [x] `GET /api/summoners/:puuid/champion-stats?queue=solo|flex|normal` : 20 derniers matchs de la file
  - [x] Parties, V/D, winrate, moyennes K/D/A, KDA, CS/min ; remakes exclus ; aucun appel Riot en plus
  - [x] Tests unitaires (calcul, arrondis) et d'intégration (file par défaut, filtre, 400)
- [x] 10. Module `profile-insights` (`feat/p1-profile-insights`) — [PR #12](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/12), CI et preview Vercel verts
  - [x] `GET /api/summoners/:puuid/insights?queue=` : résumé avec série en cours, stats par rôle
  - [x] « Joué avec » (2 parties communes minimum, 5 au plus) et regroupement par jour (heure de Paris)
  - [x] Tests unitaires (série, rôles, coéquipiers, jours) et d'intégration
- [x] 11. Module `esport` (`feat/p1-esport`) — [PR #13](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/13), CI et preview Vercel verts (formats lolesports encore à vérifier avec la clé)
  - [x] `GET /api/esport/live` (1 min), `/:league/schedule` et `/:league/standings` (15 min)
  - [x] lolesports (clé facultative `LOLESPORTS_API_KEY`, ajoutée à `.env.example`), Leaguepedia en secours pour le calendrier
  - [x] Dernier résultat servi avec `stale: true`, sinon 503 `ESPORT_UNAVAILABLE` ; direct masqué au-delà de 15 min
  - [x] Requête Leaguepedia vérifiée sur les vraies données (LEC 2026)
  - [x] Formats lolesports à vérifier avec la clé : sans objet, lolesports supprimé le 2026-12-22
  - [x] Ligue `first_stand` pour « International » (2026-12-22) — [PR #20](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/20) ; son slug lolesports est à contrôler avec la clé, en même temps que les formats
  - [x] LFL retirée, LPL et `ewc` ajoutées ; sigles et logos des équipes lus sur Leaguepedia (2026-12-22)
  - [x] lolesports supprimé, Leaguepedia seule source : routes `/live` et `/:league/standings`, `LOLESPORTS_API_KEY` et champ `source` retirés (2026-12-22) — [PR #24](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/24)
  - [x] Tests unitaires (conversions des deux sources) et d'intégration (cache, secours, stale, 503, 400)
- [x] 12. Module `access` (`feat/p1-access`) — [PR #14](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/14), CI et preview Vercel verts
  - [x] `POST /internal/access/check` : propriétaire, invitation en cours, expirée ou absente
  - [x] Routes admin `GET`, `POST`, `DELETE /internal/access/entries`, réservées au propriétaire (`require-owner.ts`)
  - [x] E-mails normalisés, expiration 7 / 30 / 90 jours ou jamais, 409 sur doublon
  - [x] Tests unitaires (schémas, service) et d'intégration (check, admin, 401, 403, 400)
- [x] 13. « Mettre à jour » (`feat/p1-refresh`) — [PR #15](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/15), CI et preview Vercel verts
  - [x] `POST /api/summoners/:puuid/refresh` : profil, classé, maîtrises et les quatre listes de matchs
  - [x] 2 min minimum par joueur : les caches ne comptent comme frais que 2 min pendant le rafraîchissement
  - [x] Tests d'intégration (appels Riot comptés, second clic sans appel, 404, 400)
- [x] 14. Nouveau `vercel.json` (`chore/p1-vercel`), preview Vercel de la branche — [PR #16](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/16), CI et preview Vercel verts
  - [x] `vercel.json` minimal : `$schema` et région Paris (`cdg1`), sans `builds` ni `routes`
  - [x] Test qui garde ces deux règles
- [x] 15. CI complète (`ci/p1-ci`) : couverture, vérification que chaque module a ses tests unitaires et d'intégration, README, bilan de phase 1 — [PR #17](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/17), CI et preview Vercel verts sur c3685a8
  - [x] `yarn test:coverage` dans la CI, seuils 95 / 85 / 95 / 95 (instructions, branches, fonctions, lignes)
  - [x] Test `module-tests.test.ts` : chaque dossier de `src/modules` a ses tests unitaires et son test d'intégration
  - [x] Tests unitaires ajoutés pour `esport` (`splitSchedule`) et `refresh`, qui en manquaient
  - [x] README réécrit en français (démarrage, variables, scripts, routes, organisation)
  - [x] Bilan de phase 1 ci-dessous

## Phase 2 — Compléments backend (la phase 2 est celle du frontend)

Plan validé par Matteo le 2026-12-21. Détail dans [acces.md](../docs/acces.md), section « Demandes d'accès ».

- [x] Demandes d'accès, avant la tâche 4 du frontend : collection `access_requests`, routes `POST /internal/access/requests`, `GET /requests`, `POST /requests/:id/accept`, `DELETE /requests/:id`, `username` et `avatarUrl` sur les entrées (envoyés par `POST /check` à la connexion), accepter renouvelle une entrée expirée, plafond de 50 demandes en attente avec `queued`, validation des valeurs affichées, tests unitaires et d'intégration — [#19](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/19)
- [x] « Toutes » et « Joué avec », choix de Matteo du 2026-12-23 — [#29](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/29), avec la PR frontend [#31](https://github.com/MatteoPiselli/leagueoflegends-api-frontend/pull/31)
  - [x] « Toutes » = Solo/Duo + Flex + Normal seulement : la liste `all` n'est plus demandée à Riot, elle réunit les trois listes de file (40 identifiants gardés par file), les 40 plus récents d'abord
  - [x] Rafraîchissement : trois listes au lieu de quatre
  - [x] « Joué avec » avec `all` : calculé sur 40 matchs (le nombre n'est pas renvoyé : Matteo ne veut pas l'afficher) ; résumé, rôles et jours restent sur 20
  - [x] Icône d'un coéquipier : celle de son match le plus récent en base, toutes files confondues, sans appel Riot
  - [x] Tests unitaires et d'intégration, `docs/architecture.md`, `tasks/decisions.md`
- [x] « Charger plus de matchs », demande de Matteo du 2026-12-23 — [#30](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull)
  - [x] `count` (1 à 100, 20 par défaut) sur `GET /matches`, `hasMore` dans la réponse
  - [x] 100 identifiants gardés par file au lieu de 40 (même nombre d'appels Riot)
  - [x] Plafond de 20 matchs demandés à Riot par réponse, la liste se complète d'appel en appel
  - [x] Tests, `docs/architecture.md`, `tasks/decisions.md`
  - [x] PR vers `refonte`, liée à celle du frontend : fusionnée le 2026-12-23
- [x] LP par groupe de matchs, demande de Matteo du 2026-12-23 — [#33](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/33)
  - [x] Règle par groupe dans `lp-change.ts` : matchs entre deux relevés, mêmes V et D que les compteurs, aucun remake
  - [x] `lpGroups` dans la réponse de `GET /matches`, `lpChange` gardé pour un match seul
  - [x] Tests, `docs/architecture.md`, `tasks/decisions.md`
  - [x] PR vers `refonte`, liée à celle du frontend : fusionnée le 2026-12-23
- [x] Rangs des joueurs d'un match, demande de Matteo du 2026-12-24
  - [x] `GET /api/matches/:matchId/ranks` : rangs lus par le service ranked à la première demande, Flex pour un match Flex, Solo/Duo sinon
  - [x] `ranks` et `ranksAt` gardés avec le match, renvoyés ensuite dans le détail et dans la liste ; la première écriture gagne
  - [x] Joueur non classé ou introuvable : `null` ; autre erreur Riot : rien n'est écrit
  - [x] Tests, `docs/architecture.md`, `README.md`, `tasks/decisions.md`
  - [x] PR vers `refonte` : [PR #35](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/35), fusionnée avec CI verte ; liée à la PR #39 du frontend

## Phase 3 — Bascule

Le backend est fusionné en premier, le frontend juste après. Entre les deux, l'ancien frontend ne sait pas parler au nouveau backend : quelques minutes de coupure.

- [x] 1. Préparation (`chore/p3-preparation`) : suivi détaillé, `.github/copilot-instructions.md` supprimé (il décrivait l'ancienne architecture) — [PR #37](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/37)
- [x] 2. Matteo : variables Vercel de production `INTERNAL_API_TOKEN` et `OWNER_DISCORD_ID` ajoutées, `RIOT_API_KEY` vérifiée ; `CONNECTION_STRING` et `ORIGIN` laissées telles quelles
- [x] 3. PR finale `refonte` → `main` ouverte, CI et check Vercel verts — [PR #38](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/38)
- [x] 4. Feu vert de Matteo, fusion (commit de fusion), déploiement de production ; `GET /api/health` sans jeton répond 401
- [x] 5. Vérification en prod avec le frontend
- [x] 6. Nettoyage : `refonte` retirée de la CI et supprimée, docs et bilan
- [ ] 7. Matteo, après quelques jours sans incident : retirer `ORIGIN` de Vercel et supprimer l'ancienne base `summonerFinder` dans Atlas (ne pas confondre avec `summonerfinder-v2`)

Retour arrière : « Instant Rollback » dans Vercel vers le déploiement de `9887d88`. Possible tant que l'ancienne base et `ORIGIN` sont là.

## Correctifs après la V1

- [x] « Derniers résultats » absent de l'accueil pendant l'intersaison (signalé par Matteo le 2026-12-26) : la requête Leaguepedia remonte à 180 jours au lieu de 30, du plus récent au plus ancien ; test, `docs/esport.md`
  - [x] `/simplify` et `/security-review` (aucune faille), accueil essayé en local sur une base vide avec les vraies données de Leaguepedia
  - [x] [PR #42](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/42) fusionnée, CI et Vercel verts, en production ; affichage confirmé par Matteo
- [x] Pause de 2 minutes après un échec de Leaguepedia, commune à toutes les ligues (demandée par Matteo le 2026-12-26) ; test, `docs/esport.md`
  - [x] `/simplify` et `/security-review` (aucune faille), accueil essayé en local avec une panne simulée
  - [ ] Prévu : PR vers `main`, CI et check Vercel, déploiement

- [ ] Réponses de Riot validées par zod avant toute écriture (`fix/validation-reponses-riot`, 2026-12-26) : un champ renommé par Riot était enregistré manquant, pour toujours dans le cas d'un match
  - [x] Tests des matchs illisibles, en échec sur l'ancien code
  - [x] `riot.get(routing, path, schema)`, schémas `<module>.riot.ts`, match illisible ignoré, `docs/architecture.md`
  - [x] Essai avec le vrai Riot sur une base en mémoire (2 joueurs, 80 matchs, aucun rejeté), `/simplify`
  - [x] `/security-review` : aucune faille
  - [ ] Prévu : commit, PR vers `main`, CI et check Vercel

## Bilan

### Phase 3 (2026-12-26)

- Nouveau backend en production depuis le 2026-12-26 ([PR #38](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/38)), quelques minutes avant le frontend ([PR frontend #60](https://github.com/MatteoPiselli/leagueoflegends-api-frontend/pull/60)). Matteo a essayé l'app connectée et confirmé que tout marche.
- Vérifié en prod : `/api/health`, `/internal/access/entries` et les fichiers du dépôt répondent 401 sans jeton.
- Revue de sécurité de tout `src/` avant la bascule : aucune faille relevée.
- `refonte` supprimée ; les PR partent désormais de `main` et y reviennent.
- Reste à faire par Matteo : la tâche 7. Tant qu'elle n'est pas faite, le retour arrière reste possible.

### Phase 1 (2026-12-21)

- Backend réécrit en TypeScript (Express 5, Mongoose 9, zod 4) sur 14 PR empilées vers `refonte`, de [#3](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/3) à [#16](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/16), plus [#17](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/17) pour la tâche 15. Matteo a fusionné #3 à #17 dans `refonte`.
- CI (lint, typecheck, build, tests) et preview Vercel vertes sur #3 à #17, vérifiées avec `gh pr checks`. `main` et les variables Vercel de production n'ont pas été touchés.
- 238 tests (unitaires et Supertest sur MongoDB en mémoire), couverture 98,8 % des instructions et 89,8 % des branches. Aucun test ne lit le `.env`.
- /simplify puis /security-review avant chaque commit ; aucune faille relevée.
- Écarts aux docs, notés dans leurs « Décisions » : identifiants de ligue lolesports résolus par slug au lieu d'être en config ; contrôle d'accès en `POST` (e-mail hors URL) ; « Mettre à jour » sans compteur à part (caches frais 2 min) ; région Vercel Paris.
- Reste à faire hors de mon périmètre : configurer `LOLESPORTS_API_KEY` sur Vercel pour vérifier les formats lolesports, non testables sans clé (sans objet depuis le 2026-12-22, lolesports supprimé) ; Auth.js côté Next en phase 2.
- Questions ouvertes reportées : pagination des matchs (réglée le 2026-12-23, « Charger plus de matchs »), file Riot partagée entre instances Vercel (`docs/architecture.md`), adaptateur Auth.js et domaine Resend (`docs/acces.md`), lien de stream (`docs/esport.md`). Les trois derniers ont été tranchés ou reportés le 2026-12-21, au lancement de la phase 2.

### Phase 0 (2026-12-21)

- CLAUDE.md racine corrigé : vrais noms de dossiers `leagueoflegends-api-backend` / `leagueoflegends-api-frontend` (le fichier est hors dépôt, non versionné).
- `main` local était en retard de 17 commits sur `origin/main` (README, refactors, test `summonerController`) : avance rapide avant de créer `refonte`, poussée sur GitHub.
- Les 6 fichiers d'intégration vides (`tests/integration/`) faisaient échouer jest. Supprimés plutôt que complétés : ils testeraient du code que la phase 1 remplace, les tests d'intégration seront écrits avec les nouveaux modules. `tests/README.md` mis à jour.
- `yarn test` : 16 suites, 85 tests verts en local avec Node 22.14. Aucun test ne charge le `.env`, la CI n'en a pas besoin.
- `engines.node` = `22.x`. La CI lit cette version via `node-version-file: package.json`, elle ne peut plus diverger (elle était en Node 24.11).
- CI réduite à install + `yarn test`, déclenchée sur `main` et `refonte`, droits en lecture seule. Retirés : `node -c`, vérification des fichiers par `test -f`, démarrage du serveur, `yarn list`, génération d'un `.env.example`.
- `.env.example` ajouté avec les 5 variables vides. `app.js` lit aussi `ORIGIN` (CORS) : à reprendre dans `config/env.ts` en phase 1.
- PR [MatteoPiselli/leagueoflegends-api-backend#1](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/1) fusionnée dans `refonte`, CI verte sur la PR et sur `refonte`. PR frontend liée, encore ouverte : [MatteoPiselli/leagueoflegends-api-frontend#1](https://github.com/MatteoPiselli/leagueoflegends-api-frontend/pull/1). Variables Vercel inchangées.
