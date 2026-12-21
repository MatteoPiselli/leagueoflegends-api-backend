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

- [ ] Squelette TypeScript : `src/app.ts`, `server.ts`, `config/env.ts` (zod), ESLint, Jest, `mongodb-memory-server` (versions vérifiées sur Context7)
- [ ] `lib/db.ts` (connexion mise en cache) et nouvelle base MongoDB
- [ ] Middlewares : `internal-auth`, `error-handler`, `not-found`, `validate`, `rate-limit`, helmet
- [ ] `lib/riot/client.ts` : `X-Riot-Token`, EUW, file d'attente, retry 429
- [ ] Module `summoner` (Riot ID `Nom#TAG`, cache 24 h)
- [ ] Module `ranked` (cache 10 min, relevé de LP à chaque appel Riot)
- [ ] Module `masteries` (top 3, cache 1 h, remplacement complet)
- [ ] Module `matches` (liste 5 min, détail permanent, LP par match quand il est certain)
- [ ] Module `champion-stats` (20 derniers matchs par file)
- [ ] Module `profile-insights` (résumé, par rôle, « Joué avec », regroupement par jour)
- [ ] Module `esport` (lolesports, cache 15 min, `getLive` 1 min)
- [ ] Module `access` (liste d'accès, check interne, routes admin propriétaire)
- [ ] « Mettre à jour » : force le rafraîchissement, 2 min minimum par joueur
- [ ] Nouveau `vercel.json`, preview Vercel de `refonte`
- [ ] Tests unitaires + intégration Supertest sur chaque module, CI complète

## Phase 3 — Bascule

- [ ] PR finale `refonte` → `main`, fusionnée en même temps que celle du frontend
- [ ] Variables Vercel de prod à jour, vérification en prod
- [ ] Supprimer l'ancienne base MongoDB

## Bilan

### Phase 0 (2026-12-21)

- CLAUDE.md racine corrigé : vrais noms de dossiers `leagueoflegends-api-backend` / `leagueoflegends-api-frontend` (le fichier est hors dépôt, non versionné).
- `main` local était en retard de 17 commits sur `origin/main` (README, refactors, test `summonerController`) : avance rapide avant de créer `refonte`, poussée sur GitHub.
- Les 6 fichiers d'intégration vides (`tests/integration/`) faisaient échouer jest. Supprimés plutôt que complétés : ils testeraient du code que la phase 1 remplace, les tests d'intégration seront écrits avec les nouveaux modules. `tests/README.md` mis à jour.
- `yarn test` : 16 suites, 85 tests verts en local avec Node 22.14. Aucun test ne charge le `.env`, la CI n'en a pas besoin.
- `engines.node` = `22.x`. La CI lit cette version via `node-version-file: package.json`, elle ne peut plus diverger (elle était en Node 24.11).
- CI réduite à install + `yarn test`, déclenchée sur `main` et `refonte`, droits en lecture seule. Retirés : `node -c`, vérification des fichiers par `test -f`, démarrage du serveur, `yarn list`, génération d'un `.env.example`.
- `.env.example` ajouté avec les 5 variables vides. `app.js` lit aussi `ORIGIN` (CORS) : à reprendre dans `config/env.ts` en phase 1.
- PR [MatteoPiselli/leagueoflegends-api-backend#1](https://github.com/MatteoPiselli/leagueoflegends-api-backend/pull/1) fusionnée dans `refonte`, CI verte sur la PR et sur `refonte`. PR frontend liée, encore ouverte : [MatteoPiselli/leagueoflegends-api-frontend#1](https://github.com/MatteoPiselli/leagueoflegends-api-frontend/pull/1). Variables Vercel inchangées.
