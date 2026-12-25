import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { LegalAidService, LegalCase, ServiceStatus } from '../types/ipp';
import { formatDateId, todayIsoWib } from '../lib/caseUtils';

interface ServicesViewProps {
  cases: LegalCase[];
  services: LegalAidService[];
  canInput: boolean;
  onCreateService: (
    caseItem: LegalCase,
    payload: {
      beneficiaryName: string;
      serviceType: string;
      serviceDate: string;
      assignedOfficer: string;
      serviceResult: string;
      serviceStatus: ServiceStatus;
      notes: string;
    }
  ) => Promise<void>;
  onUpdateService: (svc: LegalAidService, updates: Partial<LegalAidService>) => Promise<void>;
}

export function ServicesView({
  cases,
  services,
  canInput,
  onCreateService,
  onUpdateService,
}: ServicesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ServiceStatus>('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState(cases[0]?.id || '');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [serviceType, setServiceType] = useState('Konsultasi Hukum & Pendampingan');
  const [serviceDate, setServiceDate] = useState(todayIsoWib());
  const [assignedOfficer, setAssignedOfficer] = useState('');
  const [serviceResult, setServiceResult] = useState('');
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>('BERJALAN');
  const [busy, setBusy] = useState(false);

  const activeCaseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);
  const visibleServices = useMemo(() => {
    return services.filter((s) => {
      if (!activeCaseMap.has(s.caseId)) return false;
      if (statusFilter !== 'ALL' && s.serviceStatus !== statusFilter) return false;
      return true;
    });
  }, [services, activeCaseMap, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['ALL', 'TERJADWAL', 'BERJALAN', 'SELESAI'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {st === 'ALL' ? 'Semua Layanan' : st}
            </button>
          ))}
        </div>

        {canInput && cases.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const target = activeCaseMap.get(selectedCaseId) || cases[0];
              if (target && !beneficiaryName) setBeneficiaryName((target.defendants || [])[0] || '');
              setShowAdd((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Catat Layanan Bantuan
          </button>
        )}
      </div>

      {showAdd && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const target = activeCaseMap.get(selectedCaseId) || cases[0];
            if (!target) return;
            setBusy(true);
            try {
              await onCreateService(target, {
                beneficiaryName: beneficiaryName || (target.defendants || [])[0] || '-',
                serviceType,
                serviceDate,
                assignedOfficer,
                serviceResult,
                serviceStatus,
                notes: '',
              });
              setShowAdd(false);
              setServiceResult('');
            } finally {
              setBusy(false);
            }
          }}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={selectedCaseId || cases[0]?.id || ''}
              onChange={(e) => {
                setSelectedCaseId(e.target.value);
                const c = activeCaseMap.get(e.target.value);
                if (c) setBeneficiaryName((c.defendants || [])[0] || '');
              }}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber} — {(c.defendants || [])[0]}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={beneficiaryName}
              onChange={(e) => setBeneficiaryName(e.target.value)}
              placeholder="Nama Penerima Bantuan"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value)}
              placeholder="Jenis Layanan"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="date"
              value={serviceDate}
              onChange={(e) => setServiceDate(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={assignedOfficer}
              onChange={(e) => setAssignedOfficer(e.target.value)}
              placeholder="Petugas / Advokat"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <select
              value={serviceStatus}
              onChange={(e) => setServiceStatus(e.target.value as ServiceStatus)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="TERJADWAL">TERJADWAL</option>
              <option value="BERJALAN">BERJALAN</option>
              <option value="SELESAI">SELESAI</option>
            </select>
            <input
              type="text"
              value={serviceResult}
              onChange={(e) => setServiceResult(e.target.value)}
              placeholder="Hasil / Ringkasan"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
          >
            {busy ? 'Menyimpan...' : 'Simpan Layanan'}
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {visibleServices.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada data layanan bantuan hukum tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nomor Perkara</th>
                  <th className="py-3 px-4">Penerima Bantuan</th>
                  <th className="py-3 px-4">Jenis Layanan</th>
                  <th className="py-3 px-4">Tanggal &amp; Petugas</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visibleServices.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-medium text-slate-900">{s.caseNumber || '-'}</td>
                    <td className="py-3 px-4 text-slate-800">{s.beneficiaryName}</td>
                    <td className="py-3 px-4 text-slate-800">
                      <div className="font-medium">{s.serviceType}</div>
                      {s.serviceResult && <div className="text-slate-500">{s.serviceResult}</div>}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {formatDateId(s.serviceDate)} · {s.assignedOfficer || '-'}
                    </td>
                    <td className="py-3 px-4">
                      {canInput ? (
                        <select
                          value={s.serviceStatus}
                          onChange={(e) =>
                            onUpdateService(s, { serviceStatus: e.target.value as ServiceStatus })
                          }
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        >
                          <option value="TERJADWAL">TERJADWAL</option>
                          <option value="BERJALAN">BERJALAN</option>
                          <option value="SELESAI">SELESAI</option>
                        </select>
                      ) : (
                        <span className="font-medium text-slate-900">{s.serviceStatus}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
