APP ICON (since 2026-12-02): the brush 聞 — brush/
  brush/source.jpg            the painting (framed, on washi)
  design/brush-icon.py        lifts the ink off as alpha, regenerates the vermilion ground full-bleed, writes
                              every launcher layer (background / foreground / monochrome), legacy, store and iOS icon
  brush/icon-512|1024.png     the flat icon; brush/ink-1024.png and ground-1024.png the two layers
  Rebuild: uv run --with pillow --with numpy --with scipy python design/brush-icon.py

The files below are the earlier typeset seal, kept for reference. scripts/icons.py renders it and would
overwrite the brush icons, so do not run it unless you mean to switch back.

聞き書き — logo

The seal: 聞 (kiku, "to listen"), cut white into vermilion (白文印). Straight, square, corner radius 3%.
The character is the app's serif (SIL OFL 1.1) converted to an outline, so no font is needed.

Colours   vermilion #cb3d17 (night #e5603c), the ground of the brush icon (since 2026-12-17; the seal files below
          still carry the earlier #bb2f1c / #e5543c) · washi #e6e5dd · night #141516 · letter #f4f1ea

seal.svg / seal-512|1024|2048.png    the seal alone; the letter is cut through (transparent)
seal-white-letter.svg / -1024.png    the seal alone; the letter filled paper-white (any background)
seal-night.svg / -1024.png           the brighter night vermilion
icon-seal-512|1024.png               THE APP ICON: the seal fills the tile (512 = F-Droid/store, 1024 = iOS)
icon-light.svg / -512|1024.png       alternative: the seal on washi (design/icon-washi.html makes the full set)
icon-dark.svg / -1024.png            app icon on night paper
android-foreground.svg / -432.png    adaptive foreground for the washi alternative (the app now uses the letter alone on #bb2f1c)
