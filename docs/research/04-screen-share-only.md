# 04. Screen-share-only mode (no webcam, no mic)

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

Requirement: the app must work with no webcam or sound device, just by sharing the screen. Useful for early tests, and later for teachers whose camera breaks mid-lesson.

## Rule: every device is optional

Treat camera, mic and speakers as optional sources everywhere. The only thing a lesson needs is a WebRTC connection. Concretely:

- **Device check never blocks.** The pre-lesson check shows "No camera found" / "No microphone found" as warnings with a "Continue without" button.
- **The compositor works with zero camera sources.** Program feed = screen share only, or slides only, or a placeholder card ("Teacher's camera is off" with the teacher's name and photo) when there is nothing at all.
- **Fixed transceivers.** The teacher always negotiates one video and one audio transceiver to the student, even with no mic. If a device is plugged in later, attach it with `replaceTrack()` without renegotiating. The student side uses receive-only transceivers when it has no devices (`addTransceiver('video', { direction: 'recvonly' })`). https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/addTransceiver
- **Silent audio track for the recording.** With no mic, create a silent track (AudioContext → `createMediaStreamDestination`) so the MP4 always has an audio track and timing stays consistent. (Design advice.)
- **Device hot-plug.** Listen for `devicechange` and offer newly connected devices.

## System audio

When the teacher shares a video or audio clip, they'll want its sound too:

- In Electron, the screen-share handler can include `audio: 'loopback'` to capture system audio on Windows. https://www.electronjs.org/docs/latest/api/desktop-capturer
- In Chrome, system audio works when sharing a whole screen on Windows (tab audio works everywhere); macOS needs Chrome 141+ and macOS 14.2+. https://blog.addpipe.com/screen-recording-with-system-sounds-in-chrome.md ; https://developer.chrome.com/docs/web-platform/screen-sharing-controls
- Mix system audio into the program audio with WebAudio, with its own volume slider. Watch out for echo: if the teacher isn't using headphones, the student's voice played on speakers is captured by loopback. Suggest headphones, or exclude your own app's audio output where the OS allows.

## Student side with no devices

- A student with no camera/mic can still watch and listen, and use chat.
- **Autoplay:** browsers block audio playback until the user clicks something. Put a **Join lesson** button before the call screen (that click unlocks audio), and set `playsinline` on video for iOS. https://developer.chrome.com/blog/autoplay

## Test mode

For your own testing, add a dev-only "test lesson" that connects the desktop app to a browser tab on the same or another machine, with screen share only. It exercises signaling, TURN, recording and upload without any booking or devices.
