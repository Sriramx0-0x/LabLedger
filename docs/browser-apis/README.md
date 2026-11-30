# Browser APIs used in LabLedger

LabLedger uses these free, built-in browser APIs. They need no API keys, no
sign-ups and no paid services: the browser itself provides them.

Each one is an extra. The site checks whether the browser supports it first and
quietly skips it when not, so LabLedger works the same everywhere without them.

All the helpers live in [`src/lib/device.ts`](../../src/lib/device.ts).

| API | What it does in LabLedger | Where |
|---|---|---|
| **Screen Wake Lock API** | Keeps the teacher's QR screen from dimming or sleeping while a lab is open. A sleeping screen would stop the QR refreshing and end the lab for students. A small "screen stays on" note shows when it is active. | Teacher → live lab QR screen (`src/components/teacher/live-session.tsx`) |
| **Vibration API** | Short buzz patterns on the student's phone, so they know the result without looking: success when attendance is marked or a sheet is accepted, a double buzz when a sheet goes to the teacher for a check, a long buzz when a photo is rejected or the lab closes. | Student → scan and photo flow (`src/components/student/scan-client.tsx`), QR scanner |
| **Notifications API** (+ a notifications-only service worker) | Opt-in "Lab reminders": a notification when the student's lab opens, and one an hour before their next planned lab. Works while LabLedger is open in a tab (even in the background). | Student page → "Lab reminders" switch (`src/components/student/lab-tools.tsx`, `public/sw.js`) |
| **Barcode Detection API** | "Scan lab QR" button that reads the teacher's QR code straight from the camera, inside LabLedger, without a QR library. Only LabLedger lab links are followed; any other QR code is ignored. | Student page → "Scan lab QR" (`src/components/student/qr-scanner.tsx`) |

## Browser support

| API | Chrome / Edge (Android) | Chrome / Edge (desktop) | Safari (iPhone) | Firefox |
|---|---|---|---|---|
| Screen Wake Lock | yes | yes | yes (iOS 16.4+) | yes |
| Vibration | yes | no vibration motor, ignored | no, ignored | not reliably, ignored where missing |
| Notifications | yes | yes | only when added to the home screen | yes |
| Barcode Detection | yes | macOS and ChromeOS only | no, button hidden | no, button hidden |

Where an API is missing, the matching button or effect simply does not appear.

## Notes

- **Permissions.** Notifications are only requested when the student turns on
  "Lab reminders". If they block them, the switch says so. Camera access for
  the QR scanner is asked the first time it opens.
- **Privacy.** The only new server request is `/api/student/live`, which tells a
  signed-in student whether a lab is open for *their own* batch. Nothing about
  other students is sent.
- **Needs a trusted HTTPS address.** Browsers only allow service workers (and so
  notifications on Android) on a trusted HTTPS site. On the local development
  server with its self-signed certificate, desktop browsers fall back to plain
  page notifications. Phones need a trusted certificate or the hosted site.
- **Reminders while the site is closed** (true push notifications) would need a
  server that is always on to send them, so they come later, with hosting.
