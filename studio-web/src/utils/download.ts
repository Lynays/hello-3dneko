import type { LocalGlbEntry } from '../stores/uiStore';
import { StudioAPI } from '../transport/studioApi';

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadStageOrLocalModel(options: {
  stageId?: string;
  assetPath?: string;
  localGlb: LocalGlbEntry | null;
  isEn: boolean;
}): Promise<string> {
  const boundPath = String(options.assetPath || '').trim();
  if (boundPath && options.stageId) {
    const res = await StudioAPI.fetchStageAsset(options.stageId);
    if (!res) {
      throw new Error(
        options.isEn
          ? 'Stage model file is not readable on disk.'
          : '无法下载当前阶段绑定的模型文件（文件不存在或格式受限）',
      );
    }
    triggerBlobDownload(res.blob, res.filename);
    return res.filename;
  }
  if (options.localGlb) {
    triggerBlobDownload(options.localGlb.blob, options.localGlb.name || 'model.glb');
    return options.localGlb.name || 'model.glb';
  }
  throw new Error(
    options.isEn
      ? 'No bound or loaded 3D model on this stage yet.'
      : '当前阶段尚未挂载或载入 3D 模型',
  );
}
