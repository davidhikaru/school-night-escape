/* 以 Web Audio API 即時合成具方向感、遮擋濾波與安全限幅的校園音場 */
import { GAME_CONFIG, MACHINE_TILES, WATER_TILES } from "./config.js";

export class AudioEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.compressor = null;
    this.ambienceBus = null;
    this.outdoorBus = null;
    this.effectsBus = null;
    this.reverbBus = null;
    this.reverbReturn = null;
    this.paBus = null;
    this.paSource = null;
    this.convolver = null;
    this.dreadBus = null;
    this.dreadGain = null;
    this.scoreBus = null;
    this.scoreFilter = null;
    this.scoreLevel = 0.11;
    this.bellDelay = null;
    this.bellWet = null;
    this.glottalWave = null;
    this.guardSource = null;
    this.exitSource = null;
    this.playerSource = null;
    this.dripSource = null;
    this.machineSource = null;
    this.cueSource = null;
    this.broadcastSaturator = null;
    this.noiseBuffer = null;
    this.pendingBellQueue = [];
    this.activeNarrationNodes = new Set();
    this.persistentSources = [];
    this.outdoorSources = [];
    this.lastEffectAt = new Map();
    this.activeEffectCount = 0;
    this.heartbeatTimer = 0;
    this.guardStepTimer = 0;
    this.dripTimer = 0;
    this.rustleCooldown = 0;
    this.machineClickTimer = 24 + Math.random() * 18;
    this.scoreNoteTimer = 6 + Math.random() * 5;
    this.voiceTimer = 16 + Math.random() * 10;
    this.active = false;
    this.reducedScares = false;
    this.muted = false;
    this.escapeOutdoor = false;
    this.dreadQuiet = false;
    this.dreadLevel = 0;
    this.ambienceBase = 0.2;
    this.listenerPosition = { x: 0, y: 0 };
  }

  /* 由開始按鈕手勢建立音訊節點，並預先快取共用雜訊 */
  async start() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("此瀏覽器不支援 Web Audio API。");
    if (!this.context) {
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = 0.72;
      this.compressor = this.context.createDynamicsCompressor();
      this.compressor.threshold.value = -8;
      this.compressor.knee.value = 6;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.2;
      this.compressor.connect(this.master);
      this.master.connect(this.context.destination);
      this.broadcastSaturator = this.context.createWaveShaper();
      const saturation = new Float32Array(256);
      for (let index = 0; index < saturation.length; index += 1) {
        const x = index * 2 / (saturation.length - 1) - 1;
        saturation[index] = Math.tanh(x * 1.65) / Math.tanh(1.65);
      }
      this.broadcastSaturator.curve = saturation;
      this.broadcastSaturator.oversample = "2x";
      this.convolver = this.context.createConvolver();
      this.convolver.buffer = this.createHallImpulse(1.65);
      this.reverbReturn = this.context.createGain();
      this.reverbReturn.gain.value = 0.22;
      this.convolver.connect(this.reverbReturn);
      this.reverbReturn.connect(this.compressor);
      this.reverbBus = this.context.createGain();
      this.reverbBus.gain.value = 0.18;
      this.reverbBus.connect(this.convolver);

      this.paBus = this.context.createGain();
      this.paBus.gain.value = 0.82;
      this.paBus.connect(this.compressor);
      this.paBus.connect(this.reverbBus);
      this.paSource = { input: this.paBus };
      this.broadcastSaturator.connect(this.paBus);

      this.ambienceBus = this.context.createGain();
      this.ambienceBus.gain.value = 0;
      this.ambienceBus.connect(this.compressor);
      this.outdoorBus = this.context.createGain();
      this.outdoorBus.gain.value = 0;
      this.outdoorBus.connect(this.compressor);
      this.effectsBus = this.context.createGain();
      this.effectsBus.gain.value = 0.86;
      this.effectsBus.connect(this.compressor);
      this.dreadBus = this.context.createGain();
      this.dreadBus.gain.value = 0.0001;
      this.dreadBus.connect(this.compressor);
      this.dreadGain = this.dreadBus.gain;

      this.scoreFilter = this.context.createBiquadFilter();
      this.scoreFilter.type = "lowpass";
      this.scoreFilter.frequency.value = 480;
      this.scoreFilter.Q.value = 0.7;
      this.scoreBus = this.context.createGain();
      this.scoreBus.gain.value = 0;
      this.scoreFilter.connect(this.scoreBus);
      this.scoreBus.connect(this.compressor);
      this.scoreBus.connect(this.reverbBus);

      this.bellDelay = this.context.createDelay(1.4);
      this.bellDelay.delayTime.value = 0.29;
      const bellFeedback = this.context.createGain();
      bellFeedback.gain.value = 0.41;
      const bellTone = this.context.createBiquadFilter();
      bellTone.type = "lowpass";
      bellTone.frequency.value = 1650;
      bellTone.Q.value = 0.8;
      const bellWobble = this.context.createOscillator();
      const bellWobbleGain = this.context.createGain();
      bellWobble.type = "sine";
      bellWobble.frequency.value = 0.33;
      bellWobbleGain.gain.value = 0.014;
      bellWobble.connect(bellWobbleGain);
      bellWobbleGain.connect(this.bellDelay.delayTime);
      bellWobble.start();
      this.bellWet = this.context.createGain();
      this.bellWet.gain.value = 0.46;
      this.bellDelay.connect(bellTone);
      bellTone.connect(bellFeedback);
      bellFeedback.connect(this.bellDelay);
      bellTone.connect(this.bellWet);
      this.bellWet.connect(this.compressor);
      this.bellWet.connect(this.reverbBus);
      this.persistentSources.push(bellWobble);

      this.noiseBuffer = this.createNoiseBuffer(1.2);
      this.glottalWave = this.createGlottalWave();
      this.guardSource = this.createPanner("教官腳步與衣物摩擦", this.effectsBus, 0.88, 58, true);
      this.exitSource = this.createPanner("南棟後門變壓器", this.ambienceBus, 0.56, 42, true);
      this.playerSource = this.createPanner("玩家腳步與呼吸", this.effectsBus, 0.78, 28, false);
      this.dripSource = this.createPanner("廁所滴水", this.ambienceBus, 0.2, 48, true);
      this.machineSource = this.createPanner("飲水機與販賣機", this.ambienceBus, 0.24, 48, true);
      this.cueSource = this.createPanner("暗處心理音效", this.effectsBus, 0.42, 24, true);
      for (const frequency of [46, 49]) {
        const oscillator = this.context.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        oscillator.connect(this.dreadBus);
        oscillator.start();
        oscillator.onended = () => oscillator.disconnect();
        this.persistentSources.push(oscillator);
      }
      this.createAmbientSounds();
      this.createScore();
    }
    if (this.context.state !== "running") await this.context.resume();
    await this.setActive(true);
    this.flushPendingBells();
  }

  /* 為不同用途建立 HRTF 聲源、殘響傳送與遮擋低通 */
  createPanner(purpose, bus, volume, maxDistance, hasOcclusionFilter) {
    const panner = this.context.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "linear";
    panner.refDistance = 1;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1;
    const filter = hasOcclusionFilter ? this.context.createBiquadFilter() : null;
    if (filter) {
      filter.type = "lowpass";
      filter.frequency.value = 8000;
      filter.Q.value = 0.55;
      filter.connect(panner);
    }
    const gain = this.context.createGain();
    gain.gain.value = volume;
    panner.connect(gain);
    gain.connect(bus);
    gain.connect(this.reverbBus);
    return { purpose, panner, filter, gain, input: filter || panner };
  }

  /* 以衰減雜訊程序化生成空曠走廊的立體聲脈衝響應 */
  createHallImpulse(duration) {
    const length = Math.ceil(this.context.sampleRate * duration);
    const impulse = this.context.createBuffer(2, length, this.context.sampleRate);
    for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
      const samples = impulse.getChannelData(channel);
      for (let index = 0; index < length; index += 1) {
        const progress = index / length;
        const earlyReflections = 0.7 + 0.3 * Math.cos(progress * 34);
        samples[index] = (Math.random() * 2 - 1) *
          Math.pow(1 - progress, 2.8) * earlyReflections * (channel ? 0.92 : 1);
      }
    }
    return impulse;
  }

  /* 以較柔的諧波列近似聲帶脈衝，供遠距人聲共振使用 */
  createGlottalWave() {
    const harmonics = 28;
    const real = new Float32Array(harmonics);
    const imag = new Float32Array(harmonics);
    for (let index = 1; index < harmonics; index += 1) {
      imag[index] = 1 / (index * index);
    }
    return this.context.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  /* 以失諧低音墊與緩慢濾波起伏鋪一層陰森配樂 */
  createScore() {
    const now = this.context.currentTime;
    const pads = [
      [49, "sine", 0.045, -7],
      [49.7, "sine", 0.038, 9],
      [73.4, "triangle", 0.028, -4],
      [98.1, "sine", 0.018, 6],
      [146.8, "sine", 0.01, -11]
    ];
    for (const [frequency, type, volume, detune] of pads) {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      gain.gain.value = volume;
      oscillator.connect(gain);
      gain.connect(this.scoreFilter);
      oscillator.start(now);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
      this.persistentSources.push(oscillator);
    }
    const lfo = this.context.createOscillator();
    const lfoGain = this.context.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 0.047;
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain);
    lfoGain.connect(this.scoreFilter.frequency);
    lfo.start(now);
    lfo.onended = () => {
      lfo.disconnect();
      lfoGain.disconnect();
    };
    this.persistentSources.push(lfo);
  }

  /* 建立 60Hz 安全門變壓器、廁所滴水與南棟機台固定音源 */
  createAmbientSounds() {
    const now = this.context.currentTime;
    for (const [frequency, volume] of [[60, 0.05], [120, 0.018], [180, 0.008], [240, 0.004]]) {
      const tone = this.context.createOscillator();
      const gain = this.context.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      gain.gain.value = volume;
      tone.connect(gain);
      gain.connect(this.exitSource.input);
      tone.start(now);
      tone.onended = () => {
        tone.disconnect();
        gain.disconnect();
      };
      this.persistentSources.push(tone);
    }
    const transformerNoise = this.context.createBufferSource();
    const transformerFilter = this.context.createBiquadFilter();
    const transformerGain = this.context.createGain();
    transformerNoise.buffer = this.noiseBuffer;
    transformerNoise.loop = true;
    transformerFilter.type = "bandpass";
    transformerFilter.frequency.value = 720;
    transformerFilter.Q.value = 0.65;
    transformerGain.gain.value = 0.008;
    transformerNoise.connect(transformerFilter);
    transformerFilter.connect(transformerGain);
    transformerGain.connect(this.exitSource.input);
    transformerNoise.start(now);
    transformerNoise.onended = () => {
      transformerNoise.disconnect();
      transformerFilter.disconnect();
      transformerGain.disconnect();
    };
    this.persistentSources.push(transformerNoise);

    for (const [frequency, volume] of [[92, 0.019], [138, 0.012]]) {
      const tone = this.context.createOscillator();
      const gain = this.context.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      gain.gain.value = volume;
      tone.connect(gain);
      gain.connect(this.machineSource.input);
      tone.start(now);
      tone.onended = () => {
        tone.disconnect();
        gain.disconnect();
      };
      this.persistentSources.push(tone);
    }

    const wind = this.context.createBufferSource();
    const windFilter = this.context.createBiquadFilter();
    const windGain = this.context.createGain();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    windFilter.type = "lowpass";
    windFilter.frequency.value = 255;
    windGain.gain.value = 0.014;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.ambienceBus);
    wind.start(now);
    wind.onended = () => {
      wind.disconnect();
      windFilter.disconnect();
      windGain.disconnect();
    };
    this.persistentSources.push(wind);
  }

  /* 初始化時只建立一次共用底片雜訊緩衝區 */
  createNoiseBuffer(duration) {
    const buffer = this.context.createBuffer(
      1,
      Math.ceil(this.context.sampleRate * duration),
      this.context.sampleRate
    );
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = (Math.random() * 2 - 1) * (0.72 + Math.random() * 0.28);
    }
    return buffer;
  }

  /* 平滑更新聆聽者、定位音源與隔牆低通狀態 */
  updatePositions(player, guard, exit, occlusion = {}, landmarks = {}) {
    if (!this.context) return;
    const listener = this.context.listener;
    const now = this.context.currentTime;
    const scale = 1.25;
    this.listenerPosition = { x: player.x, y: player.y };
    const forwardX = Math.cos(player.yaw);
    const forwardZ = Math.sin(player.yaw);

    this.setParam(listener.positionX, player.x * scale, now);
    this.setParam(listener.positionY, 0, now);
    this.setParam(listener.positionZ, player.y * scale, now);
    if (listener.forwardX) {
      this.setParam(listener.forwardX, forwardX, now);
      this.setParam(listener.forwardY, 0, now);
      this.setParam(listener.forwardZ, forwardZ, now);
      this.setParam(listener.upX, 0, now);
      this.setParam(listener.upY, 1, now);
      this.setParam(listener.upZ, 0, now);
    } else if (typeof listener.setOrientation === "function") {
      listener.setOrientation(forwardX, 0, forwardZ, 0, 1, 0);
    }

    this.setPosition(this.guardSource, guard.x, guard.y, scale, now);
    this.setPosition(this.exitSource, exit.x, exit.y, scale, now);
    this.setPosition(this.playerSource, player.x, player.y, scale, now);
    const water = WATER_TILES[0];
    const machine = landmarks.machine || MACHINE_TILES[0];
    this.setPosition(this.dripSource, water.x + 0.5, water.y + 0.5, scale, now);
    this.setPosition(
      this.machineSource,
      landmarks.machine ? machine.x : machine.x + 0.5,
      landmarks.machine ? machine.y : machine.y + 0.5,
      scale,
      now
    );
    this.setOcclusion(this.guardSource, Boolean(occlusion.guardBlocked), now);
    this.setOcclusion(this.exitSource, Boolean(occlusion.exitBlocked), now);
    this.setOcclusion(this.dripSource, Boolean(occlusion.dripBlocked), now);
    this.setOcclusion(this.machineSource, Boolean(occlusion.machineBlocked), now);
  }

  /* 以短時間常數平滑更新參數，降低快速轉頭時的爆音 */
  setParam(parameter, value, now, smoothing = 0.065) {
    if (parameter) parameter.setTargetAtTime(value, now, smoothing);
  }

  /* 牆面遮擋時悶至低頻，視線打通時恢復清晰高頻 */
  setOcclusion(source, blocked, now = this.context.currentTime) {
    if (!source?.filter) return;
    this.setParam(source.filter.frequency, blocked ? 420 : 8000, now, blocked ? 0.11 : 0.075);
  }

  /* 將平面地圖座標轉成聲場中的水平與深度位置 */
  setPosition(source, x, z, scale, now) {
    this.setParam(source.panner.positionX, x * scale, now);
    this.setParam(source.panner.positionY, 0, now);
    this.setParam(source.panner.positionZ, z * scale, now);
    if (!source.panner.positionX) source.panner.setPosition(x * scale, 0, z * scale);
  }

  /* 切換環境聲並在需要時喚醒暫停中的音訊內容 */
  async setActive(active) {
    this.active = active;
    if (!active) this.cancelNarration();
    if (!this.context) return;
    const now = this.context.currentTime;
    this.ambienceBus.gain.cancelScheduledValues(now);
    this.ambienceBus.gain.setTargetAtTime(active ? this.ambienceBase : 0, now, active ? 0.18 : 0.045);
    this.effectsBus.gain.cancelScheduledValues(now);
    this.effectsBus.gain.setTargetAtTime(active ? 0.86 : 0, now, active ? 0.12 : 0.035);
    this.outdoorBus.gain.cancelScheduledValues(now);
    this.outdoorBus.gain.setTargetAtTime(active && this.escapeOutdoor ? 0.07 : 0, now, active ? 0.2 : 0.045);
    this.paBus.gain.cancelScheduledValues(now);
    this.paBus.gain.setTargetAtTime(active ? 0.82 : 0, now, active ? 0.08 : 0.035);
    this.reverbBus.gain.cancelScheduledValues(now);
    this.reverbBus.gain.setTargetAtTime(active ? 0.18 : 0, now, active ? 0.2 : 0.04);
    this.dreadGain.cancelScheduledValues(now);
    this.dreadGain.setTargetAtTime(active ? this.dreadLevel : 0, now, active ? 0.8 : 0.06);
    if (this.scoreBus) {
      this.scoreBus.gain.cancelScheduledValues(now);
      this.scoreBus.gain.setTargetAtTime(active ? this.scoreLevel : 0, now, active ? 0.7 : 0.05);
    }
    if (this.bellWet) {
      this.bellWet.gain.cancelScheduledValues(now);
      this.bellWet.gain.setTargetAtTime(active ? 0.46 : 0, now, active ? 0.12 : 0.04);
    }
    if (active && this.context.state !== "running") await this.context.resume();
    if (active) this.flushPendingBells();
  }

  /* 將主匯流排平滑靜音，不影響遊戲時間或空間音源位置 */
  setMuted(muted) {
    this.muted = muted;
    if (muted) this.cancelNarration();
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.035);
  }

  /* 依緊張度調整低頻壓迫底音，並在蓄勢期間壓低隨機環境起伏 */
  setTension(tension, { threat = 0, nearMiss = false, silence = false } = {}) {
    if (!this.context || !this.dreadGain) return;
    const level = Math.min(0.034, Math.max(
      Math.max(0, tension - 0.58) * 0.055,
      threat > 0.45 ? 0.012 + threat * 0.009 : 0,
      nearMiss ? 0.031 : 0,
      silence ? 0.009 : 0
    ));
    const quietChanged = silence !== this.dreadQuiet;
    const levelChanged = Math.abs(level - this.dreadLevel) > 0.002;
    this.dreadQuiet = silence;
    const ambienceBase = silence ? 0.0005 : 0.2 - Math.min(0.055, tension * 0.04);
    const ambienceChanged = Math.abs(ambienceBase - this.ambienceBase) > 0.025;
    this.ambienceBase = ambienceBase;
    this.dreadLevel = level;
    const scoreLevel = silence
      ? 0.018
      : 0.09 + Math.min(0.05, tension * 0.04) + (threat > 0.4 ? 0.02 : 0);
    const scoreChanged = Math.abs(scoreLevel - this.scoreLevel) > 0.008;
    if (!quietChanged && !levelChanged && !ambienceChanged && !scoreChanged) return;
    const now = this.context.currentTime;
    if (quietChanged || levelChanged || ambienceChanged) {
      this.dreadGain.cancelScheduledValues(now);
      this.dreadGain.setTargetAtTime(this.active ? level : 0, now, nearMiss ? 0.18 : 0.8);
    }
    if ((quietChanged || ambienceChanged) && this.active) {
      this.ambienceBus.gain.cancelScheduledValues(now);
      this.ambienceBus.gain.setTargetAtTime(this.ambienceBase, now, silence ? 0.12 : 0.75);
      this.reverbReturn.gain.cancelScheduledValues(now);
      this.reverbReturn.gain.setTargetAtTime(silence ? 0.012 : 0.22, now, silence ? 0.05 : 0.75);
    }
    if (this.scoreBus && this.active && scoreChanged) {
      this.scoreLevel = scoreLevel;
      this.scoreBus.gain.cancelScheduledValues(now);
      this.scoreBus.gain.setTargetAtTime(scoreLevel, now, silence ? 0.1 : 0.7);
      this.scoreFilter.frequency.setTargetAtTime(silence ? 220 : 420 + tension * 180, now, 0.6);
    }
  }

  /* 短暫抽低環境音與殘響，為停聽或驚嚇音效留出死寂反差 */
  duckAmbience(duration = 0.15, vacuum = false) {
    if (!this.context || !this.ambienceBus) return;
    const now = this.context.currentTime;
    const gain = this.ambienceBus.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.linearRampToValueAtTime(0.0001, now + (vacuum ? 0.018 : 0.045));
    gain.setValueAtTime(0.0001, now + Math.max(0.06, duration));
    gain.linearRampToValueAtTime(
      this.active ? this.ambienceBase : 0,
      now + Math.max(0.06, duration) + 0.2
    );
    if (this.scoreBus) {
      const scoreGain = this.scoreBus.gain;
      scoreGain.cancelScheduledValues(now);
      scoreGain.setValueAtTime(Math.max(0.0001, scoreGain.value), now);
      scoreGain.linearRampToValueAtTime(0.0001, now + (vacuum ? 0.018 : 0.045));
      scoreGain.setValueAtTime(0.0001, now + Math.max(0.06, duration));
      scoreGain.linearRampToValueAtTime(
        this.active ? this.scoreLevel : 0,
        now + Math.max(0.06, duration) + 0.24
      );
    }
    if (vacuum && this.reverbReturn) {
      const returnGain = this.reverbReturn.gain;
      returnGain.cancelScheduledValues(now);
      returnGain.setValueAtTime(Math.max(0.0001, returnGain.value), now);
      returnGain.linearRampToValueAtTime(0.0001, now + 0.018);
      returnGain.setValueAtTime(0.0001, now + Math.max(0.06, duration));
      returnGain.linearRampToValueAtTime(
        this.active ? 0.22 : 0,
        now + Math.max(0.06, duration) + 0.23
      );
    }
  }

  /* 記住較低刺激選項，縮小驚嚇音效峰值 */
  setReducedScares(reduced) {
    this.reducedScares = reduced;
  }

  /* 中止正在播放的劇情對講機訊息與其合成節點 */
  cancelNarration() {
    for (const node of [...this.activeNarrationNodes]) {
      try {
        node.stop();
      } catch {
        node.onended?.();
      }
    }
  }

  /* 以一次性清理器統一回收暫態節點與音源計數 */
  createTransientCleanup(source, connectedNodes) {
    let cleaned = false;
    return () => {
      if (cleaned) return;
      cleaned = true;
      source.disconnect();
      for (const node of connectedNodes) node.disconnect();
      this.activeEffectCount = Math.max(0, this.activeEffectCount - 1);
      this.activeNarrationNodes.delete(source);
    };
  }

  /* 開始新一輪前重設節拍與隨機環境音計時 */
  reset() {
    this.cancelNarration();
    this.pendingBellQueue.length = 0;
    this.lastEffectAt.clear();
    this.guardStepTimer = 0;
    this.heartbeatTimer = 0;
    this.rustleCooldown = 0;
    this.machineClickTimer = 24 + Math.random() * 18;
    this.dripTimer = 8 + Math.random() * 8;
    this.scoreNoteTimer = 5 + Math.random() * 4;
    this.voiceTimer = 14 + Math.random() * 8;
    this.escapeOutdoor = false;
    this.dreadQuiet = false;
    this.dreadLevel = 0;
    this.ambienceBase = 0.2;
    this.scoreLevel = 0.11;
    for (const source of this.outdoorSources) {
      try { source.stop(); } catch { source.disconnect?.(); }
    }
    this.outdoorSources = [];
    if (this.context) {
      const now = this.context.currentTime;
      for (const bus of [
        this.ambienceBus, this.outdoorBus, this.reverbReturn, this.dreadBus,
        this.effectsBus, this.paBus, this.scoreBus, this.bellWet
      ]) {
        if (!bus?.gain) continue;
        bus.gain.cancelScheduledValues(now);
      }
      this.dreadGain?.setTargetAtTime(0, now, 0.12);
      this.ambienceBus?.gain.setTargetAtTime(this.active ? this.ambienceBase : 0, now, 0.18);
      this.outdoorBus?.gain.setTargetAtTime(0, now, 0.04);
      this.reverbReturn?.gain.setTargetAtTime(this.active ? 0.22 : 0, now, 0.06);
      this.effectsBus?.gain.setTargetAtTime(this.active ? 0.86 : 0, now, 0.06);
      this.paBus?.gain.setTargetAtTime(this.active ? 0.82 : 0, now, 0.06);
      this.scoreBus?.gain.setTargetAtTime(this.active ? this.scoreLevel : 0, now, 0.18);
      this.bellWet?.gain.setTargetAtTime(this.active ? 0.46 : 0, now, 0.08);
    }
  }

  /* 使用預快取雜訊播放短促聲音，並限制非有限數值與同時音源數 */
  playFilteredNoise(source, frequency, volume, duration, type = "bandpass", delay = 0) {
    if (!this.context || this.context.state !== "running" || !this.noiseBuffer ||
        ![frequency, volume, duration, delay].every(Number.isFinite) ||
        delay < 0 || duration <= 0 || volume <= 0 || this.activeEffectCount >= 48) return null;
    const now = this.context.currentTime + delay;
    const noise = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    noise.buffer = this.noiseBuffer;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = type === "bandpass" ? 0.9 : 0.7;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(source.input);
    noise.start(now);
    noise.stop(now + duration + 0.012);
    noise.onended = this.createTransientCleanup(noise, [filter, gain]);
    this.activeEffectCount += 1;
    return noise;
  }

  /* 合成奶龍教官沉重踏步，偶爾混入衣物摩擦或短促靜電 */
  playGuardFootstep() {
    if (!this.context || this.context.state !== "running") return;
    this.playImpact(this.guardSource, 62, 0.3, 0.2);
    this.playFilteredNoise(this.guardSource, 420 + Math.random() * 180, 0.1, 0.11, "lowpass");
    if (Math.random() < 0.22) this.playFilteredNoise(this.guardSource, 980, 0.03, 0.07);
    else if (Math.random() < 0.12) this.playWalkieTalkieBurst("guard", 0.02);
  }

  /* 以音高微幅變化的鞋底聲反映玩家移動速度 */
  playPlayerFootstep(intensity) {
    if (!this.context || this.context.state !== "running") return;
    this.playImpact(this.playerSource, 118 - intensity * 26 + Math.random() * 14, 0.075 + intensity * 0.18, 0.13);
    this.playFilteredNoise(this.playerSource, 1200 + Math.random() * 1200, 0.04 + intensity * 0.085, 0.065);
  }

  /* 以主拍與較輕的副拍合成雙拍心跳 */
  playHeartbeat(volume = 0.24) {
    if (!this.context || this.context.state !== "running") return;
    const now = this.context.currentTime;
    for (const [offset, strength] of [[0, 1], [0.14, 0.62]]) {
      for (const [frequency, layer] of [[43, 0.6], [95, 1]]) {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        const start = now + offset;
        const level = volume * layer * strength;
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), start + 0.022);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
        oscillator.connect(gain);
        gain.connect(this.playerSource.input);
        gain.connect(this.reverbBus);
        oscillator.start(start);
        oscillator.stop(start + 0.18);
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
        };
      }
    }
    if (!this.muted && this.active && !this.reducedScares && typeof navigator.vibrate === "function") {
      try { navigator.vibrate([16, 38, 12]); } catch (error) { console.warn("裝置震動不可用：", error); }
    }
  }

  /* 恢復音訊後補播暫存鐘聲，避免瀏覽器靜默丟棄事件 */
  flushPendingBells() {
    if (!this.context || this.context.state !== "running" || this.muted) return;
    const pending = this.pendingBellQueue.splice(0);
    for (const item of pending) this.playSchoolBell(item.variant, Math.max(0.04, item.delay));
  }

  /* 以完整鐘句、失諧下滑與水波延遲播放全校鐘聲 */
  playSchoolBell(variant = "single", delay = 0) {
    if (this.muted || !Number.isFinite(delay) || delay < 0) return;
    if (!this.context || this.context.state !== "running") {
      if (this.pendingBellQueue.length < 5) this.pendingBellQueue.push({ variant, delay });
      return;
    }
    const patterns = new Map([
      ["opening", [[311, 0, 1.55], [329.6, 0.42, 1.62], [277.2, 0.9, 1.7], [233, 1.42, 1.85], [196, 2.02, 2.15], [155.5, 2.68, 2.4]]],
      ["single", [[277.2, 0, 2.55], [261.6, 0.72, 2.35], [233, 1.48, 2.5]]],
      ["warning", [[370, 0, 1.35], [311, 0.38, 1.45], [261.6, 0.82, 1.7], [207.7, 1.32, 1.9], [185, 1.86, 2.15]]],
      ["nearExit", [[196, 0, 1.85], [207.7, 0.52, 1.95], [185, 1.12, 2.15], [155.5, 1.78, 2.35]]]
    ]);
    const notes = patterns.get(variant) || patterns.get("single");
    const now = this.context.currentTime + delay;
    const output = this.paSource;
    const strikeScale = this.reducedScares ? 0.62 : 1;
    const bend = this.reducedScares ? 0.985 : 0.91;
    this.playImpact(output, 92, 0.07 * strikeScale, 0.11, delay, "triangle");
    this.playFilteredNoise(output, 980, 0.045 * strikeScale, 0.22, "bandpass", delay + 0.015);
    this.playBellDrone(now, this.reducedScares ? 2.1 : 3.4, strikeScale);

    for (const [fundamental, offset, duration] of notes) {
      const start = now + offset;
      const partials = this.reducedScares
        ? [[1, 0.1], [1.414, 0.04], [2.02, 0.028]]
        : [[1, 0.125], [1.414, 0.058], [2.13, 0.042], [2.76, 0.032], [3.91, 0.02], [5.07, 0.016]];
      for (const [ratio, level] of partials) {
        const tone = this.context.createOscillator();
        const beat = this.context.createOscillator();
        const band = this.context.createBiquadFilter();
        const envelope = this.context.createGain();
        const beatGain = this.context.createGain();
        const wobble = this.context.createOscillator();
        const wobbleGain = this.context.createGain();
        tone.type = "sine";
        beat.type = "sine";
        wobble.type = "sine";
        tone.frequency.setValueAtTime(fundamental * ratio, start);
        tone.frequency.exponentialRampToValueAtTime(
          Math.max(42, fundamental * ratio * bend),
          start + duration
        );
        beat.frequency.setValueAtTime(fundamental * ratio * (this.reducedScares ? 1.006 : 1.018), start);
        beat.frequency.exponentialRampToValueAtTime(
          Math.max(42, fundamental * ratio * bend * 0.992),
          start + duration
        );
        tone.detune.value = (Math.random() - 0.5) * (this.reducedScares ? 6 : 18);
        beat.detune.value = (Math.random() - 0.5) * (this.reducedScares ? 8 : 27);
        wobble.frequency.value = 0.7 + Math.random() * 0.55;
        wobbleGain.gain.value = this.reducedScares ? 4 : 11;
        wobble.connect(wobbleGain);
        wobbleGain.connect(tone.detune);
        band.type = "bandpass";
        band.frequency.value = Math.max(180, Math.min(2400, fundamental * ratio * 1.08));
        band.Q.value = 1.15;
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.linearRampToValueAtTime(level * strikeScale, start + 0.028);
        beatGain.gain.value = this.reducedScares ? 0.28 : 0.46;
        const stopAt = start + duration + 0.28;
        const fadeAt = Math.max(start + 0.22, stopAt - 0.55);
        envelope.gain.setTargetAtTime(0.0001, fadeAt, Math.max(0.06, duration * 0.38));
        envelope.gain.setValueAtTime(0.0001, stopAt - 0.02);
        tone.connect(band);
        beat.connect(beatGain);
        beatGain.connect(band);
        band.connect(envelope);
        envelope.connect(this.broadcastSaturator);
        if (this.bellDelay) envelope.connect(this.bellDelay);
        tone.start(start);
        beat.start(start);
        wobble.start(start);
        tone.stop(stopAt);
        beat.stop(stopAt);
        wobble.stop(stopAt);
        tone.onended = () => {
          tone.disconnect();
          beat.disconnect();
          wobble.disconnect();
          wobbleGain.disconnect();
          beatGain.disconnect();
          band.disconnect();
          envelope.disconnect();
        };
      }
    }
    if (!this.reducedScares) this.playDistantVoice(delay + 2.4, 0.034);
  }

  /* 鐘聲底下墊一層緩慢下滑的低鳴，讓報時聽起來不對勁 */
  playBellDrone(start, duration, strikeScale) {
    if (!this.context || this.context.state !== "running") return;
    const drone = this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    drone.type = "sawtooth";
    drone.frequency.setValueAtTime(this.reducedScares ? 62 : 54, start);
    drone.frequency.exponentialRampToValueAtTime(this.reducedScares ? 49 : 41, start + duration);
    filter.type = "lowpass";
    filter.frequency.value = this.reducedScares ? 140 : 180;
    filter.Q.value = 0.8;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.028 * strikeScale, start + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    drone.connect(filter);
    filter.connect(gain);
    gain.connect(this.broadcastSaturator);
    drone.start(start);
    drone.stop(start + duration + 0.04);
    drone.onended = () => {
      drone.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  /* 播放字幕頻道或教官定位訊號，包含啵聲、載波、靜電與斷訊 */
  playWalkieTalkieBurst(mode = "story", delay = 0) {
    if (!this.context || this.context.state !== "running" || this.muted || !this.active) return;
    const story = mode === "story";
    const now = this.context.currentTime + Math.max(0, delay);
    const output = story ? this.paSource : this.guardSource;
    const cooldownKey = story ? "walkie-story" : "walkie-guard";
    const last = this.lastEffectAt.get(cooldownKey) ?? -Infinity;
    const minimumGap = story ? 1.2 : 3.5;
    if (now - last < minimumGap) return;
    this.lastEffectAt.set(cooldownKey, now);
    this.playImpact(output, 430, story ? 0.052 : 0.034, 0.055, delay, "square");
    const hiss = this.playFilteredNoise(output, 1450, story ? 0.085 : 0.052, story ? 0.48 : 0.23, "bandpass", delay + 0.045);
    if (story && hiss) this.activeNarrationNodes.add(hiss);
    for (let index = 0; index < (story ? 5 : 2); index += 1) {
      const crackle = this.playFilteredNoise(
        output,
        2500 + Math.random() * 650,
        story ? 0.025 : 0.015,
        0.018 + Math.random() * 0.025,
        "highpass",
        delay + 0.08 + index * 0.073
      );
      if (story && crackle) this.activeNarrationNodes.add(crackle);
    }
    const carrier = this.context.createOscillator();
    const carrierGain = this.context.createGain();
    carrier.type = "sine";
    carrier.frequency.value = 760;
    carrierGain.gain.setValueAtTime(0.0001, now + 0.06);
    carrierGain.gain.linearRampToValueAtTime(story ? 0.012 : 0.008, now + 0.09);
    carrierGain.gain.setValueAtTime(story ? 0.008 : 0.004, now + (story ? 0.35 : 0.16));
    carrierGain.gain.exponentialRampToValueAtTime(0.0001, now + (story ? 0.52 : 0.29));
    carrier.connect(carrierGain);
    carrierGain.connect(output.input);
    carrier.start(now + 0.06);
    carrier.stop(now + (story ? 0.54 : 0.31));
    carrier.onended = () => {
      carrier.disconnect();
      carrierGain.disconnect();
      this.activeNarrationNodes.delete(carrier);
    };
    if (story) this.activeNarrationNodes.add(carrier);
    this.playImpact(output, 310, story ? 0.03 : 0.02, 0.045, delay + (story ? 0.58 : 0.32), "square");
  }

  /* 播放靠近紙張時的輕微翻動與膠帶摩擦聲 */
  playPaperRustle() {
    if (!this.context || this.context.state !== "running" || this.muted || this.rustleCooldown > 0) return;
    this.rustleCooldown = 1.1;
    this.playFilteredNoise(this.playerSource, 1250, 0.045, 0.16, "bandpass");
    this.playFilteredNoise(this.playerSource, 2800, 0.022, 0.09, "highpass", 0.035);
  }

  /* 蹲下與起身時的衣料摩擦，連續輸入時以冷卻避免連響 */
  playClothRustle() {
    if (!this.context || this.context.state !== "running" || this.muted || this.rustleCooldown > 0) return;
    this.rustleCooldown = 0.32;
    this.playFilteredNoise(this.playerSource, 680, 0.045, 0.12, "lowpass");
    this.playFilteredNoise(this.playerSource, 1650, 0.024, 0.08, "bandpass", 0.025);
  }

  /* 在玩家身後合成一次不存在的鞋底摩擦聲 */
  playEchoFootstep(position, delay = 0) {
    if (!this.context || this.context.state !== "running") return;
    this.setPosition(this.cueSource, position.x, position.y, 1.25, this.context.currentTime);
    this.playImpact(this.cueSource, 112, 0.045, 0.11, delay, "triangle");
    this.playFilteredNoise(this.cueSource, 1500, 0.035, 0.075, "bandpass", delay + 0.015);
  }

  /* 在玩家背後定位鎮流器斷電聲，不洩漏教官所在位置 */
  playBallastPop(position) {
    if (!this.context || this.context.state !== "running") return;
    this.setPosition(this.cueSource, position.x, position.y, 1.25, this.context.currentTime);
    this.playFilteredNoise(this.cueSource, 2850, 0.095, 0.055, "highpass");
    this.playImpact(this.cueSource, 125, 0.14, 0.19, 0.018, "triangle");
  }

  /* 用短促電流刮音收掉被盯住或靠近時的餘光剪影 */
  playPhantomVanish(position) {
    if (!this.context || this.context.state !== "running") return;
    this.setPosition(this.cueSource, position.x, position.y, 1.25, this.context.currentTime);
    this.playFilteredNoise(this.cueSource, 3650, 0.038, 0.055, "highpass");
  }

  /* 遠距離被察覺時只加入低沉共鳴，不使用突襲音量 */
  playApproachResonance() {
    if (!this.context || this.context.state !== "running") return;
    const now = this.context.currentTime;
    for (const [frequency, detune, volume] of [[74, -5, 0.075], [79, 6, 0.052], [112, -3, 0.028]]) {
      const tone = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      tone.type = "sawtooth";
      tone.frequency.value = frequency;
      tone.detune.value = detune;
      filter.type = "lowpass";
      filter.frequency.value = 360;
      filter.Q.value = 1.1;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.34);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
      tone.connect(filter);
      filter.connect(gain);
      gain.connect(this.guardSource.input);
      gain.connect(this.reverbBus);
      tone.start(now);
      tone.stop(now + 1.22);
      tone.onended = () => {
        tone.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
  }

  /* 在地圖木門旁製造門板撞擊、鎖舌與短促吱呀 */
  playDoorRattle(position) {
    if (!this.context || this.context.state !== "running") return;
    this.setPosition(this.cueSource, position.x, position.y, 1.25, this.context.currentTime);
    this.playImpact(this.cueSource, 74, 0.16, 0.22, 0, "triangle");
    this.playFilteredNoise(this.cueSource, 420, 0.07, 0.18, "lowpass", 0.02);
    this.playImpact(this.cueSource, 186, 0.055, 0.08, 0.08, "square");
    this.playFilteredNoise(this.cueSource, 910 + Math.random() * 160, 0.04, 0.16, "bandpass", 0.11);
    if (Math.random() < 0.55) {
      this.playImpact(this.cueSource, 68, 0.09, 0.14, 0.22, "triangle");
    }
  }

  /* 從南棟後門傳來鐵門晃動與門閂聲，作為可循聲前進的方向提示 */
  playExitDoorCue(position) {
    if (!this.context || this.context.state !== "running" || !position) return;
    this.setPosition(this.cueSource, position.x, position.y, 1.15, this.context.currentTime);
    this.playImpact(this.cueSource, 58, 0.18, 0.34, 0, "triangle");
    this.playFilteredNoise(this.cueSource, 280, 0.08, 0.28, "lowpass", 0.03);
    this.playImpact(this.cueSource, 142, 0.07, 0.12, 0.16, "square");
    this.playFilteredNoise(this.cueSource, 1680, 0.035, 0.2, "bandpass", 0.18);
    this.playImpact(this.cueSource, 49, 0.12, 0.26, 0.38, "triangle");
    this.playFilteredNoise(this.cueSource, 740, 0.03, 0.22, "bandpass", 0.42);
  }

  /* 在玩家後方模擬空教室桌椅拖動或鐵捲門輕晃 */
  playDistantFurniture(position) {
    if (!this.context || this.context.state !== "running" || !position) return;
    this.setPosition(this.cueSource, position.x, position.y, 1.25, this.context.currentTime);
    this.playImpact(this.cueSource, 82 + Math.random() * 18, 0.085, 0.38, 0, "triangle");
    this.playFilteredNoise(this.cueSource, 380 + Math.random() * 180, 0.045, 0.32, "lowpass", 0.04);
  }

  /* 飲水機壓縮機偶發啟動，聲源固定於機台位置 */
  playMachineClick() {
    if (!this.context || this.context.state !== "running") return;
    this.playImpact(this.machineSource, 255, 0.055, 0.075, 0, "square");
    this.playFilteredNoise(this.machineSource, 820, 0.024, 0.13, "lowpass", 0.025);
  }

  /* 為開始、暫停、靜音與閱讀按鈕播放克制的塑膠按鍵聲 */
  playUiClick() {
    if (!this.context || this.context.state !== "running" || this.muted) return;
    const now = this.context.currentTime;
    const previous = this.lastEffectAt.get("ui-click") ?? -Infinity;
    if (now - previous < 0.055) return;
    this.lastEffectAt.set("ui-click", now);
    this.playImpact(this.playerSource, 720, 0.018, 0.028, 0, "square");
  }

  /* 播放玩家近距離呼吸，供耐力耗盡事件觸發 */
  playBreath() {
    if (!this.context || this.context.state !== "running") return;
    this.playFilteredNoise(this.playerSource, 560, 0.19, 0.42, "lowpass");
    this.playFilteredNoise(this.playerSource, 960, 0.1, 0.28, "bandpass");
  }

  /* 冷白日光燈假驚嚇的電流爆音，聲音不再綁定出口位置 */
  playColdFlash() {
    if (!this.context || this.context.state !== "running") return;
    const angle = Math.random() * Math.PI * 2;
    const distance = 2.5 + Math.random() * 3;
    this.setPosition(this.cueSource,
      this.listenerPosition.x + Math.cos(angle) * distance,
      this.listenerPosition.y + Math.sin(angle) * distance,
      1.25,
      this.context.currentTime
    );
    this.playFilteredNoise(this.cueSource, 3300, 0.075, 0.09, "bandpass");
    this.playImpact(this.cueSource, 760, 0.065, 0.065);
  }

  /* 將無線電雜訊與短促載波斷訊定位到教官所在位置 */
  playRadioBurst(delay = 0) {
    if (!this.context || this.context.state !== "running") return;
    this.playFilteredNoise(this.guardSource, 2100, 0.08, 0.44, "bandpass", delay);
    this.playFilteredNoise(this.guardSource, 3900, 0.045, 0.12, "highpass", delay + 0.28);
    this.playImpact(this.guardSource, 520, 0.045, 0.05, delay + 0.39, "square");
  }

  /* 以貼耳硬咔嗒、失諧弦群與胸口重擊製造近距離突襲 */
  playSpotScare(delay = 0.2) {
    if (!this.context || this.context.state !== "running") return;
    const scale = this.reducedScares ? 0.38 : 1;
    const scratchScale = this.reducedScares ? 0.16 : 1;
    this.playFilteredNoise(this.playerSource, 5100, 0.15 * scratchScale, 0.035, "highpass", delay);
    this.playFilteredNoise(this.playerSource, 2700, 0.09 * scale, 0.045, "bandpass", delay);
    this.playImpact(this.playerSource, 1260, 0.13 * scale, 0.04, delay, "square");
    const now = this.context.currentTime + delay + 0.025;
    for (const [frequency, detune, center, volume] of [
      [184, -11, 630, 0.072],
      [197, 8, 820, 0.064],
      [278, -6, 1080, 0.048],
      [283, 13, 1420, 0.042]
    ]) {
      const tone = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      const vibrato = this.context.createOscillator();
      const vibratoGain = this.context.createGain();
      tone.type = "sawtooth";
      tone.frequency.value = frequency;
      tone.detune.value = detune;
      filter.type = "bandpass";
      filter.frequency.value = center;
      filter.Q.value = 7.5;
      vibrato.frequency.value = 4.7 + Math.random() * 1.1;
      vibratoGain.gain.value = this.reducedScares ? 1.5 : 4.5;
      vibrato.connect(vibratoGain);
      vibratoGain.connect(tone.detune);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume * scale, now + 0.035);
      gain.gain.setValueAtTime(volume * scale * 0.72, now + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.74);
      tone.connect(filter);
      filter.connect(gain);
      gain.connect(this.playerSource.input);
      gain.connect(this.reverbBus);
      tone.start(now);
      vibrato.start(now);
      tone.stop(now + 0.76);
      vibrato.stop(now + 0.76);
      tone.onended = () => {
        tone.disconnect();
        vibrato.disconnect();
        vibratoGain.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }
    this.playImpact(this.playerSource, 95, 0.42 * scale, 0.48, delay + 0.08, "triangle");
  }

  /* 在短暫真空後播放貼耳氣息、失諧刮音與低頻胸口重擊 */
  playRearFaceScare() {
    if (!this.context || this.context.state !== "running" || this.muted) return;
    this.duckAmbience(0.06, true);
    const scale = this.reducedScares ? 0.34 : 0.82;
    const scrapeScale = this.reducedScares ? 0.12 : 0.72;
    this.playFilteredNoise(this.playerSource, 5400, 0.16 * scrapeScale, 0.045, "highpass", 0.065);
    this.playFilteredNoise(this.playerSource, 1250, 0.1 * scale, 0.12, "bandpass", 0.075);
    for (const [frequency, detune, center, level] of [
      [216, -13, 930, 0.055],
      [229, 9, 1280, 0.048],
      [314, -7, 1760, 0.034],
      [327, 15, 2240, 0.024]
    ]) {
      if (this.reducedScares && center > 1700) continue;
      const tone = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      const vibrato = this.context.createOscillator();
      const vibratoGain = this.context.createGain();
      const start = this.context.currentTime + 0.075;
      tone.type = "sawtooth";
      tone.frequency.value = frequency;
      tone.detune.value = detune;
      filter.type = "bandpass";
      filter.frequency.value = center;
      filter.Q.value = 8.5;
      vibrato.frequency.value = 5.2;
      vibratoGain.gain.value = this.reducedScares ? 1 : 3.2;
      vibrato.connect(vibratoGain);
      vibratoGain.connect(tone.detune);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(level * scrapeScale, start + 0.025);
      gain.gain.setTargetAtTime(0.0001, start + 0.19, 0.16);
      tone.connect(filter);
      filter.connect(gain);
      gain.connect(this.playerSource.input);
      gain.connect(this.reverbBus);
      tone.start(start);
      vibrato.start(start);
      tone.stop(start + 0.72);
      vibrato.stop(start + 0.72);
      tone.onended = () => {
        tone.disconnect();
        vibrato.disconnect();
        vibratoGain.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }

    const now = this.context.currentTime + 0.08;
    const sub = this.context.createOscillator();
    const subFilter = this.context.createBiquadFilter();
    const subGain = this.context.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(88, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.62);
    subFilter.type = "lowpass";
    subFilter.frequency.value = 170;
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.28 * scale, now + 0.025);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this.playerSource.input);
    subGain.connect(this.reverbBus);
    sub.start(now);
    sub.stop(now + 0.74);
    sub.onended = () => {
      sub.disconnect();
      subFilter.disconnect();
      subGain.disconnect();
    };
    this.playFilteredNoise(this.playerSource, 6400, 0.028 * scale, 0.24, "highpass", 0.68);
    if (!this.reducedScares) this.playCloseVoice(0.08, 0.07);
  }

  /* 以貼臉尖叫、失諧嘶吼與胸口重擊做真正的突襲音 */
  playJumpscare() {
    if (!this.context || this.context.state !== "running" || this.muted) return;
    this.duckAmbience(0.04, true);
    const scale = this.reducedScares ? 0.32 : 1;
    const now = this.context.currentTime;
    this.playFilteredNoise(this.playerSource, 6200, 0.2 * scale, 0.05, "highpass");
    this.playImpact(this.playerSource, 1480, 0.16 * scale, 0.045, 0, "square");
    this.playImpact(this.playerSource, 62, 0.55 * scale, 0.55, 0.02, "triangle");

    for (const [frequency, endFrequency, center, level] of [
      [740, 420, 1180, 0.09],
      [980, 510, 1680, 0.07],
      [1320, 640, 2300, 0.045]
    ]) {
      if (this.reducedScares && center > 1800) continue;
      const tone = this.context.createOscillator();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      tone.type = "sawtooth";
      tone.frequency.setValueAtTime(frequency, now);
      tone.frequency.exponentialRampToValueAtTime(endFrequency, now + 0.55);
      filter.type = "bandpass";
      filter.frequency.value = center;
      filter.Q.value = 6.4;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(level * scale, now + 0.018);
      gain.gain.setValueAtTime(level * scale * 0.8, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      tone.connect(filter);
      filter.connect(gain);
      gain.connect(this.playerSource.input);
      gain.connect(this.reverbBus);
      tone.start(now);
      tone.stop(now + 0.72);
      tone.onended = () => {
        tone.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
    }

    const shriek = this.context.createOscillator();
    const shriekGain = this.context.createGain();
    shriek.type = "square";
    shriek.frequency.setValueAtTime(this.reducedScares ? 980 : 1680, now + 0.01);
    shriek.frequency.exponentialRampToValueAtTime(240, now + 0.48);
    shriekGain.gain.setValueAtTime(0.0001, now + 0.01);
    shriekGain.gain.linearRampToValueAtTime(0.045 * scale, now + 0.03);
    shriekGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    shriek.connect(shriekGain);
    shriekGain.connect(this.playerSource.input);
    shriek.start(now + 0.01);
    shriek.stop(now + 0.52);
    shriek.onended = () => {
      shriek.disconnect();
      shriekGain.disconnect();
    };
  }

  /* 播放被捕低頻撞擊、衰減耳鳴與最後的無線電載波斷訊 */
  playCaught(delay = 0.15) {
    if (!this.context || this.context.state !== "running") return;
    const scale = this.reducedScares ? 0.38 : 1;
    this.playImpact(this.playerSource, 68, 0.46 * scale, 0.7, delay + 0.08, "triangle");
    this.playFilteredNoise(this.playerSource, 920, 0.19 * scale, 0.23, "lowpass", delay + 0.09);
    const now = this.context.currentTime + delay;
    const tone = this.context.createOscillator();
    const gain = this.context.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(7200, now + 0.06);
    tone.frequency.exponentialRampToValueAtTime(3600, now + 0.78);
    gain.gain.setValueAtTime(0.0001, now + 0.06);
    gain.gain.linearRampToValueAtTime(0.045 * scale, now + 0.11);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
    tone.connect(gain);
    gain.connect(this.playerSource.input);
    gain.connect(this.reverbBus);
    tone.start(now + 0.06);
    tone.stop(now + 0.83);
    tone.onended = () => {
      tone.disconnect();
      gain.disconnect();
    };
    this.playRadioBurst(delay + 0.58);
  }

  /* 搜尋期間偶發短咳或無線電雜訊，避免教官靜止時失去存在感 */
  playSearchCall() {
    if (!this.context || this.context.state !== "running") return;
    this.playFilteredNoise(this.guardSource, 680, 0.11, 0.2, "lowpass");
    if (Math.random() < 0.42) this.playWalkieTalkieBurst("guard");
  }

  /* 逃脫時依序播放門鎖轉動與沉重鐵門開啟聲 */
  playEscape() {
    if (!this.context || this.context.state !== "running") return;
    this.escapeOutdoor = true;
    this.playFilteredNoise(this.playerSource, 2850, 0.1, 0.075, "bandpass");
    this.playImpact(this.playerSource, 340, 0.14, 0.18, 0.13, "triangle");
    this.playFilteredNoise(this.playerSource, 230, 0.32, 0.62, "lowpass", 0.3);
    this.playImpact(this.playerSource, 110, 0.19, 0.5, 0.39, "triangle");
    const now = this.context.currentTime;
    this.ambienceBus.gain.setTargetAtTime(0.16, now + 0.6, 0.22);
    this.ambienceBus.gain.setTargetAtTime(0, now + 2.7, 0.16);
    this.outdoorBus.gain.setTargetAtTime(0.035, now + 1.15, 0.4);
    const outdoorWind = this.context.createBufferSource();
    const windFilter = this.context.createBiquadFilter();
    const windGain = this.context.createGain();
    outdoorWind.buffer = this.noiseBuffer;
    outdoorWind.loop = true;
    windFilter.type = "highpass";
    windFilter.frequency.value = 420;
    windGain.gain.value = 0.035;
    outdoorWind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.outdoorBus);
    outdoorWind.start(now + 1.05);
    outdoorWind.stop(now + 6.1);
    this.outdoorSources.push(outdoorWind);
    outdoorWind.onended = () => {
      outdoorWind.disconnect();
      windFilter.disconnect();
      windGain.disconnect();
    };
    for (const frequency of [4100, 4750, 5350]) {
      const insect = this.context.createOscillator();
      const insectGain = this.context.createGain();
      const pulse = this.context.createOscillator();
      const pulseGain = this.context.createGain();
      insect.type = "sine";
      insect.frequency.value = frequency;
      pulse.type = "sine";
      pulse.frequency.value = 7 + Math.random() * 2;
      pulseGain.gain.value = 0.004;
      insectGain.gain.value = 0.005;
      pulse.connect(pulseGain);
      pulseGain.connect(insectGain.gain);
      insect.connect(insectGain);
      insectGain.connect(this.outdoorBus);
      pulse.start(now + 1.2);
      insect.start(now + 1.2);
      pulse.stop(now + 6.1);
      insect.stop(now + 6.1);
      this.outdoorSources.push(pulse, insect);
      insect.onended = () => {
        insect.disconnect();
        insectGain.disconnect();
      };
      pulse.onended = () => {
        pulse.disconnect();
        pulseGain.disconnect();
      };
    }
    this.playImpact(this.playerSource, 76, 0.32, 0.68, 2.55, "triangle");
  }

  /* 以短音量包絡合成鞋跟、鎖舌與其他實體撞擊聲 */
  playImpact(source, frequency, volume, duration, delay = 0, type = "triangle") {
    if (!this.context || this.context.state !== "running" ||
        ![frequency, volume, duration, delay].every(Number.isFinite) ||
        delay < 0 || duration <= 0 || volume <= 0 || frequency <= 0 || this.activeEffectCount >= 48) return;
    const now = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(24, frequency * 0.42), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(source?.input || this.effectsBus);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.01);
    this.activeEffectCount += 1;
    oscillator.onended = this.createTransientCleanup(oscillator, [gain]);
  }

  /* 依教官狀態調整步頻，並以距離與警戒度驅動心跳 */
  update(delta, guard, player, atmosphere = {}) {
    if (!this.context || this.context.state !== "running") return;
    this.rustleCooldown = Math.max(0, this.rustleCooldown - delta);
    const tension = Math.max(0, Math.min(1, atmosphere.tension || 0));
    const nearMiss = Boolean(atmosphere.nearMiss);
    const dx = player.x - guard.x;
    const dy = player.y - guard.y;
    const distance = Math.hypot(dx, dy);
    const bearing = Math.atan2(dy, dx);
    const facingDifference = Math.atan2(Math.sin(bearing - guard.yaw), Math.cos(bearing - guard.yaw));
    const facingPlayer = Math.abs(facingDifference) < Math.PI * 0.48;
    const threat = nearMiss || guard.state === "ALERT"
      ? 1
      : distance < 5.5 && facingPlayer
        ? (5.5 - distance) / 5.5
        : tension > 0.82 && distance < 8 && facingPlayer
          ? (tension - 0.82) * 2.7
          : 0;
    this.setTension(tension, {
      threat,
      nearMiss,
      silence: Boolean(atmosphere.silence)
    });

    this.guardStepTimer += delta;
    const baseInterval = guard.state === "STOP_LISTEN"
      ? Infinity
      : (guard.state === "SEARCH" && !guard.searchStarted
        ? GAME_CONFIG.guardStepIntervals.INVESTIGATE
        : GAME_CONFIG.guardStepIntervals[guard.state] || GAME_CONFIG.guardStepIntervals.PATROL);
    const interval = baseInterval / (1 + Math.max(0, guard.alertLevel || 0) * 0.045);
    if (guard.moving && !atmosphere.silence && this.guardStepTimer >= interval) {
      this.guardStepTimer = 0;
      this.playGuardFootstep();
      if (nearMiss && Math.random() < 0.16) this.playFilteredNoise(this.guardSource, 1150, 0.018, 0.09);
    }

    if (threat) {
      this.heartbeatTimer += delta;
      const interval = nearMiss
        ? 0.38
        : guard.state === "ALERT" || distance < 2.8
          ? 0.48
          : 0.78 + Math.min(distance, 5.5) * 0.045;
      if (this.heartbeatTimer >= interval) {
        this.heartbeatTimer = 0;
        this.playHeartbeat(nearMiss ? 0.3 : guard.state === "ALERT" ? 0.28 : 0.17);
      }
    } else {
      this.heartbeatTimer = 0;
    }

    if (atmosphere.silence) return;
    this.dripTimer -= delta;
    if (this.dripTimer <= 0) {
      this.dripTimer = 13 + Math.random() * 17;
      this.playImpact(this.dripSource, 740 + Math.random() * 90, 0.09, 0.12, 0, "sine");
    }
    this.machineClickTimer -= delta;
    if (this.machineClickTimer <= 0) {
      this.playMachineClick();
      this.machineClickTimer = 34 + Math.random() * 38;
    }
    this.scoreNoteTimer -= delta;
    if (this.scoreNoteTimer <= 0) {
      this.scoreNoteTimer = 7.5 + Math.random() * 8;
      this.playScoreNote(tension);
    }
    this.voiceTimer -= delta;
    if (this.voiceTimer <= 0) {
      this.voiceTimer = 18 + Math.random() * 16;
      if (tension > 0.32 && Math.random() < 0.62) this.playDistantVoice(0, 0.03 + tension * 0.012);
    }
  }

  /* 偶爾落下失諧的高音，讓配樂聽起來像空教室裡走音的琴 */
  playScoreNote(tension = 0) {
    if (!this.context || this.context.state !== "running" || !this.scoreFilter || this.muted) return;
    const notes = tension > 0.62
      ? [311.1, 329.6, 369.9, 415.3]
      : [233.1, 246.9, 277.2, 311.1, 349.2];
    const frequency = notes[Math.floor(Math.random() * notes.length)];
    const now = this.context.currentTime;
    const tone = this.context.createOscillator();
    const overtone = this.context.createOscillator();
    const gain = this.context.createGain();
    const overtoneGain = this.context.createGain();
    tone.type = "sine";
    overtone.type = "sine";
    tone.frequency.value = frequency;
    overtone.frequency.value = frequency * 2.01;
    tone.detune.value = (Math.random() - 0.5) * 14;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.028, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
    overtoneGain.gain.value = 0.22;
    tone.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.scoreFilter);
    tone.start(now);
    overtone.start(now);
    tone.stop(now + 2.85);
    overtone.stop(now + 2.85);
    tone.onended = () => {
      tone.disconnect();
      overtone.disconnect();
      overtoneGain.disconnect();
      gain.disconnect();
    };
  }

  /* 以聲帶脈衝與母音共振合成遠距人聲，避免使用平板朗讀 */
  playDistantVoice(delay = 0, volume = 0.032) {
    if (!this.context || this.context.state !== "running" || this.muted || !this.active) return;
    const angle = Math.random() * Math.PI * 2;
    const distance = 3.2 + Math.random() * 4.5;
    this.setPosition(
      this.cueSource,
      this.listenerPosition.x + Math.cos(angle) * distance,
      this.listenerPosition.y + Math.sin(angle) * distance,
      1.25,
      this.context.currentTime
    );
    this.playFormantVoice(this.cueSource, {
      delay,
      volume,
      pitch: 168 + Math.random() * 36,
      duration: 1.15 + Math.random() * 0.45,
      vowel: Math.random() < 0.5 ? "a" : "o",
      breath: 0.42
    });
  }

  /* 貼耳短促氣息與低鳴，只在回頭驚嚇時出現 */
  playCloseVoice(delay = 0, volume = 0.06) {
    if (!this.context || this.context.state !== "running" || this.muted) return;
    this.playFormantVoice(this.playerSource, {
      delay,
      volume,
      pitch: 132 + Math.random() * 18,
      duration: 0.42,
      vowel: "u",
      breath: 0.7
    });
  }

  /* 以共振峰濾出母音，並混入氣音，讓人聲聽起來像走廊盡頭的低語 */
  playFormantVoice(source, options) {
    if (!this.context || this.context.state !== "running" || !this.glottalWave || !source) return;
    const delay = Math.max(0, options.delay || 0);
    const volume = options.volume || 0.03;
    const duration = options.duration || 1;
    const pitch = options.pitch || 160;
    const breath = options.breath || 0.4;
    const vowels = {
      a: [730, 1090, 2440],
      o: [570, 840, 2410],
      u: [320, 870, 2240]
    };
    const formants = vowels[options.vowel] || vowels.a;
    const now = this.context.currentTime + delay;
    const voice = this.context.createOscillator();
    const voiceGain = this.context.createGain();
    const noise = this.context.createBufferSource();
    const noiseFilter = this.context.createBiquadFilter();
    const noiseGain = this.context.createGain();
    const mix = this.context.createGain();
    const vibrato = this.context.createOscillator();
    const vibratoGain = this.context.createGain();
    voice.setPeriodicWave(this.glottalWave);
    voice.frequency.setValueAtTime(pitch, now);
    voice.frequency.exponentialRampToValueAtTime(Math.max(90, pitch * 0.92), now + duration);
    vibrato.frequency.value = 4.6 + Math.random() * 0.8;
    vibratoGain.gain.value = 5.5;
    vibrato.connect(vibratoGain);
    vibratoGain.connect(voice.frequency);
    voiceGain.gain.value = 0.55;
    voice.connect(voiceGain);
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 1800;
    noiseFilter.Q.value = 0.7;
    noiseGain.gain.value = breath;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    const formantNodes = [];
    for (const [index, frequency] of formants.entries()) {
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      filter.type = "bandpass";
      filter.frequency.value = frequency;
      filter.Q.value = index === 0 ? 8.5 : 11;
      gain.gain.value = index === 0 ? 1 : index === 1 ? 0.62 : 0.28;
      voiceGain.connect(filter);
      noiseGain.connect(filter);
      filter.connect(gain);
      gain.connect(mix);
      formantNodes.push(filter, gain);
    }
    mix.gain.setValueAtTime(0.0001, now);
    mix.gain.linearRampToValueAtTime(volume, now + 0.16);
    mix.gain.setValueAtTime(volume * 0.82, now + duration * 0.55);
    mix.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    mix.connect(source.input);
    mix.connect(this.reverbBus);
    voice.start(now);
    vibrato.start(now);
    noise.start(now);
    voice.stop(now + duration + 0.02);
    vibrato.stop(now + duration + 0.02);
    noise.stop(now + duration + 0.02);
    voice.onended = () => {
      voice.disconnect();
      vibrato.disconnect();
      vibratoGain.disconnect();
      voiceGain.disconnect();
      noise.disconnect();
      noiseFilter.disconnect();
      noiseGain.disconnect();
      mix.disconnect();
      for (const node of formantNodes) node.disconnect();
    };
  }
}
