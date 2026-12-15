# Vendored MindAR (image tracking)

`mind-ar@1.2.5` (MIT, © hiukim) — `dist/mindar-image.prod.js` and its two chunks, copied verbatim
except for three node-only `require()` calls inside the bundled tfjs (node-fetch, util,
string_decoder), which are stubbed so browser bundlers don't try to resolve them. Those paths
only run under Node.

Why vendored: the npm package depends on `canvas` (native build, painful on Windows) for its
offline compiler, which Tether doesn't use. The prebuilt browser bundle has no such dependency.

To update: `npm pack mind-ar@<version>`, copy `dist/mindar-image.prod.js` + the chunks it imports,
re-apply the three stubs (grep for `require(`).
