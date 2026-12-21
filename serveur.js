'use strict'
// Serveur des manettes : UN SEUL morceau. Il sert les pages (apprenants, tuteur)
// et relaie le jeu en direct par socket.io. Rien n'est écrit sur disque :
// les salles vivent en mémoire et disparaissent à la fin (Loi 25 : aucun nom,
// aucun compte, seulement un avatar choisi pour la partie).

const http = require('http')
const fs = require('fs')
const path = require('path')
const { Server } = require('socket.io')

const PORT = parseInt(process.env.PORT || '3100', 10)
const PUBLIC = path.join(__dirname, 'public')
const DUREE_VIE_SALLE_MS = 3 * 60 * 60 * 1000 // salle oubliée après 3 h sans activité
const AVATARS = ['renard', 'castor', 'huard', 'orignal', 'ours', 'raton', 'loup', 'hibou']
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sans I, O, 0, 1 (ambigus)

// ── Pages statiques ─────────────────────────────────────────────────────────
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/sante') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok') }
  let p = url.pathname === '/' ? '/index.html' : url.pathname
  const fichier = path.normalize(path.join(PUBLIC, p))
  if (!fichier.startsWith(PUBLIC)) { res.writeHead(403); return res.end() }
  fs.readFile(fichier, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Introuvable') }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(fichier)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      // la bibliothèque du tuteur est chargée depuis une page file:// (la séance)
      'Access-Control-Allow-Origin': '*',
    })
    res.end(data)
  })
})

// origin: true accepte aussi la séance ouverte en file:// (origine "null")
const io = new Server(server, { cors: { origin: true }, maxHttpBufferSize: 5e6 })

// ── Salles ──────────────────────────────────────────────────────────────────
const salles = new Map()

function nouveauCode () {
  let c
  do { c = Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('') } while (salles.has(c))
  return c
}
function jeton () { return require('crypto').randomBytes(16).toString('hex') }

function classement (salle) {
  return [...salle.joueurs.values()]
    .map(j => ({ avatar: j.avatar, points: j.points, enLigne: j.sockets.size > 0 }))
    .sort((a, b) => b.points - a.points)
}

// Ce que voit le tuteur : tout, y compris qui a répondu quoi.
function vueTuteur (salle) {
  const q = salle.question
  return {
    code: salle.code,
    joueurs: classement(salle),
    question: q && {
      id: q.id, texte: q.texte, choix: q.choix, bonne: q.bonne, ouvert: q.ouvert, revele: q.revele,
      reponses: [...q.reponses.entries()].map(([pid, r]) => ({ avatar: salle.joueurs.get(pid)?.avatar, c: r.c, ms: r.ms, gain: r.gain ?? null })),
    },
  }
}

// Ce que voit un apprenant : jamais la bonne réponse avant la révélation.
function vueApprenant (salle, pid) {
  const q = salle.question
  const moi = salle.joueurs.get(pid)
  return {
    code: salle.code,
    moi: moi ? { avatar: moi.avatar, points: moi.points } : null,
    pris: [...salle.joueurs.values()].map(j => j.avatar),
    joueurs: classement(salle),
    question: q && {
      id: q.id, texte: q.texte, choix: q.choix, ouvert: q.ouvert, image: q.image || null,
      maReponse: q.reponses.get(pid)?.c ?? null,
      nbReponses: q.reponses.size,
      revele: q.revele ? { bonne: q.bonne, monGain: q.reponses.get(pid)?.gain ?? 0 } : null,
    },
    fini: salle.fini,
  }
}

function diffuser (salle) {
  salle.vu = Date.now()
  io.to('t:' + salle.code).emit('etat', vueTuteur(salle))
  for (const [pid, j] of salle.joueurs) for (const sid of j.sockets) io.to(sid).emit('etat', vueApprenant(salle, pid))
  // apprenants pas encore inscrits (choix d'avatar en cours)
  io.to('e:' + salle.code).except([...salle.joueurs.values()].flatMap(j => [...j.sockets])).emit('etat', vueApprenant(salle, null))
}

// Pointage provisoire (à remplacer quand on parlera du design) :
// bonne réponse = 100 points + jusqu'à 100 de bonus selon la vitesse.
function calculerGains (salle) {
  const q = salle.question
  for (const [pid, r] of q.reponses) {
    const juste = r.c === q.bonne
    const vitesse = Math.max(0, 1 - r.ms / 20000)
    r.gain = juste ? 100 + Math.round(100 * vitesse) : 0
    const j = salle.joueurs.get(pid)
    if (j) j.points += r.gain
  }
}

io.on('connection', socket => {
  let role = null, code = null, pid = null
  const salle = () => salles.get(code)

  // ─ Tuteur ─
  socket.on('tuteur:creer', (_, ack) => {
    code = nouveauCode(); role = 'tuteur'
    const cle = jeton()
    salles.set(code, { code, cle, joueurs: new Map(), question: null, fini: false, vu: Date.now(), nq: 0 })
    socket.join('t:' + code)
    ack?.({ ok: true, code, cle })
    diffuser(salle())
  })

  socket.on('tuteur:reprendre', ({ code: c, cle } = {}, ack) => {
    const s = salles.get(String(c || '').toUpperCase())
    if (!s || s.cle !== cle) return ack?.({ ok: false, erreur: 'salle-inconnue' })
    code = s.code; role = 'tuteur'
    socket.join('t:' + code)
    ack?.({ ok: true, code })
    diffuser(s)
  })

  const estTuteur = () => role === 'tuteur' && salle()

  socket.on('tuteur:question', ({ texte, choix, bonne, image } = {}, ack) => {
    const s = estTuteur(); if (!s) return ack?.({ ok: false })
    if (!Array.isArray(choix) || choix.length < 2 || choix.length > 8) return ack?.({ ok: false, erreur: 'choix' })
    s.question = {
      id: ++s.nq, texte: String(texte || '').slice(0, 500), choix: choix.map(c => String(c).slice(0, 120)),
      bonne: Number.isInteger(bonne) ? bonne : null, image: typeof image === 'string' ? image : null,
      ouvert: true, revele: false, debut: Date.now(), reponses: new Map(),
    }
    ack?.({ ok: true, id: s.question.id })
    diffuser(s)
  })

  socket.on('tuteur:fermer', (_, ack) => {
    const s = estTuteur(); if (!s?.question) return ack?.({ ok: false })
    s.question.ouvert = false; ack?.({ ok: true }); diffuser(s)
  })

  socket.on('tuteur:reveler', ({ bonne } = {}, ack) => {
    const s = estTuteur(); const q = s?.question
    if (!q || q.revele) return ack?.({ ok: false })
    if (Number.isInteger(bonne)) q.bonne = bonne
    if (!Number.isInteger(q.bonne)) return ack?.({ ok: false, erreur: 'bonne-reponse-manquante' })
    q.ouvert = false; q.revele = true
    calculerGains(s)
    ack?.({ ok: true }); diffuser(s)
  })

  socket.on('tuteur:effacer', (_, ack) => { // retour à l'écran d'attente
    const s = estTuteur(); if (!s) return ack?.({ ok: false })
    s.question = null; ack?.({ ok: true }); diffuser(s)
  })

  socket.on('tuteur:points', ({ avatar, delta } = {}, ack) => { // ajustement manuel
    const s = estTuteur(); if (!s) return ack?.({ ok: false })
    const j = [...s.joueurs.values()].find(j => j.avatar === avatar)
    if (!j || !Number.isFinite(delta)) return ack?.({ ok: false })
    j.points += Math.round(delta); ack?.({ ok: true }); diffuser(s)
  })

  socket.on('tuteur:terminer', (_, ack) => {
    const s = estTuteur(); if (!s) return ack?.({ ok: false })
    s.fini = true; s.question = null
    diffuser(s)
    salles.delete(s.code)
    ack?.({ ok: true })
  })

  // ─ Apprenant ─
  socket.on('apprenant:entrer', ({ code: c, pid: p } = {}, ack) => {
    const s = salles.get(String(c || '').toUpperCase().trim())
    if (!s) return ack?.({ ok: false, erreur: 'salle-inconnue' })
    code = s.code; role = 'apprenant'
    socket.join('e:' + code)
    if (p && s.joueurs.has(p)) { pid = p; s.joueurs.get(p).sockets.add(socket.id) } // retour après rechargement
    ack?.({ ok: true, avatars: AVATARS })
    diffuser(s)
  })

  socket.on('apprenant:avatar', ({ avatar, pid: p } = {}, ack) => {
    const s = salle(); if (!s || role !== 'apprenant') return ack?.({ ok: false })
    if (!AVATARS.includes(avatar)) return ack?.({ ok: false, erreur: 'avatar' })
    if ([...s.joueurs.values()].some(j => j.avatar === avatar)) return ack?.({ ok: false, erreur: 'avatar-pris' })
    pid = (typeof p === 'string' && /^[a-f0-9]{32}$/.test(p) && !s.joueurs.has(p)) ? p : jeton()
    s.joueurs.set(pid, { avatar, points: 0, sockets: new Set([socket.id]) })
    ack?.({ ok: true, pid })
    diffuser(s)
  })

  socket.on('apprenant:repondre', ({ qid, c } = {}, ack) => {
    const s = salle(); const q = s?.question
    if (!q || !pid || !s.joueurs.has(pid)) return ack?.({ ok: false })
    if (q.id !== qid || !q.ouvert || q.reponses.has(pid)) return ack?.({ ok: false, erreur: 'trop-tard' })
    if (!Number.isInteger(c) || c < 0 || c >= q.choix.length) return ack?.({ ok: false })
    q.reponses.set(pid, { c, ms: Date.now() - q.debut })
    ack?.({ ok: true })
    diffuser(s)
  })

  socket.on('disconnect', () => {
    const s = salle()
    if (s && pid && s.joueurs.has(pid)) { s.joueurs.get(pid).sockets.delete(socket.id); diffuser(s) }
  })
})

// Ménage : salles abandonnées
setInterval(() => {
  const limite = Date.now() - DUREE_VIE_SALLE_MS
  for (const [c, s] of salles) if (s.vu < limite) salles.delete(c)
}, 10 * 60 * 1000).unref()

server.listen(PORT, () => console.log(`Manettes prêtes sur http://localhost:${PORT}  (tuteur : /tuteur.html)`))
module.exports = { server, io, salles }
