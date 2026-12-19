import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryTab } from '../components/right-rail/MemoryTab';
import { useUiStore } from '../stores/uiStore';
import { useServerStore } from '../stores/serverStore';
import { makeMockServerState } from './fixtures';
import { memoryRequest, type MemoryView } from '../transport/memory';

vi.mock('../transport/memory', () => ({ memoryRequest: vi.fn() }));
const request = vi.mocked(memoryRequest);
const view: MemoryView = {
  enabled: true, version: 'v1', run: 's1', tip: null, stopped: false, learning: false,
  source: { title: 'Stage', tickets: [], unit: '' }, ctx: { part: 'hair', style: 'anime' },
  heads: [], active: [], excluded: [], inbox: [], branches: [], points: [], resume: null,
  suggestion: null,
};

describe('Workspace memory', () => {
  beforeEach(() => {
    useUiStore.getState().setLang('en');
    useServerStore.getState().setServerState(makeMockServerState({ lang: 'en' }));
  });
  afterEach(() => request.mockReset());

  it('opts in explicitly and saves the sample in the current context', async () => {
    request.mockResolvedValueOnce({ enabled: false }).mockResolvedValue(view);
    render(<MemoryTab />);
    fireEvent.click(await screen.findByText('Enable workspace memory'));
    fireEvent.click(await screen.findByText('Sample values'));
    fireEvent.click(screen.getByText('Save memory'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('write', expect.objectContaining({
      version: 'v1', scope: 'style', layer: 'craft', body: '78%', event: expect.any(String),
    })));
  });

  it('requires an explicit save after review and blocks a stale proposal', async () => {
    const draft = { id: 'p1', version: 'v1', layer: 'taste', body: 'violet', scope: 'unit', feature: 'color' };
    request.mockResolvedValue({ ...view, inbox: [draft, { ...draft, id: 'p2', version: 'v0' }] });
    render(<MemoryTab />);
    fireEvent.click(await screen.findByText('Inbox 2'));
    const buttons = screen.getAllByText('Review');
    expect(buttons[1]).toBeDisabled();
    fireEvent.click(buttons[0]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.getByDisplayValue('violet')).toBeVisible();
    fireEvent.click(screen.getByText('Save memory'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('write', expect.objectContaining({
      proposal: 'p1', version: 'v1', body: 'violet', scope: 'unit',
    })));
  });

  it('surfaces corrupt checkpoint recovery without requiring an intact state', async () => {
    request.mockResolvedValue({ ...view, tip: 1, resume: {
      checkpoint: null, holds: ['no_intact_checkpoint'], new: [], retired: [], state: {},
    } });
    render(<MemoryTab />);
    fireEvent.click(await screen.findByText('Resume'));
    expect(screen.getByText(/No intact checkpoint/)).toBeVisible();
    expect(screen.getByText('Save checkpoint')).toBeDisabled();
  });
});
