import React, { useEffect, useState } from 'react';
import { Check, Download, FileSpreadsheet } from 'lucide-react';
import type { PendingExportRequest } from '../../lib/exportUtils';
import { BTN_OUTLINE, BTN_PRIMARY, Modal } from '../ui/Primitives';

export function ExportFieldSelectorModal({
  request,
  onClose,
  onConfirm,
}: {
  request: PendingExportRequest | null;
  onClose: () => void;
  onConfirm: (selectedKeys: string[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (request) {
      setSelected(new Set(request.columns.map((c) => c.key)));
    }
  }, [request]);

  if (!request) return null;

  const allSelected = selected.size === request.columns.length;
  const toggleKey = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <Modal
      open={Boolean(request)}
      onClose={onClose}
      title={`Select Fields for ${request.kind === 'excel' ? 'Excel' : 'PDF'} Export`}
      subtitle={`${request.filename} • ${request.rows.length} record(s)`}
      zIndexClass="z-[75]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-subtle">
          <span className="font-label text-[12px] text-on-surface-muted">
            {selected.size} of {request.columns.length} fields selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelected(new Set(request.columns.map((c) => c.key)))}
              disabled={allSelected}
              className="font-label text-[12px] text-primary hover:underline disabled:opacity-40"
            >
              Select All
            </button>
            <span className="text-outline">•</span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              disabled={selected.size === 0}
              className="font-label text-[12px] text-on-surface-muted hover:text-primary disabled:opacity-40"
            >
              Clear All
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[45vh] overflow-y-auto pr-1">
          {request.columns.map((col) => {
            const isChecked = selected.has(col.key);
            return (
              <button
                key={col.key}
                type="button"
                onClick={() => toggleKey(col.key)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors ${
                  isChecked
                    ? 'bg-primary-container/35 border-primary/40 text-on-surface'
                    : 'bg-surface-canvas border-outline-subtle text-on-surface-muted'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                    isChecked
                      ? 'bg-primary border-primary text-white'
                      : 'bg-white border-outline'
                  }`}
                >
                  {isChecked && <Check className="w-3 h-3" />}
                </span>
                <span className="font-label text-[12px] font-semibold truncate">{col.header}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-subtle">
          <button type="button" onClick={onClose} className={BTN_OUTLINE}>
            Cancel
          </button>
          <button
            type="button"
            disabled={selected.size === 0}
            onClick={() => onConfirm(Array.from(selected))}
            className={BTN_PRIMARY}
          >
            {request.kind === 'excel' ? (
              <FileSpreadsheet className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Download {request.kind === 'excel' ? 'Excel' : 'PDF'} ({selected.size})
          </button>
        </div>
      </div>
    </Modal>
  );
}
