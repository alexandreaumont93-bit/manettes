'use strict'
// Simulation : un tuteur et trois enfants, chacun avec sa propre connexion.
process.env.PORT = process.env.PORT || '3199'
const assert = require('assert')
const { server, io: ioSrv } = require('../serveur.js')
const { io } = require('socket.io-client')
const URL = 'http://localhost:' + process.env.PORT
const att = ms => new Promise(r => setTimeout(r, ms))
const emit = (s, ev, d) => new Promise(r => s.emit(ev, d || {}, r))
const cnx = () => new Promise(r => { const s = io(URL, { transports: ['websocket'] }); s.on('connect', () => r(s)) })

;(async () => {
  const t = await cnx(); let etatT = null; t.on('etat', e => { etatT = e })
  const { code, cle } = await emit(t, 'tuteur:creer')
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}$/)

  const enfants = []
  for (const [i, av] of ['renard', 'castor', 'huard'].entries()) {
    const s = await cnx(); const e = { s, etat: null }; s.on('etat', x => { e.etat = x })
    assert.ok((await emit(s, 'enfant:entrer', { code: code.toLowerCase() })).ok)
    const r = await emit(s, 'enfant:avatar', { avatar: av }); assert.ok(r.ok); e.pid = r.pid
    enfants.push(e)
  }
  assert.equal((await emit(enfants[1].s, 'enfant:avatar', { avatar: 'renard' })).ok, false, 'avatar en double refusé')
  const intrus = await cnx()
  assert.equal((await emit(intrus, 'enfant:entrer', { code: 'ZZZZ' })).ok, false, 'mauvais code refusé')

  await emit(t, 'tuteur:question', { texte: 'snowman ?', choix: ['bonhomme', 'flocon', 'mitaine'], bonne: 0 })
  await att(50)
  const q = enfants[0].etat.question
  assert.equal(q.texte, 'snowman ?'); assert.ok(!('bonne' in q) && q.revele === null, 'bonne réponse cachée aux enfants')

  assert.ok((await emit(enfants[0].s, 'enfant:repondre', { qid: q.id, c: 0 })).ok)
  await att(300)
  assert.ok((await emit(enfants[1].s, 'enfant:repondre', { qid: q.id, c: 0 })).ok)
  assert.ok((await emit(enfants[2].s, 'enfant:repondre', { qid: q.id, c: 2 })).ok)
  assert.equal((await emit(enfants[0].s, 'enfant:repondre', { qid: q.id, c: 1 })).ok, false, 'double réponse refusée')
  await att(50)
  assert.equal(etatT.question.reponses.length, 3)

  // un enfant recharge sa page : nouvelle connexion, même pid
  enfants[2].s.disconnect(); await att(50)
  assert.equal(etatT.joueurs.find(j => j.avatar === 'huard').enLigne, false)
  const s3 = await cnx(); enfants[2] = { s: s3, pid: enfants[2].pid, etat: null }; s3.on('etat', x => { enfants[2].etat = x })
  await emit(s3, 'enfant:entrer', { code, pid: enfants[2].pid }); await att(50)
  assert.equal(enfants[2].etat.moi.avatar, 'huard'); assert.equal(enfants[2].etat.question.maReponse, 2, 'retrouve sa réponse')

  // le tuteur recharge sa page : il reprend la salle avec sa clé
  t.disconnect(); const t2 = await cnx(); t2.on('etat', e => { etatT = e })
  assert.ok((await emit(t2, 'tuteur:reprendre', { code, cle })).ok)
  assert.equal((await emit(intrus, 'tuteur:reprendre', { code, cle: 'mauvaise' })).ok, false, 'pas de prise de contrôle sans clé')

  await emit(t2, 'tuteur:reveler'); await att(50)
  const [a, b, c] = enfants.map(e => e.etat.question.revele.monGain)
  assert.ok(a > b && b > 100 && c === 0, `gains ${a} ${b} ${c}`)
  assert.equal(enfants[0].etat.joueurs[0].avatar, 'renard', 'classement trié')
  assert.equal((await emit(enfants[1].s, 'enfant:repondre', { qid: q.id, c: 0 })).ok, false, 'réponse après révélation refusée')

  await emit(t2, 'tuteur:terminer'); await att(50)
  assert.ok(enfants[0].etat.fini)
  assert.equal((await emit(intrus, 'enfant:entrer', { code })).ok, false, 'salle effacée')
  console.log('OK : toutes les vérifications passent', { code, gains: [a, b, c] })
  ioSrv.close(); server.close(); process.exit(0)
})().catch(e => { console.error('ÉCHEC :', e.message); process.exit(1) })
