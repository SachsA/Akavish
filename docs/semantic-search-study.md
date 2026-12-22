# Recherche sémantique sur Akavish : l'étude (22 décembre 2026)

Fiche de référence pour expliquer le projet (entretien, présentation). Le
détail technique vit dans `apps/cms/README.md` → Semantic search et
`PROGRESS.md` → Semantic search.

## Le problème

La recherche du site était un `ILIKE` Postgres : chaque mot de la requête
devait apparaître tel quel dans le titre, le chapô, le jeu ou un tag, résultats
triés par date. Pas de tolérance aux fautes, pas de classement, rien pour une
question formulée autrement que le titre, rien en français sur un article
anglais. Mesuré ensuite : le bon article dans le top 3 pour 25 % des requêtes.

## La méthode

On a écrit 32 requêtes comme un lecteur les tape, avec pour chacune le ou les
articles qui devraient sortir dans le top 3 (`apps/cms/src/search/eval-queries.ts`) :
exactes (« test resident evil requiem »), floues (« le nouveau jeu de
FromSoftware », « studios qui licencient »), fautes (« zelad film direct »,
« persna 6 »), reformulées (« Steam en panne »), esport (« transfert Twistzz »,
« cs joueur bench »).

Trois versions construites sur le même index, puis notées automatiquement
(`GET /api/search/eval`) : part trouvée en premier, dans le top 3, dans le top
10, rang réciproque moyen (MRR), temps.

- **Mots-clés** : full-text Postgres (n'importe quel mot, `english` ou `french`
  selon la langue du passage, le titre pèse le plus) + similarité trigramme sur
  les titres pour les fautes.
- **Sémantique** : chaque article découpé en un en-tête (titre, chapô, jeu,
  tags) et des passages de ~300 mots (50 mots de recouvrement), en anglais et en
  français ; un vecteur par passage (Voyage AI `voyage-4`, 1024 dimensions,
  multilingue) dans pgvector ; la requête vectorisée, chaque article noté par
  son meilleur passage (similarité cosinus, scan exact : ~10 000 passages, 50 ms).
- **Hybride** : les deux classements fusionnés (reciprocal rank fusion, k = 60).

## Les résultats

| Version | Top 3 | 1er | MRR |
| --- | --- | --- | --- |
| Ancienne recherche (ILIKE) | 25 % | 22 % | 0,23 |
| Mots-clés | 72 % | 47 % | 0,60 |
| **Sémantique** | **94 %** | **72 %** | **0,83** |
| Hybride | 91 % | 66 % | 0,79 |

Par type de requête (top 3), sémantique : exactes 6/6, floues 10/11, fautes
4/4, reformulées 4/4, esport 6/7. Ses deux « ratés » avaient trouvé d'autres
bonnes réponses (d'autres licenciements, d'autres joueurs mis sur le banc) :
la liste d'attendus était trop étroite.

## Ce qui a surpris, et les choix

- **L'hybride fait moins bien que le sémantique seul.** Les mots-clés ajoutent
  du bruit plus que du signal sur ce corpus : supprimé.
- **Le sémantique renvoie toujours quelque chose.** Calibrage d'un seuil sur
  les scores : les meilleures réponses des vraies requêtes à 0,42-0,71, des
  requêtes hors sujet (« recette de crêpes », « prix iphone 17 ») à 0,22-0,40.
  Seuil 0,42, et ne garder que ce qui est à 0,15 du meilleur.
- **Le repli par mots-clés doit rester strict.** Sous le seuil, on retombe sur
  les mots-clés, mais seulement dans les titres : sinon un mot croisé au détour
  d'un texte (« recette » dans « recettes », « de » français sur du texte
  anglais) remontait des dizaines d'articles.
- **La latence.** 50 ms en base, 300 à 700 ms avec l'appel à Voyage pour la
  requête : sémantique sur la page de résultats, mots-clés (instantanés) pour les
  suggestions pendant la frappe.
- **La limite gratuite de Voyage** (10 000 tokens par minute sans carte) a
  bloqué l'indexation en silence pendant 40 minutes : les refus sont maintenant
  logués ; avec une carte, les ~800 articles indexés en 15 minutes.

## Le coût

~1 million de tokens pour indexer tout le site (EN + FR), quelques milliers par
nouvel article, ~10 par recherche, sur 200 millions gratuits chez Voyage. Base :
pgvector dans le Postgres existant (Neon), aucun service en plus.

## Ce que le même index sert aussi

- Le tool MCP `semantic_search` : les assistants IA reçoivent les articles
  proches d'une question avec le passage qui y répond.
- « À lire aussi » sous chaque article, par le sens (sans appel IA : les
  vecteurs des en-têtes sont déjà là).
- Les doublons du scout : la carte Discord d'un brouillon signale l'article
  publié le plus proche au-delà de 75 % (un indice, pas une décision).

## Stack

Next.js (site), Payload CMS (Railway), PostgreSQL + pgvector + pg_trgm (Neon),
Voyage AI, TypeScript, Vitest (tests unitaires et d'intégration sur un vrai
Postgres avec pgvector), GitHub Actions.
