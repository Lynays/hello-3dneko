import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { useGraphStore } from '../../stores/graphStore';
import { useUiStore } from '../../stores/uiStore';
import {
  NODE_SWATCH_COLORS,
  NODE_TEMPLATES,
  nextCustomNodeCode,
} from './graphMath';

const TPL_KEYS = ['image_2d', 'ai_3d', 'blender', 'mcp', 'webhook', 'custom'] as const;

export function NodeEditorPopover() {
  const { lang, t, tMap } = useI18n();
  const isEn = lang === 'en';
  const showToast = useUiStore((s) => s.showToast);

  const openPopover = useGraphStore((s) => s.openPopover);
  const editingNodeId = useGraphStore((s) => s.editingNodeId);
  const customNodes = useGraphStore((s) => s.customNodes);
  const closePopovers = useGraphStore((s) => s.closePopovers);
  const upsertCustomNode = useGraphStore((s) => s.upsertCustomNode);
  const deleteCustomNode = useGraphStore((s) => s.deleteCustomNode);

  const [tplKey, setTplKey] = useState('ai_3d');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [inName, setInName] = useState('');
  const [outName, setOutName] = useState('');
  const [accent, setAccent] = useState('#f59e0b');
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = openPopover === 'node';
  const existing = editingNodeId ? customNodes.find((n) => n.id === editingNodeId) || null : null;
  const tplLabels = tMap('ngTplLabels');

  const applyTemplate = (key: string) => {
    const tpl = NODE_TEMPLATES[key] || NODE_TEMPLATES.custom;
    setTplKey(key);
    setAccent(tpl.accent);
    if (!editingNodeId) {
      setTitle(isEn ? tpl.title_en || tpl.title : tpl.title);
      setEndpoint(tpl.endpoint);
      setInName(tpl.inLabel);
      setOutName(tpl.outLabel);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (editingNodeId && existing) {
      setTitle(existing.title || '');
      setCode(existing.code || '');
      setEndpoint(existing.endpoint || '');
      setAccent(existing.accent || '#38bdf8');
    } else {
      const tpl = NODE_TEMPLATES.ai_3d;
      setTplKey('ai_3d');
      setAccent(tpl.accent);
      setCode(nextCustomNodeCode(customNodes));
      setTitle(isEn ? tpl.title_en || tpl.title : tpl.title);
      setEndpoint(tpl.endpoint);
      setInName(tpl.inLabel);
      setOutName(tpl.outLabel);
    }
    const timer = setTimeout(() => titleInputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
    // Re-initialize only when opening/switching target node
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingNodeId]);

  const handleSubmit = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast(isEn ? 'Please enter a node name' : '请先填写节点名称', true);
      titleInputRef.current?.focus();
      return;
    }
    const cleanCode = code.trim() || nextCustomNodeCode(customNodes);
    upsertCustomNode({
      editingId: editingNodeId,
      title: cleanTitle,
      code: cleanCode,
      endpoint: endpoint.trim(),
      accent,
      tplKey,
      inName: inName.trim(),
      outName: outName.trim(),
    });
    if (editingNodeId) {
      showToast(isEn ? `Updated node ${cleanCode} · ${cleanTitle}` : `已更新节点 ${cleanCode} · ${cleanTitle}`);
    } else {
      showToast(
        isEn
          ? `Created node ${cleanCode} · ${cleanTitle} (drag ports to link)`
          : `已创建节点 ${cleanCode} · ${cleanTitle}（拖端口即可连线）`,
      );
    }
  };

  const handleDelete = () => {
    if (!editingNodeId) return;
    if (deleteCustomNode(editingNodeId)) {
      showToast(isEn ? 'Deleted custom node' : '已删除自定义节点');
    }
  };

  return (
    <div
      id="ng-pop-node"
      className={`ng-popover ${isOpen ? '' : 'hidden'}`.trim()}
      role="dialog"
      aria-label={isEn ? 'Add or Edit Node' : '新增或编辑节点'}
    >
      <div className="ng-pop-head">
        <span id="ng-pop-node-title" className="ng-pop-title">
          {existing
            ? isEn
              ? `Edit Node · ${existing.code}`
              : `编辑节点 · ${existing.code}`
            : isEn
              ? 'Add Custom Node'
              : '新增自由节点'}
        </span>
        <button
          id="btn-ng-pop-node-close"
          type="button"
          className="ng-pop-x"
          title={isEn ? 'Close' : '关闭'}
          onClick={closePopovers}
        >
          ✕
        </button>
      </div>

      <div className={`ng-tpl-row ${existing ? 'hidden' : ''}`.trim()} id="ng-tpl-row">
        {TPL_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={`ng-tpl-chip ${tplKey === key ? 'is-active' : ''}`.trim()}
            data-tpl={key}
            onClick={() => applyTemplate(key)}
          >
            {tplLabels[key] || key}
          </button>
        ))}
      </div>

      <div className="ng-pop-grid">
        <label className="ng-field" style={{ flex: 2 }}>
          <span id="t-ng-nf-name">{t('ngNfName')}</span>
          <input
            ref={titleInputRef}
            id="ng-nf-title"
            type="text"
            placeholder={t('ngNfNamePh')}
            maxLength={64}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
        </label>
        <label className="ng-field" style={{ flex: '0 0 76px' }}>
          <span id="t-ng-nf-code">{t('ngNfCode')}</span>
          <input
            id="ng-nf-code"
            type="text"
            placeholder="N7"
            maxLength={12}
            className="mono"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      </div>

      <label className="ng-field">
        <span id="t-ng-nf-ep">{t('ngNfEp')}</span>
        <input
          id="ng-nf-endpoint"
          type="text"
          placeholder={t('ngNfEpPh')}
          maxLength={160}
          value={endpoint}
          onChange={(e) => setEndpoint(e.target.value)}
        />
      </label>

      <div id="ng-nf-init-ports" className={`ng-pop-grid ${existing ? 'hidden' : ''}`.trim()}>
        <label className="ng-field" style={{ flex: 1 }}>
          <span id="t-ng-nf-in">{t('ngNfIn')}</span>
          <input
            id="ng-nf-in"
            type="text"
            placeholder={t('ngNfInPh')}
            maxLength={28}
            value={inName}
            onChange={(e) => setInName(e.target.value)}
          />
        </label>
        <label className="ng-field" style={{ flex: 1 }}>
          <span id="t-ng-nf-out">{t('ngNfOut')}</span>
          <input
            id="ng-nf-out"
            type="text"
            placeholder={t('ngNfOutPh')}
            maxLength={28}
            value={outName}
            onChange={(e) => setOutName(e.target.value)}
          />
        </label>
      </div>

      <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
        <div id="ng-nf-colors" className="ng-color-row">
          {NODE_SWATCH_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`ng-swatch ${accent === c ? 'is-active' : ''}`.trim()}
              data-color={c}
              style={{ background: c }}
              title={c}
              onClick={() => setAccent(c)}
            />
          ))}
        </div>
        <div className="row" style={{ gap: 5 }}>
          <button
            id="btn-ng-nf-delete"
            type="button"
            className={`btn btn-danger ${existing ? '' : 'hidden'}`.trim()}
            style={{ padding: '4px 9px', fontSize: 11 }}
            onClick={handleDelete}
          >
            {t('ngNfDel')}
          </button>
          <button
            id="btn-ng-nf-submit"
            type="button"
            className="btn btn-primary"
            style={{ padding: '4px 11px', fontSize: 11 }}
            onClick={handleSubmit}
          >
            {existing ? (isEn ? 'Save Changes' : '保存修改') : isEn ? 'Create Node' : '创建节点'}
          </button>
        </div>
      </div>
    </div>
  );
}
