"use strict";

require("run-with-mocha");

const assert = require("assert");
const sinon = require("sinon");
const np = require("../../helpers/np");
const AudioContext = require("../../../src/impl/AudioContext");
const ScriptProcessorNode = require("../../../src/impl/ScriptProcessorNode");
const AudioNode = require("../../../src/impl/AudioNode");
const AudioBuffer = require("../../../src/api/AudioBuffer");

const blockSize = 1024;
const bufferSize = 256;
const sampleRate = 8000;

function makeFixture() {
  const context = new AudioContext({ sampleRate, blockSize });
  context.resume();

  const source = new AudioNode(context, {}, { inputs: [], outputs: [1] });
  const spNode = new ScriptProcessorNode(context, {
    bufferSize,
    numberOfInputChannels: 1,
    numberOfOutputChannels: 1
  });

  const onaudioprocess = sinon.spy();

  spNode.setEventItem({
    type: "audioprocess",
    playbackTime: 0,
    inputBuffer: new AudioBuffer(),
    outputBuffer: new AudioBuffer()
  });

  source.enableOutputsIfNecessary();
  source.connect(spNode);
  spNode.connect(context.getDestination());

  spNode.addEventListener("audioprocess", onaudioprocess);

  const noise = np.random_sample(bufferSize * 4);

  // helper to feed a block and return channelData
  function processBlock() {
    const cd = [new Float32Array(blockSize)];
    for (let i = 0; i < blockSize; i++) {
      source.outputs[0].bus.getMutableData()[0][i] = noise[i];
    }
    context.process(cd, 0);
    return cd;
  }

  return { context, source, spNode, onaudioprocess, noise, processBlock };
}

describe("impl/dsp/ScriptProcessorNode [WEB-SP-1024-256]", () => {

  it("fires 4 callbacks per 1024-sample block when bufferSize=256", () => {
    const { processBlock, onaudioprocess } = makeFixture();
    processBlock();
    assert.equal(onaudioprocess.callCount, 4);
  });

  it("first batch output is silent (all zeros)", () => {
    const { spNode, onaudioprocess, processBlock } = makeFixture();

    spNode.removeEventListener("audioprocess", onaudioprocess);
    spNode.addEventListener("audioprocess", () => {});

    const cd = processBlock();

    for (let i = 0; i < bufferSize; i++) {
      assert.equal(cd[0][i], 0, `output[${i}] should be 0`);
    }
  });

  it("playbackTime advances: [256, 512, 768, 1024] / sampleRate", () => {
    const { spNode, onaudioprocess, processBlock } = makeFixture();

    const times = [];
    spNode.removeEventListener("audioprocess", onaudioprocess);
    spNode.addEventListener("audioprocess", (e) => { times.push(e.playbackTime); });

    processBlock();

    assert.deepEqual(times, [
      256 / sampleRate,
      512 / sampleRate,
      768 / sampleRate,
      1024 / sampleRate
    ]);
  });

  it("input window segments data correctly across 4 callbacks", () => {
    const { spNode, onaudioprocess, noise, processBlock } = makeFixture();

    // Capture input as copies (not references to shared mutable buffer)
    const capturedInputs = [];
    spNode.removeEventListener("audioprocess", onaudioprocess);
    spNode.addEventListener("audioprocess", (e) => {
      capturedInputs.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    });

    processBlock();

    assert.equal(capturedInputs.length, 4);
    for (let k = 0; k < 4; k++) {
      const expected = noise.subarray(k * bufferSize, (k + 1) * bufferSize);
      assert.deepEqual(capturedInputs[k], expected,
        `callback ${k}: input should match noise[${k * bufferSize}..${(k + 1) * bufferSize}]`);
    }
  });

  it("output buffers are offset by one (first batch silent convention)", () => {
    const { spNode, onaudioprocess, processBlock } = makeFixture();

    const out0 = np.random_sample(bufferSize);
    const out1 = np.random_sample(bufferSize);
    const out2 = np.random_sample(bufferSize);
    const out3 = np.random_sample(bufferSize);
    const outputs = [out0, out1, out2, out3];
    let callIdx = 0;

    spNode.removeEventListener("audioprocess", onaudioprocess);
    spNode.addEventListener("audioprocess", (e) => {
      e.outputBuffer.getChannelData(0).set(outputs[callIdx]);
      callIdx++;
    });

    const cd = processBlock();

    // First 256 samples = silent, then out0..out2 in order (out3 in next block)
    const expected = new Float32Array(blockSize);
    expected.set(out0, bufferSize);
    expected.set(out1, bufferSize * 2);
    expected.set(out2, bufferSize * 3);

    assert.deepEqual(cd[0], expected);
  });

  it("cross-buffer playback spanning 3 blocks (12 callbacks)", () => {
    const { context, source, spNode, onaudioprocess } = makeFixture();

    const cbOutputs = [];
    spNode.removeEventListener("audioprocess", onaudioprocess);
    spNode.addEventListener("audioprocess", (e) => {
      const n = cbOutputs.length;
      const out = new Float32Array(bufferSize);
      for (let i = 0; i < bufferSize; i++) out[i] = n * 1000 + i;
      e.outputBuffer.getChannelData(0).set(out);
      cbOutputs.push(new Float32Array(out));
    });

    const totalSamples = blockSize * 3;
    const noise = np.random_sample(totalSamples);
    const cd = [new Float32Array(totalSamples)];

    for (let b = 0; b < 3; b++) {
      for (let i = 0; i < blockSize; i++) {
        source.outputs[0].bus.getMutableData()[0][i] = noise[b * blockSize + i];
      }
      context.process(cd, b * blockSize);
    }

    // 3 blocks × 4 callbacks = 12
    assert.equal(cbOutputs.length, 12);

    // First 256 silent
    for (let i = 0; i < bufferSize; i++) {
      assert.equal(cd[0][i], 0, `first batch should be silent at offset ${i}`);
    }

    // Callbacks 0-10 appear at positions 256..3071 (11 buffers)
    for (let k = 0; k < 11; k++) {
      const start = (k + 1) * bufferSize;
      for (let i = 0; i < bufferSize; i++) {
        assert.equal(cd[0][start + i], cbOutputs[k][i],
          `callback ${k} at offset ${start + i}`);
      }
    }
  });
});
