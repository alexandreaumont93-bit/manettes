#!/usr/bin/env python3
"""Branche (ou débranche) les manettes dans une séance HTML générée.

Ajoute juste avant </body> un petit chargeur : un bouton « Manettes » dans la barre
du haut. Tant qu'on ne clique pas dessus, la séance fonctionne exactement comme avant.
Au clic, le module est chargé depuis le serveur des manettes (toujours la dernière version).
Le chargeur réveille aussi le serveur dès l'ouverture de la séance (Render gratuit dort).

Usage : brancher_manettes.py [--retirer] seance.html [autre.html ...]
Relancer sur un fichier déjà branché remplace le bloc (aucun doublon).
"""
import re
import sys
from pathlib import Path

import os
SERVEUR = os.environ.get('MANETTES_SERVEUR', 'https://manettes.onrender.com')
DEBUT, FIN = '<!-- manettes:debut -->', '<!-- manettes:fin -->'
BLOC = DEBUT + '''
<script>
// Manettes (jeux de tutorat) : bouton « Manettes » ; ajouté par brancher_manettes.py, retirable par le même outil.
(function () {
  var SERVEUR = '%s';
  try { fetch(SERVEUR + '/sante', { mode: 'no-cors', cache: 'no-store' }).catch(function () {}); } catch (e) {}   // réveil du serveur
  function poser() {
    if (document.getElementById('manettes-btn')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'manettes-btn'; b.textContent = 'Manettes';
    b.title = 'Ouvrir une salle : les apprenants répondent depuis leur appareil';
    var barre = document.getElementById('barre');
    if (barre) barre.appendChild(b); else { b.style.cssText = 'position:fixed;top:.5rem;right:.5rem;z-index:9000'; document.body.appendChild(b); }
    b.addEventListener('click', function () {
      if (window.ManettesSeance) { window.ManettesSeance.basculer(); return; }
      b.disabled = true; b.textContent = 'Manettes : réveil du serveur…';
      var s = document.createElement('script');
      s.src = SERVEUR + '/manettes-seance.js?v=' + Date.now();
      s.onerror = function () { b.disabled = false; b.textContent = 'Manettes : serveur injoignable, recliquer'; };
      document.head.appendChild(s);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poser); else poser();
})();
</script>
''' % SERVEUR + FIN


def traiter(chemin: Path, retirer: bool) -> str:
    html = chemin.read_text(encoding='utf-8')
    sans = re.sub(r'\n?' + re.escape(DEBUT) + r'.*?' + re.escape(FIN), '', html, flags=re.S)
    if retirer:
        if sans == html:
            return 'pas branchée'
        chemin.write_text(sans, encoding='utf-8')
        return 'manettes retirées'
    i = sans.lower().rfind('</body>')
    if i < 0:
        raise ValueError('pas de </body>')
    chemin.write_text(sans[:i] + BLOC + '\n' + sans[i:], encoding='utf-8')
    return 'manettes branchées' if sans == html else 'manettes mises à jour'


def main(args):
    retirer = '--retirer' in args
    fichiers = [Path(a) for a in args if a != '--retirer']
    if not fichiers:
        print(__doc__)
        return 2
    code = 0
    for f in fichiers:
        try:
            print(f'{f.name} : {traiter(f, retirer)}')
        except Exception as e:
            print(f'{f.name} : ERREUR, {e}')
            code = 1
    return code


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
