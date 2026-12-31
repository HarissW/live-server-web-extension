# Politique de confidentialité

Dernière mise à jour : 31 décembre 2026

Cette page décrit ce que fait réellement l’extension. Elle ne prétend pas qu’aucune donnée ne quitte le navigateur, car le fonctionnement de Live Server repose sur une connexion WebSocket vers un serveur choisi par l’utilisateur.

## Données utilisées

| Donnée | Utilisation | Emplacement / destinataire |
|---|---|---|
| Actual Server Address | Déterminer les pages autorisées en configuration directe | `chrome.storage.local`, sur cet ordinateur |
| Live Server Address | Construire l’endpoint WebSocket et délimiter le mode proxy | `chrome.storage.local`, sur cet ordinateur |
| URL de la page courante | Vérifier localement qu’elle appartient à la configuration avant d’ouvrir une connexion | Lecture locale dans le content script |
| Origin et métadonnées standards de la handshake WebSocket | Établir la connexion Live Server demandée | Serveur Live Server configuré par l’utilisateur |

L’extension ne demande pas de mot de passe, de jeton ou de cookie. Les URL contenant des identifiants (`http://utilisateur:mot-de-passe@…`) sont refusées. Les paramètres de requête et les fragments sont retirés des adresses enregistrées.

## Ce que l’extension ne fait pas

- Elle n’envoie pas de télémétrie, d’outil d’analyse ou de statistiques d’utilisation.
- Elle n’a pas de serveur distant propre et ne synchronise pas la configuration.
- Elle ne charge aucun script distant et n’utilise ni `eval` ni `unsafe-inline`.
- Elle ne lit pas le texte, les formulaires, les cookies ou le contenu des pages pour les transmettre.
- L’extension ne transmet pas explicitement l’URL complète de la page dans le WebSocket ; les en-têtes standard du navigateur peuvent toutefois contenir l’**Origin**.
- Elle n’écrit plus de marqueur dans `sessionStorage` ou dans le stockage de la page.

## Connexion Live Server

La seule connexion WebSocket intentionnelle est celle vers **Live Server Address**, que vous configurez vous-même. Le rechargement CSS peut aussi provoquer des requêtes same-origin pour les feuilles de style de la page. Le navigateur peut envoyer à Live Server les informations standards de la handshake, notamment l’Origin, votre adresse IP et les cookies éventuellement associés à ce serveur, comme pour toute connexion WebSocket. L’extension ne lit pas ces valeurs.

- Pour du développement local, une adresse loopback (`localhost`, `127.0.0.1` ou `::1`) limite l’exposition.
- Pour un serveur distant, privilégiez HTTPS et donc `wss://`.
- Le serveur Live Server peut appliquer sa propre politique de journaux ; l’extension ne la contrôle pas.

En mode direct, aucune connexion n’est ouverte depuis une page qui ne correspond pas à l’Actual Server Address. En mode proxy, l’adresse Live Server est obligatoire et la page doit correspondre à cette adresse. Sans adresse configurée, le mode proxy reste fermé.

## Permissions et stockage

Le manifeste ne liste que la permission `storage` dans `permissions` et ne déclare pas de large `host_permissions` supplémentaire. Les motifs HTTP(S) des content scripts peuvent néanmoins faire demander l’accès aux pages par le navigateur selon sa version. Le content script est déclaré pour ces pages afin de pouvoir fonctionner avec un serveur local ou privé arbitraire ; il n’ouvre aucune connexion tant que la configuration n’a pas été validée et la page autorisée.

Les paramètres restent dans le stockage local jusqu’à ce que vous utilisiez **Clear saved settings** ou que vous supprimiez l’extension selon le comportement du navigateur.

## Déclaration Firefox

Le manifeste Firefox déclare `browsingActivity` dans `data_collection_permissions.required`, car la handshake WebSocket peut transmettre l’Origin d’une page visitée au serveur configuré. Cette déclaration est volontaire et visible avant l’installation.

L’extension ne déclare ni `websiteContent`, ni `websiteActivity`, ni `technicalAndInteraction` : elle ne transmet pas le contenu des pages, ses interactions ou des mesures d’utilisation.

## Liens externes

Les liens vers GitHub et le marketplace VS Code ne sont ouverts que si vous cliquez dessus. L’extension n’effectue pas de requête vers ces sites pour afficher son popup.

## Contact

Pour une question de confidentialité, utilisez le dépôt du projet ou un canal de signalement sécurisé décrit dans [SECURITY.md](./SECURITY.md). Ne joignez pas de mot de passe, de cookie, de jeton ou de donnée personnelle à une demande.
