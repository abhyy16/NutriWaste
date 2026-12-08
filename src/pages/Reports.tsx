import { useState, useEffect } from 'react';
import { collection, getDocs, query, orderBy, where, doc, setDoc, updateDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Transaction, Menu, Ward, COMSTOCK_VALUES, MealTime } from '../types';
import { format, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { FileDown, Table as TableIcon, Calendar, Clock, User, HardDrive, Utensils, BarChart2, Layers, Search, X, Info, FileText, Activity, ShieldCheck, ChevronDown, ChevronUp, Pencil, Edit3, Save, CheckCircle2, Trash2, AlertTriangle, Eye, FileSpreadsheet, Download, Maximize2, Minimize2, ExternalLink, Printer, ZoomIn, ZoomOut, RotateCcw, LayoutList, ClipboardCheck } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../hooks/useAuth';
import { calculateCumulativeWasteFromRecaps, calculateCumulativeWasteFromTransactions, calculateComstockOrWeightPercentage, getTransactionWastePercentage, getPatientKey, getTransactionCycleDay, getComstockPercentage, PatientWasteBreakdown, parseTimestampToDate } from '../lib/recap';
import DietSelect from '../components/DietSelect';
import { saveCustomDiet } from '../constants/dietOptions';

interface BarChartItem {
  label: string;
  percentage: number;
  count: number;
  totalPatients: number;
  totalCumulativeWaste: number;
  patientBreakdown: PatientWasteBreakdown[];
}

function MiniBarChartCard({ title, data, maxItem, minItem, icon: Icon }: {
  title: string;
  data: BarChartItem[];
  maxItem: BarChartItem | null;
  minItem: BarChartItem | null;
  icon: any;
}) {
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [expandedPatientKey, setExpandedPatientKey] = useState<string | null>(null);

  return (
    <div className="bg-white p-6 rounded-[2.5rem] border border-slate-200/85 shadow-[0_10px_30px_-15px_rgba(148,163,184,0.12)] flex flex-col space-y-5 transition-all duration-300 hover:shadow-[0_20px_45px_-12px_rgba(148,163,184,0.18)] hover:border-slate-350">
      <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 bg-[#f0fdf4] text-emerald-600 rounded-2xl border border-emerald-100">
            <Icon size={16} />
          </div>
          <div>
            <h4 className="font-display font-black text-slate-800 text-sm tracking-tight">{title}</h4>
            <p className="text-[10px] text-slate-400 font-medium">Klik pada bar untuk lihat rincian rumus & asal nilai</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowFormulaModal(!showFormulaModal)}
          className="flex items-center gap-1 text-[9px] font-black tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 px-2.5 py-1.5 rounded-xl uppercase font-display transition cursor-pointer"
        >
          <Info size={12} />
          <span>Rumus Chart</span>
        </button>
      </div>

      {showFormulaModal && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="bg-slate-900 text-slate-100 p-4 rounded-2xl text-xs space-y-2 border border-slate-800"
        >
          <div className="flex items-center justify-between">
            <span className="font-black text-emerald-400 uppercase tracking-wider text-[10px] flex items-center gap-1 font-display">
              <Activity size={12} /> Rumus Rekapitulasi Kumulatif Sisa Makanan
            </span>
            <button type="button" onClick={() => setShowFormulaModal(false)} className="text-slate-400 hover:text-white">
              <X size={14} />
            </button>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            Sesuai standar manajemen gizi RS, persentase waste tiap kategori dihitung dengan rumus:
          </p>
          <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 font-mono text-[11px] text-emerald-300 text-center font-bold">
            Persentase Kategori (%) = (Σ Rata-rata Sisa Pasien) / (Jumlah Pasien Terlibat)
          </div>
          <p className="text-[10px] text-slate-400 italic">
            Contoh Makanan Pokok: Pasien A (50%) + Pasien B (58%) = 108% total sisa. Dibagi 2 Pasien = 54.0%.
          </p>
        </motion.div>
      )}

      <div className="flex-1 space-y-3 pt-1">
        {data.map((item) => {
          const isMax = maxItem && maxItem.label === item.label && item.count > 0;
          const isMin = minItem && minItem.label === item.label && item.count > 0 && (maxItem ? maxItem.label !== minItem.label : true);
          const isExpanded = expandedItem === item.label;

          return (
            <div key={item.label} className="bg-slate-50/60 p-3 rounded-2xl border border-slate-100 space-y-2 transition">
              <div className="flex justify-between items-center text-[11px] font-bold">
                <span className="text-slate-700 flex items-center gap-1.5 font-display flex-wrap">
                  {item.label}
                  <span className="text-[9.5px] text-slate-400 font-normal">
                    ({item.count}x asesmen • {item.totalPatients || 0} pasien)
                  </span>
                  {isMax && (
                    <span className="bg-rose-50 border border-rose-200 text-rose-600 text-[8px] font-black uppercase tracking-wider py-0.5 px-1.5 rounded-md">
                      Maks
                    </span>
                  )}
                  {isMin && (
                    <span className="bg-emerald-50 border border-emerald-200 text-emerald-600 text-[8px] font-black uppercase tracking-wider py-0.5 px-1.5 rounded-md">
                      Min
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className={`font-mono font-black text-xs sm:text-sm ${item.percentage > 20 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {item.percentage.toFixed(1)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpandedItem(isExpanded ? null : item.label)}
                    className="p-1 hover:bg-slate-200/60 rounded-lg transition text-slate-500 cursor-pointer flex items-center gap-0.5 text-[9.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100"
                    title="Klik untuk lihat rincian kalkulasi"
                  >
                    <span>{isExpanded ? 'Tutup' : 'Asal Nilai'}</span>
                    {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>
                </div>
              </div>

              <div 
                className="h-2.5 bg-slate-200/60 rounded-full overflow-hidden relative cursor-pointer" 
                onClick={() => setExpandedItem(isExpanded ? null : item.label)}
                title="Klik untuk lihat rincian kalkulasi"
              >
                <div 
                  className={`h-full rounded-full transition-all duration-500 bg-gradient-to-r ${
                    item.percentage > 20 ? 'from-rose-500 to-amber-500' : 'from-emerald-500 to-teal-500'
                  }`}
                  style={{ width: `${Math.min(item.percentage, 100)}%` }}
                />
              </div>

              {/* Step-by-step math calculation breakdown */}
              {isExpanded && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="pt-2 border-t border-slate-200/80 space-y-2 text-[10.5px] text-slate-600"
                >
                  <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-black text-slate-800 flex items-center gap-1 uppercase tracking-wider text-[9.5px] font-display">
                        <Activity size={12} className="text-emerald-600" />
                        Rincian Perhitungan: {item.label}
                      </p>
                      <span className="text-[9px] font-mono text-slate-400">Step-by-Step</span>
                    </div>

                    {item.patientBreakdown && item.patientBreakdown.length > 0 ? (
                      <div className="space-y-2.5">
                        <div>
                          <p className="font-bold text-slate-500 text-[9px] uppercase tracking-wider mb-1">
                            1. Rata-Rata Sisa Tiap Pasien ({item.totalPatients} Pasien Terlibat):
                          </p>
                          <p className="text-[9.5px] text-slate-400 italic mb-1.5">
                            Klik nama pasien untuk melihat rincian per jam makan / asesmennya:
                          </p>
                          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                            {item.patientBreakdown.map((p, idx) => {
                              const isPatientExpanded = expandedPatientKey === (p.patientKey || `${p.patientName}_${idx}`);
                              const patientIdKey = p.patientKey || `${p.patientName}_${idx}`;

                              return (
                                <div key={idx} className="bg-slate-50 rounded-xl border border-slate-200/80 overflow-hidden transition">
                                  <div 
                                    onClick={() => setExpandedPatientKey(isPatientExpanded ? null : patientIdKey)}
                                    className="flex justify-between items-center text-[10px] p-2 hover:bg-slate-100/90 cursor-pointer transition select-none"
                                  >
                                    <div className="flex items-center gap-1.5 truncate max-w-[200px]">
                                      <span className="font-bold text-slate-700">{p.patientName}</span>
                                      <span className="text-slate-400 font-normal text-[9px]">(RM: {p.medicalRecordNumber})</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0 font-mono">
                                      <span className={`font-bold ${p.avgWastePercentage > 20 ? 'text-rose-600' : 'text-emerald-700'}`}>
                                        {p.avgWastePercentage.toFixed(1)}%
                                      </span>
                                      <span className="text-emerald-800 bg-emerald-100/80 px-1.5 py-0.5 rounded text-[8.5px] font-bold flex items-center gap-0.5">
                                        {p.txCount}x asesmen {isPatientExpanded ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                                      </span>
                                    </div>
                                  </div>

                                  {isPatientExpanded && p.assessments && p.assessments.length > 0 && (
                                    <div className="bg-white p-2.5 border-t border-slate-200/70 space-y-1.5 text-[9px]">
                                      <p className="text-[8.5px] font-bold text-slate-500 uppercase tracking-wider">
                                        Rincian Asesmen Pasien ({p.assessments.length}x data observasi):
                                      </p>
                                      <div className="space-y-1">
                                        {p.assessments.map((a, aIdx) => (
                                          <div key={aIdx} className="flex justify-between items-center py-1 border-b border-slate-100 last:border-0">
                                            <div className="text-slate-600 truncate max-w-[180px]">
                                              <span className="font-bold text-slate-700 capitalize">
                                                {a.mealTime.replace('_', ' ')}
                                              </span>
                                              <span className="text-slate-400 ml-1">({a.dateStr})</span>
                                              {a.comstockScale !== undefined && a.comstockScale !== null && (
                                                <span className="text-slate-500 ml-1 font-mono text-[8px] bg-slate-100 px-1 rounded">
                                                  Skala {a.comstockScale}
                                                </span>
                                              )}
                                            </div>
                                            <span className={`font-mono font-bold ${a.percentage > 20 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                              {a.percentage.toFixed(1)}%
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                      <div className="pt-1.5 border-t border-slate-150 text-[8.5px] font-mono text-slate-600 bg-slate-50 p-2 rounded-lg">
                                        {p.assessments.every(a => a.comstockScale !== undefined && a.comstockScale !== null) ? (
                                          <>
                                            Rumus Skor Comstock: ({p.assessments.map(a => a.comstockScale).join(' + ')}) ÷ ({p.assessments.length} × 5) × 100% = <span className="font-bold text-slate-800">{p.avgWastePercentage.toFixed(1)}%</span>
                                          </>
                                        ) : (
                                          <>
                                            Perhitungan Rata-rata Pasien: ({p.assessments.map(a => `${a.percentage.toFixed(0)}%`).join(' + ')}) ÷ {p.assessments.length} = <span className="font-bold text-slate-800">{p.avgWastePercentage.toFixed(1)}%</span>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-200 space-y-1.5 font-mono text-[10px]">
                          <div className="flex justify-between text-slate-600">
                            <span>2. Total Kumulatif Sisa:</span>
                            <span className="font-bold">{item.totalCumulativeWaste?.toFixed(1) || '0.0'}%</span>
                          </div>
                          <div className="flex justify-between text-slate-600">
                            <span>3. Jumlah Pasien:</span>
                            <span className="font-bold">{item.totalPatients} orang</span>
                          </div>
                          <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-emerald-900 font-black text-[11px] bg-emerald-50/90 p-2 rounded-xl border border-emerald-200">
                            <span>Hasil: ({item.totalCumulativeWaste?.toFixed(1) || '0.0'}% ÷ {item.totalPatients})</span>
                            <span className="text-emerald-700 text-xs font-black">{item.percentage.toFixed(1)}%</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-400 italic text-[10px]">Belum ada data pasien pada kategori ini.</p>
                    )}
                  </div>
                </motion.div>
              )}
            </div>
          );
        })}
      </div>

      <div className="pt-4 border-t border-slate-150 grid grid-cols-2 gap-3 text-[10px]">
        <div className="p-3 rounded-2xl bg-rose-500/5 border border-rose-100">
          <p className="font-extrabold text-rose-500/80 uppercase tracking-widest text-[8.5px] font-display">Sisa Tertinggi</p>
          <p className="font-display font-black text-rose-700 truncate mt-1">
            {maxItem && maxItem.count > 0 
              ? `${maxItem.label} (${maxItem.percentage.toFixed(1)}%)`
              : 'Tidak ada data'}
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-100">
          <p className="font-extrabold text-emerald-500/80 uppercase tracking-widest text-[8.5px] font-display">Sisa Terendah</p>
          <p className="font-display font-black text-emerald-700 truncate mt-1">
            {minItem && minItem.count > 0 
              ? `${minItem.label} (${minItem.percentage.toFixed(1)}%)`
              : 'Tidak ada data'}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function Reports() {
  const { user, profile } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [selectedWard, setSelectedWard] = useState<string>('all');
  const [selectedMealTime, setSelectedMealTime] = useState<string>('all');
  const [selectedFoodType, setSelectedFoodType] = useState<string>('all');
  const [selectedDayOfWeek, setSelectedDayOfWeek] = useState<string>('all');
  const [selectedCycleDay, setSelectedCycleDay] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [showFilters, setShowFilters] = useState<boolean>(false);

  // Tab & Patient Editing States
  const [viewTab, setViewTab] = useState<'laporan_observasi' | 'rekap_pasien' | 'record_detail'>('laporan_observasi');
  const [editingGroup, setEditingGroup] = useState<{
    key: string;
    patientName: string;
    medicalRecordNumber: string;
    patientGender: string;
    patientAge: number;
    wardName: string;
    wardId: string;
    roomNumber: string;
    dietType: string;
    sharedReason: string;
    items: {
      id: string;
      foodType: string;
      mealTime: MealTime;
      comstockScale: number;
      reason: string;
      wasteWeight: number;
      consumptionWeight: number;
      menuId?: string;
    }[];
  } | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);

  const [editingPatient, setEditingPatient] = useState<{
    patientKey: string;
    medicalRecordNumber: string;
    patientName: string;
    patientGender: string;
    patientAge: number;
    wardName: string;
    roomNumber: string;
    dietType: string;
  } | null>(null);
  const [savingPatient, setSavingPatient] = useState(false);
  const [editingSingleTx, setEditingSingleTx] = useState<Transaction | null>(null);
  const [savingSingleTx, setSavingSingleTx] = useState(false);

  // Preview Modals State
  const [previewPdfModal, setPreviewPdfModal] = useState<{
    isOpen: boolean;
    title: string;
    blobUrl: string;
    filename: string;
    doc: jsPDF | null;
    isMaximized: boolean;
    viewMode: 'pdf' | 'interactive';
    zoomLevel: number;
  }>({
    isOpen: false,
    title: '',
    blobUrl: '',
    filename: '',
    doc: null,
    isMaximized: false,
    viewMode: 'pdf',
    zoomLevel: 100
  });

  const [previewExcelModal, setPreviewExcelModal] = useState<{
    isOpen: boolean;
    title: string;
    filename: string;
    headers: string[];
    rows: (string | number)[][];
    sheetName: string;
    wb: XLSX.WorkBook | null;
  }>({
    isOpen: false,
    title: '',
    filename: '',
    headers: [],
    rows: [],
    sheetName: '',
    wb: null
  });

  const openPdfPreview = (doc: jsPDF, filename: string, title: string) => {
    const blob = doc.output('blob');
    const blobUrl = URL.createObjectURL(blob);
    setPreviewPdfModal({
      isOpen: true,
      title,
      blobUrl,
      filename,
      doc,
      isMaximized: false,
      viewMode: 'pdf',
      zoomLevel: 100
    });
  };

  const openExcelPreview = (data: Record<string, any>[], filename: string, sheetName: string, title: string) => {
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    const headers = data.length > 0 ? Object.keys(data[0]) : [];
    const rows = data.map(item => headers.map(h => item[h]));

    setPreviewExcelModal({
      isOpen: true,
      title,
      filename,
      headers,
      rows,
      sheetName,
      wb
    });
  };

  const exportPatientToExcel = (patientName: string) => {
    const pTxs = transactions.filter(t => (t.patientName || '').toLowerCase() === (patientName || '').toLowerCase());
    const data = pTxs.map(t => {
      const menu = menus.find(m => m.id === t.menuId);
      const ward = wards.find(w => w.id === t.wardId);
      const stdW = (t.wasteWeight + t.consumptionWeight) || 400;
      const wastePercent = ((t.wasteWeight / stdW) * 100).toFixed(1);

      return {
        'Tanggal': format(t.timestamp || new Date(), 'dd/MM/yyyy'),
        'Waktu': format(t.timestamp || new Date(), 'HH:mm'),
        'Nama Pasien': t.patientName,
        'JK': t.patientGender || '-',
        'Umur': t.patientAge,
        'Unit/Bangsal': ward?.name || 'Unknown',
        'No. Kamar': t.roomNumber || '-',
        'PJ Ruangan': t.staffInCharge || '-',
        'Jenis Diet': t.dietType || 'Biasa',
        'Menu': menu?.foodItems || 'Menu Siklus',
        'Waktu Makan': (t.mealTime || '').replace('_', ' ').toUpperCase(),
        'Jenis Makanan': t.foodType || 'Makanan Pokok',
        'Berat Sisa (g)': t.wasteWeight,
        'Berat Standar (g)': stdW,
        'Persentase Waste (%)': wastePercent,
        'Alasan': t.reason || '-',
        'Petugas Entry': t.staffName || '-'
      };
    });

    const filename = `Sisa_Makan_${patientName.replace(/\s+/g, '_')}_${selectedMonth}.xlsx`;
    openExcelPreview(data, filename, 'Riwayat Sisa Makan', `Riwayat Sisa Makan Pasien: ${patientName}`);
  };

  const exportPatientToPDF = (patientName: string) => {
    const pTxs = transactions.filter(t => (t.patientName || '').toLowerCase() === (patientName || '').toLowerCase());
    const doc = new jsPDF('landscape');
    const printedAt = format(new Date(), 'dd/MM/yyyy HH:mm:ss');
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(`LAPORAN RIWAYAT SISA MAKANAN PASIEN: ${patientName.toUpperCase()}`, 14, 18);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100);
    doc.text(`Waktu Cetak / Input Realtime: ${printedAt} WITA`, 14, 25);

    const tableData = pTxs.map(t => {
      const ward = wards.find(w => w.id === t.wardId);
      const stdW = (t.wasteWeight + t.consumptionWeight) || 400;
      const wastePercent = ((t.wasteWeight / stdW) * 100).toFixed(0);
      const txTime = t.timestamp?.toDate ? t.timestamp.toDate() : (t.timestamp instanceof Date ? t.timestamp : new Date());

      return [
        format(txTime, 'dd/MM/yyyy HH:mm:ss'),
        ward?.name || t.wardName || '-',
        t.roomNumber || '-',
        (t.mealTime || '').replace('_', ' ').toUpperCase(),
        t.foodType || 'Makanan Pokok',
        `${t.wasteWeight}g / ${stdW}g`,
        `${wastePercent}%`,
        t.reason || '-'
      ];
    });

    autoTable(doc, {
      startY: 30,
      head: [['Waktu Input Realtime (Tanggal & Jam)', 'Unit/Bangsal', 'Kmr/Bed', 'Waktu Makan', 'Jenis Makanan', 'Skala & Sisa', 'Waste %', 'Alasan Sisa Makan']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [5, 150, 105], fontStyle: 'bold', halign: 'center' }, // emerald-600
      styles: { fontSize: 8.5, valign: 'middle' }
    });

    const filename = `Riwayat_Sisa_Makan_${patientName.replace(/\s+/g, '_')}_${selectedMonth}.pdf`;
    openPdfPreview(doc, filename, `Riwayat Sisa Makan Pasien: ${patientName}`);
  };

  useEffect(() => {
    setLoading(true);

    const unsubTx = onSnapshot(collection(db, 'transactions'), (snapshot) => {
      const txs = snapshot.docs.map(d => {
        const data = d.data();
        const ts = parseTimestampToDate(data.timestamp) || new Date();
        return {
          id: d.id,
          ...data,
          timestamp: ts
        } as Transaction;
      }).sort((a, b) => (b.timestamp?.getTime() || 0) - (a.timestamp?.getTime() || 0));

      setTransactions(txs);
      setLoading(false);
    }, (err) => {
      console.warn("Error subscribing to transactions:", err);
      setLoading(false);
    });

    const unsubMenus = onSnapshot(collection(db, 'menus'), (snapshot) => {
      setMenus(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Menu)));
    });

    const unsubWards = onSnapshot(collection(db, 'wards'), (snapshot) => {
      setWards(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Ward)));
    });

    return () => {
      unsubTx();
      unsubMenus();
      unsubWards();
    };
  }, []);

  // Dynamically consolidate all wards from collection and transactions
  const wardMap = new Map<string, { id: string; name: string }>();
  wards.forEach(w => {
    if (w.name?.trim()) wardMap.set(w.name.trim().toLowerCase(), { id: w.id, name: w.name.trim() });
  });
  transactions.forEach(t => {
    if (t.wardName?.trim()) {
      const key = t.wardName.trim().toLowerCase();
      if (!wardMap.has(key)) {
        wardMap.set(key, { id: t.wardId || t.wardName.trim(), name: t.wardName.trim() });
      }
    }
  });
  const allWards: { id: string; name: string }[] = Array.from(wardMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  const selectedWardObj = allWards.find(w => w.id === selectedWard);

  const monthTransactions = transactions.filter(t => {
    if (selectedMonth === 'all') return true;
    if (!t.timestamp) return true;
    try {
      const tMonth = format(t.timestamp, 'yyyy-MM');
      return tMonth === selectedMonth;
    } catch {
      return true;
    }
  });

  const filteredTransactions = monthTransactions.filter(t => {
    if (t.foodType === 'Semua (Komposit)') return false;
    const nameMatch = searchQuery === '' || (t.patientName || '').toLowerCase().includes(searchQuery.toLowerCase());
    const wardMatch = selectedWard === 'all' || 
      t.wardId === selectedWard || 
      (selectedWardObj && (t.wardName || '').trim().toLowerCase() === selectedWardObj.name.toLowerCase());
    const mealTimeMatch = selectedMealTime === 'all' || t.mealTime === selectedMealTime;
    const foodTypeMatch = selectedFoodType === 'all' || (t.foodType || 'Makanan Pokok') === selectedFoodType;
    
    let dayOfWeekNum = -1;
    if (t.timestamp) {
      dayOfWeekNum = t.timestamp.getDay();
    }
    const dayMap: Record<string, number> = {
      'minggu': 0, 'senin': 1, 'selasa': 2, 'rabu': 3, 'kamis': 4, 'jumat': 5, 'sabtu': 6
    };
    const dayOfWeekMatch = selectedDayOfWeek === 'all' || dayOfWeekNum === dayMap[selectedDayOfWeek.toLowerCase()];
    
    const cycleDayMatch = selectedCycleDay === 'all' || String(getTransactionCycleDay(t, menus)) === selectedCycleDay;
    
    return nameMatch && wardMatch && mealTimeMatch && foodTypeMatch && dayOfWeekMatch && cycleDayMatch;
  });

  // Calculate Recapitulation Per Patient
  const patientRecapMap = new Map<string, {
    patientKey: string;
    medicalRecordNumber: string;
    patientName: string;
    patientGender: string;
    patientAge: number;
    wardName: string;
    roomNumber: string;
    dietType: string;
    totalAssessments: number;
    totalWasteWeight: number;
    totalServedWeight: number;
    allItems: Transaction[];
    pagiItems: Transaction[];
    siangItems: Transaction[];
    malamItems: Transaction[];
    reasonsSet: Set<string>;
    staffSet: Set<string>;
    methodsSet: Set<string>;
    latestTimestamp: Date;
    sampleTx: Transaction;
    txIds: string[];
  }>();

  filteredTransactions.forEach(t => {
    const key = getPatientKey(t);
    const existing = patientRecapMap.get(key);
    const stdW = (t.wasteWeight + t.consumptionWeight) || 400;

    const mt = (t.mealTime || '').toLowerCase();
    const isPagi = mt.includes('pagi') || mt.includes('sarapan');
    const isMalam = mt.includes('malam');

    const tReason = (t.reason || '').trim();
    const tStaff = (t.staffName || t.staffInCharge || '').trim();
    const tMethod = (t.comstockScale !== undefined && t.comstockScale !== null) ? 'Comstock' : 'Timbang';
    const tDate = t.timestamp || new Date();

    if (!existing) {
      const reasonsSet = new Set<string>();
      if (tReason && tReason !== '-') reasonsSet.add(tReason);

      const staffSet = new Set<string>();
      if (tStaff && tStaff !== '-') staffSet.add(tStaff);

      const methodsSet = new Set<string>([tMethod]);

      patientRecapMap.set(key, {
        patientKey: key,
        medicalRecordNumber: t.medicalRecordNumber || '-',
        patientName: t.patientName,
        patientGender: t.patientGender || 'L',
        patientAge: t.patientAge || 0,
        wardName: t.wardName || wards.find(w => w.id === t.wardId)?.name || 'Ruang Rawat',
        roomNumber: t.roomNumber || '-',
        dietType: t.dietType || 'Biasa',
        totalAssessments: 1,
        totalWasteWeight: t.wasteWeight || 0,
        totalServedWeight: stdW,
        allItems: [t],
        pagiItems: isPagi ? [t] : [],
        siangItems: (!isPagi && !isMalam) ? [t] : [],
        malamItems: isMalam ? [t] : [],
        reasonsSet,
        staffSet,
        methodsSet,
        latestTimestamp: tDate,
        sampleTx: t,
        txIds: [t.id]
      });
    } else {
      existing.totalAssessments += 1;
      existing.totalWasteWeight += (t.wasteWeight || 0);
      existing.totalServedWeight += stdW;
      existing.allItems.push(t);
      existing.txIds.push(t.id);

      if (tReason && tReason !== '-') existing.reasonsSet.add(tReason);
      if (tStaff && tStaff !== '-') existing.staffSet.add(tStaff);
      existing.methodsSet.add(tMethod);
      if (tDate > existing.latestTimestamp) existing.latestTimestamp = tDate;

      if (isPagi) {
        existing.pagiItems.push(t);
      } else if (isMalam) {
        existing.malamItems.push(t);
      } else {
        existing.siangItems.push(t);
      }
    }
  });

  const patientRecaps = Array.from(patientRecapMap.values()).map(pr => {
    // Gunakan Rumus Skor Comstock standar: (Total Skor / [Jumlah Komponen x 5]) x 100%
    const wastePercentage = pr.allItems.length > 0
      ? calculateComstockOrWeightPercentage(pr.allItems)
      : (pr.totalServedWeight > 0 ? (pr.totalWasteWeight / pr.totalServedWeight) * 100 : 0);

    const pagiPercent = pr.pagiItems.length > 0 ? calculateComstockOrWeightPercentage(pr.pagiItems) : null;
    const siangPercent = pr.siangItems.length > 0 ? calculateComstockOrWeightPercentage(pr.siangItems) : null;
    const malamPercent = pr.malamItems.length > 0 ? calculateComstockOrWeightPercentage(pr.malamItems) : null;

    const reasonsStr = Array.from(pr.reasonsSet).join(', ') || '-';
    const staffStr = Array.from(pr.staffSet).join(', ') || 'Ahli Gizi';
    const methodStr = Array.from(pr.methodsSet).join('/') || 'Comstock';
    const latestDateStr = format(pr.latestTimestamp, 'dd/MM/yyyy HH:mm:ss');

    return {
      ...pr,
      wastePercentage,
      pagiPercent,
      siangPercent,
      malamPercent,
      reasonsStr,
      staffStr,
      methodStr,
      latestDateStr
    };
  });

  const { overallWastePercentage, totalCumulativeWaste, totalPatients } = calculateCumulativeWasteFromRecaps(patientRecaps);

  const openEditGroupModal = (pr: any) => {
    const foodCategories = [
      'Makanan Pokok',
      'Lauk Hewani',
      'Lauk Nabati',
      'Sayuran',
      'Buah'
    ];

    const pKey = pr.patientKey || getPatientKey(pr);
    const pTxs = transactions.filter(t => 
      getPatientKey(t) === pKey ||
      (pr.txIds && pr.txIds.includes(t.id)) ||
      ((t.patientName || '').toLowerCase() === (pr.patientName || '').toLowerCase() && (t.wardName || t.wardId || '') === (pr.wardName || pr.wardId || ''))
    );

    const defaultItems = foodCategories.map(cat => {
      const existingItem = pTxs.find((it: Transaction) => 
        (it.foodType || '').toLowerCase() === cat.toLowerCase()
      );

      if (existingItem) {
        return {
          id: existingItem.id,
          foodType: cat,
          mealTime: (existingItem.mealTime || 'makan_siang') as MealTime,
          comstockScale: existingItem.comstockScale !== undefined && existingItem.comstockScale !== null ? existingItem.comstockScale : 0,
          reason: existingItem.reason && existingItem.reason !== '-' ? existingItem.reason : '',
          wasteWeight: existingItem.wasteWeight || 0,
          consumptionWeight: existingItem.consumptionWeight || 400,
          menuId: existingItem.menuId
        };
      } else {
        const sampleItem = pTxs[0];
        return {
          id: `new_${cat.replace(/\s+/g, '_')}_${Date.now()}`,
          foodType: cat,
          mealTime: (sampleItem?.mealTime || 'makan_siang') as MealTime,
          comstockScale: 0,
          reason: '',
          wasteWeight: 0,
          consumptionWeight: 400,
          menuId: sampleItem?.menuId
        };
      }
    });

    const ward = wards.find(w => w.name === pr.wardName || w.id === pr.wardId);
    const initialReason = pTxs.find(t => t.reason && t.reason !== '-')?.reason || defaultItems.find(i => i.reason && i.reason !== '-')?.reason || '';

    setEditingGroup({
      key: pKey,
      patientName: pr.patientName || '',
      medicalRecordNumber: pr.medicalRecordNumber === '-' ? '' : (pr.medicalRecordNumber || ''),
      patientGender: pr.patientGender || 'L',
      patientAge: pr.patientAge || 0,
      wardName: pr.wardName || ward?.name || 'Rawat Inap',
      wardId: ward?.id || pr.wardId || '',
      roomNumber: pr.roomNumber === '-' ? '' : (pr.roomNumber || ''),
      dietType: pr.dietType || 'Biasa',
      sharedReason: initialReason,
      items: defaultItems.map(it => ({ ...it, reason: initialReason || it.reason }))
    });
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;

    setSavingGroup(true);
    try {
      if (editingGroup.dietType) {
        saveCustomDiet(editingGroup.dietType);
      }

      const sampleTx = transactions.find(t => 
        getPatientKey(t) === editingGroup.key ||
        (t.patientName || '').toLowerCase() === editingGroup.patientName.toLowerCase()
      );

      const promises = editingGroup.items.map(async (item) => {
        const stdW = 400;
        const wasteWeight = item.comstockScale !== undefined && item.comstockScale !== null ? (stdW * (getComstockPercentage(item.comstockScale) / 100)) : 0;
        const consumptionWeight = stdW - wasteWeight;

        if (item.id.startsWith('new_')) {
          const txRef = doc(collection(db, 'transactions'));
          await setDoc(txRef, {
            medicalRecordNumber: editingGroup.medicalRecordNumber || null,
            patientName: editingGroup.patientName,
            patientGender: editingGroup.patientGender || 'L',
            patientAge: Number(editingGroup.patientAge) || 0,
            wardName: editingGroup.wardName,
            wardId: editingGroup.wardId || sampleTx?.wardId || wards[0]?.id || '',
            roomNumber: editingGroup.roomNumber || null,
            dietType: editingGroup.dietType || 'Biasa',
            mealTime: item.mealTime || 'makan_siang',
            foodType: item.foodType,
            comstockScale: item.comstockScale,
            wasteWeight,
            consumptionWeight,
            reason: item.reason || null,
            staffId: profile?.id || sampleTx?.staffId || 'admin',
            staffName: profile?.name || sampleTx?.staffName || 'Ahli Gizi',
            staffInCharge: sampleTx?.staffInCharge || profile?.name || 'Ahli Gizi',
            menuId: item.menuId || sampleTx?.menuId || menus[0]?.id || '',
            timestamp: sampleTx?.timestamp || new Date()
          });
        } else {
          const txRef = doc(db, 'transactions', item.id);
          await updateDoc(txRef, {
            medicalRecordNumber: editingGroup.medicalRecordNumber || null,
            patientName: editingGroup.patientName,
            patientGender: editingGroup.patientGender || 'L',
            patientAge: Number(editingGroup.patientAge) || 0,
            wardName: editingGroup.wardName,
            wardId: editingGroup.wardId || sampleTx?.wardId || '',
            roomNumber: editingGroup.roomNumber || null,
            dietType: editingGroup.dietType || 'Biasa',
            mealTime: item.mealTime || 'makan_siang',
            foodType: item.foodType,
            comstockScale: item.comstockScale,
            wasteWeight,
            consumptionWeight,
            reason: item.reason || null
          });
        }
      });

      await Promise.all(promises);

      setTransactions(prev => prev.map(t => {
        const isMatch = getPatientKey(t) === editingGroup.key ||
          (t.patientName || '').toLowerCase() === editingGroup.patientName.toLowerCase();

        const updatedItem = editingGroup.items.find(it => it.id === t.id);

        if (updatedItem) {
          const stdW = 400;
          const wasteWeight = updatedItem.comstockScale !== undefined && updatedItem.comstockScale !== null ? (stdW * (getComstockPercentage(updatedItem.comstockScale) / 100)) : 0;
          const consumptionWeight = stdW - wasteWeight;

          return {
            ...t,
            medicalRecordNumber: editingGroup.medicalRecordNumber,
            patientName: editingGroup.patientName,
            patientGender: editingGroup.patientGender as 'L' | 'P',
            patientAge: Number(editingGroup.patientAge),
            wardName: editingGroup.wardName,
            roomNumber: editingGroup.roomNumber,
            dietType: editingGroup.dietType,
            foodType: updatedItem.foodType,
            comstockScale: updatedItem.comstockScale,
            wasteWeight,
            consumptionWeight,
            reason: updatedItem.reason
          };
        } else if (isMatch) {
          return {
            ...t,
            medicalRecordNumber: editingGroup.medicalRecordNumber,
            patientName: editingGroup.patientName,
            patientGender: editingGroup.patientGender as 'L' | 'P',
            patientAge: Number(editingGroup.patientAge),
            wardName: editingGroup.wardName,
            roomNumber: editingGroup.roomNumber,
            dietType: editingGroup.dietType
          };
        }
        return t;
      }));

      setEditingGroup(null);
    } catch (err) {
      console.error("Gagal menyimpan rekapitulasi pasien:", err);
    } finally {
      setSavingGroup(false);
    }
  };

  const handleSavePatientEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPatient) return;

    setSavingPatient(true);
    try {
      if (editingPatient.dietType) {
        saveCustomDiet(editingPatient.dietType);
      }

      const matchingTxs = transactions.filter(t => 
        getPatientKey(t) === editingPatient.patientKey ||
        (t.patientName || '').toLowerCase() === (editingPatient?.patientName || '').toLowerCase()
      );

      const promises = matchingTxs.map(t => {
        const txRef = doc(db, 'transactions', t.id);
        return updateDoc(txRef, {
          medicalRecordNumber: editingPatient.medicalRecordNumber || null,
          patientName: editingPatient.patientName,
          patientGender: editingPatient.patientGender,
          patientAge: Number(editingPatient.patientAge) || 0,
          wardName: editingPatient.wardName,
          roomNumber: editingPatient.roomNumber || null,
          dietType: editingPatient.dietType || 'Diet Biasa (Nasi)'
        });
      });

      await Promise.all(promises);

      setTransactions(prev => prev.map(t => {
        const isMatch = getPatientKey(t) === editingPatient.patientKey ||
          (t.patientName || '').toLowerCase() === (editingPatient?.patientName || '').toLowerCase();
        
        if (!isMatch) return t;
        return {
          ...t,
          medicalRecordNumber: editingPatient.medicalRecordNumber,
          patientName: editingPatient.patientName,
          patientGender: (editingPatient.patientGender as 'L' | 'P') || 'L',
          patientAge: Number(editingPatient.patientAge),
          wardName: editingPatient.wardName,
          roomNumber: editingPatient.roomNumber,
          dietType: editingPatient.dietType
        };
      }));

      setEditingPatient(null);
    } catch (err) {
      console.error("Gagal memperbarui data pasien:", err);
    } finally {
      setSavingPatient(false);
    }
  };

  const handleSaveSingleTxEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSingleTx) return;

    setSavingSingleTx(true);
    try {
      if (editingSingleTx.dietType) {
        saveCustomDiet(editingSingleTx.dietType);
      }

      const stdW = (editingSingleTx.wasteWeight + editingSingleTx.consumptionWeight) || 400;
      const wasteWeight = editingSingleTx.comstockScale !== undefined && editingSingleTx.comstockScale !== null ? (stdW * (getComstockPercentage(editingSingleTx.comstockScale) / 100)) : editingSingleTx.wasteWeight;
      const consumptionWeight = stdW - wasteWeight;

      const txRef = doc(db, 'transactions', editingSingleTx.id);
      await updateDoc(txRef, {
        medicalRecordNumber: editingSingleTx.medicalRecordNumber || null,
        patientName: editingSingleTx.patientName,
        patientGender: editingSingleTx.patientGender || 'L',
        patientAge: Number(editingSingleTx.patientAge) || 0,
        wardName: editingSingleTx.wardName || 'Rawat Inap',
        roomNumber: editingSingleTx.roomNumber || null,
        dietType: editingSingleTx.dietType || 'Diet Biasa (Nasi)',
        mealTime: editingSingleTx.mealTime || 'makan_siang',
        foodType: editingSingleTx.foodType || 'Makanan Pokok',
        comstockScale: editingSingleTx.comstockScale,
        wasteWeight,
        consumptionWeight,
        reason: editingSingleTx.reason || null
      });

      setTransactions(prev => prev.map(t => t.id === editingSingleTx.id ? {
        ...editingSingleTx,
        wasteWeight,
        consumptionWeight
      } : t));

      setEditingSingleTx(null);
    } catch (err) {
      console.error("Gagal memperbarui catatan transaksi:", err);
    } finally {
      setSavingSingleTx(false);
    }
  };

  const handleDeletePatient = async (patientName: string, txIds?: string[], patientKey?: string) => {
    let targetIds: string[] = txIds || [];
    if (!targetIds || targetIds.length === 0) {
      const searchKey = (patientKey || '').trim().toLowerCase();
      const targetName = (patientName || '').trim().toLowerCase();
      targetIds = transactions.filter(t => {
        const k = getPatientKey(t);
        const mr = (t.medicalRecordNumber || '').trim().toLowerCase();
        const pName = (t.patientName || '').trim().toLowerCase();
        return (
          (searchKey !== '' && searchKey !== 'unknown' && searchKey !== '-' && (k === searchKey || (mr && mr !== '-' && mr === searchKey))) ||
          (targetName !== '' && pName === targetName)
        );
      }).map(t => t.id);
    }

    if (targetIds.length === 0) {
      alert(`Tidak ada transaksi yang dapat ditemukan untuk pasien "${patientName}".`);
      return;
    }

    if (!window.confirm(`Apakah Anda yakin ingin menghapus SELURUH ${targetIds.length} catatan laporan sisa makanan untuk pasien "${patientName}"?\n\nData yang telah dihapus tidak dapat dikembalikan.`)) return;

    try {
      setLoading(true);
      const promises = targetIds.map(id => deleteDoc(doc(db, 'transactions', id)));
      await Promise.all(promises);

      const deletedIds = new Set(targetIds);
      setTransactions(prev => prev.filter(t => !deletedIds.has(t.id)));
      if (selectedTx && deletedIds.has(selectedTx.id)) {
        setSelectedTx(null);
      }
      alert(`Berhasil menghapus ${targetIds.length} catatan laporan sisa makanan untuk pasien "${patientName}".`);
    } catch (err) {
      console.error("Gagal menghapus data pasien:", err);
      alert("Gagal menghapus data pasien. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFilteredReports = async () => {
    if (filteredTransactions.length === 0) {
      alert("Tidak ada data laporan yang sesuai filter saat ini.");
      return;
    }
    if (!window.confirm(`Apakah Anda yakin ingin menghapus SELURUH ${filteredTransactions.length} data laporan yang sedang tampil di filter ini?\n\nTindakan ini akan menghapus permanen data tersebut dari database.`)) return;

    try {
      setLoading(true);
      const idsToDelete = filteredTransactions.map(t => t.id);
      const promises = idsToDelete.map(id => deleteDoc(doc(db, 'transactions', id)));
      await Promise.all(promises);

      const deletedSet = new Set(idsToDelete);
      setTransactions(prev => prev.filter(t => !deletedSet.has(t.id)));
      if (selectedTx && deletedSet.has(selectedTx.id)) {
        setSelectedTx(null);
      }
      alert(`Berhasil menghapus ${idsToDelete.length} data laporan.`);
    } catch (err) {
      console.error("Gagal menghapus data laporan:", err);
      alert("Gagal menghapus data laporan. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSingleTx = async (txId: string) => {
    if (!window.confirm("Apakah Anda yakin ingin menghapus catatan sisa makanan ini?")) return;
    try {
      setLoading(true);
      await deleteDoc(doc(db, 'transactions', txId));
      setTransactions(prev => prev.filter(t => t.id !== txId));
      if (selectedTx?.id === txId) {
        setSelectedTx(null);
      }
      alert("Berhasil menghapus catatan sisa makanan.");
    } catch (err) {
      console.error("Gagal menghapus transaksi:", err);
      alert("Gagal menghapus transaksi. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  };

  const handleClearAllTransactions = async () => {
    if (!window.confirm("PERINGATAN KRITIS: Apakah Anda yakin ingin MENGHAPUS SELURUH DATA TRANSAKSI SISA MAKANAN di database? Angka laporan akan kembali menjadi 0 secara penuh.")) return;
    try {
      setLoading(true);
      const snap = await getDocs(collection(db, 'transactions'));
      const promises = snap.docs.map(d => deleteDoc(doc(db, 'transactions', d.id)));
      await Promise.all(promises);
      setTransactions([]);
      alert("Seluruh data transaksi berhasil dihapus. Database sekarang bernilai 0.");
    } catch (err) {
      console.error("Gagal menghapus semua data:", err);
      alert("Gagal menghapus semua data.");
    } finally {
      setLoading(false);
    }
  };

  const formatIndonesianMonth = (monthStr: string) => {
    if (!monthStr || monthStr === 'all') return 'Semua Periode (Kumulatif)';
    const parts = monthStr.split('-');
    if (parts.length < 2) return monthStr;
    const year = parts[0];
    const month = parts[1];
    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const idx = parseInt(month, 10) - 1;
    return `${monthNames[idx] || month} ${year}`;
  };

  const exportPatientRecapToExcel = () => {
    const data = patientRecaps.map(pr => ({
      'No. Rekam Medis': pr.medicalRecordNumber,
      'Nama Pasien': pr.patientName,
      'JK': pr.patientGender,
      'Umur': pr.patientAge,
      'Ruang Rawat / Unit': pr.wardName,
      'No. Kamar': pr.roomNumber,
      'Jenis Diet': pr.dietType,
      'Jumlah Asesmen': pr.totalAssessments,
      'Sisa Pagi (%)': pr.pagiPercent !== null ? pr.pagiPercent.toFixed(1) + '%' : '-',
      'Sisa Siang (%)': pr.siangPercent !== null ? pr.siangPercent.toFixed(1) + '%' : '-',
      'Sisa Malam (%)': pr.malamPercent !== null ? pr.malamPercent.toFixed(1) + '%' : '-',
      'Rata-rata Total (%)': pr.wastePercentage.toFixed(1) + '%',
      'Sisa <= 20%': pr.wastePercentage <= 20 ? 'Ya' : 'Tidak',
      'Status Efisiensi': pr.wastePercentage <= 20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)'
    }));

    if (patientRecaps.length > 0) {
      data.push({
        'No. Rekam Medis': 'REKAPITULASI',
        'Nama Pasien': `RATA-RATA KUMULATIF (${totalPatients} PASIEN)`,
        'JK': '-',
        'Umur': 0,
        'Ruang Rawat / Unit': '-',
        'No. Kamar': '-',
        'Jenis Diet': '-',
        'Jumlah Asesmen': totalPatients,
        'Sisa Pagi (%)': '-',
        'Sisa Siang (%)': '-',
        'Sisa Malam (%)': '-',
        'Rata-rata Total (%)': `${overallWastePercentage.toFixed(1)}%`,
        'Sisa <= 20%': overallWastePercentage <= 20 ? 'Ya' : 'Tidak',
        'Status Efisiensi': overallWastePercentage <= 20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)'
      });
    }

    const filename = `Rekapitulasi_Sisa_Makan_Pasien_${selectedMonth}.xlsx`;
    openExcelPreview(data, filename, 'Rekapitulasi Pasien', 'Rekapitulasi Sisa Makanan Pasien');
  };

  const exportPatientRecapToPDF = () => {
    const doc = new jsPDF('landscape');
    const monthYearFormatted = formatIndonesianMonth(selectedMonth);
    const printedAt = format(new Date(), 'dd/MM/yyyy HH:mm');

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('REKAPITULASI SISA MAKANAN PASIEN', 14, 15);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Bulan / Tahun : ${monthYearFormatted}`, 14, 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Dicetak pada: ${printedAt} WITA`, 220, 22);

    const efficientCount = patientRecaps.filter(p => p.wastePercentage <= 20).length;
    const highWasteCount = patientRecaps.filter(p => p.wastePercentage > 20).length;

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(16, 185, 129);
    doc.text(`Rata-rata Rekapitulasi Kumulatif: ${overallWastePercentage.toFixed(1)}% (Total Kumulatif / ${totalPatients} Pasien)`, 14, 28);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Total Pasien Ter-observasi: ${patientRecaps.length} Pasien | Sisa <= 20%: ${efficientCount} | Sisa > 20%: ${highWasteCount}`, 14, 32);

    const recapTableData: any[] = patientRecaps.map((pr, index) => [
      index + 1,
      pr.medicalRecordNumber,
      `${pr.patientName} (${pr.patientGender})`,
      pr.wardName,
      pr.roomNumber,
      pr.dietType,
      pr.pagiPercent !== null ? `${pr.pagiPercent.toFixed(1)}%` : '-',
      pr.siangPercent !== null ? `${pr.siangPercent.toFixed(1)}%` : '-',
      pr.malamPercent !== null ? `${pr.malamPercent.toFixed(1)}%` : '-',
      `${pr.wastePercentage.toFixed(1)}%`,
      pr.wastePercentage <= 20 ? 'Ya' : 'Tidak',
      pr.wastePercentage <= 20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)'
    ]);

    const isOverallEfficient = overallWastePercentage <= 20;
    const formattedOverallWaste = `${overallWastePercentage.toFixed(2).replace('.', ',')}%`;

    autoTable(doc, {
      startY: 36,
      head: [
        [
          'No.',
          'No. RM',
          'Nama Pasien',
          'Ruang Rawat',
          'No. Kamar',
          'Jenis Diet',
          'Sisa Pagi',
          'Sisa Siang',
          'Sisa Malam',
          'Rata-rata Total',
          'Sisa <= 20%',
          'Status Efisiensi'
        ]
      ],
      body: recapTableData,
      foot: [
        [
          {
            content: 'Kumulatif Sisa Makanan x 100 %\nJumlah Sampel',
            colSpan: 9,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: [15, 23, 42],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: formattedOverallWaste,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8.5,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: isOverallEfficient ? 'Terpenuhi' : 'Tidak Terpenuhi',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: '≤20%',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: [71, 85, 105],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          }
        ]
      ],
      showFoot: 'lastPage',
      theme: 'grid',
      headStyles: {
        fillColor: [5, 150, 105],
        textColor: 255,
        fontSize: 8.5,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle'
      },
      styles: {
        fontSize: 8,
        cellPadding: 3,
        valign: 'middle'
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 22 },
        2: { cellWidth: 38 },
        3: { cellWidth: 28 },
        4: { halign: 'center', cellWidth: 18 },
        5: { cellWidth: 22 },
        6: { halign: 'center', cellWidth: 20 },
        7: { halign: 'center', cellWidth: 20 },
        8: { halign: 'center', cellWidth: 20 },
        9: { halign: 'center', cellWidth: 22 },
        10: { halign: 'center', cellWidth: 18 },
        11: { halign: 'center', cellWidth: 32 }
      }
    });

    const filename = `Rekapitulasi_Sisa_Makan_Pasien_${selectedMonth}.pdf`;
    openPdfPreview(doc, filename, 'Rekapitulasi Sisa Makanan Pasien');
  };

  const foodTypes = [
    'Makanan Pokok',
    'Lauk Hewani',
    'Lauk Nabati',
    'Sayuran',
    'Buah'
  ];

  // Helper to filter transactions for specific charts with partial filter exclusion
  const getFilteredForChart = (excludeFilter: 'foodType' | 'mealTime' | 'dayOfWeek' | 'cycleDay') => {
    return monthTransactions.filter(t => {
      if (t.foodType === 'Semua (Komposit)') return false;
      const wardMatch = selectedWard === 'all' || t.wardId === selectedWard;
      
      const mealTimeMatch = excludeFilter === 'mealTime' || selectedMealTime === 'all' || t.mealTime === selectedMealTime;
      
      const foodTypeMatch = excludeFilter === 'foodType' || selectedFoodType === 'all' || (t.foodType || 'Makanan Pokok') === selectedFoodType;
      
      let dayOfWeekNum = -1;
      if (t.timestamp) {
        try {
          const d = t.timestamp instanceof Date ? t.timestamp : (t.timestamp.toDate ? t.timestamp.toDate() : new Date(t.timestamp));
          dayOfWeekNum = d.getDay();
        } catch (e) {
          dayOfWeekNum = -1;
        }
      }
      const dayMap: Record<string, number> = {
        'minggu': 0, 'senin': 1, 'selasa': 2, 'rabu': 3, 'kamis': 4, 'jumat': 5, 'sabtu': 6
      };
      const dayOfWeekMatch = excludeFilter === 'dayOfWeek' || selectedDayOfWeek === 'all' || dayOfWeekNum === dayMap[selectedDayOfWeek.toLowerCase()];
      
      const tCycle = getTransactionCycleDay(t, menus);
      const cycleDayMatch = excludeFilter === 'cycleDay' || selectedCycleDay === 'all' || String(tCycle) === selectedCycleDay;
      
      return wardMatch && mealTimeMatch && foodTypeMatch && dayOfWeekMatch && cycleDayMatch;
    });
  };

  const wasteByFoodType = foodTypes.map(fType => {
    const matchingTxs = getFilteredForChart('foodType').filter(t => (t.foodType || 'Makanan Pokok') === fType);
    const { overallWastePercentage, totalPatients, totalCumulativeWaste, patientBreakdown } = calculateCumulativeWasteFromTransactions(matchingTxs);
    return {
      label: fType,
      percentage: Math.min(overallWastePercentage, 100),
      count: matchingTxs.length,
      totalPatients,
      totalCumulativeWaste,
      patientBreakdown
    };
  });

  const activeFoodTypes = wasteByFoodType.filter(item => item.count > 0);
  const maxFoodType = activeFoodTypes.length > 0 ? activeFoodTypes.reduce((prev, current) => (prev.percentage > current.percentage) ? prev : current) : null;
  const minFoodType = activeFoodTypes.length > 0 ? activeFoodTypes.reduce((prev, current) => (prev.percentage < current.percentage) ? prev : current) : null;

  const mealTimesList = [
    { value: 'sarapan', label: 'Sarapan' },
    { value: 'makan_siang', label: 'Siang' },
    { value: 'makan_malam', label: 'Malam' }
  ];

  const wasteByMealTime = mealTimesList.map(mt => {
    const matchingTxs = getFilteredForChart('mealTime').filter(t => t.mealTime === mt.value);
    const { overallWastePercentage, totalPatients, totalCumulativeWaste, patientBreakdown } = calculateCumulativeWasteFromTransactions(matchingTxs);
    return {
      label: mt.label,
      percentage: Math.min(overallWastePercentage, 100),
      count: matchingTxs.length,
      totalPatients,
      totalCumulativeWaste,
      patientBreakdown
    };
  });

  const activeMealTimes = wasteByMealTime.filter(item => item.count > 0);
  const maxMealTime = activeMealTimes.length > 0 ? activeMealTimes.reduce((prev, current) => (prev.percentage > current.percentage) ? prev : current) : null;
  const minMealTime = activeMealTimes.length > 0 ? activeMealTimes.reduce((prev, current) => (prev.percentage < current.percentage) ? prev : current) : null;

  const daysOfWeek = [
    { value: 1, label: 'Senin' },
    { value: 2, label: 'Selasa' },
    { value: 3, label: 'Rabu' },
    { value: 4, label: 'Kamis' },
    { value: 5, label: 'Jumat' },
    { value: 6, label: 'Sabtu' },
    { value: 0, label: 'Minggu' }
  ];

  const wasteByDay = daysOfWeek.map(d => {
    const matchingTxs = getFilteredForChart('dayOfWeek').filter(t => {
      let tDay = -1;
      if (t.timestamp) {
        try {
          const dt = t.timestamp instanceof Date ? t.timestamp : (t.timestamp.toDate ? t.timestamp.toDate() : new Date(t.timestamp));
          tDay = dt.getDay();
        } catch (e) {
          tDay = -1;
        }
      }
      return tDay === d.value;
    });
    const { overallWastePercentage, totalPatients, totalCumulativeWaste, patientBreakdown } = calculateCumulativeWasteFromTransactions(matchingTxs);
    return {
      label: d.label,
      percentage: Math.min(overallWastePercentage, 100),
      count: matchingTxs.length,
      totalPatients,
      totalCumulativeWaste,
      patientBreakdown
    };
  });

  const activeDays = wasteByDay.filter(item => item.count > 0);
  const maxDay = activeDays.length > 0 ? activeDays.reduce((prev, current) => (prev.percentage > current.percentage) ? prev : current) : null;
  const minDay = activeDays.length > 0 ? activeDays.reduce((prev, current) => (prev.percentage < current.percentage) ? prev : current) : null;

  const cycleDays = Array.from({ length: 10 }, (_, i) => i + 1);

  const wasteByCycle = cycleDays.map(cd => {
    const matchingTxs = getFilteredForChart('cycleDay').filter(t => getTransactionCycleDay(t, menus) === cd);
    const { overallWastePercentage, totalPatients, totalCumulativeWaste, patientBreakdown } = calculateCumulativeWasteFromTransactions(matchingTxs);
    return {
      label: `Hari ${cd}`,
      percentage: Math.min(overallWastePercentage, 100),
      count: matchingTxs.length,
      totalPatients,
      totalCumulativeWaste,
      patientBreakdown
    };
  });

  const activeCycles = wasteByCycle.filter(item => item.count > 0);
  const maxCycle = activeCycles.length > 0 ? activeCycles.reduce((prev, current) => (prev.percentage > current.percentage) ? prev : current) : null;
  const minCycle = activeCycles.length > 0 ? activeCycles.reduce((prev, current) => (prev.percentage < current.percentage) ? prev : current) : null;

  const exportObservasiToExcel = () => {
    const data = patientRecaps.map((pr, index) => {
      const isLE20 = pr.wastePercentage <= 20;

      return {
        'No.': index + 1,
        'Waktu Input Realtime': pr.latestDateStr || format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
        'Nama Pasien': pr.patientName,
        'JK': pr.patientGender || '-',
        'No. RM': pr.medicalRecordNumber || '-',
        'Ruang Rawat': pr.wardName || 'Rawat Inap',
        'No. Kamar': pr.roomNumber || '-',
        'Jenis Diet': pr.dietType || 'Biasa',
        'Metode Pengukuran': pr.methodStr || 'Comstock',
        'Sisa Pagi (%)': pr.pagiPercent !== null ? `${pr.pagiPercent.toFixed(1)}%` : '-',
        'Sisa Siang (%)': pr.siangPercent !== null ? `${pr.siangPercent.toFixed(1)}%` : '-',
        'Sisa Malam (%)': pr.malamPercent !== null ? `${pr.malamPercent.toFixed(1)}%` : '-',
        'Estimasi Sisa Makanan (%)': `${pr.wastePercentage.toFixed(1)}%`,
        'Sisa <= 20%': isLE20 ? 'Ya' : 'Tidak',
        'Status Efisiensi': isLE20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)',
        'Alasan Tidak Habis': pr.reasonsStr || '-',
        'Nama Ahli Gizi': pr.staffStr || 'Ahli Gizi'
      };
    });

    const filename = `Laporan_Observasi_Sisa_Makan_${selectedMonth}.xlsx`;
    openExcelPreview(data, filename, 'Laporan Observasi', 'Laporan Observasi Sisa Makanan Pasien');
  };

  const exportCombinedToExcel = () => {
    const observasiData = patientRecaps.map((pr, index) => ({
      'No.': index + 1,
      'Waktu Input Realtime': pr.latestDateStr || format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
      'Nama Pasien': pr.patientName,
      'JK': pr.patientGender || '-',
      'No. RM': pr.medicalRecordNumber || '-',
      'Ruang Rawat': pr.wardName || 'Rawat Inap',
      'No. Kamar': pr.roomNumber || '-',
      'Jenis Diet': pr.dietType || 'Biasa',
      'Metode Pengukuran': pr.methodStr || 'Comstock',
      'Estimasi Sisa Makanan (%)': `${pr.wastePercentage.toFixed(1)}%`,
      'Sisa <= 20%': pr.wastePercentage <= 20 ? 'Ya' : 'Tidak',
      'Status Efisiensi': pr.wastePercentage <= 20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)',
      'Alasan Tidak Habis': pr.reasonsStr || '-',
      'Nama Ahli Gizi': pr.staffStr || 'Ahli Gizi'
    }));

    const recapData = patientRecaps.map((pr, index) => ({
      'No.': index + 1,
      'No. RM': pr.medicalRecordNumber,
      'Nama Pasien': pr.patientName,
      'JK': pr.patientGender || '-',
      'Umur': pr.patientAge,
      'Ruang Rawat': pr.wardName,
      'No. Kamar': pr.roomNumber,
      'Jenis Diet': pr.dietType,
      'Sisa Pagi (%)': pr.pagiPercent !== null ? `${pr.pagiPercent.toFixed(1)}%` : '-',
      'Sisa Siang (%)': pr.siangPercent !== null ? `${pr.siangPercent.toFixed(1)}%` : '-',
      'Sisa Malam (%)': pr.malamPercent !== null ? `${pr.malamPercent.toFixed(1)}%` : '-',
      'Rata-rata Total (%)': `${pr.wastePercentage.toFixed(1)}%`,
      'Sisa <= 20%': pr.wastePercentage <= 20 ? 'Ya' : 'Tidak',
      'Status Efisiensi': pr.wastePercentage <= 20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)'
    }));

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(observasiData);
    const ws2 = XLSX.utils.json_to_sheet(recapData);
    XLSX.utils.book_append_sheet(wb, ws1, 'Laporan Observasi');
    XLSX.utils.book_append_sheet(wb, ws2, 'Rekapitulasi Mutu');

    const headers = observasiData.length > 0 ? Object.keys(observasiData[0]) : [];
    const rows = observasiData.map(item => headers.map(h => (item as any)[h]));

    setPreviewExcelModal({
      isOpen: true,
      title: 'Dokumen Lengkap: Observasi & Rekapitulasi Mutu',
      filename: `Laporan_Lengkap_Sisa_Makan_${selectedMonth}.xlsx`,
      headers,
      rows,
      sheetName: 'Laporan Observasi',
      wb
    });
  };

  const exportToExcel = exportObservasiToExcel;

  // 1. Ekspor Mandiri: LAPORAN OBSERVASI SISA MAKANAN PASIEN (Sesuai Permintaan Klien)
  const exportObservasiToPDF = () => {
    const doc = new jsPDF('landscape');
    const monthYearFormatted = formatIndonesianMonth(selectedMonth);
    const printedAt = format(new Date(), 'dd/MM/yyyy HH:mm:ss');

    // Title Header
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('LAPORAN OBSERVASI SISA MAKANAN PASIEN', 14, 15);

    // Subheader Bulan / Tahun (Sesuai format formulir resmi)
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Bulan / Tahun : ${monthYearFormatted}`, 14, 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Dicetak Realtime: ${printedAt} WITA`, 210, 22);

    // Tabel: Log Observasi Data Sisa Makanan Per Pasien (1 Pasien = 1 Baris)
    const tableData = patientRecaps.map((pr, index) => {
      const isLE20 = pr.wastePercentage <= 20;

      return [
        index + 1,
        pr.latestDateStr || format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
        `${pr.patientName} (${pr.patientGender || '-'})`,
        pr.medicalRecordNumber || '-',
        pr.wardName || 'Rawat Inap',
        pr.dietType || 'Biasa',
        pr.methodStr || 'Comstock',
        `${pr.wastePercentage.toFixed(1)}%`,
        isLE20 ? 'v' : '',
        !isLE20 ? 'v' : '',
        pr.reasonsStr || '-',
        pr.staffStr || 'Ahli Gizi'
      ];
    });

    const isOverallEfficient = overallWastePercentage <= 20;
    const formattedOverallWaste = `${overallWastePercentage.toFixed(2).replace('.', ',')}%`;

    autoTable(doc, {
      startY: 26,
      head: [
        [
          { content: 'No.', rowSpan: 2 },
          { content: 'Waktu Input Realtime\n(Tgl & Jam)', rowSpan: 2 },
          { content: 'Nama Pasien', rowSpan: 2 },
          { content: 'No. RM', rowSpan: 2 },
          { content: 'Ruang Rawat', rowSpan: 2 },
          { content: 'Jenis Diet', rowSpan: 2 },
          { content: 'Metode Pengukuran\n(Comstock/Timbang)', rowSpan: 2 },
          { content: 'Estimasi Sisa\nMakanan (%)', rowSpan: 2 },
          { content: 'Sisa <= 20%', colSpan: 2, styles: { halign: 'center' } },
          { content: 'Alasan Tidak Habis', rowSpan: 2 },
          { content: 'Nama Ahli Gizi', rowSpan: 2 }
        ],
        [
          { content: 'Ya', styles: { halign: 'center' } },
          { content: 'Tidak', styles: { halign: 'center' } }
        ]
      ],
      body: tableData,
      foot: [
        [
          {
            content: 'Kumulatif Sisa Makanan x 100 %\nJumlah Sampel',
            colSpan: 7,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 7.5,
              fillColor: [241, 245, 249],
              textColor: [15, 23, 42],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: formattedOverallWaste,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: isOverallEfficient ? 'Terpenuhi' : 'Tidak Terpenuhi',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 7.5,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: '≤20%',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 7.5,
              fillColor: [241, 245, 249],
              textColor: [71, 85, 105],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: '-',
            colSpan: 2,
            styles: {
              halign: 'center',
              valign: 'middle',
              fillColor: [241, 245, 249],
              textColor: [148, 163, 184],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          }
        ]
      ],
      showFoot: 'lastPage',
      theme: 'grid',
      headStyles: {
        fillColor: [30, 41, 59], // Slate 800
        textColor: 255,
        fontSize: 7.5,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        lineWidth: 0.1,
        lineColor: [200, 200, 200]
      },
      styles: {
        fontSize: 7,
        cellPadding: 2,
        valign: 'middle',
        overflow: 'linebreak',
        lineWidth: 0.1,
        lineColor: [220, 220, 220]
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 22 },
        2: { cellWidth: 32 },
        3: { halign: 'center', cellWidth: 20 },
        4: { cellWidth: 24 },
        5: { cellWidth: 20 },
        6: { halign: 'center', cellWidth: 28 },
        7: { halign: 'center', cellWidth: 22 },
        8: { halign: 'center', cellWidth: 12 },
        9: { halign: 'center', cellWidth: 12 },
        10: { cellWidth: 35 },
        11: { cellWidth: 25 }
      }
    });

    // Signature Block Resmi RS untuk Laporan Observasi Mandiri
    const finalY = (doc as any).lastAutoTable?.finalY || 140;
    let sigY = finalY + 14;
    if (sigY > 160) {
      doc.addPage();
      sigY = 25;
    }
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);

    doc.text('Mengetahui,', 25, sigY);
    doc.text('Kepala Ruangan / Instalasi Gizi', 25, sigY + 5);
    doc.line(25, sigY + 23, 75, sigY + 23);
    doc.text('(                                                      )', 25, sigY + 24);
    doc.text('NIP. .................................................', 25, sigY + 28);

    doc.text(`Dicetak: ${format(new Date(), 'dd MMMM yyyy')}`, 215, sigY);
    doc.text('Petugas Pengamat / Ahli Gizi', 215, sigY + 5);
    doc.line(215, sigY + 23, 270, sigY + 23);
    doc.text(`( ${profile?.name || 'Ahli Gizi RSUD'} )`, 215, sigY + 24);
    doc.text('NIP. .................................................', 215, sigY + 28);

    const filename = `Laporan_Observasi_Sisa_Makan_${selectedMonth}.pdf`;
    openPdfPreview(doc, filename, 'Laporan Observasi Sisa Makanan Pasien');
  };

  // 2. Ekspor Gabungan / Lengkap (Arsip Lengkap Kedua Dokumen)
  const exportCombinedToPDF = () => {
    const doc = new jsPDF('landscape');
    const monthYearFormatted = formatIndonesianMonth(selectedMonth);
    const printedAt = format(new Date(), 'dd/MM/yyyy HH:mm:ss');

    // HALAMAN 1: LAPORAN OBSERVASI SISA MAKANAN PASIEN
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('LAPORAN OBSERVASI SISA MAKANAN PASIEN', 14, 15);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Bulan / Tahun : ${monthYearFormatted}`, 14, 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Dicetak Realtime: ${printedAt} WITA`, 210, 22);

    const tableData = patientRecaps.map((pr, index) => {
      const isLE20 = pr.wastePercentage <= 20;

      return [
        index + 1,
        pr.latestDateStr || format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
        `${pr.patientName} (${pr.patientGender || '-'})`,
        pr.medicalRecordNumber || '-',
        pr.wardName || 'Rawat Inap',
        pr.dietType || 'Biasa',
        pr.methodStr || 'Comstock',
        `${pr.wastePercentage.toFixed(1)}%`,
        isLE20 ? 'v' : '',
        !isLE20 ? 'v' : '',
        pr.reasonsStr || '-',
        pr.staffStr || 'Ahli Gizi'
      ];
    });

    const isOverallEfficient = overallWastePercentage <= 20;
    const formattedOverallWaste = `${overallWastePercentage.toFixed(2).replace('.', ',')}%`;

    autoTable(doc, {
      startY: 26,
      head: [
        [
          { content: 'No.', rowSpan: 2 },
          { content: 'Waktu Input Realtime\n(Tgl & Jam)', rowSpan: 2 },
          { content: 'Nama Pasien', rowSpan: 2 },
          { content: 'No. RM', rowSpan: 2 },
          { content: 'Ruang Rawat', rowSpan: 2 },
          { content: 'Jenis Diet', rowSpan: 2 },
          { content: 'Metode Pengukuran\n(Comstock/Timbang)', rowSpan: 2 },
          { content: 'Estimasi Sisa\nMakanan (%)', rowSpan: 2 },
          { content: 'Sisa <= 20%', colSpan: 2, styles: { halign: 'center' } },
          { content: 'Alasan Tidak Habis', rowSpan: 2 },
          { content: 'Nama Ahli Gizi', rowSpan: 2 }
        ],
        [
          { content: 'Ya', styles: { halign: 'center' } },
          { content: 'Tidak', styles: { halign: 'center' } }
        ]
      ],
      body: tableData,
      foot: [
        [
          {
            content: 'Kumulatif Sisa Makanan x 100 %\nJumlah Sampel',
            colSpan: 7,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 7.5,
              fillColor: [241, 245, 249],
              textColor: [15, 23, 42],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: formattedOverallWaste,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: isOverallEfficient ? 'Terpenuhi' : 'Tidak Terpenuhi',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 7.5,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: '≤20%',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 7.5,
              fillColor: [241, 245, 249],
              textColor: [71, 85, 105],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: '-',
            colSpan: 2,
            styles: {
              halign: 'center',
              valign: 'middle',
              fillColor: [241, 245, 249],
              textColor: [148, 163, 184],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          }
        ]
      ],
      showFoot: 'lastPage',
      theme: 'grid',
      headStyles: {
        fillColor: [30, 41, 59], // Slate 800
        textColor: 255,
        fontSize: 7.5,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        lineWidth: 0.1,
        lineColor: [200, 200, 200]
      },
      styles: {
        fontSize: 7,
        cellPadding: 2,
        valign: 'middle',
        overflow: 'linebreak',
        lineWidth: 0.1,
        lineColor: [220, 220, 220]
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 22 },
        2: { cellWidth: 32 },
        3: { halign: 'center', cellWidth: 20 },
        4: { cellWidth: 24 },
        5: { cellWidth: 20 },
        6: { halign: 'center', cellWidth: 28 },
        7: { halign: 'center', cellWidth: 22 },
        8: { halign: 'center', cellWidth: 12 },
        9: { halign: 'center', cellWidth: 12 },
        10: { cellWidth: 35 },
        11: { cellWidth: 25 }
      }
    });

    // HALAMAN 2: REKAPITULASI SISA MAKANAN PASIEN
    doc.addPage();
    let recapStartY = 16;

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`REKAPITULASI SISA MAKANAN PASIEN (${monthYearFormatted.toUpperCase()})`, 14, recapStartY);

    const efficientCount = patientRecaps.filter(p => p.wastePercentage <= 20).length;
    const highWasteCount = patientRecaps.filter(p => p.wastePercentage > 20).length;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Total Pasien: ${patientRecaps.length} Pasien  |  Efisien (Sisa <= 20%): ${efficientCount} Pasien  |  Sisa Tinggi (> 20%): ${highWasteCount} Pasien`, 14, recapStartY + 6);

    const recapTableData = patientRecaps.map((pr, index) => [
      index + 1,
      pr.medicalRecordNumber,
      `${pr.patientName} (${pr.patientGender})`,
      pr.wardName,
      pr.dietType,
      pr.pagiPercent !== null ? `${pr.pagiPercent.toFixed(1)}%` : '-',
      pr.siangPercent !== null ? `${pr.siangPercent.toFixed(1)}%` : '-',
      pr.malamPercent !== null ? `${pr.malamPercent.toFixed(1)}%` : '-',
      `${pr.wastePercentage.toFixed(1)}%`,
      pr.wastePercentage <= 20 ? 'Ya' : 'Tidak',
      pr.wastePercentage <= 20 ? 'Sesuai Standar (<=20%)' : 'Sisa Tinggi (>20%)'
    ]);

    autoTable(doc, {
      startY: recapStartY + 10,
      head: [
        [
          'No.',
          'No. RM',
          'Nama Pasien',
          'Ruang Rawat',
          'Jenis Diet',
          'Sisa Pagi (%)',
          'Sisa Siang (%)',
          'Sisa Malam (%)',
          'Rata-rata Total (%)',
          'Sisa <= 20%',
          'Status Efisiensi'
        ]
      ],
      body: recapTableData,
      foot: [
        [
          {
            content: 'Kumulatif Sisa Makanan x 100 %\nJumlah Sampel',
            colSpan: 8,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: [15, 23, 42],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: formattedOverallWaste,
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8.5,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: isOverallEfficient ? 'Terpenuhi' : 'Tidak Terpenuhi',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: isOverallEfficient ? [5, 150, 105] : [225, 29, 72],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          },
          {
            content: '≤20%',
            styles: {
              halign: 'center',
              valign: 'middle',
              fontStyle: 'bold',
              fontSize: 8,
              fillColor: [241, 245, 249],
              textColor: [71, 85, 105],
              lineWidth: 0.1,
              lineColor: [180, 180, 180]
            }
          }
        ]
      ],
      showFoot: 'lastPage',
      theme: 'grid',
      headStyles: {
        fillColor: [5, 150, 105], // emerald-600
        textColor: 255,
        fontSize: 8,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle'
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2.5,
        valign: 'middle'
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 22 },
        2: { cellWidth: 38 },
        3: { cellWidth: 30 },
        4: { cellWidth: 20 },
        5: { halign: 'center', cellWidth: 22 },
        6: { halign: 'center', cellWidth: 22 },
        7: { halign: 'center', cellWidth: 22 },
        8: { halign: 'center', cellWidth: 25 },
        9: { halign: 'center', cellWidth: 18 },
        10: { halign: 'center', cellWidth: 32 }
      }
    });

    // Signature Block untuk Dokumen Gabungan
    const finalY2 = (doc as any).lastAutoTable?.finalY || 140;
    let sigY2 = finalY2 + 14;
    if (sigY2 > 160) {
      doc.addPage();
      sigY2 = 25;
    }
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);

    doc.text('Mengetahui,', 25, sigY2);
    doc.text('Ketua Tim / Komite Mutu RS', 25, sigY2 + 5);
    doc.line(25, sigY2 + 23, 75, sigY2 + 23);
    doc.text('(                                                      )', 25, sigY2 + 24);
    doc.text('NIP. .................................................', 25, sigY2 + 28);

    doc.text(`Dicetak: ${format(new Date(), 'dd MMMM yyyy')}`, 215, sigY2);
    doc.text('Kepala Instalasi Gizi', 215, sigY2 + 5);
    doc.line(215, sigY2 + 23, 270, sigY2 + 23);
    doc.text(`( ${profile?.name || 'Kepala Instalasi Gizi'} )`, 215, sigY2 + 24);
    doc.text('NIP. .................................................', 215, sigY2 + 28);

    const filename = `Laporan_Lengkap_Sisa_Makan_${selectedMonth}.pdf`;
    openPdfPreview(doc, filename, 'Laporan Lengkap Observasi & Rekapitulasi Sisa Makanan');
  };

  const exportToPDF = exportObservasiToPDF;

  return (
    <div className="space-y-8 pb-12">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display font-black text-slate-850 tracking-tight">Laporan Bulanan</h2>
          <p className="text-slate-500 text-sm font-semibold">Pratinjau & ekspor data sisa makanan ke format Excel & PDF</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedMonth(selectedMonth === 'all' ? format(new Date(), 'yyyy-MM') : 'all')}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
              selectedMonth === 'all' 
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {selectedMonth === 'all' ? '✓ Semua Periode' : 'Lihat Semua Periode'}
          </button>
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-2xl border border-slate-200 shadow-xs">
             <Calendar size={16} className="text-slate-400" />
             <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Bulan:</span>
             <input 
               type="month" 
               value={selectedMonth === 'all' ? '' : selectedMonth}
               onChange={(e) => setSelectedMonth(e.target.value || 'all')}
               className="bg-transparent text-xs sm:text-sm font-bold text-slate-800 outline-none pr-2 cursor-pointer"
             />
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
        <div className="bg-white p-6 rounded-3xl border border-slate-200 flex items-center gap-4 shadow-sm">
          <div className="p-4 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100">
            <Activity size={24} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Rekapitulasi Sisa Makanan</p>
            <p className="text-2xl font-black text-emerald-600 font-mono">{overallWastePercentage.toFixed(1)}%</p>
            <p className="text-[10px] text-slate-400 font-semibold mt-0.5">(Total Kumulatif / Pasien)</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-200 flex items-center gap-4 shadow-sm">
          <div className="p-4 bg-blue-50 text-blue-600 rounded-2xl border border-blue-100">
            <User size={24} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Jumlah Pasien</p>
            <p className="text-2xl font-black text-slate-900 font-mono">{totalPatients}</p>
            <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Pasien Ter-observasi</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-200 flex items-center gap-4 shadow-sm">
          <div className="p-4 bg-purple-50 text-purple-600 rounded-2xl border border-purple-100">
            <HardDrive size={24} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Transaksi</p>
            <p className="text-2xl font-black text-slate-900 font-mono">{filteredTransactions.length}</p>
            <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Entri Data</p>
          </div>
        </div>
      </div>

      {/* Banner Informasi Periode Kosong */}
      {filteredTransactions.length === 0 && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
        >
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2.5 bg-amber-100 text-amber-700 rounded-xl shrink-0">
              <Info size={20} />
            </div>
            <div>
              <p className="font-bold text-sm">
                Data Laporan Periode {formatIndonesianMonth(selectedMonth)} Kosong
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                {transactions.length > 0
                  ? `Tidak ada transaksi yang tercatat untuk periode ini. Namun terdapat ${transactions.length} catatan pada periode riwayat lain.`
                  : 'Seluruh data transaksi saat ini kosong. Anda dapat menginput catatan baru melalui menu Input.'}
              </p>
            </div>
          </div>
          {transactions.length > 0 && selectedMonth !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedMonth('all')}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition shadow-xs self-start sm:self-auto cursor-pointer shrink-0"
            >
              Lihat Semua Periode ({transactions.length} Data)
            </button>
          )}
        </motion.div>
      )}

      {/* Panel Ekspor & Cetak Terpisah - Sesuai Permintaan Klien & Standar Pelaporan Gizi RS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Laporan Observasi Pasien (Standar Harian RS) */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm flex flex-col justify-between space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-3 bg-emerald-50 text-emerald-700 rounded-2xl shrink-0 border border-emerald-100">
              <ClipboardCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-display font-black text-slate-850 text-sm">1. Laporan Observasi Pasien</h4>
                <span className="bg-emerald-100 text-emerald-800 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Harian / Bangsal</span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium mt-1">Formulir observasi sisa makanan per pasien & waktu makan (Format Standar RS dengan TTD Ahli Gizi)</p>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={exportObservasiToPDF}
              disabled={patientRecaps.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              title="Unduh Lembar Observasi Mandiri format PDF"
            >
              <FileText size={14} />
              <span>PDF Observasi</span>
            </button>
            <button
              type="button"
              onClick={exportObservasiToExcel}
              disabled={patientRecaps.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              title="Unduh Lembar Observasi format Excel"
            >
              <FileSpreadsheet size={14} className="text-emerald-600" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Card 2: Rekapitulasi Mutu SPM (Kemenkes <= 20%) */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm flex flex-col justify-between space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-3 bg-teal-50 text-teal-700 rounded-2xl shrink-0 border border-teal-100">
              <Activity size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-display font-black text-slate-850 text-sm">2. Rekapitulasi Mutu SPM</h4>
                <span className="bg-teal-100 text-teal-800 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Bulanan / Mutu RS</span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium mt-1">Evaluasi mutu pelayanan gizi & evaluasi SPM Kemenkes RI (Sisa ≤ 20%) untuk Manajemen RS</p>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={exportPatientRecapToPDF}
              disabled={patientRecaps.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              title="Unduh Rekapitulasi Mutu SPM format PDF"
            >
              <FileText size={14} />
              <span>PDF Rekap</span>
            </button>
            <button
              type="button"
              onClick={exportPatientRecapToExcel}
              disabled={patientRecaps.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              title="Unduh Rekapitulasi Mutu format Excel"
            >
              <FileSpreadsheet size={14} className="text-teal-600" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Card 3: Dokumen Lengkap (Arsip Gabungan) */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm flex flex-col justify-between space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-3 bg-indigo-50 text-indigo-700 rounded-2xl shrink-0 border border-indigo-100">
              <Layers size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-display font-black text-slate-850 text-sm">3. Dokumen Lengkap (Arsip)</h4>
                <span className="bg-indigo-100 text-indigo-800 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">Bundel Akreditasi</span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium mt-1">Bundel kedua laporan (Observasi Pasien + Rekapitulasi Mutu) dalam 1 file rapi untuk arsip akreditasi RS</p>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={exportCombinedToPDF}
              disabled={patientRecaps.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-850 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              title="Unduh Dokumen Gabungan Lengkap format PDF"
            >
              <FileText size={14} />
              <span>PDF Lengkap</span>
            </button>
            <button
              type="button"
              onClick={exportCombinedToExcel}
              disabled={patientRecaps.length === 0}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
              title="Unduh Multi-Sheet Excel Lengkap"
            >
              <FileSpreadsheet size={14} className="text-indigo-600" />
              <span>Excel Lengkap</span>
            </button>
          </div>
        </div>
      </div>

      {/* Search & Filter Section */}
      <div className="bg-white p-6 rounded-[2rem] border border-slate-200/90 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Search size={18} className="text-emerald-600" />
            <h3 className="font-display font-black text-slate-800 text-sm tracking-tight">Pencarian & Filter Laporan</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearAllTransactions}
              className="flex items-center justify-center gap-1.5 px-3 py-2 border border-rose-200 text-rose-600 bg-rose-50/50 rounded-xl hover:bg-rose-100 text-xs font-bold transition cursor-pointer focus:outline-none"
              title="Hapus seluruh transaksi untuk mengosongkan laporan (kembali 0)"
            >
              <Trash2 size={14} />
              <span className="hidden sm:inline">Reset / Kosongkan Data</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center justify-center gap-1.5 px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-xs font-bold text-slate-600 transition cursor-pointer focus:outline-none"
            >
              <span>{showFilters ? 'Sembunyikan Saringan' : 'Tampilkan Saringan'}</span>
              <ChevronDown size={14} className={`transform transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* ALWAYS VISIBLE SEARCH BAR AT THE TOP FOR PATIENTS */}
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Masukkan nama pasien untuk mencari riwayat sisa makan secara instan..."
            className="w-full pl-11 pr-10 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 transition-all font-bold text-slate-855 text-xs sm:text-sm"
          />
          <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
            <Search size={18} />
          </div>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline` focus:none cursor-pointer"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Collapsible filters that expand/collapse to save space */}
        {showFilters && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            transition={{ duration: 0.25 }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-4 border-t border-slate-100"
          >
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Berdasarkan Bangsal</label>
              <select
                value={selectedWard}
                onChange={(e) => setSelectedWard(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-110/20 focus:border-emerald-600 transition-all font-bold text-slate-700 text-xs sm:text-sm cursor-pointer"
              >
                <option value="all">Semua Bangsal</option>
                {allWards.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
            
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Waktu Makan</label>
              <select
                value={selectedMealTime}
                onChange={(e) => setSelectedMealTime(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-110/20 focus:border-emerald-600 transition-all font-bold text-slate-700 text-xs sm:text-sm cursor-pointer"
              >
                <option value="all">Semua Waktu Makan</option>
                <option value="sarapan">Sarapan</option>
                <option value="makan_siang">Siang</option>
                <option value="makan_malam">Malam</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Jenis Makanan</label>
              <select
                value={selectedFoodType}
                onChange={(e) => setSelectedFoodType(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-110/20 focus:border-emerald-600 transition-all font-bold text-slate-700 text-xs sm:text-sm cursor-pointer"
              >
                <option value="all">Semua Jenis</option>
                {foodTypes.map(ft => (
                  <option key={ft} value={ft}>{ft}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Hari</label>
              <select
                value={selectedDayOfWeek}
                onChange={(e) => setSelectedDayOfWeek(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-110/20 focus:border-emerald-600 transition-all font-bold text-slate-700 text-xs sm:text-sm cursor-pointer"
              >
                <option value="all">Semua Hari</option>
                <option value="Senin">Senin</option>
                <option value="Selasa">Selasa</option>
                <option value="Rabu">Rabu</option>
                <option value="Kamis">Kamis</option>
                <option value="Jumat">Jumat</option>
                <option value="Sabtu">Sabtu</option>
                <option value="Minggu">Minggu</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Hari Siklus</label>
              <select
                value={selectedCycleDay}
                onChange={(e) => setSelectedCycleDay(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-emerald-110/20 focus:border-emerald-600 transition-all font-bold text-slate-700 text-xs sm:text-sm cursor-pointer"
              >
                <option value="all">Semua Siklus</option>
                {Array.from({ length: 10 }, (_, i) => i + 1).map(day => (
                  <option key={day} value={String(day)}>Hari Siklus {day}</option>
                ))}
              </select>
            </div>
          </motion.div>
        )}
      </div>

      {/* Four Visual Bar Charts showing food waste percentage configurations - hidden during search */}
      {!searchQuery && (
        <div className="space-y-6">
          <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-5 sm:p-6 rounded-[2.5rem] border border-emerald-800/80 shadow-lg space-y-3">
            <div className="flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-emerald-500/20 rounded-2xl border border-emerald-400/30 text-emerald-300">
                  <Activity size={20} />
                </div>
                <div>
                  <h4 className="font-display font-black text-sm sm:text-base text-white">Transparansi Perhitungan & Asal Usul Nilai Chart</h4>
                  <p className="text-xs text-emerald-200/80">Rincian matematis bagaimana setiap nilai persentase (%) pada chart dihasilkan</p>
                </div>
              </div>
              <span className="px-3 py-1.5 bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 rounded-xl text-[11px] font-mono font-bold whitespace-nowrap">
                Persentase (%) = (Σ Rata2 Sisa Pasien) / N Pasien
              </span>
            </div>

            <div className="bg-white/10 p-3.5 sm:p-4 rounded-2xl backdrop-blur-md text-xs text-emerald-100 space-y-2 border border-white/10">
              <p className="leading-relaxed text-[11.5px]">
                <strong>Metode Perhitungan Akurat:</strong> Nilai kategori (misal <span className="text-amber-300 font-bold">Makanan Pokok = 54.0%</span>) dihitung dengan menjumlahkan rata-rata persentase sisa makanan setiap pasien yang dikaji, lalu dibagi total <strong>Jumlah Pasien Terlibat</strong>.
              </p>
              <div className="flex items-center gap-2 text-[11px] text-emerald-200 font-mono">
                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                <span><strong>Contoh Real:</strong> Supri (50%) + Ani (58%) = 108% Total Sisa ÷ 2 Pasien = <strong>54.0%</strong>. Klik tombol <strong>"Asal Nilai"</strong> di tiap bar untuk rincian pasien!</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <MiniBarChartCard 
              title="Waste per Jenis Makanan" 
              data={wasteByFoodType} 
              maxItem={maxFoodType} 
              minItem={minFoodType} 
              icon={Utensils} 
            />
            <MiniBarChartCard 
              title="Waste per Waktu Makan" 
              data={wasteByMealTime} 
              maxItem={maxMealTime} 
              minItem={minMealTime} 
              icon={Clock} 
            />
            <MiniBarChartCard 
              title="Waste per Hari" 
              data={wasteByDay} 
              maxItem={maxDay} 
              minItem={minDay} 
              icon={Calendar} 
            />
            <MiniBarChartCard 
              title="Waste per Hari Siklus" 
              data={wasteByCycle} 
              maxItem={maxCycle} 
              minItem={minCycle} 
              icon={Layers} 
            />
          </div>
        </div>
      )}

      <div className="bg-white rounded-[2rem] border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
           <div className="flex items-center gap-3 overflow-x-auto pb-1 sm:pb-0">
             <div className="flex bg-slate-100 p-1 rounded-2xl shrink-0">
               <button
                 type="button"
                 onClick={() => setViewTab('laporan_observasi')}
                 className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                   viewTab === 'laporan_observasi'
                   ? 'bg-white text-emerald-700 shadow-sm'
                   : 'text-slate-500 hover:text-slate-800'
                 }`}
               >
                 <ClipboardCheck size={14} />
                 <span>1. Laporan Observasi ({patientRecaps.length})</span>
               </button>
               <button
                 type="button"
                 onClick={() => setViewTab('rekap_pasien')}
                 className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                   viewTab === 'rekap_pasien'
                   ? 'bg-white text-teal-700 shadow-sm'
                   : 'text-slate-500 hover:text-slate-800'
                 }`}
               >
                 <Activity size={14} />
                 <span>2. Rekapitulasi Mutu SPM ({patientRecaps.length})</span>
               </button>
               <button
                 type="button"
                 onClick={() => setViewTab('record_detail')}
                 className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                   viewTab === 'record_detail'
                   ? 'bg-white text-emerald-700 shadow-sm'
                   : 'text-slate-500 hover:text-slate-800'
                 }`}
               >
                 <Layers size={14} />
                 <span>3. Log Detail ({filteredTransactions.length})</span>
               </button>
             </div>
           </div>

           <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
             <button
               type="button"
               onClick={handleDeleteFilteredReports}
               disabled={filteredTransactions.length === 0}
               className="flex items-center justify-center gap-1.5 px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold hover:bg-rose-100 transition shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
               title="Hapus seluruh laporan yang tampil di filter saat ini untuk buat ulang"
             >
               <Trash2 size={14} />
               <span>Hapus Filtered</span>
             </button>

             {viewTab === 'laporan_observasi' && (
               <>
                 <button
                   type="button"
                   onClick={exportObservasiToExcel}
                   disabled={patientRecaps.length === 0}
                   className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold hover:bg-emerald-100 transition shadow-sm cursor-pointer"
                   title="Unduh Laporan Observasi Spreadsheet"
                 >
                   <FileDown size={14} />
                   <span>Excel Observasi</span>
                 </button>
                 <button
                   type="button"
                   onClick={exportObservasiToPDF}
                   disabled={patientRecaps.length === 0}
                   className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition shadow-sm cursor-pointer"
                   title="Unduh Laporan Observasi Dokumen Resmi PDF"
                 >
                   <FileDown size={14} />
                   <span>PDF Observasi</span>
                 </button>
               </>
             )}

             {viewTab === 'rekap_pasien' && (
               <>
                 <button
                   type="button"
                   onClick={exportPatientRecapToExcel}
                   disabled={patientRecaps.length === 0}
                   className="flex items-center justify-center gap-1.5 px-3 py-2 bg-teal-50 text-teal-700 border border-teal-200 rounded-xl text-xs font-bold hover:bg-teal-100 transition shadow-sm cursor-pointer"
                   title="Unduh Rekapitulasi Mutu Spreadsheet"
                 >
                   <FileDown size={14} />
                   <span>Excel Rekap</span>
                 </button>
                 <button
                   type="button"
                   onClick={exportPatientRecapToPDF}
                   disabled={patientRecaps.length === 0}
                   className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-teal-600 text-white rounded-xl text-xs font-bold hover:bg-teal-700 transition shadow-sm cursor-pointer"
                   title="Unduh Rekapitulasi Mutu PDF"
                 >
                   <FileDown size={14} />
                   <span>PDF Rekap</span>
                 </button>
               </>
             )}

             {viewTab === 'record_detail' && (
               <button
                 type="button"
                 onClick={exportObservasiToExcel}
                 disabled={filteredTransactions.length === 0}
                 className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold hover:bg-slate-100 transition shadow-sm cursor-pointer"
               >
                 <FileDown size={14} />
                 <span>Excel Detail</span>
               </button>
             )}
           </div>
        </div>
        
        {viewTab === 'laporan_observasi' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">No</th>
                  <th className="px-5 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Waktu Input Realtime</th>
                  <th className="px-5 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Nama Pasien</th>
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">No. RM</th>
                  <th className="px-5 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Ruang Rawat</th>
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Jenis Diet</th>
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Metode</th>
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Estimasi Sisa (%)</th>
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Sisa ≤ 20%</th>
                  <th className="px-5 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Alasan Tidak Habis</th>
                  <th className="px-4 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Ahli Gizi</th>
                  <th className="px-5 py-3.5 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={12} className="px-6 py-4"><div className="h-4 bg-slate-100 rounded w-full"></div></td>
                    </tr>
                  ))
                ) : patientRecaps.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="px-6 py-12 text-center text-slate-400 italic">
                      Tidak ada data observasi pasien untuk periode bulan ini.
                    </td>
                  </tr>
                ) : (
                  patientRecaps.map((pr, idx) => {
                    const isLE20 = pr.wastePercentage <= 20;
                    return (
                      <tr key={pr.patientKey} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-4 text-center font-mono font-bold text-slate-500">{idx + 1}</td>
                        <td className="px-5 py-4 font-mono text-xs text-slate-600 font-semibold whitespace-nowrap">
                          {pr.latestDateStr || '-'}
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-extrabold text-slate-800 leading-tight">
                            {pr.patientName} ({pr.patientGender || '-'})
                          </p>
                          <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                            {pr.patientAge ? `${pr.patientAge} th` : '-'}
                          </p>
                        </td>
                        <td className="px-4 py-4 font-mono font-bold text-slate-700 whitespace-nowrap">
                          {pr.medicalRecordNumber || '-'}
                        </td>
                        <td className="px-5 py-4">
                          <p className="text-slate-700 font-bold">{pr.wardName || 'Rawat Inap'}</p>
                          <p className="text-[10px] text-slate-400">Kamar: {pr.roomNumber || '-'}</p>
                        </td>
                        <td className="px-4 py-4">
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-700 text-[10px] font-extrabold rounded uppercase">
                            {pr.dietType || 'Biasa'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className="text-xs font-semibold text-slate-600">
                            {pr.methodStr || 'Comstock'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center font-mono font-black text-sm">
                          <span className={isLE20 ? 'text-emerald-600' : 'text-rose-600'}>
                            {pr.wastePercentage.toFixed(1)}%
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase ${
                            isLE20 
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {isLE20 ? 'Ya' : 'Tidak'}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-600 max-w-[180px] truncate" title={pr.reasonsStr || '-'}>
                          {pr.reasonsStr || '-'}
                        </td>
                        <td className="px-4 py-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {pr.staffStr || 'Ahli Gizi'}
                        </td>
                        <td className="px-5 py-4 text-right space-x-2 shrink-0 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openEditGroupModal(pr); }}
                            className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition border border-slate-200 cursor-pointer"
                            title="Edit Laporan Pasien & Sisa Makanan"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDeletePatient(pr.patientName, pr.txIds, pr.patientKey); }}
                            className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition border border-rose-200 cursor-pointer"
                            title="Hapus Seluruh Data Laporan Pasien Ini"
                          >
                            <Trash2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSelectedTx(pr.sampleTx); }}
                            className="px-3 py-1.5 bg-emerald-600 text-white font-bold rounded-xl text-xs hover:bg-emerald-700 transition cursor-pointer"
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-800">
                  <td colSpan={7} className="px-6 py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-display font-black uppercase text-xs tracking-wider text-slate-900">
                        KUMULATIF SISA MAKANAN x 100 % / JUMLAH SAMPEL:
                      </span>
                      <span className="text-xs text-slate-600 font-semibold">
                        (Total Kumulatif: {totalCumulativeWaste.toFixed(1)}% / {totalPatients} Pasien)
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-center font-mono font-black text-base text-emerald-700">
                    {overallWastePercentage.toFixed(1)}%
                  </td>
                  <td className="px-4 py-4 text-center">
                    <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                      overallWastePercentage <= 20 
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                    }`}>
                      {overallWastePercentage <= 20 ? 'Terpenuhi (≤20%)' : 'Tidak Terpenuhi (>20%)'}
                    </span>
                  </td>
                  <td colSpan={3} className="px-4 py-4 text-slate-500 text-xs italic">
                    Standar Indikator Mutu Pelayanan Gizi Kemenkes RI: Sisa Makanan ≤ 20%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : viewTab === 'rekap_pasien' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">No. Rekam Medis</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Nama Pasien</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Ruang Rawat / Unit</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Diet</th>
                  <th className="px-4 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Pagi</th>
                  <th className="px-4 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Siang</th>
                  <th className="px-4 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Malam</th>
                  <th className="px-4 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Rata-rata</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Status</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={10} className="px-6 py-4"><div className="h-4 bg-slate-100 rounded w-full"></div></td>
                    </tr>
                  ))
                ) : patientRecaps.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-slate-400 italic">
                      Tidak ada data rekapitulasi pasien untuk kriteria ini.
                    </td>
                  </tr>
                ) : (
                  patientRecaps.map(pr => {
                    const isHighWaste = pr.wastePercentage > 20;
                    return (
                      <tr key={pr.patientKey} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 font-mono font-bold text-slate-700">
                          {pr.medicalRecordNumber}
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-extrabold text-slate-800 leading-tight">
                            {pr.patientName} ({pr.patientGender})
                          </p>
                          <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                            {pr.patientAge ? `${pr.patientAge} th` : '-'}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-slate-700 font-bold">{pr.wardName}</p>
                          <p className="text-[10px] text-slate-400">Kamar: {pr.roomNumber}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-2.5 py-1 bg-slate-100 text-slate-700 text-[10px] font-extrabold rounded uppercase">
                            {pr.dietType}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center font-mono font-bold text-slate-600">
                          {pr.pagiPercent !== null ? `${pr.pagiPercent.toFixed(1)}%` : '-'}
                        </td>
                        <td className="px-4 py-4 text-center font-mono font-bold text-slate-600">
                          {pr.siangPercent !== null ? `${pr.siangPercent.toFixed(1)}%` : '-'}
                        </td>
                        <td className="px-4 py-4 text-center font-mono font-bold text-slate-600">
                          {pr.malamPercent !== null ? `${pr.malamPercent.toFixed(1)}%` : '-'}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className={`font-mono font-black text-sm ${isHighWaste ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {pr.wastePercentage.toFixed(1)}%
                          </span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                            isHighWaste 
                            ? 'bg-rose-50 text-rose-600 border border-rose-200' 
                            : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                          }`}>
                            {isHighWaste ? 'Sisa Tinggi (>20%)' : 'Efisien (≤20%)'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openEditGroupModal(pr); }}
                            className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition border border-slate-200 cursor-pointer"
                            title="Edit Laporan Pasien & Sisa Makanan"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDeletePatient(pr.patientName, pr.txIds, pr.patientKey); }}
                            className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition border border-rose-200 cursor-pointer"
                            title="Hapus Seluruh Data Laporan Pasien Ini"
                          >
                            <Trash2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSelectedTx(pr.sampleTx); }}
                            className="px-3 py-1.5 bg-emerald-600 text-white font-bold rounded-xl text-xs hover:bg-emerald-700 transition cursor-pointer"
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50/80 border-t-2 border-emerald-300 text-slate-800">
                  <td colSpan={6} className="px-6 py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-display font-black uppercase text-xs tracking-wider text-emerald-950">
                        REKAPITULASI KUMULATIF SISA MAKANAN:
                      </span>
                      <span className="text-xs text-emerald-800 font-semibold">
                        (Total Kumulatif: {totalCumulativeWaste.toFixed(1)}% / {totalPatients} Pasien)
                      </span>
                    </div>
                  </td>
                  <td colSpan={2} className="px-4 py-4 text-center font-mono font-black text-base text-emerald-700">
                    {overallWastePercentage.toFixed(1)}%
                  </td>
                  <td colSpan={2} className="px-6 py-4 text-center">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      overallWastePercentage > 20 
                        ? 'bg-rose-100 text-rose-700 border border-rose-300' 
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}>
                      {overallWastePercentage > 20 ? 'Sisa Tinggi (>20%)' : 'Efisien (≤20%)'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Pasien</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Unit / Kamar</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Diet</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-center">Waktu</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider">Jenis Makanan</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-right">Waste</th>
                  <th className="px-6 py-4 font-bold text-slate-500 uppercase text-[10px] tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={7} className="px-6 py-4"><div className="h-4 bg-slate-100 rounded w-full"></div></td>
                    </tr>
                  ))
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-400 italic">
                      Tidak ada data yang cocok dengan kriteria filter.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map(t => {
                    const menu = menus.find(m => m.id === t.menuId);
                    const ward = wards.find(w => w.id === t.wardId);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4">
                          <button 
                            type="button"
                            onClick={() => setSelectedTx(t)}
                            className="text-left cursor-pointer group focus:outline-none"
                            title="Klik untuk melihat detail lengkap pasien"
                          >
                            <p className="font-extrabold text-emerald-600 group-hover:text-emerald-700 hover:underline transition-all underline-offset-2 flex items-center gap-1.5 leading-tight">
                              {t.patientName} ({t.patientGender || '-'})
                              <span className="opacity-0 group-hover:opacity-100 transition-all font-black bg-emerald-50 text-emerald-700 text-[8px] px-1.5 py-0.5 rounded uppercase tracking-wider">Detail</span>
                            </p>
                            <p className="text-[10px] text-slate-400 font-bold group-hover:text-slate-500 transition-colors mt-0.5">RM: {t.medicalRecordNumber || '-'}</p>
                          </button>
                        </td>
                        <td className="px-6 py-4 text-slate-600 font-medium">
                          {t.wardName || ward?.name || 'Rawat Inap'}
                          <span className="text-[10px] text-slate-400 block font-normal">Kamar: {t.roomNumber || '-'}</span>
                        </td>
                        <td className="px-6 py-4">
                           <span className="px-2 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded uppercase">{t.dietType || 'Biasa'}</span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex items-center justify-center gap-1.5 text-slate-400 font-bold text-[11px]">
                            <Clock size={12} />
                            {(t.mealTime || '').replace('_', ' ')} • {format(t.timestamp || new Date(), 'dd/LL')}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                           <span className="px-2 py-1 bg-amber-50 text-amber-700 text-[10px] font-black rounded uppercase whitespace-nowrap">{t.foodType || 'Makanan Pokok'}</span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          {(() => {
                            const pct = Math.round(getTransactionWastePercentage(t));
                            return (
                              <span className={`font-black ${pct > 20 ? 'text-rose-500' : 'text-emerald-600'}`}>
                                {pct}%
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setEditingSingleTx(t); }}
                              className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition border border-slate-200 cursor-pointer"
                              title="Edit Catatan Sisa Makanan Ini"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleDeleteSingleTx(t.id); }}
                              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition border border-slate-200 cursor-pointer"
                              title="Hapus Transaksi Ini"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Patient Modal Dialog */}
      {editingPatient && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[100] overflow-y-auto">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="bg-white rounded-[2.5rem] border border-slate-200 w-full max-w-lg overflow-hidden shadow-2xl relative flex flex-col"
          >
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-8 py-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/10 rounded-2xl">
                  <Edit3 size={22} className="text-white" />
                </div>
                <div>
                  <h4 className="font-display font-black text-lg">Edit Data Pasien</h4>
                  <p className="text-xs text-emerald-100">Perbarui identitas & informasi medis pasien</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setEditingPatient(null)}
                className="p-2 hover:bg-white/10 rounded-xl transition"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSavePatientEdit} className="p-8 space-y-5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">No. Rekam Medis</label>
                <input 
                  type="text"
                  value={editingPatient.medicalRecordNumber}
                  onChange={e => setEditingPatient({...editingPatient, medicalRecordNumber: e.target.value})}
                  placeholder="RM-XXXXXX"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">Nama Pasien</label>
                <input 
                  type="text"
                  value={editingPatient.patientName}
                  onChange={e => setEditingPatient({...editingPatient, patientName: e.target.value})}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Jenis Kelamin</label>
                  <select 
                    value={editingPatient.patientGender}
                    onChange={e => setEditingPatient({...editingPatient, patientGender: e.target.value})}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  >
                    <option value="L">Laki-Laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Umur (Tahun)</label>
                  <input 
                    type="number"
                    value={editingPatient.patientAge || ''}
                    onChange={e => setEditingPatient({...editingPatient, patientAge: Number(e.target.value)})}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Ruang Rawat / Unit</label>
                  <input 
                    type="text"
                    value={editingPatient.wardName}
                    onChange={e => setEditingPatient({...editingPatient, wardName: e.target.value})}
                    placeholder="misal: Mawar"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">No. Kamar</label>
                  <input 
                    type="text"
                    value={editingPatient.roomNumber}
                    onChange={e => setEditingPatient({...editingPatient, roomNumber: e.target.value})}
                    placeholder="misal: 102A"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">Jenis Diet</label>
                <DietSelect
                  value={editingPatient.dietType || ''}
                  onChange={val => setEditingPatient({...editingPatient, dietType: val})}
                  className="w-full"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingPatient(null)}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 transition rounded-xl font-bold text-slate-600 text-xs"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPatient}
                  className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 transition rounded-xl font-bold text-white text-xs flex items-center gap-1.5 shadow"
                >
                  <Save size={14} />
                  <span>{savingPatient ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Group / All Food Items Patient Edit Modal */}
      {editingGroup && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[100] overflow-y-auto">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="bg-white rounded-[2.5rem] border border-slate-200 w-full max-w-2xl overflow-hidden shadow-2xl relative flex flex-col my-6 max-h-[90vh]"
          >
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-8 py-6 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/10 rounded-2xl border border-white/20">
                  <Pencil size={22} className="text-white" />
                </div>
                <div>
                  <h4 className="font-display font-black text-lg">Edit Rekapitulasi Pasien</h4>
                  <p className="text-xs text-emerald-100">Perbarui identitas & seluruh 5 komponen sisa makanan sekaligus</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setEditingGroup(null)}
                className="p-2 hover:bg-white/10 rounded-xl transition cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="p-6 space-y-6 overflow-y-auto flex-1">
              {/* Patient Profile / Identity Section */}
              <div className="bg-slate-50 p-5 rounded-3xl border border-slate-200/80 space-y-4">
                <h5 className="text-[11px] font-black text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
                  <User size={14} className="text-emerald-600" />
                  Identitas & Profil Pasien
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">No. Rekam Medis</label>
                    <input 
                      type="text"
                      value={editingGroup.medicalRecordNumber}
                      onChange={e => setEditingGroup({...editingGroup, medicalRecordNumber: e.target.value})}
                      placeholder="RM-XXXXXX"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-300"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Nama Pasien</label>
                    <input 
                      type="text"
                      value={editingGroup.patientName}
                      onChange={e => setEditingGroup({...editingGroup, patientName: e.target.value})}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-300"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Jenis Kelamin</label>
                    <select 
                      value={editingGroup.patientGender}
                      onChange={e => setEditingGroup({...editingGroup, patientGender: e.target.value})}
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-300"
                    >
                      <option value="L">Laki-Laki (L)</option>
                      <option value="P">Perempuan (P)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Umur (Thn)</label>
                    <input 
                      type="number"
                      value={editingGroup.patientAge || ''}
                      onChange={e => setEditingGroup({...editingGroup, patientAge: Number(e.target.value)})}
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-300"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Ruang Rawat</label>
                    <input 
                      type="text"
                      value={editingGroup.wardName}
                      onChange={e => setEditingGroup({...editingGroup, wardName: e.target.value})}
                      placeholder="Mawar"
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-300"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">No. Kamar</label>
                    <input 
                      type="text"
                      value={editingGroup.roomNumber}
                      onChange={e => setEditingGroup({...editingGroup, roomNumber: e.target.value})}
                      placeholder="102A"
                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-300"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase">Jenis Diet</label>
                  <DietSelect
                    value={editingGroup.dietType || ''}
                    onChange={val => setEditingGroup({...editingGroup, dietType: val})}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Unified Reason Section */}
              <div className="bg-emerald-50/60 p-4 rounded-2xl border border-emerald-200/80 space-y-2">
                <label className="text-[11px] font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ClipboardCheck size={14} className="text-emerald-600" />
                  Alasan Sisa Makanan Pasien (Disatukan untuk Makanan Pokok, Lauk, Sayur & Buah)
                </label>
                <select 
                  value={editingGroup.sharedReason}
                  onChange={e => {
                    const rVal = e.target.value;
                    setEditingGroup({
                      ...editingGroup,
                      sharedReason: rVal,
                      items: editingGroup.items.map(it => ({ ...it, reason: rVal }))
                    });
                  }}
                  className="w-full px-3.5 py-2.5 bg-white border border-emerald-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  <option value="">-- Pilih Alasan Sisa Makanan Terpadu --</option>
                  <option value="Pasien tidak nafsu makan">Pasien tidak nafsu makan</option>
                  <option value="Porsi terlalu besar">Porsi terlalu besar</option>
                  <option value="Pasien pulang/tindakan medis">Pasien pulang/tindakan medis</option>
                  <option value="Makanan dingin">Makanan dingin</option>
                  <option value="Sensori / Rasa kurang cocok">Sensori / Rasa kurang cocok</option>
                  <option value="Lainnya">Lainnya (Ketik Manual)</option>
                </select>
                {editingGroup.sharedReason === 'Lainnya' && (
                  <input
                    type="text"
                    placeholder="Tulis alasan sisa makanan secara manual..."
                    onChange={e => {
                      const customVal = e.target.value;
                      setEditingGroup({
                        ...editingGroup,
                        items: editingGroup.items.map(it => ({ ...it, reason: customVal }))
                      });
                    }}
                    className="w-full mt-2 px-3.5 py-2 bg-white border border-emerald-200 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                )}
                <p className="text-[10px] text-emerald-700/80 font-medium">
                  * Alasan ini disatukan untuk seluruh 5 komponen hidangan pasien.
                </p>
              </div>

              {/* Food Items Comstock Edit Section */}
              <div className="space-y-3">
                <h5 className="text-[11px] font-black text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Utensils size={14} className="text-emerald-600" />
                  Pilihan Sisa Makanan Comstock (5 Komponen Food)
                </h5>

                <div className="space-y-3">
                  {editingGroup.items.map((item, idx) => (
                    <div key={item.foodType} className="bg-slate-50 p-4 rounded-2xl border border-slate-200/70 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center text-[10px] font-bold">
                            {idx + 1}
                          </span>
                          {item.foodType}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold text-slate-400">Waktu Makan:</span>
                          <select
                            value={item.mealTime}
                            onChange={e => {
                              const newTime = e.target.value as MealTime;
                              setEditingGroup({
                                ...editingGroup,
                                items: editingGroup.items.map(it => it.foodType === item.foodType ? { ...it, mealTime: newTime } : it)
                              });
                            }}
                            className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 outline-none"
                          >
                            <option value="sarapan">Sarapan</option>
                            <option value="makan_siang">Makan Siang</option>
                            <option value="makan_malam">Makan Malam</option>
                          </select>
                        </div>
                      </div>

                      {/* Comstock Scale Buttons */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase">Skala Comstock</label>
                        <div className="grid grid-cols-6 gap-1.5">
                          {COMSTOCK_VALUES.map(v => {
                            const isSelected = item.comstockScale === v.scale;
                            return (
                              <button
                                key={v.scale}
                                type="button"
                                onClick={() => {
                                  setEditingGroup({
                                    ...editingGroup,
                                    items: editingGroup.items.map(it => it.foodType === item.foodType ? { ...it, comstockScale: v.scale } : it)
                                  });
                                }}
                                className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm scale-102 font-black'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 font-bold'
                                }`}
                              >
                                <span className="text-xs">{v.scale}</span>
                                <span className={`text-[8px] ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`}>
                                  {v.percentage}%
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-200/50">
                        <span>Alasan Terpadu:</span>
                        <span className="font-bold text-slate-700">{item.reason || editingGroup.sharedReason || 'Tanpa Alasan / Habis'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-between items-center gap-3 pt-4 border-t border-slate-200 sticky bottom-0 bg-white py-2">
                <button
                  type="button"
                  onClick={() => {
                    handleDeletePatient(editingGroup.patientName, editingGroup.items.map(i => i.id), editingGroup.key);
                  }}
                  className="px-4 py-2.5 bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  title="Hapus seluruh data laporan pasien ini"
                >
                  <Trash2 size={14} />
                  <span>Hapus Laporan Pasien Ini</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingGroup(null)}
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 transition rounded-xl font-bold text-slate-600 text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingGroup}
                    className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 transition rounded-xl font-bold text-white text-xs flex items-center gap-1.5 shadow cursor-pointer"
                  >
                    <Save size={14} />
                    <span>{savingGroup ? 'Menyimpan...' : 'Simpan Semua Perubahan'}</span>
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Single Transaction Edit Modal */}
      {editingSingleTx && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[100] overflow-y-auto">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="bg-white rounded-[2.5rem] border border-slate-200 w-full max-w-xl overflow-hidden shadow-2xl relative flex flex-col my-6"
          >
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-8 py-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/10 rounded-2xl">
                  <Pencil size={22} className="text-white" />
                </div>
                <div>
                  <h4 className="font-display font-black text-lg">Edit Catatan Sisa Makanan</h4>
                  <p className="text-xs text-emerald-100">Perbarui data skala Comstock dan rincian transaksi</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setEditingSingleTx(null)}
                className="p-2 hover:bg-white/10 rounded-xl transition cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveSingleTxEdit} className="p-8 space-y-5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">No. Rekam Medis</label>
                  <input 
                    type="text"
                    value={editingSingleTx.medicalRecordNumber || ''}
                    onChange={e => setEditingSingleTx({...editingSingleTx, medicalRecordNumber: e.target.value})}
                    placeholder="RM-XXXXXX"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Nama Pasien</label>
                  <input 
                    type="text"
                    value={editingSingleTx.patientName}
                    onChange={e => setEditingSingleTx({...editingSingleTx, patientName: e.target.value})}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Umur (Thn)</label>
                  <input 
                    type="number"
                    value={editingSingleTx.patientAge || ''}
                    onChange={e => setEditingSingleTx({...editingSingleTx, patientAge: Number(e.target.value)})}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-500 uppercase">Jenis Kelamin</label>
                  <div className="flex bg-slate-100 p-1 rounded-xl h-[46px]">
                    {(['L', 'P'] as const).map(g => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setEditingSingleTx({...editingSingleTx, patientGender: g})}
                        className={`flex-1 flex items-center justify-center text-xs font-black rounded-lg transition-all ${editingSingleTx.patientGender === g ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500'}`}
                      >
                        {g === 'L' ? 'LAKI-LAKI' : 'PEREMPUAN'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Ruang Rawat / Unit</label>
                  <input 
                    type="text"
                    value={editingSingleTx.wardName || ''}
                    onChange={e => setEditingSingleTx({...editingSingleTx, wardName: e.target.value})}
                    placeholder="misal: Mawar"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">No. Kamar</label>
                  <input 
                    type="text"
                    value={editingSingleTx.roomNumber || ''}
                    onChange={e => setEditingSingleTx({...editingSingleTx, roomNumber: e.target.value})}
                    placeholder="misal: 102A"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Jenis Diet</label>
                  <DietSelect
                    value={editingSingleTx.dietType || ''}
                    onChange={val => setEditingSingleTx({...editingSingleTx, dietType: val})}
                    className="w-full"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase">Waktu Makan</label>
                  <select
                    value={editingSingleTx.mealTime || 'makan_siang'}
                    onChange={e => setEditingSingleTx({...editingSingleTx, mealTime: e.target.value as MealTime})}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                  >
                    <option value="sarapan">Sarapan</option>
                    <option value="makan_siang">Makan Siang</option>
                    <option value="makan_malam">Makan Malam</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">Jenis Makanan</label>
                <select
                  value={editingSingleTx.foodType || 'Makanan Pokok'}
                  onChange={e => setEditingSingleTx({...editingSingleTx, foodType: e.target.value})}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                >
                  <option value="Makanan Pokok">Makanan Pokok</option>
                  <option value="Lauk Hewani">Lauk Hewani</option>
                  <option value="Lauk Nabati">Lauk Nabati</option>
                  <option value="Sayuran">Sayuran</option>
                  <option value="Buah/Lainnya">Buah/Lainnya</option>
                </select>
              </div>

              {/* Comstock Scale Selection */}
              <div className="space-y-2 pt-1">
                <label className="text-xs font-bold text-slate-500 uppercase block">Skala Comstock (Persentase Sisa)</label>
                <div className="grid grid-cols-6 gap-2">
                  {COMSTOCK_VALUES.map(v => {
                    const isSelected = editingSingleTx.comstockScale === v.scale;
                    return (
                      <button
                        key={v.scale}
                        type="button"
                        onClick={() => setEditingSingleTx({...editingSingleTx, comstockScale: v.scale})}
                        className={`p-2.5 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-md scale-105 font-black'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 font-bold'
                        }`}
                      >
                        <span className="text-xs">{v.scale}</span>
                        <span className={`text-[9px] mt-0.5 ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`}>
                          {v.percentage}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase">Alasan Sisa Makan</label>
                <select 
                  value={editingSingleTx.reason || ''}
                  onChange={e => setEditingSingleTx({...editingSingleTx, reason: e.target.value})}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
                >
                  <option value="">-- Tanpa Alasan --</option>
                  <option value="Pasien tidak nafsu makan">Pasien tidak nafsu makan</option>
                  <option value="Porsi terlalu besar">Porsi terlalu besar</option>
                  <option value="Pasien pulang/tindakan medis">Pasien pulang/tindakan medis</option>
                  <option value="Makanan dingin">Makanan dingin</option>
                  <option value="Sensori / Rasa kurang cocok">Sensori / Rasa kurang cocok</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingSingleTx(null)}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 transition rounded-xl font-bold text-slate-600 text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingSingleTx}
                  className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 transition rounded-xl font-bold text-white text-xs flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Save size={14} />
                  <span>{savingSingleTx ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}      {/* Modern, gorgeous patient details description modal dialog overlay */}
      {selectedTx && (() => {
        const pTxs = transactions.filter(t => (t.patientName || '').toLowerCase() === (selectedTx?.patientName || '').toLowerCase());
        const patientWasteByFoodType = foodTypes.map(fType => {
          const matchingTxs = pTxs.filter(t => (t.foodType || 'Makanan Pokok') === fType);
          const totalWaste = matchingTxs.reduce((sum, t) => sum + t.wasteWeight, 0);
          const count = matchingTxs.length;
          let totalStdWeight = 0;
          matchingTxs.forEach(t => {
            totalStdWeight += (t.wasteWeight + t.consumptionWeight) || 400;
          });
          const percentage = totalStdWeight > 0 ? (totalWaste / totalStdWeight) * 100 : 0;
          return { label: fType, percentage, count };
        });

        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[100] overflow-y-auto">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", duration: 0.4 }}
              className="bg-white rounded-[2.5rem] border border-slate-200 w-full max-w-2xl overflow-hidden shadow-2xl relative flex flex-col my-8"
            >
              {/* Modal Header */}
              <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-8 py-6 relative flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-white/10 rounded-2xl border border-white/20">
                    <User size={22} className="text-white" />
                  </div>
                  <div>
                    <h4 className="font-display font-black text-lg tracking-tight">Profil & Riwayat Pasien</h4>
                    <p className="text-xs text-emerald-50 font-bold uppercase tracking-widest mt-0.5">Asesmen & Analisis Sisa Makan Comstock</p>
                  </div>
                </div>
                <button 
                  type="button"
                  onClick={() => setSelectedTx(null)}
                  className="p-2 hover:bg-white/10 rounded-xl transition duration-150 cursor-pointer focus:outline-none"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Modal Content */}
              <div className="p-8 space-y-6 overflow-y-auto max-h-[72vh]">
                {/* Patient Identity Grid */}
                <div className="space-y-2">
                  <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
                    <Activity size={10} className="text-emerald-500" />
                    Identitas Pasien
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/50 p-5 rounded-3xl border border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">NAMA LENGKAP PASIEN</span>
                      <span className="text-sm font-black text-slate-800">{selectedTx.patientName}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">JENIS KELAMIN</span>
                      <span className="text-sm font-black text-slate-800">{selectedTx.patientGender === 'L' ? 'Laki-Laki ♂' : 'Perempuan ♀'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">UMUR PASIEN</span>
                      <span className="text-sm font-black text-slate-800">{selectedTx.patientAge} Tahun</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">LOKASI BANGSAL / KAMAR</span>
                      <span className="text-sm font-black text-slate-800">
                        {wards.find(w => w.id === selectedTx.wardId)?.name || 'Bangsal'} 
                        {selectedTx.roomNumber ? ` • Kamar ${selectedTx.roomNumber}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Patient Waste Analytics and Trend (The requested Chart) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1 mb-2">
                    <BarChart2 size={10} className="text-emerald-500" />
                    Grafik Rata-Rata Sisa Makanan Pasien ({pTxs.length} Asesmen Terkumpul)
                  </h5>
                  <div className="bg-slate-50/50 p-5 rounded-3xl border border-slate-100 space-y-3.5">
                    {patientWasteByFoodType.map((item) => {
                      const isMeasured = item.count > 0;
                      return (
                        <div key={item.label} className="space-y-1">
                          <div className="flex justify-between items-center text-[10.5px] font-bold">
                            <span className="text-slate-600 flex items-center gap-1.5 font-display">
                              {item.label}
                              <span className="text-[8px] text-slate-400 font-normal">({item.count}x)</span>
                            </span>
                            <span className={`font-mono text-[10px] font-black ${isMeasured ? (item.percentage > 20 ? 'text-rose-600' : 'text-emerald-600') : 'text-slate-400'}`}>
                              {isMeasured ? `${item.percentage.toFixed(0)}% Sisa` : 'Tidak ada data'}
                            </span>
                          </div>
                          <div className="h-2.5 bg-slate-100 rounded-full relative overflow-hidden">
                            {isMeasured ? (
                              <div 
                                className={`h-full rounded-full transition-all duration-300 bg-gradient-to-r ${
                                  item.percentage > 20 ? 'from-rose-500 to-amber-500' : 'from-emerald-500 to-teal-500'
                                }`}
                                style={{ width: `${Math.min(item.percentage, 100)}%` }}
                              />
                            ) : (
                              <div className="h-full rounded-full bg-slate-200/50 w-0" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Exporter Section inside Patient Profile (PDF and Excel specific downloaders) */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1 mb-2">
                    <FileDown size={10} className="text-emerald-500" />
                    Ekspor Laporan Sisa Makan Khusus Pasien Ini
                  </h5>
                  <div className="grid grid-cols-2 gap-3 bg-slate-50/50 p-4 rounded-[1.5rem] border border-slate-150">
                    <button 
                      type="button"
                      onClick={() => exportPatientToExcel(selectedTx.patientName)}
                      className="flex items-center justify-center gap-1.5 py-3.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold rounded-2xl text-xs shadow-sm transition cursor-pointer"
                    >
                      <FileDown size={14} className="text-emerald-600" />
                      <span>Unduh Excel</span>
                    </button>
                    <button 
                      type="button"
                      onClick={() => exportPatientToPDF(selectedTx.patientName)}
                      className="flex items-center justify-center gap-1.5 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow hover:shadow-emerald-950/20 transition cursor-pointer"
                    >
                      <FileDown size={14} />
                      <span>Unduh PDF</span>
                    </button>
                  </div>
                </div>

                {/* Meal & Diet Details */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
                    <FileText size={10} className="text-emerald-500" />
                    Detail Asesmen Terkini (ID: {selectedTx.id?.slice(0,6)})
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/50 p-5 rounded-3xl border border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">JENIS DIET</span>
                      <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-extrabold rounded uppercase inline-block mt-1">
                        {selectedTx.dietType || 'Biasa'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">WAKTU MAKAN</span>
                      <span className="px-2 py-0.5 bg-amber-50 text-amber-700 text-[10px] font-extrabold rounded uppercase inline-block mt-1">
                        {(selectedTx.mealTime || '').replace('_', ' ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">TANGGAL PENILAIAN</span>
                      <span className="text-xs font-bold text-slate-700 mt-1 block">
                        {selectedTx.timestamp ? format(selectedTx.timestamp, 'dd MMMM yyyy, HH:mm') : '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 block">JENIS MAKANAN</span>
                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-extrabold rounded uppercase inline-block mt-1">
                        {selectedTx.foodType || 'Makanan Pokok'}
                      </span>
                    </div>
                    {/* Detailed plate menu */}
                    <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                      <span className="text-[10px] font-bold text-slate-400 block">MENU DI MAKANAN</span>
                      <span className="text-xs font-black text-slate-700 block mt-1">
                        {menus.find(m => m.id === selectedTx.menuId)?.foodItems || 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Comstock Assessment */}
                <div className="space-y-2">
                  <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
                    <Info size={10} className="text-emerald-500" />
                    Asesmen Porsi Sisa Makanan
                  </h5>
                  <div className="bg-slate-50/50 p-5 rounded-3xl border border-slate-100 space-y-4">
                    {/* visual slider scale */}
                    {(() => {
                      const stdW = (selectedTx.wasteWeight + selectedTx.consumptionWeight) || 400;
                      const pct = Math.round(getTransactionWastePercentage(selectedTx));
                      return (
                        <>
                          <div className="grid grid-cols-3 gap-3">
                            <div className="bg-white p-3 rounded-2xl border border-slate-100 text-center">
                              <span className="text-[9px] font-bold text-slate-400 block">STANDAR PORSI</span>
                              <span className="font-mono text-xs font-black text-slate-800">{stdW} gr</span>
                            </div>
                            <div className="bg-white p-3 rounded-2xl border border-slate-100 text-center">
                              <span className="text-[9px] font-bold text-slate-400 block">DIKONSUMSI</span>
                              <span className="font-mono text-xs font-black text-emerald-600">{selectedTx.consumptionWeight} gr</span>
                            </div>
                            <div className="bg-white p-3 rounded-2xl border border-slate-100 text-center">
                              <span className="text-[9px] font-bold text-rose-500 block">SISA MAKANAN</span>
                              <span className="font-mono text-xs font-black text-rose-600">{selectedTx.wasteWeight} gr</span>
                            </div>
                          </div>

                          <div className="pt-2 flex flex-col sm:flex-row items-center gap-4">
                            {/* Beautiful large Comstock pie-chart visualizer */}
                            <div className="relative shrink-0">
                              <div 
                                className="w-12 h-12 rounded-full border-2 border-emerald-600 bg-slate-50 shadow-sm transition-all duration-300"
                                style={{
                                  background: `conic-gradient(#059669 ${pct}%, #f1f5f9 ${pct}%)`
                                }}
                              />
                              <div className="absolute inset-0 flex items-center justify-center">
                                <span className="text-[9px] font-mono font-black text-emerald-800 bg-white/90 px-1 py-0.5 rounded shadow-sm scale-90 border border-emerald-100">
                                  {selectedTx.comstockScale !== undefined && selectedTx.comstockScale !== null ? `(${selectedTx.comstockScale})` : '-'}
                                </span>
                              </div>
                            </div>

                            <div className="flex-1 w-full space-y-2">
                              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                                <span>Sisa Makanan (Skala Comstock):</span>
                                <span className={`font-mono text-sm font-black ${pct > 20 ? 'text-red-500' : 'text-emerald-600'}`}>
                                  {pct}% Sisa (Skala {selectedTx.comstockScale})
                                </span>
                              </div>
                              <div className="h-3 bg-slate-100 rounded-full overflow-hidden relative border border-slate-200">
                                <div 
                                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500"
                                  style={{ width: `${pct}%` }}
                                />
                                <div 
                                  style={{ left: `${pct}%` }}
                                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 bg-white border-2 border-slate-400 rounded-full shadow"
                                />
                              </div>
                              <div className="flex justify-between text-[8px] text-slate-400 font-black uppercase tracking-wider px-1 font-bold">
                                <span>Habis (0%)</span>
                                <span>Setengah (50%)</span>
                                <span>Utuh (100%)</span>
                              </div>
                            </div>
                          </div>
                        </>
                      );
                    })()}

                    {/* Reason for waste if exists */}
                    {selectedTx.reason && (
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 block uppercase">ALASAN SISA MAKANAN</span>
                        <p className="text-xs font-bold text-slate-700 italic bg-amber-500/5 p-3 rounded-xl border border-amber-500/10 mt-1">
                          "{selectedTx.reason}"
                        </p>
                      </div>
                    )}

                    {/* Staff ID details */}
                    <div className="pt-2 border-t border-slate-100 flex justify-between text-[11px] font-bold text-slate-500">
                      <span>Petugas Penilai:</span>
                      <span className="text-slate-800 flex items-center gap-1">
                        <ShieldCheck size={14} className="text-emerald-500" />
                        {selectedTx.staffName || 'Petugas Gizi'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="bg-slate-50 px-8 py-5 border-t border-slate-100 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => handleDeleteSingleTx(selectedTx.id)}
                  className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition duration-150 rounded-xl font-bold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 size={14} />
                  <span>Hapus Rec. Ini</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTx(null)}
                  className="px-6 py-2 bg-slate-200 hover:bg-slate-300 transition duration-150 rounded-xl font-bold text-slate-700 text-xs cursor-pointer focus:outline-none"
                >
                  Tutup Deskripsi
                </button>
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* PDF PREVIEW MODAL */}
      <AnimatePresence>
        {previewPdfModal.isOpen && (
          <div className={`fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-md flex items-center justify-center ${previewPdfModal.isMaximized ? 'p-0' : 'p-2 sm:p-4 md:p-6'}`}>
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className={`bg-slate-900 text-white shadow-2xl border border-slate-800 flex flex-col overflow-hidden w-full transition-all duration-300 ${
                previewPdfModal.isMaximized 
                  ? 'h-screen max-h-screen rounded-none border-0' 
                  : 'max-w-6xl h-[92vh] max-h-[92vh] rounded-3xl'
              }`}
            >
              {/* Modal Header */}
              <div className="p-4 md:p-5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30">
                    <FileText size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-sm md:text-base text-white tracking-tight">{previewPdfModal.title}</h3>
                      <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-950 text-emerald-400 px-2 py-0.5 rounded-md border border-emerald-800/50">
                        Pratinjau Dokumen
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono mt-0.5 truncate max-w-md">
                      {previewPdfModal.filename}
                    </p>
                  </div>
                </div>

                {/* Top Action Toolbar */}
                <div className="flex items-center gap-2">
                  {/* Mode Selector */}
                  <div className="hidden sm:flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, viewMode: 'pdf' }))}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                        previewPdfModal.viewMode === 'pdf' 
                          ? 'bg-emerald-600 text-white shadow-sm' 
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <FileText size={14} />
                      <span>PDF Native</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, viewMode: 'interactive' }))}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                        previewPdfModal.viewMode === 'interactive' 
                          ? 'bg-emerald-600 text-white shadow-sm' 
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <LayoutList size={14} />
                      <span>Lembar Dokumen</span>
                    </button>
                  </div>

                  {/* Open in New Tab */}
                  {previewPdfModal.blobUrl && (
                    <button
                      type="button"
                      onClick={() => window.open(previewPdfModal.blobUrl, '_blank')}
                      title="Buka Dokumen di Tab Baru"
                      className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                    >
                      <ExternalLink size={16} />
                      <span className="hidden md:inline">Buka Tab Baru</span>
                    </button>
                  )}

                  {/* Print Direct */}
                  {previewPdfModal.blobUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const win = window.open(previewPdfModal.blobUrl, '_blank');
                        if (win) {
                          win.focus();
                          setTimeout(() => win.print(), 500);
                        }
                      }}
                      title="Cetak Dokumen"
                      className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                    >
                      <Printer size={16} />
                      <span className="hidden md:inline">Cetak</span>
                    </button>
                  )}

                  {/* Maximize / Fullscreen Toggle */}
                  <button 
                    type="button"
                    onClick={() => setPreviewPdfModal(prev => ({ ...prev, isMaximized: !prev.isMaximized }))}
                    title={previewPdfModal.isMaximized ? "Perkecil Ukuran Modal" : "Layar Penuh"}
                    className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer"
                  >
                    {previewPdfModal.isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  </button>

                  {/* Close Modal */}
                  <button 
                    type="button"
                    onClick={() => setPreviewPdfModal(prev => ({ ...prev, isOpen: false }))}
                    className="p-2.5 bg-slate-800 hover:bg-red-600/80 text-slate-400 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Sub-toolbar for Zoom Controls in PDF View Mode */}
              <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Mode View:</span>
                  <div className="flex sm:hidden items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, viewMode: 'pdf' }))}
                      className={`px-2 py-1 text-[10px] font-bold rounded ${previewPdfModal.viewMode === 'pdf' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, viewMode: 'interactive' }))}
                      className={`px-2 py-1 text-[10px] font-bold rounded ${previewPdfModal.viewMode === 'interactive' ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                    >
                      Lembar Dokumen
                    </button>
                  </div>
                  <span className="hidden sm:inline text-slate-300 font-semibold">
                    {previewPdfModal.viewMode === 'pdf' ? 'PDF Stream Reader (Fit Width & Scroll)' : 'Simulasi Lembar Cetak Dokumen A4'}
                  </span>
                </div>

                {previewPdfModal.viewMode === 'pdf' ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 hidden sm:inline">Skala Zoom:</span>
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, zoomLevel: Math.max(75, prev.zoomLevel - 15) }))}
                      className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-800 transition cursor-pointer"
                      title="Perkecil Zoom"
                    >
                      <ZoomOut size={14} />
                    </button>
                    <span className="px-2 font-mono font-bold text-emerald-400 text-xs min-w-[45px] text-center">
                      {previewPdfModal.zoomLevel}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, zoomLevel: Math.min(175, prev.zoomLevel + 15) }))}
                      className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-800 transition cursor-pointer"
                      title="Perbesar Zoom"
                    >
                      <ZoomIn size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPdfModal(prev => ({ ...prev, zoomLevel: 100 }))}
                      className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-800 transition cursor-pointer ml-1"
                      title="Reset Skala 100%"
                    >
                      <RotateCcw size={14} />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400 italic">
                    Gunakan scroll mouse atau gesture sentuh untuk menjelajahi seluruh isi dokumen
                  </span>
                )}
              </div>

              {/* Modal Body - Scrollable Container */}
              <div className="p-2 sm:p-4 bg-slate-950 flex-1 overflow-auto min-h-[400px] flex flex-col items-center">
                {previewPdfModal.viewMode === 'pdf' ? (
                  /* MODE 1: PDF Iframe Viewer */
                  previewPdfModal.blobUrl ? (
                    <div 
                      className="w-full h-full min-h-[500px] flex flex-col items-center overflow-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl transition-all"
                      style={{
                        transform: previewPdfModal.zoomLevel !== 100 ? `scale(${previewPdfModal.zoomLevel / 100})` : 'none',
                        transformOrigin: 'top center'
                      }}
                    >
                      <iframe 
                        src={`${previewPdfModal.blobUrl}#toolbar=1&navpanes=0&pagemode=none&view=FitH`} 
                        className="w-full flex-1 min-h-[600px] rounded-2xl bg-white border-0"
                        title="PDF Preview Viewer"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-center h-full text-slate-400 italic">
                      Memuat pratinjau PDF...
                    </div>
                  )
                ) : (
                  /* MODE 2: Lembar Dokumen (Interactive Scrollable HTML View) */
                  <div className="w-full overflow-x-auto overflow-y-auto p-2 sm:p-6 flex justify-center">
                    <div className="bg-white text-slate-800 rounded-2xl shadow-2xl p-6 sm:p-10 border border-slate-200 min-w-[780px] max-w-4xl space-y-8 font-sans">
                      {/* Document Header */}
                      <div className="border-b-2 border-emerald-700 pb-4 flex items-center justify-between">
                        <div>
                          <p className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">RSUD / INSTALASI GIZI & DIETETIK</p>
                          <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight mt-0.5">{previewPdfModal.title}</h2>
                          <p className="text-xs text-slate-500 font-medium">Periode Laporan: {selectedMonth} | Status: Ter-verifikasi</p>
                        </div>
                        <div className="text-right font-mono text-[11px] text-slate-500">
                          <p>Dicetak pada:</p>
                          <p className="font-bold text-slate-700">{format(new Date(), 'dd/MM/yyyy HH:mm')} WITA</p>
                        </div>
                      </div>

                      {/* Summary Cards Row */}
                      <div className="grid grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Obsevasi</span>
                          <strong className="text-sm font-black text-slate-800">{filteredTransactions.length} Rekam</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Pasien</span>
                          <strong className="text-sm font-black text-slate-800">{totalPatients} Pasien</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Rata-rata Waste</span>
                          <strong className="text-sm font-black text-emerald-700">{overallWastePercentage.toFixed(1)}%</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Efisiensi (&lt;=20%)</span>
                          <strong className="text-sm font-black text-slate-800">
                            {patientRecaps.filter(p => p.wastePercentage <= 20).length} / {patientRecaps.length} Pasien
                          </strong>
                        </div>
                      </div>

                      {/* Table 1: Detailed Patient Recaps */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">1. Rekapitulasi Rata-Rata Sisa Makanan Per Pasien</h4>
                          <span className="text-[10px] font-bold text-slate-400">Total {patientRecaps.length} Pasien</span>
                        </div>
                        <div className="border border-slate-300 rounded-xl overflow-hidden shadow-sm">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-emerald-700 text-white font-bold uppercase text-[10px] tracking-wider">
                              <tr>
                                <th className="px-3 py-2.5 text-center">No</th>
                                <th className="px-3 py-2.5">No. RM</th>
                                <th className="px-3 py-2.5">Nama Pasien</th>
                                <th className="px-3 py-2.5">Ruang Rawat</th>
                                <th className="px-3 py-2.5">Jenis Diet</th>
                                <th className="px-3 py-2.5 text-center">Pagi (%)</th>
                                <th className="px-3 py-2.5 text-center">Siang (%)</th>
                                <th className="px-3 py-2.5 text-center">Malam (%)</th>
                                <th className="px-3 py-2.5 text-center">Rata Total</th>
                                <th className="px-3 py-2.5 text-center">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {patientRecaps.map((p, idx) => (
                                <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                                  <td className="px-3 py-2 text-center font-mono font-bold text-slate-500">{idx + 1}</td>
                                  <td className="px-3 py-2 font-mono font-bold text-slate-700">{p.medicalRecordNumber}</td>
                                  <td className="px-3 py-2 font-bold text-slate-800">{p.patientName} ({p.patientGender || '-'})</td>
                                  <td className="px-3 py-2 font-medium text-slate-600">{p.wardName}</td>
                                  <td className="px-3 py-2 text-slate-600">{p.dietType}</td>
                                  <td className="px-3 py-2 text-center font-mono">{p.pagiPercent !== null ? `${p.pagiPercent.toFixed(1)}%` : '-'}</td>
                                  <td className="px-3 py-2 text-center font-mono">{p.siangPercent !== null ? `${p.siangPercent.toFixed(1)}%` : '-'}</td>
                                  <td className="px-3 py-2 text-center font-mono">{p.malamPercent !== null ? `${p.malamPercent.toFixed(1)}%` : '-'}</td>
                                  <td className="px-3 py-2 text-center font-mono font-black text-emerald-700">{p.wastePercentage.toFixed(1)}%</td>
                                  <td className="px-3 py-2 text-center font-bold">
                                    <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${p.wastePercentage <= 20 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                                      {p.wastePercentage <= 20 ? 'Efisien' : 'Sisa Tinggi'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                              {patientRecaps.length === 0 && (
                                <tr>
                                  <td colSpan={10} className="p-6 text-center text-slate-400 italic">
                                    Tidak ada data rekapitulasi pasien untuk periode bulan ini.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                            {patientRecaps.length > 0 && (
                              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-800">
                                <tr>
                                  <td colSpan={8} className="px-3 py-2.5 text-center leading-tight">
                                    <span className="border-b border-slate-700 pb-0.5 inline-block">Kumulatif Sisa Makanan x 100 %</span>
                                    <br />
                                    <span>Jumlah Sampel</span>
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-mono font-black text-emerald-800 bg-slate-200/60">
                                    {overallWastePercentage.toFixed(2).replace('.', ',')}%
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${overallWastePercentage <= 20 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                                      {overallWastePercentage <= 20 ? 'Terpenuhi (≤20%)' : 'Tidak Terpenuhi (>20%)'}
                                    </span>
                                  </td>
                                </tr>
                              </tfoot>
                            )}
                          </table>
                        </div>
                      </div>

                      {/* Footer Stamp / Signatures */}
                      <div className="pt-8 border-t border-slate-200 flex items-end justify-between text-xs text-slate-600">
                        <div>
                          <p className="font-bold text-slate-800">Sistem Manajemen Nutrisi RSUD (Nutriwaste)</p>
                          <p className="text-[11px] text-slate-400">Dokumen sah hasil olah data otomatis sistem digital gizi</p>
                        </div>
                        <div className="text-center space-y-12">
                          <p className="font-semibold text-slate-700">Penanggung Jawab / Ahli Gizi,</p>
                          <div className="border-b border-slate-800 w-48 mx-auto"></div>
                          <p className="font-bold text-slate-900">{profile?.name || user?.displayName || 'Petugas Gizi RSUD'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 md:p-5 bg-slate-900 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 text-xs text-slate-400 truncate max-w-sm">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="truncate">Status File: Ready to Download & Print</span>
                </div>
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setPreviewPdfModal(prev => ({ ...prev, isOpen: false }))}
                    className="flex-1 sm:flex-none px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
                  >
                    Tutup Pratinjau
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (previewPdfModal.doc) {
                        previewPdfModal.doc.save(previewPdfModal.filename);
                      }
                      setPreviewPdfModal(prev => ({ ...prev, isOpen: false }));
                    }}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition shadow-lg shadow-emerald-950/40 cursor-pointer"
                  >
                    <Download size={16} />
                    <span>Unduh File PDF Sekarang</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* EXCEL PREVIEW MODAL */}
      <AnimatePresence>
        {previewExcelModal.isOpen && (
          <div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-6xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="p-6 bg-emerald-900 text-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-700/50 text-emerald-300 rounded-xl border border-emerald-600/50">
                    <FileSpreadsheet size={20} />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">{previewExcelModal.title}</h3>
                    <p className="text-xs text-emerald-200">Pratinjau Data Spreadsheet Excel ({previewExcelModal.rows.length} Baris Data)</p>
                  </div>
                </div>
                <button 
                  onClick={() => setPreviewExcelModal(prev => ({ ...prev, isOpen: false }))}
                  className="p-2 rounded-xl text-emerald-300 hover:text-white hover:bg-emerald-800 transition"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Modal Body - Table Preview */}
              <div className="p-6 flex-1 overflow-auto bg-slate-50 space-y-3">
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm max-h-[50vh] overflow-y-auto">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead>
                      <tr className="bg-emerald-800 text-white sticky top-0 z-10">
                        {previewExcelModal.headers.map((h, i) => (
                          <th key={i} className="px-4 py-3 font-bold border-b border-emerald-900/40">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewExcelModal.rows.slice(0, 100).map((row, rowIndex) => (
                        <tr key={rowIndex} className="hover:bg-emerald-50/50 transition">
                          {row.map((cell, cellIndex) => (
                            <td key={cellIndex} className="px-4 py-2.5 text-slate-700 font-medium border-r border-slate-100 last:border-r-0">
                              {cell !== undefined && cell !== null ? String(cell) : '-'}
                            </td>
                          ))}
                        </tr>
                      ))}
                      {previewExcelModal.rows.length === 0 && (
                        <tr>
                          <td colSpan={previewExcelModal.headers.length || 1} className="p-8 text-center text-slate-400 italic">
                            Tidak ada data untuk ditayangkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {previewExcelModal.rows.length > 100 && (
                  <p className="text-[11px] text-slate-500 italic text-right">
                    * Menampilkan 100 baris pertama dari total {previewExcelModal.rows.length} baris pada pratinjau.
                  </p>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-5 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-slate-500 font-mono">
                  File: <strong className="text-slate-800">{previewExcelModal.filename}</strong>
                </span>
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setPreviewExcelModal(prev => ({ ...prev, isOpen: false }))}
                    className="flex-1 sm:flex-none px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (previewExcelModal.wb) {
                        XLSX.writeFile(previewExcelModal.wb, previewExcelModal.filename);
                      }
                      setPreviewExcelModal(prev => ({ ...prev, isOpen: false }));
                    }}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition shadow-md shadow-emerald-950/20 cursor-pointer"
                  >
                    <Download size={16} />
                    <span>Unduh File Excel (.xlsx)</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
