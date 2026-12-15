import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { useI18n } from '../../i18n/useI18n';
import { selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore, type ViewportPose, type ViewportShader } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { PinOverlay } from './PinOverlay';
import { WebGL2StudioViewport } from './webglViewportEngine';

export interface Viewport3DCanvasProps {
  /** Renderer integration slot ('canvas' WebGL2 default, 'three' R3F slot) */
  rendererMode?: 'canvas' | 'three';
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
  const explode = useUiStore((s) => s.explode);
  const setExplode = useUiStore((s) => s.setExplode);
  const poseDeg = useUiStore((s) => s.poseDeg);
  const setPoseDeg = useUiStore((s) => s.setPoseDeg);
  const focusUnitPart = useUiStore((s) => s.focusUnitPart);
  const viewportMeshRequest = useUiStore((s) => s.viewportMeshRequest);
  const requestViewportMesh = useUiStore((s) => s.requestViewportMesh);
  const targetYaw = useUiStore((s) => s.targetYaw);
  const targetPitch = useUiStore((s) => s.targetPitch);
  const zoom3d = useUiStore((s) => s.zoom3d);
  const setTargetOrbit = useUiStore((s) => s.setTargetOrbit);
  const setZoom3d = useUiStore((s) => s.setZoom3d);
  const setLiveOrbit = useUiStore((s) => s.setLiveOrbit);
  const pinMode = useUiStore((s) => s.pinMode);
  const setPendingPin = useUiStore((s) => s.setPendingPin);
  const showToast = useUiStore((s) => s.showToast);

  const [meshLabel, setMeshLabel] = useState('R0 Sleeve Assembly');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hudCamRef = useRef<HTMLSpanElement | null>(null);
  const glViewportRef = useRef<WebGL2StudioViewport | null>(null);
  const glInitFailedRef = useRef(false);
  const lastLoadedAssetRef = useRef('');
  const lastMeshNonceRef = useRef(0);

  const cameraRef = useRef({
    yaw: targetYaw,
    pitch: targetPitch,
    targetYaw,
    targetPitch,
    zoom: zoom3d,
    time: 0,
  });
  const renderParamsRef = useRef({
    shader,
    explode,
    poseDeg,
    focusUnitPart,
  });
  const dragRef = useRef({ dragging: false, moved: false, lastX: 0, lastY: 0 });

  cameraRef.current.targetYaw = targetYaw;
  cameraRef.current.targetPitch = targetPitch;
  cameraRef.current.zoom = zoom3d;
  renderParamsRef.current = { shader, explode, poseDeg, focusUnitPart };

  const isVisible = centerMode === 'viewport3d';

  const ensureWebGL = (): WebGL2StudioViewport | null => {
    if (glViewportRef.current || glInitFailedRef.current) return glViewportRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    try {
      const vp = new WebGL2StudioViewport(canvas);
      glViewportRef.current = vp;
      if (vp.meshLabel) setMeshLabel(vp.meshLabel);
      return vp;
    } catch {
      glInitFailedRef.current = true;
      return null;
    }
  };

  useEffect(() => {
    return () => {
      if (glViewportRef.current) {
        glViewportRef.current.dispose();
        glViewportRef.current = null;
      }
      glInitFailedRef.current = false;
    };
  }, []);

  // Respond to explicit procedural mesh switch requests (e.g. Vintage Van 3DGS or R0 Sleeve reset)
  useEffect(() => {
    if (viewportMeshRequest.nonce === 0 || viewportMeshRequest.nonce === lastMeshNonceRef.current) return;
    lastMeshNonceRef.current = viewportMeshRequest.nonce;
    const vp = ensureWebGL();
    if (!vp) {
      setMeshLabel(
        viewportMeshRequest.kind === 'vintage_van'
          ? '老式小面包 · 3DGS Preview'
          : 'R0 Modular Sleeve & Armhole Assembly (Native Quad)',
      );
      return;
    }
    if (viewportMeshRequest.kind === 'vintage_van') {
      const lbl = vp.loadVintageVan();
      lastLoadedAssetRef.current = 'vintage_van';
      setMeshLabel(lbl);
    } else {
      const lbl = vp.loadProceduralModular();
      lastLoadedAssetRef.current = '';
      setMeshLabel(lbl);
    }
  }, [viewportMeshRequest]);

  // Auto-load stage GLB binary when active stage carries a .glb asset_path
  useEffect(() => {
    if (!isVisible || !activeStage?.asset_path) return;
    if (!String(activeStage.asset_path).toLowerCase().endsWith('.glb')) return;
    const key = `${activeStage.id}:${activeStage.asset_path}`;
    if (key === lastLoadedAssetRef.current) return;
    const vp = ensureWebGL();
    if (!vp) return;
    lastLoadedAssetRef.current = key;

    let cancelled = false;
    void StudioAPI.fetchStageGlb(activeStage.id)
      .then((buf) => {
        if (cancelled || !buf || !glViewportRef.current) return;
        const name = activeStage.asset_path.split(/[\\/]/).pop() || 'stage.glb';
        const lbl = glViewportRef.current.loadGlbArrayBuffer(buf, name);
        setMeshLabel(lbl);
      })
      .catch(() => {
        // Keep procedural R0 assembly if stage GLB is unreadable
      });
    return () => {
      cancelled = true;
    };
  }, [isVisible, activeStage?.id, activeStage?.asset_path]);

  // Run RAF exclusively when viewport3d is active AND onboarding is completed
  useEffect(() => {
    if (!isVisible || !onboardingCompleted || rendererMode !== 'canvas') {
      return undefined;
    }

    let rafId = 0;
    const renderOnce = () => {
      const cam = cameraRef.current;
      cam.time += 0.025;
      cam.yaw += (cam.targetYaw - cam.yaw) * 0.16;
      cam.pitch += (cam.targetPitch - cam.pitch) * 0.16;
      if (hudCamRef.current) {
        hudCamRef.current.textContent = `Orbit ${Math.round(((cam.yaw % 360) + 360) % 360)}°/${Math.round(cam.pitch)}° · ${cam.zoom.toFixed(2)}×`;
      }
      const vp = ensureWebGL();
      if (vp) {
        const rp = renderParamsRef.current;
        vp.render({
          yaw: cam.yaw,
          pitch: cam.pitch,
          zoom: cam.zoom,
          shader: rp.shader || 'clay',
          explode: rp.explode || 0,
          poseDeg: rp.poseDeg || 0,
          focusPart: typeof rp.focusUnitPart === 'number' ? rp.focusUnitPart : -1,
          time: cam.time,
        });
      }
    };

    const tick = () => {
      renderOnce();
      rafId = requestAnimationFrame(tick);
    };
    renderOnce();
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      setLiveOrbit(cameraRef.current.yaw, cameraRef.current.pitch);
    };
  }, [isVisible, onboardingCompleted, rendererMode, setLiveOrbit]);

  const poses: Array<[ViewportPose, string, number, number]> = isEn
    ? [
        ['rest', 'Rest 0°', 0, 24],
        ['elbow', 'Elbow 45°', 45, 38],
        ['arms_up', 'Raise 90°', 90, 14],
        ['back', 'Back', 25, 195],
      ]
    : [
        ['rest', '静止 0°', 0, 24],
        ['elbow', '弯肘 45°', 45, 38],
        ['arms_up', '抬臂 90°', 90, 14],
        ['back', '背面', 25, 195],
      ];

  const shaders: Array<[ViewportShader, string]> = isEn
    ? [
        ['clay', 'Clay'],
        ['wire', 'Quad Wire'],
        ['seam', 'Seam'],
        ['heat', 'Heatmap'],
        ['toon', 'Toon'],
      ]
    : [
        ['clay', '白模'],
        ['wire', '四边面'],
        ['seam', '接缝'],
        ['heat', '动态热力图'],
        ['toon', '赛璐璐'],
      ];

  const peakStretch = (1.02 + Math.min(1, Math.abs(poseDeg || 0) / 95) * 0.44).toFixed(2);
  const isStretchHot = Number(peakStretch) > 1.25;
  const explodePct = Math.round((explode || 0) * 100);

  const handleGlbFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const vp = ensureWebGL();
      if (!vp) throw new Error('WebGL2 context unavailable');
      const buf = await file.arrayBuffer();
      const lbl = vp.loadGlbArrayBuffer(buf, file.name);
      setMeshLabel(lbl);
      showToast(isEn ? `Loaded WebGL2 model: ${file.name}` : `已加载 WebGL2 模型：${file.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      e.target.value = '';
    }
  };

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
    const nextPitch = Math.max(-55, Math.min(60, cameraRef.current.targetPitch + dy * 0.35));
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
        setPendingPin({ x, y, pose: `${shader}:${Math.round(poseDeg || 0)}deg` });
      }
    }
  };

  const handleWheel = (e: ReactWheelEvent<HTMLCanvasElement>) => {
    const nextZoom = Math.max(0.55, Math.min(2.2, cameraRef.current.zoom - e.deltaY * 0.0008));
    cameraRef.current.zoom = nextZoom;
    setZoom3d(nextZoom);
  };

  return (
    <div
      id="panel-viewport3d"
      data-renderer-mode={rendererMode}
      className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
      style={{ flex: 1, minHeight: 0, gap: 0 }}
    >
      <div className="sub-bar" style={{ flexWrap: 'wrap', gap: 6 }}>
        <div className="row" id="shader-pills" style={{ gap: 4 }}>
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

        <div className="row" style={{ gap: 5 }}>
          <div className="row" id="pose-pills" style={{ gap: 4 }}>
            {poses.map(([id, label, deg, yaw]) => (
              <button
                key={id}
                type="button"
                data-p={id}
                className={`btn ${pose === id ? 'btn-active' : ''}`.trim()}
                onClick={() => {
                  setPose(id);
                  setPoseDeg(deg);
                  cameraRef.current.targetYaw = yaw;
                  setTargetOrbit(yaw, cameraRef.current.targetPitch);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            ref={fileInputRef}
            id="v3d-glb-file"
            type="file"
            accept=".glb"
            className="hidden"
            onChange={(e) => void handleGlbFileChange(e)}
          />
          <button
            id="btn-v3d-load-glb"
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
          >
            {isEn ? 'Load .glb' : '载入 .glb'}
          </button>
          <button
            id="btn-v3d-reset-mesh"
            type="button"
            className="btn"
            onClick={() => {
              requestViewportMesh('modular');
              showToast(
                isEn ? 'Reset to R0 dual-panel modular sleeve mesh' : '已复位为 R0 双裁片袖窿模块化网格',
              );
            }}
          >
            {isEn ? 'R0 Sleeve Mesh' : 'R0 袖窿模型'}
          </button>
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

        <div id="v3d-heat-legend" className={`ac-heat-legend mono ${shader === 'heat' ? '' : 'hidden'}`.trim()}>
          <span>{isEn ? 'Dynamic Stretch Heatmap' : '动态拉伸热力图 (Stretch)'}</span>
          <div className="ac-heat-bar" />
          <div className="between">
            <span>1.00×</span>
            <span>1.25×</span>
            <span>1.45×</span>
          </div>
        </div>

        <div className="ac-webgl-hud mono">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span id="hud-mesh-label" style={{ fontWeight: 700 }}>{`WebGL2 · ${meshLabel}`}</span>
            <span ref={hudCamRef} id="hud-cam">
              {`Orbit ${Math.round(((targetYaw % 360) + 360) % 360)}°/${Math.round(targetPitch)}° · ${zoom3d.toFixed(2)}×`}
            </span>
            <span id="hud-stretch-pill" className={`ac-stretch-pill ${isStretchHot ? 'hot' : ''}`.trim()}>
              {isEn ? `Peak ${peakStretch}×` : `峰值拉伸 ${peakStretch}×`}
            </span>
          </div>
          <div className="ac-hud-sliders">
            <label className="ac-hud-slider">
              <span>{isEn ? 'Arm Raise' : '姿态抬臂'}</span>
              <input
                id="v3d-pose-slider"
                type="range"
                min={0}
                max={105}
                value={Math.round(poseDeg || 0)}
                onChange={(e) => setPoseDeg(Number(e.target.value) || 0)}
              />
              <span id="v3d-pose-val">{`${Math.round(poseDeg || 0)}°`}</span>
            </label>
            <label className="ac-hud-slider">
              <span>{isEn ? 'Explode' : '单元拆解'}</span>
              <input
                id="v3d-explode-slider"
                type="range"
                min={0}
                max={100}
                value={explodePct}
                onChange={(e) => setExplode((Number(e.target.value) || 0) / 100)}
              />
              <span id="v3d-explode-val">{`${explodePct}%`}</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
