#!/bin/bash
# Runs as user "demo": presses Alt+Tab with a virtual keyboard, keeps Alt held
# so the switcher stays open, and saves a screenshot to $1.
set -e
OUT=${1:-/tmp/screenshot.png}
export DBUS_SESSION_BUS_ADDRESS=$(cat /tmp/session-bus)

shell_eval() {
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
        --method org.gnome.Shell.Eval "$1"
}

# close the overview and dismiss notifications such as "Screen Lock disabled"
shell_eval "Main.overview.hide(); Main.messageTray.getSources().forEach(s => s.destroy()); true" > /dev/null
sleep 2

shell_eval "
    const Clutter = imports.gi.Clutter;
    const seat = global.stage.context.get_backend().get_default_seat();
    const kbd = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    global._aatwsScreenshotKeyboard = kbd;
    const t = GLib.get_monotonic_time();
    kbd.notify_keyval(t, Clutter.KEY_Alt_L, Clutter.KeyState.PRESSED);
    kbd.notify_keyval(t + 1000, Clutter.KEY_Tab, Clutter.KeyState.PRESSED);
    kbd.notify_keyval(t + 2000, Clutter.KEY_Tab, Clutter.KeyState.RELEASED);
    true" > /dev/null
# wait for the popup to fade in
sleep 2

gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
    --method org.gnome.Shell.Screenshot.Screenshot false false "$OUT" > /dev/null
echo "Saved $OUT"
