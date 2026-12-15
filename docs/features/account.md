# Compte utilisateur & « Mes voyages »

[← Sommaire](../README.md)

Compte **facultatif** : on peut toujours créer et partager un voyage sans se connecter. Une fois connecté, l'accueil liste les voyages de l'utilisateur.

## Principe : le navigateur ne voit jamais la base

Toute l'authentification passe par nos propres routes. Le navigateur n'appelle jamais le fournisseur de base de données, ne reçoit ni son URL ni sa clé, et ne voit aucun cookie ou e-mail à son nom :

- `src/config/supabase.ts` importe `server-only` et ne fait plus partie du barrel `@/src/config` : un composant client qui l'importe casse le build. `src/__tests__/auth.test.ts` vérifie aussi qu'aucun fichier `"use client"` n'importe `@supabase/*`, `config/supabase` ou `lib/supabase`, et qu'aucun code ne lit `NEXT_PUBLIC_SUPABASE_*` hors de cette config.
- Variables serveur : `SUPABASE_URL`, `SUPABASE_ANON_KEY` (repli sur les anciennes `NEXT_PUBLIC_SUPABASE_*`, lues seulement côté serveur), `SUPABASE_SERVICE_ROLE_KEY`.
- Session : cookie `be-session` (`authConfig.sessionCookie`, découpé en `be-session.0`, `.1`… si besoin), `httpOnly`, `SameSite=Lax`, `Secure` en production. Sa durée suit la case **« Rester connecté sur cet appareil pendant 30 jours »** : cochée, 30 jours ; décochée, le cookie disparaît à la fermeture du navigateur. Le choix est gardé dans le cookie `be-remember` (`0` = ne pas garder). `@supabase/ssr` impose 400 jours à ses cookies : `sessionCookieWrite` (`lib/supabase/session.ts`) réécrit la durée à chaque écriture, dans les routes comme dans `src/proxy.ts`.
- E-mails : envoyés par Brevo depuis `EMAIL_FROM` (`BundleEvent <noreply@bundleevent.me>`), gabarits maison (`utils/auth-email.ts` : `signup`, `exists`, `reset`, logo chargé depuis `siteConfig.emailLogoUrl`, l'adresse publique du site), liens vers notre domaine. Sans `BREVO_API_KEY` hors production, le lien est écrit dans la console du serveur.
- Erreurs : les routes renvoient des codes neutres (`invalid_email`, `invalid_credentials`, `too_many`, `failed`…) ; le détail ne part que dans les logs serveur. Elles vérifient toutes l'origine (`sameOrigin`, 403 sinon).
- Les adresses des pages qui portent un jeton (`/inscription/finaliser`, `/connexion/nouveau-mot-de-passe`) ont la politique de référent `same-origin` : le jeton ne part vers aucun autre site, mais nos formulaires gardent leur en-tête `Origin`. `utils/redact.ts` masque `jeton` et `email` dans les adresses envoyées aux statistiques.

## Inscription (e-mail, puis pseudo et mot de passe)

1. Header → **« Se connecter »** (`layout/AccountMenu.tsx`) ouvre `auth/AuthModal.tsx` (un `Sheet`) sur la connexion ; le lien **« Créer un compte »** passe à l'inscription. La page `/connexion` contient les mêmes formulaires (`?mode=inscription` ou `?mode=oubli` pour ouvrir le bon).
2. L'utilisateur donne son e-mail → `POST /api/auth/signup` (`{ email }`, 1 Ko max ; 5 / 10 min par IP, 3 / h par adresse, 1000 / jour sur le site, `authConfig`).
3. La route appelle `auth.admin.generateLink({ type: "magiclink" })` avec la clé service-role (aucun e-mail envoyé par le fournisseur ; le compte est créé s'il n'existe pas), puis :
   - compte **sans mot de passe** (nouveau, ou créé avec l'ancienne connexion par lien) → e-mail `signup` « Finaliser mon inscription » vers `/inscription/finaliser?jeton=…&email=…` ;
   - compte **avec mot de passe** (`app_metadata.password_set`) → e-mail `exists` « Tu as déjà un compte » avec un lien vers `/connexion`.
   La réponse est la même dans les deux cas (`{ ok: true }`) : on ne révèle pas si une adresse a un compte.
4. `/inscription/finaliser` (`noindex`) affiche l'e-mail (lecture seule), le **pseudo**, le **mot de passe** avec ses critères, la confirmation et « Rester connecté ». Le lien n'est consommé qu'à l'envoi du formulaire : les antivirus qui ouvrent les liens ne le grillent pas.
5. `POST /api/auth/signup/complete` (`{ jeton, email, pseudo, password, remember }`) vérifie pseudo et mot de passe **avant** de consommer le lien, puis `verifyOtp({ type: "email", token_hash })` (session posée), revérifie le mot de passe avec l'e-mail confirmé, et enregistre mot de passe, `user_metadata.pseudo` et `app_metadata.password_set` (`auth.admin.updateUserById`). L'utilisateur arrive connecté sur `/#mes-voyages`.
6. L'adresse de domicile n'est **pas** demandée à l'inscription : elle se renseigne dans « Mon compte ».

Lien expiré, déjà utilisé ou incomplet → la page affiche « Ce lien ne marche plus » avec « Recevoir un nouveau lien ». L'ancienne page `/connexion/confirmer` redirige vers l'inscription.

## Connexion (e-mail + mot de passe)

- Formulaire : e-mail, mot de passe (bouton afficher / masquer), « Mot de passe oublié ? », case **« Rester connecté sur cet appareil pendant 30 jours »** (cochée par défaut).
- `POST /api/auth/login` (`{ email, password, remember }`) → `signInWithPassword` sur le client de session. Réponse identique pour une adresse inconnue ou un mauvais mot de passe : 401 `invalid_credentials` « E-mail ou mot de passe incorrect. ». Limites : 10 essais / 10 min par IP, 5 / 15 min par adresse (`signInPerIp`, `signInPerEmail`).
- Dans la fenêtre, la connexion se fait sans quitter la page : `refreshSession()` (`hooks/useCurrentUser.ts`) recharge la session, puis la fenêtre se ferme.
- Un compte créé avec l'ancienne connexion par lien n'a pas de mot de passe : il passe par « Mot de passe oublié » ou par une nouvelle inscription.

## Connexion et inscription avec Google

« Continuer avec Google » (`auth/GoogleSignIn.tsx`) est en haut de la connexion et de l'inscription, dans la fenêtre comme sur `/connexion`. Le bouton n'apparaît que si `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` sont renseignées (`google: true` dans `GET /api/auth/session`).

1. Le bouton est un formulaire vers `POST /api/auth/google`. La route pose le cookie `be-google` (`__Host-be-google` en production, 10 minutes, `httpOnly` : `state`, `nonce`, vérificateur PKCE, « Rester connecté », page de retour) et envoie chez Google.
2. Google revient sur `GET /api/auth/google/callback`. La route supprime le cookie, compare `state`, échange le code côté serveur (`lib/google-oauth.ts`), puis ouvre la session avec `signInWithIdToken`. Le navigateur ne passe jamais par le fournisseur de base de données, et Google affiche notre domaine.
3. Compte avec pseudo → retour à la page de départ (par exemple le voyage en cours sur Réserver), ou `/#mes-voyages`. Compte sans pseudo → `/inscription/pseudo?suite=…` : **un seul champ, le pseudo**, prérempli avec le prénom donné par Google (`suggestPseudo`). Il est enregistré par `PATCH /api/me/profile`. Si on quitte cette page, le compte existe et la question revient à la prochaine connexion Google.

- **Pas de mot de passe demandé.** On peut en ajouter un dans « Mon compte » pour se connecter aussi par e-mail.
- **Même adresse = même compte** : Supabase rattache l'identité Google au compte qui a déjà cette adresse confirmée. Pseudo, mot de passe et voyages sont gardés.
- `safeReturnPath` (`utils/auth.ts`) n'accepte qu'un chemin de notre site, hors `/api`, `/connexion` et `/inscription`.
- Annulation chez Google → retour à la page de départ, ou `/connexion`, sans message. Autre échec → `/connexion?erreur=google`, avec un message neutre ; le détail va dans les logs.

Réglages à faire une fois : [Variables d'environnement](../getting-started/environment.md#connexion-avec-google).

## Mot de passe

- Critères (`utils/password.ts`, mêmes règles dans le navigateur et sur le serveur) : 10 caractères minimum (72 octets au plus, limite du hachage), une minuscule, une majuscule, un chiffre, un caractère spécial, ni le pseudo ni le début de l'e-mail, pas un mot de passe trop courant (petite liste : `azerty`, `motdepasse`, `123456`… avec ou sans chiffres autour). Le formulaire affiche chaque critère et une jauge en 4 niveaux (`auth/fields.tsx`, `PasswordField`).
- Le mot de passe est haché par le fournisseur d'authentification : ni nous ni la base ne le lisent.
- Changer un mot de passe par l'API admin (`auth.admin.updateUserById`) révoque toutes les sessions du compte, y compris celle que le lien vient d'ouvrir. Les trois routes qui enregistrent un mot de passe (`signup/complete`, `password/reset`, `me/password`) reconnectent donc l'utilisateur juste après avec `signInWithPassword`, ce qui pose une session neuve. Sans ça, on arrivait sur l'accueil déconnecté.
- **Oublié** : `POST /api/auth/password/forgot` (`{ email }`) → `generateLink({ type: "recovery" })` → e-mail `reset` vers `/connexion/nouveau-mot-de-passe?jeton=…`. Réponse `{ ok: true }` même si l'adresse n'a pas de compte ; le lien et l'e-mail sont faits après la réponse (`after()`). `POST /api/auth/password/reset` (`{ jeton, password, remember }`) vérifie le mot de passe, `verifyOtp({ type: "recovery" })`, enregistre le nouveau mot de passe et connecte. Un nouveau mot de passe identique à l'actuel est refusé (issue #276) : la route le détecte par une connexion jetable avec ce mot de passe (`passwordMatches`, `lib/supabase/password-check.ts`), ou par le code `same_password` de Supabase, ferme la session et répond `same_password_link` : « C'est déjà ton mot de passe actuel : connecte-toi avec lui, ou demande un nouveau lien pour en choisir un autre. » (le lien est déjà consommé à ce stade, car on ne connaît le compte qu'après `verifyOtp`).
- **Changer** depuis « Mon compte » : `POST /api/me/password` (`{ current, password }`). Le mot de passe actuel est vérifié par une connexion jetable (client sans session gardée, aussitôt fermée) ; un compte sans mot de passe en choisit un sans donner l'ancien. Un nouveau mot de passe identique à l'actuel est refusé (issue #276) : dans le formulaire avant l'envoi, puis par la route (400 `same_password`, `isSamePassword` dans `utils/password.ts`) : « Ton nouveau mot de passe doit être différent de ton mot de passe actuel. »

## Mon compte (`/compte`)

`auth/AccountView.tsx` : **Profil** (e-mail en lecture seule, pseudo modifiable → `PATCH /api/me/profile`, `{ pseudo }`), **Adresse de domicile** (bouton « Ajouter mon adresse » / « Modifier » → `HomeAddressModal`), **Mot de passe**, puis « Voir mes voyages » et « Me déconnecter ». Déconnecté, la page propose de se connecter.

Connecté, le header affiche l'initiale et le pseudo (à défaut l'e-mail ; initiale seule sur mobile). Menu : « Mon compte », « Mes voyages », « Me déconnecter » (`POST /api/auth/logout`, origine vérifiée, efface aussi `be-remember`). `src/proxy.ts` rafraîchit la session à chaque requête si le cookie `be-session` est présent.

Pseudo : 3 à 24 caractères, lettres, chiffres, espace, point, tiret ou tiret bas, commence par une lettre ou un chiffre (`normalizePseudo`, `utils/auth.ts`), rangé dans `user_metadata.pseudo`.

Côté serveur, `getCurrentUser()` renvoie `{ id, email, pseudo, home, hasPassword, isAdmin } | null` (`isAdmin` : voir [Administration](./admin.md)). Côté client, `hooks/useCurrentUser.ts` lit `GET /api/auth/session` une fois pour toute la page (`useSession()` : `undefined` pendant le chargement, `{ available, user }` ensuite) ; `refreshSession()`, `setSessionPseudo()` et `setSessionHome()` la mettent à jour sans recharger. Chaque lecture de la session aligne aussi l'identité PostHog (`identifyUser(user.id)` ou `resetUser()`, voir [Analytics](./analytics.md#identification-des-utilisateurs)). Si l'auth n'est pas configurée, `available` vaut `false` et le bouton de connexion est masqué.

Partager un voyage en étant connecté : la fenêtre « Partager mon voyage » préremplit l'e-mail du compte.

## Rattachement des voyages

Un voyage apparaît dans le compte s'il a été créé en étant connecté (`POST /api/bundles` renseigne `user_id`) ou enregistré avec la même adresse e-mail (colonne `email`, modale de partage : seule la première adresse est gardée). `GET /api/me/bundles` fait deux requêtes (`user_id`, puis `email`), les fusionne sans doublon (`utils/account.ts`), trie par `updated_at` et garde les 100 derniers.

> L'e-mail de la modale de partage n'est pas vérifié : un tiers peut faire apparaître un voyage dans le compte d'une autre adresse. Aucune donnée de la victime n'est exposée.

## Adresse de domicile (#56)

- **Mon compte** → section « Adresse de domicile » → « Ajouter mon adresse » / « Modifier » ouvre `HomeAddressModal` : recherche d'adresse (`searchLocation`, dès 3 caractères), choix dans la liste, **« Enregistrer cette adresse »**, et **« Supprimer mon adresse »** si une adresse existe.
- `PUT /api/me/home` (`{ label, address, coords }`, 1 Ko max, validé par `parseHomeAddress`, `utils/home-address.ts`) et `DELETE /api/me/home` : origine vérifiée, session requise, 10 modifications / 10 min par compte (`authConfig.homeUpdatesPerUser`). L'adresse est rangée dans les métadonnées du compte (`user_metadata.home`) par `auth.admin.updateUserById` avec la clé service-role : **pas de nouvelle table ni de migration**.
- `getCurrentUser()` renvoie aussi `home`, et `GET /api/auth/session` l'expose à son propriétaire : `{ user: { email, home } }`. Après un enregistrement, `setSessionHome` met à jour la session en mémoire sans recharger la page.
- Accueil : si l'utilisateur n'a pas encore touché au champ départ, l'adresse remplit le départ dès que la session est chargée, y compris à la place d'une position remplie automatiquement par la géolocalisation. Une option **« Domicile »** apparaît aussi sous « Utiliser ma position » dans les suggestions du départ.

## Ajouter un voyage à son compte (#54)

Un voyage créé sans être connecté, ou ouvert depuis un lien, n'est lié à aucun compte. Sur **Réserver**, sous la progression, un encart `components/trip/SaveToAccount.tsx` propose de le garder :

- **Déconnecté** : « Garde ce voyage dans ton compte » + **« Me connecter »**. Le voyage est mémorisé dans le navigateur (`localStorage` `be-pending-save`, `utils/pending-save.ts`), puis `AuthModal` s'ouvre. Connexion dans la fenêtre : l'encart l'ajoute au compte dès que la session arrive. Inscription par e-mail : au retour sur l'accueil connecté, `useMyBundles` l'ajoute avant de charger la liste.
- **Connecté, voyage sans compte** : **« Ajouter à mes voyages »** → `POST /api/me/bundles/{uuid}`.
- **Déjà dans le compte** (par `user_id` ou par l'e-mail du compte) : « Dans tes voyages » + lien « Voir mes voyages ».
- **Voyage d'un autre compte** : rien n'est affiché. Le lien reste lisible par tous, comme avant.

`GET /api/me/bundles/{uuid}` renvoie `{ saved, claimable }` (`accountBundleStatus`, `utils/account-bundle.ts`). `POST` (origine vérifiée, 30 ajouts / 10 min par compte, `bundlesConfig.claimPerUser`) écrit `user_id` **seulement si le voyage n'a pas encore de compte** (`update … is user_id null`) : un compte ne peut jamais prendre le voyage d'un autre (409 `owned`). Rejouer la demande sur son propre voyage renvoie 200.

Contrôle d'accès : `GET /api/me/bundles` ne lit que les voyages dont `user_id` est l'utilisateur de la session (ou dont l'e-mail est le sien) ; un autre compte ne les voit jamais dans sa liste. Le voyage reste ouvert à toute personne qui a son lien, c'est le principe du partage.

## Liste « Mes voyages »

`components/MyBundles.tsx` (hook `useMyBundles`), rendue dans `HomeView` après le hero, seulement si connecté (ancre `#mes-voyages`). Chaque carte mène à `/{uuid}/reserver`.

**Statut de réservation** (issue #277) : en bas de chaque carte, « Réservé » (`IconCheck`, `ok`) quand tous les éléments du voyage sont marqués « J'ai réservé » sur Réserver, « À finaliser » (`IconClock`, `ink`) quand une partie seulement l'est, rien quand aucun ne l'est. Calculé côté client depuis le snapshot déjà renvoyé par `GET /api/me/bundles` (`bundleBookingStatus`, `utils/account.ts`, testé) : les éléments à réserver sont l'aller (`outboundOption`), l'hôtel (`selectedHotel`) et le retour (`returnOption` d'un aller-retour), comme sur Réserver ; un `booked` resté sur un élément retiré est ignoré. Aucun nouveau champ stocké, aucune migration. Le lien de la carte est décrit par le statut (`aria-describedby`).

## Mise en place

- Exécuter `supabase/migrations/001_bundles_user_id.sql`.
- Sur Vercel : `SUPABASE_URL` et `SUPABASE_ANON_KEY` (mêmes valeurs que les anciennes `NEXT_PUBLIC_SUPABASE_*`), puis supprimer `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `NEXT_PUBLIC_SUPABASE_URL` peut être retirée une fois `SUPABASE_URL` posée. `BREVO_API_KEY` et `EMAIL_FROM` sont requis en production.
- Aucun gabarit d'e-mail ni « Redirect URL » à configurer dans le dashboard : il n'envoie plus rien lui-même.
- Dans le dashboard, **Authentication → Providers → Email** doit rester activé (connexion par mot de passe). Garder une longueur minimale de mot de passe ≤ 10 : nos critères sont plus stricts et vérifiés par nos routes.
