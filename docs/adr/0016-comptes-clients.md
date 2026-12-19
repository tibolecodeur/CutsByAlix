# ADR 0016 — Comptes clients (connexion par code e-mail)

- **Date** : 2026-12-17
- **Statut** : accepté (remplace la règle « client sans compte » de l'ADR 0002)

## Contexte

Alix veut que ses clients gardent une trace de leurs rendez-vous, et avoir lui-même une fiche
et l'historique de chaque client. Jusqu'ici, le client réservait sans compte : son seul accès à
un RDV était le lien d'annulation (ADR 0015), et rien ne reliait deux RDV d'une même personne.
Contraintes : 0 € hors nom de domaine, 90 % de mobile, RGPD (minimisation, durée de
conservation, droit à l'effacement), un seul compte admin dont la sécurité ne doit pas baisser.

## Décision

Décisions de Thibault du 2026-12-17 :

- **Compte obligatoire** pour réserver. Regarder les créneaux reste possible sans compte.
- Connexion **sans mot de passe** : le client saisit son e-mail, reçoit un **code à 6 chiffres**
  (Supabase Auth, OTP, valable 10 min) et le saisit. La première fois, il remplit son profil :
  prénom, nom, téléphone facultatif. L'e-mail du compte est celui de la réservation.
- Alix voit une **fiche + historique** par client (RDV passés, à venir, annulés), sans aucune
  donnée nouvelle demandée au client.
- Écrans (consigne C, 2026-12-19) : onglet « Clients » de l'admin, liste avec recherche (jamais
  dans l'URL, sans coordonnées), fiche avec coordonnées et historique. Le détail d'un RDV mène à
  la fiche : `admin_get_booking` renvoie aussi `customer_id`, et `admin_get_customer` lit la
  fiche d'un seul client, pour ne pas charger toute la liste (migration
  `…_admin_client_du_rdv.sql`).
- **Conservation** : un compte est supprimé (profil et historique) **2 ans** après la fin de
  son dernier RDV ; un compte jamais complété, après **7 jours** ; à tout moment par le client
  (« Supprimer mon compte », refusé tant qu'un RDV confirmé est à venir). Les RDV sans compte
  (antérieurs) gardent la purge à 8 mois (ADR 0013). Valeurs dans `private.settings()`.

Mise en œuvre (migration `20261217120000_comptes_clients.sql`) :

- `public.customers` (RLS, aucun droit direct, policy restrictive « tout refuser ») et
  `bookings.customer_id`. Tout passe par des fonctions `security definer` dont l'identité est
  `auth.uid()` : `get_my_profile`, `save_my_profile`, `create_my_booking`, `list_my_bookings`,
  `cancel_my_booking`, `delete_my_account` (authenticated seulement). La logique de
  réservation reste unique : `create_my_booking` appelle `private.create_booking_at`, plus une
  limite de 2 RDV futurs par compte. `create_booking` (anonyme) n'est plus exécutable.
- **L'admin doit être connecté par mot de passe** : `private.is_admin()` exige, en plus de la
  ligne dans `admins`, `{"method": "password"}` dans le claim `amr` du jeton. Une session
  ouverte par code e-mail n'est jamais admin, et le compte admin ne sert pas de compte client.
  **Limite** : qui contrôle la boîte mail d'Alix peut changer le mot de passe (code puis
  nouveau mot de passe, ou « mot de passe oublié », comme avant) puis se connecter. Seule une
  double authentification de l'admin (TOTP, niveau `aal2` exigé par `is_admin`) l'empêcherait :
  **reportée** (décision du 2026-12-17), consigne à part après le lancement des comptes.
- Supabase Auth : `enable_signup = true` ET `enable_confirmations = true` (sans confirmation,
  une inscription par mot de passe, possible par l'API, recevrait une adresse « confirmée »
  sans preuve et pourrait réserver au nom d'un autre). Un code au plus par minute et par
  adresse. Modèle d'e-mail en français, sans lien (`supabase/templates/code-connexion.html`).

## Alternatives étudiées

- **Compte facultatif** : parcours plus court, mais pas de donnée fiable pour Alix ; refusé par
  Thibault.
- **E-mail + mot de passe** : « mot de passe oublié » à gérer, plus de friction sur téléphone.
- **Lien magique** (lien de connexion par e-mail) : sur iPhone, le lien s'ouvre souvent dans
  un autre navigateur que celui où le client réservait ; le code se tape dans la même page.
- **Connexion Google / Apple** : données envoyées à un tiers, compte développeur Apple payant.
- **SMS** : payant, exclu (décision du 2026-12-17).

## Conséquences

- **Bloquant pour la mise en ligne : captcha sur la demande de code.** La demande de code est
  publique ; le quota d'e-mails de Supabase Auth est global au projet. Un robot qui demande des
  codes pour des adresses inventées épuise ce quota (plus aucun client ne reçoit son code, donc
  plus aucune réservation) et envoie des e-mails à des inconnus depuis notre domaine. Parade
  prévue : Cloudflare Turnstile (gratuit) branché sur Supabase Auth (`[auth.captcha]`) et sur
  le formulaire. **Décidé le 2026-12-17 : Turnstile, oui** (consignes B et D ; script de
  Cloudflare autorisé dans la CSP, mention dans la politique de confidentialité). Le script
  n'est CHARGÉ que sur les écrans de connexion, mais l'autorisation de la CSP vaut pour tout le
  site, admin compris (application d'une seule page : la CSP du premier document reste active).
  Pas de SRI possible (script non versionné par Cloudflare).
- Le téléphone du profil n'étant pas vérifié, le message « limite atteinte » reste neutre : il
  ne doit pas révéler qu'un numéro (peut-être celui d'un autre) a déjà des rendez-vous.
- Risques acceptés (revue sécurité du 2026-12-17) : le téléphone du profil n'est pas vérifié
  (un client peut saisir celui d'un tiers ; Alix le voit sur la fiche) ; plusieurs adresses
  e-mail contournent la limite par compte (bornée par le plafond global, ADR 0014) ; code à
  6 chiffres sans verrouillage après échecs (10 min de validité, 30 essais par IP et 5 min).
- Le front doit toujours demander le code avec `shouldCreateUser: true` et afficher le même
  message pour une adresse connue ou inconnue (pas d'énumération des comptes).
- Trois clients Supabase séparés côté front : public sans session (vitrine, créneaux, lien
  d'annulation, réservés à `anon`), compte client (session, `*_my_*`), admin. Ne jamais ouvrir
  les fonctions publiques à `authenticated` pour « réparer » un appel.
- Un compte admin créé à la main doit être ajouté à `public.admins` aussitôt : un compte sans
  profil ni ligne `admins` est purgé au bout de 7 jours.
- La configuration Auth de `supabase/config.toml` est locale : tout est à reproduire dans le
  dashboard du projet distant (inscriptions, confirmations, code, fréquence, modèles, SMTP,
  `site_url`, captcha) : checklist dans `docs/DEPLOIEMENT.md` (consigne D).
- **Bloquant pour la mise en ligne** : un nom de domaine et un service d'envoi (Resend ou
  Brevo) branché en SMTP sur Supabase Auth. Le SMTP intégré de Supabase n'envoie qu'aux
  membres de l'équipe du projet. En local, les e-mails arrivent dans Mailpit.
- Ordre de déploiement : migration ET nouveau front ensemble (le front actuel appelle
  `create_booking`, qui devient inexécutable).
- Les données clients durent plus longtemps (2 ans au lieu de 8 mois) : politique de
  confidentialité et conditions à mettre à jour avant la mise en ligne.
- Coût d'envoi : chaque demande de code envoie un e-mail. Limites de Supabase Auth (par
  adresse et par IP) ; Turnstile reste possible si des robots en abusent.
- Le lien d'annulation (ADR 0015) reste valable, en plus de l'annulation depuis le compte.
- Toute nouvelle fonction ouverte à `authenticated` doit vérifier `private.is_admin()` ou
  `auth.uid()` : « connecté » ne veut plus dire « admin ».
