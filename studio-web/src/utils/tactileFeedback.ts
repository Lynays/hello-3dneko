import { splashAudioEngine } from '../audio/splashAudioEngine';
import type { StudioServerState, StudioStage } from '../types/studio';
import { useUiStore } from '../stores/uiStore';

export function fireTactileFeedback(el?: Element | null, kind: 'key' | 'lift' = 'key'): void {
  try {
    splashAudioEngine.unlockAudio();
    if (kind === 'lift') {
      void splashAudioEngine.playButtonLift();
    } else {
      splashAudioEngine.playKeySound('sink');
    }
  } catch {
    // Audio feedback is optional
  }
  if (el instanceof HTMLElement && el.classList) {
    el.classList.remove('is-pulsing');
    void el.offsetWidth;
    el.classList.add('is-pulsing');
    window.setTimeout(() => el.classList.remove('is-pulsing'), 760);
  }
}

export function routeStageIntoBestView(S: StudioServerState | null, st: StudioStage | null): void {
  if (!S || !st) return;
  const ui = useUiStore.getState();
  if (S.workflow_preset === 'gaussian_van') {
    if (ui.centerMode === 'nodegraph') return;
    if (st.kind === 'gs_capture') {
      ui.setCenterMode('turnaround2d');
    } else if (st.kind === 'gs_splat' || st.kind === 'gs_extract') {
      ui.setCenterMode('viewport3d');
      ui.requestViewportMesh('vintage_van');
    } else if (st.kind === 'gs_deliver') {
      ui.setCenterMode('blender_live');
    }
    return;
  }
  if (S.workflow_preset !== 'modular_7' && S.workflow_preset !== 'agent_scratch') return;
  if (ui.centerMode === 'nodegraph') return;
  if (st.kind === 'concept_2d' || st.kind === 'hidden_structure') {
    ui.setCenterMode('turnaround2d');
  } else if (st.kind === 'unit_split' || st.kind === 'unit_assemble') {
    ui.setShader('seam');
    ui.setExplode(st.kind === 'unit_split' ? 0.55 : 0.0);
    ui.setPoseDeg(0);
    ui.setCenterMode('viewport3d');
  } else if (st.kind === 'unit_model') {
    ui.setShader('clay');
    ui.setExplode(0.15);
    ui.setPoseDeg(45);
    ui.setCenterMode('viewport3d');
  } else if (st.kind === 'dynamic_heatmap' || st.kind === 'local_repair') {
    ui.setShader('heat');
    ui.setExplode(0.0);
    ui.setPoseDeg(82);
    ui.setCenterMode('viewport3d');
  }
}
