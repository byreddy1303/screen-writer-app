# Joystick

A small Mac app: a joystick that floats over every window and scrolls the page you're working in, at the pace you like.
Pull the middle, and the page goes that way; farther is faster; lift, and it stops. Drag the woven band to put it anywhere.
It stays until you close it.

- **Rings.** Read, Skim and Fly. Each is ten times as fast as the one inside it, so that the same movement of the hand always changes the pace by the same share.
- **What it moves.** The window in use, at the place where the pen last wrote in it. Set it down on another window to move that one.
- **Slides.** The small button under the knob changes between scrolling and turning slides with the arrow keys.
- **Under the pen.** Hold Control-Option-J, or the pen's middle button, to open it where the pen is.

It needs one permission, Accessibility, because macOS asks before any app may scroll another. It keeps nothing about what you do and never uses the network.

`scripts/build.sh` makes the app on a Mac, `Tests/mac/run.sh` tries it there with a made-up hand, and `scripts/dmg.sh` makes the disk image.

The font is Eczar SemiBold, under the SIL Open Font License.
