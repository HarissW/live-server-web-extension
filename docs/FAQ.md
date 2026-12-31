# FAQ

## Pourquoi le fichier PHP est-il téléchargé au lieu d’être exécuté ?

Parce que l’Actual Server Address pointe vers un serveur statique qui ne transmet pas le fichier à un interpréteur PHP. Installez et démarrez Apache/PHP, XAMPP, WAMP, MAMP ou une autre solution qui exécute PHP, puis ouvrez l’adresse de cette application.

Live Server ne transforme pas un fichier `.php` en page exécutée ; il ne fait que fournir le rechargement.

## Pourquoi faut-il deux serveurs ?

Live Server fournit le canal de rechargement et, en mode proxy, peut servir l’application. Votre application a néanmoins besoin d’un serveur capable d’exécuter son code : PHP, Node.js, .NET, etc. L’extension ne remplace pas ce serveur.

## Quelle adresse utiliser ?

- **Actual Server Address** : l’adresse qui affiche votre application, par exemple `http://localhost:8080/app/`.
- **Live Server Address** : l’adresse du serveur Live Server, par exemple `http://127.0.0.1:5500/`.

En mode direct, les deux sont obligatoires. En mode proxy, seule l’adresse Live Server est nécessaire dans le popup, mais elle est toujours obligatoire pour limiter la connexion à une origine explicite.

## L’extension fonctionne-t-elle sur tous les navigateurs ?

Le manifeste est conçu pour Chrome, Edge, Brave, Opera et Firefox. Les versions minimales sont Chrome/Edge/Brave/Opera 121+ et Firefox 140+ sur ordinateur (142+ sur Android). Safari n’est pas une cible de cette version.

Pour un essai local, chargez la racine du dépôt comme extension non empaquetée dans Chromium ou comme module temporaire dans Firefox. Les tests automatisés ne remplacent pas un essai sur votre version exacte du navigateur.

## Pourquoi l’extension demande-t-elle l’accès aux pages HTTP(S) ?

Le content script doit pouvoir trouver une application locale ou privée dont l’adresse est choisie par l’utilisateur. Il ne se connecte cependant qu’aux pages correspondant à la configuration validée. Le manifeste ne contient pas de large permission `host_permissions` supplémentaire.

## L’extension envoie-t-elle mes données à un service tiers ?

Elle n’a ni outil d’analyse ni serveur propre. La seule connexion WebSocket intentionnelle est celle vers le serveur Live Server que vous configurez ; le rechargement CSS peut aussi charger des feuilles de style same-origin. La handshake peut contenir les métadonnées standards du navigateur, notamment l’Origin et l’adresse IP. Consultez [PRIVACY.md](../PRIVACY.md) pour le détail.

## Comment supprimer mes adresses enregistrées ?

Ouvrez le popup et cliquez sur **Clear saved settings**. Vous pouvez aussi désactiver **Live Reload**. Les adresses sont stockées dans `chrome.storage.local`, pas dans la synchronisation du navigateur.

## Que faire si la reconnexion échoue ?

Vérifiez que le serveur Live Server est démarré, que le port et le chemin sont corrects et que le serveur accepte les connexions `/ws`. L’extension utilise un timeout et un backoff dont le délai maximal est borné ; elle réessaie tant que la configuration reste active.
