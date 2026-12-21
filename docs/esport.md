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
  B --> C{cache < 15 min ?}
  C -- oui --> DB[(MongoDB)]
  C -- non --> L[lolesports]
  L -- erreur --> DB
  L --> DB
```

- Appels faits uniquement côté backend, résultats mis en cache 15 minutes dans MongoDB (`getLive` : 1 minute).
- Si la source échoue, on sert le dernier cache ; sans cache, l'endpoint renvoie une erreur `ESPORT_UNAVAILABLE` et l'accueil masque le bloc.
- Les identifiants de ligue lolesports sont résolus une fois via `getLeagues` et gardés en config.

## Décisions

- 2026-12-21 — Bloc esport à la place du bloc méta sur l'accueil.
- 2026-12-21 — Ligues : LEC, LFL, LCK, LCS, LCP, compétitions internationales (Mondial, MSI).
- 2026-12-21 — Source lolesports côté serveur, cache 15 min, Leaguepedia en secours.

## Questions ouvertes

- Leaguepedia en secours dès la V1, ou seulement si lolesports casse ? Préférence : seulement si besoin.
- Lien « Regarder le stream » : lien vers lolesports.com ou vers la chaîne officielle de la ligue ?
