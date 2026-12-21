# QC before 0.9.5 stable

The owner's hardware check of what shipped in the 0.9.5 dev builds but can't be tested without real hardware
(BACKLOG: "Release gate: hardware checks before 0.9.5 stable"). Run it on 0.9.5-dev.24 or later, mostly in normal use:
tick a box when you've seen it work, note anything odd next to it. When every box in parts 1 to 4 is ticked (or noted
and decided), 0.9.5 can go stable.

## 1. Your board and headset, in normal use (Linux)

- [x] **Update keeps your settings:** after updating the board to dev.24, your lightbar, slots and audio settings are
      the same as before. _(owner, daily use, 2026-12-21)_
- [x] **Both ears** with the headset in, on Linux's default sound profile; plugging the headset in or out switches the
      profile by itself. _(owner, daily use, 2026-12-21)_
- [x] **Headphone volume reaches full** at 100 % on the PC. _(owner, daily use, 2026-12-21)_
- [ ] **Speaker level after a headset unplug** stays normal (not about half).
- [ ] **Speaker plays both channels:** a sound panned hard left comes out of the controller's speaker; no garbled sound.
- [x] **Mic level and Echo cancellation** (the board's page) change what others hear. _(owner, daily use, 2026-12-21)_
- [ ] **Mic not near-silent after a reboot, replug or firmware update** (levels stay where you set them).
- [ ] **Mic delay stays low** in a long voice chat (no creeping lag), and the mic starts clean after a reopen (no old
      sound tail).
- [ ] **The upstream settings batch works:** trigger intensity, speaker boost, lock volume, mic choice, audio output,
      status pin.
- [ ] **Idle board leaves other devices alone:** with no controller on, it doesn't grab another pad or a phone.
- [ ] **Settings screen save** on the board keeps a lightbar or slot change you made in the app.
- [ ] **OLED Diagnostics rows** show and update; **OLED turned 180°** (new in dev.24) turns every screen, and KEY0/KEY1
      swap with their hints.
- [ ] **Keys and mouse from a button layout** reach the desktop (new in dev.24, issue #30).

## 2. Sleep and launchers (Linux)

- [x] **PC sleep:** the controller turns off when the PC sleeps, and the PS button wakes the PC. _(owner, daily use, 2026-12-21)_
- [ ] **After two sleep/wake cycles** the controller's audio and haptics still work.
- [ ] **Heroic doesn't crash** when the app closes it.
- [ ] **Board busy:** with another program holding the board, the app shows the plain "busy" notice and connects by
      itself once the board is free.

## 3. Games on GE-Proton11-19-DualSense (Linux)

- [ ] **A DualSense game** (adaptive triggers and haptics, Steam Input off) has its triggers and haptics.
- [ ] **An XInput-only game** set to the standard gamepad (`PROTON_PREFER_SDL`, e.g. Ghostrunner or Control): the
      controller works, sticks go the right way up and down, and it rumbles.
- [ ] **No crashes in long sessions** (the Wine fix in 11-19).

## 4. Windows on a real PC (not only the VM)

- [ ] The board installs and connects (USB driver).
- [ ] Controller sound set to **Stereo**; no buzzing grips from a game's rear channels.
- [ ] PC sleep and PS-button wake.
- [ ] Games page with Steam: a fix that restarts Steam (`-shutdown`) brings it back.
- [ ] A game that uses rumble or the light bar drives them.

## 5. Other people (ask on Discord)

- [ ] **DualSense Edge on Windows:** PlayStation Accessories custom profiles, and the DS5-mode firmware-update prompt.
      If nobody can test it, stable ships with a note that these two are untested (owner's call, 2026-10-14).
- [ ] **DualSense V2 (CFI-ZCT2W)** reconnect, if anyone has one (not blocking).
- [ ] **Mac with an HDR display:** HDR lighting (nice to have, not blocking).

## 6. Code cleanup before stable

- [ ] **Hard-code pass, both repos** (added 2026-12-21): a lister finds every version, build name, path, URL, repo
      name and magic number written into the code instead of coming from data or config; each one gets a verdict
      (OK with its reason, or fix), the fixes land in batches, and a gate keeps new ones out, like the loop and cache
      passes.

## 7. Sign-off

- [ ] Owner's final QC sign-off: 0.9.5 goes stable.
