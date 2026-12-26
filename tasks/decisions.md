# Backend — décisions

Journal des décisions backend et des décisions communes aux deux parties. Le détail de chaque conception vit dans `docs/`.

## Contexte produit

SummonerFinder : app **privée** de recherche d'un joueur League of Legends EUW par Riot ID (`Nom#TAG`). Elle affiche son profil, son classement, ses maîtrises, son historique de matchs et ses stats par champion, plus un bloc esport sur l'accueil. Clé Riot personnelle, accès sur invitation (par Discord en V1). Le backend interroge l'API Riot et Leaguepedia, met en cache dans MongoDB, et ne répond qu'au serveur Next.

## Journal

| Date | Décision | Doc |
|---|---|---|
| 2026-12-21 | Refonte en phases : 0 socle, 1 backend, 2 frontend, 3 bascule et contrat d'API | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Réécriture complète sur une branche `refonte` par dépôt, bascule unique vers `main` | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Backend TypeScript, Express 5, organisé par domaine, reste sur Vercel | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Nouvelle base MongoDB, l'ancienne supprimée après la bascule | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | EUW uniquement, dropdown de région supprimé | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Durées de cache par ressource, « Mettre à jour » limité à 2 min | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Stats champions sur les 20 derniers matchs | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | App privée, clé personnelle, pas de clé production | [acces.md](../docs/acces.md) |
| 2026-12-21 | Auth.js : Discord + lien magique e-mail, liste d'accès MongoDB avec page d'admin | [acces.md](../docs/acces.md) |
| 2026-12-21 | Backend protégé par `X-Internal-Token`, CORS désactivé | [acces.md](../docs/acces.md) |
| 2026-12-21 | Pas de bloc méta (winrate/pickrate par patch) | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Bloc esport (6 ligues) via lolesports, cache 15 min | [esport.md](../docs/esport.md) |
| 2026-12-21 | Pas de courbe des LP ; LP par match seulement quand il est certain | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Noms des dépôts inchangés, CLAUDE.md à corriger | — |
| 2026-12-21 | L'app actuelle reste en ligne jusqu'à la bascule | — |
| 2026-12-21 | Pile phase 1 : Express 5.3, zod 4.6, Mongoose 9.13, TypeScript 6.0, Jest 30, ESLint 9, CommonJS | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Point d'entrée Vercel `src/app.ts`, serveur local `src/local.ts` | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Phase 1 en branches empilées, PR vers `refonte` fusionnées dans l'ordre | [architecture.md](../docs/architecture.md) |
| 2026-12-21 | Secours Leaguepedia dès la V1 du module esport | [esport.md](../docs/esport.md) |
| 2026-12-21 | Connexion par Discord seul en V1, lien magique e-mail reporté faute de domaine d'envoi ; remplace « Discord + lien magique e-mail » | [acces.md](../docs/acces.md) |
| 2026-12-21 | Demandes d'accès acceptées ou refusées dans `/admin`, identifiant Discord jamais affiché | [acces.md](../docs/acces.md) |
| 2026-12-21 | Session de 30 jours, accès revérifié toutes les 2 minutes au plus | [acces.md](../docs/acces.md) |
| 2026-12-21 | « Regarder le stream » pointe vers lolesports.com | [esport.md](../docs/esport.md) |
| 2026-12-22 | lolesports supprimé, Leaguepedia seule source esport ; plus de direct ni de classement. Annule « via lolesports », « Secours Leaguepedia » et « Regarder le stream » | [esport.md](../docs/esport.md) |
| 2026-12-23 | Pas de classement esport, même à partir de Leaguepedia : calendrier et résultats seulement | [esport.md](../docs/esport.md) |
| 2026-12-23 | `champion-stats` accepte `queue=all` (champions toutes files confondues), à la demande de Matteo ; annule « pas de filtre toutes » | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | L'icône de profil des participants d'un match est gardée ; « Joué avec » la rend | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | Champions « toutes files » sur 40 matchs (la liste `all` garde 40 identifiants, les autres vues en lisent 20), à la demande de Matteo | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | Rattrapage unique de l'icône de profil dans les matchs déjà enregistrés, par script | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | « Toutes » = Solo/Duo + Flex + Normal seulement, pour tout le profil (réunion des trois listes de file, 40 identifiants chacune) ; annule « les modes sans classement comptent aussi ». À la demande de Matteo | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | « Joué avec » sur 40 matchs avec « toutes » ; icône d'un coéquipier = son match le plus récent en base, toutes files confondues. À la demande de Matteo | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | Liste des matchs prolongeable : `count` jusqu'à 100, 100 identifiants gardés par file, `hasMore`, 20 matchs demandés à Riot au plus par réponse ; remplace « pagination non prévue ». À la demande de Matteo | [architecture.md](../docs/architecture.md) |
| 2026-12-23 | LP par groupe de matchs (`lpGroups`) quand plusieurs matchs séparent deux relevés ; pas de relevé automatique (clé Riot), pas d'estimation par match. À la demande de Matteo | [architecture.md](../docs/architecture.md) |
| 2026-12-24 | Rangs des joueurs d'un match relevés à la première ouverture de son détail, puis gardés avec le match (`ranks`, `ranksAt`) : Riot ne donne pas le rang du jour de la partie. À la demande de Matteo | [architecture.md](../docs/architecture.md) |
| 2026-12-26 | Bascule faite, `refonte` supprimée, PR vers `main` ; ancienne base et `ORIGIN` gardées quelques jours pour un retour arrière | [architecture.md](../docs/architecture.md) |
