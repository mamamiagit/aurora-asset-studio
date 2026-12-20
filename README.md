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
- Decode existing linear ARGB8888 textures for preview
- Import images from Photos or Files
- Resize to Aurora's target sizes and write linear ARGB8888 texture data
- Export one `.asset` file or a ZIP containing all populated groups
- Local-only processing, with offline service-worker support

## Current limitations
- Newly imported images are written as uncompressed linear ARGB8888. DXT4/BC3 encoding is not implemented yet.
- Existing compressed textures are retained but not previewed or decoded.
- FTP transfer to an Xbox 360 and online artwork search are not implemented.

## Run / install
Serve this directory over HTTPS. Open its URL in Safari, tap Share, then Add to Home Screen. The service worker enables offline use after the first successful visit.

## Testing branch changes

The `upstream-format-upgrades` branch adapts selected container-handling ideas from XboxUnity/AuroraAssetEditor’s Rust implementation. It preserves empty-entry metadata and adds screenshot compaction/reordering. The BC3 encoder, compressed-texture preview, FTP workflow, and artwork search have not been ported in this branch yet. Run `node test-format.js` to execute the format tests before using exported files on a console.

## Format notes
The container writer follows the RXEA v1 20-byte file header, 25 x 64-byte entry table, 2048-byte data start, and sequential texture payload layout used by XboxUnity/AuroraAssetEditor. New texture headers and linear ARGB surface layout follow the project's `TextureHeader`, `SurfaceLayout`, and `argb::pack` implementation. The app deliberately does not claim DXT compression support.
