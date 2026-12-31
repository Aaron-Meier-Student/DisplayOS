#!/bin/sh
set -eu
lb config --ignore-system-defaults \
    --distribution trixie --architectures amd64 \
    --binary-images iso-hybrid --bootloaders "syslinux grub-efi" \
    --image-name displayos --iso-volume DISPLAYOS --iso-application DisplayOS \
    --debian-installer live --debian-installer-gui false \
    --bootappend-install "file=/cdrom/install/preseed.cfg" \
    --bootappend-live "boot=live quiet" \
    --apt-recommends false --apt-indices false --apt-source-archives false \
    --firmware-chroot false --firmware-binary false --memtest none \
    --chroot-squashfs-compression-type zstd \
    --parent-mirror-debian-installer https://deb.debian.org/debian \
    --mirror-debian-installer https://deb.debian.org/debian \
    --mirror-bootstrap http://deb.debian.org/debian \
    --mirror-chroot-security http://deb.debian.org/debian-security

# DisplayOS manages tty1 itself. Avoid live-config creating another login.
cat > config/package-lists/live.list.chroot <<'PACKAGES'
live-boot live-boot-initramfs-tools systemd-sysv
openssh-server sudo locales console-setup keyboard-configuration
PACKAGES
cp ../packages.list config/package-lists/displayos.list.chroot
cp ../iso/preseed.cfg config/preseed/displayos.cfg.installer
cp ../iso/*.hook.* config/hooks/live/
mkdir -p config/displayos/apps
cc -shared -fPIC -O2 -I/usr/include/wpe-1.0 ../cog-pointer.c -ldl -o config/displayos/cog-pointer.so
cp ../sway.conf ../install.sh ../launcher.py ../profile ../getty.conf config/displayos/
cp -R ../frontend ../remote config/displayos/
cp -R ../apps/example config/displayos/apps/
