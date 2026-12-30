// 速度单位为 CSS 像素/毫秒，按经过的时间衰减，避免不同刷新率下滑行距离不同。
const DECAY_MS = 235;
const STOP_SPEED = 0.025;

export function sampleVelocity(previous: number, distance: number, elapsed: number) {
  if (elapsed <= 0) return previous;
  const current = distance / elapsed;
  // 反向拖动后不再沿用之前的速度。
  if (previous * current <= 0 || elapsed > 80) return current;
  return current + (previous - current) * Math.exp(-elapsed / 32);
}

export function releaseVelocity(velocity: number, idleMs: number) {
  if (idleMs >= 90) return 0;
  const speed = Math.min(2.5, Math.abs(velocity)) * Math.exp(-Math.max(0, idleMs - 24) / 38);
  return speed < 0.1 ? 0 : Math.sign(velocity) * speed;
}

export function glidePosition(origin: number, velocity: number, elapsed: number, max: number) {
  const remaining = Math.exp(-Math.max(0, elapsed) / DECAY_MS);
  const left = origin + velocity * DECAY_MS * (1 - remaining);
  return {
    left: Math.max(0, Math.min(max, left)),
    done: left <= 0 || left >= max || Math.abs(velocity) * remaining < STOP_SPEED,
  };
}
