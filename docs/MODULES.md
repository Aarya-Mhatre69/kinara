# Writing a Kinara module

Every living layer (life, fauna, rail, weather, festival) follows the same shape:

```js
export function initThing({ THREE, scene, camera, groundH, getHour, wx, sound, ...whatYouNeed }) {
  // build meshes once (prefer InstancedMesh), keep state in closures
  function update(dt) { /* dt = seconds since last frame; read getHour() and wx.* */ }
  return { update, /* optional: set(), stats(), ... */ };
}
```
Wire it in `src/v2/main.js` after `initFauna(...)`: create it, add `thing?.update(dt)` in `frame()`, and (optionally) expose it on `window.v2`.

Shared state you can read: `wx` (cloud, rain, mist, flash, wet, haze, season), `getHour()`, `groundH(x,z)` (metres above sea level; x east, z south), `sound`.
Rules of thumb: instance repeated things, hide what is >1 km away, respect `reduce motion`, and keep it calm.
