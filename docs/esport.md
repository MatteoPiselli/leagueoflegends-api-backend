# Données esport

## Besoin

Sur l'accueil, pour la ligue choisie (LEC, LFL, LCK, LCS, LCP, compétitions internationales) :

1. bandeau « En direct », seulement pendant un match ;
2. prochains matchs, regroupés par jour ;
3. derniers résultats avec le score de la série ;
4. classement.

## Sources

| Source | Statut | Usage |
|---|---|---|
| API lolesports (`esports-api.lolesports.com/persisted/gw/` : `getSchedule`, `getLive`, `getStandings`) | interne au site lolesports.com, non documentée, clé publique partagée, peut changer sans préavis | source principale |
| Leaguepedia (API Cargo de lol.fandom.com) | CC BY-SA 3.0 (citer la source), rate limit strict | secours si lolesports ne répond plus |

Ni l'une ni l'autre n'est garantie par Riot. Le bloc esport doit donc pouvoir disparaître proprement sans casser l'accueil.

## Fonctionnement

```mermaid
flowchart LR
  NEXT[Serveur Next] --> B[module esport]
  B --> C{cache encore frais ?}
  C -- oui --> DB[(MongoDB esport_cache)]
  C -- non --> L[lolesports]
  L -- erreur ou pas de clé --> P[Leaguepedia<br/>calendrier seulement]
  P -- erreur --> S{dernier cache ?}
  S -- oui --> DB
  S -- non --> E[503 ESPORT_UNAVAILABLE]
  L --> DB
  P --> DB
```

### Routes

| Route | Contenu | Cache | Sources |
|---|---|---|---|
| `GET /api/esport/live` | matchs en cours des ligues suivies | 1 min | lolesports |
| `GET /api/esport/:league/schedule` | `live`, `upcoming` (10 prochains, le plus proche d'abord), `results` (10 derniers, le plus récent d'abord) | 15 min | lolesports, puis Leaguepedia |
| `GET /api/esport/:league/standings` | classement du tournoi en cours (premier stage classé) | 15 min | lolesports |

`:league` vaut `lec`, `lfl`, `lck`, `lcs`, `lcp`, `worlds`, `msi` ou `first_stand` ; toute autre valeur donne 400.

Chaque réponse porte `source` (`lolesports` ou `leaguepedia`), `stale` et `updatedAt`. Un match vaut `{ id, league, startTime, state, blockName, bestOf, teams: [{ name, code, image, gameWins, outcome }, …] }`. Leaguepedia ne donne ni code ni logo d'équipe (`null`).

### Règles

- Appels faits uniquement côté backend. Le dernier bon résultat de chaque source est gardé dans `esport_cache` (`key` unique : `schedule:lec`, `standings:lck`, `live`, `league-ids`).
- Si toutes les sources échouent, on sert ce dernier résultat avec `stale: true`. Sans cache, `503 ESPORT_UNAVAILABLE`, et l'accueil masque le bloc.
- Exception pour le direct : un résultat de plus de 15 min n'est pas servi (un bandeau « En direct » faux est pire que pas de bandeau).
- La clé lolesports est lue dans `LOLESPORTS_API_KEY` (facultative) et part dans l'en-tête `x-api-key`. Sans clé, le calendrier vient de Leaguepedia, et le direct et le classement sont indisponibles.
- Les ligues sont fixées par leur slug lolesports. Les identifiants sont résolus par `getLeagues` et mis en cache 24 h, ce qui évite d'écrire en dur des identifiants qui peuvent changer.
- Leaguepedia : table Cargo `MatchSchedule`, pages `LIGUE/<année> Season/…`, `<année> Season World Championship…`, `<année> Mid-Season Invitational…`, sur 30 jours avant et après aujourd'hui (deux saisons au Nouvel An). Une requête par rafraîchissement, avec un `User-Agent` qui nomme l'application. Un match passé sans vainqueur est ignoré. Quand `source` vaut `leaguepedia`, l'accueil doit citer la source : « Données : Leaguepedia, CC BY-SA 3.0 ».
- Délai de 8 s par appel ; une réponse lente compte comme un échec.
- Côté écran, « International » regroupe les trois ligues `worlds`, `msi` et `first_stand` : six entrées dans le sélecteur pour huit valeurs de `:league`.
- Le lien « Regarder le stream » pointe vers lolesports.com, pas vers la chaîne de chaque ligue.

## Décisions

- 2026-12-21 — Bloc esport à la place du bloc méta sur l'accueil.
- 2026-12-21 — Ligues : LEC, LFL, LCK, LCS, LCP, compétitions internationales (Mondial, MSI).
- 2026-12-21 — Source lolesports côté serveur, cache 15 min, Leaguepedia en secours.
- 2026-12-21 — Leaguepedia en secours dès la V1 (choix de Matteo), pour le calendrier et les résultats ; le classement et le direct restent sur lolesports seul.
- 2026-12-21 — Clé lolesports facultative (`LOLESPORTS_API_KEY`) ; identifiants de ligue résolus par slug et mis en cache 24 h au lieu d'être écrits en config.
- 2026-12-21 — Le dernier résultat est servi avec `stale: true` si les sources échouent, sauf pour le direct au-delà de 15 min.
- 2026-12-21 — « Regarder le stream » pointe vers lolesports.com : un seul lien, rien à maintenir par ligue.
- 2026-12-22 — First Stand ajouté aux compétitions internationales, à la demande de Matteo (`first_stand`). Côté Leaguepedia, ses pages s'appellent « 2026 First Stand » (vérifié sur de vraies données). Côté lolesports, le slug est comparé sans tenir compte de la casse ni des séparateurs, faute d'avoir pu le lire.

## Questions ouvertes

- Les formats de l'API lolesports n'ont pas pu être vérifiés sans la clé : à contrôler sur la preview Vercel dès que `LOLESPORTS_API_KEY` y est configurée. Le slug lolesports de First Stand est à contrôler en même temps.
