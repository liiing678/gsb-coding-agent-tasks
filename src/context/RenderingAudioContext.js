"use strict";

const nmap = require("nmap");
const config = require("../config");
const BaseAudioContext = require("../api/BaseAudioContext");
const encoder = require("../encoder");
const { defaults, defineProp } = require("../utils");
const { toValidSampleRate, toValidBlockSize, toValidNumberOfChannels, toValidBitDepth, toAudioTime } = require("../utils");
const { RUNNING, SUSPENDED } = require("../constants/AudioContextState");

class RenderingAudioContext extends BaseAudioContext {
  /**
   * @param {object}  opts
   * @param {number}  opts.sampleRate
   * @param {number}  opts.blockSize
   * @param {number}  opts.numberOfChannels
   * @param {number}  opts.bitDepth
   * @param {boolean} opts.floatingPoint
   */
  constructor(opts = {}) {
    let sampleRate = defaults(opts.sampleRate, config.sampleRate);
    let blockSize = defaults(opts.blockSize, config.blockSize);
    let numberOfChannels = defaults(opts.channels || opts.numberOfChannels, config.numberOfChannels);
    let bitDepth = defaults(opts.bitDepth, config.bitDepth);
    let floatingPoint = opts.float || opts.floatingPoint;

    sampleRate = toValidSampleRate(sampleRate);
    blockSize = toValidBlockSize(blockSize);
    numberOfChannels = toValidNumberOfChannels(numberOfChannels);
    bitDepth = toValidBitDepth(bitDepth);
    floatingPoint = !!floatingPoint;

    super({ sampleRate, blockSize, numberOfChannels });

    defineProp(this, "_format", { sampleRate, channels: numberOfChannels, bitDepth, float: floatingPoint });
    defineProp(this, "_rendered", []);
    defineProp(this, "_remainder", null);
    defineProp(this, "_currentTime", 0);
  }

  /**
   * @return {number}
   */
  get numberOfChannels() {
    return this._impl.numberOfChannels;
  }

  /**
   * @return {number}
   */
  get blockSize() {
    return this._impl.blockSize;
  }

  /**
   * @return {object}
   */
  get format() {
    return this._format;
  }

  /**
   * @return {number}
   */
  get currentTime() {
    return this._currentTime;
  }

  /**
   * @param {number|string} time
   */
  processTo(time) {
    time = toAudioTime(time);

    const duration = time - this._currentTime;

    /* istanbul ignore next */
    if (duration <= 0) {
      return;
    }

    const impl = this._impl;
    const blockSize = impl.blockSize;
    const numberOfChannels = this._format.channels;
    const sampleRate = this.sampleRate;
    let neededFrames = Math.round(duration * sampleRate);
    const buffers = nmap(numberOfChannels, () => new Float32Array(neededFrames));
    let writeOffset = 0;

    if (this._remainder !== null) {
      const remainderLen = this._remainder[0].length;

      if (remainderLen <= neededFrames) {
        for (let ch = 0; ch < numberOfChannels; ch++) {
          buffers[ch].set(this._remainder[ch], 0);
        }
        writeOffset = remainderLen;
        neededFrames -= remainderLen;
        this._remainder = null;
      } else {
        for (let ch = 0; ch < numberOfChannels; ch++) {
          buffers[ch].set(this._remainder[ch].subarray(0, neededFrames), 0);
          this._remainder[ch] = this._remainder[ch].subarray(neededFrames);
        }
        this._rendered.push(buffers);
        this._currentTime = time;
        impl.changeState(SUSPENDED);
        return;
      }
    }

    if (neededFrames > 0) {
      const iterations = Math.ceil(neededFrames / blockSize);
      const totalFrames = blockSize * iterations;
      const tempBuffers = nmap(numberOfChannels, () => new Float32Array(totalFrames));

      impl.changeState(RUNNING);

      for (let i = 0; i < iterations; i++) {
        impl.process(tempBuffers, i * blockSize);
      }

      for (let ch = 0; ch < numberOfChannels; ch++) {
        buffers[ch].set(tempBuffers[ch].subarray(0, neededFrames), writeOffset);
      }

      if (totalFrames > neededFrames) {
        const excess = totalFrames - neededFrames;

        this._remainder = nmap(numberOfChannels, () => new Float32Array(excess));
        for (let ch = 0; ch < numberOfChannels; ch++) {
          this._remainder[ch].set(tempBuffers[ch].subarray(neededFrames, totalFrames), 0);
        }
      }
    }

    this._rendered.push(buffers);
    this._currentTime = time;
    impl.changeState(SUSPENDED);
  }

  /**
   * @return {AudioData}
   */
  exportAsAudioData() {
    const numberOfChannels = this._format.channels;
    let length = this._rendered.reduce((length, buffers) => length + buffers[0].length, 0);
    const sampleRate = this._format.sampleRate;

    if (this._remainder !== null) {
      length += this._remainder[0].length;
    }

    const channelData = nmap(numberOfChannels, () => new Float32Array(length));
    const audioData = { numberOfChannels, length, sampleRate, channelData };

    let offset = 0;

    this._rendered.forEach((buffers) => {
      for (let ch = 0; ch < numberOfChannels; ch++) {
        channelData[ch].set(buffers[ch], offset);
      }
      offset += buffers[0].length;
    });

    if (this._remainder !== null) {
      for (let ch = 0; ch < numberOfChannels; ch++) {
        channelData[ch].set(this._remainder[ch], offset);
      }
    }

    return audioData;
  }

  /**
   * @param {AudioData} audioData
   * @param {object}    opts
   */
  encodeAudioData(audioData, opts) {
    opts = Object.assign({}, this._format, opts);
    return encoder.encode(audioData, opts);
  }
}

module.exports = RenderingAudioContext;
