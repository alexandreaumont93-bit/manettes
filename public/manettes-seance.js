// Manettes dans une séance générée (moteur v2, qui expose window.__seance).
// Chargé à la demande par le petit chargeur que brancher_manettes.py ajoute à la séance :
// tant qu'on ne clique pas sur « Manettes », la séance fonctionne exactement comme avant.
//
// Ce que ça fait :
//  • Étape « question » (choix multiples) : envoyée aux manettes en arrivant dessus.
//  • Étape « photo mystère » : envoyée avec 4 choix de mots tirés de la séance (sans la photo).
//  • Quand le tuteur clique la bonne réponse dans la séance (ou « On a trouvé ! »), les manettes révèlent.
//  • Autres étapes, accueil, écrans d'ouverture : les apprenants voient l'écran d'attente.
// Le panneau ne montre QUI a répondu qu'après la révélation, jamais QUOI avant : il passe en partage d'écran.
(function () {
  'use strict'
  if (window.ManettesSeance) { window.ManettesSeance.basculer(); return }
  const SCRIPT = document.currentScript
  const SERVEUR = SCRIPT && SCRIPT.src ? new URL(SCRIPT.src).origin : 'https://manettes.onrender.com'
  const $ = (s, r) => (r || document).querySelector(s)
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)]
  const EMOJI = { renard: '🦊', castor: '🦫', huard: '🐦', orignal: '🫎', ours: '🐻', raton: '🦝', loup: '🐺', hibou: '🦉' }
  const S = window.__seance
  const btn = $('#manettes-btn')

  // ── Style ───────────────────────────────────────────────────────────────
  const css = document.createElement('style')
  css.textContent = `
  #manettes-btn.ok::before, #manettes-btn.ko::before { content:''; display:inline-block; width:.6em; height:.6em; border-radius:50%; margin-right:.4em; vertical-align:middle; }
  #manettes-btn.ok::before { background:#5cb85c; } #manettes-btn.ko::before { background:#d9534f; }
  #manettes-panneau { position:fixed; top:3.4rem; right:.6rem; width:19rem; z-index:9000; background:rgba(12,20,36,.96); color:#f3ecd9;
    border:1px solid rgba(242,193,78,.5); border-radius:.8rem; padding:.7rem .8rem; font:14px/1.35 system-ui,sans-serif; box-shadow:0 6px 24px rgba(0,0,0,.5); }
  #manettes-panneau[hidden] { display:none; }
  #manettes-panneau .mp-code { font-size:1.9rem; font-weight:700; letter-spacing:.25rem; color:#f2c14e; }
  #manettes-panneau .mp-lien { font-family:monospace; font-size:.85rem; word-break:break-all; opacity:.85; }
  #manettes-panneau ul { list-style:none; margin:.5rem 0; padding:0; }
  #manettes-panneau li { display:flex; justify-content:space-between; align-items:center; font-size:1.15rem; padding:.1rem .3rem; border-radius:.4rem; }
  #manettes-panneau li.hors { opacity:.4; }
  #manettes-panneau .st { font-size:.95rem; min-width:4.5rem; text-align:right; }
  #manettes-panneau .st.juste { color:#7ed67e; } #manettes-panneau .st.faux { color:#ef7b78; }
  #manettes-panneau .mp-q { font-size:.9rem; opacity:.9; margin:.3rem 0; min-height:1.2em; }
  #manettes-panneau .mp-actions { display:flex; flex-wrap:wrap; gap:.3rem; margin-top:.4rem; }
  #manettes-panneau button { font:inherit; font-size:.85rem; padding:.3rem .55rem; border:none; border-radius:.4rem; background:#2a3b5c; color:#f3ecd9; cursor:pointer; }
  #manettes-panneau button.principal { background:#f2c14e; color:#1b1b1b; }
  #manettes-panneau .mp-err { color:#ef7b78; font-size:.85rem; }
  `
  document.head.appendChild(css)

  // ── Panneau ─────────────────────────────────────────────────────────────
  const P = document.createElement('div')
  P.id = 'manettes-panneau'
  P.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline">
      <span>Salle <span class="mp-code">····</span></span>
      <button type="button" data-a="reduire" title="Cacher le panneau (le bouton Manettes le rouvre)">Cacher</button>
    </div>
    <div class="mp-lien"></div>
    <div class="mp-actions"><button type="button" data-a="copier" class="principal">Copier le lien</button></div>
    <ul class="mp-joueurs"></ul>
    <div class="mp-q"></div>
    <div class="mp-actions">
      <button type="button" data-a="envoyer" title="Envoyer l'étape à l'écran aux manettes (même déjà envoyée)">Envoyer l'étape</button>
      <button type="button" data-a="reveler">Révéler</button>
      <button type="button" data-a="attente">Écran d'attente</button>
      <button type="button" data-a="auto"></button>
      <button type="button" data-a="terminer" title="Montre le classement final aux apprenants et efface la salle">Terminer</button>
    </div>
    <div class="mp-err"></div>`
  document.body.appendChild(P)
  // Comme la barre de la séance : un clic ne donne pas le focus, donc Espace ne relance jamais un bouton du panneau.
  P.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault() })
  const err = t => { $('.mp-err', P).textContent = t || '' }

  // ── Lecture de la séance ────────────────────────────────────────────────
  const propre = n => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '')
  const melanger = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
  const VOCAB = [...new Set($$('.etape.carte .mot, .etape.mystere .mot, .mcarte .mot').map(propre).filter(Boolean))]

  const enJeu = () => S && S.vue === 'jeu'
  const cleEtape = () => (enJeu() ? S.cour + ':' + S.pos[S.cour] : 'hors-jeu:' + (S ? S.vue : ''))
  const etapeCourante = () => (enJeu() ? S.etapes[S.cour][S.pos[S.cour]] : null)

  function decrire (el) {
    if (!el) return null
    const t = el.dataset.type
    if (t === 'question') {
      const boutons = $$('button.choix', el)
      if (boutons.length < 2) return null
      let zone = $('.extrait', el) || $('.phrase', el)
      if (zone) { zone = zone.cloneNode(true); $$('.plus-tard', zone).forEach(x => { x.textContent = '…' }) }
      return {
        texte: propre(zone), choix: boutons.map(propre), bonne: boutons.findIndex(b => b.classList.contains('juste')),
        img: $('img.mini, img.illustration', el), fait: () => !!$('button.choix.bon', el),
      }
    }
    if (t === 'mystere') {
      const bon = propre($('.mot', el))
      if (!bon) return null
      const choix = melanger([bon, ...melanger(VOCAB.filter(m => m !== bon)).slice(0, 3)])
      return { texte: propre($('.q', el)) || 'C’est quoi ?', choix, bonne: choix.indexOf(bon), img: null, fait: () => el.classList.contains('trouve') }
    }
    return null
  }

  // Image réduite (480 px) à partir de la copie intégrée à la séance : une image lue en file:// ne passe pas par un canevas.
  const cacheImg = new Map()
  function imageReduite (img) {
    return new Promise(ok => {
      if (!img) return ok(null)
      let src = null
      try { if (img.dataset.embed && typeof SEANCE_IMAGES_EMBARQUEES !== 'undefined') src = SEANCE_IMAGES_EMBARQUEES[img.dataset.embed] || null } catch (e) {}
      if (!src && img.src && img.src.startsWith('data:')) src = img.src
      if (!src) return ok(null)
      if (cacheImg.has(src)) return ok(cacheImg.get(src))
      const im = new Image()
      im.onload = () => {
        try {
          const r = Math.min(1, 480 / im.naturalWidth), c = document.createElement('canvas')
          c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r)
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height)
          const d = c.toDataURL('image/jpeg', 0.75); cacheImg.set(src, d); ok(d)
        } catch (e) { ok(null) }
      }
      im.onerror = () => ok(null)
      im.src = src
    })
  }

  // ── Connexion et boucle ─────────────────────────────────────────────────
  let m = null, etat = null, auto = true, envoyee = null, derniereCle = null, occupe = false, envoyees = new Set()
  const cleEnv = () => 'manettes-envoyees:' + (m && m.code)
  const sauverEnv = () => { try { sessionStorage.setItem(cleEnv(), JSON.stringify([...envoyees])) } catch (e) {} }
  const lireEnv = () => { try { envoyees = new Set(JSON.parse(sessionStorage.getItem(cleEnv()) || '[]')) } catch (e) { envoyees = new Set() } }

  async function envoyer (el, cle) {
    const d = decrire(el)
    if (!d) { err('Cette étape ne se joue pas aux manettes.'); return false }
    const image = await imageReduite(d.img)
    const r = await m.question({ texte: d.texte, choix: d.choix, bonne: d.bonne >= 0 ? d.bonne : null, image })
    if (!r.ok) { err('Envoi refusé (' + (r.erreur || 'serveur') + ').'); return false }
    envoyee = { cle, d, revelee: false, etaitFait: d.fait() };   // déjà résolue à l'envoi : on révèle à la main envoyees.add(cle); sauverEnv(); err('')
    return true
  }

  async function tic () {
    if (!m || occupe || !m.socket.connected) return
    occupe = true
    try {
      // 1) La bonne réponse vient d'être trouvée dans la séance : on révèle aux manettes.
      if (envoyee && !envoyee.revelee && !envoyee.etaitFait && envoyee.d.fait()) { envoyee.revelee = true; await m.reveler() }
      // 2) Nouvelle étape à l'écran.
      const cle = cleEtape()
      if (cle === derniereCle) return
      derniereCle = cle
      if (!auto) return
      const el = etapeCourante(), d = decrire(el)
      if (d && !d.fait() && !envoyees.has(cle)) await envoyer(el, cle)
      else if (!envoyee || envoyee.cle !== cle) { envoyee = null; if (etat && etat.question) await m.effacer() }
    } finally { occupe = false }
  }

  function dessiner () {
    const e = etat
    $('.mp-code', P).textContent = (e && e.code) || '····'
    $('.mp-lien', P).textContent = m && m.code ? m.lien() : ''
    $('[data-a=auto]', P).textContent = 'Envoi auto : ' + (auto ? 'oui' : 'non')
    btn.textContent = 'Manettes' + (e && e.code ? ' · ' + e.code : '')
    btn.classList.toggle('ok', !!(m && m.socket.connected)); btn.classList.toggle('ko', !(m && m.socket.connected))
    if (!e) return
    const q = e.question
    const rep = new Map(q ? q.reponses.map(r => [r.avatar, r]) : [])
    $('.mp-joueurs', P).innerHTML = e.joueurs.map(j => {
      const r = rep.get(j.avatar)
      let st = ''
      if (q && q.revele) st = r ? (r.c === q.bonne ? `<span class="st juste">✓ +${r.gain}</span>` : '<span class="st faux">✗</span>') : '<span class="st">·</span>'
      else if (q) st = `<span class="st">${r ? 'répondu' : '…'}</span>`
      return `<li class="${j.enLigne ? '' : 'hors'}"><span>${EMOJI[j.avatar] || '?'} <b>${j.points}</b></span>${st}</li>`
    }).join('') || '<li style="font-size:.9rem;opacity:.8">En attente des apprenants…</li>'
    $('.mp-q', P).textContent = !q ? 'Manettes : écran d’attente'
      : q.revele ? 'Révélée : ' + q.choix[q.bonne]
        : q.reponses.length + ' / ' + e.joueurs.length + ' ont répondu'
  }

  // ── Boutons ─────────────────────────────────────────────────────────────
  const basculer = () => { P.hidden = !P.hidden }
  P.addEventListener('click', async ev => {
    const b = ev.target.closest('button[data-a]'); if (!b || !m) return
    const a = b.dataset.a
    if (a === 'reduire') P.hidden = true
    if (a === 'copier') {
      try { await navigator.clipboard.writeText(m.lien()); b.textContent = 'Copié !' } catch (e) { b.textContent = 'Copie impossible' }
      setTimeout(() => { b.textContent = 'Copier le lien' }, 1500)
    }
    if (a === 'envoyer') { const el = etapeCourante(); if (el) await envoyer(el, cleEtape()); else err('Ouvre d’abord une activité.') }
    if (a === 'reveler') { const r = await m.reveler(); if (!r.ok) err('Rien à révéler.'); else if (envoyee) envoyee.revelee = true }
    if (a === 'attente') { envoyee = null; await m.effacer() }
    if (a === 'auto') { auto = !auto; derniereCle = null; dessiner() }
    if (a === 'terminer') {
      if (b.dataset.arme !== '1') { b.dataset.arme = '1'; b.textContent = 'Sûr ? Recliquer'; setTimeout(() => { b.dataset.arme = ''; b.textContent = 'Terminer' }, 3500); return }
      b.dataset.arme = ''; b.textContent = 'Terminer'
      await m.terminer(); envoyee = null; etat = null; envoyees = new Set()
      const s = await m.ouvrir({ nouvelle: true }); lireEnv(); derniereCle = null
      err('Partie terminée. Nouvelle salle : ' + s.code + ' (le lien a changé).')
    }
  })

  // ── Démarrage ───────────────────────────────────────────────────────────
  window.ManettesSeance = { basculer, get manettes () { return m }, decrire, etapeCourante }
  btn.disabled = false
  if (!S) { err('Cette séance n’utilise pas le moteur v2 : l’envoi automatique est impossible.'); auto = false }

  const charger = src => new Promise((ok, ko) => {
    if (window.Manettes) return ok()
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('injoignable')); document.head.appendChild(s)
  })
  charger(SERVEUR + '/manettes-hote.js')
    .then(() => window.Manettes.connecter({ serveur: SERVEUR }))
    .then(async api => {
      m = api
      m.surEtat(e => { etat = e; dessiner() })
      m.surConnexion(() => dessiner())
      await m.ouvrir(); lireEnv(); dessiner()
      setInterval(tic, 250)
    })
    .catch(() => { err('Serveur des manettes injoignable. Réessaie dans une minute.'); btn.classList.add('ko') })
  dessiner()
})()
