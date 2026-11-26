STLWKR is original application code for William Steele's home 3D-print shop.

It is not a copy or fork of CthulHue (https://github.com/LabcraftStudio/CthulHue, AGPL-3.0).
No CthulHue source file is included. The painter, mesh tools, 3MF writer, quote,
checkout, and shop desk were written for this project.

The per-triangle `paint_color` values follow the public TriangleSelector bit
encoding used by Bambu Studio and PrusaSlicer. That format was reimplemented
from the published description of the encoding (a leaf is a 2-bit split count
of 0 plus a 2-bit state; state 3 escapes to extra nibbles; the hex string is
stored least-significant nibble last). Whole-triangle codes are slot 1 = "4",
slot 2 = "8", slot 3 = "0C", slot 4 = "1C".

Bambu PLA color names and the hex values customers see are product colors,
not a copy of Bambu Studio's filament catalog source.

Third-party libraries, used unmodified from npm:

- three.js — MIT
- three-mesh-bvh — MIT
- JSZip — MIT or GPLv3
- Next.js, React, and the shadcn/ui primitives — their own licenses

Bambu Lab, Bambu Studio, H3C, and PLA Basic are trademarks of their owners.
STLWKR is not affiliated with Bambu Lab or Labcraft Studio.
