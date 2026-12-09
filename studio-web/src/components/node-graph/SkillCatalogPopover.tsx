import { useI18n } from '../../i18n/useI18n';
import { useGraphStore } from '../../stores/graphStore';
import { useServerStore } from '../../stores/serverStore';
import { useUiStore } from '../../stores/uiStore';

export function SkillCatalogPopover() {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const serverState = useServerStore((s) => s.serverState);
  const showToast = useUiStore((s) => s.showToast);

  const openPopover = useGraphStore((s) => s.openPopover);
  const customNodes = useGraphStore((s) => s.customNodes);
  const spawnSkillNode = useGraphStore((s) => s.spawnSkillNode);
  const installFullRepairChain = useGraphStore((s) => s.installFullRepairChain);
  const closePopovers = useGraphStore((s) => s.closePopovers);

  const isOpen = openPopover === 'skill';
  const catalog = Array.isArray(serverState?.skill_nodes) ? serverState.skill_nodes : [];

  return (
    <div
      id="ng-pop-skill"
      className={`ng-popover ng-popover-skill ${isOpen ? '' : 'hidden'}`.trim()}
      role="dialog"
      aria-label={isEn ? 'Built-In Skill Repair Nodes' : '添加已打通 Skill 能力节点'}
    >
      <div className="ng-pop-head">
        <span id="ng-pop-skill-title" className="ng-pop-title">
          {isEn
            ? 'Built-In Skill Repair Nodes (Agent Reads SKILL.md)'
            : '已打通能力节点（模型自动读 Skill 修复）'}
        </span>
        <div className="row" style={{ gap: 6 }}>
          <button
            id="btn-ng-skill-chain"
            type="button"
            className="btn btn-primary"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => {
              const added = installFullRepairChain(catalog, lang);
              showToast(
                added > 0
                  ? isEn
                    ? `Added ${added} Skill repair nodes to canvas`
                    : `已一键铺设 ${added} 个核心 Skill 修复节点并自动连线`
                  : isEn
                    ? 'All 4 core repair Skill nodes are already on canvas'
                    : '4 个核心修复能力节点已全部在画布中',
              );
            }}
          >
            {isEn ? 'Drop Full Repair Chain' : '一键铺全套修复链'}
          </button>
          <button
            id="btn-ng-pop-skill-close"
            type="button"
            className="ng-pop-x"
            title={isEn ? 'Close' : '关闭'}
            onClick={closePopovers}
          >
            ✕
          </button>
        </div>
      </div>

      <div id="ng-skill-subhint" className="left-field-lbl" style={{ fontSize: 11 }}>
        {isEn
          ? 'Click any proven pipeline capability to drop it onto the canvas & auto-wire. Click the node to let your active Agent read its SKILL.md and repair the model.'
          : '点击任意已打通能力立即加入画布并自动连线，点击节点即可派发选定模型先读 SKILL.md 再修复模型'}
      </div>

      <div id="ng-skill-grid" className="ng-skill-grid">
        {catalog.map((sk) => {
          const already = customNodes.some((n) => n.skill_id === sk.id);
          const docName = sk.skill_docs?.[sk.skill_docs.length - 1]?.short_name || 'SKILL.md';
          return (
            <button
              key={sk.id}
              type="button"
              className="ng-skill-card"
              data-spawn-skill={sk.id}
              onClick={() => {
                const res = spawnSkillNode(sk, { autoConnect: true, lang });
                if (res.alreadyExists) {
                  showToast(isEn ? `${sk.name_en} is already on canvas` : `${sk.name_zh} 已在画布中，已为你选中`);
                } else {
                  showToast(
                    isEn
                      ? `Added Skill node: ${sk.name_en}`
                      : `已添加能力节点：${sk.name_zh}（已自动连线）`,
                  );
                }
              }}
            >
              <div className="ng-skill-card-head">
                <div className="row" style={{ gap: 5, minWidth: 0 }}>
                  <span className="ng-node-accent" style={{ background: sk.accent || '#5b69f5' }} />
                  <span className="frame-tag mono" style={{ padding: '0 5px' }}>
                    {sk.code}
                  </span>
                  <span className="ng-skill-card-title">{isEn ? sk.name_en : sk.name_zh}</span>
                </div>
                {already && (
                  <span className="badge badge-ok" style={{ fontSize: 9, padding: '1px 5px' }}>
                    {isEn ? 'On Canvas' : '已在画布'}
                  </span>
                )}
              </div>
              <div className="ng-skill-card-desc">{isEn ? sk.summary_en : sk.summary_zh}</div>
              <div className="ng-skill-card-foot">
                <span className="ng-skill-pill">{docName}</span>
                <span>{isEn ? '+ Add & Wire' : '+ 加入并连线'}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
