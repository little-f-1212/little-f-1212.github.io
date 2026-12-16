// 音频只进当前 Worker 的内存。缓存中只放同源的识别引擎和模型。
importScripts('engine.js', 'asr.js');
const url = new URL('zh-v1.bin', self.location.href).href;
const digest = '8ce98bf429306d156a7bd4dad814016907d59fc5b6b8a0cdcc74cdb2f3c04ec0';

async function loadModel() {
  let cache, saved;
  try { cache = await caches.open('voice-zh'); saved = await cache.match(url); } catch {}
  const response = saved || await fetch(url);
  if (!response.ok) throw Error('Model download failed');
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== digest) {
    throw Error('Invalid model');
  }
  if (cache && !saved) cache.put(url, new Response(bytes)).catch(() => {});
  const body = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(body).arrayBuffer();
  const header = new DataView(data);
  const wasmSize = header.getUint32(0, true), tokenSize = header.getUint32(4, true);
  const lib = await Module({ wasmBinary: new Uint8Array(data, 8, wasmSize) });
  lib.FS.writeFile('/tokens.txt', new Uint8Array(data, 8 + wasmSize, tokenSize));
  lib.FS.writeFile('/model.onnx', new Uint8Array(data, 8 + wasmSize + tokenSize));
  const rec = createOnlineRecognizer(lib, {
    modelConfig: { zipformer2Ctc: { model: '/model.onnx' }, tokens: '/tokens.txt',
      numThreads: 1, provider: 'cpu', debug: 0 },
    decodingMethod: 'greedy_search', enableEndpoint: 0
  });
  lib.FS.unlink('/tokens.txt');
  lib.FS.unlink('/model.onnx');
  return rec;
}

let stream, current, rate;
const ready = loadModel();
ready.then(() => postMessage({ type: 'ready' }), () => postMessage({ type: 'error' }));
onmessage = async ({ data: { type, id, samples, sampleRate } }) => {
  try {
    const rec = await ready;
    if (type === 'start') {
      stream?.free();
      current = id;
      rate = sampleRate;
      stream = rec.createStream();
      return;
    }
    if (current !== id || !stream) return;
    if (type === 'samples') {
      stream.acceptWaveform(rate, samples);
      while (rec.isReady(stream)) rec.decode(stream);
      return;
    }
    if (type === 'finish') {
      // 补足最后一帧的右侧上下文，避免吞掉尾字。
      stream.acceptWaveform(rate, new Float32Array(Math.round(rate / 2)));
      stream.inputFinished();
      while (rec.isReady(stream)) rec.decode(stream);
      postMessage({ type: 'result', id, text: rec.getResult(stream).text.trim() });
    }
    stream.free();
    stream = null;
  } catch {
    postMessage({ type: 'error', id });
  }
};
