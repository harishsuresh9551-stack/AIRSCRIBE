# Changelog

## Unreleased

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
