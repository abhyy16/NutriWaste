import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, Plus, Sparkles, Check, Search, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getAllDietOptions, saveCustomDiet } from '../constants/dietOptions';

interface DietSelectProps {
  value: string;
  onChange: (value: string) => void;
  knownTransactionDiets?: string[];
  placeholder?: string;
  className?: string;
  id?: string;
}

export default function DietSelect({
  value,
  onChange,
  knownTransactionDiets = [],
  placeholder = 'Pilih atau ketik jenis diet...',
  className = '',
  id
}: DietSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync available options
  useEffect(() => {
    const all = getAllDietOptions(knownTransactionDiets);
    setOptions(all);
  }, [knownTransactionDiets]);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = options.filter(opt =>
    opt.toLowerCase().includes(query.toLowerCase())
  );

  const isExactMatch = options.some(opt => opt.toLowerCase() === (query || value).trim().toLowerCase());
  const canAddNew = query.trim() !== '' && !isExactMatch;

  const handleSelectOption = (opt: string) => {
    onChange(opt);
    saveCustomDiet(opt);
    setIsOpen(false);
    setQuery('');
  };

  const handleAddNew = (newDietName: string) => {
    const trimmed = newDietName.trim();
    if (!trimmed) return;
    saveCustomDiet(trimmed);
    const updated = getAllDietOptions([...knownTransactionDiets, trimmed]);
    setOptions(updated);
    onChange(trimmed);
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className={`relative ${className}`} id={id || 'diet-select-container'}>
      {/* Trigger Button / Input Display */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setIsOpen(!isOpen);
            if (!isOpen) {
              setTimeout(() => inputRef.current?.focus(), 50);
            }
          }}
          className="w-full min-h-[52px] px-4 py-3 bg-white border border-slate-300/80 rounded-2xl flex items-center justify-between gap-2 text-left text-slate-800 font-bold hover:border-emerald-500/70 focus:ring-2 focus:ring-emerald-200 focus:border-emerald-500 transition-colors shadow-2xs active:scale-[0.98]"
        >
          <div className="flex items-center gap-2 overflow-hidden flex-1">
            <span className={`text-sm truncate ${value ? 'text-slate-800 font-bold' : 'text-slate-400 font-normal'}`}>
              {value || placeholder}
            </span>
          </div>
          <ChevronDown
            size={18}
            className={`text-slate-400 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-emerald-600' : ''}`}
          />
        </button>
      </div>

      {/* Popover Dropdown */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -4 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            style={{ transformOrigin: 'top center' }}
            className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white rounded-2xl border border-slate-200 shadow-[0_12px_30px_-8px_rgba(15,23,42,0.15)] overflow-hidden"
          >
            {/* Search & Custom Input Bar */}
            <div className="p-2.5 border-b border-slate-100 bg-slate-50/70">
              <div className="relative flex items-center">
                <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (canAddNew) {
                        handleAddNew(query);
                      } else if (filteredOptions.length > 0) {
                        handleSelectOption(filteredOptions[0]);
                      }
                    }
                  }}
                  placeholder="Cari atau ketik jenis diet baru..."
                  className="w-full pl-8 pr-8 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-200 rounded-xl outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-400 placeholder:font-normal placeholder:text-slate-400"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400 mt-1.5 px-1 flex items-center gap-1 font-medium">
                <Sparkles size={11} className="text-emerald-500" />
                Diet yang Anda ketik otomatis tersimpan sebagai opsi permanen
              </p>
            </div>

            {/* List of Options */}
            <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
              {/* Option to create new custom diet if typed something not in list */}
              {canAddNew && (
                <button
                  type="button"
                  onClick={() => handleAddNew(query)}
                  className="w-full px-3 py-2.5 bg-emerald-50 hover:bg-emerald-100/90 text-emerald-800 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors text-left border border-emerald-200 shadow-2xs cursor-pointer active:scale-[0.98]"
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <div className="p-1 bg-emerald-600 text-white rounded-lg">
                      <Plus size={12} />
                    </div>
                    <span className="truncate">Gunakan & Simpan: &ldquo;<strong>{query.trim()}</strong>&rdquo;</span>
                  </div>
                  <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-200/80 text-emerald-900 px-1.5 py-0.5 rounded">
                    Diet Baru
                  </span>
                </button>
              )}

              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt) => {
                  const isSelected = value === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleSelectOption(opt)}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-700 hover:bg-slate-100/80 active:bg-slate-200/60'
                      }`}
                    >
                      <span className="truncate">{opt}</span>
                      {isSelected && <Check size={14} className="shrink-0 text-white" />}
                    </button>
                  );
                })
              ) : (
                !canAddNew && (
                  <div className="p-4 text-center text-slate-400 text-xs italic">
                    Tidak ada opsi jenis diet yang cocok.
                  </div>
                )
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
