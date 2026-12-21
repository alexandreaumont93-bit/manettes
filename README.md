# Manettes

Salles de jeu en direct pour des séances de tutorat : le tuteur envoie une question, chaque apprenant répond depuis son propre appareil, et le classement se met à jour.

- `serveur.js` : un seul serveur Node (pages + socket.io). Les salles vivent en mémoire, rien n'est conservé.
- `public/index.html` : page des apprenants (un code, un avatar, aucun nom).
- `public/tuteur.html` : poste du tuteur.
- `public/manettes-hote.js` : bibliothèque du tuteur, à inclure dans une autre page.

Lancer : `npm install` puis `npm start` (port 3100, ou `PORT`). Tester : `npm test`.
