import { useEffect, useRef, useState } from 'react';
import { createGlass } from './blenderGlass';

export function BlenderMark({ animate }: { animate: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const surface = canvas.current;
    if (!animate || !surface || !window.WebGL2RenderingContext) return;

    let renderer: ReturnType<typeof createGlass>;
    let frame = 0;
    let previous = 0;
    let elapsed = 0;
    const image = new Image();

    function draw(now: number) {
      // Resume without jumping to a new angle after a background tab wakes.
      if (previous) elapsed += Math.min(now - previous, 80) / 1000;
      previous = now;
      renderer!.draw(elapsed);
      frame = requestAnimationFrame(draw);
    }

    function stop() {
      cancelAnimationFrame(frame);
      renderer?.dispose();
      renderer = undefined;
      setLive(false);
    }

    image.onload = () => {
      const gl = surface.getContext('webgl2', { antialias: false, depth: false });
      if (!gl) return;
      renderer = createGlass(gl, image);
      if (!renderer) return;
      draw(performance.now());
      setLive(true);
    };
    surface.addEventListener('webglcontextlost', stop);
    image.src = '/assets/onboarding/blender.svg';
    return () => {
      image.onload = null;
      surface.removeEventListener('webglcontextlost', stop);
      stop();
    };
  }, [animate]);

  return <div className="ob-blender-mark">
    <canvas ref={canvas} width={512} height={512} hidden={!live} />
    {!live && <img src="/assets/onboarding/blender-glass.webp" alt="" />}
  </div>;
}
