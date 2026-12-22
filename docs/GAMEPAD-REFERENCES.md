# Hearth & Crown controller guide

## Connect and check

1. Pair the controller with your device or use a compatible USB data cable. The device handles pairing.
2. Open [Hearth & Crown](https://heart-and-crown.vercel.app/) in a foreground browser tab. Center the sticks, then press and release a face button to wake the connection. This first press can reveal the controller to the browser.
3. In **Settings → Controller → Connect**, check that your button presses register. Under **Sticks**, move each stick separately. If the cursor drifts when released, increase the dead zone slightly.

| Controller | Enter Bluetooth pairing mode | Compatibility notes |
| --- | --- | --- |
| [Xbox Wireless](https://support.apple.com/en-us/111101) | Turn it on with Xbox, then hold Pair for a few seconds. | Use a Bluetooth-capable model, such as model 1708 or Series X/S. [Microsoft](https://www.xbox.com/en-US/accessories/controllers/xbox-wireless-controller) lists Windows, Android and iOS support. Apple also lists compatible Xbox controllers for Mac and iPad. |
| [DualSense](https://www.playstation.com/en-us/support/hardware/pair-dualsense-controller-bluetooth/) | Disconnect USB and start with the controller off. Hold Create and PS until the light bar blinks. | Sony lists Windows 10 64-bit or 11, macOS 11.3+, Android 12+ and iOS/iPadOS 14.5+. |
| [DUALSHOCK 4](https://www.playstation.com/en-us/support/hardware/ps4-pair-dualshock-4-wireless-with-pc-or-mac/) | Disconnect USB and start with the controller off. Hold Share and PS until the light bar flashes. | Sony lists macOS Catalina+, Android 10+ and iOS/iPadOS 13+. Sony recommends micro-USB or its USB wireless adapter for Windows. |

Choose the controller in [Windows Bluetooth settings](https://support.microsoft.com/en-us/windows/hardware/bluetooth/pair-a-bluetooth-device-in-windows), [Mac System Settings or iPhone/iPad Settings → Bluetooth](https://support.apple.com/en-us/111099), or [Android Bluetooth → Pair new device](https://support.google.com/android/answer/9417604?hl=en). Android menu names vary by manufacturer.

## Default controls

| Xbox | PlayStation | Strategy map | First person |
| --- | --- | --- | --- |
| Left stick | Left stick | Move the cursor | Move the general |
| Right stick | Right stick | Pan the camera or scroll an open panel | Look around |
| A | Cross | Select, issue an order or confirm | Dodge in solo |
| B | Circle | Cancel or go back | Return to map |
| X / Y | Square / Triangle | Build / Army | Escort / Rally |
| LT / RT | L2 / R2 | Zoom out / in | Guard / Strike or hold to load and release to fire |
| LB / RB | L1 / R1 | Rotate left / right in 3D | Unassigned / next solo target |
| Press left / right stick | L3 / R3 | Keep / Overview | Hold to sprint / lock a solo target |
| View | Share or Create, when available | General | Return to map |
| Menu | Options | Pause or resume | Pause or resume |
| D-pad | Directional buttons | Navigate controls | Up opens the armory. Right cycles weapons |

**Inside the armory** use D-pad Right or LT/L2 to browse, RT/R2 to equip, X/Square to buy the displayed upgrade, Y/Triangle for steady camera and B/Circle to close. The buttons follow your custom first-person bindings. Private matches continue while this panel is open.

**Remapping.** Under **Controller**, choose **Map** or **First person**, select an action and press the new button. Assigning a used button swaps the two actions in that mode. **Sticks** adjusts axis assignments, dead zone, look sensitivity and vertical inversion. **Button labels** changes the symbols shown. Settings stay in this browser when local storage is available. The controller setup screen keeps its own D-pad, A/Cross and B/Circle controls so you can restore defaults.

If a system shortcut captures Share, Create or View, assign General to an available button. On some devices the system also reserves Home or the PS button. For device-wide remapping, [Xbox Accessories](https://www.xbox.com/en-US/accessories/controllers/xbox-wireless-controller) supports compatible controllers on Windows 10/11 over USB. [Apple controller customization](https://support.apple.com/en-us/111099) requires a supported controller and iOS/iPadOS 16+ or macOS Ventura 13+. Check the system profile first when the physical buttons and prompts disagree.

## Why these controls

- [Age of Empires II on Xbox](https://www.ageofempires.com/learn-to-play/controlling-your-empire-gathering-resources-xbox/) uses A for both selection and orders. This keeps frequent actions within one thumb's reach. [Age of Empires IV on PS5](https://www.ageofempires.com/news/age-of-empires-iv-on-playstation-5-and-dynasties-of-the-east-available-now/) simplifies tactical commands with radial menus. Hearth & Crown gives Build and Army direct shortcuts and reserves the triggers for map zoom.
- [BioShock's controller diagram, printed page 5](https://store.steampowered.com/manual/7670), pairs left-stick movement with right-stick look and puts primary and secondary actions on the triggers. Hearth & Crown uses those positions for Strike and Shield so both thumbs can stay on the sticks.
- The Modern Warfare III [Xbox](https://www.callofduty.com/guides/training/call-of-duty-modern-warfare-III-play-guides-training-controls-xbox-series-s-xbox-series-x) and [PlayStation](https://www.callofduty.com/guides/training/call-of-duty-modern-warfare-III-play-guides-training-controls-ps4-ps5) guides explain the value of stick sensitivity, dead zones and control layouts. [Xbox Accessibility Guideline 107](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/107) recommends remapping actions and making menus usable with digital inputs.

## Browser support and verification

[MDN browser data](https://github.com/mdn/browser-compat-data/blob/main/api/Navigator.json) lists `navigator.getGamepads()` in current Chrome, Edge, Firefox and Safari, including Chrome and Firefox on Android and Safari on iOS. Start with one of those browsers on the device. OS pairing, browser API support and correct button mapping are three separate checks. Embedded browsers, web views and individual USB or Bluetooth combinations need their own tests.

- Use [HTTPS](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts/features_restricted_to_secure_contexts). [Firefox requires interaction in a visible page](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API). If an embedded page blocks access through [Permissions Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/gamepad), open the game directly. [Polling](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/getGamepads) can return empty or null slots, or throw a security error.
- With [standard mapping](https://www.w3.org/TR/gamepad/#remapping), axes 0–3 give left X/Y then right X/Y, positive right and down. Buttons 0–3 run bottom, right, left, top. Buttons 4–7 cover shoulders then triggers, 8–9 the center pair, 10–11 stick presses and 12–15 D-pad up, down, left, right. System or extra buttons can be unavailable. An [empty mapping](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/mapping) means the browser supplies no standard layout. Verify each input before using it. A trigger exposed solely as an axis may need a different button assignment.
- For each physical test record controller model, OS, browser version and connection type. Check both map views, a single selection and order, menu focus, camera motion, first-person movement and look together, both triggers, pause and return. Reassign one action, reload, then restore defaults. Blur the tab or disconnect while moving and verify that returning with neutral sticks leaves the general still.

These references document layout choices and platform capabilities. Physical compatibility needs a device test. The implementation lives in [pad-state.ts](../src/pad-state.ts), [pad-settings.ts](../src/pad-settings.ts), [pad-map.ts](../src/pad-map.ts) and [hero.ts](../src/hero.ts).
