# RDV Santé

Application web (PWA) de **prise de rendez-vous médicaux** avec trois profils : **patient**, **médecin** et
**administrateur**. Les patients réservent, suivent leurs rendez-vous, échangent par chat/appel, consultent un
forum et laissent des avis ou réclamations ; les médecins gèrent leurs demandes, leur stock, leurs ordonnances et
répondent aux retours ; l'administrateur modère les comptes, la vérification des médecins et l'activité.

## Stack technique

- **Next.js 16** (App Router, Cache Components) · **React 19** · **TypeScript**
- **Tailwind CSS 4** + styles du projet dans `app/globals.css`
- **MongoDB** via **Mongoose 9**
- **Socket.IO** : chat temps réel, présence, indicateurs de saisie, appels (serveur Node personnalisé `server.ts`)
- **IndexedDB** (bibliothèque `idb`) : cache local et file d'attente hors-ligne des feedbacks
- **Jitsi** (`meet.jit.si`) : appels audio/vidéo
- **Google Gemini** : analyse de photos sur le forum et assistant de stock
- **JWT** (access/refresh) + **bcrypt** + **Nodemailer/Mailtrap** : authentification et e-mails
- **Vitest** : tests unitaires et d'intégration
- **PWA** : manifest, service worker, bouton d'installation

## Architecture

```
 NAVIGATEUR                                     SERVEUR (Next.js)                 BASE
┌──────────────────────────┐   fetch /api/…   ┌──────────────────────────┐      ┌─────────┐
│ Pages (app/patient,      │ ───────────────► │ Routes API (app/api)     │ ───► │ MongoDB │
│   app/medecin, app/admin)│  en-tête         │  1. lib/auth.ts : qui ?  │      │         │
│ Composants, hooks        │  x-csrf-token    │  2. règles : a-t-il le   │ ◄─── │ models/ │
│                          │ ◄─────────────── │     droit ? (rules.ts)   │      └─────────┘
│ IndexedDB (feedbacks)    │      JSON        │  3. Mongoose (models/)   │
└──────────────────────────┘                  └──────────────────────────┘
        │                                            │
        └──────────── Socket.IO (chat, présence) ────┘
```

Principes :

1. **L'URL décide de l'espace** : `/patient/...`, `/medecin/...` ou `/admin/...`. Un `layout.tsx` par espace monte
   `RoleGuard`, qui vérifie que le profil connecté correspond (sinon « Accès réservé »).
2. **Le serveur fait foi** : les routes `/api` identifient l'utilisateur (cookie `access_token` + JWT vérifié) et
   appliquent les règles métier. L'interface ne fait que masquer des boutons.
3. **Pas d'accès direct à MongoDB depuis le navigateur** : seules les routes API importent Mongoose.
4. **Règles partagées** : `lib/feedbacks/rules.ts` et `lib/forum/rules.ts` servent à la fois dans le navigateur
   (affichage) et sur le serveur (contrôle).
5. **Hors-ligne d'abord pour les feedbacks** : écriture dans IndexedDB, puis `syncPending()` envoie au serveur
   et récupère la version du serveur (qui fait foi).
6. **Sécurité** : protection CSRF (double-submit cookie) sur les mutations, rate limiting par IP sur l'authentification,
   journal d'audit (`AuthAuditLog`), tokens de rafraîchissement révocables (blacklist).

### Structure des dossiers

```
app/
  layout.tsx · page.tsx · globals.css        cadre commun, accueil (redirection selon session), styles
  login/ · register/ · forgot-password/      authentification
  reset-password/ · verify-email/ · offline/ pages publiques
  patient/                                   espace patient (layout protégé par RoleGuard)
    page.tsx                                 liste des médecins
    rendez-vous/ · ordonnances/ · feedbacks/ · forum/ · chat/ · notifications/
  medecin/                                   espace médecin (layout protégé)
    page.tsx                                 tableau de bord (KPI)
    rendez-vous/ · ordonnances/ · medicaments/ · stock/ · profil/
    feedbacks/ · forum/ · chat/ · notifications/
  admin/                                     espace administrateur (layout protégé)
    dashboard/ · users/ · verification/ · doctor-applications/
    appointments/ · feedbacks/ · announcements/ · activity-logs/ · support/ · chat/ · notifications/
  api/                                       users · auth · csrf · doctors · doctor · doctor-verification
                                             appointments · feedbacks · chat · forum · medications
                                             prescriptions · stock · admin
components/                                  AppShell, Sidebar, RoleGuard, AuthProvider, KpiCard,
                                             GlobalSocketProvider, InstallButton, OnlineBadge… + chat/ forum/
                                             feedbacks/ stock/ prescriptions/ patient/ DoctorProfileForm/
lib/                                         logique partagée (voir ci-dessous)
models/                                      schémas Mongoose (1 fichier = 1 collection)
scripts/                                     seed.ts · start.ts · bootstrap-admin.js · api-test.mjs · schedule-test.mjs
__tests__/                                   tests Vitest (auth, chat, forum, rendez-vous, stock, temps réel…)
server.ts                                    serveur Node : Next.js + Socket.IO + arrêt propre
```

| Fichier `lib/` | Rôle |
|---|---|
| `mongodb.ts` | connexion MongoDB mise en cache |
| `auth.ts` | identifie l'utilisateur côté serveur (cookie `access_token` + JWT vérifié, blacklist) |
| `doctor-auth.ts` | `requireApprovedDoctor` / `requireAdmin` : accès strict médecin vérifié ou administrateur |
| `password.ts` | hachage bcrypt + validation de force |
| `tokens.ts` | JWT access/refresh + hachage des tokens (blacklist) |
| `mailer.ts` | envoi d'e-mails via Mailtrap (vérification, réinitialisation) |
| `cookies.ts` | lecture/écriture des cookies de session (côté serveur) |
| `session.ts` | session côté navigateur (cache en mémoire, réactive via `useSession`) |
| `auth-client.ts` | hook `useAuth` : charge l'utilisateur depuis `/api/auth/me` |
| `csrf.ts` | protection CSRF double-submit cookie |
| `rate-limit.ts` | limitation de débit en mémoire (anti brute-force) |
| `audit.ts` | journal des événements d'authentification et d'administration |
| `roles.ts` | correspondance segment d'URL ↔ rôle (`PATIENT`/`DOCTOR`/`ADMIN`) |
| `api.ts` | `fetch` avec `credentials: "include"` et en-tête CSRF |
| `appointments.ts` · `useAppointments.ts` | types, statuts et hooks de chargement des rendez-vous |
| `schedule.ts` · `useSchedule.ts` | horaires de travail hebdomadaires et créneaux |
| `chat/service.ts` | logique métier du chat (messages, reçus, appels) |
| `realtime.ts` · `realtime/presence.ts` | serveur temps réel et registre de présence |
| `forum/` | règles, service, routes, types et analyse photo IA du forum |
| `feedbacks/` | règles métier, service hors-ligne, types et hook `useFeedbacks` |
| `stock/` | types et hook `useStock` |
| `db.ts` | cache local IndexedDB |
| `dto.ts`, `http.ts`, `validation.ts` | conversion des documents, réponses d'erreur et validation (serveur) |

## Base de données (MongoDB)

Trois rôles : `PATIENT`, `DOCTOR` et `ADMIN`.

```mermaid
erDiagram
    users ||--o| doctorProfiles : "profil médecin"
    users ||--o{ appointments : "patient ou médecin"
    appointments ||--o{ feedbacks : "concerne"
    appointments ||--o{ prescriptions : "génère"
    prescriptions }o--o{ medications : "items"
    users ||--o{ stockItems : "médecin"
    medications ||--o{ stockItems : "catalogue"
    stockItems ||--o{ stockMovements : "journal"
    users ||--o{ forumPosts : "auteur"
    forumPosts ||--o{ forumComments : "commentaires"
    forumPosts ||--o{ forumReports : "signalements"
    users ||--o{ chatConversations : "participant"
    chatConversations ||--o{ chatMessages : "messages"
    users ||--o{ notifications : "destinataire"
    users ||--o{ authAuditLogs : "événements"
```

### Collections

| Collection | Contenu | Index importants |
|---|---|---|
| `users` | nom, e-mail, `passwordHash`, `role`, `isActive`, `emailVerified`, jetons de vérification/réinitialisation | `email` unique |
| `doctorProfiles` | spécialité, ville, tarif, horaires (`schedule`), `verified`, `verificationStatus`, `isModerator` | `userId` unique ; `specialty + city` |
| `doctorVerificationApplications` | demandes de vérification des médecins (soumission, décision admin) | statut, `userId` |
| `appointments` | patient, médecin, `date` (AAAA-MM-JJ), `time` (HH:MM), motif, `status`, notes | **unique** `doctorId + date + time` pour les statuts actifs : empêche la double réservation |
| `feedbacks` | `type` (REVIEW / COMPLAINT), note, sujet, contenu, réponse, `status`, `clientId` | `clientId` unique ; **un seul avis par rendez-vous** |
| `medications` | catalogue (nom, forme, dosage, catégorie, ordonnance requise, contre-indications) | recherche texte `name + genericName` |
| `prescriptions` | ordonnance liée à un rendez-vous, lignes (médicament, posologie, durée) | `patientId + issuedAt`, `appointmentId` |
| `stockItems` | stock d'un médecin par médicament, lots, dates de péremption, seuil d'alerte | `doctorId + medicationId` unique |
| `stockMovements` | journal des entrées/sorties (ajout seul, jamais modifié) | `doctorId`, `stockItemId` |
| `forumPosts`, `forumComments`, `forumReports` | forum, commentaires, signalements modérés | statut, auteur |
| `chatConversations`, `chatMessages` | conversations, messages, reçus livraison/lecture | participants, `conversationId` |
| `callSessions` | appels Jitsi (demandeur, statut, horodatage) | statut, participants |
| `notifications` | notifications par utilisateur, lu/non lu | `userId`, `read` |
| `authAuditLogs` | événements d'authentification et d'administration | `userId`, `timestamp`, `eventType` |
| `refreshTokenBlacklist` | empreintes des tokens révoqués | `tokenHash` |

Statuts en base (codes) :
- Rendez-vous : `PENDING` → `ACCEPTED` → `DONE` (ou `REFUSED`, `CANCELLED`)
- Réclamation : `OPEN` → `IN_PROGRESS` → `RESOLVED` → `CLOSED`
- Vérification médecin : `PENDING` → `APPROVED` / `REJECTED` / `NEEDS_CORRECTION` / `SUSPENDED`

Choix de modélisation :
- Date et heure en **texte** : aucun décalage de fuseau horaire.
- Noms du patient, du médecin et spécialité **copiés** dans le rendez-vous : l'historique reste stable.
- La **note moyenne** et le nombre de réservations d'un médecin sont **calculés à la volée** (agrégation), pas stockés.
- Les statuts sont stockés en codes anglais ; les libellés français sont dans `lib/appointments.ts`.
- Le stock maintient une **quantité totale** cohérente avec le journal des mouvements.

## Règles d'accès

| Action | Patient | Médecin | Administrateur |
|---|---|---|---|
| Lire les rendez-vous | les siens | ceux pris chez lui | tous |
| Créer un rendez-vous | ✅ (créneau proposé, non réservé, non passé) | ❌ | ❌ |
| Modifier un rendez-vous | date, heure, motif, annulation (tant qu'il n'est pas clôturé) | statut (`PENDING`→`ACCEPTED`/`REFUSED`, `ACCEPTED`→`DONE`) et notes | tous |
| Créer un feedback | ✅ (un avis exige une consultation terminée) | ❌ | ❌ |
| Modifier / supprimer un feedback | seulement le sien, avis ou réclamation encore ouverte | ❌ (il ne peut pas supprimer un avis négatif) | modération |
| Répondre / changer le statut d'un feedback | ❌ | ✅ pour les feedbacks qui lui sont adressés | ✅ |
| Gérer le stock, les médicaments, les ordonnances | ❌ | ✅ (médecin vérifié) | ❌ |
| Modérer le forum | signale | ✅ s'il est modérateur | ✅ |
| Gérer comptes, vérifications, annonces, audits | ❌ | ❌ | ✅ |

Un accès à la ressource d'un autre utilisateur renvoie **404** (et non 403), pour ne pas révéler son existence.
L'accès médecin exige un profil `verificationStatus === "APPROVED"` et `verified === true` (`requireApprovedDoctor`).

## API

| Route | Méthodes | Rôle |
|---|---|---|
| `/api/auth/login` | POST | connexion (e-mail / mot de passe) → cookies |
| `/api/auth/register` | POST | inscription + e-mail de vérification |
| `/api/auth/logout` | POST | déconnexion (supprime les cookies, révoque les tokens) |
| `/api/auth/me` | GET | l'utilisateur connecté |
| `/api/auth/refresh` | POST | rafraîchit le token d'accès |
| `/api/auth/forgot-password` | POST | envoie un lien de réinitialisation |
| `/api/auth/reset-password` | POST | réinitialise le mot de passe |
| `/api/auth/verify-email` | POST | vérifie l'adresse e-mail |
| `/api/csrf/token` | GET | émet un token CSRF (cookie httpOnly) |
| `/api/doctors` · `/api/doctors/[id]` | GET | médecins vérifiés, note moyenne, réservations, détail |
| `/api/appointments` | GET, POST | liste (filtrée par profil), création |
| `/api/appointments/[id]` | PATCH | modification selon le rôle |
| `/api/doctor/profile` · `/api/doctor/schedule` | GET, PUT | profil et horaires du médecin connecté |
| `/api/doctor-verification/me` | GET, POST | soumission / état de la demande de vérification |
| `/api/feedbacks` | GET | feedbacks du profil connecté |
| `/api/feedbacks/[id]` | GET, PUT, DELETE | lecture, **création/mise à jour idempotente** (`clientId`), suppression |
| `/api/medications` · `/api/medications/[id]` | GET, POST, PUT | catalogue de médicaments |
| `/api/prescriptions` · `/api/prescriptions/[id]` | GET, POST, PATCH | ordonnances liées aux rendez-vous |
| `/api/stock` · `/api/stock/[id]` | GET, POST, PUT | stock du médecin |
| `/api/stock/[id]/movements` | GET, POST | journal des entrées/sorties |
| `/api/stock/assistant` | POST | assistant conversationnel de stock |
| `/api/forum/questions` · `/[id]` | GET, POST | questions du forum |
| `/api/forum/replies` · `/[id]` | POST, DELETE | réponses |
| `/api/forum/analyze-photo` | POST | analyse Gemini d'une photo |
| `/api/chat/conversations` · `/[id]` | GET, POST | conversations et détail |
| `/api/chat/conversations/[id]/messages` | GET, POST | messages et envoi idempotent |
| `/api/chat/conversations/[id]/call` | POST, PATCH | démarrer, accepter, refuser ou terminer un appel |
| `/api/chat/conversations/[id]/read` · `/stream` | POST · GET | accusés de lecture, flux temps réel |
| `/api/chat/calls/pending` | GET | restaurer un appel entrant encore valide |
| `/api/chat/notifications` · `/[id]` · `/read-all` | GET, PATCH, POST | notifications du profil |
| `/api/admin/users` · `/[id]` | GET, PATCH | gestion des comptes |
| `/api/admin/doctors` · `/doctor-applications` | GET, PATCH | vérification des médecins |
| `/api/admin/appointments` · `/feedbacks` | GET, PATCH | supervision |
| `/api/admin/dashboard` · `/activity-logs` · `/announcements` | GET, POST | tableau de bord, audits, annonces |

## Chat, présence et appels

Le chat utilise Socket.IO et le serveur Node personnalisé (`server.ts`). L'identité du socket est vérifiée à partir
du cookie HttpOnly `access_token` ; les conversations, reçus de livraison/lecture, indicateurs de saisie et
notifications restent autorisés côté serveur. La présence est suivie par utilisateur et par socket, mais son registre
est en mémoire dans un seul processus.

Lancer la version de production avec `npm run start` (`scripts/start.ts` force `NODE_ENV=production` puis charge
`server.ts`) : l'hébergement doit garder le serveur Node actif et prendre en charge les connexions WebSocket. Un
déploiement serverless ne convient pas. Plusieurs instances nécessitent un adaptateur Socket.IO et un registre de
présence partagés (par exemple Redis) ; ils ne sont pas configurés dans ce projet.

Les appels utilisent l'API d'intégration Jitsi sur `meet.jit.si`. Le nom de salle aléatoire n'est communiqué qu'aux
participants autorisés par l'application, mais le serveur public Jitsi n'applique pas cette autorisation et ne doit
pas être considéré comme un contrôle d'accès pour des consultations contenant des données médicales. Avant un usage
de production, déployer Jitsi/JaaS avec authentification des participants et configurer son domaine. Le transport
média/ICE est géré par Jitsi ; aucun serveur TURN propre à l'application n'est configuré.

## Forum et intelligence artificielle

Le forum permet aux patients de publier des questions (avec photo) et aux médecins modérateurs de répondre et de
modérer les signalements. Lorsqu'une photo est jointe, `lib/forum/ai.ts` l'analyse via l'API **Google Gemini**
(clé `GEMINI_API_KEY`, jamais exposée au navigateur). Sans clé ou en cas d'indisponibilité, un repli contextuel
est généré. L'assistant de stock (`/api/stock/assistant`) répond en langage naturel à partir du stock réel du médecin.

## Mode hors-ligne des feedbacks

1. Création, modification ou suppression : écrites d'abord dans **IndexedDB**, marquées `pending`.
2. `syncPending()` (au chargement, au retour du réseau, après chaque écriture) : envoie les suppressions, envoie les
   créations et modifications (`PUT`), puis **récupère** les feedbacks du serveur.
3. Le serveur fait foi : une modification refusée par ses règles est remplacée par sa version.

Les rendez-vous, eux, nécessitent une connexion.

## Installation

Prérequis : Node.js 20.6 ou plus, et une base MongoDB (Atlas ou locale).

```bash
npm install
cp .env.example .env.local # puis renseigner MONGODB_URI, les secrets JWT et Mailtrap
```

`.env.local` :

```
MONGODB_URI=mongodb+srv://user:motdepasse@cluster0.xxxxx.mongodb.net/rdv_sante?retryWrites=true&w=majority
# ou en local : mongodb://127.0.0.1:27017/rdv_sante

# Authentification (JWT)
JWT_ACCESS_SECRET=...
JWT_REFRESH_SECRET=...
JWT_ACCESS_EXPIRES=15m
JWT_REFRESH_EXPIRES=7d

# Mailtrap (vérification d'e-mail / réinitialisation)
MAILTRAP_HOST=smtp.mailtrap.io
MAILTRAP_PORT=587
MAILTRAP_USER=...
MAILTRAP_PASS=
MAILTRAP_FROM=RDV Santé <noreply@rdv-sante.local>

# Application
APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000   # origine CORS Socket.IO
NEXT_PUBLIC_JITSI_DOMAIN=meet.jit.si        # domaine Jitsi du fournisseur

# Anti-spoofing : proxys de confiance (CIDR/IP), sinon les en-têtes forwarded sont ignorés
# TRUSTED_PROXY_IPS=10.0.0.1,192.168.1.0/24

# Forum : analyse des photos par l'IA (Google Gemini, clé gratuite sur https://aistudio.google.com/apikey)
GEMINI_API_KEY=...
# GEMINI_MODEL=gemini-flash-latest   (facultatif)
```

Charger les données de démonstration (développement/test uniquement; les données existantes ne sont pas supprimées) :

```bash
SEED_CONFIRM=demo npm run seed
# Windows PowerShell: $env:SEED_CONFIRM="demo"; npm run seed
```

Appliquer les migrations MongoDB ou consulter leur historique :

```bash
npm run migrate status
npm run migrate up
npm run migrate down
```

Les migrations sont forward/backward-guarded; `down` est explicite et refuse tout rollback automatique destructif.

Identifiants de démo (mot de passe `Password123!`) :
- Patients : `sarra@demo.tn`, `ahmed@demo.tn`
- Médecins : `amel@demo.tn`, `yassine@demo.tn`, `mariem@demo.tn`
- Administrateur : `admin@demo.tn`

Créer un administrateur sans passer par le seed (base vide) :

```bash
# ADMIN_EMAIL, ADMIN_PASSWORD (12+ caractères), ADMIN_NAME (optionnel)
npm run bootstrap:admin
```

Lancer : `npm run dev` puis ouvrir http://localhost:3000.

### Scripts `package.json`

```json
"dev": "tsx --env-file=.env.local server.ts",
"build": "next build",
"start": "tsx scripts/start.ts",
"lint": "eslint",
"seed": "tsx --env-file=.env.local scripts/seed.ts",
"bootstrap:admin": "node --env-file=.env.local scripts/bootstrap-admin.js",
"test": "vitest run",
"test:api": "node scripts/api-test.mjs"
```

Tests : `npm test` (Vitest, base en mémoire via `mongodb-memory-server` et `fake-indexeddb`), `npm run test:api`
(vérifications des routes API, variable `BASE_URL` si le port n'est pas 3000).

## Notes

- Les règles métier (feedbacks, forum) sont appliquées côté serveur : le serveur fait foi, l'interface ne fait que
  masquer les boutons.
- Les statuts sont stockés en codes (`PENDING`, `DONE`…) ; les libellés français sont dans `lib/appointments.ts`.
- Les transactions MongoDB (utiles pour le stock) exigent un replica set : inclus dans Atlas.
- Les scripts `run.bat` / `run.ps1` (Windows) créent un `.env.local` de démarrage et lancent le projet.

## Production modernization

- Copy `.env.example` to the deployment secret provider. Never commit secret values.
- Production startup validates `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `APP_URL`.
- `/api/health` is the liveness/readiness signal and returns `503` until MongoDB is connected.
- The custom `server.ts` process is required for Socket.IO. Use a persistent WebSocket-capable host.
- Set `ALLOWED_SOCKET_ORIGINS` and `TRUSTED_PROXY_IPS` explicitly. Horizontal scaling requires a shared
  Socket.IO adapter and shared presence store; sticky routing alone is not sufficient.
- The forum server store is authoritative. Offline drafts use the `If-Unmodified-Since`/`409` conflict response;
  the response preserves both server and local versions for explicit resolution.
- Medication and stock deletion is archival: prescriptions, medication references, and stock movements remain
  available.
- `Dockerfile` packages the custom server. `infra/container-app.bicep` is a reviewable Azure Container Apps
  candidate; it does not provision resources.
- `.github/workflows/modernization-ci.yml` performs lint, tests, build, audit, and container-build validation.
  Staging production/rollout secrets and approvals must be configured externally.
- `npm run test:browser` runs the Playwright authenticated role-flow suite; use dedicated synthetic identities.