/* ---------- LiteRT.js ---------- */
async function litertLoad() {
  if (WRL.lrt) return WRL.lrt;
  return (WRL.lrtP ||= (async () => {
    let L = window.LiteRTJS;
    if (!L) {
      if (window.__JADE_ASSETS ?? naHas('notify')) { await wRunScript(wBlobUrl(await wXhr(worldAssetUrl('litert/litert.bundle.js'), 'text'), 'text/javascript')); L = window.LiteRTJS; }
      else L = window.LiteRTJS = await import('https://cdn.jsdelivr.net/npm/@litertjs/core@2.5.3/+esm');
    }
    let simd = false; try { const r = await L.supportsFeature('relaxedSimd'); simd = r === true || r?.supported === true; } catch {}
    const base = simd ? 'litert_wasm_internal' : 'litert_wasm_compat_internal';
    const js = wBlobUrl(await wXhr(worldAssetUrl(`litert/${base}.js`), 'text'), 'text/javascript') + '#' + base + '.js';   // ".js" suffix so LiteRT takes it as the file itself
    self.Module = { wasmBinary: await wXhr(worldAssetUrl(`litert/${base}.wasm`), 'arraybuffer') };
    try { await L.loadLiteRt(js); } finally { if (self.Module?.wasmBinary) self.Module = undefined; }
    WRL.lrt = { L, variant: simd ? 'relaxed-simd' : 'compat' }; return WRL.lrt;
  })().catch(e => { WRL.lrtP = null; throw e; }));
}
const wDims = d => [...(d?.shape || d?.layout?.dimensions || d?.dimensions || [])];
const wDetails = (ds, q) => [...ds].map((d, i) => ({ index: i, name: d.name, shape: wDims(d), dtype: d.dtype || d.type?.dtype, ...(q?.[i] ? { quantization: q[i] } : {}) }));
function wFlat(x, out = []) { if (Array.isArray(x)) for (const v of x) wFlat(v, out); else out.push(+x); return out; }
const W_TA = { float32: Float32Array, int32: Int32Array, uint8: Uint8Array, int8: Int8Array };
// Quantization of a .tflite model's inputs and outputs (scale / zero point), read straight from the file (LiteRT.js does not expose them)
function tfliteQuant(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const u32 = o => dv.getUint32(o, true), i32 = o => dv.getInt32(o, true), u16 = o => dv.getUint16(o, true);
  const field = (t, slot) => { const vt = t - i32(t), vlen = u16(vt), off = 4 + slot * 2; if (off >= vlen) return 0; const f = u16(vt + off); return f ? t + f : 0; };
  const ind = o => o + u32(o); const vec = (t, slot) => { const f = field(t, slot); return f ? ind(f) : 0; };
  const model = u32(0); const sgs = vec(model, 2); if (!sgs || !u32(sgs)) return null; const sg = ind(sgs + 4);
  const tensors = vec(sg, 0); const q = idx => {
    const t = ind(tensors + 4 + idx * 4); const qf = field(t, 4); if (!qf) return null; const qt = ind(qf); const sv = vec(qt, 2), zv = vec(qt, 3); if (!sv || !u32(sv)) return null;
    const scale = dv.getFloat32(sv + 4, true); const zeroPoint = zv && u32(zv) ? Number(dv.getBigInt64(zv + 4, true)) : 0; return scale ? { scale, zeroPoint } : null;
  };
  const ids = slot => { const v = vec(sg, slot); const n = v ? u32(v) : 0; return Array.from({ length: n }, (_, i) => i32(v + 4 + i * 4)); };
  return { inputs: ids(1).map(q), outputs: ids(2).map(q) };
}
// a picture from the vault as the model's input: resized to the input shape, laid out NHWC or NCHW, scaled for float models
async function wImageTensor(spec, det, qi) {
  const dims = wDims(det); const dtype = spec.dtype || det?.dtype || 'float32';
  const nchw = spec.layout ? /nchw/i.test(spec.layout) : (dims.length === 4 && dims[1] === 3 && dims[3] !== 3);
  const H = +(spec.size?.[0] || (nchw ? dims[2] : dims[1])), Wd = +(spec.size?.[1] || spec.size?.[0] || (nchw ? dims[3] : dims[2]));
  if (!(H > 0 && Wd > 0)) throw new Error('this model has a flexible input size: give size:[height,width]');
  const p = resolveFile(spec.image, '/'); if (!p) throw new Error(`${spec.image} is not in the vault`);
  const img = await wLoadImage(vaultBlobUrl(p)); const iw = img.naturalWidth, ih = img.naturalHeight; if (!iw || !ih) throw new Error('empty image');
  const c = document.createElement('canvas'); c.width = Wd; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, Wd, H);
  if (spec.fit === 'stretch') g.drawImage(img, 0, 0, Wd, H);
  else if (spec.fit === 'letterbox') { const k = Math.min(Wd / iw, H / ih); g.drawImage(img, (Wd - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k); }
  else { const k = Math.max(Wd / iw, H / ih); const sw = Wd / k, sh = H / k; g.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, Wd, H); }   // center crop (default)
  const px = g.getImageData(0, 0, Wd, H).data; const n = H * Wd; const out = new (W_TA[dtype] || Float32Array)(n * 3);
  const quantized = (dtype === 'int8' || dtype === 'uint8') && qi; const norm = spec.norm || (dtype === 'float32' ? 'minus1_1' : dtype === 'int8' ? 'zero_1' : 'none'); const lo = dtype === 'int8' ? -128 : 0, hi = dtype === 'int8' ? 127 : 255; const mean = spec.mean || [0.485, 0.456, 0.406], std = spec.std || [0.229, 0.224, 0.225];
  for (let i = 0; i < n; i++) for (let ch = 0; ch < 3; ch++) {
    const v = px[i * 4 + ch]; let x = v;
    if (norm === 'minus1_1') x = (v - 127.5) / 127.5; else if (norm === 'zero_1') x = v / 255; else if (norm === 'imagenet') x = (v / 255 - mean[ch]) / std[ch];
    if (quantized && (spec.norm || dtype === 'int8')) x = Math.max(lo, Math.min(hi, Math.round(x / qi.scale) + qi.zeroPoint)); else if (dtype === 'int8') x = Math.max(lo, Math.min(hi, Math.round(x) - 128));
    out[nchw ? ch * n + i : i * 3 + ch] = x;
  }
  return { arr: out, shape: nchw ? [1, 3, H, Wd] : [1, H, Wd, 3], note: `${vfs.base(p)} → ${Wd}x${H} ${nchw ? 'NCHW' : 'NHWC'} ${dtype}${dtype === 'float32' || (quantized && (spec.norm || dtype === 'int8')) ? ' (' + norm + (quantized ? ', quantized with scale ' + wRound(qi.scale, 6) + ' zero point ' + qi.zeroPoint : '') + ')' : ''}` };
}
async function wTensorData(spec, det, qi) {
  if (spec?.image) return await wImageTensor(spec, det, qi);
  let data = spec?.data ?? spec, shape = spec?.shape; const dtype = spec?.dtype || det?.dtype || 'float32'; const TA = W_TA[dtype] || Float32Array;
  if (typeof data === 'string') {
    const p = resolveFile(data, '/'); if (!p) throw new Error(`${data} is not in the vault`); const bytes = vfs.nodes.get(p).data;
    if (/\.json$/i.test(p)) data = JSON.parse(new TextDecoder().decode(bytes)); else { const c = bytes.slice(); data = new TA(c.buffer); }
  }
  const lim = dtype === 'int8' ? [-128, 127] : [0, 255]; const quantizeReal = spec?.real && qi && (dtype === 'int8' || dtype === 'uint8');
  const arr = ArrayBuffer.isView(data) ? data : (dtype === 'uint8' || dtype === 'int8' ? TA.from(wFlat(data).map(x => Math.max(lim[0], Math.min(lim[1], quantizeReal ? Math.round(x / qi.scale) + qi.zeroPoint : Math.round(x))))) : TA.from(wFlat(data)));
  return { arr, shape: shape || (det && wDims(det).length ? wDims(det) : [arr.length]) };
}
/* ---------- ONNX Runtime Web: any .onnx model on the GPU (WebGPU) or the CPU (WebAssembly) ----------
   The phone app carries ONNX Runtime in its own files (assets/ort/); a browser takes it from jsDelivr. One build of
   the runtime (ort.webgpu + its asyncify WebAssembly) does both: the WebGPU execution provider, with the CPU for any
   layer WebGPU cannot run. Threads need a cross-origin-isolated page, which the Android WebView is not: one thread. */
const ORT_VER = '1.31.1';
W_CDN['ort/'] = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
const WOX = { p: null, models: new Map(), gpu: null };
function ortLoad() {
  return (WOX.p ||= (async () => {
    try { window.jvGpuShim?.(navigator.gpu); } catch {}
    if (!window.ort) await wRunScript(wBlobUrl(await wXhr(worldAssetUrl('ort/ort.webgpu.min.js'), 'text'), 'text/javascript'));
    const ort = window.ort; if (!ort?.InferenceSession) throw new Error('ONNX Runtime did not load');
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = { mjs: wBlobUrl(await wXhr(worldAssetUrl('ort/ort-wasm-simd-threaded.asyncify.mjs'), 'text'), 'text/javascript') };
    ort.env.wasm.wasmBinary = await wXhr(worldAssetUrl('ort/ort-wasm-simd-threaded.asyncify.wasm'), 'arraybuffer');
    ort.env.logLevel = 'error';
    return ort;
  })().catch(e => { WOX.p = null; throw e; }));
}
async function ortGpu() { if (WOX.gpu == null) { try { WOX.gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch { WOX.gpu = false; } } return WOX.gpu; }
const oxDet = m => ({ name: m.name, shape: (m.shape || m.dims || []).map(d => typeof d === 'number' && d >= 0 ? d : -1), dtype: m.type || 'float32' });
const oxMeta = (s, which) => { const md = s[which + 'Metadata']; const names = s[which + 'Names']; return names.map((n, i) => { const m = Array.isArray(md) ? md[i] : md?.[n]; return { name: n, ...(m ? oxDet({ ...m, name: n }) : { shape: [], dtype: 'float32' }) }; }); };
async function onnxTool(a) {
  const action = a.action || 'info';
  const ort = await ortLoad();
  if (action === 'status') return JSON.stringify({ runtime: 'onnxruntime-web ' + (ort.env.versions?.web || ORT_VER), webgpu: await ortGpu(), threads: ort.env.wasm.numThreads, models: [...WOX.models].map(([id, m]) => ({ id, name: m.name, accelerator: m.acc })) });
  if (action === 'load') {
    let bytes, name = String(a.model || ''); if (!name) throw new Error('model is required: a .onnx path in the vault, or a URL to download it from');
    if (/^https?:\/\//i.test(name)) ({ bytes, name } = await wModelFetch(name, 'onnx'));
    else { const p = resolveFile(name, '/'); if (!p) throw new Error(`${name} is not in the vault`); bytes = vfs.nodes.get(p).data; name = p; wModelCheck(bytes, 'onnx', p); }
    let acc = a.accelerator || ((await ortGpu()) ? 'webgpu' : 'wasm'), note;
    const make = (ac) => ort.InferenceSession.create(bytes, { executionProviders: ac === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'], graphOptimizationLevel: 'all' });
    let session; try { session = await make(acc); } catch (e) { if (acc === 'wasm') throw e; note = `${acc} failed (${e.message}); using wasm`; acc = 'wasm'; session = await make('wasm'); }
    while (WOX.models.size >= 4) { const [k, m] = WOX.models.entries().next().value; try { await m.session.release(); } catch {} WOX.models.delete(k); }
    const id = a.id || 'x' + (WOX.models.size + 1) + '-' + wStamp().slice(-6);
    WOX.models.set(id, { session, name, acc });
    return JSON.stringify({ id, model: name, accelerator: acc, inputs: oxMeta(session, 'input'), outputs: oxMeta(session, 'output'), ...(note ? { note } : {}) });
  }
  const m = WOX.models.get(a.id); if (!m) throw new Error(`no loaded model "${a.id || ''}". Load one first: ${[...WOX.models.keys()].join(', ') || '(none loaded)'}`);
  if (action === 'info') return JSON.stringify({ id: a.id, model: m.name, accelerator: m.acc, inputs: oxMeta(m.session, 'input'), outputs: oxMeta(m.session, 'output') });
  if (action === 'unload') { try { await m.session.release(); } catch {} WOX.models.delete(a.id); return 'unloaded ' + a.id; }
  if (action === 'run') {
    const ins = oxMeta(m.session, 'input');
    const given = a.inputs && !Array.isArray(a.inputs) && typeof a.inputs === 'object' && ins.some(d => d.name in a.inputs) ? ins.map(d => a.inputs[d.name]) : (Array.isArray(a.inputs) ? a.inputs : [a.inputs ?? a.input]);
    if (!given.length || given[0] == null) throw new Error(`inputs is required: one {data, shape?, dtype?} per model input (${ins.map(d => d.name).join(', ')}), as an array in order or an object by name; data = numbers, nested arrays, a vault path to .json/.f32, or {image: path} for a picture`);
    const feeds = {}, prep = [];
    for (let i = 0; i < ins.length; i++) {
      if (given[i] == null) throw new Error(`no data for input ${ins[i].name}`);
      const dtype = given[i]?.dtype || ins[i].dtype;
      const t = await wTensorData(given[i], { ...ins[i], dtype: dtype === 'int64' || dtype === 'bool' ? 'float32' : dtype }); if (t.note) prep.push(t.note);
      let shape = given[i]?.shape || t.shape; if (shape.some(d => d < 0)) { const k = shape.filter(d => d > 0).reduce((p, q) => p * q, 1); const free = shape.filter(d => d < 0).length; if (free !== 1) throw new Error(`input ${ins[i].name} has a flexible shape ${JSON.stringify(ins[i].shape)}: give shape`); shape = shape.map(d => d < 0 ? t.arr.length / k : d); }
      let arr = t.arr; if (dtype === 'int64') arr = BigInt64Array.from(arr, x => BigInt(Math.round(Number(x)))); else if (dtype === 'bool') arr = Uint8Array.from(arr, x => (x ? 1 : 0));
      feeds[ins[i].name] = new ort.Tensor(dtype, arr, shape);
    }
    let labels = null; if (a.labels) { const lp = resolveFile(a.labels, '/'); if (!lp) throw new Error(`labels file ${a.labels} is not in the vault`); labels = new TextDecoder().decode(vfs.nodes.get(lp).data).split(/\r?\n/); }
    const t0 = performance.now(); const outs = await m.session.run(feeds); const ms = Math.round(performance.now() - t0);
    const res = [];
    for (const [i, name] of m.session.outputNames.entries()) {
      const t = outs[name]; const raw = t.location && t.location !== 'cpu' ? await t.getData() : t.data;
      const v = Array.from(raw, x => typeof x === 'bigint' ? Number(x) : +x); try { t.dispose?.(); } catch {}
      const n = v.length; let mn = Infinity, mx = -Infinity, sum = 0; for (const x of v) { if (x < mn) mn = x; if (x > mx) mx = x; sum += x; }
      const o = { index: i, name, shape: [...t.dims], dtype: t.type, count: n, min: wRound(mn, 5), max: wRound(mx, 5), mean: wRound(sum / (n || 1), 5), first: v.slice(0, 16).map(x => wRound(x, 5)) };
      if (n > 1 && n <= 100000) o.top5 = v.map((x, j) => [j, x]).sort((p, q) => q[1] - p[1]).slice(0, 5).map(([j, x]) => ({ index: j, ...(labels && labels[j + (+a.label_offset || 0)] ? { label: labels[j + (+a.label_offset || 0)].trim() } : {}), value: wRound(x, 5) }));
      if (n > 16 || a.save) o.saved = await wSave(new TextEncoder().encode(JSON.stringify({ shape: o.shape, data: v.map(x => wRound(x, 6)) })), '/models/out', `${a.id}-${wStamp()}-out${i}.json`);
      res.push(o);
    }
    return JSON.stringify({ ms, accelerator: m.acc, ...(prep.length ? { prepared: prep } : {}), outputs: res });
  }
  throw new Error('unknown onnx action ' + action);
}
const WLG = { gpu: null };
async function litertGpu(L) { if (WLG.gpu == null) { try { WLG.gpu = !!(await L.isWebGPUSupported?.()); } catch { WLG.gpu = false; } } return WLG.gpu; }
async function litertTool(a) {
  const action = a.action || 'info'; const { L, variant } = await litertLoad();
  if (action === 'status') return JSON.stringify({ runtime: variant, webgpu: await litertGpu(L), models: [...WRL.models].map(([id, m]) => ({ id, name: m.name, accelerator: m.acc })) });
  if (action === 'load') {
    let bytes, name = String(a.model || ''); if (!name) throw new Error('model is required: a .tflite path in the vault, or a URL to download it from');
    if (/^https?:\/\//i.test(name)) ({ bytes, name } = await wModelFetch(name, 'tflite'));
    else { const p = resolveFile(name, '/'); if (!p) throw new Error(`${name} is not in the vault`); bytes = vfs.nodes.get(p).data; name = p; wModelCheck(bytes, 'tflite', p); }
    let acc = a.accelerator || ((await litertGpu(L)) ? 'webgpu' : 'wasm'), note;
    let model; try { model = await L.loadAndCompile(bytes, { accelerator: acc }); } catch (e) { if (acc === 'wasm') throw e; note = `${acc} failed (${e.message}); using wasm`; acc = 'wasm'; model = await L.loadAndCompile(bytes, { accelerator: 'wasm' }); }
    while (WRL.models.size >= 4) { const [k, m] = WRL.models.entries().next().value; try { m.model.delete(); } catch {} WRL.models.delete(k); }
    const id = a.id || 'm' + (WRL.models.size + 1) + '-' + wStamp().slice(-6); let q = null; try { q = tfliteQuant(bytes); } catch {}
    WRL.models.set(id, { model, name, acc, q });
    return JSON.stringify({ id, model: name, accelerator: acc, inputs: wDetails(model.getInputDetails(), q?.inputs), outputs: wDetails(model.getOutputDetails(), q?.outputs), ...(note ? { note } : {}) });
  }
  const m = WRL.models.get(a.id); if (!m) throw new Error(`no loaded model "${a.id || ''}". Load one first: ${[...WRL.models.keys()].join(', ') || '(none loaded)'}`);
  if (action === 'info') return JSON.stringify({ id: a.id, model: m.name, accelerator: m.acc, inputs: wDetails(m.model.getInputDetails(), m.q?.inputs), outputs: wDetails(m.model.getOutputDetails(), m.q?.outputs) });
  if (action === 'unload') { try { m.model.delete(); } catch {} WRL.models.delete(a.id); return 'unloaded ' + a.id; }
  if (action === 'run') {
    const dets = [...m.model.getInputDetails()]; const given = Array.isArray(a.inputs) ? a.inputs : [a.inputs ?? a.input]; if (!given.length || given[0] == null) throw new Error('inputs is required: an array with one {data, shape?, dtype?} per model input (data = numbers, nested arrays, or a vault path to .json/.f32)');
    const tensors = [], prep = []; for (let i = 0; i < dets.length; i++) { const t = await wTensorData(given[i], dets[i], m.q?.inputs?.[i]); if (t.note) prep.push(t.note); tensors.push(new L.Tensor(t.arr, t.shape)); }
    let labels = null; if (a.labels) { const lp = resolveFile(a.labels, '/'); if (!lp) throw new Error(`labels file ${a.labels} is not in the vault`); labels = new TextDecoder().decode(vfs.nodes.get(lp).data).split(/\r?\n/); }
    const t0 = performance.now(); let outs; try { outs = await m.model.run(tensors); } finally { tensors.forEach(t => { try { t.delete(); } catch {} }); }
    const od = [...m.model.getOutputDetails()]; const list = Array.isArray(outs) ? outs : Object.values(outs); const res = [];
    for (let i = 0; i < list.length; i++) {
      let t = list[i]; if (m.acc !== 'wasm') { try { const c = await t.moveTo('wasm'); if (c && c !== t) t = c; } catch {} }   // WebGPU results live in GPU memory until copied back
      let ta = t.toTypedArray(); const shape = [...(t.type?.layout?.dimensions || wDims(od[i]))]; try { t.delete(); } catch {}
      const qo = m.q?.outputs?.[i]; const dq = qo && !a.raw_output && (ta instanceof Int8Array || ta instanceof Uint8Array);
      const v = dq ? Array.from(ta, x => (x - qo.zeroPoint) * qo.scale) : Array.from(ta); const n = v.length; const mn = Math.min(...v), mx = Math.max(...v), mean = v.reduce((p, q) => p + q, 0) / (n || 1);
      const o = { index: i, name: od[i]?.name, shape, count: n, ...(dq ? { dequantized: qo } : {}), min: wRound(mn, 5), max: wRound(mx, 5), mean: wRound(mean, 5), first: v.slice(0, 16).map(x => wRound(x, 5)) };
      if (n > 1 && n <= 100000) o.top5 = v.map((x, j) => [j, x]).sort((p, q) => q[1] - p[1]).slice(0, 5).map(([j, x]) => ({ index: j, ...(labels && labels[j + (+a.label_offset || 0)] ? { label: labels[j + (+a.label_offset || 0)].trim() } : {}), value: wRound(x, 5) }));
      if (n > 16 || a.save) { o.saved = await wSave(new TextEncoder().encode(JSON.stringify({ shape, data: v.map(x => wRound(x, 6)) })), '/models/out', `${a.id}-${wStamp()}-out${i}.json`); }
      res.push(o);
    }
    return JSON.stringify({ ms: Math.round(performance.now() - t0), ...(prep.length ? { prepared: prep } : {}), outputs: res, ...(od.some(d => (d.dtype || d.type?.dtype) === 'uint8') ? { note: 'quantized model: outputs with a scale/zero point are converted to real values; pass raw_output:true for the raw integers' } : {}) });
  }
  throw new Error('unknown litert action ' + action);
}

