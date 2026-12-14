# AIRSCRIBE

Gesture-Based Virtual Typing & Smart Drawing. Designed by HARISH SAI KRISHNAN.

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

AIRSCRIBE opens directly into the **fullscreen live webcam AR workspace** (`#ar`), placing a transparent interactive drawing canvas, floating virtual keyboard, colour palette, and drawing toolbar directly over the live camera feed. Advanced analytics, gesture customization, themes, and the classic panel view (`#dashboard`) are available in collapsible HUD drawers.

- **Transparent AR Workspace**. Start the camera to write, draw, and place typed text directly over live video. Use **Show/Hide Toolbars** (`H`) for an uncluttered immersive view, adjust toolbar/keyboard transparency and dark/light HUD glassmorphism in HUD Settings, or enable **Accessibility Mode** for larger targets and tremor smoothing.
- **Brushes, Shapes & Exports**. Choose Pen, Pencil, Marker, Highlighter, Neon brush, Rainbow pen, Eraser (with independent thickness and S/M/L/XL gesture presets), Line, Rectangle, Circle, Arrow, Triangle, 9 colour presets plus custom colour picker, Undo/Redo, Clear with confirmation, local Save, **Transparent PNG Export**, and **Camera Snapshot** (compositing live video + air drawings).
- **Virtual Keyboard & AR Text**. Toggle the translucent floating QWERTY/123 keyboard, Predictive Text, Auto-Correct, Clipboard Copy, adjustable keyboard size/transparency, and **Place on AR** to position and stamp typed text directly over the live camera feed.
- **Gestures**. Index finger moves the cursor; pinch & release selects keys/tools; pinch & drag draws or adjusts sliders; hold Open Palm & release to pause/resume; hold Two Fingers to toggle Drawing/Typing; Swipe Left/Right in Drawing mode to Undo/Redo; hold a Fist in Drawing mode to open clear confirmation.
- **Calibrate & Test**. Open **Calibrate Tracking** for 3-step Auto Calibration or Manual Calibration (live pinch ratio gauge, reach preview, open/pinch captures, handedness, and mirror toggle). Use the **15-Pose Accuracy Test** (single-trial or hands-free Auto-Run) to measure real recognition accuracy.

## Tracking and measurements

MediaPipe detects up to two hands and returns 21 landmarks for each. The gesture engine follows one hand, selected by handedness preference and wrist position across frames. It uses palm-normalized pinch distance, a One Euro filter, pre-pinch target lock hysteresis, press and release thresholds, stable hover, and debounce. The worker attempts WebGL GPU acceleration first and falls back to CPU in-worker (or main thread if workers are unavailable). Camera frames stay in the browser and are discarded after processing.

Tracking FPS counts completed inference frames per second. Latency measures the time from submitting a camera frame to updating gesture controls. Hover over Latency to see model inference time separately. Typing speed estimates five-character words per minute from recent typing events and clears after inactivity. Hand ID is the model’s handedness confidence. The **Gesture Accuracy Test** reports measured results for 15 requested poses (with single-trial or hands-free Auto-Run mode) and displays the real measured score in System Dashboard.

The unit tests cover synthetic 21-landmark sequences for pointing, pinching, target locking, debounce, hand loss, drawing, pause and resume, mode changes, and swipes. To verify real-world tracking, use a physical webcam to check camera permissions and switching, mirrored overlay alignment, both hands, calibration reach, gesture accuracy, and inference speed on the target laptop.
