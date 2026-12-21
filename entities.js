/* 第一人稱玩家、教官狀態機、碰撞與共用 DDA 視線 */
import { EXIT_TILE, GAME_CONFIG, HIDE_TILES, MAP_COLUMNS, MAP_ROWS, TILE_MAP } from "./config.js";

const EXIT_POSITION = Object.freeze({ x: EXIT_TILE.x + 0.5, y: EXIT_TILE.y + 0.5 });
const EXIT_APPROACH = Object.freeze({ x: EXIT_TILE.x + 0.5, y: EXIT_TILE.y - 0.5 });

const MAP_SIZE = MAP_COLUMNS * MAP_ROWS;
const PATH_CACHE_LIMIT = 512;
const pathCache = new Map();
const pathCosts = new Int16Array(MAP_SIZE);
const pathParents = new Int32Array(MAP_SIZE);
const pathClosed = new Uint8Array(MAP_SIZE);
const PATH_DIRECTIONS = Object.freeze([
  Object.freeze([1, 0]),
  Object.freeze([-1, 0]),
  Object.freeze([0, 1]),
  Object.freeze([0, -1])
]);

/* 只把牆、立柱、實體門板與裝飾門窗視為阻擋磁磚 */
export function isSolidTile(x, y) {
  if (x < 0 || y < 0 || x >= MAP_COLUMNS || y >= MAP_ROWS) return true;
  const tile = TILE_MAP[y][x];
  return tile === "#" || tile === "P" || tile === "H" || tile === "M" ||
    tile === "E" || tile === "D" || tile === "V";
}

const LOS_RAY = {
  distance: 0,
  side: 0,
  mapX: 0,
  mapY: 0,
  hitX: 0,
  hitY: 0,
  wallU: 0,
  tile: ".",
  hit: false
};

/* 建立可重用的射線結果物件，避免熱路徑每幀配置新物件 */
export function createRayHit() {
  return {
    distance: 0,
    side: 0,
    mapX: 0,
    mapY: 0,
    hitX: 0,
    hitY: 0,
    wallU: 0,
    tile: ".",
    hit: false
  };
}

/* 使用 DDA 逐格尋找最近的牆面，供渲染、遮擋與 AI 共用 */
export function castRay(origin, angle, maxDistance = 40, out = null) {
  const result = out || createRayHit();
  const directionX = Math.cos(angle);
  const directionY = Math.sin(angle);
  let mapX = Math.floor(origin.x);
  let mapY = Math.floor(origin.y);
  const deltaX = directionX === 0 ? Infinity : Math.abs(1 / directionX);
  const deltaY = directionY === 0 ? Infinity : Math.abs(1 / directionY);
  const stepX = directionX < 0 ? -1 : 1;
  const stepY = directionY < 0 ? -1 : 1;
  let sideDistanceX = directionX < 0 ? (origin.x - mapX) * deltaX : (mapX + 1 - origin.x) * deltaX;
  let sideDistanceY = directionY < 0 ? (origin.y - mapY) * deltaY : (mapY + 1 - origin.y) * deltaY;
  let side = 0;
  let distance = 0;
  let tile = ".";

  for (let step = 0; step < 160; step += 1) {
    if (sideDistanceX < sideDistanceY) {
      distance = sideDistanceX;
      sideDistanceX += deltaX;
      mapX += stepX;
      side = 0;
    } else {
      distance = sideDistanceY;
      sideDistanceY += deltaY;
      mapY += stepY;
      side = 1;
    }
    if (distance > maxDistance) break;
    tile = mapY < 0 || mapX < 0 || mapY >= MAP_ROWS || mapX >= MAP_COLUMNS
      ? "#"
      : TILE_MAP[mapY][mapX];
    if (isSolidTile(mapX, mapY)) {
      const hitX = origin.x + directionX * distance;
      const hitY = origin.y + directionY * distance;
      result.distance = distance;
      result.side = side;
      result.mapX = mapX;
      result.mapY = mapY;
      result.hitX = hitX;
      result.hitY = hitY;
      result.wallU = side === 0 ? hitY - Math.floor(hitY) : hitX - Math.floor(hitX);
      result.tile = tile;
      result.hit = true;
      return result;
    }
  }

  result.distance = maxDistance;
  result.side = side;
  result.mapX = mapX;
  result.mapY = mapY;
  result.hitX = origin.x + directionX * maxDistance;
  result.hitY = origin.y + directionY * maxDistance;
  result.wallU = 0;
  result.tile = tile;
  result.hit = false;
  return result;
}

/* 以最近牆面距離判斷兩個世界座標之間是否有遮擋 */
export function hasLineOfSight(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.001) return true;
  const ray = castRay(from, Math.atan2(dy, dx), distance + 0.025, LOS_RAY);
  return !ray.hit || ray.distance >= distance - 0.035;
}

/* 以小型二元堆積佇列維持 A* 的最低估價節點 */
function heapPush(heap, node) {
  let index = heap.length;
  heap.push(node);
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (heap[parent].score <= node.score) break;
    heap[index] = heap[parent];
    index = parent;
  }
  heap[index] = node;
}

/* 取出 A* 佇列中估價最低的節點 */
function heapPop(heap) {
  const first = heap[0];
  const last = heap.pop();
  if (heap.length > 0) {
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      if (left >= heap.length) break;
      const child = right < heap.length && heap[right].score < heap[left].score ? right : left;
      if (heap[child].score >= last.score) break;
      heap[index] = heap[child];
      index = child;
    }
    heap[index] = last;
  }
  return first;
}

/* 以一維整數索引與曼哈頓距離 A* 尋路，並快取靜態磁磚路線 */
export function findPath(start, target) {
  const startX = Math.floor(start.x);
  const startY = Math.floor(start.y);
  const targetX = Math.floor(target.x);
  const targetY = Math.floor(target.y);
  if (isSolidTile(targetX, targetY) || isSolidTile(startX, startY)) return [];
  const startIndex = startY * MAP_COLUMNS + startX;
  const targetIndex = targetY * MAP_COLUMNS + targetX;
  const cacheKey = startIndex * MAP_SIZE + targetIndex;
  const cachedPath = pathCache.get(cacheKey);
  if (cachedPath) {
    if (cachedPath.length && Math.hypot(cachedPath[cachedPath.length - 1].x - target.x, cachedPath[cachedPath.length - 1].y - target.y) > 0.08) {
      return cachedPath.concat([{ x: target.x, y: target.y }]);
    }
    return cachedPath;
  }
  if (startIndex === targetIndex) {
    return Math.hypot(target.x - start.x, target.y - start.y) > 0.08
      ? [{ x: target.x, y: target.y }]
      : [];
  }

  const costs = pathCosts;
  const parents = pathParents;
  const closed = pathClosed;
  costs.fill(32767);
  parents.fill(-1);
  closed.fill(0);
  const open = [];
  costs[startIndex] = 0;
  heapPush(open, { index: startIndex, score: Math.abs(targetX - startX) + Math.abs(targetY - startY) });

  while (open.length > 0) {
    const current = heapPop(open).index;
    if (closed[current]) continue;
    if (current === targetIndex) break;
    closed[current] = 1;
    const x = current % MAP_COLUMNS;
    const y = Math.floor(current / MAP_COLUMNS);
    for (const [dx, dy] of PATH_DIRECTIONS) {
      const nextX = x + dx;
      const nextY = y + dy;
      if (isSolidTile(nextX, nextY)) continue;
      const nextIndex = nextY * MAP_COLUMNS + nextX;
      if (closed[nextIndex]) continue;
      const nextCost = costs[current] + 1;
      if (nextCost >= costs[nextIndex]) continue;
      costs[nextIndex] = nextCost;
      parents[nextIndex] = current;
      const heuristic = Math.abs(targetX - nextX) + Math.abs(targetY - nextY);
      heapPush(open, { index: nextIndex, score: nextCost + heuristic });
    }
  }

  if (parents[targetIndex] === -1) return [];
  const path = [];
  let cursor = targetIndex;
  while (cursor !== startIndex && cursor !== -1) {
    path.push({ x: (cursor % MAP_COLUMNS) + 0.5, y: Math.floor(cursor / MAP_COLUMNS) + 0.5 });
    cursor = parents[cursor];
  }
  path.reverse();
  cachePath(cacheKey, path);
  if (path.length && Math.hypot(path[path.length - 1].x - target.x, path[path.length - 1].y - target.y) > 0.08) {
    path.push({ x: target.x, y: target.y });
  }
  return path;
}

/* 限制快取容量，避免巡邏時逐漸保留整張路徑表 */
function cachePath(key, path) {
  if (pathCache.size >= PATH_CACHE_LIMIT && !pathCache.has(key)) {
    pathCache.delete(pathCache.keys().next().value);
  }
  pathCache.set(key, path.slice());
}

/* 建立採用固定數值的第一人稱玩家狀態 */
export function createPlayer() {
  return {
    x: GAME_CONFIG.playerStart.x,
    y: GAME_CONFIG.playerStart.y,
    yaw: GAME_CONFIG.playerStart.yaw,
    targetYaw: GAME_CONFIG.playerStart.yaw,
    eyeHeight: GAME_CONFIG.eyeHeightStand,
    fov: GAME_CONFIG.fov,
    crouching: false,
    crouchRequested: false,
    moving: false,
    moveIntensity: 0,
    noise: 0,
    stamina: GAME_CONFIG.maxStamina,
    maxStamina: GAME_CONFIG.maxStamina,
    exhaustionTimer: 0,
    breathTimer: 0,
    bobPhase: 0,
    sprinting: false,
    hidden: false
  };
}

/* 產生教官巡邏路徑、動態警戒等級與平滑轉向資料 */
export function createGuard() {
  return {
    x: GAME_CONFIG.guardStart.x,
    y: GAME_CONFIG.guardStart.y,
    yaw: GAME_CONFIG.guardStart.yaw,
    targetYaw: GAME_CONFIG.guardStart.yaw,
    alertLevel: 0,
    state: "PATROL",
    patrolIndex: 0,
    path: [],
    pathIndex: 0,
    returningToPatrol: false,
    inspectTimer: 0,
    alertLostTimer: 0,
    alertPathTimer: 0,
    detection: 0,
    lastKnown: null,
    moving: false,
    searchStarted: false,
    searchTimer: 0,
    searchElapsed: 0,
    searchCallTimer: 1.8 + Math.random() * 1.4,
    searchCall: false,
    searchYaw: 0,
    stopListenTimer: 0,
    stopListenCooldown: GAME_CONFIG.stopListenCooldownMin +
      Math.random() * (GAME_CONFIG.stopListenCooldownMax - GAME_CONFIG.stopListenCooldownMin),
    stopListenYaw: 0,
    nearMissTimer: 0,
    nearMissDuration: 0,
    nearMissYaw: 0,
    nearMissCooldown: GAME_CONFIG.nearMissCooldownMin +
      Math.random() * (GAME_CONFIG.nearMissCooldownMax - GAME_CONFIG.nearMissCooldownMin),
    nearMissWhisperPlayed: false
  };
}

/* 將角色碰撞圓與附近的牆面或柱子逐格比對 */
export function collidesAt(x, y, radius = GAME_CONFIG.playerRadius) {
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let tileY = minY; tileY <= maxY; tileY += 1) {
    for (let tileX = minX; tileX <= maxX; tileX += 1) {
      if (!isSolidTile(tileX, tileY)) continue;
      const nearestX = Math.max(tileX, Math.min(x, tileX + 1));
      const nearestY = Math.max(tileY, Math.min(y, tileY + 1));
      if ((x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2) return true;
    }
  }
  return false;
}

/* 以 DDA 視線、距離與蹲姿判斷教官能否察覺玩家 */
export function canGuardSeePlayer(guard, player) {
  const dx = player.x - guard.x;
  const dy = player.y - guard.y;
  const distance = Math.hypot(dx, dy);
  const level = Math.max(0, guard.alertLevel || 0);
  const visionLimit = player.crouching
    ? GAME_CONFIG.guardCrouchVisionDistance + level * 0.3
    : GAME_CONFIG.guardVisionDistance + level * 0.55;
  const lightRange = GAME_CONFIG.flashlightRange + level * 0.25;
  if (distance > Math.min(visionLimit, lightRange)) return false;
  const angle = Math.atan2(dy, dx);
  const difference = Math.atan2(Math.sin(angle - guard.yaw), Math.cos(angle - guard.yaw));
  const baseCone = Math.min(GAME_CONFIG.flashlightAngle, GAME_CONFIG.guardVisionAngle);
  const cone = Math.min(baseCone + level * 0.07, Math.PI * 0.48);
  if (Math.abs(difference) > cone / 2) return false;
  return hasLineOfSight(guard, player);
}

/* 玩家已貼近後門時視為抵達出口，避免被堵在門前卻無法離開 */
function playerReachedExit(player) {
  return Math.hypot(player.x - EXIT_POSITION.x, player.y - EXIT_POSITION.y) <= GAME_CONFIG.exitRadius;
}

/* 把追逐或搜查目標從後門門口拉開，避免教官站死唯一出口 */
function keepClearOfExit(target) {
  const distance = Math.hypot(target.x - EXIT_APPROACH.x, target.y - EXIT_APPROACH.y);
  if (distance >= GAME_CONFIG.exitGuardClearance) return target;
  return {
    x: target.x,
    y: Math.min(target.y, EXIT_APPROACH.y - GAME_CONFIG.exitGuardClearance)
  };
}

/* 設定路徑並處理起點與目標位於同一磁磚的短距離情況 */
function setGuardPath(guard, target) {
  const clearTarget = keepClearOfExit(target);
  const path = findPath(guard, clearTarget);
  if (!path.length && Math.hypot(clearTarget.x - guard.x, clearTarget.y - guard.y) > 0.08) return false;
  guard.path = path;
  guard.pathIndex = 0;
  return true;
}

/* 讓教官沿著可行走格線返回最近的巡邏路徑點 */
function returnToNearestPatrol(guard) {
  const ranked = GAME_CONFIG.guardPatrolRoute
    .map((waypoint, index) => ({
      index,
      waypoint,
      distance: Math.hypot(guard.x - waypoint.x, guard.y - waypoint.y)
    }))
    .sort((left, right) => left.distance - right.distance);

  for (const candidate of ranked) {
    const path = findPath(guard, candidate.waypoint);
    if (!path.length && candidate.distance > 0.08) continue;
    guard.patrolIndex = candidate.index;
    guard.path = path;
    guard.pathIndex = 0;
    guard.returningToPatrol = true;
    guard.state = "INVESTIGATE";
    return;
  }

  guard.state = "PATROL";
  guard.path = [];
  guard.pathIndex = 0;
}

/* 接收玩家噪音並設定查探目標，尋路失敗時安全退回巡邏 */
export function reportNoise(guard, source, radius) {
  if (guard.state === "CAUGHT" || guard.state === "ALERT") return false;
  if (Math.hypot(guard.x - source.x, guard.y - source.y) > radius) return false;
  if (guard.state === "INVESTIGATE" && guard.lastKnown &&
      Math.hypot(guard.lastKnown.x - source.x, guard.lastKnown.y - source.y) < 0.42) return true;
  if (!setGuardPath(guard, source)) {
    returnToNearestPatrol(guard);
    return false;
  }
  guard.state = "INVESTIGATE";
  guard.returningToPatrol = false;
  guard.searchStarted = false;
  guard.lastKnown = { x: source.x, y: source.y };
  guard.inspectTimer = 2.6;
  return true;
}

/* 依角色面向與移動向量做角度插值，避免教官硬轉 */
function steerToward(guard, x, y, delta) {
  const angle = Math.atan2(y - guard.y, x - guard.x);
  steerToAngle(guard, angle, delta);
}

/* 以最短角度平滑調整教官的朝向 */
function steerToAngle(guard, angle, delta) {
  guard.targetYaw = angle;
  const difference = Math.atan2(
    Math.sin(guard.targetYaw - guard.yaw),
    Math.cos(guard.targetYaw - guard.yaw)
  );
  guard.yaw += difference * (1 - Math.exp(-delta * 7.5));
}

/* 沿路徑前進一小段並在碰撞時退回安全巡邏 */
function followGuardPath(guard, delta, speed) {
  const target = guard.path[guard.pathIndex];
  if (!target) {
    guard.moving = false;
    return false;
  }
  const dx = target.x - guard.x;
  const dy = target.y - guard.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.075) {
    guard.pathIndex += 1;
    if (guard.pathIndex >= guard.path.length) {
      guard.path = [];
      guard.pathIndex = 0;
      guard.moving = false;
      return true;
    }
    return false;
  }

  steerToward(guard, target.x, target.y, delta);
  const step = Math.min(distance, speed * delta);
  const oldX = guard.x;
  const oldY = guard.y;
  const nextX = guard.x + (dx / distance) * step;
  const nextY = guard.y + (dy / distance) * step;
  if (!collidesAt(nextX, guard.y, 0.19)) guard.x = nextX;
  if (!collidesAt(guard.x, nextY, 0.19)) guard.y = nextY;
  const moved = Math.hypot(guard.x - oldX, guard.y - oldY);
  guard.moving = moved > 0;
  if (delta > 0 && moved < Math.min(0.001, step * 0.15)) {
    returnToNearestPatrol(guard);
  }
  return false;
}

/* 推進四階段 AI，近距離直射時蹲下也會逐漸被發現 */
export function updateGuard(guard, player, delta) {
  if (guard.state === "CAUGHT") return;
  if (playerReachedExit(player)) return;
  guard.searchCall = false;
  const exitDistance = Math.hypot(guard.x - EXIT_APPROACH.x, guard.y - EXIT_APPROACH.y);
  if (exitDistance < GAME_CONFIG.exitGuardClearance &&
      guard.state !== "ALERT" &&
      !canGuardSeePlayer(guard, player)) {
    returnToNearestPatrol(guard);
  }
  guard.nearMissCooldown = Math.max(0, guard.nearMissCooldown - delta);
  const distance = Math.hypot(player.x - guard.x, player.y - guard.y);
  const visible = canGuardSeePlayer(guard, player);
  const previousState = guard.state;
  if (!visible) {
    guard.detection = Math.max(0, guard.detection - GAME_CONFIG.detectionDecay * delta);
  }

  if (guard.state === "NEAR_MISS") {
    if (!player.hidden || player.moving) {
      guard.state = visible ? "ALERT" : "SEARCH";
      guard.alertLostTimer = 0;
      if (visible) {
        guard.detection = Math.max(guard.detection, 0.18);
      } else {
        guard.searchStarted = false;
        guard.searchElapsed = 0;
        guard.searchTimer = GAME_CONFIG.searchDuration;
        guard.searchCallTimer = 1.3 + Math.random() * 1.4;
        guard.searchYaw = guard.yaw;
        guard.path = [];
        guard.pathIndex = 0;
        guard.lastKnown = { x: player.x, y: player.y };
      }
      return;
    }
    guard.nearMissTimer -= delta;
    guard.moving = false;
    const sweep = Math.sin((guard.nearMissDuration - guard.nearMissTimer) * 1.35) * 0.34;
    steerToAngle(guard, guard.nearMissYaw + sweep, delta);
    if (guard.nearMissTimer <= 0) {
      guard.state = "PATROL";
      returnToNearestPatrol(guard);
    }
    return;
  }

  if (player.hidden && !player.moving && distance >= GAME_CONFIG.nearMissMinimumDistance &&
      distance <= GAME_CONFIG.nearMissDistance && guard.nearMissCooldown <= 0 &&
      guard.state !== "ALERT") {
    guard.state = "NEAR_MISS";
    guard.nearMissDuration = GAME_CONFIG.nearMissDurationMin +
      Math.random() * (GAME_CONFIG.nearMissDurationMax - GAME_CONFIG.nearMissDurationMin);
    guard.nearMissTimer = guard.nearMissDuration;
    guard.nearMissYaw = Math.atan2(player.y - guard.y, player.x - guard.x);
    guard.nearMissCooldown = GAME_CONFIG.nearMissCooldownMin +
      Math.random() * (GAME_CONFIG.nearMissCooldownMax - GAME_CONFIG.nearMissCooldownMin);
    guard.moving = false;
    return;
  }

  if (visible) {
    guard.lastKnown = { x: player.x, y: player.y };
    guard.state = "ALERT";
    guard.alertLostTimer = 0;
    guard.alertPathTimer -= delta;
    const level = Math.max(0, guard.alertLevel || 0);
    const proximity = distance < GAME_CONFIG.guardCatchDistance
      ? 1.72
      : distance < 3.2 ? 1.18 : 0.86;
    const crouchScale = player.crouching ? 0.38 : 1;
    const coverScale = player.hidden ? 0.56 : 1;
    guard.detection += delta * proximity * crouchScale * coverScale * (1 + level * 0.1);
    steerToward(guard, player.x, player.y, delta);
    if (guard.detection >= GAME_CONFIG.detectionCaughtThreshold && !playerReachedExit(player)) {
      guard.state = "CAUGHT";
      guard.moving = false;
      return;
    }
    if (guard.alertPathTimer <= 0) {
      if (!setGuardPath(guard, player)) guard.path = [];
      guard.alertPathTimer = 0.7;
    }
  } else if (guard.state === "ALERT") {
    guard.alertLostTimer += delta;
    if (guard.alertLostTimer > 0.55) {
      guard.state = "SEARCH";
      guard.searchStarted = false;
      guard.searchElapsed = 0;
      guard.searchTimer = GAME_CONFIG.searchDuration;
      guard.searchCallTimer = 1.3 + Math.random() * 1.4;
      guard.searchYaw = guard.yaw;
      if (guard.lastKnown && !setGuardPath(guard, guard.lastKnown)) {
        guard.path = [];
      }
    }
  }

  if (guard.state === "STOP_LISTEN") {
    guard.moving = false;
    guard.stopListenTimer -= delta;
    const sweep = Math.sin((GAME_CONFIG.stopListenDuration - guard.stopListenTimer) * 2.8) * 0.65;
    steerToAngle(guard, guard.stopListenYaw + sweep, delta);
    if (guard.stopListenTimer <= 0) {
      guard.state = "PATROL";
      guard.stopListenCooldown = GAME_CONFIG.stopListenCooldownMin +
        Math.random() * (GAME_CONFIG.stopListenCooldownMax - GAME_CONFIG.stopListenCooldownMin);
    }
    return;
  }

  if (guard.state === "SEARCH") {
    if (guard.path.length) {
      followGuardPath(guard, delta, GAME_CONFIG.searchSpeed *
        (1 + Math.max(0, guard.alertLevel || 0) * 0.065));
    } else {
      guard.searchStarted = true;
      guard.searchElapsed += delta;
      guard.searchTimer -= delta;
      guard.searchCallTimer -= delta;
      guard.moving = false;
      const sweep = Math.sin(guard.searchElapsed * 3.8) * 0.92;
      steerToAngle(guard, guard.searchYaw + sweep, delta);
      if (guard.searchCallTimer <= 0) {
        guard.searchCall = true;
        guard.searchCallTimer = 1.5 + Math.random() * 1.8;
      }
      if (guard.searchTimer <= 0) {
        guard.searchStarted = false;
        returnToNearestPatrol(guard);
      }
    }
    return;
  }

  if (guard.state === "PATROL") {
    guard.stopListenCooldown -= delta * (1 + Math.max(0, guard.alertLevel || 0) * 0.24);
    if (guard.stopListenCooldown <= 0 && !visible) {
      guard.state = "STOP_LISTEN";
      guard.stopListenTimer = GAME_CONFIG.stopListenDuration;
      guard.stopListenYaw = guard.yaw;
      guard.moving = false;
      return;
    }
  }

  const alertScale = 1 + Math.max(0, guard.alertLevel || 0) * 0.065;
  let speed = GAME_CONFIG.guardSpeed * alertScale;
  if (guard.state === "PATROL") {
    if (!guard.path.length) {
      guard.patrolIndex = (guard.patrolIndex + 1) % GAME_CONFIG.guardPatrolRoute.length;
      setGuardPath(guard, GAME_CONFIG.guardPatrolRoute[guard.patrolIndex]);
    }
    speed = GAME_CONFIG.guardSpeed * alertScale;
  } else if (guard.state === "INVESTIGATE") {
    speed = GAME_CONFIG.investigateSpeed * alertScale;
    if (!guard.path.length) {
      if (guard.returningToPatrol) {
        guard.state = "PATROL";
        guard.returningToPatrol = false;
      } else {
        guard.inspectTimer -= delta;
        if (guard.inspectTimer <= 0) returnToNearestPatrol(guard);
      }
    }
  } else if (guard.state === "ALERT") {
    speed = GAME_CONFIG.alertSpeed * alertScale;
  } else if (guard.state === "SEARCH") {
    speed = GAME_CONFIG.searchSpeed * alertScale;
  }

  if (guard.path.length) {
    const arrived = followGuardPath(guard, delta, speed);
    if (arrived && guard.state === "INVESTIGATE") {
      if (guard.returningToPatrol) {
        guard.returningToPatrol = false;
        guard.state = "PATROL";
      } else {
        guard.inspectTimer = Math.max(guard.inspectTimer, 2.1);
      }
    } else if (arrived && guard.state === "PATROL") {
      guard.patrolIndex = (guard.patrolIndex + 1) % GAME_CONFIG.guardPatrolRoute.length;
      setGuardPath(guard, GAME_CONFIG.guardPatrolRoute[guard.patrolIndex]);
    }
  }

  if (previousState === "SEARCH" && guard.state !== "SEARCH") guard.searchStarted = false;
}

/* 判斷玩家是否在花台或櫃體旁屏息靜止，降低直視時的暴露程度 */
function isNearHideCover(player) {
  const radiusSquared = GAME_CONFIG.hideRadius ** 2;
  return HIDE_TILES.some((tile) => {
    const dx = player.x - tile.x - 0.5;
    const dy = player.y - tile.y - 0.5;
    return dx * dx + dy * dy <= radiusSquared;
  });
}

/* 更新慢走、快走、短衝、蹲姿與共享耐力 */
export function updatePlayer(
  player,
  delta,
  requestedCrouch,
  moveInput,
  keyboardTurn,
  requestedSprint = false,
  allowJoystickSprint = false
) {
  let exhausted = false;
  player.exhaustionTimer = Math.max(0, player.exhaustionTimer - delta);
  player.breathTimer = Math.max(0, player.breathTimer - delta);
  const forward = -moveInput.y;
  const strafe = moveInput.x;
  const inputLength = Math.hypot(forward, strafe);
  const magnitude = Math.min(1, inputLength);
  const staminaLimit = player.maxStamina * 0.2;
  const canExert = player.exhaustionTimer <= 0 && player.stamina > staminaLimit;
  const canCrouch = requestedCrouch && canExert;
  player.crouching = canCrouch;
  player.sprinting = !player.crouching && inputLength > 0.075 && canExert &&
    (requestedSprint || (allowJoystickSprint && magnitude >= 0.96));

  if (player.crouching) {
    player.stamina = Math.max(0, player.stamina - GAME_CONFIG.staminaDrain * delta);
    if (player.stamina <= staminaLimit) {
      player.crouching = false;
      player.exhaustionTimer = GAME_CONFIG.staminaExhaustionTime;
      player.breathTimer = 1.1;
      player.noise = 0.88;
      exhausted = true;
    }
  } else if (player.sprinting) {
    player.stamina = Math.max(0, player.stamina - GAME_CONFIG.sprintStaminaDrain * delta);
    if (player.stamina <= staminaLimit) {
      player.sprinting = false;
      player.exhaustionTimer = GAME_CONFIG.staminaExhaustionTime;
      player.breathTimer = 0.9;
      player.noise = 0.9;
      exhausted = true;
    }
  } else {
    player.stamina = Math.min(player.maxStamina, player.stamina + GAME_CONFIG.staminaRecovery * delta);
  }

  const targetEye = player.crouching ? GAME_CONFIG.eyeHeightCrouch : GAME_CONFIG.eyeHeightStand;
  player.eyeHeight += (targetEye - player.eyeHeight) * (1 - Math.exp(-delta * 8));
  const targetFov = GAME_CONFIG.fov * (player.crouching ? GAME_CONFIG.crouchFovScale : 1);
  player.fov += (targetFov - player.fov) * (1 - Math.exp(-delta * 6));
  player.targetYaw += keyboardTurn * GAME_CONFIG.keyboardTurnSpeed * delta;
  const yawDifference = Math.atan2(
    Math.sin(player.targetYaw - player.yaw),
    Math.cos(player.targetYaw - player.yaw)
  );
  player.yaw += yawDifference * (1 - Math.exp(-delta * 13));

  player.moving = magnitude > 0.075;
  player.moveIntensity = player.moving ? magnitude : 0;
  if (player.moving) {
    const forwardUnit = forward / Math.max(inputLength, 1);
    const strafeUnit = strafe / Math.max(inputLength, 1);
    const directionX = Math.cos(player.yaw) * forwardUnit - Math.sin(player.yaw) * strafeUnit;
    const directionY = Math.sin(player.yaw) * forwardUnit + Math.cos(player.yaw) * strafeUnit;
    const speed = player.crouching
      ? GAME_CONFIG.playerCrouchSpeed
      : player.sprinting
        ? GAME_CONFIG.playerSprintSpeed
        : magnitude < 0.43 ? GAME_CONFIG.playerSlowSpeed : GAME_CONFIG.playerWalkSpeed;
    const step = speed * magnitude * delta;
    const nextX = player.x + directionX * step;
    const nextY = player.y + directionY * step;
    if (!collidesAt(nextX, player.y)) player.x = nextX;
    if (!collidesAt(player.x, nextY)) player.y = nextY;
    player.bobPhase += delta * (8 + magnitude * 7);
    player.noise = player.crouching
      ? GAME_CONFIG.crouchNoise * magnitude
      : player.sprinting
        ? 1
        : magnitude < 0.43
          ? GAME_CONFIG.slowNoise * magnitude
          : 0.48 + magnitude * 0.42;
  } else if (!exhausted) {
    player.noise = player.breathTimer > 0 ? 0.78 : 0;
  }
  player.hidden = player.crouching && !player.moving && isNearHideCover(player);
  return { exhausted };
}
