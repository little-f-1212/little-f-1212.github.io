// 只采集单声道，节点没有输出端口。约每 40 ms 提交一次采样，松手时交出剩余的部分。
class VoiceInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(Math.round(sampleRate * .04));
    this.used = 0;
    this.port.onmessage = () => {
      this.ended = true;
      this.flush();
      this.port.postMessage(null);
    };
  }
  flush() {
    if (!this.used) return;
    const samples = this.block.slice(0, this.used);
    this.port.postMessage(samples, [samples.buffer]);
    this.used = 0;
  }
  process(inputs) {
    if (this.ended) return false;
    const channel = inputs[0]?.[0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.block[this.used++] = channel[i];
        if (this.used === this.block.length) this.flush();
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
