// Hold each pose for a while, with a short forward lean as the legs change position.
// The original <img> and its accessible name stay intact throughout the animation.
(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let dispose;

  window.animateLounge = (root) => {
    dispose?.();
    const lobby = root.closest('main');
    if (!lobby || lobby.hidden) return;
    const animations = [];
    let active = true;

    function stop() {
      active = false;
      observer.disconnect();
      reducedMotion.removeEventListener('change', refresh);
      for (const animation of animations) animation.cancel();
    }

    function refresh() {
      window.animateLounge(root);
    }

    const observer = new MutationObserver(() => {
      if (lobby.hidden) stop();
    });
    observer.observe(lobby, { attributes: true, attributeFilter: ['hidden'] });
    reducedMotion.addEventListener('change', refresh);
    dispose = stop;
    if (reducedMotion.matches) return;

    root.querySelectorAll('img.seat__avatar').forEach(async (avatar, index) => {
      const match = avatar.src.match(/seat(\d+)\.webp$/);
      if (!match || Number(match[1]) >= 12) return;
      const id = Number(match[1]);
      const poses = ['relaxed-mid', 'relaxed'].map(name => {
        const image = new Image();
        image.src = 'art/' + name + id + '.webp';
        return image;
      });
      try {
        await Promise.all(poses.map(image => image.decode()));
      } catch {
        return; // A missing pose should never blank the player's seat.
      }
      if (!active || lobby.hidden || !root.contains(avatar)) return;

      const duration = 15100 + (id * 977) % 6100;
      const rise = 220 / duration;
      const rest = .38 + (id % 4) * .03;
      const frame = (image, offset) => ({
        offset, content: 'url("' + image.src + '")', easing: 'steps(1, end)',
      });
      animations.push(avatar.animate([
        frame(poses[0], 0), frame(poses[1], rise),
        frame(poses[0], rest), frame(avatar, rest + rise), frame(avatar, 1),
      ], { delay: 2100 + index * 1910, duration, iterations: Infinity }));
    });
  };
})();
