# Accès à l'application

Document commun backend / frontend (les décisions communes vivent dans ce dépôt). Le frontend y renvoie depuis son `docs/architecture.md`.

## Pourquoi

L'app utilise une clé Riot **personnelle**. Riot interdit de l'utiliser pour une app publique. L'app est donc privée : seules les personnes invitées par le propriétaire y entrent, et le backend ne répond qu'au serveur Next.

## Qui entre

- Le propriétaire (identifiant Discord dans `OWNER_DISCORD_ID`).
- Une liste fermée d'invités, avec une date d'expiration optionnelle. En V1, tous entrent par Discord ; l'accès par e-mail est reporté (voir « Plus tard »).

## Connexion

Auth.js dans le frontend, avec Discord (OAuth) comme seul moyen : Discord confirme l'identité, puis on vérifie l'identifiant Discord dans la liste.

Aucun mot de passe stocké. Sans session valide, aucune page ne s'affiche (accueil compris), seulement la page de connexion. La session dure 30 jours ; Next revérifie l'accès à la connexion, puis au plus une fois toutes les 2 minutes.

```mermaid
sequenceDiagram
  participant U as Invité
  participant N as Next (Auth.js)
  participant P as Discord
  participant B as Backend
  U->>N: Continuer avec Discord
  N->>P: OAuth
  P-->>N: identité confirmée (id Discord, nom d'utilisateur, avatar)
  N->>B: POST /internal/access/check (X-Internal-Token)
  B-->>N: autorisé ? (liste + expiration)
  alt autorisé
    N-->>U: session ouverte
  else absent de la liste ou expiré
    N->>B: POST /internal/access/requests (id, nom d'utilisateur, avatar)
    N-->>U: « Ta demande est envoyée à Matteo »
  end
```

## Liste d'accès

Collection MongoDB `access_entries` : `{ type: "discord" | "email", identifier, label, username?, avatarUrl?, addedAt, expiresAt? }`, index unique `{ type, identifier }`.

Page d'admin réservée au propriétaire : demandes en attente, liste, retrait. Une entrée expirée bloque la connexion et coupe les sessions au prochain contrôle.

### Demandes d'accès

Le propriétaire ne saisit jamais d'identifiant Discord. Une personne qui se connecte sans être dans la liste, ou dont l'accès a expiré, dépose une demande ; le propriétaire la voit dans `/admin` avec le nom d'utilisateur et l'avatar Discord, choisit une durée (7 / 30 / 90 jours ou jamais) et l'accepte, ou la refuse.

Collection MongoDB `access_requests` : `{ identifier, username, avatarUrl?, requestedAt }`, index unique sur `identifier`. Type Discord seulement.

- L'identifiant Discord reste la clé de l'accès. Le nom d'utilisateur peut changer ou être repris par quelqu'un d'autre : il n'est qu'un libellé.
- `username` est le `username` du profil Discord, unique à un instant donné. Jamais le nom d'affichage (`global_name`), que n'importe qui peut choisir : sinon quelqu'un pourrait copier le nom et l'avatar d'un ami et se faire accepter à sa place.
- Une seule demande par compte : se reconnecter met à jour le nom, l'avatar et la date de la demande existante.
- Accepter crée l'entrée (`label` = nom d'utilisateur), ou renouvelle celle qui existe déjà quand l'accès avait expiré (nouvelle expiration, nouveau libellé, date d'ajout conservée), puis supprime la demande. Refuser supprime la demande ; la personne peut en refaire une en se reconnectant.
- Pas de notification : le propriétaire voit les demandes en ouvrant `/admin`.
- N'importe quel compte Discord peut déposer une demande : le nombre de demandes en attente est plafonné à 50. Au-delà, une nouvelle demande n'est pas enregistrée et la réponse le dit (`queued: false`), pour que l'écran ne prétende pas qu'elle est envoyée ; `/admin` signale que la file est pleine. Le plafond ne bloque pas la mise à jour d'une demande existante.
- Le plafond se vérifie en comptant puis en insérant : deux nouveaux comptes au même instant peuvent le dépasser d'une demande, sans conséquence.
- Un compte qui a déjà accès (propriétaire ou entrée en cours de validité) ne peut pas déposer de demande : 409 `ACCESS_ALREADY_GRANTED`. Ce 409 peut arriver sans erreur, si le propriétaire accepte entre le contrôle et le dépôt : Next le traite comme « accès accordé, reconnecte-toi », pas comme une panne.
- Valeurs validées à l'entrée, parce qu'elles sont affichées dans `/admin` : `identifier` de 17 à 20 chiffres, `username` de 80 caractères au plus, sans caractère invisible ni de changement de sens d'écriture, `avatarUrl` limité à un avatar Discord (`https://cdn.discordapp.com/avatars/<id>/…` ou `/embed/avatars/…`, pas d'autre paramètre que `?size=`).
- Ajouter à la main (`POST /entries`) un compte Discord qui avait une demande en attente supprime cette demande.
- Les entrées gardent aussi `username` et `avatarUrl`, `null` pour une entrée ajoutée à la main, jusqu'à la première connexion. Next les envoie dans le corps de `POST /check` à la connexion seulement, pas aux contrôles de session ; le backend ne les enregistre que pour un invité dont l'accès est valide.

### Routes backend

Toutes sous `/internal/access`, derrière `X-Internal-Token` comme le reste.

| Route | Qui | Corps / réponse |
|---|---|---|
| `POST /check` | Auth.js, à chaque connexion et à chaque contrôle de session (toutes les 2 minutes au plus) | corps `{ type: "discord" \| "email", identifier }`, plus `username` et `avatarUrl?` à la connexion Discord → `{ allowed, owner, expiresAt }` |
| `GET /entries` | propriétaire | `[{ id, type, identifier, label, username, avatarUrl, addedAt, expiresAt, expired }]`, le plus récent d'abord |
| `POST /entries` | propriétaire | corps `{ type, identifier, label, expiresInDays: 7 \| 30 \| 90 \| null }` → 201 avec l'entrée ; 409 `ACCESS_ENTRY_EXISTS` si déjà présente |
| `DELETE /entries/:id` | propriétaire | 204 ; 404 `ACCESS_ENTRY_NOT_FOUND` |

Routes des demandes d'accès :

| Route | Qui | Corps / réponse |
|---|---|---|
| `POST /requests` | Next, à la connexion d'un compte Discord non autorisé | corps `{ identifier, username, avatarUrl? }` → `{ queued }` ; 409 `ACCESS_ALREADY_GRANTED` |
| `GET /requests` | propriétaire | `{ requests: [{ id, identifier, username, avatarUrl, requestedAt }], full }`, la plus récente d'abord ; `full` quand la file est au plafond |
| `POST /requests/:id/accept` | propriétaire | corps `{ expiresInDays: 7 \| 30 \| 90 \| null }` → 201 avec l'entrée ; 404 `ACCESS_REQUEST_NOT_FOUND` |
| `DELETE /requests/:id` | propriétaire | 204 (refus) ; 404 `ACCESS_REQUEST_NOT_FOUND` |

`POST /entries` (ajout manuel) reste en place, mais l'écran d'admin de la V1 ne s'en sert pas.

- Le contrôle passe en `POST` (et non `GET`) pour que l'e-mail voyage dans le corps et jamais dans une URL, qui finit souvent dans les logs.
- Les e-mails sont enregistrés et comparés en minuscules, sans espaces autour. Un identifiant Discord fait 17 à 20 chiffres.
- Le propriétaire est reconnu par `type: "discord"` et `OWNER_DISCORD_ID`, sans entrée dans la liste ; un e-mail égal à cet identifiant n'est pas le propriétaire.
- Routes d'admin : `X-User-Id` doit valoir exactement `discord:<OWNER_DISCORD_ID>`, sinon 403 `FORBIDDEN`. Ce header n'est fiable que parce que seul Next, qui détient le jeton interne, peut appeler le backend.
- Une entrée expirée reste dans la liste (`expired: true`) jusqu'à son retrait, pour que le propriétaire voie qui a eu accès.

## Protection du backend

- Header `X-Internal-Token` obligatoire (secret partagé entre Next et Express, variable `INTERNAL_API_TOKEN`) ; sans lui, 401.
- CORS désactivé : le navigateur n'appelle jamais le backend.
- Les routes d'admin de la liste et des demandes demandent en plus l'identité de l'appelant (transmise par Next) et vérifient que c'est le propriétaire.
- Next transmet l'identifiant de l'utilisateur connecté dans `X-User-Id` (par exemple `discord:<id>` ou `email:<adresse>`) ; le backend s'en sert comme clé de limite.
- Rate limit entrant conservé (protection de la clé Riot même en cas de fuite du secret) : 60 requêtes par minute et par utilisateur, 300 par instance.

## Variables d'environnement

| Variable | Où | Rôle |
|---|---|---|
| `BACKEND_URL` | Next | adresse du backend |
| `INTERNAL_API_TOKEN` | Next et backend | secret partagé |
| `OWNER_DISCORD_ID` | Next et backend | identifie le propriétaire |
| `AUTH_SECRET` | Next | chiffre le cookie de session d'Auth.js |
| `NEXTAUTH_URL` | Next | adresse publique de l'app, vers laquelle Discord renvoie |
| `AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET` | Next | app OAuth Discord |
| `RIOT_API_KEY` | backend | clé personnelle |
| `CONNECTION_STRING` | backend | adresse de la base MongoDB |

## Plus tard

Lien magique par e-mail pour les personnes sans Discord (recruteurs). Reporté le 2026-12-21 : sans domaine d'envoi vérifié, Resend n'envoie qu'à l'adresse du compte, et Brevo remplace une adresse Gmail par une adresse `t-sender-sib.com` qui a l'air fausse. Le jour venu il faudra un domaine (environ 10 € par an), un service d'envoi et une base pour les jetons de vérification d'Auth.js (préférence : base `auth` séparée, lue par Next). Le backend gère déjà les entrées de type `email`, on n'y touche pas.

## Décisions

- 2026-12-21 — App privée sur clé Riot personnelle, pas de clé production.
- 2026-12-21 — Auth.js avec Discord et lien magique par e-mail (Resend).
- 2026-12-21 — Liste d'accès dans MongoDB, page d'admin, expiration optionnelle.
- 2026-12-21 — Backend appelé uniquement par le serveur Next avec `X-Internal-Token`, CORS désactivé.
- 2026-12-21 — Contrôle d'accès en `POST /internal/access/check` (e-mail dans le corps, pas dans l'URL) ; admin réservé à `X-User-Id: discord:<OWNER_DISCORD_ID>` ; entrées expirées gardées et signalées.
- 2026-12-21 — Connexion par Discord seul en V1 ; le lien magique par e-mail est reporté faute de domaine d'envoi. Remplace « Discord et lien magique par e-mail (Resend) ».
- 2026-12-21 — Session de 30 jours, accès revérifié toutes les 2 minutes au plus.
- 2026-12-21 — Demandes d'accès : le propriétaire accepte ou refuse dans `/admin` d'après le nom et l'avatar Discord ; l'identifiant reste la clé et n'est jamais affiché.
- 2026-12-22 — Demandes d'accès écrites : `GET /requests` rend `{ requests, full }` ; un compte qui a déjà accès reçoit 409 ; le profil Discord d'une entrée n'est mis à jour qu'à la connexion d'un invité autorisé.

## Questions ouvertes

_Aucune pour l'instant._ Les points sur le lien magique (adaptateur, domaine d'envoi) sont dans « Plus tard ».
