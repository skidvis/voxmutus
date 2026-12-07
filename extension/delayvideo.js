// Shows the page's biggest <video> DELAY seconds late, on a canvas laid over it,
// so the picture matches the delayed, vocal-stripped audio. __svDelay(0) undoes it.
window.__svDelay ??= (() => {
  let stop = () => {};
  return (delay) => {
    stop();
    stop = () => {};
    const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    if (!delay || !v) return;

    const c = document.createElement('canvas');
    c.style.cssText = 'position:absolute;pointer-events:none;background:#000';
    v.after(c);
    const g = c.getContext('2d');
    const frames = []; // ponytail: ~delay*fps ImageBitmaps at <=1280px wide (~200 MB for 2.5 s @30fps)
    let on = true;

    const grab = async () => {
      if (!on) return;
      const w = Math.min(v.videoWidth, 1280);
      // prune here too: rAF (draw) stops in background tabs, and frames would pile up without limit
      while (frames.length > 1 && frames[1].t <= performance.now() - delay * 1000) frames.shift().img.close();
      if (w) frames.push({ t: performance.now(), img: await createImageBitmap(v, { resizeWidth: w, resizeHeight: Math.round(v.videoHeight * w / v.videoWidth) }) });
      v.requestVideoFrameCallback(grab);
    };
    v.requestVideoFrameCallback(grab);

    const draw = () => {
      if (!on) return;
      const due = performance.now() - delay * 1000;
      while (frames.length > 1 && frames[1].t <= due) frames.shift().img.close();
      Object.assign(c.style, { left: v.offsetLeft + 'px', top: v.offsetTop + 'px', width: v.offsetWidth + 'px', height: v.offsetHeight + 'px' });
      if (c.width !== v.offsetWidth || c.height !== v.offsetHeight) { c.width = v.offsetWidth; c.height = v.offsetHeight; }
      const f = frames[0];
      if (f && f.t <= due) { // letterbox like object-fit: contain
        const k = Math.min(c.width / f.img.width, c.height / f.img.height);
        const w = f.img.width * k, h = f.img.height * k;
        g.drawImage(f.img, (c.width - w) / 2, (c.height - h) / 2, w, h);
      }
      requestAnimationFrame(draw);
    };
    draw();
    v.style.opacity = '0';

    stop = () => {
      on = false;
      c.remove();
      v.style.opacity = '';
      frames.forEach((f) => f.img.close());
    };
  };
})();
