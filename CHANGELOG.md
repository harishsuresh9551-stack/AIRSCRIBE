# Changelog

## Unreleased

- Streamlined controls and latency: removed virtual keyboard and `Typing` mode/column across AR HUD, Dashboard, and Preferences; tuned MediaPipe tracking (`numHands: 1`, 60 FPS frame submission, `480px` resize width, `12 Hz` One Euro filter cutoff) for instant response.
- Replaced pinch-to-draw with **1 Finger** instant writing and added **Full Hand** open-palm live erasing directly over strokes without altering the selected pen tool, plus **2 Fingers** pen-up hover / mode toggle / horizontal swipe undo-redo and **Pinch** UI button/slider control.
- Made the fullscreen live-webcam Transparent AR Workspace the default home screen with top-left `AIRSCRIBE` and top-right `Designed by HARISH SAI KRISHNAN` HUD layout, collapsible analytics & settings drawers, immersive Hide Toolbars mode (`H`), and Dark/Light HUD glassmorphism themes.
- Added the Neon brush, Arrow shape, custom colour picker, independent eraser thickness, S/M/L/XL thickness presets, Camera Snapshot export (compositing live camera + drawings), and live cursor pose indicators (`writing` & dynamic-size `eraser` ring).
- Added Open Palm eraser, Two Fingers Drawing/Control switch, Drawing-mode Swipe Left/Right Undo/Redo, gesture customization options, adjustable toolbar transparency, and Accessibility Mode (enlarged controls + tremor compensation).
- Added the fullscreen Transparent AR Webcam Workspace with a transparent drawing canvas layered directly over the live camera feed, colour palette, drawing toolbar, local artwork save, and transparent PNG export.
- Added Manual Calibration alongside Auto Calibration (live pinch ratio gauge, reach bounds preview, pinch/open quick captures, mirror webcam toggle, and left/right handedness controls) plus hands-free Auto-Run for the 15-pose Gesture Accuracy Test.
- Improved gesture precision with GPU-first worker initialization, monotonic MediaPipe timestamps, downscaled frame bitmaps for high-res cameras, pre-pinch target lock hysteresis, smart target snapping, and 1:1 AR fingertip coordinate mapping.
- Configured Vite for `/AIRSCRIBE/` and added the GitHub Actions deployment workflow for GitHub Pages.
- Reduced cursor jitter and required stable pinch closure and release before activating a key or drawing tool.
- Kept fingertip tracking on the selected hand across frames and made virtual caret controls respect composed characters.
- Smoothed ink paths, made the highlighter opacity consistent, and based rainbow color changes on distance travelled.
- Added automatic progress through reach and pinch calibration, with separate measured close and release thresholds.
- Scheduled inference from available video frames with one frame in flight and measured latency through the gesture update.

- Rebuilt the desktop dashboard around the supplied reference, including the neon header, compact sidebar, split webcam and canvas, full-width keyboard, and right-hand controls.
- Added direct keyboard switches for predictive text and autocorrect, an expanded symbol layout, a separate brush settings panel, and measured confidence and status displays.
- Added a labelled standby image with a local landmark overlay and an editable neon sample stroke.
- Added the Drawing-mode fist shortcut with a hold-to-request confirmation, contextual gesture help, and an expanded labelled pose test.
- Replaced the standby portrait with the supplied photo, clarified system camera permission errors, and tightened pinch selection and stroke handling.

## 1.0.0

- Added the AIRSCRIBE workspace for gesture typing, drawing, and navigation with mouse, touch, and keyboard fallbacks.
- Added local MediaPipe tracking, mirrored landmarks, camera selection, calibration, keyboard prediction, drawing history, PNG export, and measured system statistics.
- Added synthetic gesture tests, locally stored preferences, and setup instructions.
