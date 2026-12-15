import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { version } from '../../package.json';
import { Topbar } from '../components/topbar/Topbar';
import { useServerStore } from '../stores/serverStore';
import { THEME_STORAGE_KEY, useUiStore } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';
import { makeMockServerState } from './fixtures';

describe('Topbar, AgentDrawer, and CustomAgentForm', () => {
  beforeEach(() => {
    useUiStore.getState().setLang('zh');
    useUiStore.getState().setTheme('dark');
    useServerStore.getState().setServerState(
      makeMockServerState({
        stages: {
          ...makeMockServerState().stages,
          s4: {
            ...makeMockServerState().stages.s1,
            id: 's4',
            short: 'S4',
            title: 'Custom Review <Tag>',
            note: 'Check silhouette',
          },
        },
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders plain-text custom stage stepper and switches presets/stages', async () => {
    const selectStageSpy = vi.spyOn(StudioAPI, 'selectStage').mockResolvedValue(makeMockServerState());
    const presetSpy = vi.spyOn(StudioAPI, 'applyWorkflowPreset').mockResolvedValue(makeMockServerState());

    const { container } = render(<Topbar />);
    expect(container.querySelector('#btn-author-egg')).toHaveTextContent('v' + version + ' · BY GuanXuanCS');
    const customStep = container.querySelector('[data-st="s4"]')!;
    expect(customStep.textContent).toBe('Custom Review <Tag>');

    await act(async () => {
      fireEvent.click(customStep);
    });
    expect(selectStageSpy).toHaveBeenCalledWith('s4');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-preset-lifecycle')!);
    });
    expect(presetSpy).toHaveBeenCalledWith('gaussian_van');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-preset-modular')!);
    });
    expect(presetSpy).toHaveBeenCalledWith('agent_scratch');
  });

  it('opens AgentDrawer, closes on outside click/Escape, and submits CustomAgentForm', async () => {
    const upsertSpy = vi.spyOn(StudioAPI, 'upsertCustomAgent').mockResolvedValue({
      id: 'custom_1',
      name: 'Echo Agent',
      kind: 'cli',
      protocol: 'CLI',
      builtin: false,
      available: true,
    });
    vi.spyOn(StudioAPI, 'getState').mockResolvedValue(makeMockServerState());

    const { container } = render(<Topbar />);
    const dockBtn = container.querySelector('#btn-agent-dock')!;
    const drawer = container.querySelector('#agent-drawer')!;
    expect(drawer).toHaveClass('hidden');

    fireEvent.click(dockBtn);
    expect(drawer).not.toHaveClass('hidden');
    expect(dockBtn).toHaveClass('is-open');

    // Open CustomAgentForm and submit
    fireEvent.click(container.querySelector('#btn-toggle-add-agent')!);
    const form = container.querySelector('#custom-agent-form')!;
    expect(form).not.toHaveClass('hidden');

    fireEvent.change(container.querySelector('#ca-name')!, { target: { value: 'Echo Agent' } });
    fireEvent.change(container.querySelector('#ca-cmd')!, { target: { value: 'python echo.py {prompt}' } });
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-ca-save')!);
    });
    expect(upsertSpy).toHaveBeenCalledWith({
      name: 'Echo Agent',
      kind: 'cli',
      command: 'python echo.py {prompt}',
      desc: '',
    });

    // Escape closes drawer
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(drawer).toHaveClass('hidden');
  });

  it('persists theme preference in localStorage and defaults Viewport3D pose to rest', async () => {
    expect(useUiStore.getState().pose).toBe('rest');
    localStorage.clear();
    useUiStore.getState().setTheme('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    // Re-importing uiStore in a fresh module registry reads saved theme immediately
    vi.resetModules();
    const freshUiModule = await import('../stores/uiStore');
    expect(freshUiModule.useUiStore.getState().theme).toBe('light');
    expect(freshUiModule.useUiStore.getState().pose).toBe('rest');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    freshUiModule.useUiStore.getState().toggleTheme();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('fetches full state after selecting an agent via click or Enter and preserves English UI without error toast', async () => {
    const enState = makeMockServerState({ lang: 'en', active_agent: 'mcp_bridge' });
    const nextEnState = makeMockServerState({ lang: 'en', active_agent: 'codex_cli' });
    useServerStore.getState().setServerState(enState);
    useUiStore.getState().clearToast();
    expect(useUiStore.getState().lang).toBe('en');

    const codexAgent = enState.agents.find((a) => a.id === 'codex_cli')!;
    const selectAgentSpy = vi.spyOn(StudioAPI, 'selectAgent').mockResolvedValue(codexAgent);
    const getStateSpy = vi.spyOn(StudioAPI, 'getState').mockResolvedValue(nextEnState);

    const { container } = render(<Topbar />);
    fireEvent.click(container.querySelector('#btn-agent-dock')!);

    const codexCard = container.querySelector('[data-ag="codex_cli"]')!;
    await act(async () => {
      fireEvent.click(codexCard);
    });
    expect(selectAgentSpy).toHaveBeenCalledWith('codex_cli');
    expect(getStateSpy).toHaveBeenCalledTimes(1);
    expect(useServerStore.getState().serverState?.active_agent).toBe('codex_cli');
    expect(useUiStore.getState().lang).toBe('en');
    expect(useUiStore.getState().toastMessage).toBeNull();

    await act(async () => {
      fireEvent.keyDown(codexCard, { key: 'Enter' });
    });
    expect(selectAgentSpy).toHaveBeenCalledTimes(2);
    expect(getStateSpy).toHaveBeenCalledTimes(2);
    expect(useUiStore.getState().lang).toBe('en');
    expect(useUiStore.getState().toastMessage).toBeNull();
  });
});
