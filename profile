if [ "$(id -un)" = displayos ] && [ "$(tty)" = /dev/tty1 ]; then
    setterm --blank 0 --powersave off 2>/dev/null || true
    exec /usr/local/bin/displayos boot
fi
