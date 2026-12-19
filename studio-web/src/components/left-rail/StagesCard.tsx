import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { getStageDisplayTitle, isCustomStageTitle, selectActiveStage, useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';
import { StudioAPI } from '../../transport/studioApi';
import { buildAuthHeaders } from '../../transport/apiBase';
import { resolveApiUrl } from '../../transport/urlResolver';
import { CollapsibleSection } from './CollapsibleSection';

type StageErrorKey =
  | ''
  | 'stageTitleRequired'
  | 'stageTitleTooLong'
  | 'stageNoteTooLong'
  | 'stageEditInvalid'
  | 'stageNotFound'
  | 'stageSaveFailed';

type StageDeleteErrorKey =
  | ''
  | 'stageDeleteNotFound'
  | 'stageDeleteLast'
  | 'stageDeleteBusy'
  | 'stageDeleteHasRecords'
  | 'stageDeleteFailed';

function trimStageField(value: string): string {
  // Match Python str.strip(), including its four additional control characters.
  return String(value || '').replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, '');
}

export function StagesCard() {
  const { lang, t, tMap } = useI18n();
  const serverState = useServerStore((s) => s.serverState);
  const setServerState = useServerStore((s) => s.setServerState);
  const showToast = useUiStore((s) => s.showToast);

  // editingStage === '' means adding a new stage; null means closed
  const [editingStage, setEditingStage] = useState<string | null>(null);
  const [editorInitial, setEditorInitial] = useState<{ title: string; note: string } | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [stageError, setStageError] = useState<StageErrorKey>('');
  const [savingStage, setSavingStage] = useState(false);

  const [deletingStage, setDeletingStage] = useState<string | null>(null);
  const [deletingPending, setDeletingPending] = useState(false);
  const [deleteError, setDeleteError] = useState<StageDeleteErrorKey>('');

  const [stageDisconnected, setStageDisconnected] = useState(false);
  const connectionCheckRef = useRef(0);

  const addBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const deleteAcceptRef = useRef<HTMLButtonElement | null>(null);
  const deleteCancelRef = useRef<HTMLButtonElement | null>(null);
  const pickBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const editBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const removeBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const checkStageConnection = useCallback(async () => {
    const check = ++connectionCheckRef.current;
    let disconnected = false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        disconnected = !(
          await fetch(resolveApiUrl('/api/health'), {
            cache: 'no-store',
            headers: buildAuthHeaders(),
          })
        ).ok;
      } catch {
        disconnected = true;
      }
    }
    if (check === connectionCheckRef.current) {
      setStageDisconnected(disconnected);
    }
  }, []);

  useEffect(() => {
    window.addEventListener('online', checkStageConnection);
    window.addEventListener('offline', checkStageConnection);
    return () => {
      window.removeEventListener('online', checkStageConnection);
      window.removeEventListener('offline', checkStageConnection);
    };
  }, [checkStageConnection]);

  // Close editor/delete modal cleanly if the target stage vanished via SSE
  useEffect(() => {
    if (!serverState) return;
    if (editingStage && !Object.prototype.hasOwnProperty.call(serverState.stages, editingStage)) {
      setEditingStage(null);
      setEditorInitial(null);
      setStageError('');
    }
    if (deletingStage && !Object.prototype.hasOwnProperty.call(serverState.stages, deletingStage)) {
      setDeletingStage(null);
      setDeleteError('');
    }
  }, [serverState, editingStage, deletingStage]);

  const stages = Object.values(serverState?.stages || {});
  const activeStage = selectActiveStage(serverState);
  const statusNames = tMap('statusNames');
  const stageLocked = editingStage !== null || deletingStage !== null || deletingPending;

  // Live Progress Bar 3: Active Stage Gate & Acceptance Progress
  const activeGates = Array.isArray(activeStage?.gate_checks) ? activeStage.gate_checks : [];
  const passedActiveGates = activeGates.filter((g) => Boolean(g?.ok)).length;
  const gatePct = activeGates.length
    ? Math.round((passedActiveGates / activeGates.length) * 100)
    : activeStage?.status === 'passed'
      ? 100
      : 0;

  const openEditor = (id: string) => {
    if (deletingStage !== null || deletingPending || savingStage) return;
    const stage = id ? serverState?.stages?.[id] : undefined;
    const initTitle = stage ? stage.title || stage.short : '';
    const initNote = stage?.note || '';
    setEditingStage(id);
    setTitleDraft(initTitle);
    setNoteDraft(initNote);
    setEditorInitial(stage ? { title: initTitle, note: initNote } : null);
    setStageError('');
    void checkStageConnection();
    setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }, 0);
  };

  const closeEditor = () => {
    const prevId = editingStage;
    setEditingStage(null);
    setEditorInitial(null);
    setStageError('');
    setTimeout(() => {
      const trigger = (prevId && editBtnRefs.current[prevId]) || addBtnRef.current;
      trigger?.focus();
    }, 0);
  };

  const openDelete = (id: string) => {
    if (deletingStage !== null || deletingPending || editingStage !== null || savingStage) return;
    setDeletingStage(id);
    setDeleteError('');
    setTimeout(() => {
      deleteCancelRef.current?.focus();
    }, 0);
  };

  const closeDelete = () => {
    const prevId = deletingStage;
    setDeletingStage(null);
    setDeleteError('');
    setTimeout(() => {
      const target =
        (prevId ? removeBtnRefs.current[prevId] : null) ||
        (serverState?.active_stage ? pickBtnRefs.current[serverState.active_stage] : null);
      target?.focus();
    }, 0);
  };

  const handleSaveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (editingStage === null || stageDisconnected || savingStage) return;
    const id = editingStage;
    const fields: { title?: string; note?: string } = { title: titleDraft, note: noteDraft };
    if (!trimStageField(fields.title || '')) {
      setStageError('stageTitleRequired');
      titleInputRef.current?.focus();
      return;
    }
    if (editorInitial) {
      if (trimStageField(fields.title || '') === trimStageField(editorInitial.title)) {
        delete fields.title;
      }
      if (trimStageField(fields.note || '') === trimStageField(editorInitial.note)) {
        delete fields.note;
      }
      if (!fields.title && fields.note === undefined) {
        closeEditor();
        return;
      }
    }

    setSavingStage(true);
    try {
      const stage = id ? await StudioAPI.updateStage(id, fields) : await StudioAPI.createStage(fields);
      if (serverState) {
        setServerState({
          ...serverState,
          stages: {
            ...serverState.stages,
            [stage.id]: stage,
          },
        });
      }
      closeEditor();
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const key: StageErrorKey =
        msg === 'stageTitleRequired' ||
        msg === 'stageTitleTooLong' ||
        msg === 'stageNoteTooLong' ||
        msg === 'stageEditInvalid' ||
        msg === 'stageNotFound'
          ? msg
          : 'stageSaveFailed';
      setStageError(key);
      if (key === 'stageNoteTooLong') {
        noteInputRef.current?.focus();
      } else {
        titleInputRef.current?.focus();
      }
    } finally {
      setSavingStage(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (deletingStage === null || deletingPending) return;
    const id = deletingStage;
    setDeletingPending(true);
    setDeleteError('');
    try {
      const result = await StudioAPI.deleteStage(id);
      if (serverState) {
        const nextStages = { ...serverState.stages };
        delete nextStages[id];
        const nextActive =
          serverState.active_stage === id
            ? Object.prototype.hasOwnProperty.call(nextStages, result.active_stage)
              ? result.active_stage
              : Object.keys(nextStages)[0] || ''
            : serverState.active_stage;
        setServerState({
          ...serverState,
          stages: nextStages,
          active_stage: nextActive,
        });
      }
      setDeletingStage(null);
      const fresh = await StudioAPI.getState();
      setServerState(fresh);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const key: StageDeleteErrorKey =
        msg === 'stageNotFound'
          ? 'stageDeleteNotFound'
          : msg === 'stageDeleteLast' || msg === 'stageDeleteBusy' || msg === 'stageDeleteHasRecords'
            ? msg
            : 'stageDeleteFailed';
      setDeleteError(key);
      setTimeout(() => deleteAcceptRef.current?.focus(), 0);
    } finally {
      setDeletingPending(false);
    }
  };

  const renderDeleteConfirm = (stageId: string | null) => {
    const target = stageId ? serverState?.stages?.[stageId] : null;
    const isVisible = Boolean(stageId && target);
    return (
      <div
        id="stage-delete-confirm"
        className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
        role="group"
        aria-labelledby="stage-delete-label"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing && !deletingPending) {
            e.preventDefault();
            e.stopPropagation();
            closeDelete();
          }
        }}
      >
        <span id="stage-delete-label">
          {target ? `${t('stageDeletePrompt')}: ${target.title || target.short}?` : ''}
        </span>
        <div id="stage-delete-error" className="err-text" role="alert">
          {deleteError ? t(deleteError) : ''}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            ref={deleteAcceptRef}
            id="stage-delete-accept"
            type="button"
            className="btn btn-danger"
            disabled={deletingPending}
            onClick={() => void handleDeleteConfirm()}
          >
            {t('stageDeleteAccept')}
          </button>
          <button
            ref={deleteCancelRef}
            id="stage-delete-cancel"
            type="button"
            className="btn"
            disabled={deletingPending}
            onClick={closeDelete}
          >
            {t('stageDeleteCancel')}
          </button>
        </div>
      </div>
    );
  };

  const renderStageEditor = (isVisible: boolean) => (
    <form
      id="stage-editor"
      className={`stack ${isVisible ? '' : 'hidden'}`.trim()}
      noValidate
      onSubmit={(e) => void handleSaveSubmit(e)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' && !savingStage) {
          e.preventDefault();
          e.stopPropagation();
          closeEditor();
        }
      }}
    >
      <label>
        <span id="stage-title-label">{t('stageTitle')}</span>
        <input
          ref={titleInputRef}
          id="stage-title"
          className="input"
          required
          readOnly={savingStage}
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
        />
      </label>
      <label>
        <span id="stage-note-label">{t('stageNote')}</span>
        <textarea
          ref={noteInputRef}
          id="stage-note"
          className="textarea"
          rows={2}
          readOnly={savingStage}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
        />
      </label>
      <div
        id="stage-connection"
        role="status"
        className={`muted-text ${stageDisconnected ? '' : 'hidden'}`.trim()}
      >
        {stageDisconnected ? t('stageOffline') : ''}
      </div>
      <div id="stage-error" role="alert" className="err-text">
        {stageError ? t(stageError) : ''}
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button
          id="stage-save"
          type="submit"
          className="btn btn-primary"
          disabled={stageDisconnected || savingStage}
        >
          {t('stageSave')}
        </button>
        <button
          id="stage-cancel"
          type="button"
          className="btn"
          disabled={savingStage}
          onClick={closeEditor}
        >
          {t('stageCancel')}
        </button>
      </div>
    </form>
  );

  return (
    <CollapsibleSection
      sectionKey="stages"
      titleId="t-stages"
      title={t('stages')}
      bodyGap={8}
      headerRight={
        <div className="row" style={{ gap: 6 }}>
          <span id="left-stages-count" className="mono left-field-lbl">
            {stages.length}
          </span>
          <button
            ref={addBtnRef}
            id="stage-add"
            type="button"
            className="btn"
            disabled={stageLocked}
            onClick={() => openEditor('')}
          >
            {t('stageAdd')}
          </button>
        </div>
      }
    >
      {/* Live Progress Bar 3: Active Stage Gate & Acceptance Progress */}
      <div className="st-prog-block" id="ac-stage-gate-progress">
        <div className="st-prog-head">
          <span id="ac-gate-prog-lbl">
            {lang === 'en'
              ? `${activeStage?.short || 'S1'} Acceptance Gate`
              : `${activeStage?.short || 'S1'} 审核门达标`}
          </span>
          <span id="ac-gate-prog-val" className="mono">
            {`${passedActiveGates}/${activeGates.length} · ${gatePct}%`}
          </span>
        </div>
        <div className="st-prog-track">
          <div
            id="ac-gate-prog-fill"
            className={`st-prog-fill ${gatePct >= 100 ? 'is-ok' : ''}`.trim()}
            style={{ width: `${gatePct}%` }}
          />
        </div>
      </div>

      <div id="left-stages" className="stack" style={{ gap: 4 }}>
        {stages.map((s) => {
          const dotCls =
            s.status === 'passed' || s.status === 'done'
              ? 'ok'
              : s.status === 'blocked' || s.status === 'review'
                ? 'warn'
                : 'idle';
          const customTitle = isCustomStageTitle(s);
          const displayLabel = getStageDisplayTitle(s, lang);
          const rawTitle = s.title || s.short;
          const stTxt = statusNames[s.status] || s.status_text;
          const isActive = s.id === serverState?.active_stage;
          const sGates = Array.isArray(s.gate_checks) ? s.gate_checks : [];
          const sPassed = sGates.filter((g) => Boolean(g?.ok)).length;
          const rowPct =
            s.status === 'passed' || s.status === 'done'
              ? 100
              : sGates.length > 0 && sPassed > 0
                ? Math.round((sPassed / sGates.length) * 100)
                : s.status === 'review' || s.status === 'blocked'
                  ? 60
                  : isActive
                    ? 22
                    : 10;

          return (
            <div key={s.id} className="stage-row-wrap">
              <div className="stage-row">
                <button
                  ref={(el) => {
                    pickBtnRefs.current[s.id] = el;
                  }}
                  type="button"
                  data-lst={s.id}
                  className={`stage-row-btn ${isActive ? 'active' : ''}`.trim()}
                  aria-pressed={isActive}
                  title={s.note ? `${rawTitle}\n${s.note}` : rawTitle}
                  onClick={() => {
                    void StudioAPI.selectStage(s.id)
                      .then(setServerState)
                      .catch((err) => showToast(err instanceof Error ? err.message : String(err), true));
                  }}
                >
                  <span className="stage-row-top">
                    <span className="stage-row-left">
                      <span className={`stage-dot ${dotCls}`} />
                      <span className={`stage-row-code mono ${customTitle ? 'hidden' : ''}`.trim()}>
                        {customTitle ? '' : s.short}
                      </span>
                      <span className="stage-row-label stage-text">{displayLabel}</span>
                    </span>
                    <span className={`stage-row-status ${dotCls}`}>{stTxt}</span>
                  </span>
                  <span className={`stage-note stage-text ${s.note ? '' : 'hidden'}`.trim()}>
                    {s.note || ''}
                  </span>
                  <span className="st-row-micro-prog" aria-hidden="true">
                    <span className={`st-row-micro-fill ${dotCls}`} style={{ width: `${rowPct}%` }} />
                  </span>
                </button>
                <button
                  ref={(el) => {
                    editBtnRefs.current[s.id] = el;
                  }}
                  type="button"
                  className="btn stage-edit"
                  aria-label={`${t('stageEdit')}: ${rawTitle}`}
                  disabled={stageLocked}
                  onClick={() => openEditor(s.id)}
                >
                  {t('stageEdit')}
                </button>
                <button
                  ref={(el) => {
                    removeBtnRefs.current[s.id] = el;
                  }}
                  type="button"
                  className="btn stage-delete"
                  aria-label={`${t('stageDelete')}: ${rawTitle}`}
                  disabled={serverState?.memory_sandbox || stageLocked || stages.length <= 1}
                  title={stages.length <= 1 ? t('stageDeleteLast') : ''}
                  onClick={() => openDelete(s.id)}
                >
                  {t('stageDelete')}
                </button>
              </div>
              {editingStage === s.id && renderStageEditor(true)}
              {deletingStage === s.id && renderDeleteConfirm(s.id)}
            </div>
          );
        })}
      </div>

      <div id="stage-editor-home">
        {deletingStage === null && renderDeleteConfirm(null)}
        {(editingStage === '' || editingStage === null) && renderStageEditor(editingStage === '')}
      </div>
    </CollapsibleSection>
  );
}
