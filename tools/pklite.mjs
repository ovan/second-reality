// Unpacks the shipped .EXE files, which were packed with PKLITE 1.12: the
// release differs from the published source in a few texts and one font.
// Written from the unpacking loop at the start of each file. It comes in two
// variants, for small and large programs, with different codes for the lengths.

export function unpackExe(exe) {
  const header = exe.readUInt16LE(8) * 16;
  if (exe.toString('latin1', 0x1e, 0x24) !== 'PKLITE') throw new Error('not a PKLITE file');
  const large = (exe[0x1d] & 0x20) !== 0;
  // The loop copies itself out of the way first: mov cx,words ... mov si,142h.
  const loop = header + 0x42;
  if (exe[loop - 0xd] !== 0xb9 || exe.readUInt16LE(loop - 6) !== 0x142) throw new Error('unknown PKLITE loader');
  const words = exe.readUInt16LE(loop - 0xc);
  const table = (offset) => (i) => exe[loop + offset + i];
  const lengths = large ? [0x207, 0x212, 0x21d].map(table) : [table(0x161)];
  const distances = table(large ? 0x22d : 0x171);
  const more = large ? 0x19 : 0x0a;

  let si = header + ((0x42 + words * 2 + 15) & ~15);
  let bits = exe.readUInt16LE(si);
  let left = 16;
  si += 2;
  // The next 16 bits are fetched as soon as the last one is used.
  const bit = () => {
    const b = bits & 1;
    bits >>= 1;
    if (--left === 0) {
      bits = exe.readUInt16LE(si);
      si += 2;
      left = 16;
    }
    return b;
  };
  const add = (v) => v * 2 + bit();

  const length = () => {
    let v = add(bit());
    if (!large) {
      if (v) v = add(v);
      if (v >= 6) v = add(v);
      return lengths[0](v);
    }
    if (v >= 2) return v;
    v = add(v);
    if (v) v = add(v);
    if (v >= 5) v = add(v);
    if (v <= 12) return lengths[0](v);
    v = add(v & 3);
    if (v >= 5) v = add(v);
    if (v <= 12) return lengths[1](v);
    v = add(v & 3);
    if (v >= 5) v = add(v);
    return lengths[2](v);
  };
  const distanceHigh = () => {
    if (bit()) return 0;
    let v = add(bit());
    v = add(v);
    if (v < 2) return distances(v);
    v = add(v);
    if (v < 8) return distances(v);
    v = add(v);
    if (v < 0x17) return distances(v);
    return add(v) & 0xdf;
  };

  const out = [];
  for (;;) {
    if (!bit()) {
      out.push(exe[si++]);
      continue;
    }
    let count = length();
    if (count === more) {
      const extra = exe[si++];
      if (extra === 0xff) break;
      if (large && extra === 0xfe) continue; // only moves the segments on
      count += extra;
    }
    const high = count === 2 ? 0 : distanceHigh();
    const distance = high * 256 + exe[si++];
    if (distance === 0 || distance > out.length) throw new Error(`bad distance ${distance} at ${out.length}`);
    for (let i = 0; i < count; i++) out.push(out[out.length - distance]);
  }
  return Buffer.from(out);
}

/**
 * Unpacks the data of a program that was packed with LZEXE. The scroller is
 * packed twice: PKLITE was run on a file that LZEXE had already packed.
 */
export function unpackLzexe(data) {
  let si = 0;
  let bits = 0;
  let left = 0;
  const load = () => {
    bits = data.readUInt16LE(si);
    si += 2;
    left = 16;
  };
  load();
  const bit = () => {
    const b = bits & 1;
    bits >>= 1;
    if (--left === 0) load();
    return b;
  };
  const out = [];
  for (;;) {
    if (bit()) {
      out.push(data[si++]);
      continue;
    }
    let count;
    let distance;
    if (bit()) {
      const lo = data[si++];
      const hi = data[si++];
      distance = 0x2000 - (lo | ((hi & 0xf8) << 5));
      count = (hi & 7) + 2;
      if (count === 2) {
        const extra = data[si++];
        if (extra === 0) break;
        if (extra === 1) continue; // only moves the segments on
        count = extra + 1;
      }
    } else {
      count = bit() * 2 + bit() + 2;
      distance = 0x100 - data[si++];
    }
    if (distance > out.length) throw new Error(`bad distance ${distance} at ${out.length}`);
    for (let i = 0; i < count; i++) out.push(out[out.length - distance]);
  }
  return Buffer.from(out);
}
