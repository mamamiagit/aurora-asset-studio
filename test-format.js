const assert = require('node:assert/strict');
require('./aurora-format.js');
const F = globalThis.AuroraFormat;
const width = 256, height = 256;
const rgba = new Uint8Array(width * height * 4);
for (let i = 0; i < rgba.length; i += 4) { rgba[i] = 255; rgba[i + 1] = 12; rgba[i + 2] = 34; rgba[i + 3] = 56; }
const texture = F.makeArgbTexture(width, height, rgba);
assert.equal(texture.rowPitch, 1024);
assert.equal(texture.data.length, 262144);
const words = Array.from({length:13}, (_,i) => new DataView(texture.header.buffer).getUint32(i*4, false));
assert.equal(words[0], 3);
assert.equal(words[1], 1);
assert.equal(words[5], 0xffff0000);
assert.equal(words[6], 0xffff0000);
assert.equal(words[7], 0x02000002);
assert.equal(words[8], 0x86);
assert.equal(words[9], 0x001fe0ff);
assert.equal(words[10], 0x0c14);
assert.equal(words[12], 0x0a00);
const bytes = F.writeAsset('GC', {2:texture});
assert.equal(new DataView(bytes.buffer).getUint32(0, false), 0x52584541);
assert.equal(new DataView(bytes.buffer).getUint32(4, false), 1);
assert.equal(new DataView(bytes.buffer).getUint32(8, false), 262144);
assert.equal(new DataView(bytes.buffer).getUint32(12, false), 4);
assert.equal(bytes.length, 2048 + 262144);
const parsed = F.parseAsset(bytes);
assert.equal(parsed.flags, 4);
assert.equal(parsed.entries[2].data.length, 262144);
const decoded = F.decodeArgb(parsed.entries[2]);
assert.equal(decoded.width, width);
assert.equal(decoded.height, height);
assert.deepEqual(Array.from(decoded.rgba.slice(0,4)), [255,12,34,56]);
// Empty entry offsets and texture-header residue survive an open/save cycle.
const residueFile = bytes.slice();
const residueView = new DataView(residueFile.buffer);
residueView.setUint32(20 + 3 * 64, 0x12345678, false);
residueFile.fill(0x5a, 20 + 3 * 64 + 12, 20 + 4 * 64);
const withResidue = F.parseAsset(residueFile);
assert.equal(withResidue.offsets[3], 0x12345678);
assert.equal(withResidue.emptyHeaders[3][0], 0x5a);
const roundTrip = F.writeAsset('GC', {2: withResidue.entries[2]}, withResidue);
const roundTripView = new DataView(roundTrip.buffer);
assert.equal(roundTripView.getUint32(20 + 3 * 64, false), 0x12345678);
assert.equal(roundTrip[20 + 3 * 64 + 12], 0x5a);

// Screenshot management compacts gaps and supports drag-order operations.
const screenshotEntries = {5:{id:'a'},7:{id:'b'},9:{id:'c'}};
F.compactScreenshots(screenshotEntries);
assert.deepEqual(screenshotEntries[5], {id:'a'});
assert.deepEqual(screenshotEntries[6], {id:'b'});
assert.deepEqual(screenshotEntries[7], {id:'c'});
F.moveScreenshot(screenshotEntries, 2, 0);
assert.deepEqual(screenshotEntries[5], {id:'c'});
assert.deepEqual(screenshotEntries[6], {id:'a'});
assert.deepEqual(screenshotEntries[7], {id:'b'});

const zip = F.zipStored([{name:'GC12345678.asset',data:bytes}]);
require('fs').writeFileSync('/tmp/aurora-test.zip', zip);
console.log('Aurora format tests passed.');
