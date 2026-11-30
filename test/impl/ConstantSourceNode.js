"use strict";

require("run-with-mocha");

const assert = require("assert");
const sinon = require("sinon");
const AudioContext = require("../../src/impl/AudioContext");
const ConstantSourceNode = require("../../src/impl/ConstantSourceNode");
const AudioParam = require("../../src/impl/AudioParam");
const AudioNode = require("../../src/impl/AudioNode");

describe("impl/ConstantSourceNode", () => {
  let context;

  beforeEach(() => {
    context = new AudioContext({ sampleRate: 8000, blockSize: 32 });
  });

  it("constructor", () => {
    const node = new ConstantSourceNode(context);

    assert(node instanceof ConstantSourceNode);
    assert(node instanceof AudioNode);
  });

  describe("attributes", () => {
    it(".numberOfInputs", () => {
      const node = new ConstantSourceNode(context);

      assert(node.getNumberOfInputs() === 0);
    });

    it(".numberOfOutputs", () => {
      const node = new ConstantSourceNode(context);

      assert(node.getNumberOfOutputs() === 1);
    });

    it(".offset", () => {
      const node = new ConstantSourceNode(context);

      assert(node.getOffset() instanceof AudioParam);
      assert(node.getOffset().getValue() === 1);
    });
  });

  describe("scheduled start/stop", () => {
    function processTo(context, when) {
      const channelData = [
        new Float32Array(context.blockSize), new Float32Array(context.blockSize)
      ];

      context.resume();

      while (context.currentTime < when) {
        context.process(channelData, 0);
      }
    }

    function collectOutput(context, node, blockSize, durationInSamples) {
      const sampleRate = context.sampleRate;
      const result = [];
      const channelData = [
        new Float32Array(blockSize), new Float32Array(blockSize)
      ];

      context.resume();

      let sampleFrame = 0;
      while (sampleFrame < durationInSamples) {
        context.process(channelData, 0);
        for (let i = 0; i < blockSize && sampleFrame < durationInSamples; i++, sampleFrame++) {
          result.push(channelData[0][i]);
        }
      }

      return result;
    }

    it("WEB-CONST-WINDOW-10-42: only active between startFrame and stopFrame (blockSize=8)", () => {
      const ctx = new AudioContext({ sampleRate: 8000, blockSize: 8 });
      const node = new ConstantSourceNode(ctx);

      node.connect(ctx.getDestination());

      const startFrame = 10;
      const stopFrame = 42;
      const startTime = startFrame / ctx.sampleRate;
      const stopTime = stopFrame / ctx.sampleRate;

      node.start(startTime);
      node.stop(stopTime);

      const output = collectOutput(ctx, node, 8, 64);

      // Before startFrame: all zeros
      for (let i = 0; i < startFrame; i++) {
        assert(output[i] === 0, `Expected sample ${i} to be 0, got ${output[i]}`);
      }

      // Between startFrame and stopFrame: offset value (default 1)
      for (let i = startFrame; i < stopFrame; i++) {
        assert(output[i] === 1, `Expected sample ${i} to be 1, got ${output[i]}`);
      }

      // After stopFrame: all zeros
      for (let i = stopFrame; i < output.length; i++) {
        assert(output[i] === 0, `Expected sample ${i} to be 0, got ${output[i]}`);
      }
    });

    it("WEB-CONST-WINDOW-10-42: only active between startFrame and stopFrame (blockSize=64)", () => {
      const ctx = new AudioContext({ sampleRate: 8000, blockSize: 64 });
      const node = new ConstantSourceNode(ctx);

      node.connect(ctx.getDestination());

      const startFrame = 10;
      const stopFrame = 42;
      const startTime = startFrame / ctx.sampleRate;
      const stopTime = stopFrame / ctx.sampleRate;

      node.start(startTime);
      node.stop(stopTime);

      const output = collectOutput(ctx, node, 64, 128);

      // Before startFrame: all zeros
      for (let i = 0; i < startFrame; i++) {
        assert(output[i] === 0, `Expected sample ${i} to be 0, got ${output[i]}`);
      }

      // Between startFrame and stopFrame: offset value (default 1)
      for (let i = startFrame; i < stopFrame; i++) {
        assert(output[i] === 1, `Expected sample ${i} to be 1, got ${output[i]}`);
      }

      // After stopFrame: all zeros
      for (let i = stopFrame; i < output.length; i++) {
        assert(output[i] === 0, `Expected sample ${i} to be 0, got ${output[i]}`);
      }
    });

    it("WEB-CONST-WINDOW-10-42: ended event fires exactly once", () => {
      const ctx = new AudioContext({ sampleRate: 8000, blockSize: 8 });
      const node = new ConstantSourceNode(ctx);
      const onended = sinon.spy();

      node.connect(ctx.getDestination());
      node.addEventListener("ended", onended);

      const startFrame = 10;
      const stopFrame = 42;
      const startTime = startFrame / ctx.sampleRate;
      const stopTime = stopFrame / ctx.sampleRate;

      node.start(startTime);
      node.stop(stopTime);

      processTo(ctx, stopTime + 0.01);

      assert(onended.callCount === 1, `Expected ended to fire once, got ${onended.callCount}`);
    });

    it("WEB-CONST-WINDOW-10-42: re-scheduling does not inherit previous state", () => {
      const ctx = new AudioContext({ sampleRate: 8000, blockSize: 8 });

      // First run: start at 10, stop at 42
      const node1 = new ConstantSourceNode(ctx);
      node1.connect(ctx.getDestination());
      node1.start(10 / ctx.sampleRate);
      node1.stop(42 / ctx.sampleRate);
      processTo(ctx, 50 / ctx.sampleRate);

      // Second run with a new node: start at 5, stop at 20
      const node2 = new ConstantSourceNode(ctx);
      node2.connect(ctx.getDestination());
      const onended = sinon.spy();
      node2.addEventListener("ended", onended);
      node2.start(5 / ctx.sampleRate);
      node2.stop(20 / ctx.sampleRate);

      // Continue processing
      const channelData = [
        new Float32Array(ctx.blockSize), new Float32Array(ctx.blockSize)
      ];

      // Process until well past the second stop
      const endTime = 30 / ctx.sampleRate;
      while (ctx.currentTime < endTime) {
        ctx.process(channelData, 0);
      }

      assert(onended.callCount === 1, `Expected ended to fire once on second node, got ${onended.callCount}`);
    });
  });
});
