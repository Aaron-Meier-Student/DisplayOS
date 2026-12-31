#!/bin/sh
set -eu
cd "$(dirname "$0")"
. /etc/os-release
if [ "$ID" != debian ] || [ "$VERSION_ID" != 13 ] || [ "$(dpkg --print-architecture)" != amd64 ]; then
    echo "Build on Debian 13 amd64." >&2
    exit 1
fi
if [ "$(id -u)" != 0 ]; then
    echo "Run sudo sh build-iso.sh" >&2
    exit 1
fi
for tool in cc lb debootstrap wget file xorriso mksquashfs; do
    command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done

# On WSL, udev in the build chroot can assign the guest kvm GID to
# the host device. Restore its original group on exit, including failures.
if [ -c /dev/kvm ]; then
    kvm_gid=$(stat -c %g /dev/kvm)
    trap 'if [ -c /dev/kvm ] && [ "$(stat -c %g /dev/kvm)" != "$kvm_gid" ]; then chgrp "$kvm_gid" /dev/kvm; fi' EXIT
fi

mkdir -p build
cd build
if [ -f config/common ]; then
    lb clean
    # Regenerate configuration and staged apps, keeping the package cache.
    rm -rf config
fi
sh ../iso/configure.sh
lb build
sha256sum displayos-amd64.hybrid.iso > displayos-amd64.hybrid.iso.sha256
