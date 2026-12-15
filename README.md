# AIRSCRIBE

Write. Draw. Erase. in the Air. Designed by HARISH SAI KRISHNAN.

## Run locally

Use Node.js 20.19+ or 22.12+ and a recent Chromium browser for the webcam workspace.

```sh
npm ci
npm run dev
```

Open the `/AIRSCRIBE/` localhost URL printed by Vite. The browser will ask for camera permission after you select **Start Camera**. Use HTTPS when hosting the app anywhere other than localhost (GitHub Pages serves over HTTPS at `https://harishsuresh9551-stack.github.io/AIRSCRIBE/`). In PowerShell environments that block the npm script shim, use `npm.cmd` in place of `npm`.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

The production build is in `dist/`, configured with Vite `base: '/AIRSCRIBE/'` for GitHub Pages deployment via `.github/workflows/deploy.yml`. The build copies the installed MediaPipe WASM runtime and bundles the classic tracking worker. It includes `public/models/hand_landmarker.task`, the [Google MediaPipe Hand Landmarker Float16 model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task). The model file’s SHA-256 is `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`.

## Use the workspace

AIRSCRIBE opens directly into the **fullscreen live webcam AR workspace** (`#ar`), placing a transparent interactive drawing canvas, colour palette, and drawing toolbar directly over the live camera feed. Advanced analytics, gesture customization, themes, and the classic panel view (`#dashboard`) are available in collapsible HUD drawers.

- **Transparent AR Workspace**. Start the camera to write and draw directly over live video with near-zero latency. Use **Show/Hide Toolbars** (`H`) for an uncluttered immersive view, adjust toolbar transparency and dark/light HUD glassmorphism in HUD Settings, or enable **Accessibility Mode** for larger targets and tremor smoothing.
- **Brushes, Shapes & Exports**. Choose Pen, Pencil, Marker, Highlighter, Neon brush, Rainbow pen, Eraser (with independent Full-Hand Eraser thickness and S/M/L/XL presets), Line, Rectangle, Circle, Arrow, Triangle, 9 colour presets plus custom colour picker, Undo/Redo, Clear with confirmation, local Save, **Transparent PNG Export**, and **Camera Snapshot** (compositing live video + air drawings).
- **Instant Gestures**:
  - **1 Finger**: Point with your index finger to write/draw immediately over the canvas.
  - **Full Hand**: Open all fingers wide (open palm) to use the live palm eraser over any ink without losing your active pen tool.
  - **2 Fingers**: Hold index + middle fingers up to lift the pen & hover freely without drawing; hold 450ms to toggle Drawing / Control mode, or swipe Left/Right horizontally in Drawing mode to Undo/Redo.
  - **Pinch**: Pinch thumb and index over toolbar buttons, colours, or sliders to click or adjust them cleanly.
  - **Fist**: Close your fist to stop writing/erasing; hold 850ms in Drawing mode to open clear confirmation.
- **Calibrate & Test**. Open **Calibrate Tracking** for 3-step Auto Calibration or Manual Calibration (live pinch ratio gauge, reach preview, open/pinch captures, handedness, and mirror toggle). Use the **15-Pose Accuracy Test** (single-trial or hands-free Auto-Run) to measure real recognition accuracy.

## Tracking and measurements

MediaPipe tracks a single active hand (`numHands: 1`) at up to 60 FPS using GPU-first WebGL inference (falling back to CPU in-worker or main thread if workers are unavailable). The gesture engine uses a low-latency One Euro filter (`12 Hz` cutoff, responsive velocity gain), palm-normalized pinch distance, target snapping over UI buttons, and hand-loss stroke completion. Camera frames stay in the browser and are discarded immediately after processing.

Tracking FPS counts completed inference frames per second. Latency measures end-to-end processing time from submitting a camera frame (`480px`-capped downsampled bitmap) to updating gesture controls. Hover over Latency to see raw model inference time separately. Hand ID is the model’s handedness confidence. The **Gesture Accuracy Test** reports measured results for 15 requested poses and displays the real measured score in System Dashboard.

The unit tests cover synthetic 21-landmark sequences for instant 1-finger writing, live full-hand palm eraser switching, hand-loss stroke completion, 2-finger pen-up hover & swipe undo/redo, fast pinch clicks over buttons/sliders, closed fist clear confirmation, and AR mapping. To verify real-world tracking, use a physical webcam to check camera permissions and switching, mirrored overlay alignment, both hands, calibration reach, gesture accuracy, and tracking feel on the target device.
