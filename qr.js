/* Small offline QR Code encoder: byte mode, versions 1-15, error correction M or Q. */
(function (root) {
  var ECC = {
    M: { bits: 0, per: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10] },
    Q: { bits: 3, per: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30], blocks: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12] }
  };

  function rawModules(v) {
    var n = (16 * v + 128) * v + 64;
    if (v >= 2) { var a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
    return n;
  }

  // Reed-Solomon arithmetic over GF(256), polynomial 0x11D.
  function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; }
  function divisor(degree) {
    var r = [], i, j, k = 1;
    for (i = 0; i < degree - 1; i++) r.push(0);
    r.push(1);
    for (i = 0; i < degree; i++) {
      for (j = 0; j < degree; j++) { r[j] = mul(r[j], k); if (j + 1 < degree) r[j] ^= r[j + 1]; }
      k = mul(k, 2);
    }
    return r;
  }
  function remainder(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= mul(c, f); });
    });
    return r;
  }

  function encode(text, level) {
    var ecc = ECC[level || 'M'];
    var bytes = Array.from(new TextEncoder().encode(text));
    var version, capacity;
    for (version = 1; ; version++) {
      if (version > 15) throw new Error('Text is too long for this QR maker.');
      capacity = Math.floor(rawModules(version) / 8) - ecc.per[version - 1] * ecc.blocks[version - 1];
      if (4 + (version < 10 ? 8 : 16) + bytes.length * 8 <= capacity * 8) break;
    }

    var bits = [];
    function push(value, length) { for (var i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); }
    push(4, 4); push(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(function (b) { push(b, 8); });
    push(0, Math.min(4, capacity * 8 - bits.length));
    push(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < capacity * 8; pad ^= 0xEC ^ 0x11) push(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // Split into blocks, add correction bytes, interleave.
    var numBlocks = ecc.blocks[version - 1], eccLen = ecc.per[version - 1];
    var total = Math.floor(rawModules(version) / 8);
    var numShort = numBlocks - total % numBlocks, shortData = Math.floor(total / numBlocks) - eccLen;
    var div = divisor(eccLen), blocks = [], at = 0;
    for (var b = 0; b < numBlocks; b++) {
      var len = shortData + (b < numShort ? 0 : 1);
      var d = data.slice(at, at + len); at += len;
      blocks.push({ d: d, e: remainder(d, div) });
    }
    var words = [];
    for (var c = 0; c <= shortData; c++) blocks.forEach(function (k) { if (c < k.d.length) words.push(k.d[c]); });
    for (c = 0; c < eccLen; c++) blocks.forEach(function (k) { words.push(k.e[c]); });

    var size = version * 4 + 17;
    var m = [], fixed = [];
    for (var y = 0; y < size; y++) { m.push(new Array(size).fill(false)); fixed.push(new Array(size).fill(false)); }
    function set(x, y, dark) { m[y][x] = !!dark; fixed[y][x] = true; }

    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (p) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy)), x = p[0] + dx, yy = p[1] + dy;
        if (x >= 0 && x < size && yy >= 0 && yy < size) set(x, yy, dist !== 2 && dist !== 4);
      }
    });
    if (version > 1) {
      var count = Math.floor(version / 7) + 2;
      var step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
      var pos = [6];
      for (var p = size - 7; pos.length < count; p -= step) pos.splice(1, 0, p);
      for (var a = 0; a < count; a++) for (var z = 0; z < count; z++) {
        if ((a === 0 && z === 0) || (a === 0 && z === count - 1) || (a === count - 1 && z === 0)) continue;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) set(pos[a] + dx, pos[z] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
    function format(mask) {
      var val = ecc.bits << 3 | mask, rem = val;
      for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var f = (val << 10 | rem) ^ 0x5412;
      function bit(i) { return (f >>> i) & 1; }
      for (i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    }
    format(0);
    if (version >= 7) {
      var rem = version;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var v = version << 12 | rem;
      for (i = 0; i < 18; i++) {
        var q = size - 11 + i % 3, r = Math.floor(i / 3), on = (v >>> i) & 1;
        set(q, r, on); set(r, q, on);
      }
    }

    var n = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j = 0; j < 2; j++) {
        var x = right - j, up = ((right + 1) & 2) === 0, yy = up ? size - 1 - vert : vert;
        if (!fixed[yy][x] && n < words.length * 8) { m[yy][x] = !!((words[n >>> 3] >>> (7 - (n & 7))) & 1); n++; }
      }
    }

    var masks = [
      function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; },
      function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
      function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; }, function (x, y) { return x * y % 2 + x * y % 3 === 0; },
      function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
    ];
    function apply(k) { for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (!fixed[y][x] && masks[k](x, y)) m[y][x] = !m[y][x]; }
    function penalty() {
      var score = 0, dark = 0, x, y;
      for (var dir = 0; dir < 2; dir++) for (y = 0; y < size; y++) {
        var line = '';
        for (x = 0; x < size; x++) line += (dir ? m[x][y] : m[y][x]) ? '1' : '0';
        (line.match(/0{5,}|1{5,}/g) || []).forEach(function (run) { score += run.length - 2; });
        score += 40 * (line.match(/(?=10111010000|00001011101)/g) || []).length;
      }
      for (y = 0; y < size; y++) for (x = 0; x < size; x++) {
        if (m[y][x]) dark++;
        if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
      }
      return score + 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
    }
    var best = 0, bestScore = Infinity;
    for (var k = 0; k < 8; k++) {
      apply(k); format(k);
      var s = penalty();
      if (s < bestScore) { best = k; bestScore = s; }
      apply(k);
    }
    apply(best); format(best);
    return { size: size, version: version, modules: m };
  }

  root.QR = { encode: encode };
})(window);
