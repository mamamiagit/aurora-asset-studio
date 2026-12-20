# Aurora Asset Studio for iPhone

A mobile-first, installable web app for creating and editing Xbox 360 Aurora `.asset` containers.

## Implemented
- iPhone Safari layout and Add to Home Screen support
- Four Aurora asset groups: `GL` (icon/banner), `GC` (cover), `BK` (background), and `SS` (screenshots)
- Aurora's 25-entry RXEA v1 asset container layout
- Import existing `.asset` files
- Preserve existing DXT1, DXT4/DXT5, and other texture payloads unchanged when not replaced
- Preserve empty-entry texture-header residue and stored offsets when opening and re-exporting a group
- Compact screenshot gaps and move screenshots earlier or later without re-importing images
- Decode existing linear ARGB8888 and DXT4/BC3 textures for preview
- Encode newly imported artwork as DXT4/BC3 or uncompressed linear ARGB8888
- Choose compression for newly replaced images from the export settings
- Import images from Photos or Files
- Resize to Aurora's target sizes and write linear ARGB8888 texture data
- Export one `.asset` file or a ZIP containing all populated groups
- Local-only processing, with offline service-worker support

## Current limitations
- The browser BC3 encoder uses a standard endpoint-and-palette block encoder. It is not yet a byte-for-byte port of XboxUnity's DirectXTex-derived encoder, which reproduces AuroraAsset.dll's dithering and floating-point behavior.
- DXT output has format/header and round-trip tests, but still needs comparison against known-good AuroraAsset.dll output and testing on a real Xbox 360.
- FTP transfer to an Xbox 360 and online artwork search are not implemented.

## Versioning

The project is pre-1.0 and uses semantic versioning in the `0.x.y` range. The current testing build is `0.2.0-beta.1`. Increment the patch number (`0.2.1`) for small fixes, the minor number (`0.3.0`) for notable feature additions or changes, and the beta counter (`0.2.0-beta.2`) for another beta build of the same planned release. Use `1.0.0` only when the project is considered stable and its core format workflows have been validated. Do not treat beta builds as stable releases.

## Run / install
Serve this directory over HTTPS. Open its URL in Safari, tap Share, then Add to Home Screen. The service worker enables offline use after the first successful visit.

## Testing branch changes

The `upstream-format-upgrades` branch adapts selected container and texture-layout ideas from XboxUnity/AuroraAssetEditor’s Rust implementation. It preserves empty-entry metadata, adds screenshot compaction/reordering, and supports BC3/DXT5 texture creation and preview. The current JavaScript encoder is a compatible baseline, not the upstream encoder's byte-identical DirectXTex port. FTP workflow and artwork search have not been ported. Run `node test-format.js` to execute the format tests before using exported files on a console.

## Format notes
The container writer follows the RXEA v1 20-byte file header, 25 x 64-byte entry table, 2048-byte data start, and sequential texture payload layout used by XboxUnity/AuroraAssetEditor. New texture headers and linear ARGB surface layout follow the project's `TextureHeader`, `SurfaceLayout`, and `argb::pack` implementation. The DXT4/BC3 path uses format code `0x14`, 8-in-16 GPU byte order, and the padded linear surface pitch used by the Xbox 360 texture layout.
