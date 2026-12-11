# Yaru cursor variants

This directory contains three Linux Xcursor themes:

- `themes/Yaru` — the original Yaru cursor set.
- `themes/Yaru Inverted` — inverted foreground colors; the separate shadow
  layer remains unchanged.
- `themes/yaru-white` — derived from the inverted SVG; it has white interiors,
  dark contours, and dark external shadows.

`Yaru Inverted` is rendered from upstream `ubuntu/yaru` master SVG source.
`yaru-white` applies the same paint inversion as `Yaru Inverted`, but as a
direct SVG paint edit instead of a filter: gradient fills become flat white,
solid white paints become black (the dark contours), and solid black details
become white. Filter/clip references and the shadows layer are untouched, so
dark gradients stay dark. No color curves, no discrete quantization, no raster
RGB post-processing — anti-aliasing and alpha stay pixel-identical to the
original Yaru render. Cursor names, hotspots, and animation timing are
preserved.

The local upstream checkout lives at `vendor/yaru/` and is intentionally
ignored by the BOSS repository. The theme folders include the generated
Xcursor binaries, their variant SVG source, and Yaru's CC-BY-SA-4.0 notice.
