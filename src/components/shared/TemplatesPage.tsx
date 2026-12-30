import React, { useMemo, useState } from 'react';
import { CloudUpload, Eye, FileText, Trash2 } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { formatDateTime } from '../../lib/exportUtils';
import { deleteReviewTemplate, uploadReviewTemplate } from '../../services/portalService';
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, EmptyState, INPUT_CLS, Modal, PdfPreviewModal, SectionHeader } from '../ui/Primitives';

export function TemplatesPage({ canManage = true }: { canManage?: boolean }) {
  const { session, db, refresh, notify, openPdfPreview } = usePortal();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [stageId, setStageId] = useState('');
  const [docLabel, setDocLabel] = useState('Review PDF');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ url: string; fileName: string } | null>(null);

  const stages = useMemo(
    () => (db ? [...db.review_stages].sort((a, b) => a.stage_number - b.stage_number) : []),
    [db]
  );
  const templates = db?.review_templates ?? [];

  if (!session || !db) return null;

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        eyebrow="Review Document Templates"
        title={`Templates (${templates.length})`}
        subtitle="Upload reference PDF templates for each review document so students can preview them before uploading."
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setStageId(stages[0]?.id ?? '');
                setDocLabel('Review PDF');
                setTitle('');
                setDesc('');
                setFile(null);
                setUploadOpen(true);
              }}
              className={BTN_PRIMARY}
            >
              <CloudUpload className="w-4 h-4" /> Upload Template
            </button>
          ) : undefined
        }
      />

      {templates.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No Templates Uploaded Yet"
          description="Upload PDF templates here so reviewers and coordinators can attach them to required review documents."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((t) => {
            const stg = stages.find((s) => s.id === t.stage_id);
            return (
              <Card key={t.id} className="p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge tone="primary">{stg?.name ?? 'General'}</Badge>
                    <Badge tone="neutral">{t.document_label}</Badge>
                  </div>
                  <h2 className="font-headline text-title-md text-on-surface mt-1">{t.title}</h2>
                  {t.description && <p className="font-body text-[12px] text-on-surface-muted">{t.description}</p>}
                  <p className="font-mono text-[11px] text-primary truncate">{t.file_name}</p>
                  <p className="font-body text-[11px] text-on-surface-muted">Uploaded {formatDateTime(t.created_at)}</p>
                </div>
                <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void openPdfPreview(t.file_path, t.file_name)}
                    className={BTN_OUTLINE}
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteReviewTemplate(t.id, t.file_path);
                          await refresh();
                          notify('Template removed.', 'info');
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Unable to delete template.', 'error');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-error-container text-error font-label text-[11px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Review Template PDF" subtitle="Students can view this template before uploading their submission.">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file) {
              notify('Please choose a PDF file.', 'error');
              return;
            }
            setUploading(true);
            try {
              await uploadReviewTemplate(session, {
                stageId: stageId || null,
                documentLabel: docLabel,
                title,
                description: desc,
                file,
              });
              setUploadOpen(false);
              await refresh();
              notify('Template PDF uploaded!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Upload failed.', 'error');
            } finally {
              setUploading(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Review Stage</span>
            <select value={stageId} onChange={(e) => setStageId(e.target.value)} className={INPUT_CLS}>
              <option value="">General (All Reviews)</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>{s.name} — {s.subtitle}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Document Slot Name</span>
            <input required value={docLabel} onChange={(e) => setDocLabel(e.target.value)} placeholder="e.g., Literature Survey, Review Report" className={INPUT_CLS} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Template Title *</span>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enter template title" className={INPUT_CLS} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Short Instructions (Optional)</span>
            <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Short instructions for students..." className={INPUT_CLS} />
          </label>
          <div className="flex flex-col gap-2">
            <span className="font-label text-[11px] uppercase text-primary">Template PDF File (Max 15 MB)</span>
            <label className="p-4 rounded-xl border-2 border-dashed border-outline bg-surface-canvas flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:border-primary transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
                  <CloudUpload className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-label text-body-sm font-bold text-on-surface truncate">
                    {file ? file.name : 'Choose PDF template to upload'}
                  </p>
                  <p className="font-body text-[11px] text-on-surface-muted">
                    {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB • PDF ready` : 'application/pdf, .pdf • Max 15 MB'}
                  </p>
                </div>
              </div>
              <span className={BTN_OUTLINE}>Browse File</span>
              <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="hidden" />
            </label>
            {file && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setLocalPreview({ url: URL.createObjectURL(file), fileName: file.name })}
                  className="inline-flex items-center gap-1.5 font-label text-[12px] text-primary hover:underline"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview Selected PDF
                </button>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUploadOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={uploading} className={BTN_PRIMARY}>
              {uploading ? 'Uploading...' : 'Upload Template'}
            </button>
          </div>
        </form>
      </Modal>

      <PdfPreviewModal
        open={Boolean(localPreview)}
        url={localPreview?.url ?? null}
        fileName={localPreview?.fileName ?? 'Template Preview.pdf'}
        onClose={() => {
          if (localPreview?.url) URL.revokeObjectURL(localPreview.url);
          setLocalPreview(null);
        }}
      />
    </div>
  );
}
