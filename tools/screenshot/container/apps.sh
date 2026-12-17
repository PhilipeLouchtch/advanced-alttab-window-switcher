#!/bin/bash
# Runs as user "demo": opens the app windows shown in the screenshot.
export XDG_RUNTIME_DIR=/tmp/xdg-demo WAYLAND_DISPLAY=wayland-0
export DBUS_SESSION_BUS_ADDRESS=$(cat /tmp/session-bus)
export GDK_BACKEND=wayland GSK_RENDERER=cairo GTK_A11Y=none

D=$HOME/Documents
mkdir -p "$D" "$HOME/Pictures" "$HOME/Downloads"
for f in "windowSwitcherPopup.js" "switcherList.js" "inputHandler.js" "meeting-notes.txt" "todo.md" \
         "Quarterly report – sales and marketing overview 2026 Q4 (draft for review).md" \
         "Trip planning – Lisbon and Porto, April 2027.md"; do
    printf 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.\nSed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\n' > "$D/$f"
done
cd "$D"

# one window at a time, so they open in a predictable order
open() { (setsid "$@" >> /tmp/apps.log 2>&1 &); sleep 2.5; }
open nautilus --new-window "$HOME"
open gnome-calculator
open gnome-system-monitor
open gnome-text-editor --standalone "$D/Quarterly report – sales and marketing overview 2026 Q4 (draft for review).md"
open kgx
open gnome-characters
open gnome-text-editor --standalone "$D/switcherList.js"
open gnome-clocks
open nautilus --new-window /usr/share/backgrounds
open gnome-text-editor --standalone "$D/meeting-notes.txt"
open kgx
open gnome-text-editor --standalone "$D/todo.md"
open nautilus --new-window "$D"
open gnome-text-editor --standalone "$D/inputHandler.js"
open kgx
open gnome-text-editor --standalone "$D/Trip planning – Lisbon and Porto, April 2027.md"
open nautilus --new-window "$HOME/Downloads"
open gnome-text-editor --standalone "$D/windowSwitcherPopup.js"
open kgx
open nautilus --new-window "$HOME/Pictures"
