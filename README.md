# Live Server – Web Extension

Extension WebExtension Manifest V3 qui ajoute le rechargement automatique à un serveur existant (PHP, Node.js, .NET, etc.) lorsqu’elle est utilisée avec l’extension VS Code **Live Server**.

L’extension n’héberge pas votre application : elle utilise seulement le canal WebSocket fourni par Live Server.

## Fonctionnalités

- rechargement complet ou rechargement des feuilles de style same-origin ;
- configuration **direct** ou **proxy** ;
- validation centralisée des adresses HTTP(S), sans identifiants dans les URL ;
- reconnexion avec backoff et fermeture propre du WebSocket ;
- stockage local uniquement, sans synchronisation ;
- interface accessible au clavier, mode sombre et respect des préférences système ;
- manifeste commun aux navigateurs Chromium et Firefox.

## Navigateurs ciblés

- Chrome, Edge, Brave et Opera : **121 ou supérieur** ;
- Firefox : **140 ou supérieur sur ordinateur**, **142 ou supérieur sur Android** ;
- Safari n’est pas une cible de cette version.

Les versions minimales Firefox tiennent compte de la déclaration de collecte de données introduite par Mozilla. Les navigateurs Chromium ignorent la section `browser_specific_settings`, spécifique à Firefox.

## Installation pour un essai local

### Chrome, Edge, Brave ou Opera

1. Ouvrir `chrome://extensions` (ou la page extensions du navigateur Chromium utilisé).
2. Activer **Mode développeur**.
3. Choisir **Charger l’extension non empaquetée** et sélectionner la racine de ce dépôt, celle qui contient `manifest.json`.

### Firefox

1. Ouvrir `about:debugging#/runtime/this-firefox`.
2. Choisir **Load Temporary Add-on…** / **Charger un module temporaire**.
3. Sélectionner `manifest.json` à la racine du dépôt.

Un module temporaire disparaît au redémarrage de Firefox. Pour une installation permanente, le paquet doit être signé par Mozilla ; il ne faut pas désactiver la vérification des signatures.

## Configuration

Ouvrir l’icône **Live Server** dans la barre d’outils.

### Configuration directe

1. **Actual Server Address** : adresse de votre application, par exemple `http://localhost:8080/app/`.
2. **Live Server Address** : adresse du serveur Live Server, par exemple `http://127.0.0.1:5500/`.
3. Activer **Live Reload**, puis cliquer sur **Apply**.
4. Ouvrir l’Actual Server Address dans le navigateur.

Les deux adresses sont nécessaires en mode direct. Le script ne se connecte qu’aux pages qui appartiennent à l’Actual Server Address.

### Configuration proxy

1. Configurer le proxy dans `.vscode/settings.json` de Live Server, comme décrit dans [docs/Setup.md](./docs/Setup.md).
2. Renseigner explicitement **Live Server Address**, par exemple `http://127.0.0.1:5500/`.
3. Activer **Live Reload** et ouvrir l’application depuis cette adresse Live Server.

L’adresse Live Server est obligatoire dans les deux modes. Sans elle, l’extension refuse d’ouvrir une connexion depuis une page arbitraire.

## Confidentialité et sécurité

- Les adresses sont enregistrées dans `chrome.storage.local`, jamais dans `chrome.storage.sync`.
- Le bouton **Clear saved settings** supprime cette configuration.
- Aucun outil d’analyse, télémétrie, script distant ou serveur de l’extension n’est utilisé.
- Le contenu textuel des pages n’est ni lu ni transmis. Le script utilise seulement l’URL pour vérifier qu’elle correspond au serveur configuré.
- La handshake WebSocket peut contenir les en-têtes standards du navigateur, notamment l’**Origin**, l’adresse IP et les cookies éventuels du serveur configuré. Elle est envoyée uniquement au serveur Live Server explicitement configuré ; l’extension ne lit pas ces valeurs. Pour un serveur distant, utiliser HTTPS/WSS.
- La déclaration Firefox `browsingActivity` rend cette possibilité visible avant l’installation. Aucun contenu de page ni mesure d’utilisation n’est déclaré ou collecté.

Voir [PRIVACY.md](./PRIVACY.md) et [SECURITY.md](./SECURITY.md) pour le détail.

## Développement

Prérequis : Node.js 18 ou supérieur.

```sh
npm ci
npm test
npm run lint
npm run build
```

ou, pour tout enchaîner :

```sh
npm run check
```

Le paquet est créé dans `web-ext-artifacts/`. `web-ext lint` peut afficher l’avertissement `BACKGROUND_SERVICE_WORKER_IGNORED` : c’est attendu pour un manifeste multi-navigateurs, car Firefox utilise `background.scripts` et ignore `service_worker`. Les deux déclarations sont intentionnellement présentes.

Les tests utilisent `node:test` et des mocks WebExtension ; ils ne nécessitent pas de navigateur ni de serveur Live Server.

## Documentation

- [Guide de configuration](./docs/Setup.md)
- [À propos](./docs/About.md)
- [FAQ](./docs/FAQ.md)
- [Politique de confidentialité](./PRIVACY.md)
- [Politique de sécurité](./SECURITY.md)

## Licence

MIT — voir [LICENSE](./LICENSE).
