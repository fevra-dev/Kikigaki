// Runs on the audio thread. Collects raw mono PCM and hands it to the page in 4096-frame blocks.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.b = new Float32Array(4096);
    this.n = 0;
    this.port.onmessage = () => {            // "flush": send what is left, then mark the end
      this.port.postMessage({ last: true, b: this.b.slice(0, this.n) });
      this.n = 0;
    };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.b[this.n++] = ch[i];
      if (this.n === this.b.length) {
        this.port.postMessage(this.b, [this.b.buffer]);
        this.b = new Float32Array(4096);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('capture', Capture);
