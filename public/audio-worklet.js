class VoxFuseCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(Math.round(sampleRate / 20));
    this.offset = 0;
    this.active = true;
    this.port.onmessage = () => {
      this.active = false;
      this.flush();
      this.port.postMessage(null);
    };
  }

  flush() {
    if (!this.offset) return;
    const samples = this.buffer.slice(0, this.offset);
    this.port.postMessage(samples, [samples.buffer]);
    this.offset = 0;
  }

  process(inputs) {
    const mono = inputs[0][0];
    if (this.active && mono) {
      for (const sample of mono) {
        this.buffer[this.offset++] = sample;
        if (this.offset === this.buffer.length) this.flush();
      }
    }
    return true;
  }
}

registerProcessor('voxfuse-capture', VoxFuseCapture);
