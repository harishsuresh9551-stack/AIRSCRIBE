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

The dashboard places the camera and canvas above the keyboard, with Modes, Gesture Library, System Dashboard, and Pen & Brush Settings on the right. Use **AR Workspace** (header, sidebar, or panel icon) to open the **fullscreen live webcam AR workspace**, which layers a transparent drawing canvas, floating virtual keyboard, colour palette, and drawing toolbar directly over the live camera feed.

The camera shows the standby portrait until you start it. Landmarks appear on the live feed when MediaPipe detects a hand. The canvas starts with an editable neon sample stroke. Use **Undo** or **Clear Canvas** for a blank canvas.

- **Transparent AR Workspace**. Open **AR View** to write and draw directly over the live webcam feed with a transparent canvas, floating glassmorphic keyboard, colour palette, brush/shape toolbar, 1:1 fingertip lock or calibrated reach, mirror toggle, local Save, transparent PNG export, and fullscreen controls.
- **Typing**. Point at a virtual key, wait for the cursor ring to fill, pinch your thumb and index finger together, then release. Use the onscreen keys or type directly in the text area. Selecting a suggestion inserts it at the caret. Optional autocorrect handles common English typos.
- **Drawing**. Hold a pinch and move it on the canvas. Release to finish the stroke or shape. In Drawing mode, point first and then hold a fist to open the clear confirmation. Mouse and touch drawing work in every mode. With keyboard focus on the canvas, use the arrow keys to move and Space to start or finish a stroke. Escape cancels the current stroke. Ctrl+Z or ⌘Z undoes and adding Shift redoes. PNG export saves the artwork with transparency.
- **Control**. Click ordinary workspace controls by pointing and pinching. In Control mode, swipe left or right to change pages and up or down to scroll. Pinch and drag a slider to adjust it. Hold up your index and middle fingers to cycle modes. Hold an open palm to pause, then point to resume.
- **Calibrate**. Start the camera and open **Calibrate Tracking**. Use **Auto Calibration** to capture your upper-left reach, lower-right reach, and closed pinch automatically, or switch to **Manual Calibration** to tune reach bounds, pinch thresholds, live ratio captures, handedness, and camera mirroring.

## Tracking and measurements

MediaPipe detects up to two hands and returns 21 landmarks for each. The gesture engine follows one hand, selected by handedness preference and wrist position across frames. It uses palm-normalized pinch distance, a One Euro filter, pre-pinch target lock hysteresis, press and release thresholds, stable hover, and debounce. The worker attempts WebGL GPU acceleration first and falls back to CPU in-worker (or main thread if workers are unavailable). Camera frames stay in the browser and are discarded after processing.

Tracking FPS counts completed inference frames per second. Latency measures the time from submitting a camera frame to updating gesture controls. Hover over Latency to see model inference time separately. Typing speed estimates five-character words per minute from recent typing events and clears after inactivity. Hand ID is the model’s handedness confidence. The **Gesture Accuracy Test** reports measured results for 15 requested poses (with single-trial or hands-free Auto-Run mode) and displays the real measured score in System Dashboard.

The unit tests cover synthetic 21-landmark sequences for pointing, pinching, target locking, debounce, hand loss, drawing, pause and resume, mode changes, and swipes. To verify real-world tracking, use a physical webcam to check camera permissions and switching, mirrored overlay alignment, both hands, calibration reach, gesture accuracy, and inference speed on the target laptop.
