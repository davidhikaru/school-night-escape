/* 原創臺灣高中合院地圖、區域地標與遊戲平衡參數 */
export const MAP_COLUMNS = 43;
export const MAP_ROWS = 37;

/* 地圖圖例：# 牆、. 走廊、D 教室門、V 氣窗、P 柱、H 花台／櫃、W 水滴、M 機台、E 逃生門 */
/* 分區讀圖：第 2–8 列為北棟；第 10–24 列含中庭與東西迴廊；第 26–33 列為南棟；第 34–36 列接後門逃生通道。 */
export const MAP_LAYOUT = Object.freeze([
  "###########################################",
  "#...V.......V.......V.......V.......V.....#",
  "#........#.......#.......#.......#........#",
  "#........#.......#.......#.......#........#",
  "#........#.......#.......#.......#........#",
  "#.###D#######D#######D#######D#######D###.#",
  "#..H......................................#",
  "#" + ".".repeat(38) + "H..#",
  "#.........................................#",
  "#####.###############.###############.#####",
  "##.......................................##",
  "##.......................................##",
  "##.......................................##",
  "##.....H..#.....................#........##",
  "##........#..P......P......P....#...H....##",
  "##.......................................##",
  "##........#......H..............#........##",
  "##........#.............H.......#........##",
  "##.....H..#.....................#........##",
  "##........#..P......P......P....#........##",
  "##.......................................##",
  "##........#....P.........P......#...H....##",
  "##..H.....#.....................#........##",
  "##....................................H..##",
  "##.......................................##",
  "#####.###############.###############.#####",
  "##.......................................##",
  "##........#...........#.........#........##",
  "##........#...........#.........#........##",
  "##........#...........#.........#........##",
  "#####D#########D###########D#######D#.#####",
  "##..W....................................##",
  "##.........H..................H.......M..##",
  "##.......................................##",
  "#####################E#####################",
  "###################.....###################",
  "###########################################"
]);

/* 檢查地圖尺寸與字元，避免修改動線時悄悄破壞射線索引 */
function parseMap(layout) {
  if (layout.length !== MAP_ROWS) throw new Error(`地圖高度必須是 ${MAP_ROWS} 格。`);
  const allowed = new Set(["#", ".", "D", "V", "P", "H", "W", "M", "E"]);
  return layout.map((row, y) => {
    if (row.length !== MAP_COLUMNS) throw new Error(`地圖第 ${y + 1} 列寬度必須是 ${MAP_COLUMNS} 格。`);
    const tiles = Array.from(row);
    for (const tile of tiles) {
      if (!allowed.has(tile)) throw new Error(`地圖第 ${y + 1} 列含有未知磁磚「${tile}」。`);
    }
    return Object.freeze(tiles);
  });
}

export const TILE_MAP = Object.freeze(parseMap(MAP_LAYOUT));

/* 由磁磚種類掃描座標，讓玩法、音場與畫面不各自維護地圖位置 */
export function scanTiles(map, tileCode) {
  const matches = [];
  for (let y = 0; y < map.length; y += 1) {
    for (let x = 0; x < map[y].length; x += 1) {
      if (map[y][x] === tileCode) matches.push(Object.freeze({ x, y }));
    }
  }
  return Object.freeze(matches);
}

/* 從 ASCII 地圖擷取唯一出口，並驗證特殊地標數量 */
function findUniqueTile(tiles, label) {
  if (tiles.length !== 1) throw new Error(`地圖必須且只能設定一個${label}。`);
  return tiles[0];
}

export const EXIT_TILE = findUniqueTile(scanTiles(TILE_MAP, "E"), "逃生門");
export const WATER_TILES = scanTiles(TILE_MAP, "W");
export const MACHINE_TILES = scanTiles(TILE_MAP, "M");
export const HIDE_TILES = scanTiles(TILE_MAP, "H");
export const PILLAR_TILES = scanTiles(TILE_MAP, "P");
if (WATER_TILES.length === 0 || MACHINE_TILES.length === 0) {
  throw new Error("地圖必須同時包含水滴與機台音源地標。");
}

/* 以牆面磁磚與朝向定位線索，海報面向走廊且不會浮在地圖中 */
export const WALL_POSTERS = Object.freeze([
  Object.freeze({
    id: "evening-rules",
    tileX: 9, tileY: 2, side: "west",
    title: "晚自習管理公告",
    text: "22:00 後全棟熄燈鎖門，逗留者由教官清點。請勿在走廊奔跑。"
  }),
  Object.freeze({
    id: "broadcast-notice",
    tileX: 18, tileY: 5, side: "south",
    title: "停用廣播室通告",
    text: "自動報時鐘聲異常。聽見響鈴時，請蹲低並保持安靜。"
  }),
  Object.freeze({
    id: "classroom-note",
    tileX: 10, tileY: 13, side: "west",
    title: "三年二班值日備忘",
    text: "最後一堂自習後，沒人承認看見班長離校。桌上只留著一張寫有「別跑」的便條。"
  }),
  Object.freeze({
    id: "faded-map",
    tileX: 32, tileY: 16, side: "east",
    title: "校園避難平面圖（褪色）",
    text: "夜間緊急出口位於南棟後門。沿著走廊往南，避開亮燈的巡查路線。"
  }),
  Object.freeze({
    id: "club-poster",
    tileX: 10, tileY: 27, side: "west",
    title: "破損的舊社團海報",
    text: "褪色字跡：別踩到亮燈的走廊。南側鐵門沒有完全鎖死。"
  }),
  Object.freeze({
    id: "handwritten-note",
    tileX: 22, tileY: 30, side: "south",
    title: "手寫避難紙條",
    text: "我從南棟後門出去過了。教官只在亮處轉，別讓腳步替你回答。"
  }),
  Object.freeze({
    id: "night-exit",
    tileX: 19, tileY: 34, side: "north",
    title: "夜間緊急出口",
    text: "南棟後門。出口就在前方，門外的變壓器仍有微弱電流聲。"
  })
]);

/* 全域固定平衡參數，不依開場選項切換數值 */
export const GAME_CONFIG = Object.freeze({
  playerStart: Object.freeze({ x: 21.5, y: 7.5, yaw: Math.PI }),
  guardStart: Object.freeze({ x: 37.5, y: 7.5, yaw: Math.PI }),
  guardPatrolRoute: Object.freeze([
    Object.freeze({ x: 37.5, y: 7.5 }),
    Object.freeze({ x: 37.5, y: 18.5 }),
    Object.freeze({ x: 37.5, y: 28.5 }),
    Object.freeze({ x: 26.5, y: 31.5 }),
    Object.freeze({ x: 8.5, y: 31.5 }),
    Object.freeze({ x: 5.5, y: 20.5 }),
    Object.freeze({ x: 5.5, y: 11.5 }),
    Object.freeze({ x: 21.5, y: 7.5 })
  ]),
  playerSlowSpeed: 1.12,
  playerWalkSpeed: 2.45,
  playerSprintSpeed: 3.35,
  playerCrouchSpeed: 0.78,
  playerRadius: 0.2,
  slowNoise: 0.13,
  fastNoiseThreshold: 0.48,
  fastNoiseRadius: 4.7,
  sprintNoiseRadius: 7.5,
  crouchNoise: 0.1,
  exitRadius: 1.28,
  exitGuardClearance: 1.45,
  lightGridResolution: 6,
  flashlightRange: 9.3,
  flashlightAngle: Math.PI / 3,
  fov: Math.PI / 3,
  crouchFovScale: 0.9,
  eyeHeightStand: 0.62,
  eyeHeightCrouch: 0.36,
  wallHeight: 1.72,
  ceilingHeight: 1.95,
  turnSensitivity: 0.0031,
  keyboardTurnSpeed: 1.8,
  bobAmount: 0.035,
  staminaDrain: 0.82,
  sprintStaminaDrain: 1.18,
  staminaRecovery: 0.42,
  staminaExhaustionTime: 1.8,
  maxStamina: 4.4,
  guardSpeed: 1.22,
  investigateSpeed: 2.02,
  alertSpeed: 2.72,
  searchSpeed: 1.32,
  guardVisionDistance: 9.4,
  guardVisionAngle: Math.PI / 3.35,
  guardCrouchVisionDistance: 3.6,
  guardCatchDistance: 0.85,
  detectionDecay: 0.92,
  detectionCaughtThreshold: 2.2,
  searchDuration: 2.8,
  stopListenDuration: 1.5,
  stopListenCooldownMin: 11,
  stopListenCooldownMax: 19,
  coldFlashIntervalMin: 27,
  coldFlashIntervalMax: 43,
  spotJumpscareCooldown: 8,
  spotJumpscareRange: 3.4,
  alertWarningDistance: 3.2,
  tensionTriggerThreshold: 0.72,
  tensionRiseBase: 0.006,
  tensionTimeRampStart: 38,
  tensionCornerRise: 0.016,
  tensionNearMissRise: 0.035,
  tensionSoundRise: 0.02,
  tensionRecovery: 0.009,
  tensionQuietMin: 6,
  tensionQuietMax: 12,
  tensionRestMin: 18,
  tensionRestMax: 30,
  echoFootstepCooldownMin: 18,
  echoFootstepCooldownMax: 30,
  echoFootstepChance: 0.28,
  powerCutCooldownMin: 29,
  powerCutCooldownMax: 46,
  powerCutChance: 0.42,
  powerCutDurationMin: 6,
  powerCutDurationMax: 10,
  nearMissDistance: 4.5,
  nearMissMinimumDistance: 1.5,
  nearMissDurationMin: 2,
  nearMissDurationMax: 4,
  nearMissCooldownMin: 20,
  nearMissCooldownMax: 32,
  caughtSequenceDuration: 2.6,
  escapeSequenceDuration: 3.5,
  guardStepIntervals: Object.freeze({
    PATROL: 0.62,
    INVESTIGATE: 0.45,
    SEARCH: 0.55,
    ALERT: 0.31
  }),
  renderScaleMin: 0.32,
  renderScaleMax: 1.35,
  renderScaleStart: 0.68,
  fpsTargetLow: 50,
  fpsTargetHigh: 57,
  fogTableStepsPerTile: 64,
  hideRadius: 0.92,
  radioCooldown: 7.5,
  phantomCooldownMin: 26,
  phantomCooldownMax: 44,
  doorRattleCooldownMin: 8,
  doorRattleCooldownMax: 14,
  exitDoorHintCooldownMin: 11,
  exitDoorHintCooldownMax: 17,
  phantomLookDuration: 0.25,
  phantomDistanceLimit: 4.5,
  rearFaceTurnWindow: 0.9,
  rearFaceTurnThreshold: 1.85,
  rearFaceArmTension: 0.28,
  rearFaceArmDuration: 8,
  rearFaceInitialCooldownMin: 10,
  rearFaceInitialCooldownMax: 16,
  rearFaceCooldownMin: 18,
  rearFaceCooldownMax: 28,
  rearFaceDirectChance: 0.46,
  rearFaceSwingDuration: 0.08,
  rearFaceHoldMin: 0.55,
  rearFaceHoldMax: 0.82,
  rearFaceBlackoutDuration: 0.12,
  jumpscareCooldownMin: 16,
  jumpscareCooldownMax: 26,
  jumpscareFirstMin: 11,
  jumpscareFirstMax: 18,
  jumpscareDuration: 0.92,
  jumpscareDoorChance: 0.34,
  jumpscarePhantomChance: 0.5,
  hidingWhisperChance: 0.055,
  schoolBellCooldown: 36,
  ambientLight: 0.12,
  fogStrength: 0.3,
  fogFalloff: 0.92,
  nearVision: 0.18,
  nearVisionRange: 3.2
});
