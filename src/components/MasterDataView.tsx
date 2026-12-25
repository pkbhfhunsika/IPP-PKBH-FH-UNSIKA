import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  MANAGEMENT_MASTER_CATEGORIES,
  MASTER_CATEGORY_LABELS,
  type MasterDataCategory,
  type MasterDataItem,
  type UserProfile,
} from '../types/ipp';
import { canManageMasterCategory } from '../lib/permissions';

interface MasterDataViewProps {
  masterItems: MasterDataItem[];
  profile: UserProfile | null;
  email?: string | null;
  emailVerified?: boolean;
  onCreate: (category: MasterDataCategory, value: string, requiredByDefault: boolean) => Promise<unknown>;
  onUpdate: (item: MasterDataItem, updates: { value: string; requiredByDefault: boolean; active: boolean }) => Promise<void>;
  onDelete: (item: MasterDataItem) => Promise<void>;
}

export function MasterDataView({
  masterItems,
  profile,
  email,
  emailVerified,
  onCreate,
  onUpdate,
  onDelete,
}: MasterDataViewProps) {
  const permittedCategories = useMemo(
    () =>
      MANAGEMENT_MASTER_CATEGORIES.filter((cat) =>
        canManageMasterCategory(profile, cat, email, emailVerified)
      ),
    [profile, email, emailVerified]
  );

  const [selectedCat, setSelectedCat] = useState<MasterDataCategory>(
    permittedCategories[0] || 'CLASSIFICATION'
  );
  const [newVal, setNewVal] = useState('');
  const [newRequired, setNewRequired] = useState(true);
  const [busy, setBusy] = useState(false);

  const activeCategory = permittedCategories.includes(selectedCat)
    ? selectedCat
    : permittedCategories[0] || 'CLASSIFICATION';

  const items = useMemo(
    () => masterItems.filter((m) => m.category === activeCategory),
    [masterItems, activeCategory]
  );

  const isChecklistCategory =
    activeCategory === 'CHECKLIST_ADMIN' || activeCategory === 'CHECKLIST_HEARING';

  if (permittedCategories.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Akun Anda tidak memiliki izin untuk mengelola Master Data.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Category Selector */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden h-fit">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 className="text-sm font-semibold text-slate-900">Kategori Master Data</h2>
          <p className="text-xs text-slate-500">Hanya kategori sesuai izin akun yang dapat diubah</p>
        </div>
        <div className="divide-y divide-slate-100">
          {permittedCategories.map((cat) => {
            const count = masterItems.filter((m) => m.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCat(cat)}
                className={`w-full text-left px-4 py-3 flex items-center justify-between text-xs transition-colors ${
                  activeCategory === cat ? 'bg-slate-900 text-white font-semibold' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{MASTER_CATEGORY_LABELS[cat]}</span>
                <span className="font-mono tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Items Manager */}
      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{MASTER_CATEGORY_LABELS[activeCategory]}</h3>
            <p className="text-xs text-slate-500">
              Perubahan langsung tersinkronisasi ke dropdown aplikasi Android dan validasi Import Excel.
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newVal.trim()) return;
              setBusy(true);
              try {
                await onCreate(activeCategory, newVal, isChecklistCategory ? newRequired : false);
                setNewVal('');
              } finally {
                setBusy(false);
              }
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              required
              value={newVal}
              onChange={(e) => setNewVal(e.target.value)}
              placeholder={`Tambah ${MASTER_CATEGORY_LABELS[activeCategory]} baru...`}
              className="flex-1 min-w-[220px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            {isChecklistCategory && (
              <label className="flex items-center gap-1.5 text-xs text-slate-700 px-2">
                <input
                  type="checkbox"
                  checked={newRequired}
                  onChange={(e) => setNewRequired(e.target.checked)}
                />
                Wajib Default
              </label>
            )}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah
            </button>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {items.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada data pada kategori {MASTER_CATEGORY_LABELS[activeCategory]}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {items.map((item) => (
                <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className={`text-sm font-medium ${item.active === false ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                      {item.value}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Status: {item.active === false ? 'Nonaktif' : 'Aktif'}
                      {isChecklistCategory ? ` · ${item.requiredByDefault ? 'Wajib Default' : 'Opsional'}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(item, {
                          value: item.value,
                          requiredByDefault: item.requiredByDefault,
                          active: item.active === false,
                        })
                      }
                      className="px-2.5 py-1 text-xs border border-slate-300 text-slate-700 rounded-md hover:bg-white"
                    >
                      {item.active === false ? 'Aktifkan' : 'Nonaktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(item)}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                      title="Hapus"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
