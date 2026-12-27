'use strict';
(() => {
  const view = document.querySelector('.raster-view');
  const image = view.querySelector('img');
  const dialog = document.querySelector('.raster-full');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function translate() {
    const zh = document.documentElement.lang.startsWith('zh');
    view.setAttribute('aria-label', zh ? '移动鼠标或按方向键浏览栅格图，点击查看全图。' : 'Explore the raster map with the pointer or arrow keys. Open the full image.');
    dialog.setAttribute('aria-label', zh ? '完整栅格图' : 'Full raster map');
    dialog.querySelector('img').alt = zh ? '黄色栅格图上呈树枝状分布的蓝绿色水系。' : 'A branching blue-green river network on a yellow raster map.';
    dialog.querySelector('button').setAttribute('aria-label', zh ? '关闭图片' : 'Close image');
  }
  translate();
  new MutationObserver(translate).observe(document.documentElement, {attributes:true, attributeFilter:['lang']});

  // We move only through the unused part of the original image on each axis.
  const homeX = .5, homeY = .68;
  let x = homeX, y = homeY, targetX = x, targetY = y, frame = 0, last = 0;
  function move(now) {
    const dt = Math.min(50, now - last);
    last = now;
    const ease = 1 - Math.exp(-dt / 280);
    const step = distance => Math.sign(distance) * Math.min(Math.abs(distance) * ease, dt / 1800);
    x += step(targetX - x);
    y += step(targetY - y);
    const done = reduce.matches || Math.max(Math.abs(x - targetX), Math.abs(y - targetY)) < .0005;
    if (done) { x = targetX; y = targetY; }
    image.style.setProperty('--map-x', x * 100 + '%');
    image.style.setProperty('--map-y', y * 100 + '%');
    frame = done ? 0 : requestAnimationFrame(move);
  }
  function aim(a, b) {
    targetX = Math.max(0, Math.min(1, a));
    targetY = Math.max(0, Math.min(1, b));
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(move);
    }
  }
  const reset = () => aim(homeX, homeY);
  view.addEventListener('pointermove', event => {
    if (reduce.matches || event.pointerType === 'touch' || dialog.open) return;
    const box = view.getBoundingClientRect();
    const u = (event.clientX - box.left) / box.width;
    const v = (event.clientY - box.top) / box.height;
    // Keep the confluence centered when the pointer is near the middle.
    aim(u, v < .5 ? v * 2 * homeY : homeY + (v * 2 - 1) * (1 - homeY));
  });
  view.addEventListener('pointerleave', reset);
  view.addEventListener('blur', reset);
  view.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'ArrowLeft': aim(targetX - .2, targetY); break;
      case 'ArrowRight': aim(targetX + .2, targetY); break;
      case 'ArrowUp': aim(targetX, targetY - .1); break;
      case 'ArrowDown': aim(targetX, targetY + .1); break;
      case 'Home': reset(); break;
      default: return;
    }
    event.preventDefault();
  });
  view.addEventListener('click', event => {
    if (!dialog.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
  });
  dialog.addEventListener('click', () => dialog.close());
})();
