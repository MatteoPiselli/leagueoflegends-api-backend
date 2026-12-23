# Backend — leçons

Règles tirées des corrections. À relire au début de chaque session backend.

Format : **Contexte** → **Erreur** → **Règle**.

**Contexte** : mise à jour d'un fichier de suivi (todo, bilan) pendant une tâche git (phase 0, 2026-12-21).
**Erreur** : commit, PR et fin de phase écrits comme faits avant d'exister.
**Règle** : avant d'écrire un commit, un push, une PR, une CI ou une fusion comme fait, le vérifier (`git log -1`, `gh pr view`, `gh pr checks`) ; sinon écrire « prévu ». Ce qui suit un commit se coche dans un commit de suivi, avec le lien.

**Contexte** : compte rendu de /security-review du squelette TypeScript (phase 1, 2026-12-21).
**Erreur** : rapport et messages écrits en anglais, parce que le gabarit du skill était en anglais.
**Règle** : toute réponse à Matteo est en français, même quand un skill, un sous-agent ou un outil produit de l'anglais : traduire avant de répondre. Seuls le code, ses commentaires et les messages techniques cités restent dans leur langue.

**Contexte** : premier déploiement preview Vercel du squelette TypeScript (phase 1, 2026-12-21).
**Erreur** : `src/app.ts` déléguait la création de l'app à `create-app.ts` ; Vercel refuse un point d'entrée qui n'importe pas `express` lui-même (`No entrypoint found which imports express`). La CI était verte, seul le check Vercel a échoué.
**Règle** : lire les conditions de détection d'une plateforme au mot près, et vérifier le check Vercel de chaque PR (pas seulement la CI) avant de passer à la suite.

**Contexte** : choix de la région Vercel (phase 1, tâche 14, 2026-12-21).
**Erreur** : question posée en termes techniques (« région la plus proche du cluster ») ; Matteo n'y voyait pas l'intérêt, comme plus tôt pour le point d'entrée Vercel.
**Règle** : dans une question à Matteo, dire d'abord ce que le choix change pour lui (vitesse, coût, risque), avec un ordre de grandeur, puis proposer une option recommandée ; le détail technique vient après.

**Contexte** : bloc esport vide chez Matteo en local, toutes les routes esport en 503 (phase 2, 2026-12-22).
**Erreur** : base de la refonte nommée `summonerfinder` alors que l'ancienne, `summonerFinder`, est sur le même cluster ; MongoDB refuse deux noms qui ne diffèrent que par la casse, donc aucune écriture ne passait. Mes essais tournaient sur un serveur MongoDB vide, où le problème n'existe pas.
**Règle** : quand le code doit cohabiter avec des données existantes (base, collection, fichier), reproduire cet existant dans un test d'intégration au lieu d'essayer sur une base vide ; et lister ce qui diffère entre mon essai et la cible avant de dire « vérifié ».

**Contexte** : PR backend des champions sur 40 matchs (phase 2, 2026-12-23).
**Erreur** : tests, commit et push enchaînés par `;` dans une même commande : un test rouge n'a pas empêché le commit ni le push. Vu aussitôt et corrigé avant la fusion.
**Règle** : enchaîner les contrôles et le commit par `&&`, jamais par `;`, et lire la ligne « Tests » avant toute commande qui pousse.

**Contexte** : après une fusion backend, Matteo relance `yarn start` (2026-12-23, « Charger plus de matchs »).
**Erreur** : je lui ai dit « git pull puis redémarre le backend » ; `yarn start` lance `dist/` déjà compilé, donc l'ancien code.
**Règle** : quand je dis comment voir un changement backend en local, donner la commande complète : `yarn build` puis `yarn start`, ou `yarn dev`. Regarder dans son terminal quelle commande il utilise avant de répondre.
