# Accès à l'application

Document commun backend / frontend (les décisions communes vivent dans ce dépôt). Le frontend y renvoie depuis son `docs/architecture.md`.

## Pourquoi

L'app utilise une clé Riot **personnelle**. Riot interdit de l'utiliser pour une app publique. L'app est donc privée : seules les personnes invitées par le propriétaire y entrent, et le backend ne répond qu'au serveur Next.

## Qui entre

- Le propriétaire (identifiant Discord dans `OWNER_DISCORD_ID`).
- Une liste fermée d'invités : amis (Discord) et recruteurs (e-mail), avec une date d'expiration optionnelle.

## Connexion

Auth.js dans le frontend, avec deux moyens :

| Moyen | Pour qui | Fonctionnement |
|---|---|---|
| Discord (OAuth) | amis | Discord confirme l'identité ; on vérifie l'identifiant Discord dans la liste |
| Lien magique par e-mail (Resend) | recruteurs, personnes sans Discord | l'invité saisit son e-mail, reçoit un lien, est connecté ; on vérifie l'e-mail dans la liste |

Aucun mot de passe stocké. Sans session valide, aucune page ne s'affiche (accueil compris), seulement la page de connexion.

```mermaid
sequenceDiagram
  participant U as Invité
  participant N as Next (Auth.js)
  participant P as Discord ou Resend
  participant B as Backend
  U->>N: Continuer avec Discord / recevoir un lien
  N->>P: OAuth ou envoi du lien
  P-->>N: identité confirmée (id Discord ou e-mail)
  N->>B: POST /internal/access/check (X-Internal-Token)
  B-->>N: autorisé ? (liste + expiration)
  N-->>U: session ouverte, ou refus « accès sur invitation »
```

## Liste d'accès

Collection MongoDB `access_entries` : `{ type: "discord" | "email", identifier, label, addedAt, expiresAt? }`, index unique `{ type, identifier }`.

Page d'admin réservée au propriétaire : liste, ajout (type, identifiant, expiration 7 / 30 / 90 jours ou jamais), retrait. Une entrée expirée bloque la connexion et coupe les sessions au prochain contrôle.

### Routes backend

Toutes sous `/internal/access`, derrière `X-Internal-Token` comme le reste.

| Route | Qui | Corps / réponse |
|---|---|---|
| `POST /check` | Auth.js, à chaque connexion et à chaque contrôle de session | corps `{ type: "discord" \| "email", identifier }` → `{ allowed, owner, expiresAt }` |
| `GET /entries` | propriétaire | `[{ id, type, identifier, label, addedAt, expiresAt, expired }]`, le plus récent d'abord |
| `POST /entries` | propriétaire | corps `{ type, identifier, label, expiresInDays: 7 \| 30 \| 90 \| null }` → 201 avec l'entrée ; 409 `ACCESS_ENTRY_EXISTS` si déjà présente |
| `DELETE /entries/:id` | propriétaire | 204 ; 404 `ACCESS_ENTRY_NOT_FOUND` |

- Le contrôle passe en `POST` (et non `GET`) pour que l'e-mail voyage dans le corps et jamais dans une URL, qui finit souvent dans les logs.
- Les e-mails sont enregistrés et comparés en minuscules, sans espaces autour. Un identifiant Discord fait 17 à 20 chiffres.
- Le propriétaire est reconnu par `type: "discord"` et `OWNER_DISCORD_ID`, sans entrée dans la liste ; un e-mail égal à cet identifiant n'est pas le propriétaire.
- Routes d'admin : `X-User-Id` doit valoir exactement `discord:<OWNER_DISCORD_ID>`, sinon 403 `FORBIDDEN`. Ce header n'est fiable que parce que seul Next, qui détient le jeton interne, peut appeler le backend.
- Une entrée expirée reste dans la liste (`expired: true`) jusqu'à son retrait, pour que le propriétaire voie qui a eu accès.

## Protection du backend

- Header `X-Internal-Token` obligatoire (secret partagé entre Next et Express, variable `INTERNAL_API_TOKEN`) ; sans lui, 401.
- CORS désactivé : le navigateur n'appelle jamais le backend.
- Les routes d'admin de la liste demandent en plus l'identité de l'appelant (transmise par Next) et vérifient que c'est le propriétaire.
- Next transmet l'identifiant de l'utilisateur connecté dans `X-User-Id` (par exemple `discord:<id>` ou `email:<adresse>`) ; le backend s'en sert comme clé de limite.
- Rate limit entrant conservé (protection de la clé Riot même en cas de fuite du secret) : 60 requêtes par minute et par utilisateur, 300 par instance.

## Variables d'environnement

| Variable | Où | Rôle |
|---|---|---|
| `INTERNAL_API_TOKEN` | Next et backend | secret partagé |
| `OWNER_DISCORD_ID` | Next et backend | identifie le propriétaire |
| `AUTH_SECRET` | Next | Auth.js |
| `AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET` | Next | app OAuth Discord |
| `AUTH_RESEND_KEY`, `EMAIL_FROM` | Next | envoi des liens |
| `RIOT_API_KEY` | backend | clé personnelle |

## Décisions

- 2026-12-21 — App privée sur clé Riot personnelle, pas de clé production.
- 2026-12-21 — Auth.js avec Discord et lien magique par e-mail (Resend).
- 2026-12-21 — Liste d'accès dans MongoDB, page d'admin, expiration optionnelle.
- 2026-12-21 — Backend appelé uniquement par le serveur Next avec `X-Internal-Token`, CORS désactivé.
- 2026-12-21 — Contrôle d'accès en `POST /internal/access/check` (e-mail dans le corps, pas dans l'URL) ; admin réservé à `X-User-Id: discord:<OWNER_DISCORD_ID>` ; entrées expirées gardées et signalées.

## Questions ouvertes

- Le fournisseur e-mail d'Auth.js demande un adaptateur de base pour les jetons de vérification : le frontend aura-t-il son propre accès MongoDB (`@auth/mongodb-adapter`, base `auth` séparée) ou passe-t-on par le backend ? À trancher avec la doc Auth.js (Context7) au début de la phase 2. Préférence : base `auth` séparée, le backend garde seul les données métier.
- Domaine d'envoi pour Resend : sans domaine vérifié, l'envoi est limité à l'adresse du compte. Faut-il un domaine ?
