/* Aurora .asset container support, based on XboxUnity/AuroraAssetEditor (Unlicense).
   This browser port writes linear ARGB8888 textures. Existing entries in supported
   asset files are retained byte-for-byte when not replaced. */
(function (root) {
  'use strict';
  const MAGIC = 0x52584541; // RXEA
  const VERSION = 1;
  const HEADER_SIZE = 20;
  const ENTRY_SIZE = 64;
  const ENTRY_COUNT = 25;
  const DATA_START = 2048;
  const GROUPS = {
    GL: { name: 'Icon & Banner', slots: [0, 1] },
    GC: { name: 'Cover', slots: [2] },
    BK: { name: 'Background', slots: [4] },
    SS: { name: 'Screenshots', slots: Array.from({ length: 20 }, (_, i) => i + 5) }
  };
  const TARGETS = {
    0: { name: 'Icon', width: 64, height: 64, group: 'GL' },
    1: { name: 'Banner', width: 420, height: 95, group: 'GL' },
    2: { name: 'Cover', width: 900, height: 600, group: 'GC' },
    4: { name: 'Background', width: 1280, height: 720, group: 'BK' }
  };
  for (let i = 0; i < 20; i++) TARGETS[i + 5] = { name: `Screenshot ${i + 1}`, width: 1000, height: 562, group: 'SS' };
  const align = (n, a) => Math.ceil(n / a) * a;
  const u32 = (view, offset) => view.getUint32(offset, false);
  const put32 = (view, offset, value) => view.setUint32(offset, value >>> 0, false);

  function makeArgbTexture(width, height, rgba) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192) throw new Error('Image dimensions must be between 1 and 8192 pixels.');
    if (!rgba || rgba.length !== width * height * 4) throw new Error('Pixel buffer does not match the image dimensions.');
    // Xbox 360 linear surface layout: 32-pixel width/height alignment and 256-byte pitch alignment.
    const rowPitch = align(align(width, 32) * 4, 256);
    const paddedRows = align(height, 32);
    const data = new Uint8Array(rowPitch * paddedRows);
    for (let y = 0; y < height; y++) {
      let dst = y * rowPitch;
      let src = y * width * 4;
      for (let x = 0; x < width; x++, src += 4, dst += 4) {
        data[dst] = rgba[src + 3];     // A
        data[dst + 1] = rgba[src];     // R
        data[dst + 2] = rgba[src + 1]; // G
        data[dst + 3] = rgba[src + 2]; // B
      }
    }
    const words = new Uint32Array(13);
    words[0] = 3;
    words[1] = 1;
    words[5] = 0xffff0000;
    words[6] = 0xffff0000;
    words[7] = ((rowPitch / 128) << 22) | 2; // fetch pitch, 2D constant
    words[8] = (2 << 6) | 6;                 // 8-in-32 endian, ARGB8888
    words[9] = ((height - 1) << 13) | (width - 1);
    words[10] = (2 << 1) | (1 << 4) | (0 << 7) | (3 << 10); // BGRA channel swizzle
    words[12] = (1 << 11) | (1 << 9);       // packed mips, 2D texture
    const header = new Uint8Array(52);
    const view = new DataView(header.buffer);
    for (let i = 0; i < words.length; i++) put32(view, i * 4, words[i]);
    return { header, data, width, height, format: 'ARGB8888', rowPitch };
  }


  // BC3/DXT5 encoder. Blocks use the Xbox 360 linear surface layout and 8-in-16 GPU byte order.
  function makeBc3Texture(width, height, rgba) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192) throw new Error('Image dimensions must be between 1 and 8192 pixels.');
    if (!rgba || rgba.length !== width * height * 4) throw new Error('Pixel buffer does not match the image dimensions.');
    const blocksWide = Math.ceil(width / 4), blocksHigh = Math.ceil(height / 4);
    const rowPitch = align(align(blocksWide, 32) * 16, 256);
    const paddedRows = align(blocksHigh, 32);
    const data = new Uint8Array(rowPitch * paddedRows);
    const pack565 = (r,g,b) => ((Math.round(r*31/255)<<11)|(Math.round(g*63/255)<<5)|Math.round(b*31/255));
    const unpack565 = v => [((v>>11)&31)*255/31,((v>>5)&63)*255/63,(v&31)*255/31];
    for(let by=0;by<blocksHigh;by++) for(let bx=0;bx<blocksWide;bx++) {
      const px=[];
      for(let y=0;y<4;y++) for(let x=0;x<4;x++) {
        const sx=Math.min(width-1,bx*4+x), sy=Math.min(height-1,by*4+y), p=(sy*width+sx)*4;
        px.push([rgba[p],rgba[p+1],rgba[p+2],rgba[p+3]]);
      }
      const out=new Uint8Array(16), alphas=px.map(p=>p[3]);
      let a0=Math.max(...alphas),a1=Math.min(...alphas);
      if(a0===a1){if(a0===0)a0=1;else a1=Math.max(0,a0-1);}
      out[0]=a0;out[1]=a1;
      const ap=[a0,a1];
      if(a0>a1){for(let i=1;i<=6;i++)ap.push(((7-i)*a0+i*a1)/7);}
      else {for(let i=1;i<=4;i++)ap.push(((5-i)*a0+i*a1)/5);ap.push(0,255);}
      let abits=0n;
      for(let i=0;i<16;i++){let best=0,err=Infinity;for(let j=0;j<8;j++){const d=(alphas[i]-ap[j])**2;if(d<err){err=d;best=j;}}abits|=BigInt(best)<<BigInt(3*i);}
      for(let i=0;i<6;i++)out[2+i]=Number((abits>>BigInt(8*i))&255n);
      let lo=[255,255,255],hi=[0,0,0];
      for(const p of px)for(let c=0;c<3;c++){lo[c]=Math.min(lo[c],p[c]);hi[c]=Math.max(hi[c],p[c]);}
      let c0=pack565(hi[0],hi[1],hi[2]),c1=pack565(lo[0],lo[1],lo[2]);
      if(c0<=c1){if(c0===c1){if(c0<65535)c0++;else c1--;}else [c0,c1]=[c1,c0];}
      const col0=unpack565(c0),col1=unpack565(c1);
      const palette=[col0,col1,[0,1,2].map(c=>(2*col0[c]+col1[c])/3),[0,1,2].map(c=>(col0[c]+2*col1[c])/3)];
      let cbits=0;
      for(let i=0;i<16;i++){let best=0,err=Infinity;for(let j=0;j<4;j++){const d=(px[i][0]-palette[j][0])**2+(px[i][1]-palette[j][1])**2+(px[i][2]-palette[j][2])**2;if(d<err){err=d;best=j;}}cbits|=best<<(2*i);}
      out[8]=c0&255;out[9]=c0>>8;out[10]=c1&255;out[11]=c1>>8;
      out[12]=cbits&255;out[13]=(cbits>>>8)&255;out[14]=(cbits>>>16)&255;out[15]=(cbits>>>24)&255;
      data.set(out,by*rowPitch+bx*16);
    }
    for(let i=0;i+1<data.length;i+=2){const v=data[i];data[i]=data[i+1];data[i+1]=v;}
    const words=new Uint32Array(13);
    words[0]=3;words[1]=1;words[5]=0xffff0000;words[6]=0xffff0000;
    words[7]=((rowPitch/128)<<22)|2;
    words[8]=(1<<6)|0x14;
    words[9]=((height-1)<<13)|(width-1);
    words[10]=(0<<1)|(1<<4)|(2<<7)|(3<<10);
    words[12]=(1<<11)|(1<<9);
    const header=new Uint8Array(52),view=new DataView(header.buffer);
    for(let i=0;i<words.length;i++)put32(view,i*4,words[i]);
    return {header,data,width,height,format:'DXT4/BC3',rowPitch};
  }

  function decodeBc3(entry) {
    const info=headerInfo(entry.header);
    if(info.formatCode!==0x14||info.endian!==1)return null;
    const blocksWide=Math.ceil(info.width/4),blocksHigh=Math.ceil(info.height/4);
    const rowPitch=info.pitch;
    if(!rowPitch||entry.data.length<(blocksHigh-1)*rowPitch+blocksWide*16)return null;
    const src=entry.data.slice();
    for(let i=0;i+1<src.length;i+=2){const v=src[i];src[i]=src[i+1];src[i+1]=v;}
    const rgba=new Uint8ClampedArray(info.width*info.height*4);
    for(let by=0;by<blocksHigh;by++)for(let bx=0;bx<blocksWide;bx++){
      const o=by*rowPitch+bx*16,a0=src[o],a1=src[o+1];let bits=0n;
      for(let i=0;i<6;i++)bits|=BigInt(src[o+2+i])<<BigInt(8*i);
      const ap=[a0,a1];
      if(a0>a1){for(let i=1;i<=6;i++)ap.push(Math.round(((7-i)*a0+i*a1)/7));}
      else{for(let i=1;i<=4;i++)ap.push(Math.round(((5-i)*a0+i*a1)/5));ap.push(0,255);}
      const c0=src[o+8]|(src[o+9]<<8),c1=src[o+10]|(src[o+11]<<8);
      const cv=v=>[((v>>11)&31)*255/31,((v>>5)&63)*255/63,(v&31)*255/31];
      const p0=cv(c0),p1=cv(c1),cp=[p0,p1,[0,1,2].map(c=>(2*p0[c]+p1[c])/3),[0,1,2].map(c=>(p0[c]+2*p1[c])/3)];
      const cb=(src[o+12]|(src[o+13]<<8)|(src[o+14]<<16)|(src[o+15]<<24))>>>0;
      for(let i=0;i<16;i++){const x=bx*4+i%4,y=by*4+Math.floor(i/4);if(x>=info.width||y>=info.height)continue;const ci=(cb>>>(2*i))&3,ai=Number((bits>>BigInt(3*i))&7),d=(y*info.width+x)*4;rgba[d]=Math.round(cp[ci][0]);rgba[d+1]=Math.round(cp[ci][1]);rgba[d+2]=Math.round(cp[ci][2]);rgba[d+3]=Math.round(ap[ai]);}
    }
    return {width:info.width,height:info.height,rgba};
  }
\n  function headerInfo(header) {
    if (!header || header.length !== 52) throw new Error('Texture header must be 52 bytes.');
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    const fetch1 = u32(view, 32);
    const size = u32(view, 36);
    const fetch0 = u32(view, 28);
    return {
      width: (size & 0x1fff) + 1,
      height: ((size >>> 13) & 0x1fff) + 1,
      formatCode: fetch1 & 0x3f,
      endian: (fetch1 >>> 6) & 3,
      pitch: ((fetch0 >>> 22) & 0x1ff) * 128
    };
  }

  function decodeArgb(entry) {
    const info = headerInfo(entry.header);
    if (info.formatCode !== 6 || info.endian !== 2) return null;
    const rowPitch = info.pitch;
    if (!rowPitch || entry.data.length < rowPitch * (info.height - 1) + info.width * 4) return null;
    const rgba = new Uint8ClampedArray(info.width * info.height * 4);
    for (let y = 0; y < info.height; y++) {
      let src = y * rowPitch;
      let dst = y * info.width * 4;
      for (let x = 0; x < info.width; x++, src += 4, dst += 4) {
        rgba[dst] = entry.data[src + 1];
        rgba[dst + 1] = entry.data[src + 2];
        rgba[dst + 2] = entry.data[src + 3];
        rgba[dst + 3] = entry.data[src];
      }
    }
    return { width: info.width, height: info.height, rgba };
  }

  function parseAsset(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length < DATA_START) throw new Error('File is too small to be an Aurora .asset file.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (u32(view, 0) !== MAGIC) throw new Error('This file does not have the Aurora RXEA signature.');
    const version = u32(view, 4);
    if (version !== VERSION) throw new Error(`Unsupported Aurora asset version: ${version}.`);
    const declaredDataSize = u32(view, 8);
    const flags = u32(view, 12);
    const screenshotCount = u32(view, 16);
    const entries = new Array(ENTRY_COUNT);
    const offsets = new Array(ENTRY_COUNT).fill(0);
    const emptyHeaders = new Array(ENTRY_COUNT).fill(null);
    let dataCursor = DATA_START;
    for (let i = 0; i < ENTRY_COUNT; i++) {
      const base = HEADER_SIZE + i * ENTRY_SIZE;
      const offset = u32(view, base);
      offsets[i] = offset;
      const size = u32(view, base + 4);
      const header = bytes.slice(base + 12, base + 64);
      if (size > 0) {
        if (dataCursor + size > bytes.length) throw new Error(`Texture data for slot ${i} extends beyond the end of the file.`);
        entries[i] = { header, data: bytes.slice(dataCursor, dataCursor + size), original: true };
        dataCursor += size;
      } else {
        entries[i] = null;
        emptyHeaders[i] = header;
      }
    }
    if (declaredDataSize && dataCursor - DATA_START > declaredDataSize) throw new Error('The texture data length does not match the file header.');
    return { version, flags, screenshotCount, entries, offsets, emptyHeaders, dataSize: dataCursor - DATA_START };
  }

  function writeAsset(group, entries, original = null) {
    const spec = GROUPS[group];
    if (!spec) throw new Error(`Unknown Aurora asset group: ${group}`);
    const outputEntries = new Array(ENTRY_COUNT).fill(null);
    const chunks = [];
    let dataSize = 0;
    let flags = 0;
    let screenshotCount = 0;
    for (const slot of spec.slots) {
      const entry = entries[slot];
      if (!entry || !entry.header || !entry.data || entry.data.length === 0) continue;
      outputEntries[slot] = { offset: dataSize, size: entry.data.length, header: entry.header, data: entry.data };
      chunks.push(entry.data);
      dataSize += entry.data.length;
      flags |= (1 << slot);
      if (slot >= 5) screenshotCount++;
    }
    const file = new Uint8Array(DATA_START + dataSize);
    const view = new DataView(file.buffer);
    put32(view, 0, MAGIC);
    put32(view, 4, VERSION);
    put32(view, 8, dataSize);
    put32(view, 12, flags);
    put32(view, 16, screenshotCount);
    for (let i = 0; i < ENTRY_COUNT; i++) {
      const base = HEADER_SIZE + i * ENTRY_SIZE;
      const e = outputEntries[i];
      if (!e) {
        if (original?.emptyHeaders?.[i]) file.set(original.emptyHeaders[i], base + 12);
        put32(view, base, original?.offsets?.[i] || 0);
        continue;
      }
      put32(view, base, e.offset);
      put32(view, base + 4, e.size);
      put32(view, base + 8, 0);
      file.set(e.header, base + 12);
    }
    let cursor = DATA_START;
    for (const chunk of chunks) { file.set(chunk, cursor); cursor += chunk.length; }
    return file;
  }

  // Small ZIP writer using the STORE method, avoiding third-party code and external requests.
  const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zipStored(files) {
    const enc = new TextEncoder(); const locals = []; const centrals = []; let offset = 0;
    for (const file of files) {
      const name = enc.encode(file.name); const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data); const crc = crc32(data);
      const local = new Uint8Array(30 + name.length + data.length); const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0, true); lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30); local.set(data, 30 + name.length); locals.push(local);
      const central = new Uint8Array(46 + name.length); const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true); cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); central.set(name, 46); centrals.push(central); offset += local.length;
    }
    const centralSize = centrals.reduce((n, b) => n + b.length, 0); const end = new Uint8Array(22); const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    const total = offset + centralSize + end.length; const out = new Uint8Array(total); let pos = 0; for (const b of locals) { out.set(b, pos); pos += b.length; } for (const b of centrals) { out.set(b, pos); pos += b.length; } out.set(end, pos); return out;
  }

  function compactScreenshots(entries, original = null) {
    const slots = GROUPS.SS.slots;
    const present = slots.map(slot => entries[slot]).filter(Boolean);
    for (const slot of slots) delete entries[slot];
    present.forEach((entry, index) => { entries[slots[index]] = entry; });
    if (original?.emptyHeaders) for (const slot of slots) if (!entries[slot]) original.emptyHeaders[slot] = new Uint8Array(52);
    return entries;
  }
  function moveScreenshot(entries, from, to, original = null) {
    const slots = GROUPS.SS.slots;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= slots.length || to >= slots.length) throw new Error('Screenshot position is out of range.');
    if (!entries[slots[from]]) return entries;
    const list = slots.map(slot => entries[slot] || null);
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    slots.forEach((slot, index) => { if (list[index]) entries[slot] = list[index]; else delete entries[slot]; });
    if (original?.emptyHeaders) for (const slot of slots) if (!entries[slot]) original.emptyHeaders[slot] = new Uint8Array(52);
    return entries;
  }

  root.AuroraFormat = { GROUPS, TARGETS, DATA_START, ENTRY_COUNT, makeArgbTexture, headerInfo, decodeArgb, parseAsset, writeAsset, compactScreenshots, moveScreenshot, makeBc3Texture, decodeBc3, zipStored };
})(typeof window !== 'undefined' ? window : globalThis);
