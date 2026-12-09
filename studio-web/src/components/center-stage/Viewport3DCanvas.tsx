import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore, type ViewportPose, type ViewportShader } from '../../stores/uiStore';
import { PinOverlay } from './PinOverlay';

export interface Viewport3DCanvasProps {
  /** Future Phase 2+ renderer integration slot ('canvas' default soft rasterizer, 'three' R3F slot) */
  rendererMode?: 'canvas' | 'three';
}

interface Point3DResult {
  x: number;
  y: number;
  z: number;
}

function project3D(
  p: [number, number, number],
  yawR: number,
  pitchR: number,
  cx: number,
  cy: number,
  sc: number,
): Point3DResult {
  const cyw = Math.cos(yawR);
  const syw = Math.sin(yawR);
  const cp = Math.cos(pitchR);
  const sp = Math.sin(pitchR);
  const x1 = p[0] * cyw - p[2] * syw;
  const z1 = p[0] * syw + p[2] * cyw;
  const y2 = p[1] * cp - z1 * sp;
  const z2 = p[1] * sp + z1 * cp;
  const f = (sc * 2.5) / Math.max(0.6, 3.1 - z2);
  return { x: cx + x1 * f, y: cy - y2 * f, z: z2 };
}

function drawPreviewScene(
  canvas: HTMLCanvasElement,
  yaw: number,
  pitch: number,
  zoom: number,
  shader: ViewportShader,
  hudEl: HTMLDivElement | null,
) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  if (hudEl) {
    hudEl.textContent = `Orbit: ${Math.round(((yaw % 360) + 360) % 360)}° / ${Math.round(pitch)}° · Zoom: ${zoom.toFixed(2)}×`;
  }

  const cx = rect.width * 0.5;
  const cy = rect.height * 0.54;
  const sc = Math.min(rect.width, rect.height) * 0.39 * zoom;
  const yr = (yaw * Math.PI) / 180;
  const pr = (pitch * Math.PI) / 180;

  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1;
  for (let i = -3; i <= 3; i += 1) {
    const a = project3D([i * 0.25, -0.78, -0.75], yr, pr, cx, cy, sc);
    const b = project3D([i * 0.25, -0.78, 0.75], yr, pr, cx, cy, sc);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    const c = project3D([-0.75, -0.78, i * 0.25], yr, pr, cx, cy, sc);
    const d = project3D([0.75, -0.78, i * 0.25], yr, pr, cx, cy, sc);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }

  const quads: Array<{ v: [number, number, number][]; col: [number, number, number]; heat: number }> = [];
  const addLathe = (
    prof: Array<[number, number, number, number?]>,
    col: [number, number, number],
    heatVal: number,
  ) => {
    const segs = 18;
    const rings: Array<Array<[number, number, number]>> = [];
    for (const [y, rx, rz, pl] of prof) {
      const ring: Array<[number, number, number]> = [];
      for (let s = 0; s < segs; s += 1) {
        const a = (s / segs) * Math.PI * 2;
        const w = pl ? 1 + pl * Math.sin(a * 8) : 1;
        ring.push([Math.sin(a) * rx * w, y, Math.cos(a) * rz * w]);
      }
      rings.push(ring);
    }
    for (let r = 0; r < rings.length - 1; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        const s2 = (s + 1) % segs;
        quads.push({
          v: [rings[r][s], rings[r][s2], rings[r + 1][s2], rings[r + 1][s]],
          col,
          heat: heatVal,
        });
      }
    }
  };

  addLathe(
    [
      [0.94, 0.05, 0.05],
      [0.85, 0.14, 0.15],
      [0.72, 0.1, 0.11],
    ],
    [235, 222, 218],
    0.1,
  );
  addLathe(
    [
      [0.64, 0.14, 0.11],
      [0.24, 0.13, 0.11],
      [-0.46, 0.4, 0.33, 0.12],
    ],
    [154, 134, 214],
    0.25,
  );
  addLathe(
    [
      [0.38, 0.17, 0.14],
      [0.14, 0.18, 0.15],
    ],
    [102, 96, 206],
    0.55,
  );
  addLathe(
    [
      [0.66, 0.25, 0.21],
      [-0.26, 0.43, 0.35, 0.05],
    ],
    [222, 226, 240],
    0.85,
  );

  const projected = quads
    .map((q) => {
      const pv = q.v.map((p) => project3D(p, yr, pr, cx, cy, sc));
      return { pv, z: (pv[0].z + pv[1].z + pv[2].z + pv[3].z) * 0.25, col: q.col, heat: q.heat };
    })
    .sort((a, b) => a.z - b.z);

  for (const f of projected) {
    ctx.beginPath();
    ctx.moveTo(f.pv[0].x, f.pv[0].y);
    ctx.lineTo(f.pv[1].x, f.pv[1].y);
    ctx.lineTo(f.pv[2].x, f.pv[2].y);
    ctx.lineTo(f.pv[3].x, f.pv[3].y);
    ctx.closePath();
    if (shader === 'wire') {
      ctx.fillStyle = 'rgba(91,105,245,0.08)';
      ctx.fill();
      ctx.strokeStyle = '#6d7af7';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    } else if (shader === 'heat') {
      ctx.fillStyle = `rgb(${Math.round(50 + f.heat * 195)},${Math.round(180 - f.heat * 110)},${Math.round(150 - f.heat * 100)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgb(${f.col[0]},${f.col[1]},${f.col[2]})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.18)';
      ctx.stroke();
    }
  }
}

export function Viewport3DCanvas({ rendererMode = 'canvas' }: Viewport3DCanvasProps) {
  const { lang } = useI18n();
  const isEn = lang === 'en';

  const serverState = useServerStore((s) => s.serverState);
  const activeStage = selectActiveStage(serverState);
  const onboardingCompleted = Boolean(serverState?.onboarding_completed);

  const centerMode = useUiStore((s) => s.centerMode);
  const pose = useUiStore((s) => s.pose);
  const setPose = useUiStore((s) => s.setPose);
  const shader = useUiStore((s) => s.shader);
  const setShader = useUiStore((s) => s.setShader);
  const targetYaw = useUiStore((s) => s.targetYaw);
  const targetPitch = useUiStore((s) => s.targetPitch);
  const zoom3d = useUiStore((s) => s.zoom3d);
  const setTargetOrbit = useUiStore((s) => s.setTargetOrbit);
  const setZoom3d = useUiStore((s) => s.setZoom3d);
  const setLiveOrbit = useUiStore((s) => s.setLiveOrbit);
  const pinMode = useUiStore((s) => s.pinMode);
  const setPendingPin = useUiStore((s) => s.setPendingPin);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCamRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef({ yaw: 205, pitch: 10, targetYaw: 205, targetPitch: 10, zoom: 1.0 });
  const shaderRef = useRef<ViewportShader>(shader);
  const dragRef = useRef({ dragging: false, moved: false, lastX: 0, lastY: 0 });

  cameraRef.current.targetYaw = targetYaw;
  cameraRef.current.targetPitch = targetPitch;
  cameraRef.current.zoom = zoom3d;
  shaderRef.current = shader;

  const isVisible = centerMode === 'viewport3d';

  // Run RAF exclusively when viewport3d is active AND onboarding is completed (Section 4.2 M6)
  useEffect(() => {
    if (!isVisible || !onboardingCompleted || rendererMode !== 'canvas') {
      return undefined;
    }

    let rafId = 0;
    const tick = () => {
      const cam = cameraRef.current;
      cam.yaw += (cam.targetYaw - cam.yaw) * 0.14;
      cam.pitch += (cam.targetPitch - cam.pitch) * 0.14;
      if (canvasRef.current) {
        drawPreviewScene(
          canvasRef.current,
          cam.yaw,
          cam.pitch,
          cam.zoom,
          shaderRef.current,
          hudCamRef.current,
        );
      }
      rafId = requestAnimationFrame(tick);
    };
    if (canvasRef.current) {
      const cam = cameraRef.current;
      drawPreviewScene(
        canvasRef.current,
        cam.yaw,
        cam.pitch,
        cam.zoom,
        shaderRef.current,
        hudCamRef.current,
      );
    }
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      setLiveOrbit(cameraRef.current.yaw, cameraRef.current.pitch);
    };
  }, [isVisible, onboardingCompleted, rendererMode, setLiveOrbit]);

  const poses: Array<[ViewportPose, string]> = isEn
    ? [
        ['rest', 'Rest'],
        ['arms_up', 'Arms Up'],
        ['twist', 'Twist'],
        ['back', 'Back'],
      ]
    : [
        ['rest', '静止'],
        ['arms_up', '举手'],
        ['twist', '转身'],
        ['back', '背面'],
      ];

  const shaders: Array<[ViewportShader, string]> = isEn
    ? [
        ['toon', 'Toon'],
        ['wire', 'Quad Wire'],
        ['heat', 'Heatmap'],
      ]
    : [
        ['toon', '赛璐璐'],
        ['wire', '四边面线框'],
        ['heat', '穿插热区'],
      ];

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { dragging: true, moved: false, lastX: e.clientX, lastY: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom fallback
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const dr = dragRef.current;
    if (!dr.dragging) return;
    const dx = e.clientX - dr.lastX;
    const dy = e.clientY - dr.lastY;
    if (Math.hypot(dx, dy) > 4) dr.moved = true;
    dr.lastX = e.clientX;
    dr.lastY = e.clientY;
    const nextYaw = cameraRef.current.targetYaw + dx * 0.55;
    const nextPitch = Math.max(-45, Math.min(55, cameraRef.current.targetPitch + dy * 0.35));
    cameraRef.current.targetYaw = nextYaw;
    cameraRef.current.targetPitch = nextPitch;
    setTargetOrbit(nextYaw, nextPitch);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // jsdom fallback
    }
    setLiveOrbit(cameraRef.current.yaw, cameraRef.current.pitch);
    if (pinMode && !wasMoved) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
        const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
        setPendingPin({ x, y, pose });
      }
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    const nextZoom = Math.max(0.65, Math.min(1.85, cameraRef.current.zoom - e.deltaY * 0.0008));
    cameraRef.current.zoom = nextZoom;
    setZoom3d(nextZoom);
  };

  return (
    <div
      id="panel-viewport3d"
      data-renderer-mode={rendererMode}
      className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, gap: 0 }}
    >
      <div className="sub-bar">
        <div className="row" id="pose-pills">
          {poses.map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-p={id}
              className={`btn ${pose === id ? 'btn-active' : ''}`.trim()}
              onClick={() => {
                setPose(id);
                const nextYaw = id === 'back' ? 200 : id === 'arms_up' ? -16 : 20;
                cameraRef.current.targetYaw = nextYaw;
                setTargetOrbit(nextYaw, cameraRef.current.targetPitch);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="row" id="shader-pills">
          {shaders.map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-s={id}
              className={`btn ${shader === id ? 'btn-active' : ''}`.trim()}
              onClick={() => setShader(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="viewport-box" id="v3d-box">
        <canvas
          ref={canvasRef}
          id="v3d-canvas"
          style={{ width: '100%', height: '100%', display: 'block' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
        />
        <PinOverlay id="v3d-pins-layer" tickets={activeStage?.tickets || []} />
        <div className="viewport-hud mono">
          <div style={{ fontWeight: 600 }}>Interactive 3D Preview</div>
          <div ref={hudCamRef} id="hud-cam">
            {`Orbit: ${Math.round(((targetYaw % 360) + 360) % 360)}° / ${Math.round(targetPitch)}° · Zoom: ${zoom3d.toFixed(2)}×`}
          </div>
        </div>
      </div>
    </div>
  );
}
