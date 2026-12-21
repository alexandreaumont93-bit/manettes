// Bibliothèque du tuteur. Une page (tuteur.html, ou plus tard une séance
// générée par generer_seance.py) l'inclut avec :
//   <script src="https://ADRESSE-DU-SERVEUR/manettes-hote.js"></script>
// puis :
//   const m = await Manettes.connecter()          // serveur = celui qui a servi ce fichier
//   m.surEtat(etat => ...)                         // joueurs, réponses, classement en direct
//   await m.ouvrir()                               // { code, lien } ; reprend la salle après un rechargement
//   await m.question({ texte, choix: [...], bonne: 2 })
//   await m.reveler() ; await m.effacer() ; await m.terminer()
//   m.surConnexion(enLigne => ...)                 // true / false, pour afficher un témoin
(function () {
  const SCRIPT = document.currentScript
  const SERVEUR_DEFAUT = SCRIPT && SCRIPT.src ? new URL(SCRIPT.src).origin : location.origin

  function chargerScript (src) {
    return new Promise((ok, ko) => {
      if (window.io) return ok()
      const s = document.createElement('script')
      s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Serveur des manettes injoignable'))
      document.head.appendChild(s)
    })
  }

  async function connecter ({ serveur = SERVEUR_DEFAUT } = {}) {
    await chargerScript(serveur + '/socket.io/socket.io.js')
    const socket = window.io(serveur, { transports: ['websocket', 'polling'] })
    const CLE_LS = 'manettes-tuteur:' + serveur
    const ecouteursEtat = new Set(), ecouteursCnx = new Set()
    let salle = null // { code, cle }

    const emettre = (ev, data) => new Promise(ok => socket.timeout(8000).emit(ev, data || {}, (err, rep) => ok(err ? { ok: false, erreur: 'delai' } : rep)))

    socket.on('etat', e => ecouteursEtat.forEach(f => f(e)))
    socket.on('connect', async () => {
      ecouteursCnx.forEach(f => f(true))
      if (salle) { // reconnexion réseau : on reprend la même salle
        const r = await emettre('tuteur:reprendre', salle)
        if (!r.ok) { salle = null; localStorage.removeItem(CLE_LS) }
      }
    })
    socket.on('disconnect', () => ecouteursCnx.forEach(f => f(false)))

    const api = {
      serveur,
      socket,
      get code () { return salle && salle.code },
      surEtat (f) { ecouteursEtat.add(f); return () => ecouteursEtat.delete(f) },
      surConnexion (f) { ecouteursCnx.add(f); f(socket.connected); return () => ecouteursCnx.delete(f) },
      lien (code) { return serveur + '/#' + (code || (salle && salle.code) || '') },

      async ouvrir ({ nouvelle = false } = {}) {
        if (!socket.connected) await new Promise(ok => socket.once('connect', ok))
        const memo = !nouvelle && JSON.parse(localStorage.getItem(CLE_LS) || 'null')
        if (memo) {
          const r = await emettre('tuteur:reprendre', memo)
          if (r.ok) { salle = memo; return { code: memo.code, lien: api.lien(), reprise: true } }
        }
        const r = await emettre('tuteur:creer')
        if (!r.ok) throw new Error('Impossible de créer la salle')
        salle = { code: r.code, cle: r.cle }
        localStorage.setItem(CLE_LS, JSON.stringify(salle))
        return { code: r.code, lien: api.lien(), reprise: false }
      },
      question: q => emettre('tuteur:question', q),
      fermer: () => emettre('tuteur:fermer'),
      reveler: bonne => emettre('tuteur:reveler', { bonne }),
      effacer: () => emettre('tuteur:effacer'),
      points: (avatar, delta) => emettre('tuteur:points', { avatar, delta }),
      async terminer () {
        const r = await emettre('tuteur:terminer')
        salle = null; localStorage.removeItem(CLE_LS)
        return r
      },
    }
    return api
  }

  window.Manettes = { connecter }
})()
