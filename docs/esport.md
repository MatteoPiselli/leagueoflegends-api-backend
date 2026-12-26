# Données esport

## Besoin

Sur l'accueil, pour la ligue choisie (LEC, LCS, LCK, LPL, LCP, compétitions internationales) :

1. prochains matchs, regroupés par jour ;
2. derniers résultats avec le score de la série.

Il n'y a ni bandeau « En direct » ni classement : voir les décisions du 2026-12-22 et du 2026-12-23.

## Source

Une seule source : Leaguepedia, par l'API Cargo de lol.fandom.com. Son contenu est sous licence CC BY-SA 3.0, donc l'accueil cite la source : « Données : Leaguepedia, CC BY-SA 3.0 ». Le wiki limite strictement le nombre d'appels et demande aux clients de se nommer.

Riot ne garantit pas cette source. Le bloc esport doit donc pouvoir disparaître proprement sans casser l'accueil.

## Fonctionnement

```mermaid
flowchart LR
  NEXT[Serveur Next] --> B[module esport]
  B --> C{cache encore frais ?}
  C -- oui --> DB[(MongoDB esport_cache)]
  C -- non --> F{échec il y a moins de 2 min ?}
  F -- non --> P[Leaguepedia]
  F -- oui --> S
  P --> DB
  P -- erreur --> S{dernier cache ?}
  S -- oui --> DB
  S -- non --> E[503 ESPORT_UNAVAILABLE]
```

### Route

| Route | Contenu | Cache |
|---|---|---|
| `GET /api/esport/:league/schedule` | `upcoming` (10 prochains, le plus proche d'abord), `results` (10 derniers, le plus récent d'abord) | 15 min |

`:league` vaut `lec`, `lcs`, `lck`, `lpl`, `lcp`, `worlds`, `msi`, `first_stand` ou `ewc` ; toute autre valeur donne 400.

La réponse porte aussi `league`, `stale` et `updatedAt`. Un match vaut `{ id, league, startTime, state, blockName, bestOf, teams: [{ name, code, image, gameWins, outcome }, …] }`, avec `state` égal à `unstarted` ou `completed`. `code` vient de la table des équipes et vaut `null` pour une équipe sans page ; `image` vaut `null` quand le wiki n'a aucun logo de l'équipe, sinon c'est une adresse `static.wikia.nocookie.net` (vignette de 96 px).

### Règles

- Appels faits uniquement côté backend. Le dernier bon résultat est gardé dans `esport_cache` (`key` unique : `schedule:lec`, `schedule:lck`…).
- Si Leaguepedia échoue, on sert ce dernier résultat avec `stale: true`, quel que soit son âge. Sans cache, `503 ESPORT_UNAVAILABLE`, et l'accueil masque le bloc.
- Après un échec, Leaguepedia n'est plus appelée pendant 2 minutes, quelle que soit la ligue : le wiki compte les appels par client. La date du dernier échec est gardée dans `esport_cache` (`key` : `failure`), donc partagée entre les instances Vercel. Des logos qui manquent ne comptent pas comme un échec.
- Table Cargo `MatchSchedule`, pages `LIGUE/<année> Season/…`, `<année> Season World Championship…`, `<année> Mid-Season Invitational…`, `<année> First Stand…`, `Esports World Cup <année>` (la page seule, ses sous-pages sont les qualifications en ligne), de 180 jours avant aujourd'hui à 30 jours après (deux saisons autour du Nouvel An). Les 180 jours couvrent l'intersaison : la LEC ne joue pas de fin septembre à mi-janvier. La requête va du match le plus lointain au plus ancien : au-delà de 200 lignes, ce sont les vieux résultats qui manquent, jamais les matchs à venir.
- La table `Teams` est jointe pour le sigle (`Short`) et le nom du fichier de logo (`Image`). Ce fichier est souvent le logo « profil », qui porte le nom de l'équipe et devient illisible à 30 px : le backend demande d'abord l'emblème carré, rangé sous le nom fixe `<page de l'équipe>logo square.png`, et ne prend `Image` qu'à défaut. Une équipe sans logo dans `Teams` n'en reçoit pas (« TBD » a un fichier carré, un simple gabarit gris). Une seconde requête (`prop=imageinfo`, 50 fichiers au plus par appel, les appels partent ensemble au-delà) donne l'adresse des vignettes. Un appel qui échoue, ou tarde plus de 3 s, laisse ses équipes sans logo. Deux requêtes par rafraîchissement, trois au-delà de 25 équipes, avec un `User-Agent` qui nomme l'application.
- Le suffixe entre parenthèses que le wiki ajoute aux homonymes (« Team Secret (Vietnamese Team) ») est retiré du nom.
- Leaguepedia ne dit pas qu'un match est en cours. Un match commencé dont le vainqueur n'est pas encore écrit est ignoré : il quitte « Prochains matchs » au rafraîchissement qui suit son début (15 min au plus ; 6 h au plus, côté écran, sur une copie ancienne) et revient dans « Derniers résultats » quand le wiki a le score.
- Délai de 8 s par appel ; une réponse lente compte comme un échec.
- Côté écran, « International » regroupe les quatre ligues `worlds`, `msi`, `first_stand` et `ewc` : six entrées dans le sélecteur pour neuf valeurs de `:league`.

## Décisions

- 2026-12-21 — Bloc esport à la place du bloc méta sur l'accueil.
- 2026-12-21 — Ligues : LEC, LFL, LCK, LCS, LCP, compétitions internationales (Mondial, MSI).
- 2026-12-21 — Source lolesports côté serveur, cache 15 min, Leaguepedia en secours.
- 2026-12-21 — Leaguepedia en secours dès la V1 (choix de Matteo), pour le calendrier et les résultats ; le classement et le direct restent sur lolesports seul.
- 2026-12-21 — Clé lolesports facultative (`LOLESPORTS_API_KEY`) ; identifiants de ligue résolus par slug et mis en cache 24 h au lieu d'être écrits en config.
- 2026-12-21 — Le dernier résultat est servi avec `stale: true` si les sources échouent, sauf pour le direct au-delà de 15 min.
- 2026-12-21 — « Regarder le stream » pointe vers lolesports.com : un seul lien, rien à maintenir par ligue.
- 2026-12-22 — First Stand ajouté aux compétitions internationales, à la demande de Matteo (`first_stand`). Côté Leaguepedia, ses pages s'appellent « 2026 First Stand » (vérifié sur de vraies données). Côté lolesports, le slug est comparé sans tenir compte de la casse ni des séparateurs, faute d'avoir pu le lire.
- 2026-12-22 — À la demande de Matteo : LFL retirée, LPL et Esports World Cup (`ewc`, dans International) ajoutées, ordre LEC, LCS, LCK, LPL, LCP, International.
- 2026-12-22 — Sigles et logos lus sur Leaguepedia : sans clé lolesports, aucun logo n'arrivait. L'hébergeur d'images du wiki refuse les clients sans navigateur (403 pour `node`), donc le frontend affiche ces vignettes sans passer par l'optimiseur d'images de Next.
- 2026-12-22 — À la demande de Matteo : lolesports supprimé, Leaguepedia seule source. Cela annule les décisions du 2026-12-21 sur la source lolesports, sa clé, le secours et le lien de stream. Le direct et le classement, que seul lolesports donnait, sortent de l'API (`/live` et `/:league/standings` supprimées) ; `LOLESPORTS_API_KEY` et le champ `source` des réponses disparaissent.
- 2026-12-23 — À la demande de Matteo, qui voulait le logo seul sans le nom de l'équipe : emblème carré du wiki en premier, `Teams.Image` à défaut.
- 2026-12-23 — Pas de classement : Matteo ne veut pas le reconstruire à partir de la table Cargo `Standings` de Leaguepedia. Le bloc esport s'en tient au calendrier et aux résultats.
- 2026-12-26 — Résultats cherchés sur 180 jours au lieu de 30 : pendant l'intersaison, « Derniers résultats » était vide, donc absent de l'accueil.
- 2026-12-26 — Pause de 2 minutes après un échec de Leaguepedia, à la demande de Matteo : avant, chaque visite relançait un appel tant que la source ne répondait pas.

## Questions ouvertes

_Aucune pour l'instant._
