import assert from "node:assert/strict";
import test from "node:test";

import { glidePosition, releaseVelocity, sampleVelocity } from "@/lib/scroll-momentum";

test("快甩按末段速度滑行，反向拖动后立即改向", () => {
  const speed = sampleVelocity(0, 16, 16);
  assert.equal(speed, 1);
  assert.equal(releaseVelocity(speed, 10), speed);
  assert.equal(sampleVelocity(speed, -8, 16), -0.5);
  assert.equal(sampleVelocity(speed, 10, 0), speed);
  assert.ok(releaseVelocity(100, 0) <= 2.5);
});

test("慢拖或按住再抬手时不启动惯性", () => {
  assert.equal(releaseVelocity(0.04, 0), 0);
  assert.equal(releaseVelocity(-1.2, 110), 0);
  assert.ok(releaseVelocity(1, 50) < releaseVelocity(1, 16));
});

test("松手后双向逐渐减速，停止时不会越界", () => {
  for (const sign of [-1, 1]) {
    const at = (time: number) => glidePosition(400, sign, time, 800);
    assert.equal(at(0).left, 400);
    const early = sign * (at(100).left - 400);
    const late = sign * (at(200).left - at(100).left);
    assert.ok(early > late && late > 0);
    assert.equal(at(100).done, false);
    assert.equal(at(1200).done, true);
  }
  assert.deepEqual(glidePosition(30, -1, 100, 400), { left: 0, done: true });
  assert.deepEqual(glidePosition(380, 1, 100, 400), { left: 400, done: true });
});
