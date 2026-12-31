#!/bin/sh
# Inspect the actual artifact, independent of the live-build working tree.
set -eu
cd "$(dirname "$0")/.."
iso=build/displayos-amd64.hybrid.iso
(cd build && sha256sum -c displayos-amd64.hybrid.iso.sha256)
catalog=$(xorriso -indev "$iso" -report_el_torito plain 2>/dev/null)
echo "$catalog" | grep 'boot img .*BIOS.* y '
echo "$catalog" | grep 'boot img .*UEFI.* y '
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
xorriso -osirrox on -indev "$iso" \
    -extract /live/filesystem.squashfs "$temp/root.squashfs" \
    -extract /install/preseed.cfg "$temp/preseed.cfg" \
    -extract /install/vmlinuz "$temp/installer-kernel" \
    -extract /install/initrd.gz "$temp/installer-initrd"
cmp iso/preseed.cfg "$temp/preseed.cfg"
unsquashfs -no-progress -d "$temp/root" "$temp/root.squashfs" \
    opt/displayos etc/passwd etc/displayos etc/ssh etc/systemd/system
diff -r apps/example "$temp/root/opt/displayos/apps/example"
test "$(ls -A "$temp/root/opt/displayos/apps")" = example
cmp launcher.py "$temp/root/opt/displayos/launcher.py"
cmp sway.conf "$temp/root/opt/displayos/sway.conf"
test -s "$temp/root/opt/displayos/cog-pointer.so"
cmp remote/remote.py "$temp/root/opt/displayos/remote.py"
cmp remote/protocol.py "$temp/root/opt/displayos/protocol.py"
# A normal user in the image would prevent Debian from creating the admin.
awk -F: '$1 == "displayos" && $3 > 0 && $3 < 1000 {found=1}
         $3 >= 1000 && $3 < 60000 {regular=1}
         END {exit !found || regular}' "$temp/root/etc/passwd"
test -z "$(find "$temp/root/etc" \( -name 'ssh_host_*' -o -name host -o -name authorized_keys \) -print)"
for unit in ssh.service ssh.socket displayos-ssh.service; do
    test -z "$(find "$temp/root/etc/systemd/system" -path "*.wants/$unit" -print)"
done
for source in remote/*.py; do
    cmp "$source" "$temp/root/opt/displayos/${source##*/}"
done
for source in frontend/live.html frontend/style.css frontend/model.js frontend/input.js frontend/keyboard.js frontend/bridge.js frontend/device.js frontend/manager.js frontend/live.js frontend/assets/*; do
    cmp "$source" "$temp/root/opt/displayos/$source"
done
test ! -f "$temp/root/opt/displayos/frontend/demo.js"
echo 'DisplayOS ISO checks passed'
