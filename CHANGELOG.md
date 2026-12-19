# Journal des modifications

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).
Ce projet suit le [versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- Admin : onglet « Clients ». Alix voit la liste de ses clients (nombre de rendez-vous
  honorés, dernier passage), cherche un client par nom, e-mail ou téléphone (« 06… » ou
  « +33 6… »), et ouvre sa fiche :
  coordonnées (appeler, SMS, e-mail), client depuis le…, rendez-vous à venir et historique
  complet. Depuis un rendez-vous, « Voir la fiche client » mène à la fiche.
- Comptes clients (ADR 0016, demande d'Alix) : réserver demande désormais un compte, ouvert
  sans mot de passe par un code à 6 chiffres reçu par e-mail. Le client donne une seule fois
  son prénom, son nom et, s'il veut, son téléphone. Nouvelle page « Mon compte » : rendez-vous
  à venir (annuler, ajouter à l'agenda), historique, informations modifiables, déconnexion et
  suppression du compte. Un captcha (Cloudflare Turnstile) protège l'envoi des codes. Côté
  base : les rendez-vous sont liés au compte, la réservation sans compte est fermée, un compte
  est supprimé 2 ans après son dernier rendez-vous (7 jours s'il n'a jamais été complété), et
  l'admin n'est reconnu que connecté par mot de passe.
- Réservation : bouton « Ajouter à mon agenda » sur l'écran de confirmation. Le téléphone
  ajoute le rendez-vous à son agenda (prestation, localité, lien Instagram pour l'adresse,
  rappel 2 h avant). Le fichier est créé dans le navigateur ; il ne contient pas le lien
  d'annulation.
- Musique de fond sur tout le site (vitrine et admin), à volume doux, en boucle. Elle démarre
  dès l'arrivée si le navigateur l'autorise, sinon au premier toucher ; un bouton haut-parleur
  dessiné dans l'en-tête la coupe ou la relance, et le choix est mémorisé.
- Noël plus réaliste (demande d'Alix) : guirlande d'ampoules C9 en verre teinté sur fil torsadé, qui s'assombrissent au
  lieu de pâlir ; boules en verre avec reflets et attache dorée ; bonnet en velours ombré avec
  fourrure duveteuse, sans contour noir.
- Noël, suite : nouveau bonnet de Père Noël, style dessin, posé sur le « C » du logo (on le
  retire après les fêtes avec `SHOW_CHRISTMAS_HAT = false`) ; boules de Noël qui se balancent
  et étoiles qui scintillent en haut des pages réserver, annuler, conditions et pages légales.
- Noël : du 1er décembre au 6 janvier, la neige tombe sur le site, une guirlande lumineuse
  pend sous l'en-tête et le logo porte un bonnet de Père Noël. Pages publiques seulement, sans
  librairie ; pas de neige si le téléphone demande moins d'animations.
- Purge RGPD (ADR 0013) : les réservations sont supprimées automatiquement 8 mois après la
  date du rendez-vous (confirmé ou annulé), chaque nuit, dans la base. La politique de
  confidentialité dit 8 mois (au lieu de 6).
- Anti-abus (ADR 0014) : au plus 6 réservations par heure et 20 par 24 h sur tout le site.
  Au-delà : « Beaucoup de réservations en ce moment. Réessaie un peu plus tard, ou écris à Alix
  sur Instagram. » Les réservations annulées ne comptent pas.
- Sécurité : la Content-Security-Policy bloque désormais tout script, style ou appel qui ne
  vient pas du site ou de Supabase (elle ne faisait que signaler). Protège notamment la session
  de l'espace admin.
- Lien d'annulation perdu (ADR 0015) : la confirmation et la page « Lien invalide » renvoient
  vers Alix sur Instagram.
- Notifications push pour Alix (ADR 0012) : une notification sur son iPhone à chaque nouvelle
  réservation (« Nouvelle réservation », date et heure, prénom et prestation) et à chaque
  annulation par un client ; le toucher ouvre la fiche du rendez-vous. Activation, test et
  désactivation dans « Mon compte » (iOS 16.4 ou plus, espace admin ajouté à l'écran
  d'accueil). Gratuit, sans service tiers : message chiffré de bout en bout, aucune librairie
  ajoutée. Une notification en panne n'empêche jamais une réservation. Au plus 10
  notifications par heure, puis une seule alerte « Beaucoup d'activité » ; la déconnexion coupe les notifications du téléphone, et un bouton
  les coupe sur tous les appareils (téléphone perdu).
- Galerie : toucher une photo l'ouvre en grand et en couleur. Elle grandit depuis sa vignette
  (« on rentre dedans ») pendant que la page derrière se floute ; on passe à la photo
  suivante au doigt ou aux flèches, on ferme par ✕, en touchant le fond, par Échap ou par le
  bouton « retour » du téléphone, et la photo revient se poser dans le carrousel. Fondu seul
  si les animations sont réduites. Aucune librairie ajoutée.
- Galerie réelle (consigne 20, ADR 0006) : Alix ajoute ses photos depuis l'appareil photo ou
  la galerie du téléphone. Chaque photo est préparée sur le téléphone avant l'envoi : réduite
  à 1200 px, redressée, ré-encodée en WebP (JPEG sur Safari), **sans aucune métadonnée** (ni
  GPS, ni date, ni modèle). Texte alternatif obligatoire ; publication seulement après avoir
  confirmé l'accord de la personne photographiée ; publier / masquer, monter / descendre,
  modifier, supprimer avec confirmation. Masquer une photo publiée change le nom de son
  fichier : tous les liens déjà distribués cessent de fonctionner. 60 photos au plus. L'accueil affiche les photos
  publiées (noir et blanc, chargement différé, dimensions réservées).

### Modifié

- Galerie gérée par l'admin (/admin/galerie) : l'accueil n'affiche plus que les photos
  publiées depuis l'admin. Galerie vide : import en un geste des 7 photos de la vitrine (même
  traitement qu'un ajout, accord exigé, reprise sans doublon). Aperçu « Sur le site » (photos
  publiées dans l'ordre du carrousel), « En premier » / « En dernier », carte réorganisée
  (ordre dans un tiroir, Supprimer en lien). Envoi : un fichier n'est plus effacé quand la
  réponse de la base se perd. Photos de la vitrine jamais indexées (`noindex, noimageindex`).

- Design v1 (consigne 27) : arrivée sur la vidéo plein écran (`100svh`) et son bouton orange,
  puis un site blanc aux couleurs orange et rose, sur toutes les pages (admin compris).
  Signature « poteau de barbier » (rayures orange / blanc / rose foncé en bandes fines), carte
  des tarifs façon enseigne de salon (prix en grands chiffres rose foncé), galerie sur une bande
  rose pâle, frise « Comment réserver » à pastilles orange, en-tête commun des pages (titre,
  rayures, accroche), en-tête en verre dépoli avec repli opaque. Galerie en carrousel CSS
  `scroll-snap` (composant isolé `GalleryCarousel` : grandes photos, pastilles ou compteur, flèches),
  alimentée par 7 photos de la vitrine (`public/media/galerie/`, WebP sans métadonnées, accord des
  personnes obtenu) tant qu'aucune photo n'est publiée par l'admin. Accroche
  définitive. Lieu : « Lieu exact communiqué par DM sur Instagram, sur demande » sur l'accueil
  et à chaque étape de /reserver ; plus aucune mention de paiement sur /reserver (elle reste
  sur l'accueil). Mentions légales, politique de confidentialité et nouvelle page
  **Conditions de réservation** (/conditions) rédigées, informations personnelles à compléter.
- Tarifs et paiement (consigne 26, ADR 0011) : Coupe 60 min / 10 €, Coupe + barbe 70 min / 12 € ;
  paiement « en liquide ou par virement » (aucune coordonnée bancaire sur le site). Les créneaux
  et la fin des rendez-vous restent de 70 min pour toutes les prestations.

- Délai minimum de réservation ramené de 5 h à **2 h** (consigne 28) : on peut réserver jusqu'à
  2 h avant le rendez-vous. L'annulation en ligne reste possible jusqu'à 24 h avant : un RDV
  pris à moins de 24 h n'est pas annulable en ligne (le client en est prévenu). Migration à
  appliquer AVANT le déploiement du site.
- Bucket « gallery » **privé** : les photos s'affichent par URL signées d'1 h, une photo
  masquée n'est plus accessible. Fichiers nommés par un uuid (jamais le nom d'origine), WebP
  ou JPEG, 2 Mo max, aucun remplacement. `gallery_items.caption` remplacée par `alt_text`.
- Écritures de la galerie par fonctions admin uniquement ; le public ne lit plus que les
  colonnes d'affichage des photos publiées.

### Supprimé

- Fausse base en mémoire (`src/lib/fakeDb.ts`) et emplacements photo provisoires.

- Socle technique : Vite 8, React 19, TypeScript strict, React Router 8, Tailwind CSS v4.
  shadcn/ui est installable mais volontairement non initialisé : son preset impose une police
  et un thème, décision reportée à la phase 3.
- Outillage de qualité : ESLint (flat config) et Prettier.
- Tests : Vitest + Testing Library avec couverture (seuil 80 % sur `src/features/` et `src/lib/`),
  Playwright en mobile et desktop.
- Arborescence `src/pages`, `src/components`, `src/features`, `src/lib`, et client Supabase unique.
- Sept routes avec des pages vides et un menu de navigation : `/`, `/prestations`, `/galerie`,
  `/reserver`, `/annuler`, `/admin`, et une page 404.
- Intégration continue GitHub Actions : lint, types, couverture, build, end-to-end.
- Modèle de pull request, `vercel.json` pour le routage SPA, ADR 0001 sur le choix de la stack.
- Garde-fou de développement : hook Claude Code interdisant d'éditer des fichiers sur `main`.
- Base de données Supabase (phase 2) :
  - CLI Supabase en devDependency, configuration locale alignée sur le projet distant
    (inscriptions fermées, aucune table exposée par défaut, mot de passe robuste) ;
  - tables `services`, `locations`, `availabilities`, `bookings`, `gallery_items`, `admins` ;
  - aucune double réservation ni dispo qui se chevauche, tous lieux confondus (contraintes
    d'exclusion) ; RDV entièrement dans une dispo du même lieu ; fin du RDV calculée par la base ;
  - RLS sur toutes les tables et droits explicites : le public ne lit que les prestations actives
    et les photos publiées ;
  - fonctions `get_available_slots`, `create_booking`, `get_booking`, `cancel_booking` ;
    l'adresse privée du lieu n'est révélée qu'à la personne qui a réservé ;
  - anti-spam : honeypot, 2 RDV futurs maximum par téléphone ou email ;
  - règles par défaut (à confirmer) centralisées dans `private.settings()` ;
  - bucket Storage `gallery` (lecture publique, écriture admin) ;
  - `seed.sql` avec des adresses factices ;
  - tests pgTAP (accès interdits, chevauchements, délais, tokens, changement d'heure, Storage)
    et job CI dédié ;
  - ADR 0002 (modèle de données, sécurité, confidentialité de l'adresse).
- Documentation des contraintes mobiles, iOS / Android et des navigateurs supportés.
- Squelette des pages, sans style (structure et textes provisoires) :
  - accueil en une longue page avec sections ancrées (`#accueil`, `#prestations`, `#galerie`,
    `#reserver`), emplacements réservés pour la photo du barber et 6 photos de galerie ;
  - prestations provisoires dans un seul fichier (`src/features/booking/provisionalServices.ts`),
    prix « À confirmer » ;
  - pages `/reserver` (formulaire en 6 étapes, sans envoi), `/annuler`, `/admin` (connexion,
    sans logique), `/mentions-legales`, `/politique-confidentialite`, 404 ;
  - HTML sémantique et accessible : lien d'évitement, un seul h1 par page, titre d'onglet et
    meta description par page, labels et `autocomplete` sur chaque champ, `aria-current` ;
  - ergonomie mobile minimale : zones tactiles de 44 px, champs à 16 px, `100dvh`, zones sûres ;
  - tests e2e (titres, ordre des sections, ancres, labels, débordement à 375 px) et audit
    d'accessibilité automatique avec `@axe-core/playwright` sur chaque route.
- Intentions de design (non appliquées) consignées dans `docs/DESIGN.md`.
- Fondations visuelles (direction B + C de `docs/DESIGN.md`) :
  - tokens Tailwind v4 (`@theme`) : palette réduite aux 7 couleurs validées, Archivo
    auto-hébergée (`@fontsource-variable/archivo`, 2 fichiers : droit et italique condensé),
    boutons pilule, espacements, focus visible adapté au fond ;
  - composants `Button` / `ButtonLink`, `Field`, `Section` (blanc, rose pâle, noir), `Card`,
    `HeroVideo` (duotone fixe, voile, poster seul si animations réduites ou lecture refusée) ;
  - hero plein écran, en-tête qui passe du blanc au noir au défilement, menu mobile replié,
    bouton « Réserver » collé en bas sur mobile, pied de page noir ; toutes les pages habillées ;
  - tests Vitest des composants et hooks, test Playwright mobile du hero.
- Maquette fonctionnelle de tous les écrans, sur une fausse base en mémoire (aucun appel
  Supabase) : couche données `src/features/*/data.ts` calquée sur les RPC et les tables ;
  parcours `/reserver` en étapes (prestation, jour et créneau portant le lieu, coordonnées avec
  honeypot, récapitulatif, confirmation avec lien d'annulation) ; états de `/annuler` ;
  espace admin (connexion, tableau de bord, RDV, disponibilités, galerie, mot de passe,
  déconnexion) avec un faux état connecté réservé au développement, absent du build de
  production (test sur un vrai build).
- Vidéo du hero : boucle de 14,6 s tirée du reel, 360×640, sans son (`public/media/`) : WebM
  AV1 (0,71 Mo) puis MP4 H.264 (1,13 Mo), poster JPEG (20 Ko). Pause quand l'onglet est caché,
  poster seul si aucune source ne se lit. Tests : attributs de la vidéo, absence de piste audio
  et poids des fichiers, aucune requête vers un autre domaine.

### Modifié

- Nom affiché du site : CutsByAlix.
- Menu : ancres vers les sections de l'accueil et lien « Réserver » ; le lien « Admin » n'est plus
  dans le menu public.

### Supprimé

- Routes `/prestations` et `/galerie` : remplacées par des sections de l'accueil.

### À venir

Identité visuelle (phase 3).
Voir [`docs/PLAN.md`](docs/PLAN.md).
