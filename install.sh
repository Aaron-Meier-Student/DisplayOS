#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Run sudo sh install.sh"; exit 1; }
. /etc/os-release
if [ "$ID" != debian ] || [ "$VERSION_ID" != 13 ]; then
    echo "Requires Debian 13" >&2
    exit 1
fi

base=/opt/displayos
if id displayos >/dev/null 2>&1 && [ ! -f "$base/.managed" ]; then
    echo "Existing displayos account, refusing to take it over."
    exit 1
fi
if [ "${1:-}" != --image ]; then
    apt-get update
    xargs apt-get install -y --no-install-recommends gcc libc6-dev libwpe-1.0-dev < packages.list
fi
install -d "$base" "$base/apps"
if ! id displayos >/dev/null 2>&1; then
    # Debian Installer skips admin creation if any regular account exists.
    if [ "${1:-}" = --image ]; then
        useradd --system --user-group -m -s /bin/sh displayos
    else
        useradd -m -s /bin/sh displayos
    fi
fi
touch "$base/.managed"
install -m 755 launcher.py "$base/launcher.py"
install -m 644 sway.conf "$base/sway.conf"
if [ "${1:-}" = --image ]; then
    install -m 644 cog-pointer.so "$base/"
else
    cc -shared -fPIC -O2 -I/usr/include/wpe-1.0 cog-pointer.c -ldl -o "$base/cog-pointer.so"
fi
install -m 644 remote/*.py "$base/"
install -d "$base/frontend"
install -m 644 frontend/live.html frontend/style.css frontend/model.js frontend/input.js \
    frontend/keyboard.js frontend/bridge.js frontend/device.js frontend/manager.js frontend/live.js "$base/frontend/"
cp -R frontend/assets "$base/frontend/"
chown -R root:root "$base/frontend"
install -m 440 remote/displayos.sudoers /etc/sudoers.d/displayos
usermod -aG audio,video,plugdev,netdev displayos
install -D -m 644 remote/sshd_config /etc/displayos/sshd_config
install -m 644 remote/*.service /etc/systemd/system/
ln -sfn "$base/launcher.py" /usr/local/bin/displayos
for folder in apps/*; do
    [ -f "$folder/app.json" ] || continue
    cp -R "$folder" "$base/apps/"
    chown -R root:root "$base/$folder"
    chmod -R u=rwX,go=rX "$base/$folder"
done
install -d -o displayos -g displayos -m 750 /var/lib/displayos
install -m 644 profile /etc/profile.d/displayos.sh
install -D -m 644 getty.conf /etc/systemd/system/getty@tty1.service.d/displayos.conf
if [ "${1:-}" != --image ]; then
    systemctl daemon-reload
fi
systemctl enable getty@tty1.service NetworkManager.service
echo "DisplayOS installed. Reboot to start on tty1."
