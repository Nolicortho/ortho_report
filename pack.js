/* 打包檔（.nolic）：把矯正報告用得到的資料和口掃模型合成一個檔案，可以加密碼。
   格式：'NOLIC1'（6）＋是否加密（1）＋保留（1）＋鹽（16）＋IV（12）＋內容
   內容（壓縮後，再視需要加密）：檔頭長度（4）＋檔頭 JSON ＋ 病例 JSON ＋ 模型
   加密：PBKDF2-SHA256 600,000 次 → AES-256-GCM，都是瀏覽器內建功能。 */
(function (root) {
  const MAGIC = 'NOLIC1', HEAD = 36, ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();

  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  async function keyOf(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function concat(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    parts.forEach(p => { out.set(p, at); at += p.length; });
    return out;
  }

  // ---- 模型：座標取到 0.005 mm，重複的頂點只存一次（約剩原本的五分之一） ----
  function encodeMesh(pos) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) {
      const a = i % 3;
      if (pos[i] < min[a]) min[a] = pos[i];
      if (pos[i] > max[a]) max[a] = pos[i];
    }
    const step = Math.max(0.005, ...[0, 1, 2].map(a => (max[a] - min[a]) / 65535));
    const n = pos.length / 3, index = new Int32Array(n), verts = [], seen = new Map();
    for (let i = 0; i < n; i++) {
      const q = [0, 1, 2].map(a => Math.round((pos[i * 3 + a] - min[a]) / step));
      const key = q[0] + q[1] * 65536 + q[2] * 4294967296;
      let id = seen.get(key);
      if (id === undefined) { id = seen.size; seen.set(key, id); verts.push(q[0], q[1], q[2]); }
      index[i] = id;
    }
    const nv = seen.size, v = new Uint16Array(nv * 3), d = new Int32Array(n);
    for (let a = 0; a < 3; a++) for (let i = 0; i < nv; i++) v[a * nv + i] = verts[i * 3 + a] - (i ? verts[(i - 1) * 3 + a] : 0);
    for (let i = 0; i < n; i++) d[i] = index[i] - (i ? index[i - 1] : 0);
    return { meta: { min, step, nv, n }, bytes: concat([new Uint8Array(v.buffer), new Uint8Array(d.buffer)]) };
  }
  function decodeMesh(meta, bytes) {               // → 標準的二進位 STL，模型工具可以直接讀
    const { min, step, nv, n } = meta, copy = bytes.slice().buffer;
    const v = new Uint16Array(copy.slice(0, nv * 6)), d = new Int32Array(copy.slice(nv * 6));
    for (let a = 0; a < 3; a++) for (let i = 1; i < nv; i++) v[a * nv + i] += v[a * nv + i - 1];
    const tris = n / 3, out = new DataView(new ArrayBuffer(84 + tris * 50));
    out.setUint32(80, tris, true);
    let id = 0;
    for (let i = 0; i < n; i++) {
      id += d[i];
      const at = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
      for (let a = 0; a < 3; a++) out.setFloat32(at + a * 4, min[a] + v[a * nv + id] * step, true);
    }
    return out.buffer;
  }

  // 只留矯正報告用得到的資料：生日、費用、簽名、同意書內容都不放進去
  function slim(data) {
    const i = data.inputs || {};
    return {
      images: data.images, face: data.face, sim: data.sim, ceph: data.ceph, bolton: data.bolton, vto: data.vto,
      pano: data.pano, findings: XrayInfo.collect(data),   // 環口、側顱 X 光的診斷和數據（只挑需要的幾項，不會放整份診斷）
      inputs: { f_name: i.f_name, f_age: i.f_age, f_sex: i.f_sex, f_sheet: i.f_sheet },
    };
  }

  async function pack(data, meshes, password) {    // meshes：{ upper: Float32Array, lower: Float32Array }
    const json = enc.encode(JSON.stringify(slim(data))), parts = [json], head = { json: json.length, meshes: [] };
    for (const arch of ['upper', 'lower']) {
      if (!meshes[arch]) continue;
      const m = encodeMesh(meshes[arch]);
      head.meshes.push({ arch, len: m.bytes.length, meta: m.meta });
      parts.push(m.bytes);
    }
    const h = enc.encode(JSON.stringify(head)), len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, h.length, true);
    let body = await pipe(concat([len, h, ...parts]), new CompressionStream('gzip'));
    const top = new Uint8Array(HEAD);
    top.set(enc.encode(MAGIC));
    if (password) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      top[6] = 1; top.set(salt, 8); top.set(iv, 24);
      body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: top }, await keyOf(password, salt), body));
    }
    return concat([top, body]);
  }

  function inspect(buf) {
    const b = new Uint8Array(buf);
    if (b.length < HEAD || dec.decode(b.slice(0, 6)) !== MAGIC) throw new Error(I18N.t(['This is not an Orthodontic Report pack.', '這不是矯正報告的打包檔。']));
    return { encrypted: b[6] === 1 };
  }

  async function unpack(buf, password) {
    const { encrypted } = inspect(buf), b = new Uint8Array(buf), top = b.slice(0, HEAD);
    let body = b.slice(HEAD);
    if (encrypted) {
      const key = await keyOf(password || '', top.slice(8, 24));
      try {
        body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: top.slice(24, 36), additionalData: top }, key, body));
      } catch (e) { throw new Error(I18N.t(['Wrong password, or the file is damaged.', '密碼不對，或檔案損壞。'])); }
    }
    const raw = await pipe(body, new DecompressionStream('gzip'));
    const hl = new DataView(raw.buffer).getUint32(0, true), head = JSON.parse(dec.decode(raw.slice(4, 4 + hl)));
    let at = 4 + hl;
    const data = JSON.parse(dec.decode(raw.slice(at, at + head.json))), stl = {};
    at += head.json;
    head.meshes.forEach(m => {
      stl[m.arch] = { name: m.arch + '.stl', buf: decodeMesh(m.meta, raw.slice(at, at + m.len)) };
      at += m.len;
    });
    return { data, stl };
  }

  root.ReportPack = { pack, unpack, inspect };
})(typeof window !== 'undefined' ? window : globalThis);
