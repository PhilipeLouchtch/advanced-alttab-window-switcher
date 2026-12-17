#!/bin/bash
# Runs as user "demo" inside dbus-run-session: installs the extension from the
# mounted repository, applies the settings shown in the screenshot and starts
# a headless GNOME Shell with the Ubuntu session.
set -e
export XDG_RUNTIME_DIR=/tmp/xdg-demo
mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"

UUID=advanced-alt-tab@G-dH.github.com
EXT=$HOME/.local/share/gnome-shell/extensions/$UUID
rm -rf "$EXT"; mkdir -p "$EXT"
cp -r /ext-src/extension.js /ext-src/prefs.js /ext-src/metadata.json /ext-src/stylesheet.css /ext-src/schemas /ext-src/src "$EXT/"
glib-compile-schemas "$EXT/schemas"
export GSETTINGS_SCHEMA_DIR=$EXT/schemas:/usr/share/glib-2.0/schemas

gsettings set org.gnome.shell enabled-extensions "['$UUID']"
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell.extensions.advanced-alt-tab-window-switcher switcher-popup-multi-row true
gsettings set org.gnome.shell.extensions.advanced-alt-tab-window-switcher switcher-popup-max-columns 5
gsettings set org.gnome.desktop.wm.keybindings switch-applications "[]"
gsettings set org.gnome.desktop.wm.keybindings switch-windows "['<Alt>Tab']"
gsettings set org.gnome.desktop.background picture-uri "file:///usr/share/backgrounds/Stonking_Stingray_Wallpaper_Light_3840x2160.png"
gsettings set org.gnome.desktop.interface gtk-theme Yaru
gsettings set org.gnome.desktop.interface icon-theme Yaru
gsettings set org.gnome.desktop.interface font-name "Ubuntu Sans 11"
gsettings set org.gnome.desktop.interface monospace-font-name "Ubuntu Sans Mono 13"

echo "$DBUS_SESSION_BUS_ADDRESS" > /tmp/session-bus
export XDG_CURRENT_DESKTOP=ubuntu:GNOME XDG_SESSION_DESKTOP=ubuntu
# --unsafe-mode allows the Eval and Screenshot D-Bus calls used by capture.sh
exec gnome-shell --mode=ubuntu --headless --wayland --no-x11 --unsafe-mode --virtual-monitor 1920x1080
