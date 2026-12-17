# Ubuntu with GNOME Shell and a few GNOME apps, for taking the README screenshot
# in a headless GNOME Shell session. Built by generate.sh.
FROM ubuntu:26.10

# Optional, for networks that only allow HTTPS through a proxy:
# HTTPS_PROXY is used for apt, and any *.crt in certs/ is trusted by apt.
ARG HTTPS_PROXY=
COPY certs/ /tmp/certs/

RUN set -e; \
    if [ -n "$HTTPS_PROXY" ]; then \
        sed -i 's|http://|https://|g' /etc/apt/sources.list.d/ubuntu.sources; \
        printf 'Acquire::https::Proxy "%s";\n' "$HTTPS_PROXY" > /etc/apt/apt.conf.d/90proxy; \
        if ls /tmp/certs/*.crt >/dev/null 2>&1; then \
            cat /tmp/certs/*.crt > /tmp/extra-ca.crt; \
            echo 'Acquire::https::CaInfo "/tmp/extra-ca.crt";' >> /etc/apt/apt.conf.d/90proxy; \
        fi; \
    fi; \
    apt-get update -qq; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
        ca-certificates gnome-shell gnome-shell-common ubuntu-session gjs dbus-daemon dbus-x11 libglib2.0-bin procps \
        yaru-theme-gnome-shell yaru-theme-gtk yaru-theme-icon fonts-ubuntu ubuntu-wallpapers adwaita-icon-theme \
        gnome-text-editor gnome-calculator nautilus gnome-system-monitor gnome-characters gnome-console gnome-clocks \
        > /dev/null; \
    rm -f /etc/apt/apt.conf.d/90proxy /tmp/extra-ca.crt; \
    rm -rf /var/lib/apt/lists/* /tmp/certs; \
    useradd -m demo
