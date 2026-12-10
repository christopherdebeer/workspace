// Deterministic WebGL test. No model downloads or video required.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader'],
  executablePath: process.env.CHROME || undefined,
});
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  const base = process.env.BASE || 'http://localhost:8171';
  await page.goto(base + '/depth-splats.html?studio');
  const result = await page.evaluate(async () => {
    const { renderer } = await import(new URL('depth-splats/studio.js', location.href));
    const { associatePeople } = await import(new URL('depth-splats/performance.js', location.href));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const r = renderer(canvas),
      gl = canvas.getContext('webgl2'),
      pose = {
        R: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        t: [0, 0, 0],
        s: 1,
        f: 50,
      };
    function view(color, z) {
      let im = document.createElement('canvas');
      im.width = im.height = 64;
      let c = im.getContext('2d');
      c.fillStyle = color;
      c.fillRect(0, 0, 64, 64);
      return {
        im,
        pose,
        w: 64,
        h: 64,
        aspect: 1,
        m: new Uint8Array(4096),
        z: new Float32Array(4096).fill(z),
        valid: new Uint8Array(4096).fill(255),
      };
    }
    const room = view('blue', 3),
      person = view('red', 2),
      other = view('lime', 4);
    person.actorZ = person.z.slice();
    other.actorZ = other.z.slice();
    person.m.fill(1);
    other.m.fill(1);
    associatePeople(person, null, 1, () => 2);
    associatePeople(other, person, 1, () => 3);
    const near = view('red', 2.05);
    near.actorZ = near.z.slice();
    near.m.fill(1);
    associatePeople(near, person, 1, () => 4);
    const pal = new Uint8Array(1024).fill(255);
    function pixel(o, mode = 0) {
      r.draw([[room, 0, [0, 0, 1], false]], pose, mode, -1, pal, o);
      let a = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, a);
      return Array.from(a);
    }
    return [
      pixel(null),
      pixel(person),
      pixel(other),
      pixel(person, 5)[2],
      other.m[0],
      near.m[0],
      gl.getError(),
    ];
  });
  assert.deepEqual(result, [[0, 0, 255, 255], [255, 0, 0, 255], [0, 0, 255, 255], 2, 3, 2, 0]);
  const fused = await page.evaluate(async () => {
    const { renderer } = await import('./depth-splats/studio.js');
    const { mergeObjects } = await import('./depth-splats/objects.js');
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const r = renderer(c), gl = c.getContext('webgl2');
    const pose = { R: [[1,0,0],[0,1,0],[0,0,1]], t: [0,0,0], s: 1, f: 50 };
    const confidence = [];
    for (const seen of [[], [1], [4]]) {
      const cloud = { n: 1, seen: Uint8Array.from(seen), pos: new Float32Array([0,0,2]),
        col: new Uint8Array([80,80,80,0]), voxel: 0.1, id: seen[0] || 0 };
      r.draw([], pose, 6, -1, new Uint8Array(1024).fill(255), null, false, cloud);
      const pixel = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      confidence.push(pixel[3] === 255 ? pixel[0] : -1);
      r.freeCloud(cloud);
    }
    const labels = [{}, ...['lamp','shelf','chair','chair'].map((cls) => ({ cls, object: true }))];
    const views = [0,1].map((f) => {
      const w = 80, h = 40, m = new Uint8Array(w*h);
      for (const [label, row, start, end] of f ? [[2,2,5,12],[4,7,7,16]] : [[1,2,1,8],[3,7,1,10]])
        for (let x = start; x <= end; x++) m[(4*row+1)*w + 4*x+1] = label;
      return { w, h, pose, aspect: w/h, z: new Float32Array(w*h).fill(2), m };
    });
    return { confidence, merges: [...mergeObjects(views, labels)] };
  });
  assert.deepEqual(fused.merges, [[4,3]]);
  assert(fused.confidence[0] > 0 && fused.confidence[0] < fused.confidence[1] && fused.confidence[1] < fused.confidence[2]);
  console.log('Performance compositing, fused confidence and object association passed.');
} finally {
  await browser.close();
}
