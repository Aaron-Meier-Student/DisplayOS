#!/bin/sh
set -eu
cd "$(dirname "$0")"
iso=build/displayos-amd64.hybrid.iso
disk=displayos-test.qcow2
mode=${1:-live}
case "$mode" in
    live) set -- -cdrom "$iso" -boot order=d ;;
    install)
        if [ ! -e "$disk" ]; then
            qemu-img create -f qcow2 "$disk" 12G
        fi
        set -- -drive "file=$disk,format=qcow2,if=virtio" -cdrom "$iso" -boot once=d
        ;;
    disk) set -- -drive "file=$disk,format=qcow2,if=virtio" ;;
    *) echo "Usage: $0 [live|install|disk]" >&2; exit 1 ;;
esac
exec qemu-system-x86_64 -machine accel=kvm:tcg -m 2048 -smp 2 \
    -vga virtio -nic none "$@"
