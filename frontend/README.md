# DisplayOS interactive preview

MechanicManAaron created DisplayOS to help people who find everyday devices difficult to use. A dedicated touchscreen can keep a familiar task, such as checking a family calendar, available without navigating a desktop. This prototype separates that everyday view from the administrator dashboard and Windows management tools.

Extract the whole folder and open **index.html** in Edge. All assets are local. Use sample data only. The demo PIN is **1234** and the demo password is **displayos**. These values work only in the preview.

## Review walkthrough

1. Try **Return to app** and the touch counter. Use **Ctrl + Shift + M** to request administrator access. Some browsers reserve shortcuts. The Preview controls also offer Device login.
2. Unlock the dashboard. In **Security**, try a single shortcut, a timed hold or a two-step sequence. Wait for the beep or visual cue before the second shortcut. With a shortcut set, switch off **Dashboard icon in apps** to try keyboard-only access. Disabling shortcuts restores the icon. Entering Terminal and returning to the menu each prompt again. Type `help` to see simulated commands.
3. Tap a text or number field to open the appropriate keyboard. Use **Preview controls** to try first-time setup, a simulated USB drive, an app failure or a different screen size.
4. In **Windows Manager**, pair Hallway, select online displays and deploy a sample package. Manage Living Room to start the new app, then return to **Device preview** to see the change. Opening `index.html#manager` starts in the manager.
5. Use **Preview controls → Reset preview data** to restore the starting state. The preview uses local browser storage when available.

The browser simulates authentication, discovery, pairing, USB, shell commands, power and deployment. It never connects to a display. Package imports use only the filename and extension. The examples are fixtures. This folder is independent of the ISO and Windows executable.

## Credits and AI usage notice

Created by MechanicManAaron. OpenAI Codex assisted with design, code, documentation and browser tests. The profile artwork was supplied by the creator. Montserrat and Phosphor Icons are bundled with their licenses in the assets folder.
