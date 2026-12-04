# DS5 Dongle OLED Edition: the guide

Step by step, from the parts on your desk to every setting in the app. Each section has a picture of exactly what it describes.

- [1. Build your board](#1-build-your-board)
- [2. First start: firmware and pairing](#2-first-start-firmware-and-pairing)
- [3. The Controller page](#3-the-controller-page)
- [4. Each part of the controller](#4-each-part-of-the-controller)
- [5. Calibration](#5-calibration)
- [6. Your board's page](#6-your-boards-page)
- [7. Games](#7-games)
- [8. App settings](#8-app-settings)
- [9. Troubleshooting](#9-troubleshooting)

## 1. Build your board

### Parts

| Part | Notes |
| --- | --- |
| **Raspberry Pi Pico 2 W** | The **Pico 2 WH** has the pin headers already soldered on; the plain Pico 2 W needs two 20-pin headers soldered. The original Pico W (not 2) works without audio. |
| **Waveshare Pico-OLED-1.3** (optional) | The 128×64 screen with two buttons (KEY0 / KEY1). SKU HIPI1798. Everything works without it; the app shows the screen either way. |
| **A USB cable that carries data** | Micro-USB on the Pico's end. Charge-only cables power the Pico but your computer never sees it: if nothing appears, try another cable first. |

### Putting it together

1. **Headers:** solder them on (skip this with a Pico 2 WH).
2. **The screen:** the OLED board plugs straight onto the Pico's headers, no wiring. Seat it with its **KEY0 / KEY1 buttons at the end away from the Pico's USB port** (in the photo below, the USB cable goes in on the right) and press it down evenly.
3. **Plug it in** (next section).

![A finished board: the Pico-OLED-1.3 seated on the Pico 2 W, KEY0 and KEY1 on the left, the USB cable going in on the right](screenshots/guide-hardware.png)

### Which USB port

**Use a USB 2.0 port** (usually the black ones, not blue): best a **USB 2.0 port on the back of the PC** (on the motherboard), or a powered **USB 2.0** hub. Avoid the blue USB 3.x ports: they and USB 3.0 extension cables give off radio noise right in the 2.4 GHz band Bluetooth uses, and the controller then gets stuck on an **amber light bar** and never connects. If you only have USB 3.0 ports nearby, use a short **USB 2.0** extension cable or a powered **USB 2.0** hub to move your board a little away from them. Your board takes its power from the USB port; it needs nothing else.

## 2. First start: firmware and pairing

### Install the firmware

The app includes the matching firmware, so this works offline.

1. **A new Pico:** just plug it in. **A Pico with other firmware on it:** hold its **BOOTSEL** button while you plug it in.
2. The app finds it and offers to **Install the firmware**. One click; keep it plugged in until it's done (your computer may also show a drive called RP2350: you don't need to open it).

### Pair your controller

Hold the **Create button** and the **PS button** on the controller until the light bar blinks. Your board finds it and the app shows it a moment later. A controller that was paired before only needs the **PS button**.

### USB access (Linux)

On Linux, press **Set up USB access** once (your board's page → **Connection to the PC**; Games → **This computer** offers it too when games can't reach the controller). It asks for your password and installs one rule for two things: the app can open your board, and games can reach the controller directly (adaptive triggers and haptic feedback through Proton). On newer Ubuntu it also lets the app run inside its security sandbox. To undo it (you stop using the board), press **Remove USB access setup…** under it: the app lists the files it deletes and shows the exact script, and only **Remove** runs it (it asks for your password again). **Set up USB access** puts them back.

## 3. The Controller page

Your controller (a DualSense in its colorway, or a DualSense Edge with its Fn buttons and back buttons), drawn in its own colors, moving as you use it: buttons light up as you press them, the sticks move, the light bar shows its real color. The **rail** on the right takes you to the other pages (hover it for names; pin it open with the button at the bottom, or Ctrl+B).

![The Controller page: the live drawing, the status tiles and the data cards](screenshots/live-controller.png)

- **The panel on the right** lists everything to set up, one section each: **Light bar**, **Adaptive triggers**, **Haptic feedback**, **Speaker**, **Microphone**, **Button assignments**, **Sticks & calibration**, **Gyroscope** and **Pairing slots**. Its title is your controller (for example **Cosmic Red DualSense**), and the line under it says where these settings are kept: on your board, for this pairing slot. Each section reads the same way: its settings, then a live meter if it has one, then its test last. Click a section's name to open it (the one open before folds); the small dot in its top-right corner pins it open, remembered for each board and pairing slot. The line next to each name says how it's set now, and a yellow dot means something is waiting there. The panel holds only what you set or do; what the app shows about your controller is on the left. To give the controller the whole window, click **Controller** in the rail again (or press Enter on it): the panel hides, and the same click shows it again (the panel has no hide button of its own). Every page works this way, and the app remembers it for each page. While a panel is hidden, a yellow dot on the page's rail item means a section in it is waiting. In a small window the panel opens over the page the same way; the same rail item or Escape closes it.
- **Click any part of the drawing** to open its section: a button opens **Button assignments** at its row. The line right under the drawing says so.
- **The tiles** under the color and status line: battery (with **Charging**, **Plugged in** or **Fully charged**), signal (with its dB, or "ideal range"), light bar mode (click it for the Light bar section), and the player indicator.
- **Under the drawing's Mute button:** **Mic muted** while the controller's mute light is on, and **Headset in** (or **Headset with mic in**) while headphones are plugged into its headset jack. They show only here.
- **The cards**: inputs (sticks, triggers, buttons, touch pad), gyroscope, accelerometer, and the Bluetooth connection (update rate and round trip).
- **Controller info** (under the cards, always shown): the controller's own firmware (version, build date, hardware, bootloader, DSP, Bluetooth patch) with **Up to date** (a newer official firmware shows in its header, with a yellow dot), then **Power** (battery voltage, a charge fault if there is one, charging time, charge cycles and errors), **Lifetime** (time played, haptic feedback and trigger time, connections) and every button's presses and each stick's round trips. **How to update** explains Sony's way: a USB-C cable to a Windows PC with Sony's **PlayStation Accessories** app, or a PS5 (not through your board; pair the controller with your board again afterwards if needed). A yellow dot on its name means Sony has newer firmware. **Refresh** reads it all again. The app only checks Sony's version list; it never installs Sony firmware. Read only, and the controller's serial number is never read into the app.
- **Changes apply right away** where the board can take them live (the light bar, vibration, volume…); button assignments, stick curves, calibration and the PC sleep options wait to be saved. The bar at the bottom is the one place to keep any of them: it says **Not saved yet** after a change, **Save to the Pico 2 W** (the button names your board) keeps everything on your board, **Revert** puts everything back. Unsaved changes stay while you fold a section or visit another page. The bar shows on the Controller and Pico 2 W pages only.

## 4. Each part of the controller

### Light bar

![The Light bar panel](screenshots/guide-lightbar.png)

Pick a mode: **Game controls it** (the game decides), one of your four **favorite colors** (FAV0–FAV3), an effect (**Breathing**, **Rainbow**, **Fade**), or **Tilt color** (tilt the controller to mix the color). Set the favorites with the color pickers.

### Adaptive triggers

![The Adaptive triggers panel](screenshots/guide-triggers.png)

Try the trigger effects games can use (resistance, weapon, vibration…) on L2 and R2. Games set their own effects while you play; this is for feeling what they do and checking the triggers work.

**Trigger Effect Intensity:** makes the games' adaptive trigger resistance weaker, in 10 steps (**Weaker by**); 0, the default, is the game's own strength. It applies to both triggers, and a game's profile can have its own.

**Trigger calibration** (below it): **Start calibration**, then press both triggers all the way and let go; triggers that don't reach full count as full again. Then the **Pull** bars show both triggers live, and the **Adaptive trigger test** is last.

**Tension: your own adaptive trigger effects** (newer firmware). Your board runs them itself, so they work with or without the app. With the newest firmware they are part of a **button layout** (see Button assignments): Adaptive triggers shows L2 and R2 of the layout you're editing, and **Trigger effects: start from** puts in **Bow** (the draw builds to full, lets go at full pull, then a vibration grows the longer you hold), **Heavy trigger**, **Brake pedal** or **Machine gun** for both triggers, leaving the buttons as they are. With firmware from before layouts, your board keeps up to 8 of them on their own (slots 0–7): **Slot to edit** picks one, an empty one offers the same starting points (or **Empty**), and **Clear this slot** removes one. Names are 16 English letters, digits or spaces at most.
- Per trigger: **Game** leaves it to the game; **Fill in** uses yours only while the game sends nothing on that trigger; **Replace** always uses yours.
- Each trigger has up to 4 **stages**. A stage is one effect (Sony's Feedback, Weapon, Vibration, Multiple Position Feedback, Slope Feedback or Multiple Position Vibration; Bow, Galloping and Machine are marked unofficial: they are in the controller's firmware but not in Sony's list, so a controller update might remove them), the part of the pull it covers (**Pull from** / **Pull to**), and a **Hold time** before it starts. One setting can **build** across the pull or over the time held. The first stage that matches runs, so put the longer-held ones first; the picture over the stages shows the strength over the pull (dashed: after its hold time) and says when an earlier stage cuts one short.
- The controller's limits are real: 8 levels of strength, 10 zones along the pull, and Sony's Weapon effect starts between zones 2 and 7.
- **Feel it** runs what you're editing (with the newest firmware the whole layout, triggers and buttons), unsaved, until you press it again or close the section.
- The save bar's **Save** keeps it on your board; **Revert** drops what you changed. With firmware from before layouts, **Runs from power-on** picks the slot your board runs on its own.
- **Tension now** shows what each trigger is doing: Tension's stage and how long it's been held, the game's own effect, or a short wait after the game stops sending one (Fill in waits half a second, so a game switching effects doesn't hand the trigger back and forth).
- A game's profile (Games → the game → Controller profile) can use other trigger effects while the game runs: with the newest firmware through its **Button layout**, with older firmware by picking a slot under **Trigger effects**. Nothing is saved on your board for it, and your board's own choice comes back when the game ends.

### Haptic feedback

![The Haptic feedback panel with the left and right vibration intensity and the test buttons](screenshots/guide-haptics.png)

- **Vibration intensity**, per side: **Vibration intensity (left)** and **(right)**, with **Link left and right** to move both together. It scales both kinds of vibration games use: haptic feedback and classic vibration. (The triggers have their own motors; this doesn't change them.)
- **Audio reports** (newer firmware): **Two frames** per report (the default) or **One frame**, twice as often, as firmware 0.7.2 sent them; try both and keep the one whose haptic feedback and delay feel better.
- **Haptic feedback test** (last, under the level meter): **Test left**, **Test right** and **Test both** vibrate that side for 3 seconds at its vibration intensity now, counting down on the button; press it again to stop early.
- **Audio Auto Haptics:** vibration made from the game's sound, for games that send none (or to add to theirs): **Fallback** (only when the game sends nothing), **Mix**, or **Replace**, with its own strength and low-pass filter.

### Speaker and microphone

![The Speaker panel with the live meter and the speaker test](screenshots/guide-speaker.png)

- **Volume (Speaker for Controller)**, with a live meter of what's playing.
- **Speaker boost:** the controller amplifier's own gain, 0 to 7; 0, the default, leaves it as the game sets it. It's separate from the volume slider, which makes the sound itself louder.
- **Lock volume:** games can't change the controller's volume or mute; the PC's own volume and mute still work.
- **Audio output:** where the PC's sound plays: **Auto** (the headset when one is plugged into the controller, else the speaker), **Speaker**, **Headset** or **Off**.
- Speaker boost and Lock volume can be set per game in its profile; Audio output is your board's setting for every game. All three need the newest firmware on your board.
- **Stereo when a headset is plugged in** (Linux, on by default): Linux plays the controller's sound in mono on its speaker profile, even with a headset in the headset jack. With this on, the app switches the controller's sound to stereo when you plug a headset in (with the headset's microphone when it has one) and back to the speaker when you unplug it; your default output and input move along. It never switches over pro-audio, or over a profile you picked yourself in your sound settings while the headset was in. The first time it happens a notice says so, with **Undo** (and then **Don't switch automatically**). It changes only your own sound settings (PipeWire), with no password.
- **Headset on Windows: set the controller to Stereo.** Windows sets the controller up as a 4-channel (Quadraphonic) device. Games with surround sound then play their rear sounds on channels 3 and 4, which drive the haptic feedback: the grips buzz, and those sounds are missing from your headset. Set it to Stereo once: **Settings → System → Sound → More sound settings → Playback** tab → **Speakers (DualSense Wireless Controller)** → **Configure** → Audio channels: **Stereo** → **Next** until **Finish**. The Speaker section shows the same steps behind its ⓘ.
- **Speaker test:** **Play test sound** plays a folk tune, Korobeiniki, twice through (about 77 seconds) on the controller's speaker. The button counts down and a line under it fills; it keeps playing while you go to other pages. **Stop**, or a second press of the button, ends it.
- **Microphone:** turn the controller's built-in microphone on or off (**Built-in microphone**), and choose which one is used (**Microphone used**: **Auto**, which takes a headset's mic when one is plugged in, **Built-in** or **Headset**; the Built-in microphone switch stays the one that turns it off). **Mic Test** starts the microphone test and **Stop test** ends it; while it runs, a meter shows the mic's level live. With a headset plugged into the controller you hear yourself live; without one (or with Audio output set to **Speaker**) nothing plays live, since the speaker would feed back into the mic, and **Listen back** plays your last three seconds on the controller, at the speaker test's loudness. The line under the meter always says what's happening, including when something goes wrong.
- **Microphone level** (above the Microphone test): the controller's own mic level, 1 to 64 (64 is full); at **0**, the default, the controller follows the PC's mic level (Windows Sound settings, macOS Sound, or your Linux mixer) as before. Any other value is used whatever the PC's slider says, the same on every system; the PC's mute still works. If the PC has the controller's mic at 0 (common on Linux, where the level restored at startup stays on the controller), the panel says so: the mic then records silence until you set a level here. It applies at once, so you see the change on the meter while the test runs; **Save to** your board keeps it. It can be set per game in its profile too, and needs the newest firmware on your board.
- **Echo cancellation** (under Microphone level, above the test, on by default): the controller takes the PC's own sound, playing on its headset or speaker, back out of what its mic hears, so the people you talk to (and you, in the Mic Test) don't hear it come back. Turn it off to hear the mic as it is; a game can then still turn it on. It can be set per game in its profile, and needs the newest firmware on your board.

### Button assignments

![Assigning a button](screenshots/guide-remap.png)

Click a button or stick on the drawing and choose what it **acts as**, or open **Button assignments** in the panel to see every button in one list, with the changed ones marked. On a DualSense Edge the **Fn buttons** and **back buttons (LB / RB)** are in the list too: each can act as any button, stay itself, or do nothing. Button assignments are stored in your board (with the bar's **Save**) and work in every game, on any computer. **Reset all buttons** puts every button back to itself (then Save).

**Button layouts** (the newest firmware): Button assignments opens on the layout you're editing, the one your board runs from power-on (at first your buttons as they are today). Pick a button from the **Button** list, click it on the drawing, or just press it on the controller. Its rows read like sentences: **Press**, **Hold** (with its time), **Double press**, **With PS** (pressed together with the PS button), and the **Toggle** and **Turbo** switches; each piece shows once your board's firmware has it. Click a row to choose what it does: **Controller** (the controller laid out as it is, arrow keys and Enter, or **Disabled (no output)**; the button itself is marked "(default)"), **Key** (press the key you want, with Ctrl, Shift, Alt or Win / ⌘, or **Show all keys**), **Mouse** (its buttons, movement and the wheel), **Layer** or **Gyro**. **Swap with…** trades two buttons' jobs, **Reset this button** puts one back, and with no button picked the list shows every change ("Cross ✕ → Circle ○"), each one a link. Changed buttons get a small label on the drawing. **Layers** (the tabs above the drawing, **+ Layer**): each button is **Same as base** until you switch that off; a layer has a name, a colour, and the buttons that enter it (while held, or switch); **Delete layer** removes one. **Start from** offers **One hand (left)**, **One hand (right)** and **Toggle instead of hold** as starting points to try. The section warns in plain words: what a Hold or Double press costs the plain press, when nothing presses ✕ or ○, when two buttons do one job. **Press a key = mapped:** with a button picked, press a key on your PC's keyboard (with Ctrl, Shift, Alt or Win / ⌘ held for a combination) and it becomes that button's Press; Escape un-picks (Ctrl or ⌘ alone with a key stays the app's shortcut; the Key tab's **Show all keys** covers keys you can't press). There is no switch for keyboard keys: when you save, the app turns your board's keyboard and mouse on if a layout on the board (or a game's) presses keys, moves the mouse or uses the gyro as the mouse, off when none does, and reconnects your board by itself when that changes (a short notice says so). **Live from the board** shows what the PC really got for each press. **Button layouts** below lists every layout, on this PC and on your board: **Load** puts one in the editor, **Update** saves the editor into it, **Put on the board** keeps a copy on your board (it then works without the app; 8 at most), **Run from power-on** and **Take off the board**. Everything for the board is saved with the bar's **Save**. With older firmware, Button assignments stays as it was and says that hold, double press and layers need an update. The **Gyroscope** section adds **Gyro as mouse** (off, on, or with a button; mouse or right stick; speed, invert, steadiness).

**DualSense Edge in PlayStation Accessories:** Sony's PlayStation Accessories app (Windows) sees the Edge's own profiles through your board, and a profile you save there shows right away. With **Controller mode** set to **DS5** (USB, on your board's page) it no longer offers a firmware update that then fails.

**Saved button layouts:** save the buttons under a name ("Racing", "Southpaw") and give a layout to any game's profile. It switches in while that game runs (never written to your board's memory, so nothing wears out) and your normal buttons come back when it ends. Each layout lists what it changes ("Cross → Circle · L1 → R1"); edit it once and every game using it follows. Needs firmware v0.9.4 or newer on your board.

### Pairing slots

![The pairing slots](screenshots/guide-slots.png)

Your board remembers up to four controllers (slots 0–3). **Switch** to another slot, **Forget** one, or forget all. Each slot keeps its own calibration.

When all four slots are taken, your board won't pair a new controller (it just blinks): **Forget** one first, and the page and the OLED say so.

## 5. Calibration

![Calibration: the guided run and the raw vs corrected previews](screenshots/guide-calibration.png)

For stick drift, sticks that don't reach the edge, triggers that don't reach full, and a gyroscope that creeps. Each part is calibrated in its own section: the sticks in **Sticks & calibration** (or click a stick on the drawing), the triggers in **Adaptive triggers**, the gyroscope in **Gyroscope**.

1. **Start calibration** (with the controller connected) and follow the steps, each with a short "get ready" pause first. Sticks: let go of both sticks, then roll both slowly around their edges. Triggers: press both all the way, then let go. Gyroscope: put the controller down and don't touch it.
2. Check the previews: **Raw** (what the stick really does) next to **What games see**. Adjust the **deadzone** and **full tilt** by hand if you like.
3. **Save to the Pico 2 W** (your board's name) in the bar at the bottom. It applies to every game from then on.

A step that didn't go all the way (a trigger pressed halfway, the controller moved) keeps the old values and tells you which part to redo. Calibration lives in your board, per pairing slot; nothing is written to the controller, and **Reset to uncalibrated** (shown when that part is calibrated) undoes it, kept with the bar's Save like any change.

**Sensitivity curve** (below the stick cards): how each stick responds between center and full tilt. Pick **Linear** (the stick as it is), **Precise** or **Steady** (a slow start for fine aiming), **Quick** (a quick start) or **Digital** (almost on/off), or **Custom** and drag its four points (or select one with Tab and move it with the arrow keys). The graph shows the curve against a dashed straight line and a dot where your stick is now; the bar's **Save to the Pico 2 W** keeps it for this pairing slot, after the calibration, in every game; **Back to Linear** shows when a curve isn't Linear. A game's profile can use its own curve per stick (pick it on the Controller page while you edit the profile), used only while the game runs.

**Stick tests** (below the sensitivity curve): the **circularity test** draws the outline each stick reaches when you roll it around its edge against a perfect circle, with the average error (under about 10% is typical for a healthy DualSense), raw or with your calibration applied. The **drift test** watches the sticks for 10 seconds while you leave them alone and graphs any movement, so you can see whether to recenter or raise the deadzone.

## 6. Your board's page

The side bar names this page after your board (**Pico 2 W**, for example), and the app's buttons and messages use that name too.

![Your board's page: the OLED screen live with its KEY0 / KEY1, its readings and specs beside it, the dials below](screenshots/guide-dongle.png)

- **The OLED, first:** the **DS5 Dongle OLED Edition**'s screen, the **Waveshare Pico-OLED-1.3** (1.3″, 128 × 64, SH1107), pixel for pixel and live, even without the OLED add-on (your board draws the same screens either way). Its two keys are beside it, where they are on the module: click **KEY0** (top) for the next screen, **KEY1** (bottom) for the previous one; hold KEY1 for 1.5 s (a bar fills while you hold) to step its brightness. Each key's tooltip says what it does on the screen shown. Tab to a key and hold Space or Enter to do the same with the keyboard. With older firmware the keys show what to update. **Log** next to **Screen** lists what happened this session. Beside the screen (below it in a narrow window): what it's doing now (brightness, on, dimmed or off, which of the 11 screens, redraws per second, frame) and the module's **Specs** (model, size, resolution, controller, interface, keys). The app can't tell whether the screen is attached: your board drives it whenever it is.
- **Under it:** your board's chip temperature, CPU clock and core voltage, and its uptime, protocol, firmware and Bluetooth errors; **More in Diagnostics** opens the rest, right below.
- **Diagnostics** (a yellow dot marks a board problem, and the side bar's dot, or **Diagnostics** in the tray menu, takes you there): graphs of USB audio, Bluetooth traffic, signal and mic audio over the last minute; the audio pipeline's levels and counters (anything that went wrong is marked); **Lost on the way** (firmware 0.9.5-dev.21 and later): Bluetooth reports, mic packets and mic frames dropped, gaps in the mic audio and the PC's speaker audio overruns, each with the OLED Diagnostics screen's name in brackets and an ⓘ; **Timing** (firmware with protocol 1.11: how long each part of the firmware takes, average and worst case since the last **Reset**, for tracking down audio stutters); and the **Specs** of your board (chip and the clock it runs at, SRAM, flash, wireless chip).

![The dashboard's gauges and graphs](screenshots/guide-dashboard.png)

In the panel on the right, one section each for what you set or do (they work like the Controller page's), the OLED's first and the danger zone last; the line under the panel's title says they're kept on your board, for every pairing slot:

- **OLED screen** (the Waveshare Pico-OLED-1.3 add-on): its brightness, dim and off timeouts, whether controller input wakes it, and **Turn the screen 180°** for a board whose cable comes from the other side (the screen and its two keys turn around; the live screen in the app stays upright).
- **Power & sleep:** disconnect the controller when idle and the timeout, and **Disconnect when docked** (off by default: the controller's Bluetooth turns off when you put it on a charging station or dock; press PS to connect again); under **PC sleep**: turn off the controller when the PC sleeps (on by default), and wake the PC with the PS button (off by default; the PC must keep USB powered while it sleeps and allow the keyboard to wake it: with no controller connected, your board appears as "DS5 Dongle Wake Keyboard"). They're kept with the bar's **Save**, like every board setting.
- **Connection to the PC:** polling rate (250 Hz, 500 Hz, 1000 Hz: the controller's latest state every millisecond, or Real-time: each Bluetooth report as it arrives) and controller mode (these apply after **Reconnect USB**), and on Linux **Set up USB access** (see "USB access" above).
- **Status lights:** the Pico's status LED, and under **Status pin**, a Pico pin (GPIO) that gives 3.3 V while a controller is connected (**On while connected**), or a 0.2 s pulse when one connects (**Pulse on connect**): for an LED (with a resistor) or a PC case's power-button header. Only pins nothing else uses are offered. Needs the newest firmware on your board.
- **Firmware** (a yellow dot, and the banner at the top, say when an update waits): what's installed and the latest version. **Check for updates** looks right away (the same button as App settings → Updates, which links here); an update is one click (your board restarts itself; press the PS button on the controller afterwards). While firmware is being written, the app doesn't restart or quit: an app update's **Restart now** waits ("Wait for the firmware update to finish."), and closing the window or quitting from the tray waits until the write is done, then the app closes.
- **Restart & reset:** restart your board, enter BOOTSEL, factory reset (keeps pairings and button assignments).

## 7. Games

![The Games library](screenshots/guide-games.png)

The first time, the app asks before reading anything; it then lists your **Steam, Heroic and Lutris** games, with their artwork from the launchers' own caches (nothing is downloaded). On **Windows** it lists your **Steam, GOG Galaxy and Epic** games; Proton and the system checks are Linux-only, so they don't appear there. To stop the app reading your launchers, turn off **Read my game launchers** in Home → **Launchers** (App settings → Privacy links there): it asks first, then your library and per-game controller profiles are hidden until you allow it again, and nothing is deleted.

- **Home:**
  - **The panel** (titled **Games**, its line says it changes your launchers on this PC only when you apply): **Launchers** (each launcher, running or closed, whether our Proton is its default, **Rescan**, and **Read my game launchers**), the **DualSense Proton build** (each of our builds on this PC and its folders; **Remove…** for one that no game and no launcher default uses, after you confirm; close Steam and Heroic first), **Recommended changes** (the fixes across your games: **Review**, then **Apply**) and **Change history** (undo any earlier change). A section with nothing to do shows its line only. If Steam, Heroic or Lutris is running when you apply a fix, the review says so: the app closes it to save the change, then opens it again (not while a game is running).
  - **Continue playing:** the games you played last, with **▶ Play** on each (the newest is the big one, with when you last played and for how long). Click a tile to open the game's page.
  - **Library:** every game as a cover grid. The filters above it (**All**, **With profile**, **DualSense**, **Games that need setup**) show how many games each has; **Sort** and **Show** (demos, soundtracks, tools…) are next to them. The marks on a cover say what it supports (adaptive triggers, haptic feedback), whether it has a controller profile, and whether it needs setup; hover one for its name. The list on the left is every game A to Z (◆ marks a profile); it follows the same search, filter and Show, and while a filter is on it says so, with **Show all**. In a small window the list is the library: the grid and its sort aren't shown.
  - **This computer** (Linux, after the Library; a yellow dot on it when something there needs you): controller audio, controller access (with **Set up USB access** when games can't reach the controller), environment, and the **HDR** checklist.
- **A game's page:**

![A game page](screenshots/guide-game-page.png)

  - **Play**, and links to its Steam properties, Steam Input layout, store page, install folder and Proton prefix, in one bar with when you last played and for how long. **Play** starts the game with Steam or Heroic staying in the background (the tray) when it wasn't open; if it's already open it gets the game as usual (Heroic then shows its window unless you turn on its setting **Hide Heroic window when launching games from heroic:// links**).
  - **The glance tiles** under the Play bar: **Controller profile** (how many changes), **Setup**, **Compatibility** (the Proton it runs with) and **Your report** (your stars), in the panel's order; each opens its section, whose line gives the detail.
  - **Controller profile:** only what this game changes from your normal settings (haptic feedback, Audio Auto Haptics, the audio buffer, speaker, speaker boost, lock volume, trigger effect intensity, light bar mode and favorite colors, mic, microphone level), shown as chips; the × on a chip goes back to your normal setting. Its **button layout** and each stick's **curve** are picked right below. **Edit on the Controller page** puts the profile on the controller so you feel it while you edit (every section then edits the profile, and the bar at the bottom says **Save to … profile**; **Done** brings your normal settings back). It switches in while the game runs and your normal settings come back when it closes (also after a crash). While you edit or the game runs, the profile is in your board's memory only, never saved to its flash.
  - **Setup:** this game's recommended fixes, applied with a backup you can undo. While something needs you, Setup is marked **Needs setup** and opens first; when there's nothing to do it's one line, **✓ All set**. If the game doesn't react to the controller, mark **Controller detected** as **Fail** in **Your report**.
  - **Compatibility:** which Proton it runs with and what's recommended (with a one-click switch, or **Install the DualSense Proton build** when the game needs it and it isn't installed). **HDR** follows; for a game we don't know, tick **Supports HDR** there (see [HDR in games on Linux](#hdr-in-games-on-linux)).
  - **Your report:** your own rating, **How well does your DualSense work in this game?** It rates the controller in this game, not the game. Each star says what it means (**Doesn't work**, **Barely works**, **Works with problems**, **Works well**, **Works perfectly**) when you point at it, and the one you pick stays written next to the stars; the arrow keys pick a star too. Below it, **Test results** has a row for each controller feature (Controller detected, Adaptive triggers, Haptic feedback, Speaker, Microphone, Light bar, Stays connected): mark it **Pass**, **Fail** or leave it **Not tested**. A Fail on Haptic feedback or Speaker can say more (Feels weak, Plain vibration only, Sound problems), and **What it needed** has the **Needs Steam Input off** switch. A line next to the stars says what your results suggest; it never changes your stars. Everything is saved on this PC; sharing with other players comes later.
  - Private **notes**.
  - **DualSense support** (under the tiles, always shown): how well it works (Verified, Works, Needs setup, Partial, Broken), per feature, and what the tiers mean.
  - **Details** (under it): the store, the launcher, the game's ID, size and folder.

**XInput-only games (Linux).** Some games only know Xbox controllers (Ghostrunner, Control, and others): with our DualSense Proton they see no controller. For those, Games recommends passing the controller as a **standard gamepad (XInput)**: it sets PROTON_PREFER_SDL=1 for that game only, so the game gets an ordinary gamepad with rumble (such games have no adaptive triggers anyway). Our DualSense Proton builds before GE-Proton11-7.2-DualSense ignore this option, so the change also moves the game to a build that honours it (our GE-Proton11-7.2-DualSense or later, else stock GE-Proton). On Steam it's only needed when Steam Input is off for the game; with Steam Input on, Steam already hands the game an Xbox controller. For a game not on our list, mark **Controller detected** as **Fail** in its **Your report** to get the same change.

**The right graphics mode (all platforms).** Some games start in DirectX 11 and only offer a feature in DirectX 12: Ghostrunner and Ghostrunner 2 grey out **Ray Tracing** ("The game needs to be started in DirectX12 mode"). For those, Games recommends **Start … in DirectX 12 so Ray Tracing is available**, which adds the game's own flag (`-dx12`) to its arguments: Steam's launch options (after `%command%`, everything else kept), Heroic's **Game Arguments**, Lutris's **Arguments**. If your own arguments already pick a mode (for example `-dx11`), the app leaves them alone and the game page says what to change. **Undo** takes the flag out again. On Linux, DirectX 12 runs through vkd3d-proton, so the first starts can take longer while shaders are built. On Windows this works for Steam games; Heroic on Windows, GOG Galaxy and Epic aren't changed by the app yet.

### HDR in games on Linux

Proton normally runs games through XWayland, which has no HDR, so a game like Indiana Jones and the Great Circle says HDR isn't supported even with HDR on for your screen. The way that works is to run the game inside **gamescope**, Valve's compositor (the one the Steam Deck uses), with HDR on. Windows games on Windows do HDR themselves, so all of this is Linux only.

**What the app does.** For HDR games on our list, and any game you mark **Supports HDR** in its page's HDR section, Games recommends **Turn on HDR for …** once your computer has everything it needs. It runs the game inside gamescope, full screen at your HDR screen's current resolution, and moves it to our **DualSense Proton** so the controller's adaptive triggers and haptic feedback work together with HDR. Your other launch options stay. Then start the game and turn on HDR in its own display settings. If the game misbehaves, **Undo** puts everything back. A gamescope line you set up yourself counts as done: the app leaves it alone.

**The checklist.** Each HDR game's page shows what HDR needs, each item ✓ or ✗, and every ✗ says what to install or turn on. It's in the game page's **HDR** section, with a yellow dot while an item is ✗; for a game we know, with everything ✓, HDR shows its line only. **Home → This computer → HDR** (after the Library) shows the same list for your computer. The app checks again whenever you open the page (it only reads your settings, it never changes your desktop):

- **A Wayland session.** On the login screen, pick the Wayland session (on KDE Plasma 6 and GNOME it's the default).
- **HDR on for a screen.** KDE Plasma 6: System Settings → Display & Monitor → High Dynamic Range. GNOME 48 or later: Settings → Displays → HDR. The app reads this on KDE Plasma and GNOME only; on other desktops it doesn't offer the change, but the manual way below can still work. (We've tested on KDE Plasma; the GNOME check follows GNOME's documented display settings interface but hasn't been tried on a GNOME machine yet.)
- **gamescope 3.15 or later** (3.16.5 or later on GNOME), with its **HDR layer** (the Vulkan layer `VkLayer_FROG_gamescope_wsi`, which comes with gamescope):
  - Ubuntu and Debian: `sudo apt install gamescope` (checked on Ubuntu 26.04: gamescope 3.16.20, layer included).
  - Arch: `sudo pacman -S gamescope` (in the extra repository, layer included).
  - Fedora: `sudo dnf install gamescope` (the package exists; we haven't checked the version or the layer on each Fedora release: the checklist tells you).
  - Steam, Heroic or Lutris installed as a **Flatpak**: they can't use the system's gamescope. Install the Flatpak one with `flatpak install flathub org.freedesktop.Platform.VulkanLayer.gamescope` and pick the branch that matches the launcher's runtime.
- **Our DualSense Proton** (Games → Home, in the game setup details; open at the top when it's missing). Other Proton builds may work with gamescope too, but ours is the one we test, and it gives you the controller's triggers and haptics with HDR.
- **A graphics driver gamescope works with.** Tested: NVIDIA RTX 5080 with driver 615 on KDE Plasma 6. Gamescope needs NVIDIA 515 or later at all; we haven't checked the minimum NVIDIA or Mesa (AMD, Intel) version for HDR.
- **A game with HDR** (its own HDR setting on PC).

**Doing it yourself.** The game page's **Set it up yourself** shows these steps with your screen's resolution filled in and a line to copy.

1. Use our DualSense Proton for the game. Steam: the game's Properties → Compatibility → tick **Force the use of a specific Steam Play compatibility tool** → pick it. Heroic: the game's Settings → **Wine Version**. Lutris: Configure → Runner options → **Wine version**.
2. Steam: in Properties → General → **Launch Options**, put:

   `ENABLE_GAMESCOPE_WSI=1 gamescope --backend wayland --hdr-enabled -f -W 3840 -H 2160 --force-grab-cursor -- %command%`

   - `ENABLE_GAMESCOPE_WSI=1` turns on gamescope's Vulkan layer for the game, which is how the game's picture reaches gamescope in HDR.
   - `gamescope … --` runs the game inside gamescope; everything after `--` is the game.
   - `--backend wayland` makes gamescope a window of your desktop (a Wayland window, which can be HDR), and `--hdr-enabled` turns HDR on in gamescope.
   - `-f` full screen; `-W 3840 -H 2160` gamescope's size: **use your own screen's resolution** (the app fills in the current mode of your HDR screen).
   - `--force-grab-cursor` keeps the mouse inside the game (some games otherwise lose the mouse or the camera points at the floor).
   - `%command%` is the game itself. Variables you already use (for example `PROTON_PREFER_SDL=1`) go at the very start; other tools (`mangohud`, `gamemoderun`) go after `--`; game arguments go after `%command%`.

   Heroic: the game's Settings → **Gamescope**: turn on **Enables Upscaling**, set Game Width / Upscale Width and Game Height / Upscale Height to your resolution, window type **Fullscreen**, and **Additional Options** `--backend wayland --hdr-enabled --force-grab-cursor`; in Settings → Advanced → **Environment Variables** add `ENABLE_GAMESCOPE_WSI` = `1`. Lutris (0.5.17 or later): Configure → System options (tick **Advanced**) → Gamescope: **Enable Gamescope**, **Enable HDR**, **Relative Mouse Mode**, Output and Game Resolution your resolution, Window Mode **Fullscreen**, **Custom Settings** `--backend wayland`; in System options → **Environment variables** add `ENABLE_GAMESCOPE_WSI` = `1`.
3. Start the game and turn on HDR in its own display settings.

**DirectX games** (most Windows games, through DXVK and vkd3d-proton) only offer HDR when `DXVK_HDR=1` is set. You don't need to add it: gamescope sets it for the game itself when HDR is on (and Lutris's Enable HDR sets it too). DXVK leaves HDR off in DirectX 11 Unreal Engine 4 games on purpose.

**If it doesn't work:**

- **Black screen, no sound** with `PROTON_ENABLE_WAYLAND=1` and `PROTON_ENABLE_HDR=1` in the launch options (the app's first HDR version set these): remove both and use the gamescope line. The app offers this as **Move … HDR to gamescope** (or **Remove the old HDR setting** until gamescope is ready); on Heroic it also turns off the game's **Enable Wine-Wayland** and **Enable HDR**.
- **The game says HDR isn't supported by the hardware:** go through the checklist on the game's page: HDR on for the screen the game shows on, gamescope new enough with its HDR layer, the gamescope line in place.
- **The game starts on the wrong screen or at the wrong size:** gamescope opens on the screen your desktop puts new windows on; check `-W` / `-H` match that screen.
- We haven't checked whether the Steam overlay shows inside gamescope.

## 8. App settings

![App settings](screenshots/guide-app-settings.png)

Open with the ⚙ in the rail. Your controller stays on the left (the drawing and its color line only), so a theme, accent or color change shows on it right away; these settings are this PC's, saved as you change them (no save bar here); the settings are in the panel on the right, like on every page. Each group of settings is a section: click its name to open it (the one open before folds), and the small dot in its top-right corner pins it open. The line next to each name says how it's set now; a yellow dot means something is waiting there (an app update under **Updates**). The app remembers which sections were open.

- **Appearance:** theme (**Match my controller**, light, dark, or your desktop's colors), style (**Standard** or **Glass**), accent color, the background, and the look sliders: **card opacity** (let the game art through), **background dim** and **background blur** (with the **Game art** background) and **depth** (shadow strength); **HDR lighting** (experimental: on an HDR display the light bar glows brighter than white, at the peak brightness you set in nits); and your controller's own colors.
- **Accessibility:** **Color vision** modes (colors never carry meaning alone anyway), **Reduce motion**, the **narrator** voice and captions (**Test the voice** while the voice is on).
- **Language.**
- **Startup and window:** close to tray, start at login, start minimized, and **hardware acceleration** (needs a restart). On GNOME without an AppIndicator extension there are no tray icons: closing the window quits the app, it never starts minimized, and those two switches aren't shown (install the AppIndicator extension to get the tray).
- **Privacy** (Linux and Windows): whether the app reads your game launchers (the permission Games asks for the first time), with a button to the switch itself, **Read my game launchers** in Games → Home → **Launchers**.
- **Updates:** **Check for updates** (the app and your board's firmware; **Firmware: Pico 2 W → Firmware** takes you to the board's own), check automatically, install automatically, and the **update channel**: Stable (the default) or **Development**, which brings development builds of the app and firmware before they're released (newer, less tested), plus every stable release. **Back to stable** returns to the latest stable app and firmware.
- **Dismissed notices:** the notices you closed that still apply, with a way to each one and **Show again**.

**About** (the ⓘ in the rail) shows the guide, the app's, the firmware's and Proton's changes, what's coming and the credits. Pick one in the panel on the right; its chapters are listed there, and a click jumps to one.

## 9. Troubleshooting

| Problem | What to do |
| --- | --- |
| The light bar stays **amber** and never connects | Move your board to a **USB 2.0** port, or onto a short USB 2.0 extension away from USB 3.0 ports (radio noise; see [Which USB port](#which-usb-port)). Leave it 10–20 s: the firmware retries on its own. |
| **Windows:** "The Pico 2 W is plugged in, but Windows hasn't set up its driver", or it never connects | Press **Repair USB driver** on that screen, allow the admin prompt, then unplug your board and plug it back in. It happens on PCs where a real DualSense was plugged in by USB before (it uses the same USB IDs); do it again if that happens again. |
| Nothing shows up when your board is plugged in | Try another cable (charge-only cables don't carry data). On Linux, press **Set up USB access**. |
| The controller connects, then drops right away | Charge it: a controller that disconnects straight after connecting usually has a low battery. |
| "Not connected" | Press the **PS button** on the controller. After a firmware update or a slot switch it doesn't reconnect by itself. A new controller: hold the **Create button** and the **PS button**. |
| Settings reset after unplugging | They were applied but not saved: press **Save to the Pico 2 W** (your board's name). |
| The drawing doesn't move, or a page says "update the firmware" | Update your board's firmware from your board's page. |
| A headset on the controller: sound in one ear only, or mono (Linux) | Turn on **Stereo when a headset is plugged in** (Controller → Speaker), then unplug the headset and plug it in again; or pick the controller's **Headphones** profile in your sound settings. |
| **Windows:** the grips buzz in surround games, or sounds are missing from the headset | Set the controller to **Stereo** in Windows' sound settings (see [Speaker and microphone](#speaker-and-microphone)). |
| The narrator is silent | She speaks only through the controller's speaker, and only when the narrator is on (App settings → Accessibility). Check the controller's volume. |
| The app window doesn't appear | It may be in the tray: click the tray icon. |
| Windows: the app doesn't start after an update was installed (the PC lost power during it, say) | The update installer was cut short. Download the installer from the release page and run it: it repairs the app and keeps your settings. |
| A soft reboot without unplugging | Hold **PS + Mute** for 2 seconds, or **KEY0 + KEY1** on the OLED for 1 second. |
