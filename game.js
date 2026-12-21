/* 第一人稱 DDA 射線投射、手機操作與遊戲流程 */
import {
  EXIT_TILE,
  GAME_CONFIG,
  MACHINE_TILES,
  MAP_COLUMNS,
  MAP_ROWS,
  TILE_MAP,
  WATER_TILES,
  WALL_POSTERS
} from "./config.js";
import {
  canGuardSeePlayer,
  castRay,
  createGuard,
  createPlayer,
  createRayHit,
  hasLineOfSight,
  reportNoise,
  updateGuard,
  updatePlayer
} from "./entities.js";
import { AudioEngine } from "./audio.js";

const shell = document.querySelector(".game-shell");
const canvas = document.querySelector("#game-canvas");
const context = canvas.getContext("2d", { alpha: false });
const startScreen = document.querySelector("#start-screen");
const endScreen = document.querySelector("#end-screen");
const pauseScreen = document.querySelector("#pause-screen");
const escapeScreen = document.querySelector("#escape-screen");
const startButton = document.querySelector("#start-button");
const restartButton = document.querySelector("#restart-button");
const resumeButton = document.querySelector("#resume-button");
const pauseButton = document.querySelector("#pause-button");
const muteButton = document.querySelector("#mute-button");
const fullscreenButton = document.querySelector("#fullscreen-button");
const skipEscapeButton = document.querySelector("#skip-escape-button");
const skipCaughtButton = document.querySelector("#skip-caught-button");
const escapeCaption = document.querySelector("#escape-caption");
const objectiveHud = document.querySelector("#objective-hud");
const guideHud = document.querySelector("#guide-hud");
const guideArrow = document.querySelector("#guide-arrow");
const guideText = document.querySelector("#guide-text");
const scarePrompt = document.querySelector("#scare-prompt");
const timecode = document.querySelector("#timecode");
const endResults = document.querySelector("#end-results");
const openingRecord = document.querySelector("#opening-record");
const joystickBase = document.querySelector("#joystick-base");
const joystickStick = document.querySelector("#joystick-stick");
const crouchButton = document.querySelector("#crouch-button");
const scareToggle = document.querySelector("#reduced-scares");
const whisper = document.querySelector("#whisper");
const staminaFill = document.querySelector("#stamina-fill");
const staminaMeter = document.querySelector(".stamina-meter");
const dangerFx = document.querySelector("#fx-danger");
const noiseBars = Array.from(document.querySelectorAll(".noise-meter i"));
const noiseMeter = document.querySelector(".noise-meter");
const posterPrompt = document.querySelector("#poster-prompt");
const posterReadButton = document.querySelector("#poster-read-button");
const posterPanel = document.querySelector("#poster-panel");
const posterTitle = document.querySelector("#poster-title");
const posterText = document.querySelector("#poster-text");
const posterCloseButton = document.querySelector("#poster-close-button");
const pauseRestartButton = document.querySelector("#pause-restart-button");
const rotateHint = document.querySelector("#rotate-hint");
const rotateHintDismiss = document.querySelector("#rotate-hint-dismiss");
const installHint = document.querySelector("#install-hint");
const playFullscreenHint = document.querySelector("#play-fullscreen-hint");
const shareStoryButton = document.querySelector("#share-story-button");
const shareLinkButton = document.querySelector("#share-link-button");
const shareStatus = document.querySelector("#share-status");
const audio = new AudioEngine();
const exitPosition = { x: EXIT_TILE.x + 0.5, y: EXIT_TILE.y + 0.5 };
function findWalkableApproach(tile) {
  const candidates = [
    { x: tile.x + 0.5, y: tile.y - 0.5 },
    { x: tile.x + 0.5, y: tile.y + 1.5 },
    { x: tile.x - 0.5, y: tile.y + 0.5 },
    { x: tile.x + 1.5, y: tile.y + 0.5 }
  ];
  return candidates.find((point) => {
    const tileX = Math.floor(point.x);
    const tileY = Math.floor(point.y);
    const nearbyTile = TILE_MAP[tileY]?.[tileX];
    return nearbyTile === "." || nearbyTile === "W";
  });
}
const exitApproach = findWalkableApproach(EXIT_TILE) || exitPosition;
const machineApproach = findWalkableApproach(MACHINE_TILES[0]) || {
  x: MACHINE_TILES[0].x + 0.5,
  y: MACHINE_TILES[0].y + 0.5
};
const doorPositions = [];
for (let mapY = 0; mapY < MAP_ROWS; mapY += 1) {
  for (let mapX = 0; mapX < MAP_COLUMNS; mapX += 1) {
    if (TILE_MAP[mapY][mapX] === "D") doorPositions.push({ x: mapX + 0.5, y: mapY + 0.5 });
  }
}

/* 以樣式類別重設搖桿位置，避免嚴格 CSP 下寫入行內樣式 */
function resetJoystickVisual() {
  joystickStick.classList.remove(
    "stick-north", "stick-south", "stick-east", "stick-west",
    "stick-north-west", "stick-north-east", "stick-south-west", "stick-south-east"
  );
  joystickBase.classList.remove("sprinting");
}
const pointerRoles = new Map();
const keys = new Set();
let RAY_STEP = 4;
let FLOOR_STEP = 4;
const DEFAULT_VIEW_WIDTH = 390;

let player = createPlayer();
let guard = createGuard();
let running = false;
let paused = false;
let resetting = false;
let muted = false;
let elapsed = 0;
let finalElapsed = 0;
let visualTime = 0;
let lastFrame = 0;
let averageFrameTime = 1 / 60;
let resolutionTimer = 0;
let noiseCooldown = 0;
let footstepTimer = 0;
let positionAudioTimer = 0;
let whisperTimer = 0;
let breathCooldown = 0;
let coldFlashTimer = 0;
let darkAfterFlashTimer = 0;
let coldFlashCooldown = 7;
let spotScareCooldown = 0;
let spotFlashTimer = 0;
let spotShakeTimer = 0;
let hitStopTimer = 0;
let caughtSequenceTimer = -1;
let escapeSequenceTimer = -1;
let escapeFinished = false;
let reducedScaresEnabled = false;
let alarmCount = 0;
let seenCount = 0;
let falseScareCooldown = 0;
let playerSeenLastFrame = false;
let phantom = null;
let phantomTimer = 0;
let phantomCooldown = 19;
let phantomLookTimer = 0;
let tension = 0;
let tensionQuietTimer = 0;
let tensionQuietWaiting = false;
let tensionReleaseCooldown = 0;
let recentNoiseTimer = 0;
let tensionLastYaw = player.yaw;
let echoFootstepTimer = -1;
let echoFootstepPosition = null;
let echoFootstepCooldown = 0;
let powerCutTimer = 0;
let powerCutCooldown = 31;
let spotEncounterTriggered = false;
let frameAmbientScale = 1;
let joystickPointer = null;
let lookPointer = null;
let crouchPointer = null;
let joystickInput = { x: 0, y: 0 };
let lookLastX = 0;
let crouchKeyHeld = false;
let renderWidth = 0;
let renderHeight = 0;
let pixelRatio = 1;
let viewportWidth = 0;
let viewportHeight = 0;
let projection = 1;
let renderCanvas;
let renderContext;
let zBuffer = new Float32Array(1);
let frameImage;
let framePixels = new Uint32Array(1);
let guardGlowPoint = null;
let guardSprites = {};
let rearFaceSprites = {};
let guardRadioPoint = null;
let lightGrid = new Float32Array(1);
let lightGridWidth = 1;
let lightGridHeight = 1;
let textures = {};
let renderScale = GAME_CONFIG.renderScaleStart;
let flashlightDirty = true;
let lastLightX = NaN;
let lastLightY = NaN;
let lastLightYaw = NaN;
let frameFlashAmount = 0;
let frameSignFlicker = 0.34;
let recentTurnSamples = [];
let recentTurnAccum = 0;
let recentTurnSign = 0;
let recentTurnYaw = player.yaw;
let rearFaceCooldown = randomBetween(GAME_CONFIG.rearFaceInitialCooldownMin, GAME_CONFIG.rearFaceInitialCooldownMax);
let rearFaceArmed = false;
let rearFaceArmTimer = 0;
let rearFace = null;
let jumpscare = null;
let jumpscareCooldown = 14;
let doorwayScareArmed = false;
const queuedStory = [];
let schoolBellCooldown = GAME_CONFIG.schoolBellCooldown;
let exitDoorHintCooldown = 9;
let exitDoorHintSpoken = false;
let lastShareRun = null;
let lastGuideKey = "";
let lookBackArmed = false;
let lookBackTimer = 0;
let lookBackCooldown = 14;
let farthestSouth = 7.5;
let guideHintCooldown = 18;
let reachedCourtyard = false;
let reachedSouthWing = false;
let reachedExitHall = false;
let posterTextures = new Map();
let posterByFace = new Map();
let currentPoster = null;
let posterAimTimer = 0;
let lastDismissedPosterId = null;
let posterReadIds = new Set();
let posterAudioCooldown = 0;
let southernBellPlayed = false;
let mapBellPlayed = false;
let resizeTimeout = 0;
let immersiveFallback = false;
let playFullscreenHintTimer = 0;
let phoneFullscreenWatch = 0;
let grainTile = null;
let needsRedraw = true;
let lastHudBars = -1;
let lastHudNoiseActive = null;
let lastHudStaminaLevel = -1;
let lastHudStaminaLow = null;
let lastHudStaminaVisible = null;
let lastHudCrouching = null;
let lastHudTimecode = "";
let lastDangerKey = "";
let frameGuardSeesPlayer = false;
const fogLut = new Float32Array(32 * 64 + 1);
const exitGlowLut = new Float32Array(32 * 64 + 1);
const renderRay = createRayHit();
const lightRay = createRayHit();
const tensionRay = createRayHit();
const surfaceLight = {
  baseLight: 0,
  warm: 0,
  cold: 0,
  flash: 0,
  exitGlow: 0,
  signFlicker: 0
};

/* 在指定範圍內產生一次隨機時間，避免事件節奏固定 */
function randomBetween(minimum, maximum) {
  return minimum + Math.random() * (maximum - minimum);
}

/* 以能力檢查包住震動 API，靜音、暫停與不支援時不觸發 */
function safeVibrate(pattern) {
  if (paused || muted || typeof navigator.vibrate !== "function") return;
  try { navigator.vibrate(pattern); } catch (error) {
    console.warn("裝置震動不可用：", error);
  }
}

for (let index = 0; index < fogLut.length; index += 1) {
  const distance = index / 64;
  fogLut[index] = GAME_CONFIG.fogStrength * Math.exp(-distance * GAME_CONFIG.fogFalloff);
  exitGlowLut[index] = 0.09 * Math.exp(-distance * 1.15);
}

/* 將 RGBA 色彩封裝成像素字，供 ImageData 快速寫入 */
function packColor(red, green, blue, alpha = 255) {
  return ((alpha << 24) | (blue << 16) | (green << 8) | red) >>> 0;
}

/* 讓較低刺激選項同時尊重系統的減少動態效果偏好 */
function reducedScaresActive() {
  return reducedScaresEnabled;
}

/* 以固定種子產生材質細節，避免每一影格重新隨機跳動 */
function createRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

/* 預先產生 128 像素顆粒磁磚，縮放時只重複鋪上覆蓋層 */
function createGrainTile() {
  if (grainTile) return grainTile;
  grainTile = document.createElement("canvas");
  grainTile.width = 128;
  grainTile.height = 128;
  const grainContext = grainTile.getContext("2d");
  const image = grainContext.createImageData(128, 128);
  const random = createRandom(8173);
  for (let index = 0; index < image.data.length; index += 4) {
    const level = Math.floor(random() * 256);
    image.data[index] = level;
    image.data[index + 1] = level;
    image.data[index + 2] = level;
    image.data[index + 3] = 24;
  }
  grainContext.putImageData(image, 0, 0);
  return grainTile;
}

/* 以重複磁磚鋪滿顆粒覆蓋層，避免每次縮放重建全螢幕雜訊 */
function createGrainOverlay() {
  const grainCanvas = document.querySelector(".fx-grain");
  const width = Math.max(1, Math.floor(window.innerWidth * Math.min(window.devicePixelRatio || 1, 1)));
  const height = Math.max(1, Math.floor(window.innerHeight * Math.min(window.devicePixelRatio || 1, 1)));
  grainCanvas.width = width;
  grainCanvas.height = height;
  const grainContext = grainCanvas.getContext("2d");
  const tile = createGrainTile();
  for (let y = 0; y < height; y += 128) {
    for (let x = 0; x < width; x += 128) {
      grainContext.drawImage(tile, x, y);
    }
  }
}

/* 建立離屏材質並保留像素資料供地板與天花板取樣 */
function makeTexture(width, height, paint) {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  const surfaceContext = surface.getContext("2d");
  paint(surfaceContext, width, height);
  return {
    canvas: surface,
    width,
    height,
    wrapX: (width & (width - 1)) === 0 ? width - 1 : 0,
    wrapY: (height & (height - 1)) === 0 ? height - 1 : 0,
    pixels: new Uint32Array(surfaceContext.getImageData(0, 0, width, height).data.buffer)
  };
}

/* 程序化繪製暗色磨石子地坪，包含拼縫與細碎石粒 */
function makeFloorTexture() {
  return makeTexture(256, 256, (texture, width, height) => {
    const random = createRandom(1977);
    texture.fillStyle = "#393a36";
    texture.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 32) {
      for (let x = 0; x < width; x += 32) {
        texture.fillStyle = (x / 32 + y / 32) % 2 ? "#3d3d38" : "#353833";
        texture.fillRect(x + 1, y + 1, 30, 30);
      }
    }
    for (let index = 0; index < 620; index += 1) {
      const shade = Math.floor(72 + random() * 76);
      texture.fillStyle = `rgba(${shade},${shade},${shade - 5},${0.12 + random() * 0.3})`;
      texture.beginPath();
      texture.ellipse(random() * width, random() * height, 0.5 + random() * 2.2, 0.5 + random() * 1.4, random() * 3, 0, Math.PI * 2);
      texture.fill();
    }
    texture.strokeStyle = "#171b18";
    texture.lineWidth = 2;
    for (let line = 0; line <= width; line += 32) {
      texture.beginPath();
      texture.moveTo(line, 0);
      texture.lineTo(line, height);
      texture.moveTo(0, line);
      texture.lineTo(width, line);
      texture.stroke();
    }
    texture.strokeStyle = "#77786d44";
    texture.lineWidth = 1;
    texture.strokeRect(2, 2, 28, 28);
  });
}

/* 程序化繪製上層灰泥、下層墨綠牆裙與牆面髒污 */
function makeWallTexture() {
  return makeTexture(256, 256, (texture, width, height) => {
    const random = createRandom(2317);
    texture.scale(2, 2);
    texture.fillStyle = "#555650";
    texture.fillRect(0, 0, 128, 128);
    for (let index = 0; index < 900; index += 1) {
      const shade = Math.floor(80 + random() * 42);
      texture.fillStyle = `rgba(${shade},${shade},${shade - 4},${random() * 0.14})`;
      texture.fillRect(random() * 128, random() * 92, 0.5 + random() * 2, 0.5 + random() * 2.5);
    }
    texture.fillStyle = "#28352f";
    texture.fillRect(0, 94, 128, 34);
    texture.fillStyle = "#141c18";
    texture.fillRect(0, 92, 128, 2.5);
    texture.fillStyle = "#677064";
    texture.fillRect(0, 94, 128, 1);
    texture.strokeStyle = "#111713";
    texture.lineWidth = 2;
    texture.beginPath();
    texture.moveTo(0, 117);
    texture.lineTo(128, 117);
    texture.stroke();
    texture.fillStyle = "#737469";
    texture.fillRect(13, 34, 43, 1.5);
    texture.fillStyle = "#343933";
    texture.fillRect(15, 36, 39, 10);
    texture.fillStyle = "#202721";
    for (let bar = 0; bar < 5; bar += 1) texture.fillRect(17 + bar * 7, 37, 1.5, 8);
  });
}

/* 繪製暗色天花板磁磚與偶爾閃爍的日光燈管 */
function makeCeilingTexture() {
  return makeTexture(256, 256, (texture, width, height) => {
    texture.scale(2, 2);
    texture.fillStyle = "#171a17";
    texture.fillRect(0, 0, 128, 128);
    texture.strokeStyle = "#080b09";
    texture.lineWidth = 1.5;
    for (let line = 0; line <= 128; line += 16) {
      texture.beginPath();
      texture.moveTo(line, 0);
      texture.lineTo(line, 128);
      texture.moveTo(0, line);
      texture.lineTo(128, line);
      texture.stroke();
    }
    texture.fillStyle = "#33362f";
    texture.fillRect(49, 17, 26, 5);
    texture.fillStyle = "#a9b5b0";
    texture.fillRect(52, 18, 20, 2);
    texture.fillStyle = "#45514b";
    texture.fillRect(52, 17, 20, 1);
  });
}

/* 繪製粗糙混凝土方柱，讓射線深度自然遮蔽後方角色 */
function makePillarTexture() {
  return makeTexture(256, 256, (texture, width, height) => {
    const random = createRandom(418);
    texture.scale(2, 2);
    texture.fillStyle = "#62645c";
    texture.fillRect(0, 0, 128, 128);
    texture.fillStyle = "#77786f";
    texture.fillRect(8, 0, 10, 128);
    texture.fillStyle = "#3e453f";
    texture.fillRect(111, 0, 11, 128);
    texture.fillStyle = "#4b5049";
    texture.fillRect(20, 0, 88, 128);
    for (let index = 0; index < 700; index += 1) {
      const shade = Math.floor(75 + random() * 90);
      texture.fillStyle = `rgba(${shade},${shade},${shade - 5},${random() * 0.18})`;
      texture.fillRect(random() * 128, random() * 128, 0.5 + random() * 1.5, 1 + random() * 2.5);
    }
    texture.fillStyle = "#242a25";
    texture.fillRect(0, 0, 128, 3.5);
    texture.fillRect(0, 124, 128, 4);
  });
}

/* 繪製木門、氣窗與安全門燈箱的實體牆面材質 */
function makeDoorTexture(exitDoor = false) {
  return makeTexture(256, 256, (texture, width, height) => {
    texture.scale(2, 2);
    texture.fillStyle = "#555650";
    texture.fillRect(0, 0, 128, 128);
    texture.fillStyle = "#151a16";
    texture.fillRect(7.5, 15, 113, 113);
    texture.fillStyle = exitDoor ? "#33463b" : "#493b2d";
    texture.fillRect(10.5, 18, 107, 110);
    texture.fillStyle = exitDoor ? "#586b5b" : "#6b5035";
    texture.fillRect(12.5, 20, 2, 105);
    texture.strokeStyle = exitDoor ? "#202b25" : "#30251d";
    texture.lineWidth = 1.5;
    texture.strokeRect(17, 31, 60, 37.5);
    texture.strokeRect(17, 74, 60, 34);
    texture.fillStyle = "#9c8b68";
    texture.fillRect(53, 73, 2.5, 2.5);
    texture.fillStyle = "#252922";
    texture.fillRect(0, 14.5, 128, 2);
    if (exitDoor) {
      texture.fillStyle = "#1e4b35";
      texture.fillRect(29, 7, 70, 22);
      texture.fillStyle = "#52e081";
      texture.fillRect(31, 8.5, 66, 18);
      texture.fillStyle = "#10261a";
      texture.font = "bold 11px monospace";
      texture.textAlign = "center";
      texture.fillText("EXIT", 64, 22);
    } else {
      texture.fillStyle = "#292f2b";
      texture.fillRect(15.5, 4, 97, 7);
      texture.fillStyle = "#858a7d";
      for (let bar = 0; bar < 7; bar += 1) texture.fillRect(18 + bar * 13, 5, 2, 5);
    }
  });
}

/* 繪製嵌入灰泥牆的舊氣窗與金屬窗格 */
function makeWindowTexture() {
  return makeTexture(256, 256, (texture, width, height) => {
    const random = createRandom(901);
    texture.scale(2, 2);
    texture.fillStyle = "#555650";
    texture.fillRect(0, 0, 128, 128);
    for (let index = 0; index < 280; index += 1) {
      const shade = Math.floor(78 + random() * 38);
      texture.fillStyle = `rgba(${shade},${shade},${shade - 4},${random() * 0.12})`;
      texture.fillRect(random() * 128, random() * 92, 1, 2);
    }
    texture.fillStyle = "#171d19";
    texture.fillRect(12.5, 41, 103, 32);
    texture.fillStyle = "#849086";
    texture.fillRect(15, 43.5, 98, 25.5);
    texture.fillStyle = "#26352f";
    texture.fillRect(17, 45.5, 94, 21.5);
    texture.fillStyle = "#91a89b";
    texture.globalAlpha = 0.32;
    texture.fillRect(18, 46.5, 36, 19.5);
    texture.globalAlpha = 1;
    texture.fillStyle = "#111713";
    for (let bar = 0; bar < 6; bar += 1) texture.fillRect(17, 47.5 + bar * 3.5, 94, 1);
    texture.fillRect(62, 46, 1.5, 21.5);
    texture.fillStyle = "#85867a";
    texture.fillRect(11, 72.5, 106, 2.5);
    texture.fillStyle = "#2a302c";
    texture.fillRect(0, 94, 128, 34);
    texture.fillStyle = "#151b17";
    texture.fillRect(0, 92, 128, 2.5);
    texture.fillStyle = "#59645a";
    texture.fillRect(0, 94, 128, 1);
  });
}

/* 預先產生所有離屏材質，正式射線繪製只負責取樣 */
function createTextures() {
  textures = {
    floor: makeFloorTexture(),
    wall: makeWallTexture(),
    ceiling: makeCeilingTexture(),
    pillar: makePillarTexture(),
    door: makeDoorTexture(false),
    exit: makeDoorTexture(true),
    window: makeWindowTexture()
  };
}

/* 啟動時預繪紙張、膠帶與公告文字，射線每幀只取樣快取像素 */
function createPosterTextures() {
  posterTextures = new Map();
  posterByFace = new Map();
  WALL_POSTERS.forEach((poster, index) => {
    const texture = makeTexture(256, 256, (drawing) => {
      const random = createRandom(7100 + index * 97);
      drawing.fillStyle = "#b8b39e";
      drawing.fillRect(48, 34, 160, 190);
      drawing.fillStyle = "#d0cbb5";
      drawing.fillRect(54, 40, 148, 178);
      drawing.fillStyle = "#a9a38e";
      drawing.fillRect(62, 48, 132, 162);
      drawing.fillStyle = "#c8c2ad";
      drawing.fillRect(66, 52, 124, 154);
      for (let mark = 0; mark < 430; mark += 1) {
        const x = 56 + random() * 144;
        const y = 42 + random() * 174;
        drawing.fillStyle = `rgba(46,45,38,${random() * 0.09})`;
        drawing.fillRect(x, y, 1 + random() * 5, 1);
      }
      drawing.fillStyle = "#d6d0bb9c";
      drawing.fillRect(52, 34, 35, 12);
      drawing.fillRect(169, 34, 35, 12);
      drawing.fillStyle = "#796f5d";
      drawing.fillRect(54, 40, 8, 2);
      drawing.fillRect(194, 214, 8, 2);
      drawing.strokeStyle = "#887f6a66";
      drawing.lineWidth = 1;
      drawing.beginPath();
      drawing.moveTo(72, 52);
      drawing.lineTo(185, 203);
      drawing.moveTo(189, 53);
      drawing.lineTo(73, 203);
      drawing.stroke();
      drawing.textAlign = "center";
      drawing.fillStyle = "#574e43";
      drawing.font = "bold 12px sans-serif";
      drawing.fillText(poster.title, 128, 79, 116);
      drawing.fillStyle = "#736a58";
      drawing.fillRect(75, 88, 106, 1);
      drawing.textAlign = "left";
      drawing.font = "9px sans-serif";
      drawing.fillStyle = "#5f5a4d";
      const words = Array.from(poster.text);
      let line = "";
      let lineY = 108;
      for (const character of words) {
        if (line.length >= 17) {
          drawing.fillText(line, 72, lineY);
          lineY += 15;
          line = "";
        }
        line += character;
      }
      if (line) drawing.fillText(line, 72, lineY);
      drawing.strokeStyle = "#9b443a";
      drawing.lineWidth = 2;
      drawing.beginPath();
      drawing.arc(165, 181, 17, -0.5, 5.2);
      drawing.stroke();
      drawing.font = "bold 7px sans-serif";
      drawing.textAlign = "center";
      drawing.fillStyle = "#8c4238";
      drawing.fillText(index === 3 || index === 6 ? "南側" : "校務處", 165, 184);
    });
    posterTextures.set(poster.id, texture);
    posterByFace.set(`${poster.tileX},${poster.tileY},${poster.side}`, poster);
  });
}

/* 從射線方向取得實際撞擊牆面，避免貼圖出現在錯誤牆側 */
function posterFaceForRay(ray, rayAngle) {
  if (!ray.hit) return null;
  const side = ray.side === 0
    ? Math.cos(rayAngle) > 0 ? "west" : "east"
    : Math.sin(rayAngle) > 0 ? "north" : "south";
  return posterByFace.get(`${ray.mapX},${ray.mapY},${side}`) || null;
}

/* 以牆面 UV 貼上海報快取，並沿用該牆的霧化與手電筒照度 */
function samplePosterPixel(poster, wallU, wallV, light) {
  const left = 0.2;
  const right = 0.8;
  const top = 0.13;
  const bottom = 0.86;
  if (wallU < left || wallU > right || wallV < top || wallV > bottom) return null;
  const texture = posterTextures.get(poster.id);
  if (!texture) return null;
  const horizontalU = poster.side === "east" || poster.side === "north"
    ? 1 - wallU
    : wallU;
  const x = Math.floor((horizontalU - left) / (right - left) * texture.width);
  const y = Math.floor((wallV - top) / (bottom - top) * texture.height);
  return shadePixel(sampleTexture(texture, x, y), light);
}

/* 依桌面參考圖繪製梨形黃身、奶油肚、綠眼與深色手脚的奶龍教官 */
function createGuardFrame(view, step, moving) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const drawing = canvas.getContext("2d");
  const back = view === "back";
  const side = view === "side";
  const swing = moving ? (step ? 1 : -1) : 0;
  const bounce = moving ? (step ? -6 : 4) : 0;
  const bellyJiggle = moving ? swing * 5 : 0;
  const bodyX = side ? 132 : 128;

  drawing.fillStyle = "rgba(0,0,0,.28)";
  drawing.beginPath();
  drawing.ellipse(bodyX, 492, side ? 70 : 84, 13, 0, 0, Math.PI * 2);
  drawing.fill();

  const skin = drawing.createLinearGradient(bodyX - 70, 70, bodyX + 80, 470);
  skin.addColorStop(0, "#ffe27a");
  skin.addColorStop(0.35, "#f0c84a");
  skin.addColorStop(0.72, "#e0b033");
  skin.addColorStop(1, "#b7841c");
  const limb = "#efc44a";
  const hand = "#6d675c";
  const foot = "#5f584c";

  drawing.fillStyle = foot;
  drawing.beginPath();
  drawing.ellipse(bodyX - (side ? 8 : 36) - swing * 6, 468, side ? 28 : 26, 16, side ? -0.2 : -0.08, 0, Math.PI * 2);
  drawing.ellipse(bodyX + (side ? 34 : 36) + swing * 6, 470, side ? 30 : 26, 16, side ? 0.15 : 0.08, 0, Math.PI * 2);
  drawing.fill();
  drawing.fillStyle = limb;
  drawing.beginPath();
  drawing.ellipse(bodyX - (side ? 6 : 34) - swing * 6, 438 + bounce * 0.2, 18, 32, 0.05, 0, Math.PI * 2);
  drawing.ellipse(bodyX + (side ? 30 : 34) + swing * 6, 440 + bounce * 0.2, 18, 32, -0.04, 0, Math.PI * 2);
  drawing.fill();

  if (side || back) {
    drawing.fillStyle = "#e6b83a";
    drawing.beginPath();
    drawing.moveTo(bodyX - (side ? 62 : 16), 318 + bounce);
    drawing.quadraticCurveTo(bodyX - (side ? 98 : 42), 352 + bounce, bodyX - (side ? 78 : 10), 392 + bounce);
    drawing.quadraticCurveTo(bodyX - (side ? 52 : -6), 356 + bounce, bodyX - (side ? 40 : 8), 322 + bounce);
    drawing.closePath();
    drawing.fill();
  }

  drawing.fillStyle = skin;
  drawing.beginPath();
  if (side) {
    drawing.moveTo(bodyX - 18, 92 + bounce);
    drawing.bezierCurveTo(bodyX + 28, 78 + bounce, bodyX + 62, 118 + bounce, bodyX + 58, 168 + bounce);
    drawing.bezierCurveTo(bodyX + 78, 230 + bounce, bodyX + 86, 310 + bounce, bodyX + 70, 372 + bounce);
    drawing.bezierCurveTo(bodyX + 52, 430 + bounce, bodyX + 8, 452 + bounce, bodyX - 28, 430 + bounce);
    drawing.bezierCurveTo(bodyX - 78, 400 + bounce, bodyX - 92, 320 + bounce, bodyX - 78, 250 + bounce);
    drawing.bezierCurveTo(bodyX - 70, 180 + bounce, bodyX - 52, 118 + bounce, bodyX - 18, 92 + bounce);
  } else {
    drawing.moveTo(bodyX, 78 + bounce);
    drawing.bezierCurveTo(bodyX + 46, 78 + bounce, bodyX + 70, 112 + bounce, bodyX + 68, 158 + bounce);
    drawing.bezierCurveTo(bodyX + 96, 214 + bounce, bodyX + 104, 300 + bounce, bodyX + 88, 368 + bounce);
    drawing.bezierCurveTo(bodyX + 70, 430 + bounce, bodyX + 28, 456 + bounce, bodyX, 458 + bounce);
    drawing.bezierCurveTo(bodyX - 28, 456 + bounce, bodyX - 70, 430 + bounce, bodyX - 88, 368 + bounce);
    drawing.bezierCurveTo(bodyX - 104, 300 + bounce, bodyX - 96, 214 + bounce, bodyX - 68, 158 + bounce);
    drawing.bezierCurveTo(bodyX - 70, 112 + bounce, bodyX - 46, 78 + bounce, bodyX, 78 + bounce);
  }
  drawing.closePath();
  drawing.fill();

  if (!back) {
    const belly = drawing.createRadialGradient(
      bodyX + (side ? 18 : 0) - 8,
      318 + bounce + bellyJiggle,
      10,
      bodyX + (side ? 16 : 0),
      332 + bounce + bellyJiggle,
      78
    );
    belly.addColorStop(0, "#f8efc8");
    belly.addColorStop(0.62, "#f0e2a8");
    belly.addColorStop(1, "rgba(232,196,90,0)");
    drawing.fillStyle = belly;
    drawing.beginPath();
    drawing.ellipse(
      bodyX + (side ? 18 : 0),
      332 + bounce + bellyJiggle,
      side ? 48 : 62,
      78,
      0,
      0,
      Math.PI * 2
    );
    drawing.fill();
  }

  const armSwing = swing * 8;
  drawing.fillStyle = limb;
  drawing.beginPath();
  if (side) {
    drawing.ellipse(bodyX + 8, 292 + bounce + armSwing, 18, 52, 0.9, 0, Math.PI * 2);
    drawing.ellipse(bodyX + 46, 318 + bounce - armSwing, 16, 40, -0.35, 0, Math.PI * 2);
  } else {
    drawing.ellipse(bodyX - 62, 286 + bounce + armSwing, 18, 54, 0.72, 0, Math.PI * 2);
    drawing.ellipse(bodyX + 62, 286 + bounce - armSwing, 18, 54, -0.72, 0, Math.PI * 2);
  }
  drawing.fill();
  drawing.fillStyle = hand;
  drawing.beginPath();
  if (side) {
    drawing.ellipse(bodyX + 28, 338 + bounce + armSwing, 14, 12, 0.2, 0, Math.PI * 2);
    drawing.ellipse(bodyX + 58, 348 + bounce - armSwing, 13, 11, -0.15, 0, Math.PI * 2);
  } else {
    drawing.ellipse(bodyX - 48, 332 + bounce + armSwing, 15, 12, 0.25, 0, Math.PI * 2);
    drawing.ellipse(bodyX + 48, 332 + bounce - armSwing, 15, 12, -0.25, 0, Math.PI * 2);
  }
  drawing.fill();

  if (!back) {
    drawing.fillStyle = "#2a261c";
    drawing.fillRect(bodyX + (side ? 8 : 22), 248 + bounce, 26, 18);
    drawing.fillStyle = "#c44538";
    drawing.fillRect(bodyX + (side ? 26 : 40), 253 + bounce, 5, 5);
    drawing.fillStyle = "rgba(201,56,45,.28)";
    drawing.beginPath();
    drawing.arc(bodyX + (side ? 28.5 : 42.5), 255.5 + bounce, 8, 0, Math.PI * 2);
    drawing.fill();
  }

  if (!back) {
    const eyeY = 148 + bounce;
    const eyes = side
      ? [[bodyX + 18, 0.92]]
      : [[bodyX - 26, 1], [bodyX + 28, 1]];
    for (const [eyeX, scale] of eyes) {
      drawing.fillStyle = "#f7f3d4";
      drawing.beginPath();
      drawing.ellipse(eyeX, eyeY, 20 * scale, 23 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "#d7ef9a";
      drawing.beginPath();
      drawing.ellipse(eyeX, eyeY + 1, 15 * scale, 17 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      const iris = drawing.createRadialGradient(eyeX - 2, eyeY - 2, 1, eyeX, eyeY, 13 * scale);
      iris.addColorStop(0, "#8fd15a");
      iris.addColorStop(0.55, "#3f9a32");
      iris.addColorStop(1, "#1d5a1c");
      drawing.fillStyle = iris;
      drawing.beginPath();
      drawing.ellipse(eyeX, eyeY + 1, 12 * scale, 14 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "#10140c";
      drawing.beginPath();
      drawing.ellipse(eyeX + 1, eyeY + 2, 5.4 * scale, 6.6 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "rgba(255,255,245,.92)";
      drawing.beginPath();
      drawing.ellipse(eyeX - 4 * scale, eyeY - 5 * scale, 3.4 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
    }
    drawing.fillStyle = "#c9a24a";
    drawing.beginPath();
    drawing.ellipse(bodyX + (side ? 28 : 0), 176 + bounce, side ? 7 : 9, 5, 0, 0, Math.PI * 2);
    drawing.fill();
    drawing.fillStyle = "#5a4630";
    drawing.beginPath();
    drawing.ellipse(bodyX + (side ? 26 : -3), 176 + bounce, 1.6, 1.3, 0, 0, Math.PI * 2);
    drawing.ellipse(bodyX + (side ? 31 : 4), 176 + bounce, 1.6, 1.3, 0, 0, Math.PI * 2);
    drawing.fill();
    drawing.strokeStyle = "rgba(120,78,24,.55)";
    drawing.lineWidth = 2.4;
    drawing.beginPath();
    drawing.moveTo(bodyX + (side ? 16 : -12), 190 + bounce);
    drawing.quadraticCurveTo(bodyX + (side ? 28 : 0), 198 + bounce, bodyX + (side ? 38 : 12), 190 + bounce);
    drawing.stroke();
  }

  const flashlightX = bodyX + (side ? 58 : 78) - armSwing;
  const flashlightY = 300 + bounce - armSwing;
  drawing.fillStyle = "#1a1712";
  drawing.fillRect(flashlightX, flashlightY, 34, 12);
  drawing.strokeStyle = "#d8d0a8";
  drawing.lineWidth = 2;
  drawing.beginPath();
  drawing.ellipse(flashlightX + 34, flashlightY + 6, 5, 7, 0, 0, Math.PI * 2);
  drawing.stroke();

  for (let index = 0; index < 220; index += 1) {
    const x = (index * 73) % 256;
    const y = (index * 137) % 512;
    drawing.fillStyle = index % 3 ? "rgba(255,236,170,.025)" : "rgba(0,0,0,.05)";
    drawing.fillRect(x, y, 1, 1);
  }

  const lamp = back
    ? { x: flashlightX + 32, y: flashlightY + 6, visible: false, intensity: 0.08 }
    : { x: Math.min(250, flashlightX + 34), y: flashlightY + 6, visible: true, intensity: 1 };
  const radio = back
    ? { x: bodyX - 28, y: 250 + bounce }
    : { x: bodyX + (side ? 28 : 42), y: 255 + bounce };
  return {
    canvas,
    width: canvas.width,
    height: canvas.height,
    pixels: new Uint32Array(drawing.getImageData(0, 0, canvas.width, canvas.height).data.buffer),
    lamp,
    radio
  };
}

/* 預先產生正面、側面與背面步態影格，遊戲中只挑選快取像素 */
function createGuardSprites() {
  return {
    frontIdle: createGuardFrame("front", 0, false),
    frontStepA: createGuardFrame("front", 0, true),
    frontStepB: createGuardFrame("front", 1, true),
    sideStepA: createGuardFrame("side", 0, true),
    sideStepB: createGuardFrame("side", 1, true),
    sideIdle: createGuardFrame("side", 0, false),
    backStepA: createGuardFrame("back", 0, true),
    backStepB: createGuardFrame("back", 1, true),
    backIdle: createGuardFrame("back", 0, false)
  };
}

/* 合成近距離驚嚇用的蒼白臉孔，補上五官、牙齒與皮膚層次 */
function createRearFaceSprites() {
  const createFace = (instructor) => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const drawing = canvas.getContext("2d");
    drawing.translate(256, 262);
    drawing.rotate(instructor ? -0.02 : 0.04);

    const neck = drawing.createLinearGradient(-8, 120, 10, 236);
    neck.addColorStop(0, "#9a9386");
    neck.addColorStop(0.5, "#4a463e");
    neck.addColorStop(1, "#10110f");
    drawing.fillStyle = neck;
    drawing.beginPath();
    drawing.moveTo(-38, 132);
    drawing.quadraticCurveTo(-34, 186, -54, 232);
    drawing.lineTo(62, 232);
    drawing.quadraticCurveTo(40, 184, 44, 130);
    drawing.closePath();
    drawing.fill();

    drawing.fillStyle = instructor ? "#171c18" : "#241f1b";
    drawing.beginPath();
    drawing.moveTo(-86, 172);
    drawing.quadraticCurveTo(-8, 206, 92, 174);
    drawing.lineTo(124, 240);
    drawing.lineTo(-122, 240);
    drawing.closePath();
    drawing.fill();

    const skull = drawing.createRadialGradient(-22, -86, 16, 6, -4, 214);
    skull.addColorStop(0, instructor ? "#c8c2b4" : "#d0cabb");
    skull.addColorStop(0.28, instructor ? "#8d8a7c" : "#979384");
    skull.addColorStop(0.62, "#454840");
    skull.addColorStop(1, "#0c0e0c");
    drawing.fillStyle = skull;
    drawing.beginPath();
    drawing.moveTo(-108, -70);
    drawing.bezierCurveTo(-118, -156, -58, -206, 6, -202);
    drawing.bezierCurveTo(78, -206, 126, -148, 120, -58);
    drawing.bezierCurveTo(124, 16, 112, 82, 74, 128);
    drawing.bezierCurveTo(40, 166, -22, 174, -64, 140);
    drawing.bezierCurveTo(-108, 102, -122, 10, -108, -70);
    drawing.fill();

    const browShade = drawing.createLinearGradient(0, -92, 0, -18);
    browShade.addColorStop(0, "rgba(18,16,14,.08)");
    browShade.addColorStop(1, "rgba(18,16,14,.42)");
    drawing.fillStyle = browShade;
    drawing.beginPath();
    drawing.ellipse(0, -48, 96, 42, 0, 0, Math.PI * 2);
    drawing.fill();

    drawing.fillStyle = "rgba(48,32,28,.26)";
    drawing.beginPath();
    drawing.ellipse(-58, 42, 24, 40, -0.28, 0, Math.PI * 2);
    drawing.ellipse(62, 46, 22, 38, 0.26, 0, Math.PI * 2);
    drawing.fill();

    if (!instructor) {
      drawing.fillStyle = "#1a1613";
      drawing.beginPath();
      drawing.moveTo(-122, -36);
      drawing.bezierCurveTo(-140, -160, -74, -218, 4, -214);
      drawing.bezierCurveTo(88, -218, 138, -150, 126, -30);
      drawing.quadraticCurveTo(92, -78, 24, -86);
      drawing.quadraticCurveTo(-46, -80, -122, -36);
      drawing.fill();
      drawing.fillStyle = "#241e1a";
      drawing.beginPath();
      drawing.moveTo(-110, -78);
      drawing.quadraticCurveTo(-36, -122, 42, -108);
      drawing.quadraticCurveTo(6, -84, -34, -74);
      drawing.quadraticCurveTo(-82, -68, -110, -78);
      drawing.fill();
      drawing.strokeStyle = "rgba(36,30,26,.55)";
      drawing.lineWidth = 1.6;
      for (let strand = 0; strand < 14; strand += 1) {
        const startX = -88 + strand * 13;
        drawing.beginPath();
        drawing.moveTo(startX, -168);
        drawing.quadraticCurveTo(startX - 10, -132, startX + ((strand % 3) - 1) * 7, -100);
        drawing.stroke();
      }
      drawing.fillStyle = "#12100e";
      drawing.beginPath();
      drawing.moveTo(-114, -54);
      drawing.quadraticCurveTo(-140, 22, -106, 108);
      drawing.quadraticCurveTo(-88, 20, -102, -44);
      drawing.fill();
      drawing.beginPath();
      drawing.moveTo(116, -46);
      drawing.quadraticCurveTo(142, 28, 104, 114);
      drawing.quadraticCurveTo(90, 24, 106, -38);
      drawing.fill();
    } else {
      drawing.fillStyle = "#2c2822";
      drawing.beginPath();
      drawing.ellipse(-104, -86, 16, 30, -0.35, 0, Math.PI * 2);
      drawing.ellipse(110, -80, 15, 28, 0.32, 0, Math.PI * 2);
      drawing.fill();
      const hat = drawing.createLinearGradient(0, -232, 0, -112);
      hat.addColorStop(0, "#3f4740");
      hat.addColorStop(0.45, "#1a201b");
      hat.addColorStop(1, "#090b09");
      drawing.fillStyle = hat;
      drawing.beginPath();
      drawing.moveTo(-128, -112);
      drawing.bezierCurveTo(-120, -206, -64, -230, 4, -226);
      drawing.bezierCurveTo(76, -228, 132, -190, 136, -110);
      drawing.quadraticCurveTo(6, -142, -128, -112);
      drawing.fill();
      drawing.fillStyle = "#0b0e0c";
      drawing.beginPath();
      drawing.ellipse(4, -108, 148, 18, 0.015, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "rgba(8,10,8,.45)";
      drawing.beginPath();
      drawing.ellipse(2, -86, 118, 28, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "#b9a45c";
      drawing.beginPath();
      drawing.arc(2, -172, 9, 0, Math.PI * 2);
      drawing.fill();
    }

    drawing.strokeStyle = instructor ? "rgba(42,36,30,.78)" : "rgba(34,28,24,.7)";
    drawing.lineWidth = instructor ? 5.5 : 4.2;
    drawing.lineCap = "round";
    drawing.beginPath();
    drawing.moveTo(-88, -52);
    drawing.quadraticCurveTo(-56, instructor ? -70 : -64, -24, -50);
    drawing.moveTo(26, -46);
    drawing.quadraticCurveTo(60, instructor ? -66 : -60, 92, -42);
    drawing.stroke();

    const drawEye = (x, y, scale, tilt) => {
      drawing.save();
      drawing.translate(x, y);
      drawing.rotate(tilt);
      const socket = drawing.createRadialGradient(0, 2, 3, 0, 4, 42 * scale);
      socket.addColorStop(0, "rgba(4,3,3,.96)");
      socket.addColorStop(0.62, "rgba(12,10,9,.7)");
      socket.addColorStop(1, "rgba(12,10,9,0)");
      drawing.fillStyle = socket;
      drawing.beginPath();
      drawing.ellipse(0, 3, 40 * scale, 26 * scale, 0, 0, Math.PI * 2);
      drawing.fill();

      drawing.fillStyle = "#d5cfc2";
      drawing.beginPath();
      drawing.ellipse(0, 1, 16 * scale, 8 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.strokeStyle = "rgba(118,42,38,.42)";
      drawing.lineWidth = 0.9;
      drawing.beginPath();
      drawing.moveTo(-14 * scale, 2);
      drawing.lineTo(-4 * scale, 0);
      drawing.moveTo(6 * scale, -1);
      drawing.lineTo(15 * scale, 2);
      drawing.stroke();

      const iris = drawing.createRadialGradient(-1 * scale, 0, 1, 0, 1, 8 * scale);
      iris.addColorStop(0, "#141512");
      iris.addColorStop(0.5, instructor ? "#3f4a3c" : "#4a4338");
      iris.addColorStop(1, "#0a0b09");
      drawing.fillStyle = iris;
      drawing.beginPath();
      drawing.ellipse(0.6 * scale, 1, 7.4 * scale, 8.2 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "#050605";
      drawing.beginPath();
      drawing.ellipse(0.8 * scale, 1.2, 3.1 * scale, 3.8 * scale, 0, 0, Math.PI * 2);
      drawing.fill();
      drawing.fillStyle = "rgba(236,238,230,.8)";
      drawing.beginPath();
      drawing.ellipse(-2.2 * scale, -2.2 * scale, 1.6 * scale, 1.9 * scale, 0, 0, Math.PI * 2);
      drawing.fill();

      drawing.fillStyle = "rgba(28,24,20,.88)";
      drawing.beginPath();
      drawing.moveTo(-22 * scale, -1);
      drawing.quadraticCurveTo(0, -14 * scale, 22 * scale, 0);
      drawing.quadraticCurveTo(0, -4 * scale, -22 * scale, -1);
      drawing.fill();
      drawing.fillStyle = "rgba(36,30,26,.55)";
      drawing.beginPath();
      drawing.moveTo(-20 * scale, 6);
      drawing.quadraticCurveTo(0, 13 * scale, 20 * scale, 6);
      drawing.quadraticCurveTo(0, 8 * scale, -20 * scale, 6);
      drawing.fill();
      drawing.restore();
    };
    drawEye(-48, -24, instructor ? 1.02 : 1, -0.06);
    drawEye(50, -20, instructor ? 0.97 : 0.95, 0.08);

    const nose = drawing.createLinearGradient(-6, -4, 14, 58);
    nose.addColorStop(0, "rgba(214,206,192,.28)");
    nose.addColorStop(0.55, "rgba(138,128,116,.16)");
    nose.addColorStop(1, "rgba(16,14,12,.5)");
    drawing.fillStyle = nose;
    drawing.beginPath();
    drawing.moveTo(-6, -2);
    drawing.bezierCurveTo(-12, 24, -20, 46, -12, 58);
    drawing.quadraticCurveTo(2, 66, 14, 56);
    drawing.bezierCurveTo(8, 38, 10, 16, 6, -2);
    drawing.closePath();
    drawing.fill();
    drawing.fillStyle = "rgba(10,8,8,.7)";
    drawing.beginPath();
    drawing.ellipse(-6, 54, 4.6, 2.6, -0.25, 0, Math.PI * 2);
    drawing.ellipse(8, 54, 4.2, 2.4, 0.22, 0, Math.PI * 2);
    drawing.fill();

    drawing.fillStyle = "#120808";
    drawing.beginPath();
    drawing.moveTo(-52, 86);
    drawing.quadraticCurveTo(-2, 70, 54, 88);
    drawing.quadraticCurveTo(46, 150, 2, 164);
    drawing.quadraticCurveTo(-42, 150, -52, 86);
    drawing.fill();
    drawing.fillStyle = "#5c1e1e";
    drawing.beginPath();
    drawing.ellipse(1, 132, 18, 12, 0.03, 0, Math.PI * 2);
    drawing.fill();

    const upperTeeth = [
      [-40, 11, 13], [-27, 10, 15], [-15, 11, 14], [-2, 10, 16],
      [10, 11, 13], [23, 10, 12], [35, 9, 11]
    ];
    drawing.fillStyle = "#cfc4b2";
    for (const [tx, tw, th] of upperTeeth) {
      drawing.beginPath();
      drawing.moveTo(tx, 86);
      drawing.lineTo(tx + tw, 86);
      drawing.lineTo(tx + tw - 1, 86 + th);
      drawing.lineTo(tx + 1, 86 + th - 1);
      drawing.closePath();
      drawing.fill();
    }
    drawing.fillStyle = "#b9ae9c";
    for (const [tx, tw] of [[-30, 9], [-18, 10], [-6, 9], [7, 10], [19, 8]]) {
      drawing.fillRect(tx, 128, tw, 8);
    }

    drawing.fillStyle = instructor ? "#7a5850" : "#8a645c";
    drawing.beginPath();
    drawing.moveTo(-54, 86);
    drawing.quadraticCurveTo(-4, 68, 56, 88);
    drawing.quadraticCurveTo(8, 80, -54, 86);
    drawing.fill();
    drawing.beginPath();
    drawing.moveTo(-40, 148);
    drawing.quadraticCurveTo(2, 166, 44, 148);
    drawing.quadraticCurveTo(2, 156, -40, 148);
    drawing.fill();

    drawing.strokeStyle = "rgba(62,50,44,.3)";
    drawing.lineWidth = 1.6;
    drawing.beginPath();
    drawing.moveTo(-72, 30);
    drawing.quadraticCurveTo(-66, 64, -54, 90);
    drawing.moveTo(76, 34);
    drawing.quadraticCurveTo(70, 68, 58, 94);
    drawing.stroke();

    if (instructor) {
      drawing.strokeStyle = "rgba(78,66,56,.38)";
      drawing.lineWidth = 1.3;
      drawing.beginPath();
      drawing.moveTo(-64, -6);
      drawing.quadraticCurveTo(-38, 4, -16, -2);
      drawing.moveTo(18, 0);
      drawing.quadraticCurveTo(44, 8, 68, 2);
      drawing.moveTo(-20, 76);
      drawing.quadraticCurveTo(2, 82, 24, 76);
      drawing.stroke();
    }

    const underlight = drawing.createRadialGradient(0, 40, 20, 0, 10, 190);
    underlight.addColorStop(0, "rgba(210,198,180,.08)");
    underlight.addColorStop(1, "rgba(0,0,0,.28)");
    drawing.fillStyle = underlight;
    drawing.fillRect(-180, -220, 360, 430);

    const edge = drawing.createRadialGradient(0, -10, 118, 0, 0, 268);
    edge.addColorStop(0, "rgba(0,0,0,0)");
    edge.addColorStop(0.68, "rgba(0,0,0,.18)");
    edge.addColorStop(1, "rgba(0,0,0,.92)");
    drawing.fillStyle = edge;
    drawing.fillRect(-256, -262, 512, 512);
    for (let index = 0; index < 2400; index += 1) {
      const x = ((index * 131) % 512) - 256;
      const y = ((index * 197) % 512) - 262;
      drawing.fillStyle = index % 5 ? "rgba(226,220,208,.028)" : "rgba(0,0,0,.08)";
      drawing.fillRect(x, y, 1.3, 1.3);
    }
    return canvas;
  };
  return { student: createFace(false), instructor: createFace(true) };
}

/* 依裝置尺寸配置離屏射線畫布與主畫布像素密度 */
function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  viewportWidth = bounds.width;
  viewportHeight = bounds.height;
  canvas.width = Math.round(viewportWidth * pixelRatio);
  canvas.height = Math.round(viewportHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  createGrainOverlay();
  resizeRenderBuffer();
  needsRedraw = true;
}

/* 等瀏覽器完成方向與可視區更新後再調整畫布尺寸 */
function scheduleResizeCanvas() {
  window.clearTimeout(resizeTimeout);
  resizeTimeout = window.setTimeout(() => {
    window.requestAnimationFrame(resizeCanvas);
  }, 90);
}

/* 獨立調整射線緩衝區，動態解析度變化不重設顯示畫布 */
function resizeRenderBuffer() {
  if (viewportWidth <= 0 || viewportHeight <= 0) return;
  const deviceLimit = 1100 / Math.max(viewportWidth, viewportHeight, 1);
  const effectiveScale = Math.min(renderScale, deviceLimit);
  renderWidth = Math.max(120, Math.round(viewportWidth * effectiveScale));
  renderHeight = Math.max(200, Math.round(viewportHeight * effectiveScale));
  if (!renderCanvas) {
    renderCanvas = document.createElement("canvas");
    renderContext = renderCanvas.getContext("2d", { alpha: false });
  }
  if (renderCanvas.width !== renderWidth || renderCanvas.height !== renderHeight) {
    renderCanvas.width = renderWidth;
    renderCanvas.height = renderHeight;
  }
  renderContext.imageSmoothingEnabled = false;
  frameImage = renderContext.createImageData(renderWidth, renderHeight);
  framePixels = new Uint32Array(frameImage.data.buffer);
  zBuffer = new Float32Array(renderWidth);
  if (lightGrid.length <= 1) {
    lightGridWidth = MAP_COLUMNS * GAME_CONFIG.lightGridResolution;
    lightGridHeight = MAP_ROWS * GAME_CONFIG.lightGridResolution;
    lightGrid = new Float32Array(lightGridWidth * lightGridHeight);
  }
  flashlightDirty = true;
}

/* 讀取環繞材質 UV 座標的單一 RGBA 像素 */
function sampleTexture(texture, x, y) {
  const rawX = Math.floor(x);
  const rawY = Math.floor(y);
  const px = texture.wrapX ? rawX & texture.wrapX : ((rawX % texture.width) + texture.width) % texture.width;
  const py = texture.wrapY ? rawY & texture.wrapY : ((rawY % texture.height) + texture.height) % texture.height;
  return texture.pixels[py * texture.width + px];
}

/* 以教官位置發射少量 DDA 光束，快取每格可見的手電筒照度 */
function buildFlashlightGrid() {
  const yawDelta = Math.abs(Math.atan2(
    Math.sin(guard.yaw - lastLightYaw),
    Math.cos(guard.yaw - lastLightYaw)
  ));
  if (!flashlightDirty && Math.hypot(guard.x - lastLightX, guard.y - lastLightY) < 0.24 &&
      yawDelta < 0.14) return;
  lightGrid.fill(0);
  const resolution = GAME_CONFIG.lightGridResolution;
  const alertLevel = Math.max(0, guard.alertLevel || 0);
  const beamAngle = Math.min(
    Math.min(GAME_CONFIG.flashlightAngle, GAME_CONFIG.guardVisionAngle) + alertLevel * 0.07,
    Math.PI * 0.48
  );
  const beamRange = GAME_CONFIG.flashlightRange + alertLevel * 0.25;
  const halfAngle = beamAngle / 2;
  const rayCount = 40;

  const illuminate = (worldX, worldY, intensity) => {
    const gridX = Math.floor(worldX * resolution);
    const gridY = Math.floor(worldY * resolution);
    const stamp = (x, y, falloff) => {
      if (x < 0 || y < 0 || x >= lightGridWidth || y >= lightGridHeight) return;
      const index = y * lightGridWidth + x;
      lightGrid[index] = Math.max(lightGrid[index], intensity * falloff);
    };
    stamp(gridX, gridY, 1);
    stamp(gridX - 1, gridY, 0.62);
    stamp(gridX + 1, gridY, 0.62);
    stamp(gridX, gridY - 1, 0.62);
    stamp(gridX, gridY + 1, 0.62);
  };

  for (let rayIndex = 0; rayIndex < rayCount; rayIndex += 1) {
    const fraction = rayIndex / Math.max(1, rayCount - 1);
    const angle = guard.yaw - halfAngle + fraction * beamAngle;
    const ray = castRay(guard, angle, beamRange, lightRay);
    const endDistance = ray.hit ? ray.distance : beamRange;
    for (let distance = 0.12; distance <= endDistance; distance += 0.28) {
      const falloff = Math.max(0, 1 - distance / beamRange);
      const intensity = falloff * falloff * 0.94;
      illuminate(guard.x + Math.cos(angle) * distance, guard.y + Math.sin(angle) * distance, intensity);
    }
    if (ray.hit) illuminate(ray.hitX, ray.hitY, Math.max(0.34, 1 - endDistance / beamRange));
  }
  lastLightX = guard.x;
  lastLightY = guard.y;
  lastLightYaw = guard.yaw;
  flashlightDirty = false;
}

/* 以雙線性插值平滑查詢快取光格，避免光束邊緣呈現方塊 */
function sampleFlashlight(worldX, worldY) {
  const resolution = GAME_CONFIG.lightGridResolution;
  const gridX = Math.max(0, Math.min(lightGridWidth - 1, worldX * resolution - 0.5));
  const gridY = Math.max(0, Math.min(lightGridHeight - 1, worldY * resolution - 0.5));
  const x0 = Math.floor(gridX);
  const y0 = Math.floor(gridY);
  const x1 = Math.min(lightGridWidth - 1, x0 + 1);
  const y1 = Math.min(lightGridHeight - 1, y0 + 1);
  const xBlend = gridX - x0;
  const yBlend = gridY - y0;
  const top = lightGrid[y0 * lightGridWidth + x0] * (1 - xBlend) +
    lightGrid[y0 * lightGridWidth + x1] * xBlend;
  const bottom = lightGrid[y1 * lightGridWidth + x0] * (1 - xBlend) +
    lightGrid[y1 * lightGridWidth + x1] * xBlend;
  return top * (1 - yBlend) + bottom * yBlend;
}

/* 地板與天花板改用最近光格，減少每個掃描區塊的插值成本 */
function sampleFlashlightNearest(worldX, worldY) {
  const resolution = GAME_CONFIG.lightGridResolution;
  const gridX = Math.max(0, Math.min(lightGridWidth - 1, Math.floor(worldX * resolution)));
  const gridY = Math.max(0, Math.min(lightGridHeight - 1, Math.floor(worldY * resolution)));
  return lightGrid[gridY * lightGridWidth + gridX];
}

/* 一次計算表面照度，讓同一面牆的垂直像素共用 DDA 光照結果 */
function calculateSurfaceLight(distance, worldX, worldY, preciseLight = true) {
  const flashlight = preciseLight ? sampleFlashlight(worldX, worldY) : sampleFlashlightNearest(worldX, worldY);
  const fogIndex = Math.max(0, Math.min(fogLut.length - 1, Math.round(distance * 64)));
  const exitDistance = Math.abs(exitPosition.x - worldX) + Math.abs(exitPosition.y - worldY);
  const exitIndex = Math.max(0, Math.min(exitGlowLut.length - 1, Math.round(exitDistance * 64)));
  const playerDistanceApprox = Math.max(0, distance - 0.35);
  const nearVision = (GAME_CONFIG.ambientLight + fogLut[fogIndex] +
    GAME_CONFIG.nearVision * Math.max(0, 1 - playerDistanceApprox / GAME_CONFIG.nearVisionRange)) * frameAmbientScale;
  const exitGlow = exitGlowLut[exitIndex];
  const flash = frameFlashAmount;
  const previewBoost = running ? 1 : 1.35;
  const darkAfterFlash = darkAfterFlashTimer > 0 ? 0.42 : 1;
  surfaceLight.baseLight = Math.min(1, (nearVision + exitGlow) * darkAfterFlash * previewBoost + flash * 0.95);
  surfaceLight.warm = flashlight * 0.94 * previewBoost;
  surfaceLight.cold = flash * 0.82;
  surfaceLight.flash = flash;
  surfaceLight.exitGlow = exitGlow;
  surfaceLight.signFlicker = frameSignFlicker;
  return surfaceLight;
}

/* 將材質色彩轉成極暗環境、直射暖光與回音冷光的最終像素 */
function shadePixel(color, light, exitSign = false) {
  if (exitSign) {
    const signLight = Math.min(1, 0.3 * light.signFlicker +
      light.warm * 0.9 + light.flash * 0.85);
    return packColor(
      (32 * signLight + 0.5) | 0,
      (220 * signLight + 0.5) | 0,
      (90 * signLight + 0.5) | 0
    );
  }

  const red = color & 255;
  const green = (color >>> 8) & 255;
  const blue = (color >>> 16) & 255;
  const shadedRed = red * light.baseLight + light.warm * 140 + light.cold * 22;
  const shadedGreen = green * light.baseLight + light.warm * 103 + light.cold * 35 + light.exitGlow * 160;
  const shadedBlue = blue * light.baseLight + light.warm * 40 + light.cold * 52;
  return packColor(
    shadedRed > 255 ? 255 : (shadedRed + 0.5) | 0,
    shadedGreen > 255 ? 255 : (shadedGreen + 0.5) | 0,
    shadedBlue > 255 ? 255 : (shadedBlue + 0.5) | 0
  );
}

/* 將同一射線的地板或天花板像素塊寫入 ImageData 緩衝區 */
function writePixelBlock(screenX, screenY, color, rowLimit = renderHeight) {
  for (let offsetY = 0; offsetY < FLOOR_STEP && screenY + offsetY < rowLimit; offsetY += 1) {
    const row = (screenY + offsetY) * renderWidth;
    for (let offsetX = 0; offsetX < RAY_STEP && screenX + offsetX < renderWidth; offsetX += 1) {
      framePixels[row + screenX + offsetX] = color;
    }
  }
}

/* 以水平掃描線逐列步進地板與天花板世界座標 */
function drawFloorAndCeiling(horizon, focalLength) {
  const directionX = Math.cos(player.yaw);
  const directionY = Math.sin(player.yaw);
  const planeX = -directionY * Math.tan(player.fov / 2);
  const planeY = directionX * Math.tan(player.fov / 2);

  const drawRows = (startY, endY, direction, surface) => {
    for (let y = startY; direction > 0 ? y < endY : y >= endY; y += direction * FLOOR_STEP) {
      const verticalDistance = direction > 0 ? y - horizon : horizon - y;
      const height = surface === "floor"
        ? player.eyeHeight
        : GAME_CONFIG.ceilingHeight - player.eyeHeight;
      const distance = Math.min(32, height * focalLength / Math.max(1, verticalDistance));
      const startX = player.x + (directionX - planeX) * distance;
      const startYWorld = player.y + (directionY - planeY) * distance;
      const stepX = (planeX * 2 * distance) / renderWidth;
      const stepY = (planeY * 2 * distance) / renderWidth;
      let worldX = startX;
      let worldY = startYWorld;

      for (let x = 0; x < renderWidth; x += RAY_STEP) {
        const light = calculateSurfaceLight(
          distance + (surface === "ceiling" ? 1.4 : 0),
          worldX,
          worldY,
          false
        );
        const texture = surface === "floor" ? textures.floor : textures.ceiling;
        const color = shadePixel(
          sampleTexture(texture, worldX * texture.width, worldY * texture.height),
          light
        );
        writePixelBlock(
          x,
          y,
          color,
          surface === "ceiling" ? Math.floor(horizon) : renderHeight
        );
        worldX += stepX * RAY_STEP;
        worldY += stepY * RAY_STEP;
      }
    }
  };

  drawRows(Math.max(1, Math.floor(horizon) + 1), renderHeight, 1, "floor");
  drawRows(Math.min(renderHeight - 1, Math.floor(horizon) - 1), 0, -1, "ceiling");
}

/* 依磁磚類型選取灰泥牆、混凝土柱或實體門窗材質 */
function textureForTile(tile) {
  if (tile === "P") return textures.pillar;
  if (tile === "E") return textures.exit;
  if (tile === "D") return textures.door;
  if (tile === "V") return textures.window;
  return textures.wall;
}

/* 射線投射主體：畫出牆面切片並將深度寫入 Z-Buffer */
function drawRaycastScene() {
  const width = renderWidth;
  const height = renderHeight;
  const focalLength = width / (2 * Math.tan(player.fov / 2));
  projection = focalLength;
  const bob = player.moving ? Math.sin(player.bobPhase) * GAME_CONFIG.bobAmount * focalLength : 0;
  const horizon = height * 0.5 + bob;
  frameFlashAmount = coldFlashTimer > 0 ? (reducedScaresActive() ? 0.34 : 1) : 0;
  frameAmbientScale = powerCutTimer > 0 ? 0.48 : 1;
  frameSignFlicker = Math.sin(visualTime * 2.4) > 0.88 ? 0.95 : 0.34;
  buildFlashlightGrid();
  framePixels.fill(packColor(0, 0, 0));
  drawFloorAndCeiling(horizon, focalLength);

  for (let screenX = 0; screenX < width; screenX += RAY_STEP) {
    const cameraX = (2 * (screenX + RAY_STEP / 2)) / width - 1;
    const rayAngle = player.yaw + Math.atan(cameraX * Math.tan(player.fov / 2));
    const ray = castRay(player, rayAngle, 32, renderRay);
    const perpendicularDistance = Math.max(0.08, ray.distance * Math.cos(rayAngle - player.yaw));
    for (let offset = 0; offset < RAY_STEP && screenX + offset < width; offset += 1) {
      zBuffer[screenX + offset] = perpendicularDistance;
    }
    if (!ray.hit) continue;

    const top = horizon - (player.eyeHeight * focalLength) / perpendicularDistance;
    const bottom = horizon + ((GAME_CONFIG.wallHeight - player.eyeHeight) * focalLength) / perpendicularDistance;
    const texture = textureForTile(ray.tile);
    const textureX = Math.max(0, Math.min(texture.width - 1, Math.floor(ray.wallU * texture.width)));
    const wallLight = calculateSurfaceLight(perpendicularDistance, ray.hitX, ray.hitY);
    const poster = ray.tile === "#" ? posterFaceForRay(ray, rayAngle) : null;
    const firstY = Math.max(0, Math.floor(top));
    const lastY = Math.min(height - 1, Math.ceil(bottom));
    const wallSpan = Math.max(1, bottom - top);
    for (let screenY = firstY; screenY <= lastY; screenY += 1) {
      const textureV = (screenY + 0.5 - top) / wallSpan;
      const textureY = Math.max(0, Math.min(
        texture.height - 1,
        Math.floor(textureV * texture.height)
      ));
      const exitSign = ray.tile === "E" && textureY >= 14 && textureY <= 58 &&
        textureX >= 58 && textureX <= 198;
      const wallPixel = texture.pixels[textureY * texture.width + textureX];
      const posterPixel = poster ? samplePosterPixel(poster, ray.wallU, textureV, wallLight) : null;
      const pixel = posterPixel ?? shadePixel(wallPixel, wallLight, exitSign);
      const row = screenY * width;
      for (let offset = 0; offset < RAY_STEP && screenX + offset < width; offset += 1) {
        framePixels[row + screenX + offset] = pixel;
      }
    }
  }

  drawGuardSprite(horizon, focalLength);
  renderContext.putImageData(frameImage, 0, 0);
  drawCornerPhantom();
  drawGuardFlashlightPoint();
  drawGuardRadioLed();
  drawFlashlightGlare(horizon);
}

/* 依教官與玩家相對角度挑選多視角步態，並投影成深度裁切立繪 */
function drawGuardSprite(horizon, focalLength) {
  const dx = guard.x - player.x;
  const dy = guard.y - player.y;
  const distance = Math.hypot(dx, dy);
  let relativeAngle = Math.atan2(dy, dx) - player.yaw;
  relativeAngle = Math.atan2(Math.sin(relativeAngle), Math.cos(relativeAngle));
  guardGlowPoint = null;
  guardRadioPoint = null;
  if (distance < 0.2 || Math.abs(relativeAngle) > player.fov * 0.72) return;

  const perpendicularDistance = Math.max(0.18, distance * Math.cos(relativeAngle));
  const centerX = renderWidth / 2 + Math.tan(relativeAngle) * focalLength;
  const caughtProgress = caughtSequenceTimer >= 0
    ? 1 - caughtSequenceTimer / GAME_CONFIG.caughtSequenceDuration
    : 0;
  const zoom = caughtSequenceTimer >= 0 ? 1 + caughtProgress * 2.4 : 1;
  const baseHeight = (focalLength * 1.82) / perpendicularDistance;
  const spriteHeight = baseHeight * zoom;
  const spriteWidth = spriteHeight * 0.68;
  const bottom = horizon + player.eyeHeight * focalLength / perpendicularDistance;
  const chestAnchor = bottom - baseHeight * 0.54;
  const top = chestAnchor - spriteHeight * 0.5;
  const firstX = Math.max(0, Math.floor(centerX - spriteWidth / 2));
  const lastX = Math.min(renderWidth - 1, Math.ceil(centerX + spriteWidth / 2));
  const guardToPlayer = Math.atan2(player.y - guard.y, player.x - guard.x);
  const facingDifference = Math.atan2(
    Math.sin(guardToPlayer - guard.yaw),
    Math.cos(guardToPlayer - guard.yaw)
  );
  const view = Math.abs(facingDifference) > 2.28
    ? "back"
    : Math.abs(facingDifference) < 0.64 ? "front" : "side";
  const frameRate = guard.state === "ALERT" ? 6.8 : guard.state === "NEAR_MISS" ? 1.2 : 3.4;
  const phase = Math.floor(visualTime * frameRate) % 2;
  const frameName = view === "front"
    ? guard.moving ? `frontStep${phase ? "B" : "A"}` : "frontIdle"
    : view === "back"
      ? guard.moving ? `backStep${phase ? "B" : "A"}` : "backIdle"
      : guard.moving ? `sideStep${phase ? "B" : "A"}` : "sideIdle";
  const sprite = Object.hasOwn(guardSprites, frameName) ? guardSprites[frameName] : null;
  if (!sprite) return;
  const mirrored = view === "side" && facingDifference < 0;
  const inFlashlight = frameGuardSeesPlayer;
  const lightOnBody = sampleFlashlight(guard.x, guard.y);
  const flashBoost = coldFlashTimer > 0 ? (reducedScaresActive() ? 0.16 : 0.68) : 0;
  const previewVisibility = running ? 0 : 0.36;
  const visibility = Math.min(1,
    0.095 + lightOnBody * 0.72 + (inFlashlight ? 0.78 : 0) + flashBoost + previewVisibility);
  const brightness = Math.min(1,
    0.09 + lightOnBody * 0.65 + (inFlashlight ? 0.82 : 0) + flashBoost + previewVisibility);
  let visibleColumn = false;

  for (let x = firstX; x <= lastX; x += 1) {
    if (perpendicularDistance >= zBuffer[x]) continue;
    visibleColumn = true;
    const frameX = Math.max(0, Math.min(sprite.width - 1,
      Math.floor(((x - (centerX - spriteWidth / 2)) / spriteWidth) * sprite.width)));
    const sourceX = mirrored ? sprite.width - 1 - frameX : frameX;
    const firstY = Math.max(0, Math.floor(top));
    const lastY = Math.min(renderHeight - 1, Math.ceil(top + spriteHeight));
    for (let y = firstY; y <= lastY; y += 1) {
      const sourceY = Math.max(0, Math.min(
        sprite.height - 1,
        Math.floor(((y + 0.5 - top) / Math.max(1, spriteHeight)) * sprite.height)
      ));
      const source = sprite.pixels[sourceY * sprite.width + sourceX];
      const sourceAlpha = (source >>> 24) / 255;
      if (sourceAlpha <= 0) continue;
      const alpha = sourceAlpha * visibility;
      const sourceRed = (source & 255) * brightness;
      const sourceGreen = ((source >>> 8) & 255) * brightness;
      const sourceBlue = ((source >>> 16) & 255) * brightness;
      const index = y * renderWidth + x;
      const background = framePixels[index];
      const inverse = 1 - alpha;
      framePixels[index] = packColor(
        Math.round(sourceRed * alpha + (background & 255) * inverse),
        Math.round(sourceGreen * alpha + ((background >>> 8) & 255) * inverse),
        Math.round(sourceBlue * alpha + ((background >>> 16) & 255) * inverse)
      );
    }
  }
  if (!visibleColumn) return;

  const lampX = mirrored ? sprite.width - sprite.lamp.x : sprite.lamp.x;
  const lightX = centerX + (lampX / sprite.width - 0.5) * spriteWidth;
  const lightY = top + sprite.lamp.y / sprite.height * spriteHeight;
  const lightColumn = Math.max(0, Math.min(renderWidth - 1, Math.floor(lightX)));
  if (perpendicularDistance >= zBuffer[lightColumn]) return;
  guardGlowPoint = {
    x: lightX,
    y: lightY,
    radius: Math.max(5, spriteWidth * 0.14),
    intensity: visibility * sprite.lamp.intensity,
    visible: sprite.lamp.visible
  };
  const radioX = mirrored ? sprite.width - sprite.radio.x : sprite.radio.x;
  const radioScreenX = centerX + (radioX / sprite.width - 0.5) * spriteWidth;
  const radioScreenY = top + sprite.radio.y / sprite.height * spriteHeight;
  const radioColumn = Math.max(0, Math.min(renderWidth - 1, Math.floor(radioScreenX)));
  if (perpendicularDistance < zBuffer[radioColumn]) {
    guardRadioPoint = { x: radioScreenX, y: radioScreenY, intensity: visibility };
  }
}

/* 只在遮擋可見的教官手電筒位置繪製微弱暖色光點 */
function drawGuardFlashlightPoint() {
  if (!guardGlowPoint) return;
  const { x, y, radius, intensity, visible } = guardGlowPoint;
  if (!visible) return;
  const light = renderContext.createRadialGradient(x, y, 1, x, y, radius);
  light.addColorStop(0, `rgba(240,191,84,${0.42 * intensity})`);
  light.addColorStop(1, "rgba(240,191,84,0)");
  renderContext.save();
  renderContext.globalCompositeOperation = "screen";
  renderContext.fillStyle = light;
  renderContext.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  renderContext.restore();
}

/* 以教官胸前位置每隔數秒短暫閃爍對講機指示燈 */
function drawGuardRadioLed() {
  if (!guardRadioPoint || visualTime % 2.6 > 0.11) return;
  const { x, y, intensity } = guardRadioPoint;
  const radius = Math.max(2, 5 * intensity);
  const glow = renderContext.createRadialGradient(x, y, 0.2, x, y, radius);
  glow.addColorStop(0, `rgba(201,56,45,${0.72 * intensity})`);
  glow.addColorStop(1, "rgba(201,56,45,0)");
  renderContext.save();
  renderContext.globalCompositeOperation = "screen";
  renderContext.fillStyle = glow;
  renderContext.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  renderContext.restore();
}

/* 以逐欄深度遮擋繪出融入牆角、只露半身的遠方暗影 */
function drawCornerPhantom() {
  if (!phantom || phantomTimer <= 0) return;
  const dx = phantom.x - player.x;
  const dy = phantom.y - player.y;
  const distance = Math.hypot(dx, dy);
  let angle = Math.atan2(dy, dx) - player.yaw;
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (distance < 1 || Math.abs(angle) > player.fov * 0.5) return;
  const perpendicular = distance * Math.cos(angle);
  const centerX = renderWidth / 2 + Math.tan(angle) * projection;
  const height = projection * 1.65 / Math.max(0.1, perpendicular);
  const top = renderHeight * 0.5 - height * 0.48;
  const width = height * 0.2;
  const peekSide = phantom.side || -1;
  const headCenterX = centerX + peekSide * width * 0.27;
  const torsoCenterX = centerX - peekSide * width * 0.14;
  const firstX = Math.max(0, Math.floor(centerX - width * 0.55));
  const lastX = Math.min(renderWidth - 1, Math.ceil(centerX + width * 0.55));
  const visibleStrength = Math.min(0.84, 0.38 + Math.max(0, 0.8 - Math.abs(angle)) * 0.46);
  renderContext.save();
  renderContext.fillStyle = "#141814";
  renderContext.globalAlpha = visibleStrength;
  for (let x = firstX; x <= lastX; x += 1) {
    if (perpendicular >= zBuffer[x]) continue;
    const headOffset = (x - headCenterX) / Math.max(1, width * 0.21);
    if (Math.abs(headOffset) < 1) {
      const headCurve = Math.sqrt(1 - headOffset * headOffset);
      const headY = top + height * 0.17;
      const headHalfHeight = height * 0.095 * headCurve;
      renderContext.fillRect(x, headY - headHalfHeight, 1, headHalfHeight * 2);
    }

    const bodyOffset = (x - torsoCenterX) / Math.max(1, width * 0.52);
    const peekCut = peekSide < 0 ? x > centerX + width * 0.08 : x < centerX - width * 0.08;
    if (!peekCut && Math.abs(bodyOffset) < 1) {
      const shoulder = height * (0.23 + Math.abs(bodyOffset) * 0.06);
      const waist = height * 0.67;
      const halfWidth = Math.max(1, width * 0.18 * Math.sqrt(1 - bodyOffset * bodyOffset));
      renderContext.fillRect(x, top + shoulder, 1, waist - shoulder);
      if (halfWidth > 0) renderContext.fillRect(x, top + waist, 1, height * 0.16);
    }
  }
  renderContext.globalAlpha = visibleStrength * 0.42;
  renderContext.fillStyle = "#3b4039";
  const exposedEdge = centerX + peekSide * width * 0.47;
  const edgeColumn = Math.max(0, Math.min(renderWidth - 1, Math.floor(exposedEdge)));
  if (perpendicular < zBuffer[edgeColumn]) {
    renderContext.fillRect(edgeColumn, top + height * 0.27, 1, height * 0.28);
  }
  renderContext.restore();
}

/* 教官直視玩家時加入鎢絲黃光束與強烈的近距離眩光 */
function drawFlashlightGlare(horizon) {
  if (!frameGuardSeesPlayer) return;
  const distance = Math.hypot(guard.x - player.x, guard.y - player.y);
  let relativeAngle = Math.atan2(guard.y - player.y, guard.x - player.x) - player.yaw;
  relativeAngle = Math.atan2(Math.sin(relativeAngle), Math.cos(relativeAngle));
  if (Math.abs(relativeAngle) > player.fov * 0.82) return;
  const centerX = renderWidth / 2 + Math.tan(relativeAngle) * projection;
  renderContext.save();
  renderContext.globalAlpha = Math.max(0.18, 1 - distance / GAME_CONFIG.flashlightRange) *
    (reducedScaresActive() ? 0.48 : 1);
  renderContext.globalCompositeOperation = "screen";
  renderContext.beginPath();
  renderContext.moveTo(centerX - 2, horizon - 12);
  renderContext.lineTo(renderWidth * 0.08, renderHeight);
  renderContext.lineTo(renderWidth * 0.92, renderHeight);
  renderContext.lineTo(centerX + 2, horizon - 12);
  renderContext.closePath();
  const beam = renderContext.createLinearGradient(centerX, horizon, centerX, renderHeight);
  beam.addColorStop(0, "#f0bf548c");
  beam.addColorStop(0.45, "#f0bf542b");
  beam.addColorStop(1, "#f0bf5408");
  renderContext.fillStyle = beam;
  renderContext.fill();
  const glare = renderContext.createRadialGradient(centerX, horizon + 16, 4, centerX, horizon + 16, renderWidth * 0.5);
  glare.addColorStop(0, "#f0bf5460");
  glare.addColorStop(1, "#f0bf5400");
  renderContext.fillStyle = glare;
  renderContext.fillRect(0, 0, renderWidth, renderHeight);
  renderContext.restore();
}

/* 以純 Canvas 剪影描繪門外月色、操場與校門鐵柵 */
function drawOutdoorScene(progress) {
  const reveal = Math.max(0, Math.min(1, progress * 2.8));
  context.save();
  context.globalAlpha = reveal;
  const sky = context.createLinearGradient(0, 0, 0, viewportHeight);
  sky.addColorStop(0, "#07111c");
  sky.addColorStop(0.55, "#111b20");
  sky.addColorStop(1, "#10140f");
  context.fillStyle = sky;
  context.fillRect(0, 0, viewportWidth, viewportHeight);

  context.fillStyle = "#dce8e2";
  context.globalAlpha = reveal * 0.32;
  context.beginPath();
  context.arc(viewportWidth * 0.76, viewportHeight * 0.19, Math.min(34, viewportWidth * 0.08), 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = reveal;

  context.fillStyle = "#080d0c";
  context.beginPath();
  context.moveTo(0, viewportHeight * 0.56);
  context.lineTo(viewportWidth * 0.12, viewportHeight * 0.48);
  context.lineTo(viewportWidth * 0.27, viewportHeight * 0.54);
  context.lineTo(viewportWidth * 0.39, viewportHeight * 0.45);
  context.lineTo(viewportWidth * 0.62, viewportHeight * 0.52);
  context.lineTo(viewportWidth * 0.78, viewportHeight * 0.47);
  context.lineTo(viewportWidth, viewportHeight * 0.55);
  context.lineTo(viewportWidth, viewportHeight);
  context.lineTo(0, viewportHeight);
  context.closePath();
  context.fill();

  const horizon = viewportHeight * (0.62 + reveal * 0.04);
  context.strokeStyle = "#66736e";
  context.lineWidth = 1;
  for (let x = viewportWidth * 0.12; x < viewportWidth * 0.9; x += viewportWidth / 13) {
    context.beginPath();
    context.moveTo(x, horizon - viewportHeight * 0.19);
    context.lineTo(x, viewportHeight);
    context.stroke();
  }
  context.beginPath();
  context.moveTo(viewportWidth * 0.1, horizon - viewportHeight * 0.19);
  context.lineTo(viewportWidth * 0.9, horizon - viewportHeight * 0.19);
  context.moveTo(viewportWidth * 0.08, horizon - viewportHeight * 0.08);
  context.lineTo(viewportWidth * 0.92, horizon - viewportHeight * 0.08);
  context.stroke();

  const lampX = viewportWidth * 0.18;
  const lampGlow = context.createRadialGradient(
    lampX,
    horizon - viewportHeight * 0.26,
    2,
    lampX,
    horizon - viewportHeight * 0.26,
    viewportWidth * 0.25
  );
  lampGlow.addColorStop(0, "#e6bd7360");
  lampGlow.addColorStop(1, "#e6bd7300");
  context.fillStyle = lampGlow;
  context.fillRect(0, 0, viewportWidth, viewportHeight);
  context.restore();

  if (progress > 0.72) {
    context.fillStyle = `rgba(0,0,0,${Math.min(0.72, (progress - 0.72) * 2.8)})`;
    context.fillRect(0, 0, viewportWidth, viewportHeight);
  }
}

/* 將高解析度臉影以視角錨點甩入畫面，短暫停留後閃斷消失 */
function drawRearFaceOverlay() {
  if (!rearFace || !Object.hasOwn(rearFaceSprites, rearFace.kind)) return;
  const sprite = rearFaceSprites[rearFace.kind];
  const swingProgress = Math.min(1, rearFace.elapsed / rearFace.swingDuration);
  const faceWidth = Math.min(viewportWidth * 0.84, 430);
  const faceHeight = faceWidth;
  const angle = Math.atan2(
    Math.sin(rearFace.anchorYaw - player.yaw),
    Math.cos(rearFace.anchorYaw - player.yaw)
  );
  const angleOffset = Math.tan(angle) * viewportWidth * 0.68;
  const entryOffset = rearFace.turnSign * viewportWidth * 0.52 * (1 - swingProgress);
  const jitter = rearFace.phase === "hold" && rearFace.elapsed < rearFace.swingDuration + 0.12
    ? Math.sin(visualTime * 145) * (reducedScaresActive() ? 0.3 : 1.8)
    : 0;
  const centerX = viewportWidth * 0.5 + angleOffset + entryOffset + jitter;
  const top = viewportHeight * 0.18 + (player.crouching ? viewportHeight * 0.05 : 0);
  const alpha = rearFace.phase === "flash" ? 0 : reducedScaresActive() ? 0.78 : 1;
  context.save();
  context.globalAlpha = alpha;
  if (rearFace.phase === "hold" && !reducedScaresActive() && rearFace.elapsed < 0.42) {
    context.globalCompositeOperation = "screen";
    context.globalAlpha = 0.12;
    context.drawImage(
      sprite,
      centerX - faceWidth / 2 - 3,
      top,
      faceWidth,
      faceHeight
    );
    context.globalAlpha = 0.1;
    context.drawImage(
      sprite,
      centerX - faceWidth / 2 + 3,
      top,
      faceWidth,
      faceHeight
    );
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = alpha;
  }
  context.drawImage(
    sprite,
    centerX - faceWidth / 2,
    top,
    faceWidth,
    faceHeight
  );
  if (rearFace.phase === "flash") {
    context.globalAlpha = reducedScaresActive() ? 0.42 : 0.92;
    context.fillStyle = "#000";
    context.fillRect(0, 0, viewportWidth, viewportHeight);
  }
  context.restore();
}

/* 以貼臉放大、閃白與黑畫面收束一次真正的突襲 */
function drawJumpscareOverlay() {
  const scare = jumpscare || (caughtSequenceTimer >= 0
    ? { kind: "instructor", elapsed: 1 - caughtSequenceTimer / GAME_CONFIG.caughtSequenceDuration, duration: 1, caught: true }
    : null);
  if (!scare || !Object.hasOwn(rearFaceSprites, scare.kind)) return;
  const reduced = reducedScaresActive();
  const progress = scare.caught
    ? Math.min(1, scare.elapsed / 0.28)
    : Math.min(1, scare.elapsed / 0.12);
  const fade = scare.caught
    ? Math.max(0, 1 - Math.max(0, scare.elapsed - 0.55) / 0.35)
    : scare.elapsed > scare.duration - 0.16
      ? Math.max(0, (scare.duration - scare.elapsed) / 0.16)
      : 1;
  if (fade <= 0) return;
  const sprite = rearFaceSprites[scare.kind];
  const slam = 0.5 + progress * (reduced ? 0.42 : 0.92);
  const faceWidth = Math.min(viewportWidth, viewportHeight) * slam * (reduced ? 0.96 : 1.28);
  const faceHeight = faceWidth * 1.08;
  const jitter = reduced ? 0 : Math.sin(visualTime * 170) * (4 + progress * 7);
  const centerX = viewportWidth * 0.5 + jitter;
  const top = viewportHeight * (reduced ? 0.16 : 0.02) - progress * viewportHeight * 0.04;
  context.save();
  if (!reduced && progress > 0.35 && scare.elapsed < 0.22) {
    context.fillStyle = `rgba(255,244,230,${0.55 * fade})`;
    context.fillRect(0, 0, viewportWidth, viewportHeight);
  }
  context.globalAlpha = (reduced ? 0.72 : 1) * fade;
  context.drawImage(sprite, centerX - faceWidth / 2, top, faceWidth, faceHeight);
  if (!reduced) {
    context.globalCompositeOperation = "screen";
    context.globalAlpha = 0.16 * fade;
    context.drawImage(sprite, centerX - faceWidth / 2 - 6, top, faceWidth, faceHeight);
    context.drawImage(sprite, centerX - faceWidth / 2 + 6, top, faceWidth, faceHeight);
    context.globalCompositeOperation = "source-over";
  }
  if (!scare.caught && scare.elapsed > scare.duration - 0.1) {
    context.globalAlpha = reduced ? 0.45 : 0.94;
    context.fillStyle = "#000";
    context.fillRect(0, 0, viewportWidth, viewportHeight);
  }
  context.restore();
}

/* 將射線畫面放大至實際螢幕並套用蹲姿微弱鏡頭晃動 */
function renderFrame() {
  if (!renderContext || !textures.floor) return;
  frameGuardSeesPlayer = canGuardSeePlayer(guard, player);
  drawRaycastScene();
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.imageSmoothingEnabled = true;
  context.fillStyle = "#040504";
  context.fillRect(0, 0, viewportWidth, viewportHeight);
  if (escapeSequenceTimer >= 0) {
    context.drawImage(renderCanvas, 0, 0, viewportWidth, viewportHeight);
    drawOutdoorScene(1 - escapeSequenceTimer / GAME_CONFIG.escapeSequenceDuration);
    return;
  }

  const caughtProgress = caughtSequenceTimer >= 0
    ? 1 - caughtSequenceTimer / GAME_CONFIG.caughtSequenceDuration
    : 0;
  const shakeScale = reducedScaresActive() ? 0.22 : 1;
  const shake = caughtSequenceTimer >= 0
    ? (1 - caughtProgress) * 16 * shakeScale
    : jumpscare
      ? 14 * shakeScale
      : spotShakeTimer > 0
        ? (spotShakeTimer / 0.3) * 11 * shakeScale
        : 0;
  const unsettled = player.hidden || tension > 0.82;
  const breath = unsettled
    ? (Math.sin(visualTime * 2.3) + Math.sin(visualTime * 3.7 + 1.4) * 0.58) * 0.34
    : 0;
  const shakeX = Math.sin(elapsed * 91) * shake + breath;
  const shakeY = Math.cos(elapsed * 73) * shake * 0.65 + Math.sin(visualTime * 1.9) * Math.abs(breath);
  const nearMissZoom = guard.state === "NEAR_MISS"
    ? 1.022 + Math.sin(visualTime * 1.7) * 0.008
    : 1;
  const sourceWidth = renderWidth / nearMissZoom;
  const sourceHeight = renderHeight / nearMissZoom;
  context.drawImage(
    renderCanvas,
    (renderWidth - sourceWidth) / 2,
    (renderHeight - sourceHeight) / 2,
    sourceWidth,
    sourceHeight,
    shakeX,
    shakeY,
    viewportWidth,
    viewportHeight
  );
  if (caughtSequenceTimer >= 0 && caughtProgress < 0.18 && !reducedScaresActive()) {
    context.globalAlpha = 0.14;
    context.globalCompositeOperation = "screen";
    context.drawImage(renderCanvas, -3, 0, viewportWidth, viewportHeight);
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
  }

  if (spotFlashTimer > 0) {
    const alpha = (spotFlashTimer / (reducedScaresActive() ? 0.12 : 0.22)) *
      (reducedScaresActive() ? 0.14 : 0.38);
    context.fillStyle = `rgba(255,248,225,${alpha})`;
    context.fillRect(0, 0, viewportWidth, viewportHeight);
  }

  if (caughtSequenceTimer >= 0) {
    if (caughtProgress < 0.24) {
      const alpha = (1 - caughtProgress / 0.24) * (reducedScaresActive() ? 0.06 : 0.92);
      context.fillStyle = `rgba(255,250,231,${alpha})`;
      context.fillRect(0, 0, viewportWidth, viewportHeight);
    } else if (caughtProgress > 0.82) {
      const alpha = (caughtProgress - 0.82) / 0.18;
      context.fillStyle = `rgba(0,0,0,${alpha})`;
      context.fillRect(0, 0, viewportWidth, viewportHeight);
    }
  }

  drawRearFaceOverlay();
  drawJumpscareOverlay();
  const alertAmount = guard.state === "NEAR_MISS"
    ? 0.22 + Math.sin(visualTime * 1.9) * 0.04
    : guard.state === "ALERT"
    ? Math.min(1, 0.2 + guard.detection * 0.42)
    : guard.state === "SEARCH" ? 0.12 : 0;
  updateDangerFx(alertAmount);
}

/* 只在危險強度跨過門檻時更新覆蓋層，避免每幀重寫 class */
function updateDangerFx(alertAmount) {
  const dangerKey = alertAmount <= 0
    ? "off"
    : alertAmount <= 0.35
      ? "low"
      : alertAmount <= 0.7 ? "mid" : "high";
  if (dangerKey === lastDangerKey) return;
  lastDangerKey = dangerKey;
  dangerFx.classList.toggle("visible", dangerKey !== "off");
  dangerFx.classList.toggle("danger-low", dangerKey === "low");
  dangerFx.classList.toggle("danger-mid", dangerKey === "mid");
  dangerFx.classList.toggle("danger-high", dangerKey === "high");
}

/* 將搖桿觸控點換算成相對量，並限制到羅盤環的有效半徑 */
function updateJoystick(event) {
  const bounds = joystickBase.getBoundingClientRect();
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  const radius = bounds.width * 0.32;
  let x = event.clientX - centerX;
  let y = event.clientY - centerY;
  const length = Math.hypot(x, y);
  if (length > radius) {
    x = (x / length) * radius;
    y = (y / length) * radius;
  }
  joystickInput = { x: x / radius, y: y / radius };
  joystickBase.classList.toggle("sprinting", Math.hypot(joystickInput.x, joystickInput.y) >= 0.96);
  const horizontal = Math.abs(joystickInput.x) < 0.22 ? "center" : joystickInput.x < 0 ? "west" : "east";
  const vertical = Math.abs(joystickInput.y) < 0.22 ? "center" : joystickInput.y < 0 ? "north" : "south";
  for (const direction of ["north", "south", "east", "west", "north-west", "north-east", "south-west", "south-east"]) {
    joystickStick.classList.remove(`stick-${direction}`);
  }
  if (horizontal !== "center" || vertical !== "center") {
    joystickStick.classList.add(`stick-${horizontal === "center" ? vertical : vertical === "center" ? horizontal : `${vertical}-${horizontal}`}`);
  }
}

/* 短暫顯示無框字幕提示，所有計時由遊戲主迴圈統一管理 */
function showWhisper(message, duration = 2.2) {
  whisper.textContent = message;
  whisperTimer = duration;
  whisper.classList.add("visible");
  whisper.classList.remove("narrator");
}

/* 以固定上限的先進先出佇列保存劇情字幕，避免新事件覆蓋舊訊息 */
function queueNarration(key, text, delay = 0, bellVariant = null) {
  if (bellVariant) audio.playSchoolBell(bellVariant);
  if (queuedStory.length >= 3) return;
  queuedStory.push({ key, text, delay: Math.max(0, delay) });
}

/* 顯示劇情字幕並以短暫對講機雜訊提示訊息切入 */
function deliverNarration() {
  if (!queuedStory.length) return;
  const { key, text } = queuedStory.shift();
  showWhisper(text, key === "caught" ? 2 : 4.2);
  whisper.classList.add("narrator");
  audio.playWalkieTalkieBurst("story");
}

/* 計算玩家身後或肩側的地圖座標，供心理音效定位 */
function playerRearPosition(distance, lateral = 0) {
  const forwardX = Math.cos(player.yaw);
  const forwardY = Math.sin(player.yaw);
  return {
    x: player.x - forwardX * distance - forwardY * lateral,
    y: player.y - forwardY * distance + forwardX * lateral
  };
}

/* 只從玩家背後或側面的暗處挑選木門聲源 */
function chooseDistantDoor() {
  const candidates = doorPositions.filter((door) => {
    const dx = door.x - player.x;
    const dy = door.y - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 3 || distance > 9) return false;
    const angle = Math.atan2(dy, dx);
    const relative = Math.atan2(Math.sin(angle - player.yaw), Math.cos(angle - player.yaw));
    if (Math.abs(relative) < 0.62) return false;

    const guardDx = door.x - guard.x;
    const guardDy = door.y - guard.y;
    const guardDistance = Math.hypot(guardDx, guardDy);
    const guardAngle = Math.atan2(guardDy, guardDx) - guard.yaw;
    const guardDifference = Math.atan2(Math.sin(guardAngle), Math.cos(guardAngle));
    const guardLevel = Math.max(0, guard.alertLevel || 0);
    const inBeam = guardDistance <= GAME_CONFIG.flashlightRange + guardLevel * 0.25 &&
      Math.abs(guardDifference) <= (GAME_CONFIG.flashlightAngle + guardLevel * 0.07) / 2 &&
      hasLineOfSight(guard, door);
    return !inBeam;
  });
  if (!candidates.length) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/* 找出距離近、準星對準且視線未被遮擋的牆面線索 */
function findAimedPoster() {
  let closest = null;
  for (const poster of WALL_POSTERS) {
    const position = poster.side === "west"
      ? { x: poster.tileX - 0.035, y: poster.tileY + 0.5 }
      : poster.side === "east"
        ? { x: poster.tileX + 1.035, y: poster.tileY + 0.5 }
        : poster.side === "north"
          ? { x: poster.tileX + 0.5, y: poster.tileY - 0.035 }
          : { x: poster.tileX + 0.5, y: poster.tileY + 1.035 };
    const dx = position.x - player.x;
    const dy = position.y - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 2.35) continue;
    const relative = Math.atan2(
      Math.sin(Math.atan2(dy, dx) - player.yaw),
      Math.cos(Math.atan2(dy, dx) - player.yaw)
    );
    if (Math.abs(relative) > 0.19 || !hasLineOfSight(player, position)) continue;
    if (!closest || distance < closest.distance) closest = { poster, position, distance };
  }
  return closest;
}

/* 以非阻塞字幕顯示公告，移動離開或教官逼近時立即收起 */
function updatePosterInteraction(delta) {
  posterAudioCooldown = Math.max(0, posterAudioCooldown - delta);
  let target = findAimedPoster();
  if (currentPoster) {
    const distance = Math.hypot(player.x - currentPoster.position.x, player.y - currentPoster.position.y);
    const guardDistance = Math.hypot(player.x - guard.x, player.y - guard.y);
    if (!posterPanel.classList.contains("hidden") &&
        (distance > 2.8 || guardDistance < 5.2 ||
          !target || target.poster.id !== currentPoster.poster.id)) {
      closePoster();
      whisper.textContent = "";
      whisperTimer = 0;
      whisper.classList.remove("visible", "narrator");
      target = findAimedPoster();
    }
  }
  if (!target || target.poster.id !== lastDismissedPosterId) {
    lastDismissedPosterId = null;
  }
  if (posterPanel.classList.contains("hidden")) {
    currentPoster = target;
    posterAimTimer = target ? posterAimTimer + delta : 0;
    posterReadButton.classList.toggle("hidden", !target);
    posterPrompt.textContent = target ? "公告・靠近檢視（E）" : "";
    if (target && target.poster.id !== lastDismissedPosterId &&
        posterAimTimer >= 0.4) readPoster(target);
  }
}

/* 以純文字節點顯示海報內容，已讀數量只依唯一識別碼累計 */
function readPoster(target = currentPoster) {
  if (!target || !posterPanel.classList.contains("hidden")) return;
  currentPoster = target;
  lastDismissedPosterId = null;
  posterAimTimer = 0;
  posterTitle.textContent = target.poster.title;
  posterText.textContent = target.poster.text;
  posterPanel.classList.remove("hidden");
  shell.classList.add("reading-poster");
  posterReadButton.classList.add("hidden");
  posterPrompt.textContent = "";
  if (!posterReadIds.has(target.poster.id)) posterReadIds.add(target.poster.id);
  if (posterAudioCooldown <= 0) {
    audio.playPaperRustle();
    posterAudioCooldown = 1.25;
  }
  if (target.poster.id === "faded-map" && !mapBellPlayed) {
    mapBellPlayed = true;
    audio.playSchoolBell("warning", 0.35);
  }
}

/* 收起公告閱讀面板，仍保留遊戲畫面與操作 */
function closePoster() {
  if (currentPoster) lastDismissedPosterId = currentPoster.poster.id;
  posterPanel.classList.add("hidden");
  shell.classList.remove("reading-poster");
  posterAimTimer = 0;
  currentPoster = null;
  posterPrompt.textContent = "";
  posterReadButton.classList.add("hidden");
}

/* 抵達南棟後門即可逃脫，不存在任何收集或解鎖條件 */
function tryExit() {
  const distance = Math.hypot(exitPosition.x - player.x, exitPosition.y - player.y);
  if (distance > GAME_CONFIG.exitRadius) return false;
  finishGame(true);
  return true;
}

/* 根據呼吸、腳步與教官狀態更新錄影機式低干擾 HUD */
function updateHUD() {
  const noise = Math.max(0, Math.min(1, player.noise));
  const bars = Math.ceil(noise * noiseBars.length);
  if (bars !== lastHudBars) {
    noiseBars.forEach((bar, index) => {
      bar.classList.toggle("active", index < bars);
    });
    lastHudBars = bars;
  }
  const noiseActive = noise > 0.035;
  if (noiseActive !== lastHudNoiseActive) {
    noiseMeter.classList.toggle("active", noiseActive);
    lastHudNoiseActive = noiseActive;
  }
  const staminaLevel = Math.max(0, Math.min(10, Math.round(player.stamina / player.maxStamina * 10)));
  if (staminaLevel !== lastHudStaminaLevel) {
    for (let level = 0; level <= 10; level += 1) {
      staminaFill.classList.toggle(`level-${level}`, level === staminaLevel);
    }
    lastHudStaminaLevel = staminaLevel;
  }
  const staminaLow = player.stamina < player.maxStamina * 0.28;
  if (staminaLow !== lastHudStaminaLow) {
    staminaFill.classList.toggle("low", staminaLow);
    lastHudStaminaLow = staminaLow;
  }
  const staminaVisible = player.crouching || player.sprinting || player.stamina < player.maxStamina * 0.85;
  if (staminaVisible !== lastHudStaminaVisible) {
    staminaMeter.classList.toggle("visible", staminaVisible);
    lastHudStaminaVisible = staminaVisible;
  }
  if (player.crouching !== lastHudCrouching) {
    crouchButton.setAttribute("aria-pressed", String(player.crouching));
    crouchButton.classList.toggle("pressed", player.crouching);
    lastHudCrouching = player.crouching;
  }
  const clockSeconds = 17 * 60 + Math.floor(elapsed);
  const minutes = Math.floor(clockSeconds / 60);
  const seconds = clockSeconds % 60;
  const nextTimecode = `00:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  if (nextTimecode !== lastHudTimecode) {
    timecode.textContent = nextTimecode;
    lastHudTimecode = nextTimecode;
  }
  updateExitGuide();
}

/* 以出口方位與目前樓層更新箭頭，避免大地圖裡迷路 */
function updateExitGuide() {
  const dx = exitPosition.x - player.x;
  const dy = exitPosition.y - player.y;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const relative = Math.atan2(Math.sin(angle - player.yaw), Math.cos(angle - player.yaw));
  const zone = player.y >= 32 ? "後門通道" : player.y >= 25 ? "南棟" : player.y >= 10 ? "中庭" : "北棟";
  const heading = Math.abs(relative) < 0.45
    ? "前方"
    : relative > 0 ? "右側" : "左側";
  const nextGuide = `${zone}・出口在${heading}・${Math.round(distance)}步`;
  if (nextGuide !== lastGuideKey) {
    guideText.textContent = nextGuide;
    objectiveHud.textContent = `目標：南棟後門・${zone}`;
    lastGuideKey = nextGuide;
  }
  guideArrow.style.setProperty("--guide-turn", `${relative}rad`);
  guideHud.classList.toggle("near-exit", distance < 6);
}

/* 重設 HUD 快取，讓下一幀依目前狀態重新寫入畫面 */
function resetHudCache() {
  lastHudBars = -1;
  lastHudNoiseActive = null;
  lastHudStaminaLevel = -1;
  lastHudStaminaLow = null;
  lastHudStaminaVisible = null;
  lastHudCrouching = null;
  lastHudTimecode = "";
  lastDangerKey = "";
  lastGuideKey = "";
}

/* 以冷白閃光短暫照亮空走廊，再讓暗適應視野進一步收縮 */
function triggerColdFlash() {
  const reduced = reducedScaresActive();
  coldFlashTimer = reduced ? 0.06 : 0.09;
  darkAfterFlashTimer = 0.36;
  audio.duckAmbience(0.12);
  if (running) audio.playColdFlash();
  coldFlashCooldown = GAME_CONFIG.coldFlashIntervalMin +
    Math.random() * (GAME_CONFIG.coldFlashIntervalMax - GAME_CONFIG.coldFlashIntervalMin);
}

/* 在背後鎮流器斷電，令環境暗一階但不移動教官 */
function triggerPowerCut() {
  powerCutTimer = GAME_CONFIG.powerCutDurationMin +
    Math.random() * (GAME_CONFIG.powerCutDurationMax - GAME_CONFIG.powerCutDurationMin);
  powerCutCooldown = GAME_CONFIG.powerCutCooldownMin +
    Math.random() * (GAME_CONFIG.powerCutCooldownMax - GAME_CONFIG.powerCutCooldownMin);
  audio.playBallastPop(playerRearPosition(2.1, (Math.random() - 0.5) * 0.8));
  audio.duckAmbience(0.32);
  coldFlashCooldown = GAME_CONFIG.coldFlashIntervalMin +
    Math.random() * (GAME_CONFIG.coldFlashIntervalMax - GAME_CONFIG.coldFlashIntervalMin);
}

/* 只在視野邊緣或長廊盡頭安排短暫、靜止的餘光剪影 */
function triggerCornerPhantom() {
  if (!running || paused || phantomCooldown > 0 || tensionQuietTimer > 0 || tensionQuietWaiting) return;
  const candidates = GAME_CONFIG.guardPatrolRoute.filter((point) => {
    const distance = Math.hypot(point.x - player.x, point.y - player.y);
    if (distance < 7 || distance > 18 || !hasLineOfSight(player, point)) return false;
    const angle = Math.atan2(point.y - player.y, point.x - player.x);
    const difference = Math.atan2(Math.sin(angle - player.yaw), Math.cos(angle - player.yaw));
    return Math.abs(difference) > player.fov * 0.22 &&
      Math.abs(difference) < player.fov * 0.48;
  });
  phantomCooldown = GAME_CONFIG.phantomCooldownMin +
    Math.random() * (GAME_CONFIG.phantomCooldownMax - GAME_CONFIG.phantomCooldownMin);
  if (!candidates.length) return;
  const point = candidates[Math.floor(Math.random() * candidates.length)];
  phantom = { ...point, side: Math.random() < 0.5 ? -1 : 1 };
  phantomTimer = 2.2 + Math.random() * 0.8;
  phantomLookTimer = 0;
}

/* 玩家盯住或靠近暗影時，以一閃一聲收掉錯覺，有時直接撲到臉上 */
function dismissCornerPhantom() {
  if (!phantom) return;
  const shouldLunge = !reducedScaresActive() &&
    jumpscareCooldown <= 0 &&
    Math.random() < GAME_CONFIG.jumpscarePhantomChance;
  coldFlashTimer = reducedScaresActive() ? 0.035 : 0.055;
  darkAfterFlashTimer = 0.2;
  audio.playPhantomVanish(phantom);
  phantom = null;
  phantomTimer = 0;
  phantomLookTimer = 0;
  if (shouldLunge) triggerJumpscare(Math.random() < 0.5 ? "student" : "instructor");
}

/* 只有轉角近距離正面撞見時才觸發真正的手電筒突襲 */
function triggerSpotScare() {
  const reduced = reducedScaresActive();
  spotScareCooldown = GAME_CONFIG.spotJumpscareCooldown;
  spotFlashTimer = reduced ? 0.12 : 0.28;
  spotShakeTimer = reduced ? 0.08 : 0.42;
  hitStopTimer = reduced ? 0.025 : 0.08;
  audio.duckAmbience(reduced ? 0.14 : 0.2, !reduced);
  audio.playSpotScare(reduced ? 0.14 : 0.2);
  if (!reduced) {
    safeVibrate([30, 20, 70]);
    triggerJumpscare("instructor");
  }
}

/* 在冷卻結束後把臉孔甩到鏡頭前，降低驚嚇選項時改走較輕的舊效果 */
function triggerJumpscare(kind = "instructor") {
  if (!running || paused || jumpscare || caughtSequenceTimer >= 0 || escapeSequenceTimer >= 0) return;
  const reduced = reducedScaresActive();
  jumpscare = {
    kind: kind === "student" ? "student" : "instructor",
    elapsed: 0,
    duration: reduced ? 0.42 : GAME_CONFIG.jumpscareDuration
  };
  jumpscareCooldown = randomBetween(
    GAME_CONFIG.jumpscareCooldownMin,
    GAME_CONFIG.jumpscareCooldownMax
  );
  hitStopTimer = Math.max(hitStopTimer, reduced ? 0.02 : 0.09);
  spotShakeTimer = Math.max(spotShakeTimer, reduced ? 0.08 : 0.5);
  spotFlashTimer = Math.max(spotFlashTimer, reduced ? 0.08 : 0.2);
  audio.playJumpscare();
  if (!reduced) safeVibrate([40, 24, 90, 30, 70]);
}

/* 靠近教室門且張力夠高時，門縫裡可能突然探出一張臉 */
function tryDoorwayJumpscare() {
  const doorway = doorPositions.find((door) => {
    const dx = door.x - player.x;
    const dy = door.y - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1.15 || distance > 2.8) return false;
    const angle = Math.atan2(dy, dx) - player.yaw;
    const facing = Math.atan2(Math.sin(angle), Math.cos(angle));
    return Math.abs(facing) < 0.42 && hasLineOfSight(player, door);
  });
  if (!doorway) {
    doorwayScareArmed = false;
    return;
  }
  if (doorwayScareArmed) return;
  doorwayScareArmed = true;
  if (jumpscare || jumpscareCooldown > 0 || tension < 0.38 || elapsed < 9) return;
  if (tensionQuietTimer > 0 || tensionQuietWaiting) return;
  if (Math.random() > GAME_CONFIG.jumpscareDoorChance) return;
  triggerJumpscare(Math.random() < 0.55 ? "student" : "instructor");
}

function updateJumpscare(delta) {
  jumpscareCooldown = Math.max(0, jumpscareCooldown - delta);
  if (!jumpscare) return;
  jumpscare.elapsed += delta;
  if (jumpscare.elapsed >= jumpscare.duration) jumpscare = null;
}

/* 被抓時暫緩結局畫面，讓鏡頭、教官剪影與音效完成收束 */
function triggerCaughtSequence() {
  if (caughtSequenceTimer >= 0) return;
  closePoster();
  const reduced = reducedScaresActive();
  caughtSequenceTimer = GAME_CONFIG.caughtSequenceDuration;
  hitStopTimer = reduced ? 0.025 : 0.065;
  audio.duckAmbience(0.15);
  audio.playCaught();
  audio.playJumpscare();
  showWhisper("找到了……點名完畢。", GAME_CONFIG.caughtSequenceDuration);
  whisper.classList.add("narrator");
  audio.playWalkieTalkieBurst("story");
  skipCaughtButton.classList.remove("hidden");
  safeVibrate(reduced ? 50 : [45, 28, 80, 35, 100]);
}

/* 讓長時間探索、轉角、噪音與近距離躲藏自然累積張力 */
function updateTension(delta) {
  const guardDistance = Math.hypot(player.x - guard.x, player.y - guard.y);
  const frontDistance = castRay(player, player.yaw, 3.8, tensionRay).distance;
  const leftDistance = castRay(player, player.yaw - 0.52, 3.8, tensionRay).distance;
  const rightDistance = castRay(player, player.yaw + 0.52, 3.8, tensionRay).distance;
  const cornerRisk = frontDistance < 2.55 &&
    Math.max(leftDistance, rightDistance) > frontDistance + 0.42;
  const nearMissRisk = player.hidden && guardDistance < 6.2;
  const yawDelta = Math.atan2(
    Math.sin(player.yaw - tensionLastYaw),
    Math.cos(player.yaw - tensionLastYaw)
  );
  const turning = Math.abs(yawDelta) > 0.018;
  tensionLastYaw = player.yaw;
  recentNoiseTimer = player.noise > 0.42 ? 3.2 : Math.max(0, recentNoiseTimer - delta);

  tensionReleaseCooldown = Math.max(0, tensionReleaseCooldown - delta);
  if (tensionQuietTimer > 0) {
    tensionQuietTimer = Math.max(0, tensionQuietTimer - delta);
    if (tensionQuietTimer === 0) tensionQuietWaiting = true;
    return;
  }

  if (tensionQuietWaiting) {
    if (player.moving || (turning && cornerRisk)) {
      tensionQuietWaiting = false;
      tension = 0.24;
      tensionReleaseCooldown = GAME_CONFIG.tensionRestMin +
        Math.random() * (GAME_CONFIG.tensionRestMax - GAME_CONFIG.tensionRestMin);
      falseScareCooldown = Math.max(falseScareCooldown, tensionReleaseCooldown);
      phantomCooldown = Math.max(phantomCooldown, tensionReleaseCooldown);
      coldFlashCooldown = Math.max(coldFlashCooldown, tensionReleaseCooldown);
      powerCutCooldown = Math.max(powerCutCooldown, tensionReleaseCooldown);
      if (schoolBellCooldown <= 0 && Math.random() < 0.34) {
        audio.playSchoolBell("single");
        schoolBellCooldown = GAME_CONFIG.schoolBellCooldown;
      }
      echoFootstepTimer = -1;
      echoFootstepPosition = null;
      phantom = null;
      phantomTimer = 0;
      coldFlashTimer = reducedScaresActive() ? 0.03 : 0.055;
      darkAfterFlashTimer = 0.26;
      audio.playPhantomVanish(playerRearPosition(1.7, (Math.random() - 0.5) * 0.45));
    }
    return;
  }

  const soundAftermath = recentNoiseTimer > 0 ? GAME_CONFIG.tensionSoundRise : 0;
  const rise = GAME_CONFIG.tensionRiseBase +
    (cornerRisk ? GAME_CONFIG.tensionCornerRise : 0) +
    (nearMissRisk ? GAME_CONFIG.tensionNearMissRise : 0) +
    soundAftermath;
  const timePressure = elapsed >= GAME_CONFIG.tensionTimeRampStart;
  if (nearMissRisk || cornerRisk || soundAftermath || timePressure) {
    tension = Math.min(1, tension + rise * delta);
  } else {
    tension = Math.max(0, tension - GAME_CONFIG.tensionRecovery * delta);
  }

  if (tension >= GAME_CONFIG.tensionTriggerThreshold && tensionReleaseCooldown <= 0) {
    tensionQuietTimer = GAME_CONFIG.tensionQuietMin +
      Math.random() * (GAME_CONFIG.tensionQuietMax - GAME_CONFIG.tensionQuietMin);
    tensionQuietWaiting = false;
    phantom = null;
    phantomTimer = 0;
    echoFootstepTimer = -1;
    echoFootstepPosition = null;
  }
}

/* 記錄短時間同方向的轉頭量，安排低頻率的回頭錯覺 */
function updateRearFace(delta) {
  const yawDelta = Math.atan2(
    Math.sin(player.yaw - recentTurnYaw),
    Math.cos(player.yaw - recentTurnYaw)
  );
  recentTurnYaw = player.yaw;
  if (Math.abs(yawDelta) > 0.001) {
    const turnSign = Math.sign(yawDelta);
    if (recentTurnSign && turnSign !== recentTurnSign) {
      recentTurnSamples.length = 0;
      recentTurnAccum = 0;
    }
    recentTurnSign = turnSign;
    recentTurnSamples.push({ time: visualTime, amount: Math.abs(yawDelta) });
  }
  while (recentTurnSamples.length &&
    visualTime - recentTurnSamples[0].time > GAME_CONFIG.rearFaceTurnWindow) {
    recentTurnSamples.shift();
  }
  recentTurnAccum = recentTurnSamples.reduce((sum, sample) => sum + sample.amount, 0);

  if (rearFace) {
    rearFace.elapsed += delta;
    if (rearFace.phase === "swing" && rearFace.elapsed >= rearFace.swingDuration) {
      rearFace.phase = "hold";
      rearFace.holdDuration = randomBetween(
        GAME_CONFIG.rearFaceHoldMin,
        GAME_CONFIG.rearFaceHoldMax
      );
    }
    if (rearFace.phase === "hold" &&
      rearFace.elapsed >= rearFace.swingDuration + rearFace.holdDuration) {
      rearFace.phase = "flash";
      rearFace.flashElapsed = 0;
    }
    if (rearFace.phase === "flash") {
      rearFace.flashElapsed += delta;
      if (rearFace.flashElapsed >= GAME_CONFIG.rearFaceBlackoutDuration) rearFace = null;
    }
    return;
  }

  rearFaceCooldown = Math.max(0, rearFaceCooldown - delta);
  if (tensionQuietTimer > 0 || tensionQuietWaiting || tensionReleaseCooldown > 0 ||
      caughtSequenceTimer >= 0 || escapeSequenceTimer >= 0) return;
  if (Math.hypot(exitPosition.x - player.x, exitPosition.y - player.y) < 3.2) {
    rearFaceArmed = false;
    return;
  }

  if (!rearFaceArmed && tension >= GAME_CONFIG.rearFaceArmTension && rearFaceCooldown <= 0) {
    rearFaceArmed = true;
    rearFaceArmTimer = GAME_CONFIG.rearFaceArmDuration;
    armLookBackScare();
  }

  if (rearFaceArmed) {
    rearFaceArmTimer = Math.max(0, rearFaceArmTimer - delta);
    if (rearFaceArmTimer <= 0) {
      rearFaceArmed = false;
      rearFaceCooldown = 8 + Math.random() * 8;
    }
  }

  if (recentTurnAccum < GAME_CONFIG.rearFaceTurnThreshold) return;
  const turnSign = recentTurnSign || 1;
  const canSurpriseNow = rearFaceArmed ||
    (tension >= 0.8 && Math.random() < GAME_CONFIG.rearFaceDirectChance);
  recentTurnSamples.length = 0;
  recentTurnAccum = 0;
  if (!canSurpriseNow) return;

  const guardDistance = Math.hypot(player.x - guard.x, player.y - guard.y);
  const guardAngle = Math.atan2(guard.y - player.y, guard.x - player.x);
  const guardFacing = Math.atan2(
    Math.sin(guardAngle - player.yaw),
    Math.cos(guardAngle - player.yaw)
  );
  if (guardDistance <= 2.6 && Math.abs(guardFacing) <= player.fov * 0.55 &&
      canGuardSeePlayer(guard, player) && spotScareCooldown <= 0) {
    rearFaceArmed = false;
    triggerSpotScare();
    return;
  }

  rearFaceArmed = false;
  rearFaceCooldown = randomBetween(GAME_CONFIG.rearFaceCooldownMin, GAME_CONFIG.rearFaceCooldownMax);
  hideScarePrompt();
  lookBackArmed = false;
  triggerJumpscare(Math.random() < 0.5 ? "student" : "instructor");
}

function showScarePrompt(text) {
  scarePrompt.textContent = text;
  scarePrompt.classList.remove("hidden");
}

function hideScarePrompt() {
  scarePrompt.classList.add("hidden");
}

/* 先用文字逼玩家決定要不要回頭，回頭就給視覺突襲 */
function armLookBackScare() {
  if (lookBackArmed || lookBackCooldown > 0) return;
  lookBackArmed = true;
  lookBackTimer = 6.5;
  showScarePrompt("別回頭");
  showWhisper("身後有腳步聲。別回頭。", 3.2);
  audio.playEchoFootstep(playerRearPosition(1.3 + Math.random() * 0.5));
}

function updateLookBackScare(delta) {
  lookBackCooldown = Math.max(0, lookBackCooldown - delta);
  if (!lookBackArmed) {
    if (lookBackCooldown <= 0 && elapsed > 12 && !jumpscare &&
        caughtSequenceTimer < 0 && escapeSequenceTimer < 0) {
      armLookBackScare();
    }
    return;
  }
  lookBackTimer = Math.max(0, lookBackTimer - delta);
  if (recentTurnAccum >= GAME_CONFIG.rearFaceTurnThreshold * 0.72) {
    lookBackArmed = false;
    lookBackCooldown = 26 + Math.random() * 10;
    hideScarePrompt();
    recentTurnSamples.length = 0;
    recentTurnAccum = 0;
    triggerJumpscare(Math.random() < 0.45 ? "student" : "instructor");
    return;
  }
  if (lookBackTimer <= 0) {
    lookBackArmed = false;
    lookBackCooldown = 22 + Math.random() * 8;
    hideScarePrompt();
    showWhisper("……還好你沒有回頭。", 2.6);
  }
}

/* 依樓層與停留時間補方向提示，讓玩家知道該往南找後門 */
function updateExitHints(delta) {
  farthestSouth = Math.max(farthestSouth, player.y);
  guideHintCooldown = Math.max(0, guideHintCooldown - delta);
  if (!reachedCourtyard && player.y >= 10) {
    reachedCourtyard = true;
    queueNarration("guideCourt", "離開北棟了。穿過中庭，繼續往南。", 0.2);
  }
  if (!reachedSouthWing && player.y >= 25) {
    reachedSouthWing = true;
    queueNarration("guideSouth", "到南棟了。後門在這層走廊盡頭。", 0.2);
  }
  if (!reachedExitHall && player.y >= 32) {
    reachedExitHall = true;
    queueNarration("guideExit", "綠色出口燈就在前面。靠近南棟後門就能離開。", 0.2);
  }
  if (guideHintCooldown <= 0 && player.y < 31) {
    queueNarration(
      "guideNudge",
      farthestSouth < 12
        ? "別在北棟繞圈。南棟後門在整棟樓的最南邊。"
        : "跟著左上角的綠箭頭走，出口在南方。",
      0.15
    );
    guideHintCooldown = 28 + Math.random() * 8;
  }
}

/* 在主迴圈統一調度張力、錯覺與低頻率環境事件 */
function updateScareEffects(delta) {
  if (!running || paused || escapeSequenceTimer >= 0 || caughtSequenceTimer >= 0) return;
  updateTension(delta);
  updateLookBackScare(delta);
  updateRearFace(delta);
  updateExitHints(delta);
  updateJumpscare(delta);
  tryDoorwayJumpscare();
  schoolBellCooldown = Math.max(0, schoolBellCooldown - delta);
  if (schoolBellCooldown <= 0 && !tensionQuietTimer && !tensionQuietWaiting) {
    audio.playSchoolBell("single");
    schoolBellCooldown = GAME_CONFIG.schoolBellCooldown;
  }
  coldFlashTimer = Math.max(0, coldFlashTimer - delta);
  darkAfterFlashTimer = Math.max(0, darkAfterFlashTimer - delta);
  powerCutTimer = Math.max(0, powerCutTimer - delta);
  spotFlashTimer = Math.max(0, spotFlashTimer - delta);
  spotShakeTimer = Math.max(0, spotShakeTimer - delta);
  spotScareCooldown = Math.max(0, spotScareCooldown - delta);
  hitStopTimer = Math.max(0, hitStopTimer - delta);
  coldFlashCooldown -= delta;
  phantomCooldown -= delta;
  phantomTimer = Math.max(0, phantomTimer - delta);
  falseScareCooldown -= delta;
  echoFootstepCooldown = Math.max(0, echoFootstepCooldown - delta);
  powerCutCooldown = Math.max(0, powerCutCooldown - delta);

  if (tensionQuietTimer > 0 || tensionQuietWaiting || tensionReleaseCooldown > 0) return;

  if (phantom && phantomTimer > 0) {
    const dx = phantom.x - player.x;
    const dy = phantom.y - player.y;
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) - player.yaw;
    const facing = Math.atan2(Math.sin(angle), Math.cos(angle));
    phantomLookTimer = Math.abs(facing) < 0.19 ? phantomLookTimer + delta : 0;
    if (distance < GAME_CONFIG.phantomDistanceLimit ||
        phantomLookTimer >= GAME_CONFIG.phantomLookDuration) {
      dismissCornerPhantom();
    }
  } else if (phantom) {
    phantom = null;
    phantomLookTimer = 0;
  }

  if (!tensionQuietTimer && !tensionQuietWaiting) {
    if (echoFootstepTimer >= 0) {
      echoFootstepTimer -= delta;
      if (echoFootstepTimer <= 0 && echoFootstepPosition) {
        audio.playEchoFootstep(echoFootstepPosition);
        echoFootstepTimer = -1;
        echoFootstepPosition = null;
      }
    }
  }

  if (falseScareCooldown <= 0 && doorPositions.length) {
    const door = chooseDistantDoor();
    if (door) {
      if (Math.random() < 0.28) audio.playDistantFurniture(door);
      else audio.playDoorRattle(door);
    }
    falseScareCooldown = GAME_CONFIG.doorRattleCooldownMin +
      Math.random() * (GAME_CONFIG.doorRattleCooldownMax - GAME_CONFIG.doorRattleCooldownMin);
  }
  exitDoorHintCooldown = Math.max(0, exitDoorHintCooldown - delta);
  if (exitDoorHintCooldown <= 0) {
    const exitDistance = Math.hypot(exitPosition.x - player.x, exitPosition.y - player.y);
    if (exitDistance > 4.5) {
      audio.playExitDoorCue(exitPosition);
      if (!exitDoorHintSpoken) {
        exitDoorHintSpoken = true;
        queueNarration("exitDoor", "南邊有鐵門在晃。循著那聲走。", 0.35);
      }
    }
    exitDoorHintCooldown = GAME_CONFIG.exitDoorHintCooldownMin +
      Math.random() * (GAME_CONFIG.exitDoorHintCooldownMax - GAME_CONFIG.exitDoorHintCooldownMin);
  }
  if (phantomCooldown <= 0) triggerCornerPhantom();
  if (coldFlashCooldown <= 0) {
    const guardDistance = Math.hypot(player.x - guard.x, player.y - guard.y);
    if (powerCutCooldown <= 0 && guardDistance < 8 &&
        Math.random() < GAME_CONFIG.powerCutChance) {
      triggerPowerCut();
    } else {
      triggerColdFlash();
    }
  }
}

/* 依輸入移動、處理呼吸耐力、教官 AI 與獨立的腳步節奏 */
function updateGame(delta) {
  if (caughtSequenceTimer >= 0) {
    const targetYaw = Math.atan2(guard.y - player.y, guard.x - player.x);
    const difference = Math.atan2(
      Math.sin(targetYaw - player.yaw),
      Math.cos(targetYaw - player.yaw)
    );
    player.targetYaw = targetYaw;
    player.yaw += difference * (1 - Math.exp(-delta * 24));
    caughtSequenceTimer = Math.max(0, caughtSequenceTimer - delta);
    if (caughtSequenceTimer === 0) finishGame(false);
    return;
  }

  noiseCooldown = Math.max(0, noiseCooldown - delta);
  breathCooldown = Math.max(0, breathCooldown - delta);
  whisperTimer = Math.max(0, whisperTimer - delta);
  if (whisperTimer === 0) {
    whisper.classList.remove("visible", "narrator");
  }
  if (queuedStory.length) {
    queuedStory[0].delay = Math.max(0, queuedStory[0].delay - delta);
    if (queuedStory[0].delay === 0 && whisperTimer === 0) deliverNarration();
  }

  const keyboardX = Number(keys.has("d")) - Number(keys.has("a"));
  const keyboardY = Number(keys.has("s")) - Number(keys.has("w"));
  const moveInput = joystickPointer !== null
    ? joystickInput
    : { x: keyboardX, y: keyboardY };
  const keyboardTurn = Number(keys.has("arrowright")) -
    Number(keys.has("arrowleft") || keys.has("q"));
  const crouchRequested = crouchPointer !== null || crouchKeyHeld;
  const wasMoving = player.moving;
  const wasCrouching = player.crouching;
  const previousMoveIntensity = player.moveIntensity;
  const playerUpdate = updatePlayer(
    player,
    delta,
    crouchRequested,
    moveInput,
    keyboardTurn,
    keys.has("x"),
    joystickPointer !== null
  );
  if (wasCrouching !== player.crouching) audio.playClothRustle();

  if (playerUpdate.exhausted) {
    audio.playBreath();
    breathCooldown = 1.15;
    showWhisper("屏息耗盡，你忍不住喘了一口氣。", 2.4);
  }
  if (player.breathTimer > 0 && !playerUpdate.exhausted && breathCooldown <= 0) {
    audio.playBreath();
    breathCooldown = 1.05;
  }

  if (player.noise >= GAME_CONFIG.fastNoiseThreshold && noiseCooldown <= 0) {
    if (reportNoise(guard, player, player.sprinting ? GAME_CONFIG.sprintNoiseRadius : GAME_CONFIG.fastNoiseRadius)) {
      alarmCount += 1;
    }
    noiseCooldown = 0.58;
  }
  if (!southernBellPlayed && player.y >= 31) {
    southernBellPlayed = true;
    audio.playSchoolBell("nearExit");
    schoolBellCooldown = GAME_CONFIG.schoolBellCooldown;
  }
  if (tryExit()) return;
  const previousGuardState = guard.state;
  const currentlySeen = canGuardSeePlayer(guard, player);
  updateGuard(guard, player, delta);
  const guardDistance = Math.hypot(player.x - guard.x, player.y - guard.y);
  if (wasMoving && !player.moving && previousMoveIntensity > 0.56 &&
      !player.crouching && guardDistance > 6 && echoFootstepCooldown <= 0 &&
      !tensionQuietTimer && !tensionQuietWaiting) {
    echoFootstepCooldown = GAME_CONFIG.echoFootstepCooldownMin +
      Math.random() * (GAME_CONFIG.echoFootstepCooldownMax - GAME_CONFIG.echoFootstepCooldownMin);
    if (Math.random() < GAME_CONFIG.echoFootstepChance) {
      echoFootstepTimer = 0.25 + Math.random() * 0.15;
      echoFootstepPosition = playerRearPosition(1.5 + Math.random() * 0.5,
        (Math.random() - 0.5) * 0.3);
    }
  }
  if (currentlySeen && !playerSeenLastFrame) seenCount += 1;
  playerSeenLastFrame = currentlySeen;
  if (!currentlySeen || guardDistance > GAME_CONFIG.spotJumpscareRange + 0.6) {
    spotEncounterTriggered = false;
  }
  if (guard.state === "STOP_LISTEN" && previousGuardState !== "STOP_LISTEN") {
    audio.duckAmbience(GAME_CONFIG.stopListenDuration);
  }
  if (guard.state === "NEAR_MISS" && previousGuardState !== "NEAR_MISS") {
    audio.duckAmbience(0.45);
    audio.playWalkieTalkieBurst("guard");
    if (!guard.nearMissWhisperPlayed && Math.random() < GAME_CONFIG.hidingWhisperChance) {
      guard.nearMissWhisperPlayed = true;
      queueNarration("hidingNear", "……我聽到呼吸聲了。", 1.1);
    }
  }
  if (guard.state === "SEARCH" && previousGuardState !== "SEARCH") {
    audio.duckAmbience(0.3);
    audio.playWalkieTalkieBurst("guard");
  }
  if (guard.searchCall) audio.playSearchCall();
  if (guard.state === "ALERT" && previousGuardState !== "ALERT") {
    audio.playWalkieTalkieBurst("guard");
    alarmCount += 1;
    if (guardDistance > GAME_CONFIG.alertWarningDistance) audio.playApproachResonance();
  }
  if (guard.state === "ALERT" && guardDistance <= 2.6 &&
      !spotEncounterTriggered) {
    spotEncounterTriggered = true;
    if (spotScareCooldown <= 0 && canGuardSeePlayer(guard, player)) triggerSpotScare();
  }
  if (tryExit()) return;

  if (guard.state === "CAUGHT") {
    triggerCaughtSequence();
    return;
  }

  if (player.moving) {
    footstepTimer += delta;
    const interval = player.crouching ? 0.72 : 0.53 - player.moveIntensity * 0.2;
    if (footstepTimer >= interval) {
      footstepTimer = 0;
      audio.playPlayerFootstep(player.crouching ? GAME_CONFIG.crouchNoise : player.sprinting ? 1 : player.moveIntensity);
    }
  } else {
    footstepTimer = 0;
  }

  positionAudioTimer += delta;
  if (positionAudioTimer > 0.055) {
    positionAudioTimer = 0;
    audio.updatePositions(player, guard, exitApproach, {
      guardBlocked: !hasLineOfSight(player, guard),
      exitBlocked: !hasLineOfSight(player, exitApproach),
      dripBlocked: !hasLineOfSight(player, {
        x: WATER_TILES[0].x + 0.5,
        y: WATER_TILES[0].y + 0.5
      }),
      machineBlocked: !hasLineOfSight(player, machineApproach)
    }, { machine: machineApproach });
  }
  audio.update(delta, guard, player, {
    tension,
    nearMiss: guard.state === "NEAR_MISS",
    silence: tensionQuietTimer > 0 || tensionQuietWaiting
  });
  updatePosterInteraction(delta);
  updateHUD();
}

/* 啟動逃脫過場或在被捕演出結束後顯示結算 */
function finishGame(escaped) {
  if (!running) return;
  running = false;
  audio.cancelNarration();
  finalElapsed = elapsed;
  joystickInput = { x: 0, y: 0 };
  resetJoystickVisual();
  crouchPointer = null;
  crouchKeyHeld = false;
  crouchButton.classList.remove("pressed");
  pointerRoles.clear();
  keys.clear();
  joystickPointer = null;
  lookPointer = null;
  crouchPointer = null;
  closePoster();
  if (escaped) {
    shell.classList.add("cinematic");
    escapeSequenceTimer = GAME_CONFIG.escapeSequenceDuration;
    escapeFinished = false;
    escapeScreen.classList.remove("hidden");
    needsRedraw = true;
    audio.playEscape();
    return;
  }
  shell.classList.remove("cinematic");
  escapeScreen.classList.add("hidden");
  skipCaughtButton.classList.add("hidden");
  audio.setActive(false).catch((error) => console.error("無法淡出結束音效：", error));
  needsRedraw = true;
  showEndScreen(false);
}

/* 顯示單一本機最快逃脫紀錄，並妥善處理儲存空間被拒絕 */
function updateOpeningRecord() {
  try {
    const best = Number(window.localStorage.getItem("night-escape-best"));
    openingRecord.textContent = Number.isFinite(best) && best >= 1 && best <= 86400
      ? `最速逃脫紀錄：${best.toFixed(1)} 秒`
      : "建議開啟聲音・留意牆上的舊公告";
  } catch (error) {
    console.warn("無法讀取本機最佳紀錄：", error);
    openingRecord.textContent = "建議開啟聲音・留意牆上的舊公告";
  }
}

/* 以安全 DOM 節點建立結果列，紀錄玩家逃脫與查閱公告的情形 */
function showEndScreen(escaped) {
  const title = document.querySelector("#end-title");
  const message = document.querySelector("#end-message");
  const eyebrow = document.querySelector("#end-eyebrow");
  title.textContent = escaped ? "你離開了校舍" : "點名完畢";
  message.textContent = escaped
    ? "鐵捲門在身後沉重闔上。你回頭看了一眼三樓——原本全黑的走廊盡頭，多亮了一盞燈。"
    : "巡邏紀錄已歸檔。下週一第一節後，請至學務處領回書包。";
  eyebrow.textContent = escaped ? "夜間紀錄・安全離校" : "夜間紀錄・已登記・留置中";
  const grade = seenCount === 0 && alarmCount <= 1
    ? "S｜無聲幽靈"
    : seenCount <= 1 && alarmCount <= 3 ? "A｜夜行者"
      : seenCount <= 3 ? "B｜驚險過關" : "C｜擦肩而過";
  let bestText = "本機最佳：尚無紀錄";
  try {
    const key = "night-escape-best";
    const previous = Number(window.localStorage.getItem(key));
    const validPrevious = Number.isFinite(previous) && previous >= 1 && previous <= 86400;
    if (escaped) {
      const best = validPrevious
        ? Math.min(previous, finalElapsed)
        : finalElapsed;
      window.localStorage.setItem(key, String(best));
      bestText = `本機最佳：${best.toFixed(1)} 秒`;
      updateOpeningRecord();
    } else if (validPrevious) {
      bestText = `本機最佳：${previous.toFixed(1)} 秒`;
    }
  } catch (error) {
    console.warn("無法讀取或保存本機最佳紀錄：", error);
  }
  const fragment = document.createDocumentFragment();
  const addRow = (label, value) => {
    const name = document.createElement("span");
    const result = document.createElement("strong");
    name.textContent = label;
    result.textContent = value;
    fragment.append(name, result);
  };
  if (escaped) {
    addRow("目標", "逃脫南棟後門");
    addRow("耗時", `${finalElapsed.toFixed(1)} 秒`);
    addRow("被驚動次數", `${alarmCount} 次`);
    addRow("查閱線索海報", `${posterReadIds.size} / ${WALL_POSTERS.length}`);
    addRow("隱匿評價", grade);
  } else {
    addRow("存活時間", `${finalElapsed.toFixed(1)} 秒`);
    addRow("被驚動次數", `${alarmCount} 次`);
    addRow("查閱線索海報", `${posterReadIds.size} / ${WALL_POSTERS.length}`);
    addRow("歸檔狀態", "已登記・留置中");
    addRow("遺留物品", elapsed < 90 ? "螢幕仍亮著但無訊號的手機" : "攤在桌上的參考書");
    addRow("備註", "下週一第一節後，請至學務處領回書包。");
  }
  const record = document.createElement("span");
  record.className = "record-line";
  record.textContent = bestText;
  fragment.append(record);
  endResults.replaceChildren(fragment);
  lastShareRun = {
    escaped,
    elapsed: finalElapsed,
    alarms: alarmCount,
    posters: posterReadIds.size,
    posterTotal: WALL_POSTERS.length,
    grade: escaped ? grade : "留置中",
    title: escaped ? "你離開了校舍" : "點名完畢"
  };
  shareStatus.textContent = "";
  endScreen.classList.remove("hidden");
  if (!escaped) safeVibrate(180);
}

function getShareUrl() {
  return window.location.href.split("#")[0];
}

function setShareStatus(text) {
  shareStatus.textContent = text;
}

function drawShareCard(run) {
  const card = document.createElement("canvas");
  card.width = 1080;
  card.height = 1920;
  const paint = card.getContext("2d");
  paint.fillStyle = "#040504";
  paint.fillRect(0, 0, card.width, card.height);
  const glow = paint.createRadialGradient(540, 760, 40, 540, 860, 720);
  glow.addColorStop(0, "#1c241c");
  glow.addColorStop(1, "#040504");
  paint.fillStyle = glow;
  paint.fillRect(0, 0, card.width, card.height);
  paint.fillStyle = "#c9382d";
  paint.fillRect(96, 168, 18, 18);
  paint.fillStyle = "#8c9389";
  paint.font = "28px ui-monospace, Menlo, monospace";
  paint.fillText("夜間值勤紀錄・00:17", 132, 186);
  paint.fillStyle = "#c9cdc2";
  paint.font = "120px 'Noto Serif TC', 'PMingLiU', serif";
  paint.fillText("夜巡", 96, 360);
  paint.fillStyle = "#aeb3a8";
  paint.font = "42px 'Noto Serif TC', 'PMingLiU', serif";
  paint.fillText("最後一堂自習", 96, 430);
  paint.strokeStyle = "#6e746a";
  paint.beginPath();
  paint.moveTo(96, 478);
  paint.lineTo(984, 478);
  paint.stroke();
  paint.fillStyle = "#dce8e2";
  paint.font = "64px 'Noto Serif TC', 'PMingLiU', serif";
  paint.fillText(run.title, 96, 590);
  paint.fillStyle = "#c9cdc2";
  paint.font = "36px ui-monospace, Menlo, monospace";
  const rows = [
    ["結果", run.escaped ? "逃脫南棟後門" : "被登記留置"],
    ["耗時", `${run.elapsed.toFixed(1)} 秒`],
    ["被驚動", `${run.alarms} 次`],
    ["公告", `${run.posters} / ${run.posterTotal}`],
    ["評價", run.grade]
  ];
  rows.forEach((row, index) => {
    const y = 700 + index * 92;
    paint.fillStyle = "#8c9389";
    paint.fillText(row[0], 96, y);
    paint.fillStyle = "#dce8e2";
    paint.fillText(row[1], 360, y);
  });
  paint.fillStyle = "#8c9389";
  paint.font = "30px ui-monospace, Menlo, monospace";
  paint.fillText("找到南棟後門，別讓手電筒停在你身上。", 96, 1680);
  paint.fillStyle = "#6e746a";
  paint.fillText(getShareUrl().replace(/^https?:\/\//, ""), 96, 1748);
  return card;
}

function canvasToBlob(card) {
  return new Promise((resolve, reject) => {
    card.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("無法產生分享圖片"));
    }, "image/png");
  });
}

function downloadShareCard(blob) {
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = "night-escape-story.png";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

async function shareStoryCard() {
  if (!lastShareRun) return;
  const text = lastShareRun.escaped
    ? `我在夜巡逃出校舍，耗時 ${lastShareRun.elapsed.toFixed(1)} 秒。`
    : `我在夜巡撐了 ${lastShareRun.elapsed.toFixed(1)} 秒。`;
  try {
    const blob = await canvasToBlob(drawShareCard(lastShareRun));
    const file = new File([blob], "night-escape-story.png", { type: "image/png" });
    const payload = { title: "夜巡：最後一堂自習", text, files: [file] };
    if (navigator.canShare?.(payload) && navigator.share) {
      await navigator.share(payload);
      setShareStatus("已打開分享選單，可選限時動態。");
      return;
    }
    downloadShareCard(blob);
    setShareStatus("已下載直式圖片，可上傳到限時動態。");
  } catch (error) {
    if (error?.name === "AbortError") {
      setShareStatus("已取消分享。");
      return;
    }
    console.error("無法分享限時動態圖片：", error);
    setShareStatus("分享失敗，請再試一次。");
  }
}

async function shareGameLink() {
  const url = getShareUrl();
  const text = lastShareRun?.escaped
    ? `我在夜巡逃出校舍，耗時 ${lastShareRun.elapsed.toFixed(1)} 秒。`
    : "夜巡：最後一堂自習";
  try {
    if (navigator.share) {
      await navigator.share({ title: "夜巡：最後一堂自習", text, url });
      setShareStatus("已打開分享選單。");
      return;
    }
    await navigator.clipboard.writeText(`${text} ${url}`);
    setShareStatus("連結已複製。");
  } catch (error) {
    if (error?.name === "AbortError") {
      setShareStatus("已取消分享。");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("連結已複製。");
    } catch (clipboardError) {
      console.error("無法分享連結：", clipboardError);
      setShareStatus(url);
    }
  }
}

/* 結束門外過場，淡出音場後顯示結算資料 */
function completeEscapeSequence() {
  if (escapeFinished) return;
  escapeFinished = true;
  escapeSequenceTimer = -1;
  escapeScreen.classList.add("hidden");
  shell.classList.remove("cinematic");
  audio.setActive(false).catch((error) => console.error("無法淡出戶外音效：", error));
  needsRedraw = true;
  showEndScreen(true);
}

/* 重設所有玩家、教官、鏡頭、耐力與冷卻狀態 */
async function resetGame() {
  if (resetting) return;
  resetting = true;
  try {
    await resetGameState();
  } finally {
    resetting = false;
  }
}

async function resetGameState() {
  audio.cancelNarration();
  player = createPlayer();
  guard = createGuard();
  elapsed = 0;
  finalElapsed = 0;
  lastFrame = 0;
  averageFrameTime = 1 / 60;
  resolutionTimer = 0;
  noiseCooldown = 0;
  footstepTimer = 0;
  positionAudioTimer = 0;
  whisperTimer = 0;
  breathCooldown = 0;
  coldFlashTimer = 0;
  darkAfterFlashTimer = 0;
  coldFlashCooldown = 8 + Math.random() * 5;
  spotScareCooldown = 0;
  spotFlashTimer = 0;
  spotShakeTimer = 0;
  hitStopTimer = 0;
  caughtSequenceTimer = -1;
  escapeSequenceTimer = -1;
  escapeFinished = false;
  alarmCount = 0;
  seenCount = 0;
  falseScareCooldown = GAME_CONFIG.doorRattleCooldownMin +
    Math.random() * (GAME_CONFIG.doorRattleCooldownMax - GAME_CONFIG.doorRattleCooldownMin);
  phantom = null;
  phantomTimer = 0;
  phantomLookTimer = 0;
  phantomCooldown = GAME_CONFIG.phantomCooldownMin +
    Math.random() * (GAME_CONFIG.phantomCooldownMax - GAME_CONFIG.phantomCooldownMin);
  tension = 0;
  tensionQuietTimer = 0;
  tensionQuietWaiting = false;
  tensionReleaseCooldown = 0;
  recentNoiseTimer = 0;
  tensionLastYaw = player.yaw;
  echoFootstepTimer = -1;
  echoFootstepPosition = null;
  echoFootstepCooldown = 0;
  powerCutTimer = 0;
  powerCutCooldown = GAME_CONFIG.powerCutCooldownMin +
    Math.random() * (GAME_CONFIG.powerCutCooldownMax - GAME_CONFIG.powerCutCooldownMin);
  spotEncounterTriggered = false;
  playerSeenLastFrame = false;
  recentTurnSamples = [];
  recentTurnAccum = 0;
  recentTurnSign = 0;
  recentTurnYaw = player.yaw;
  rearFaceCooldown = randomBetween(
    GAME_CONFIG.rearFaceInitialCooldownMin,
    GAME_CONFIG.rearFaceInitialCooldownMax
  );
  rearFaceArmed = false;
  rearFaceArmTimer = 0;
  rearFace = null;
  jumpscare = null;
  doorwayScareArmed = false;
  jumpscareCooldown = randomBetween(
    GAME_CONFIG.jumpscareFirstMin,
    GAME_CONFIG.jumpscareFirstMax
  );
  queuedStory.length = 0;
  schoolBellCooldown = GAME_CONFIG.schoolBellCooldown;
  exitDoorHintCooldown = 8 + Math.random() * 4;
  exitDoorHintSpoken = false;
  lastGuideKey = "";
  lookBackArmed = false;
  lookBackTimer = 0;
  lookBackCooldown = 14;
  farthestSouth = player.y;
  guideHintCooldown = 16;
  reachedCourtyard = false;
  reachedSouthWing = false;
  reachedExitHall = false;
  hideScarePrompt();
  posterReadIds = new Set();
  currentPoster = null;
  posterAimTimer = 0;
  lastDismissedPosterId = null;
  posterAudioCooldown = 0;
  southernBellPlayed = false;
  mapBellPlayed = false;
  paused = false;
  needsRedraw = true;
  resetHudCache();
  joystickInput = { x: 0, y: 0 };
  joystickPointer = null;
  lookPointer = null;
  crouchPointer = null;
  crouchKeyHeld = false;
  audio.reset();
  audio.setReducedScares(reducedScaresActive());
  audio.setMuted(muted);
  pointerRoles.clear();
  keys.clear();
  resetJoystickVisual();
  whisper.textContent = "";
  whisper.classList.remove("visible", "narrator");
  posterPanel.classList.add("hidden");
  shell.classList.remove("reading-poster");
  posterPrompt.textContent = "";
  posterReadButton.classList.add("hidden");
  skipCaughtButton.classList.add("hidden");
  endScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");
  escapeScreen.classList.add("hidden");
  shell.classList.remove("cinematic");
  shell.classList.remove("opening");
  startScreen.classList.add("hidden");
  running = true;
  audio.updatePositions(player, guard, exitApproach, {
    guardBlocked: !hasLineOfSight(player, guard),
    exitBlocked: !hasLineOfSight(player, exitApproach),
    dripBlocked: !hasLineOfSight(player, { x: WATER_TILES[0].x + 0.5, y: WATER_TILES[0].y + 0.5 }),
    machineBlocked: !hasLineOfSight(player, machineApproach)
  }, { machine: machineApproach });
  await audio.setActive(true);
  updateHUD();
  audio.playSchoolBell("opening", 0.6);
  queueNarration("intro", "00:17。晚自習早該散場了，隔壁座位的書包卻還掛在椅背上。", 3.2);
  queueNarration("guideStart", "南棟後門在最南邊。跟著左上角的綠箭頭走。", 8.4);
}

/* 註冊以 pointerId 分流的搖桿、視角拖曳與蹲伏按鈕 */
function bindTouchControls() {
  joystickBase.addEventListener("pointerdown", (event) => {
    if (!running || paused || joystickPointer !== null) return;
    retryPhoneFullscreen();
    event.preventDefault();
    joystickPointer = event.pointerId;
    pointerRoles.set(event.pointerId, "joystick");
    try { joystickBase.setPointerCapture(event.pointerId); } catch (error) {
      console.warn("無法擷取搖桿觸控：", error);
    }
    updateJoystick(event);
  });
  joystickBase.addEventListener("pointermove", (event) => {
    if (event.pointerId === joystickPointer) updateJoystick(event);
  });
  const releaseJoystick = (event) => {
    if (event.pointerId !== joystickPointer) return;
    pointerRoles.delete(event.pointerId);
    joystickPointer = null;
    joystickInput = { x: 0, y: 0 };
    resetJoystickVisual();
  };
  joystickBase.addEventListener("pointerup", releaseJoystick);
  joystickBase.addEventListener("pointercancel", releaseJoystick);
  joystickBase.addEventListener("lostpointercapture", releaseJoystick);

  crouchButton.addEventListener("pointerdown", (event) => {
    if (!running || paused || crouchPointer !== null) return;
    retryPhoneFullscreen();
    event.preventDefault();
    crouchPointer = event.pointerId;
    pointerRoles.set(event.pointerId, "crouch");
    try { crouchButton.setPointerCapture(event.pointerId); } catch (error) {
      console.warn("無法擷取蹲下按鈕觸控：", error);
    }
    crouchButton.classList.add("pressed");
  });
  const releaseCrouch = (event) => {
    if (event.pointerId !== crouchPointer) return;
    pointerRoles.delete(event.pointerId);
    crouchPointer = null;
    crouchButton.classList.remove("pressed");
  };
  crouchButton.addEventListener("pointerup", releaseCrouch);
  crouchButton.addEventListener("pointercancel", releaseCrouch);
  crouchButton.addEventListener("lostpointercapture", releaseCrouch);

  shell.addEventListener("pointerdown", (event) => {
    if (!running || paused || pointerRoles.has(event.pointerId)) return;
    if (event.target.closest(".controls, .top-hud, .whisper, .screen-overlay, .skip-caught-button, .escape-screen, .poster-read-button, .poster-panel, .rotate-hint")) return;
    retryPhoneFullscreen();
    if (!isCoarsePointer() && typeof shell.requestPointerLock === "function") {
      try { shell.requestPointerLock(); } catch {}
    }
    if (lookPointer !== null) return;
    event.preventDefault();
    lookPointer = event.pointerId;
    pointerRoles.set(event.pointerId, "look");
    lookLastX = event.clientX;
    try { shell.setPointerCapture(event.pointerId); } catch (error) {
      console.warn("無法擷取視角觸控：", error);
    }
  });
  shell.addEventListener("pointermove", (event) => {
    const sensitivity = GAME_CONFIG.turnSensitivity *
      (DEFAULT_VIEW_WIDTH / Math.max(1, Math.min(viewportWidth, 480)));
    if (document.pointerLockElement === shell && running && !paused) {
      player.targetYaw += event.movementX * sensitivity;
      return;
    }
    if (event.pointerId !== lookPointer) return;
    const deltaX = event.clientX - lookLastX;
    player.targetYaw += deltaX * sensitivity;
    lookLastX = event.clientX;
  });
  const releaseLook = (event) => {
    if (event.pointerId !== lookPointer) return;
    pointerRoles.delete(event.pointerId);
    lookPointer = null;
  };
  shell.addEventListener("pointerup", releaseLook);
  shell.addEventListener("pointercancel", releaseLook);
  shell.addEventListener("lostpointercapture", releaseLook);
}

/* 以實體鍵位讀取操作，避免中文輸入法把 WASD 變成 Process */
const CONTROL_CODE_MAP = Object.freeze({
  KeyW: "w",
  KeyA: "a",
  KeyS: "s",
  KeyD: "d",
  KeyQ: "q",
  KeyX: "x",
  KeyE: "e",
  KeyF: "f",
  KeyP: "p",
  KeyM: "m",
  ArrowLeft: "arrowleft",
  ArrowRight: "arrowright",
  ShiftLeft: "shift",
  ShiftRight: "shift",
  Space: " ",
  Escape: "escape"
});

function readControlKey(event) {
  if (event.code && CONTROL_CODE_MAP[event.code]) return CONTROL_CODE_MAP[event.code];
  const key = String(event.key || "").toLowerCase();
  if (key === "shift") return "shift";
  if (key === " " || key === "spacebar") return " ";
  if (key === "esc") return "escape";
  return key;
}

/* 以單組鍵盤事件支援移動、轉向與蹲下 */
function bindKeyboardControls() {
  window.addEventListener("keydown", (event) => {
    const key = readControlKey(event);
    const editable = event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName));
    if (key === "f" && !event.repeat && !editable) {
      event.preventDefault();
      toggleFullscreen();
      return;
    }
    if (running && !paused && ["w", "a", "s", "d", "q", "x", "p", "m", "arrowleft", "arrowright", "shift", " "].includes(key)) {
      event.preventDefault();
    }
    if (key === "escape" && getFullscreenElement()) {
      toggleFullscreen();
      return;
    }
    if ((key === "p" || key === "escape") && !event.repeat) {
      if (running) setPaused(key === "escape" ? true : !paused);
      return;
    }
    if (key === "m" && !event.repeat) {
      toggleMute();
      return;
    }
    if (!running || paused) return;
    if (key === "e" && !event.repeat) {
      if (currentPoster) readPoster(currentPoster);
      return;
    }
    if (["w", "a", "s", "d", "q", "x", "arrowleft", "arrowright", "shift", " "].includes(key)) {
      keys.add(key);
    }
    if (key === "shift" || key === " ") crouchKeyHeld = true;
  });
  window.addEventListener("keyup", (event) => {
    const key = readControlKey(event);
    keys.delete(key);
    if (key === "shift" || key === " ") crouchKeyHeld = false;
  });
  window.addEventListener("blur", () => {
    keys.clear();
    crouchKeyHeld = false;
    joystickPointer = null;
    lookPointer = null;
    crouchPointer = null;
    pointerRoles.clear();
    joystickInput = { x: 0, y: 0 };
    resetJoystickVisual();
    crouchButton.classList.remove("pressed");
  });
}

/* 暫停時凍結遊戲時間、輸入與環境音，回到頁面後須明確續玩 */
function setPaused(value) {
  if (!running) return;
  paused = value;
  pauseScreen.classList.toggle("hidden", !paused);
  pauseButton.setAttribute("aria-pressed", String(paused));
  pauseButton.setAttribute("aria-label", paused ? "繼續遊戲" : "暫停遊戲");
  needsRedraw = true;
  if (paused) {
    audio.cancelNarration();
    rearFace = null;
    rearFaceArmed = false;
    jumpscare = null;
    hideScarePrompt();
    lookBackArmed = false;
    keys.clear();
    joystickInput = { x: 0, y: 0 };
    joystickPointer = null;
    lookPointer = null;
    crouchPointer = null;
    crouchKeyHeld = false;
    pointerRoles.clear();
    resetJoystickVisual();
    crouchButton.classList.remove("pressed");
    closePoster();
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch {}
    }
    audio.setActive(false).catch((error) => console.error("無法淡出暫停音效：", error));
  } else {
    lastFrame = 0;
    retryPhoneFullscreen();
    audio.setActive(true).catch((error) => console.error("無法恢復遊戲音效：", error));
  }
}

/* 檢查標準與 WebKit 全螢幕 API；iPhone 上的 Chrome 與 Safari 都無法對一般元素全螢幕 */
function isFullscreenSupported() {
  const root = document.documentElement;
  const requestSupported = typeof root.requestFullscreen === "function" ||
    typeof root.webkitRequestFullscreen === "function" ||
    typeof shell.requestFullscreen === "function" ||
    typeof shell.webkitRequestFullscreen === "function";
  if (!requestSupported) return false;
  if (document.fullscreenEnabled === false) return false;
  if (typeof root.requestFullscreen !== "function" &&
      typeof shell.requestFullscreen !== "function" &&
      document.webkitFullscreenEnabled === false) {
    return false;
  }
  return true;
}

/* 取得標準或 WebKit 全螢幕元素 */
function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function isPageFullscreen() {
  const current = getFullscreenElement();
  return current === document.documentElement || current === document.body || current === shell;
}

/* 主畫面捷徑或獨立顯示模式已避開瀏覽器工具列 */
function isStandaloneDisplay() {
  return window.navigator.standalone === true ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches;
}

function isCoarsePointer() {
  return typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
}

function isIosDevice() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/* 讓遊戲外框貼齊目前可視區，瀏覽器列收合時畫面跟著放大 */
function applyVisualViewportFrame() {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  if (!viewport) {
    root.style.removeProperty("--vv-top");
    root.style.removeProperty("--vv-left");
    root.style.removeProperty("--vv-width");
    root.style.removeProperty("--vv-height");
    return;
  }
  root.style.setProperty("--vv-top", `${Math.round(viewport.offsetTop)}px`);
  root.style.setProperty("--vv-left", `${Math.round(viewport.offsetLeft)}px`);
  root.style.setProperty("--vv-width", `${Math.round(viewport.width)}px`);
  root.style.setProperty("--vv-height", `${Math.round(viewport.height)}px`);
}

function hidePlayFullscreenHint() {
  window.clearTimeout(playFullscreenHintTimer);
  playFullscreenHintTimer = 0;
  playFullscreenHint.classList.add("hidden");
}

function showPlayFullscreenHint() {
  if (isStandaloneDisplay() || isPageFullscreen()) return;
  if (!isIosDevice() && isFullscreenSupported()) return;
  playFullscreenHint.textContent = isIosDevice()
    ? "iPhone 無法由網頁隱藏工具列。點分享 → 加入主畫面，即可全螢幕遊玩。"
    : "此瀏覽器無法隱藏工具列。可將遊戲加到主畫面後再玩。";
  playFullscreenHint.classList.remove("hidden");
  window.clearTimeout(playFullscreenHintTimer);
  playFullscreenHintTimer = window.setTimeout(hidePlayFullscreenHint, 7000);
}

/* 瀏覽器允許時嘗試鎖定橫向，拒絕時不影響遊戲 */
function lockLandscape() {
  const lock = window.screen?.orientation?.lock;
  if (typeof lock !== "function") return;
  try {
    Promise.resolve(lock.call(window.screen.orientation, "landscape")).catch(() => {});
  } catch {}
}

/* iPhone 等無法真正全螢幕時，改以可視區鋪滿作為替代 */
function enterImmersiveFallback() {
  immersiveFallback = true;
  document.documentElement.classList.add("immersive-play");
  applyVisualViewportFrame();
  lockLandscape();
  showPlayFullscreenHint();
  scheduleResizeCanvas();
}

function exitImmersiveFallback() {
  immersiveFallback = false;
  document.documentElement.classList.remove("immersive-play");
  hidePlayFullscreenHint();
  scheduleResizeCanvas();
}

function requestElementFullscreen(element, hideNavigation) {
  if (!element) return null;
  if (typeof element.requestFullscreen === "function") {
    if (hideNavigation) {
      try {
        return Promise.resolve(element.requestFullscreen({ navigationUI: "hide" }))
          .catch(() => element.requestFullscreen());
      } catch {
        return element.requestFullscreen();
      }
    }
    return element.requestFullscreen();
  }
  if (typeof element.webkitRequestFullscreen === "function") {
    return element.webkitRequestFullscreen();
  }
  return null;
}

function requestPageFullscreen() {
  const hideNavigation = isCoarsePointer();
  return requestElementFullscreen(document.documentElement, hideNavigation) ||
    requestElementFullscreen(document.body, hideNavigation) ||
    requestElementFullscreen(shell, hideNavigation);
}

/* 手機尚未真正全螢幕時，下一次觸控自動再請求，不必另外點提示 */
function retryPhoneFullscreen() {
  if (!isCoarsePointer() || isStandaloneDisplay() || isPageFullscreen()) return;
  tryEnterFullscreen();
}

function watchPhoneFullscreen() {
  if (!isCoarsePointer() || isStandaloneDisplay()) return;
  window.clearTimeout(phoneFullscreenWatch);
  phoneFullscreenWatch = window.setTimeout(() => {
    if (isPageFullscreen() || isStandaloneDisplay()) {
      hidePlayFullscreenHint();
      syncFullscreenButton();
      return;
    }
    enterImmersiveFallback();
    syncFullscreenButton();
  }, 380);
}

/* 在使用者手勢期間同步請求全螢幕，失敗或不支援時改走替代模式 */
function tryEnterFullscreen() {
  if (isStandaloneDisplay()) {
    applyVisualViewportFrame();
    lockLandscape();
    scheduleResizeCanvas();
    return;
  }
  if (isPageFullscreen()) {
    lockLandscape();
    hidePlayFullscreenHint();
    return;
  }
  if (isFullscreenSupported()) {
    try {
      Promise.resolve(requestPageFullscreen()).then(() => {
        lockLandscape();
        scheduleResizeCanvas();
        hidePlayFullscreenHint();
        syncFullscreenButton();
      }).catch(() => {
        if (isCoarsePointer()) enterImmersiveFallback();
        syncFullscreenButton();
      });
      watchPhoneFullscreen();
      return;
    } catch {
      if (isCoarsePointer()) enterImmersiveFallback();
      return;
    }
  }
  if (isCoarsePointer()) enterImmersiveFallback();
}

/* 切換全螢幕或替代鋪滿模式，退出時保留目前遊戲狀態 */
function toggleFullscreen() {
  if (isPageFullscreen()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (!exit) return;
    try { Promise.resolve(exit.call(document)).catch(() => {}); } catch {}
    return;
  }
  if (immersiveFallback) {
    exitImmersiveFallback();
    syncFullscreenButton();
    return;
  }
  tryEnterFullscreen();
  syncFullscreenButton();
}

function isImmersiveActive() {
  return isPageFullscreen() || immersiveFallback || isStandaloneDisplay();
}

/* 讓 HUD 圖示與實際全螢幕或替代鋪滿狀態保持一致 */
function syncFullscreenButton() {
  const canOffer = isFullscreenSupported() || isCoarsePointer();
  fullscreenButton.classList.toggle("hidden", !canOffer);
  const active = isImmersiveActive();
  fullscreenButton.setAttribute("aria-pressed", String(active));
  fullscreenButton.setAttribute("aria-label", active ? "退出全螢幕" : "進入全螢幕");
}

/* 手機無法隱藏瀏覽器列時，提示改用加入主畫面 */
function updatePlatformHints() {
  const needsInstall = isCoarsePointer() && !isStandaloneDisplay() &&
    (isIosDevice() || !isFullscreenSupported());
  installHint.classList.toggle("hidden", !needsInstall);
  if (!needsInstall) return;
  installHint.textContent = isIosDevice()
    ? "iPhone 無法由網頁隱藏 Safari 工具列。點分享 → 加入主畫面，即可全螢幕遊玩。"
    : "此瀏覽器無法全螢幕。可將遊戲加入主畫面，以獨立視窗遊玩。";
}

/* 切換主音量，靜音狀態僅改變增益不停止遊戲模擬 */
function toggleMute() {
  muted = !muted;
  audio.setMuted(muted);
  if (muted) audio.cancelNarration();
  muteButton.setAttribute("aria-pressed", String(muted));
  muteButton.setAttribute("aria-label", muted ? "開啟聲音" : "靜音");
}

/* 固定標題預覽鏡頭，讓開場畫面只在需要時重繪走廊 */
function prepareTitlePreview() {
  player.x = GAME_CONFIG.guardStart.x - 7.5;
  player.y = GAME_CONFIG.guardStart.y;
  player.yaw = -0.25;
  player.targetYaw = 0;
  player.moving = false;
  guard.yaw = Math.PI;
  guard.targetYaw = guard.yaw;
  coldFlashTimer = 0;
  darkAfterFlashTimer = 0;
  flashlightDirty = true;
  needsRedraw = true;
}

/* 每影格推進遊戲；暫停、標題與結算畫面只在畫面失效時重繪 */
function gameLoop(timestamp) {
  if (document.hidden) {
    lastFrame = 0;
    requestAnimationFrame(gameLoop);
    return;
  }
  const delta = lastFrame ? Math.max(0, Math.min((timestamp - lastFrame) / 1000, 0.05)) : 0;
  lastFrame = timestamp;
  visualTime += delta;
  const escapePlaying = escapeSequenceTimer >= 0 && !paused;
  const idleScreen = paused || (!running && !escapePlaying);
  if ((running && !paused) || escapePlaying) elapsed += delta;
  if (running && !paused) updateScareEffects(delta);
  if (running && !paused && hitStopTimer <= 0) updateGame(delta);
  if (escapePlaying) {
    escapeSequenceTimer = Math.max(0, escapeSequenceTimer - delta);
    const progress = 1 - escapeSequenceTimer / GAME_CONFIG.escapeSequenceDuration;
    escapeCaption.textContent = progress < 0.16
      ? "門鎖喀擦鬆開。"
      : progress < 0.57
        ? "冷風和月光湧進走廊。"
        : progress < 0.84
          ? "夜色裡，校門在遠處等著。"
          : "身後的鐵門沉重闔上。";
    if (escapeSequenceTimer <= 0) completeEscapeSequence();
  }
  if (idleScreen) {
    if (needsRedraw) {
      renderFrame();
      needsRedraw = false;
    }
    requestAnimationFrame(gameLoop);
    return;
  }
  if (delta > 0) {
    averageFrameTime += (delta - averageFrameTime) * 0.06;
    resolutionTimer += delta;
    if (resolutionTimer >= 1.25) {
      resolutionTimer = 0;
      const currentFps = 1 / Math.max(0.001, averageFrameTime);
      const previousScale = renderScale;
      if (currentFps < GAME_CONFIG.fpsTargetLow) {
        const reduction = currentFps < 30 ? 0.16 : currentFps < 45 ? 0.12 : 0.08;
        renderScale = Math.max(GAME_CONFIG.renderScaleMin, renderScale - reduction);
      } else if (currentFps > GAME_CONFIG.fpsTargetHigh) {
        renderScale = Math.min(GAME_CONFIG.renderScaleMax, renderScale + 0.025);
      }
      if (Math.abs(previousScale - renderScale) > 0.001) {
        RAY_STEP = renderScale < 0.4 ? 6 : renderScale < 0.72 ? 4 : renderScale < 0.95 ? 2 : 1;
        FLOOR_STEP = renderScale < 0.4 ? 6 : renderScale < 0.72 ? 4 : 2;
        resizeRenderBuffer();
      }
    }
  }
  renderFrame();
  requestAnimationFrame(gameLoop);
}

/* 安裝頁面鎖定、音訊手勢、視窗切換與遊戲開始流程 */
function initialize() {
  shell.classList.add("opening");
  resizeCanvas();
  createTextures();
  createPosterTextures();
  guardSprites = createGuardSprites();
  rearFaceSprites = createRearFaceSprites();
  prepareTitlePreview();
  bindTouchControls();
  bindKeyboardControls();
  updateOpeningRecord();
  const syncViewportFrame = () => {
    if (immersiveFallback || isStandaloneDisplay()) applyVisualViewportFrame();
    scheduleResizeCanvas();
  };
  window.addEventListener("resize", syncViewportFrame);
  window.addEventListener("orientationchange", syncViewportFrame);
  window.visualViewport?.addEventListener("resize", syncViewportFrame);
  window.visualViewport?.addEventListener("scroll", syncViewportFrame);
  document.addEventListener("fullscreenchange", () => {
    syncFullscreenButton();
    window.requestAnimationFrame(resizeCanvas);
  });
  document.addEventListener("webkitfullscreenchange", () => {
    syncFullscreenButton();
    window.requestAnimationFrame(resizeCanvas);
  });
  if (isStandaloneDisplay()) {
    document.documentElement.classList.add("immersive-play");
    applyVisualViewportFrame();
  }
  syncFullscreenButton();
  updatePlatformHints();
  window.addEventListener("orientationchange", updatePlatformHints);
  rotateHintDismiss.addEventListener("click", () => {
    rotateHint.classList.add("dismissed");
  });
  fullscreenButton.addEventListener("click", () => {
    audio.playUiClick();
    toggleFullscreen();
  });
  pauseButton.addEventListener("click", () => {
    audio.playUiClick();
    setPaused(!paused);
  });
  muteButton.addEventListener("click", () => {
    audio.playUiClick();
    toggleMute();
  });
  resumeButton.addEventListener("click", () => {
    audio.playUiClick();
    tryEnterFullscreen();
    setPaused(false);
  });
  pauseRestartButton.addEventListener("click", async () => {
    audio.playUiClick();
    tryEnterFullscreen();
    try { await resetGame(); } catch (error) {
      console.error("重新開始時無法恢復音訊：", error);
    }
  });
  posterReadButton.addEventListener("click", () => {
    audio.playUiClick();
    readPoster(currentPoster);
  });
  posterCloseButton.addEventListener("click", () => {
    audio.playUiClick();
    closePoster();
  });
  skipEscapeButton.addEventListener("click", () => {
    audio.playUiClick();
    completeEscapeSequence();
  });
  skipCaughtButton.addEventListener("click", () => {
    audio.playUiClick();
    caughtSequenceTimer = 0;
    finishGame(false);
  });
  document.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("touchmove", (event) => {
    const scrollableOverlay = [startScreen, endScreen, pauseScreen].some((screen) =>
      screen.contains(event.target) && screen.scrollHeight > screen.clientHeight);
    if (scrollableOverlay) return;
    event.preventDefault();
  }, { passive: false });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (running) setPaused(true);
      else {
        audio.cancelNarration();
        audio.setActive(false).catch((error) => console.error("無法淡出分頁音效：", error));
      }
    }
  });
  const updateScarePreference = () => {
    reducedScaresEnabled = scareToggle.checked;
    audio.setReducedScares(reducedScaresEnabled);
  };
  scareToggle.addEventListener("change", updateScarePreference);
  updateScarePreference();

  startButton.addEventListener("pointerdown", () => {
    tryEnterFullscreen();
    syncFullscreenButton();
  });
  startButton.addEventListener("click", async () => {
    startButton.disabled = true;
    try {
      tryEnterFullscreen();
      syncFullscreenButton();
      await audio.start();
      audio.playUiClick();
      await resetGame();
      startButton.blur();
    } catch (error) {
      console.error("無法啟動遊戲音效：", error);
      startButton.textContent = "音效無法啟動，請確認瀏覽器權限後重試";
      startButton.disabled = false;
    }
  });
  restartButton.addEventListener("click", async () => {
    audio.playUiClick();
    tryEnterFullscreen();
    try {
      await resetGame();
    } catch (error) {
      console.error("無法恢復遊戲音效：", error);
    }
  });
  shareStoryButton.addEventListener("click", () => {
    audio.playUiClick();
    shareStoryCard();
  });
  shareLinkButton.addEventListener("click", () => {
    audio.playUiClick();
    shareGameLink();
  });
  requestAnimationFrame(gameLoop);
}

initialize();
