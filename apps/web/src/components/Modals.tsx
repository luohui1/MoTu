import React, { useState } from 'react';
import { Check, Download, Moon, RotateCcw, Sun, Upload, X } from 'lucide-react';
import {
  AiVisionPrefs,
  Appearance,
  Folder,
  Notebook,
  NoteItem,
  SEMANTIC_COLORS,
  SemanticColor,
  semanticSpec,
  Tag
} from '../types';

export const NotebookDialog: React.FC<{
  initial?: Notebook;
  onConfirm: (name: string, cover: SemanticColor) => void;
  onClose: () => void;
}> = ({ initial, onConfirm, onClose }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [cover, setCover] = useState<SemanticColor>(initial?.cover ?? 'sky');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong style={{ fontSize: 16 }}>{initial ? '编辑笔记本' : '新建笔记本'}</strong>
          <button className="icon-round-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <input
            autoFocus
            value={name}
            placeholder="笔记本名称（例如：机器学习笔记）"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name.trim()) {
                onConfirm(name.trim(), cover);
              }
            }}
            style={{
              height: 42,
              padding: '0 12px',
              borderRadius: 11,
              border: '1.5px solid var(--line-strong)',
              background: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
              fontSize: 14.5,
              outline: 'none'
            }}
          />
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginBottom: 8 }}>封面配色</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              {SEMANTIC_COLORS.map((c) => (
                <button
                  key={c.key}
                  onClick={() => setCover(c.key)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: c.hex,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: cover === c.key ? '0 0 0 2.5px var(--bg-content), 0 0 0 4.5px var(--accent)' : undefined
                  }}
                >
                  {cover === c.key && <Check size={14} color="#FFF" strokeWidth={3} />}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button className="chip-action" onClick={onClose}>
              取消
            </button>
            <button
              className="pill-btn-primary"
              disabled={!name.trim()}
              onClick={() => name.trim() && onConfirm(name.trim(), cover)}
            >
              确定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const TextPromptDialog: React.FC<{
  title: string;
  placeholder: string;
  initialValue?: string;
  onConfirm: (value: string) => void;
  onClose: () => void;
}> = ({ title, placeholder, initialValue = '', onConfirm, onClose }) => {
  const [val, setVal] = useState(initialValue);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong style={{ fontSize: 16 }}>{title}</strong>
          <button className="icon-round-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <input
            autoFocus
            value={val}
            placeholder={placeholder}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && val.trim()) onConfirm(val.trim());
            }}
            style={{
              height: 42,
              padding: '0 12px',
              borderRadius: 11,
              border: '1.5px solid var(--accent)',
              background: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
              fontSize: 14.5,
              outline: 'none'
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button className="chip-action" onClick={onClose}>
              取消
            </button>
            <button className="pill-btn-primary" disabled={!val.trim()} onClick={() => val.trim() && onConfirm(val.trim())}>
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const TagPickerModal: React.FC<{
  tags: Tag[];
  noteIds: string[];
  notes: NoteItem[];
  dark: boolean;
  onToggleTag: (noteIds: string[], tagId: string) => void;
  onCreateTag: (name: string, color: SemanticColor) => void;
  onClose: () => void;
}> = ({ tags, noteIds, notes, dark, onToggleTag, onCreateTag, onClose }) => {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<SemanticColor>('sky');

  const isAttached = (tagId: string) =>
    noteIds.every((nid) => notes.find((n) => n.id === nid)?.tagIds.includes(tagId));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong style={{ fontSize: 16 }}>标签管理 ({noteIds.length} 篇)</strong>
          <button className="icon-round-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {tags.map((t) => {
              const on = isAttached(t.id);
              const sp = semanticSpec(t.color);
              return (
                <button
                  key={t.id}
                  onClick={() => onToggleTag(noteIds, t.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    fontSize: 12.5,
                    fontWeight: 600,
                    background: on ? (dark ? sp.darkSoft : sp.soft) : 'var(--bg-canvas)',
                    color: on ? (dark ? sp.darkHex : sp.hex) : 'var(--text-secondary)',
                    border: on ? `1.5px solid ${dark ? sp.darkHex : sp.hex}` : '1px solid var(--line-subtle)'
                  }}
                >
                  {on ? `✓ ${t.name}` : t.name}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input
              value={newName}
              placeholder="新建标签名称…"
              onChange={(e) => setNewName(e.target.value)}
              style={{
                flex: 1,
                height: 36,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid var(--line-strong)',
                background: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
                fontSize: 13
              }}
            />
            <button
              className="pill-btn-soft"
              style={{ height: 36 }}
              onClick={() => {
                if (!newName.trim()) return;
                onCreateTag(newName.trim(), newColor);
                setNewName('');
              }}
            >
              + 添加
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {SEMANTIC_COLORS.map((c) => (
              <button
                key={c.key}
                onClick={() => setNewColor(c.key)}
                className={`color-swatch-dot ${newColor === c.key ? 'active' : ''}`}
                style={{ background: c.hex }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MoveNotesModal: React.FC<{
  notebooks: Notebook[];
  folders: Folder[];
  onMove: (nbId: string, fldId: string) => void;
  onClose: () => void;
}> = ({ notebooks, folders, onMove, onClose }) => (
  <div className="modal-backdrop" onClick={onClose}>
    <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
      <div className="modal-head">
        <strong style={{ fontSize: 16 }}>移动到笔记本 / 文件夹</strong>
        <button className="icon-round-btn" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="modal-body" style={{ gap: 6 }}>
        {notebooks.map((nb) => {
          const kids = folders.filter((f) => f.notebookId === nb.id);
          return (
            <div key={nb.id}>
              <button
                className="tree-row"
                onClick={() => onMove(nb.id, '')}
                style={{ fontWeight: 600 }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 3, background: semanticSpec(nb.cover).hex }} />
                <span>{nb.name}</span>
              </button>
              {kids.map((f) => (
                <button key={f.id} className="tree-row sub" onClick={() => onMove(nb.id, f.id)}>
                  <span>└ {f.name}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  </div>
);

export const SettingsModal: React.FC<{
  appearance: Appearance;
  aiVision?: AiVisionPrefs;
  onToggleAppearance: (next: Appearance) => void;
  onChangeAiVision: (next: AiVisionPrefs) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onResetDemo: () => void;
  onClose: () => void;
}> = ({
  appearance,
  aiVision = { enabled: false, baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' },
  onToggleAppearance,
  onChangeAiVision,
  onExportBackup,
  onImportBackup,
  onResetDemo,
  onClose
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong style={{ fontSize: 16.5 }}>墨图 Web 3.0 设置</strong>
          <button className="icon-round-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)', marginBottom: 8 }}>视觉外观主题</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button
                onClick={() => onToggleAppearance('light')}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  border: appearance === 'light' ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
                  background: '#F6F5F1',
                  color: '#17191E',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontWeight: 600
                }}
              >
                <Sun size={16} />
                <span>素宣暖纸（浅色）</span>
              </button>
              <button
                onClick={() => onToggleAppearance('dark')}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  border: appearance === 'dark' ? '2px solid var(--accent)' : '1px solid var(--line-subtle)',
                  background: '#151820',
                  color: '#EDF0F5',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontWeight: 600
                }}
              >
                <Moon size={16} />
                <span>松烟护眼（深色）</span>
              </button>
            </div>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 14,
              border: '1px solid var(--line-subtle)',
              background: 'var(--bg-paper)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>AI 手写公式识别引擎</span>
              <span style={{ fontSize: 11, color: '#1CA872', fontWeight: 600 }}>默认内置 Pix2Text ONNX</span>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={aiVision.enabled}
                onChange={(e) => onChangeAiVision({ ...aiVision, enabled: e.target.checked })}
              />
              <span>启用云端多模态 Vision API（可选高精度回退/加速）</span>
            </label>
            {aiVision.enabled && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
                <input
                  value={aiVision.baseUrl}
                  placeholder="Base URL（例如 https://api.openai.com/v1）"
                  onChange={(e) => onChangeAiVision({ ...aiVision, baseUrl: e.target.value })}
                  style={{
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid var(--line-strong)',
                    background: 'var(--bg-content)',
                    color: 'var(--text-primary)',
                    padding: '0 10px',
                    fontSize: 12
                  }}
                />
                <input
                  type="password"
                  value={aiVision.apiKey}
                  placeholder="API Key (仅保存在本地浏览器，不上传任何第三方)"
                  onChange={(e) => onChangeAiVision({ ...aiVision, apiKey: e.target.value })}
                  style={{
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid var(--line-strong)',
                    background: 'var(--bg-content)',
                    color: 'var(--text-primary)',
                    padding: '0 10px',
                    fontSize: 12
                  }}
                />
                <input
                  value={aiVision.model}
                  placeholder="模型名称（例如 gpt-4o-mini / qwen-vl-max）"
                  onChange={(e) => onChangeAiVision({ ...aiVision, model: e.target.value })}
                  style={{
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid var(--line-strong)',
                    background: 'var(--bg-content)',
                    color: 'var(--text-primary)',
                    padding: '0 10px',
                    fontSize: 12
                  }}
                />
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-tertiary)' }}>本地工作空间数据（IndexedDB v2 + 二进制 PDF）</div>
            <button className="chip-action" style={{ height: 38, justifyContent: 'flex-start' }} onClick={onExportBackup}>
              <Download size={15} />
              <span>导出全部笔记本与导图（JSON 备份）</span>
            </button>
            <label className="chip-action" style={{ height: 38, justifyContent: 'flex-start', cursor: 'pointer' }}>
              <Upload size={15} />
              <span>从 JSON 备份恢复数据</span>
              <input
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then(onImportBackup);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              className="chip-action"
              style={{ height: 38, justifyContent: 'flex-start', color: 'var(--danger)' }}
              onClick={onResetDemo}
            >
              <RotateCcw size={15} />
              <span>重置为初始示例书架数据</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
