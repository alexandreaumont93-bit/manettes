#!/usr/bin/env bash
# Clic droit dans Nautilus, menu Scripts : « Manettes : brancher » ou « Manettes : retirer » sur une ou plusieurs séances HTML.
# Installé par des liens dans ~/.local/share/nautilus/scripts ; pour enlever le menu, supprimer ces deux liens.
ICI="$(dirname "$(readlink -f "$0")")"
MODE=""
case "$(basename "$0")" in *retirer*) MODE="--retirer" ;; esac
FICHIERS=()
while IFS= read -r f; do [ -n "$f" ] && FICHIERS+=("$f"); done <<< "$NAUTILUS_SCRIPT_SELECTED_FILE_PATHS"
if [ ${#FICHIERS[@]} -eq 0 ]; then notify-send "Manettes" "Sélectionne une séance HTML d'abord."; exit 1; fi
SORTIE="$(python3 "$ICI/brancher_manettes.py" $MODE "${FICHIERS[@]}" 2>&1)"
notify-send "Manettes" "$SORTIE"
