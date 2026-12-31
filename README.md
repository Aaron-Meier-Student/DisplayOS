# DisplayOS

**A dedicated screen for one everyday task.** Created by MechanicManAaron.

[Download a release](https://github.com/Aaron-Meier-Student/DisplayOS/releases) · [Package guide](PACKAGES.md) · [Interface preview](frontend/README.md)

DisplayOS turns a computer running Debian 13 into a dedicated display or
touchscreen. After setup it opens one app automatically. There is no desktop to navigate
and no need for the person using the display to sign in or find the right icon.

## Why DisplayOS exists

Everyday devices can be hard to use when getting to one useful feature takes
several steps. DisplayOS started as a way to put that feature directly in
front of someone. An early project was a calendar. A display like that can
show today's appointments and the next thing to do, with large controls
and no unrelated menus.

A family member, caregiver or developer can make a small app around the
person's routine. Local HTML, CSS and JavaScript are enough to get started.
A trusted administrator can maintain the device from another computer.

The only bundled app is an offline input test. Tap **Test input** or press
Enter to check that the counter advances. The calendar is an example of what
you could build. Use a keyboard for Debian installation. The running system provides touch controls.

## Downloads

| Release file | Purpose |
| --- | --- |
| `displayos-amd64.hybrid.iso` | Boot a 64-bit x86 PC from USB or install to disk |
| `DisplayOS-Manager.exe` | Pair and manage devices from Windows x64 |
| Matching `.sha256` files | Check the downloaded files before use |

On Windows, compare `Get-FileHash .\DisplayOS-Manager.exe` and
`Get-FileHash .\displayos-amd64.hybrid.iso` against the corresponding checksum files.
The Windows build is unsigned. Only run a copy from a source you trust.
The release image targets amd64. ARM boards require a separate image and hardware testing.

## Build a live USB image

Use Debian 13 (trixie) on amd64, a Linux filesystem with several GB free
and an internet connection. From a trusted checkout run

```sh
sudo apt-get update
sudo apt-get install live-build debootstrap ca-certificates wget file xorriso squashfs-tools gcc libc6-dev libwpe-1.0-dev
sudo sh build-iso.sh
(cd build && sha256sum -c displayos-amd64.hybrid.iso.sha256)
```

The output is `build/displayos-amd64.hybrid.iso`. Rebuilding replaces the
generated live-build configuration and image in `build/`. Keep that directory
for build output only. To start with fresh downloads after a Debian point
release, run `(cd build && sudo lb clean --purge)` before rebuilding.

The hybrid image supports legacy BIOS and x86-64 UEFI. It uses Debian main,
without a desktop environment, recommended packages or optional firmware
bundles. Hardware requiring non-free Wi-Fi or graphics firmware may need
additional packages. Only [the input test](apps/example/) is staged for the ISO.

## Try or install DisplayOS

1. Write the ISO as a disk image to a spare USB drive. This erases the USB
   drive. Boot the target computer from it.
2. **Live system** starts automatically after ten seconds. Choose a display
   name and set a six-digit PIN or a password of 10–64 characters. The live
   session uses temporary storage. Settings, pairing and packages disappear
   after reboot.
3. To install, reboot from the USB and select **Start installer**. The text
   installer works offline. Create an administrator with a username other
   than `displayos`. The display account is reserved for automatic login.
4. Choose the target disk carefully. For an empty disk, select guided
   partitioning and all files in one partition. Review the changes before
   confirming writes. Install GRUB on the target disk if prompted.
5. Remove the USB when prompted and reboot. Use Ctrl+Alt+F2 to log in
   with the Debian administrator account. The first installed boot asks
   for a separate DisplayOS credential. There is no default PIN or password.

## Everyday operation

- Tap **Test input** to check the screen. Tap the lock in the lower right
  or press **Ctrl + Shift + M** to request the administrator menu.
- **Security** lets you change the credential and record a shortcut, timed
  hold or two-step sequence. After the beep or visible prompt you have five
  seconds for the second combination. Test a working keyboard shortcut before
  turning off **Dashboard icon in apps** in Settings or Security. Disabling
  shortcuts automatically restores the lock button. If you lose the keyboard,
  a Debian administrator can restore the default shortcuts and appearance
  with `sudo mv /var/lib/displayos/prefs /var/lib/displayos/prefs.backup` and a reboot.
- The Wayland compositor hides the cursor on touch and after three seconds
  without pointer activity. Moving a mouse brings it back. An active mouse
  drag keeps the cursor visible until the button is released.
- The dashboard shows the active app, CPU, memory, storage and recent activity.
  Brightness requires a compatible Linux backlight. Volume requires an ALSA Master mixer.
- **Applications** sets the startup app independently of starting an app now.
  **Plugins** manages background services. **USB drives** scans connected media.
- **Accessibility** controls text size, contrast, motion and keyboard testing.
  Tap a text or numeric field to open its on-screen keyboard. Use **Done** to dismiss it.
- **Terminal** requires a fresh unlock each time. It runs individual shell commands
  as the display user with a 20-second limit. Each command starts a fresh shell.
  Returning to the menu requires another unlock. The UI locks after five minutes of inactivity.
- **Network** uses NetworkManager. For advanced connections run `sudo nmtui`
  from a Debian administrator console.

Keep the Debian administrator credentials available for recovery. To reset
a forgotten UI credential, sign in on tty2 and run the following commands
with physical control of the device. Complete the new setup immediately.

```sh
sudo rm /var/lib/displayos/credential
sudo reboot
```

## Test in QEMU

Run `sh tests/check-iso.sh` to verify the checksum, boot entries, installer
and bundled files before testing. This uses about 1 GiB of temporary space.

Run from a graphical session as a regular user. The helper uses 2 GiB of
RAM, two CPUs, VirtIO graphics and no network. It falls back to software
emulation when KVM is unavailable.

```sh
sudo apt-get install qemu-system-x86 qemu-system-gui qemu-utils
sh qemu.sh live
sh qemu.sh install
sh qemu.sh disk
```

If the installer asks for a network driver, accept **no ethernet card**.

Close each VM before starting the next. Install onto the 12 GiB virtual
disk created at `displayos-test.qcow2`. The install command reuses that disk
on subsequent runs. The final command boots it without the ISO. Check that
both live and installed sessions finish setup, open the input test and require the new credential for administration.

## Install on an existing Debian system

Start with a minimal Debian 13 system with systemd, working graphics drivers,
internet access and an administrator account. Leave the desktop environment
unchecked during Debian setup. From the repository root run

```sh
sudo sh install.sh
sudo reboot
```

The installer enables automatic login on tty1 for the dedicated unprivileged
`displayos` user. It installs Sway, Cog and NetworkManager. Interfaces already
configured in /etc/network/interfaces may still be managed by ifupdown.

## Manage displays from Windows

Remote management starts disabled. Use a trusted IPv4 network.
Use matching beta 2 or newer versions for streamed package transfers.
The manager uploads the ZIP as a binary stream. The display needs room for
the received archive, its unpacked contents and the previous installation
during replacement. Live sessions have less free writable space than installed systems.

1. Open **DisplayOS-Manager.exe** on Windows with Microsoft Edge and the OpenSSH
   Client optional feature installed. Allow discovery only on private networks.
2. On the display, unlock the dashboard, choose **Security → Windows Manager → Pair**.
   Alternatively run `sudo displayos pair` at a Debian admin console.
3. Within two minutes, choose the display in Manager and press **Pair display**.
   Use **Add by IP** if broadcast discovery cannot cross your network.
4. Compare **all four groups** of the code on both screens. Approve on the
   display only when they match and you initiated the connection.
5. Use **Packages → Import package** to add a trusted .dapp or .dplugin, then
   select displays to deploy it. **Manage** starts apps, changes startup selections,
   controls plugins and reboots devices. Select multiple online devices for bulk actions.

Manager checks paired displays in parallel every five seconds. **Discover displays**
requests an immediate status check. New announcements, installed packages and
active apps update automatically, including in the open **Manage** window.
Import, deployment and pairing show progress while you wait.

The device announces its hostname and public key every five seconds during pairing
and while paired. Discovery uses UDP 48221, pairing TCP 48223, and the restricted
OpenSSH endpoint TCP 48222. Do not forward these ports to the Internet.
The ISO disables the general SSH server. Review any existing SSH service separately
when installing on another Debian system.

Pairing replaces the previous manager. Revoke access from Security or run
`sudo displayos unpair`. The manager stores an unencrypted private key, known
devices, Edge profile and package cache in `%USERPROFILE%\.displayos`. Protect that
Windows account and disk. Revoke it on every device if the key is lost.

## Trust and limitations

The UI stores a salted scrypt verifier locally. Browser control requests use
a per-process token on loopback. The manager pins each device's SSH public key
and the device accepts the paired manager key for a forced management command.
See the [OpenSSH server options](https://man.openbsd.org/sshd_config) and
[client host key checks](https://man.openbsd.org/ssh_config#StrictHostKeyChecking).

Only install packages from trusted authors. Packages are unsigned. Native apps,
plugins, the terminal and managed deployments share the display account. That
account can access its files, change the UI credential, initiate pairing and
request power operations. Treat the manager as a trusted administrator.
The touchscreen lock controls everyday access. This system assumes a trusted
physical environment and does not defend against an operator with disk access.
Test on the intended hardware before relying on a display.

## Development and releases

Open `frontend/index.html` to review the offline simulation. Its sample data
and credentials are excluded from the installed interface. Production uses
`frontend/live.html`, the Python loopback service, and Cog in a minimal Sway kiosk
session on Debian. The build compiles `cog-pointer.c` for Cog alone. It converts
Linux mouse button codes to the button numbers WPE expects on press and release
with Debian 13's Cog 0.18.4. Test mouse, touch and dragging when updating Cog.

Run the source checks from the repository root.

```sh
python3 -m unittest discover -s tests
sh tests/check-iso.sh
```

Build the Windows executable with Python 3.12 x64 on Windows.

```powershell
py -3.12 -m pip install pyinstaller==6.22.3
py -3.12 manager/build.py
```

For GitHub Releases, follow the [release checklist](RELEASING.md).
Keep generated images, executables, credentials and VM disks out of source control.

## Restore the standard console

From tty2 or an independent admin SSH session, run `sudo displayos unpair`
if management was enabled. Then remove the login override and reboot.

```sh
sudo rm /etc/systemd/system/getty@tty1.service.d/displayos.conf /etc/profile.d/displayos.sh
sudo reboot
```

## AI usage notice

OpenAI Codex assisted with the live-build configuration, installer,
touchscreen design, remote management software, documentation and tests. AI-generated code
can contain mistakes. Review the scripts and authentication settings before
deployment. Test the intended device, touch input and app with the person
who will use it. DisplayOS and the example work without an AI service.


## Credits

DisplayOS by MechanicManAaron. See [LICENSE](LICENSE) for the project license.
Bundled assets include [Montserrat](frontend/assets/Montserrat-LICENSE.txt)
and [Phosphor Icons](frontend/assets/Phosphor-LICENSE.txt) under their respective licenses.
The author supplied the profile artwork. Debian packages retain their own licenses.
