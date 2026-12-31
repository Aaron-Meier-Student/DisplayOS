# DisplayOS packages

A **.dapp** is a foreground web or native app. A **.dplugin** is a background
program that can support one or more apps. Both are ZIP files. Put the manifest
and entry point at the root of your package folder. Only the display test ships
on the ISO.

## Create an application

Create a clean folder called `my-calendar`. Put your own HTML in `index.html`
and save the following as `app.json`.

```json
{
  "id": "my-calendar",
  "name": "Family calendar",
  "type": "web",
  "entry": "index.html"
}
```

Bundle fonts, scripts and styles locally for offline use. Web apps load in a
separate loopback origin in a sandboxed frame. Use relative URLs. The port may
change on restart, so use a plugin for persistent app data. The shell injects a
touch keyboard and shortcut bridge into HTML documents. Leave room for the
lower-right lock button. Use ordinary text inputs and `inputmode="numeric"` for
whole numbers. Custom content security policies can prevent bridge scripts
from loading. Avoid global variables named `icons`, `keyboard` or `modal`.

For native apps set `type` to `native` and supply a Linux executable or a script
with a shebang. Native apps replace the browser client in Sway. Provide your own
exit and touch input controls. Exiting returns to the display test. The browser
overlay and browser key bindings are available only in web apps.

## Create a plugin

Use `plugin.json` in a separate clean folder, for example `calendar-service`.

```json
{
  "id": "calendar-service",
  "name": "Calendar service",
  "type": "native",
  "entry": "service.py"
}
```

Supply `service.py` with a `#!/usr/bin/python3` shebang and Unix line endings.
The plugin runs in its own directory as the display user. Keep the process in
the foreground, handle SIGTERM and put persistent data outside the deployment
directory. Replacement and uninstall remove the package's directory. A failed
service stays stopped until restarted. Use **Plugins** to restart or disable it.

Plugins can expose an application-specific API. Define its transport, permissions,
authentication and versioning in your package. Bind local HTTP services to
loopback and validate callers. The OS does not supply an API gateway, install
dependencies or isolate plugins from each other.

## Pack and install

IDs must start with an ASCII letter or digit, followed by letters, digits,
underscores or hyphens. Maximum length is 64. The ID `example` is reserved.
DisplayOS imposes no file-count or byte limits. Use stored or deflated
ZIP entries. Avoid symlinks, absolute paths, parent-directory traversal and
duplicate names. ZIP64 is supported. Available memory for archive metadata, free disk space and filesystem limits still apply. Never include secrets, private keys or a source checkout.

From the project root, run the packer with Python 3.11 or newer.

```sh
python3 pack.py my-calendar
python3 pack.py calendar-service
```

Find packages under `build/packages/`. On Windows use `py` in place of `python3`.
Installing the same ID again replaces the previous version. Plugins start
automatically unless disabled. Apps can be launched and selected as startup
independently through the dashboard.

- **USB** — Copy files to a spare USB drive, unlock **USB drives**, scan and
  confirm installation. The scanner searches subdirectories recursively. Use **Eject** before removing a drive mounted by
  DisplayOS. FAT, exFAT, NTFS and ext4 support depends on installed drivers and
  local mount policy.
- **Manager** — Import the package, choose **Deploy** and select online displays.
- **Console** — On the installed Debian system use the commands below. From the
  touchscreen terminal, omit `sudo` because it already runs as the display user.

```sh
sudo displayos install my-calendar.dapp
sudo displayos install calendar-service.dplugin
sudo displayos list all
sudo displayos list apps
sudo displayos list plugins
sudo displayos start my-calendar
sudo displayos default example
sudo displayos disable-plugin calendar-service
sudo displayos enable-plugin calendar-service
sudo displayos restart-plugin calendar-service
sudo displayos uninstall --plugin calendar-service
sudo displayos uninstall my-calendar
```

The CLI's `start` command also sets startup. Use `default` to change only the
next boot. For SCP use a separately administered Debian login if you explicitly
enable it. The restricted manager endpoint accepts only the management protocol.
