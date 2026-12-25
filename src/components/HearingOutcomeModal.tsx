import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  HEARING_STATUS_LABELS,
  type DocumentChecklist,
  type Hearing,
  type HearingStatus,
  type LegalCase,
} from '../types/ipp';
import { getExpectedStandardChecklists, todayIsoWib } from '../lib/caseUtils';
import type { MasterDataItem } from '../types/ipp';

interface HearingOutcomeModalProps {
  caseItem: LegalCase;
  existingHearing?: Hearing;
  checklists: DocumentChecklist[];
  masterItems: MasterDataItem[];
  agendaOptions: string[];
  onClose: () => void;
  onSave: (payload: {
    existingHearingId?: string;
    hearingDate: string;
    hearingTime: string;
    hearingAgenda: string;
    hearingStatus: HearingStatus;
    hearingResult: string;
    receivedDocumentTypes: string[];
    nextHearingDate: string;
    nextHearingTime: string;
    nextHearingAgenda: string;
    followUp: string;
    notes: string;
  }) => Promise<void>;
}

export function HearingOutcomeModal({
  caseItem,
  existingHearing,
  checklists,
  masterItems,
  agendaOptions,
  onClose,
  onSave,
}: HearingOutcomeModalProps) {
  const [hearingDate, setHearingDate] = useState(existingHearing?.hearingDate || todayIsoWib());
  const [hearingTime, setHearingTime] = useState(existingHearing?.hearingTime || '09:00 WIB');
  const [hearingAgenda, setHearingAgenda] = useState(
    existingHearing?.hearingAgenda || caseItem.nextHearingAgenda || agendaOptions[0] || 'Pembacaan Dakwaan'
  );
  const [hearingStatus, setHearingStatus] = useState<HearingStatus>(
    existingHearing?.hearingStatus === 'TERJADWAL'
      ? 'TERLAKSANA'
      : existingHearing?.hearingStatus || 'TERLAKSANA'
  );
  const [hearingResult, setHearingResult] = useState(existingHearing?.hearingResult || '');
  const [receivedDocs, setReceivedDocs] = useState<string[]>(existingHearing?.receivedDocumentTypes || []);
  const [nextHearingDate, setNextHearingDate] = useState(existingHearing?.nextHearingDate || '');
  const [nextHearingTime, setNextHearingTime] = useState('09:00 WIB');
  const [nextHearingAgenda, setNextHearingAgenda] = useState(existingHearing?.nextHearingAgenda || '');
  const [followUp, setFollowUp] = useState(existingHearing?.followUp || caseItem.followUp || '');
  const [notes, setNotes] = useState(existingHearing?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Combine standard + existing checklist names for quick toggle during hearing outcome
  const docCandidates = Array.from(
    new Set([
      ...getExpectedStandardChecklists(masterItems).map((d) => d.documentType),
      ...checklists.filter((c) => c.caseId === caseItem.id).map((c) => c.documentType),
    ])
  );

  const toggleDoc = (docName: string) => {
    setReceivedDocs((prev) =>
      prev.includes(docName) ? prev.filter((x) => x !== docName) : [...prev, docName]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave({
        existingHearingId: existingHearing?.id,
        hearingDate,
        hearingTime,
        hearingAgenda,
        hearingStatus,
        hearingResult,
        receivedDocumentTypes: receivedDocs,
        nextHearingDate,
        nextHearingTime: nextHearingDate ? nextHearingTime : '',
        nextHearingAgenda,
        followUp,
        notes,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil sidang.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Input Hasil Persidangan</h3>
            <p className="text-xs text-slate-500 font-mono">{caseItem.caseNumber}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal Sidang</label>
              <input
                type="date"
                required
                value={hearingDate}
                onChange={(e) => setHearingDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jam Sidang</label>
              <input
                type="text"
                value={hearingTime}
                onChange={(e) => setHearingTime(e.target.value)}
                placeholder="09:00 WIB"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status Pelaksanaan</label>
              <select
                value={hearingStatus}
                onChange={(e) => setHearingStatus(e.target.value as HearingStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(HEARING_STATUS_LABELS) as HearingStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {HEARING_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Agenda Sidang</label>
            <input
              type="text"
              required
              list="agenda-master-options"
              value={hearingAgenda}
              onChange={(e) => setHearingAgenda(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <datalist id="agenda-master-options">
              {agendaOptions.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Hasil / Berita Acara Singkat Sidang</label>
            <textarea
              rows={3}
              required
              value={hearingResult}
              onChange={(e) => setHearingResult(e.target.value)}
              placeholder="Catat hasil sidang secara ringkas dan jelas..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Dokumen Persidangan yang Diterima Saat Sidang (Opsional)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-3 border border-slate-200 rounded-lg bg-slate-50">
              {docCandidates.map((docName) => (
                <label key={docName} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={receivedDocs.includes(docName)}
                    onChange={() => toggleDoc(docName)}
                    className="rounded border-slate-300"
                  />
                  <span className="truncate">{docName}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-slate-900">Jadwal Sidang Berikutnya (Otomatis Sinkron ke Perkara)</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal Berikutnya</label>
                <input
                  type="date"
                  value={nextHearingDate}
                  onChange={(e) => setNextHearingDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jam Berikutnya</label>
                <input
                  type="text"
                  value={nextHearingTime}
                  onChange={(e) => setNextHearingTime(e.target.value)}
                  placeholder="09:00 WIB"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Agenda Berikutnya</label>
                <input
                  type="text"
                  list="agenda-master-options"
                  value={nextHearingAgenda}
                  onChange={(e) => setNextHearingAgenda(e.target.value)}
                  placeholder="Contoh: Pemeriksaan Saksi"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tindak Lanjut</label>
              <input
                type="text"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Koordinasi saksi / susun pledoi..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Catatan Tambahan</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Hasil Sidang'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
