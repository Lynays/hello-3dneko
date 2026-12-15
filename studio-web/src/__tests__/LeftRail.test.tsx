import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeftRail } from '../components/left-rail/LeftRail';
import { desktopBridge } from '../platform/desktopBridge';
import { useServerStore } from '../stores/serverStore';
import { useUiStore } from '../stores/uiStore';
import { configureTransport } from '../transport/apiBase';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('LeftRail and all 5 functional cards (N2, N3, N4, FLOW, SNAP)', () => {
  beforeEach(() => {
    useUiStore.getState().setLang('zh');
    useUiStore.getState().setCenterMode('nodegraph');
    useUiStore.getState().setBoundModelingImages([]);
    useUiStore.getState().setBlenderInputPath('');
    useServerStore.getState().setServerState(makeMockServerState());
  });

  const origOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    configureTransport({ baseUrl: '', sessionAuth: '' });
    if (origOnLine) {
      Object.defineProperty(Navigator.prototype, 'onLine', origOnLine);
    }
  });

  it('keeps #ac-handoff-bar and all 9 collapsible <section class="panel-sec"> cards as direct children of .col-left', () => {
    const { container } = render(<LeftRail />);
    const colLeft = container.querySelector('aside.col-left')!;
    expect(colLeft.children.length).toBe(10);
    expect(colLeft.children[0].id).toBe('ac-handoff-bar');
    for (const child of Array.from(colLeft.children).slice(1)) {
      expect(child.tagName).toBe('SECTION');
      expect(child).toHaveClass('panel-sec');
    }
  });

  it('supports custom stage CRUD validation, creation, edit dirty-diff, and deletion', async () => {
    const base = makeMockServerState();
    const createSpy = vi.spyOn(StudioAPI, 'createStage').mockResolvedValue({
      ...base.stages.s1,
      id: 's4',
      short: 'S4',
      title: 'Rig QA',
      note: 'Check skirts',
    });
    const updateSpy = vi.spyOn(StudioAPI, 'updateStage').mockResolvedValue({
      ...base.stages.s1,
      title: 'Retopo Pass',
      note: '',
    });
    const deleteSpy = vi.spyOn(StudioAPI, 'deleteStage').mockResolvedValue({
      deleted: 's2',
      active_stage: 's1',
    });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(base);

    const { container } = render(<LeftRail />);

    // Add stage validation: empty title shows error
    fireEvent.click(container.querySelector('#stage-add')!);
    const editor = container.querySelector('#stage-editor')!;
    expect(editor).not.toHaveClass('hidden');

    await act(async () => {
      fireEvent.submit(editor);
    });
    expect(container.querySelector('#stage-error')).toHaveTextContent('请输入阶段名称。');
    expect(createSpy).not.toHaveBeenCalled();

    // Valid creation
    fireEvent.change(container.querySelector('#stage-title')!, { target: { value: 'Rig QA' } });
    fireEvent.change(container.querySelector('#stage-note')!, { target: { value: 'Check skirts' } });
    await act(async () => {
      fireEvent.submit(editor);
    });
    expect(createSpy).toHaveBeenCalledWith({ title: 'Rig QA', note: 'Check skirts' });

    // Edit stage s1 (dirty-diff sends only changed title)
    const editButtons = container.querySelectorAll('.stage-edit');
    fireEvent.click(editButtons[0]);
    fireEvent.change(container.querySelector('#stage-title')!, { target: { value: 'Retopo Pass' } });
    await act(async () => {
      fireEvent.submit(container.querySelector('#stage-editor')!);
    });
    expect(updateSpy).toHaveBeenCalledWith('s1', { title: 'Retopo Pass' });

    // Delete stage s2
    const delButtons = container.querySelectorAll('.stage-delete');
    fireEvent.click(delButtons[1]);
    expect(container.querySelector('#stage-delete-confirm')).not.toHaveClass('hidden');
    await act(async () => {
      fireEvent.click(container.querySelector('#stage-delete-accept')!);
    });
    expect(deleteSpy).toHaveBeenCalledWith('s2');
  });

  it('handles N2 Turnaround #ta-key-panel BYOK vault and brief focus tracking', async () => {
    useUiStore.getState().setCenterMode('turnaround2d');
    const saveCredSpy = vi.spyOn(StudioAPI, 'saveCredentials').mockResolvedValue({
      provider: 'image_2d',
      cleared: false,
      credentials: {},
      providers: [],
    });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(makeMockServerState());

    const { container } = render(<LeftRail />);
    const taCard = container.querySelector('#left-turnaround-card')!;
    expect(taCard).not.toHaveClass('hidden');

    fireEvent.focus(container.querySelector('#ta-brief')!);
    expect(useUiStore.getState().activeInputTarget).toBe('ta_brief');

    const keyPanel = container.querySelector('#ta-key-panel')!;
    expect(keyPanel).toHaveClass('hidden');
    fireEvent.change(container.querySelector('#ta-channel')!, { target: { value: 'openai_compat' } });
    expect(keyPanel).not.toHaveClass('hidden');

    fireEvent.change(container.querySelector('#ta-api-base')!, { target: { value: 'http://127.0.0.1:9000/v1' } });
    fireEvent.change(container.querySelector('#ta-api-key')!, { target: { value: 'sk-test-1234' } });
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ta-key-save')!);
    });
    expect(saveCredSpy).toHaveBeenCalledWith({
      provider: 'image_2d',
      values: {
        HELLO_3DNEKO_IMAGE_API_BASE: 'http://127.0.0.1:9000/v1',
        HELLO_3DNEKO_IMAGE_API_KEY: 'sk-test-1234',
      },
    });
  });

  it('handles N3 ModelingCard multi-vendor BYOK vault and job submission', async () => {
    const base = makeMockServerState();
    base.stages.s1.kind = 'model_3d';
    useServerStore.getState().setServerState(base);

    const saveCredSpy = vi.spyOn(StudioAPI, 'saveCredentials').mockResolvedValue({
      provider: 'hunyuan3d',
      cleared: false,
      credentials: {},
      providers: base.modeling_providers,
    });
    const startModSpy = vi
      .spyOn(StudioAPI, 'startModelingJob')
      .mockResolvedValue({ status: 'dry_run', images: [] });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(base);

    const { container } = render(<LeftRail />);
    const modCard = container.querySelector('#left-modeling-card')!;
    expect(modCard).not.toHaveClass('hidden');
    expect((container.querySelector('#mod-provider') as HTMLSelectElement).value).toBe('hunyuan3d');

    fireEvent.click(container.querySelector('#btn-mod-key-toggle')!);
    expect(container.querySelector('#mod-key-panel')).not.toHaveClass('hidden');
    const secIdInput = container.querySelector('[data-cred-key="TENCENTCLOUD_SECRET_ID"]') as HTMLInputElement;
    fireEvent.change(secIdInput, { target: { value: 'AKID_TEST' } });
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-mod-key-save')!);
    });
    expect(saveCredSpy).toHaveBeenCalledWith({
      provider: 'hunyuan3d',
      values: {
        TENCENTCLOUD_SECRET_ID: 'AKID_TEST',
        TENCENTCLOUD_SECRET_KEY: '',
        HUNYUAN3D_REGION: '',
        HUNYUAN3D_ENDPOINT: '',
      },
    });

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-mod-submit')!);
    });
    expect(startModSpy).toHaveBeenCalledWith({
      stage_id: 's1',
      provider: 'hunyuan3d',
      action: 'generate',
      images: [],
      prompt: '',
      dry_run: true,
      sync: false,
    });
  });

  it('handles N4 BlenderCard render and SNAP SnapshotsCard selection', async () => {
    const base = makeMockServerState();
    base.stages.s1.snapshots = [
      { id: 'snap1', label: 'cand_v1.glb', time: '12:00:00', asset_path: '/opt/assets/cand_v1.glb' },
    ];
    useServerStore.getState().setServerState(base);

    const renderSpy = vi.spyOn(StudioAPI, 'renderBlender').mockResolvedValue({
      id: 'render_s1_1234',
      kind: 'blender_preview',
      category: 'blender_geom',
      provider: 'blender',
      source: 'ui',
      external_id: '',
      status: 'running',
      progress: { phase: 'running' },
    });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(base);

    const { container } = render(<LeftRail />);
    const snapItem = container.querySelector('#left-snaps .list-item')!;
    fireEvent.click(snapItem);
    expect(useUiStore.getState().blenderInputPath).toBe('/opt/assets/cand_v1.glb');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-blender-render')!);
    });
    expect(renderSpy).toHaveBeenCalledWith({
      stage_id: 's1',
      input_path: '/opt/assets/cand_v1.glb',
      res: 512,
      samples: 12,
      sync: false,
    });
  });

  it('keeps stage editor enabled offline in desktop mode using authenticated /api/health probe', async () => {
    const base = makeMockServerState();
    configureTransport({
      baseUrl: 'http://127.0.0.1:43210',
      sessionAuth: 'desktop-secret',
    });
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => false,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (url.endsWith('/api/health')) {
        return new Response(JSON.stringify({ ok: true, version: '0.3.3' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/stages') && headers.get('X-Studio-Token') === 'desktop-secret') {
        if ((init?.method || 'GET').toUpperCase() === 'POST') {
          return new Response(
            JSON.stringify({ ...base.stages.s1, id: 's4', short: 'S4', title: 'Offline Stage', note: '' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }
      if (url.endsWith('/api/state') && headers.get('X-Studio-Token') === 'desktop-secret') {
        return new Response(JSON.stringify(base), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<LeftRail />);
    await act(async () => {
      fireEvent.click(container.querySelector('#stage-add')!);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:43210/api/health',
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({ 'X-Studio-Token': 'desktop-secret' }),
      }),
    );
    expect(container.querySelector('#stage-connection')).toHaveClass('hidden');
    const saveBtn = container.querySelector('#stage-save') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);

    fireEvent.change(container.querySelector('#stage-title')!, { target: { value: 'Offline Stage' } });
    await act(async () => {
      fireEvent.click(saveBtn);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:43210/api/stages',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('does not fall through to browser file input when TurnaroundCard desktop picker is cancelled', async () => {
    useUiStore.getState().setCenterMode('turnaround2d');
    vi.spyOn(desktopBridge, 'isDesktop').mockReturnValue(true);
    const pickSpy = vi.spyOn(desktopBridge, 'pickFile').mockResolvedValueOnce(null);

    const { container } = render(<LeftRail />);
    const fileInput = container.querySelector('#ta-file-input') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ta-upload')!);
    });

    expect(pickSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();
  });
});
