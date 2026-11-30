"use strict";

const AudioBuffer = require("../AudioBuffer");
const { fill } = require("../../utils");

const ScriptProcessorNodeDSP = {
  dspInit() {
    this._eventItem = null;
    this._inputChannelData = null;
    this._outputChannelData = null;
    this._writeIndex = 0;
  },

  dspSetEventItem(eventItem) {
    const numberOfInputChannels = this.inputs[0].getNumberOfChannels();
    const numberOfOutputChannels = this.outputs[0].getNumberOfChannels();
    const inputBuffer = new AudioBuffer({
      numberOfChannels: numberOfInputChannels, length: this._bufferSize, sampleRate: this.sampleRate
    });
    const outputBuffer = new AudioBuffer({
      numberOfChannels: numberOfOutputChannels, length: this._bufferSize, sampleRate: this.sampleRate
    });

    eventItem.inputBuffer._impl = inputBuffer;
    eventItem.outputBuffer._impl = outputBuffer

    this._inputChannelData = inputBuffer.audioData.channelData;
    this._outputChannelData = outputBuffer.audioData.channelData;

    this._eventItem = eventItem;
  },

  dspProcess() {
    const blockSize = this.blockSize;
    const bufferSize = this._bufferSize;
    const quantumStartFrame = this.context.currentSampleFrame;
    const inputs = this.inputs[0].bus.getChannelData();
    const outputs = this.outputs[0].bus.getMutableData();
    const inputChannelData = this._inputChannelData;
    const outputChannelData = this._outputChannelData;
    const numberOfInputChannels = inputs.length;
    const numberOfOutputChannels = outputs.length;

    let offset = 0;

    while (offset < blockSize) {
      const remaining = blockSize - offset;
      const spaceInBuffer = bufferSize - this._writeIndex;
      const chunkSize = Math.min(remaining, spaceInBuffer);
      const copyFrom = this._writeIndex;
      const copyTo = copyFrom + chunkSize;

      for (let ch = 0; ch < numberOfInputChannels; ch++) {
        inputChannelData[ch].set(inputs[ch].subarray(offset, offset + chunkSize), copyFrom);
      }
      for (let ch = 0; ch < numberOfOutputChannels; ch++) {
        outputs[ch].set(outputChannelData[ch].subarray(copyFrom, copyTo), offset);
      }

      this._writeIndex += chunkSize;
      offset += chunkSize;

      if (this._writeIndex === bufferSize) {
        const playbackTime = (quantumStartFrame + offset) / this.sampleRate;

        for (let ch = 0; ch < numberOfOutputChannels; ch++) {
          fill(outputChannelData[ch], 0);
        }
        this._eventItem.playbackTime = playbackTime;
        this.dispatchEvent(this._eventItem);

        this._writeIndex = 0;
      }
    }
  }
};

module.exports = ScriptProcessorNodeDSP;
