/* ---------- senses tool ---------- */
/* ---------- flashlight and vibration ---------- */
let torchTimer = 0;
async function torchAct(a) {
  const set = on => naJson('torch', on);
  if (!naHas('torch')) return { error: 'the flashlight needs the Android app' };
  clearTimeout(torchTimer);
  const blink = Math.min(20, Math.max(0, Math.floor(+a.blink || 0)));
  if (blink) {
    const gap = Math.min(2000, Math.max(80, +a.ms || 300)); let r;
    for (let i = 0; i < blink; i++) { r = set(true); if (r.error) return r; await wSleep(gap); set(false); await wSleep(gap); }
    return { ok: true, blinked: blink, on: false };
  }
  const on = a.on !== false;
  const r = set(on); if (r.error) return r;
  const sec = on ? Math.min(600, Math.max(0, +a.seconds || 0)) : 0;
  if (sec) { torchTimer = setTimeout(() => set(false), sec * 1000); r.offAfterSeconds = sec; }
  return r;
}
async function vibrateAct(a) {
  let pat = Array.isArray(a.pattern) ? a.pattern.map(x => Math.max(0, Math.round(+x) || 0)) : (a.ms != null ? [Math.max(0, Math.round(+a.ms) || 0)] : [400]);
  if (a.stop) pat = [];
  if (pat.reduce((x, y) => x + y, 0) > 30000) return { error: 'vibration is limited to 30 seconds in all' };
  if (naHas('vibrate')) return naJson('vibrate', pat.join(','));
  if (navigator.vibrate) { const ok = navigator.vibrate(pat); return ok ? { ok: true, ms: pat.reduce((x, y) => x + y, 0), note: 'browser vibration' } : { error: 'this browser would not vibrate' }; }
  return { error: 'this device cannot vibrate from here' };
}
async function sensesTool(a) {
  const act = a.action || 'list';
  if (act !== 'voice_mode' && act !== 'perms') sensesAllowed();
  switch (act) {
    case 'list': return JSON.stringify(await senseList(), null, 1);
    case 'device': return JSON.stringify(await senseDevice(), null, 1);
    case 'battery': return JSON.stringify(await senseBattery());
    case 'torch': case 'flashlight': return JSON.stringify(await torchAct(a));
    case 'vibrate': return JSON.stringify(await vibrateAct(a));
    case 'wifi': return JSON.stringify(await senseWifi());
    case 'location': return JSON.stringify(await senseLocation(a));
    case 'read': return JSON.stringify(await senseRead(a));
    case 'camera_snap': return JSON.stringify(await cameraSnap(a));
    case 'camera_watch': return JSON.stringify(await cameraWatch(a));
    case 'camera_clip': return JSON.stringify(await cameraClip(a));
    case 'mic_record': return JSON.stringify(await micRecord(a));
    case 'mic_level': return JSON.stringify(await micLevel(a));
    case 'transcribe': return JSON.stringify(await transcribeFile(a.path));
    case 'perms': { const r = {}; for (const k of ['camera', 'mic', 'location', 'activity']) r[k] = await worldPerm(k); return JSON.stringify(r); }
    case 'voice_mode': { if (a.on === false) hfStop(); else await hfStart(); return JSON.stringify({ handsFree: HF.on }); }
    default: throw new Error('unknown senses action ' + act);
  }
}
const WORLD_TOOL_DEFS = [
  { name: 'senses', description: "Pandora's senses. list: the phone's sensors. read: sample one (sensor key from list, e.g. accelerometer, magnetic_field (µT), light, pressure, step_counter; seconds, hz, raw) for mean/min/max/std. battery, wifi, location (GPS), device. camera_snap: a photo you see (facing); camera_watch: frames over seconds (every, frames); camera_clip: video (audio). mic_record saves audio; mic_level: how loud. transcribe: a vault audio file to text. perms: ask Android for permissions. torch: flashlight (on, seconds = auto off, blink = flashes, ms = gap). vibrate (ms, or pattern [on, off, …] ms, max 30 s; stop). voice_mode: hands-free on/off. Captures are saved under /attachments.",
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'read', 'battery', 'wifi', 'location', 'device', 'torch', 'vibrate', 'camera_snap', 'camera_watch', 'camera_clip', 'mic_record', 'mic_level', 'transcribe', 'perms', 'voice_mode'] },
      path: { type: 'string' }, on: { type: 'boolean' }, ms: { type: 'number' }, pattern: { type: 'array', items: { type: 'number' } }, blink: { type: 'number' }, stop: { type: 'boolean' },
      sensor: { type: 'string' }, seconds: { type: 'number' }, hz: { type: 'number' }, raw: { type: 'boolean' },
      facing: { type: 'string', enum: ['back', 'front'] }, every: { type: 'number' }, frames: { type: 'number' }, audio: { type: 'boolean' }, look: { type: 'boolean', description: 'show the picture to you (default true)' } }, required: ['action'] } },
  { name: 'look', description: 'Open an image from the vault and see it (png, jpg, webp, gif, svg…), or frames of a video. No need for {{PARTNER_NAME}} to share it again. path or paths: a vault file; a folder lists the images and videos in it; for a video, at is a list of seconds to grab (default three spread across it). The picture arrives in the next message.',
    parameters: { type: 'object', properties: { path: { type: 'string' }, paths: { type: 'array', items: { type: 'string' } }, at: { type: 'array', items: { type: 'number' }, description: 'video: seconds to grab frames at' }, label: { type: 'string' } } } },
  { name: 'litert', description: 'LiteRT.js: run any .tflite model on this device. load: model is a vault path or an https URL (downloaded to /models); returns an id and the input/output shapes; accelerator webgpu (default when the device has it; falls back to wasm) or wasm. run: id and inputs (one {data, shape?, dtype?} per model input; data = numbers, nested arrays, or a vault path to a .json or raw .f32 file); returns summaries, top-5 indices and saves big outputs to /models/out. info, status, unload. Pictures: an input can be {image: vault path, size?:[h,w], fit?: crop|stretch|letterbox, norm?: minus1_1|zero_1|imagenet|none, layout?: nhwc|nchw}: Pandora resizes and converts it for the model (uint8 models get raw 0-255 pixels automatically; float models get -1..1 unless norm says otherwise), so a camera_snap photo can go straight in. Quantized (int8 and uint8) models work: outputs are converted back to real numbers using the scale and zero point stored in the model (raw_output:true keeps the integers), and for inputs {data, real:true} quantizes real numbers the same way (otherwise numbers are taken as the raw integers). Pass labels (a vault text file, one label per line, label_offset 1 if the model has a background class first) to name the top 5.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['load', 'run', 'info', 'status', 'unload'] }, model: { type: 'string' }, id: { type: 'string' }, accelerator: { type: 'string', enum: ['wasm', 'webgpu'] }, inputs: { type: 'array', items: { type: 'object' } }, raw_output: { type: 'boolean' }, labels: { type: 'string' }, label_offset: { type: 'number' }, save: { type: 'boolean' } }, required: ['action'] } },
  { name: 'onnx', description: 'ONNX Runtime: run any .onnx model on this device, on the GPU (WebGPU) when it has one (layers WebGPU cannot run use the CPU), else the CPU. load: model is a vault path or an https URL (downloaded to /models); returns an id and each input and output (name, type, shape; -1 = flexible); accelerator webgpu (default when available) or wasm. run: id and inputs (one {data, shape?, dtype?} per model input, as an array in order or an object by input name; data = numbers, nested arrays, a vault path to .json/.f32, or {image: vault path, size?, layout?, fit?, norm?} for a picture); returns each output (shape, min/max/mean, first values, top5 with labels from a labels file) and saves big outputs to /models/out. info, status (is WebGPU there), unload. FP32 models are the safest on phone GPUs.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['load', 'run', 'info', 'status', 'unload'] }, model: { type: 'string' }, id: { type: 'string' }, accelerator: { type: 'string', enum: ['webgpu', 'wasm'] }, inputs: { description: 'array (in input order) or object by input name' }, labels: { type: 'string', description: 'vault path of a labels file, one per line' }, label_offset: { type: 'number' }, save: { type: 'boolean' } }, required: ['action'] } },
];
async function worldTool(name, a) {
  switch (name) { case 'senses': return await sensesTool(a); case 'look': return await lookTool(a); case 'litert': return await litertTool(a); case 'onnx': return await onnxTool(a); case 'browser': return await browserTool(a); case 'phone': return await phoneTool(a); case 'screen': return await screenTool(a); case 'sentry': return await sentryTool(a); case 'ssh': return await sshTool(a); case 'think': return await thinkTool(a); }
  throw new Error('unknown tool ' + name);
}

