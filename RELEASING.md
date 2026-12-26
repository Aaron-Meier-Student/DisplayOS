# Preparing a DisplayOS release

1. Start from the commit you want to tag. Review the source checks and verify
   `git status --short`. Keep keys, device state, virtual disks, downloaded
   packages and release artifacts out of the commit.
2. Build on Debian 13 amd64 with `sudo sh build-iso.sh`. Use a fresh build
   cache for public releases. Run `sh tests/check-iso.sh` and
   `python3 -m unittest discover -s tests`.
3. Boot the image in QEMU. Check first-run enrollment, wrong PIN rejection,
   app input, administrator unlock, terminal reauthentication and USB packages.
   Run the installer on an empty disposable VM disk. Reboot twice and confirm
   settings, credentials and the default app persist.
4. Build the Windows x64 manager per the README. Run the packaged executable
   on a clean Windows machine with Edge and OpenSSH Client. Check discovery,
   code comparison, pairing rejection, app and plugin deployment, restart and
   revocation. Test each target touchscreen, network and audio configuration.
5. Verify both SHA-256 files from the build folder. Clearly label unsigned
   binaries and disclose untested configurations and any known issues.
6. Create the GitHub release from the tested tag. Attach the four generated
   files below. Include corresponding source and third-party notices for the
   distributed software. Keep the Debian package inventory for the release.

- `build/displayos-amd64.hybrid.iso`
- `build/displayos-amd64.hybrid.iso.sha256`
- `build/DisplayOS-Manager.exe`
- `build/DisplayOS-Manager.exe.sha256`

The repository workflow checks source only. It does not publish releases.
