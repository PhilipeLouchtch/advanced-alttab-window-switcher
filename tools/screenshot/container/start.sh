#!/bin/bash
# Runs as root in the container: starts the system bus, then GNOME Shell as user "demo".
set -e
# GNOME Shell needs systemd-logind when this directory exists; without it,
# it uses a stand-in that works without systemd.
rm -rf /run/systemd/seats
mkdir -p /run/dbus
# its warnings about users of services not installed here are harmless
dbus-daemon --system --fork 2> /dev/null

su demo -c '(dbus-run-session -- /opt/aatws/session.sh > /tmp/shell.log 2>&1 &)'
for _ in $(seq 1 60); do
    grep -q "GNOME Shell started" /tmp/shell.log 2>/dev/null && exit 0
    sleep 1
done
echo "GNOME Shell did not start, log:" >&2
cat /tmp/shell.log >&2
exit 1
