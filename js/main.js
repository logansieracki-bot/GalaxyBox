'use strict';
// Boot and main loop. On the galaxy map time runs in months; inside a world it runs in days,
// and the whole galaxy keeps ticking every 30 world-days.
(function () {
  const GB = window.GB;

  function boot(data) {
    GB.UI.init();
    let w = null;
    if (data && data.save) {
      try { w = GB.Sim.deserialize(data.save); } catch (e) { w = null; }
    }
    if (!w) w = GB.Sim.newWorld({});
    GB.UI.setWorld(w);
    if (data && data.speed != null) GB.UI.setSpeed(data.speed);

    const hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(() => ({ save: GB.Sim.serialize(GB.App.w), speed: GB.App.speed }));

    let last = performance.now();
    let acc = 0;
    let panelT = 0;
    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const App = GB.App;
      if (App.view === 'world') {
        const dps = GB.UI.WSPEEDS[App.wspeed];
        let days = 0;
        if (dps > 0 && !App.modalOpen) {
          days = dt * dps;
          GB.Sim.advanceDays(App.w, days);
        }
        App.wv.draw(dt, days);
      } else {
        const tps = GB.UI.SPEEDS[App.speed];
        if (tps > 0 && !App.modalOpen) {
          acc += dt * tps;
          const t0 = performance.now();
          while (acc >= 1) {
            GB.Sim.tick(App.w);
            acc -= 1;
            if (performance.now() - t0 > 14) { acc = Math.min(acc, 0.99); break; }
          }
        }
        App.r.draw(dt, tps > 0 && !App.modalOpen ? Math.min(1, acc) : 1);
      }
      if (now - panelT > 500) {
        panelT = now;
        GB.UI.renderPanel(false);
        GB.UI.updateTop();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function start() {
    const hot = window.claude && window.claude.hot;
    if (hot && hot.ready) hot.ready(boot);
    else boot((hot && hot.data) || {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
