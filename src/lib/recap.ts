import { Transaction, COMSTOCK_VALUES } from '../types';

/**
 * Mengubah sembarang format timestamp (Firestore Timestamp, Date, Object seconds, string, number)
 * menjadi objek Date JavaScript yang valid, atau null jika gagal.
 */
export function parseTimestampToDate(timestamp: any): Date | null {
  if (!timestamp) return null;
  if (timestamp instanceof Date) return isNaN(timestamp.getTime()) ? null : timestamp;
  if (typeof timestamp.toDate === 'function') {
    try {
      const d = timestamp.toDate();
      if (d instanceof Date && !isNaN(d.getTime())) return d;
    } catch {}
  }
  if (typeof timestamp.seconds === 'number') {
    const d = new Date(timestamp.seconds * 1000);
    if (!isNaN(d.getTime())) return d;
  }
  try {
    const d = new Date(timestamp);
    if (!isNaN(d.getTime())) return d;
  } catch {}
  return null;
}

/**
 * Menghasilkan kunci identifikasi unik per pasien yang aman dan tidak tertumpuk/bertabrakan
 * bahkan jika Nomor Rekam Medis (No. RM) tidak diisi atau bernilai '-'.
 */
export function getPatientKey(t: {
  medicalRecordNumber?: string | null;
  patientName?: string | null;
  wardId?: string | null;
  wardName?: string | null;
  roomNumber?: string | null;
}): string {
  const mr = (t.medicalRecordNumber || '').trim();
  const name = (t.patientName || 'unnamed').trim().toLowerCase();
  
  // Jika memiliki No RM yang valid (bukan '-' atau kosong atau 'null')
  if (mr && mr !== '-' && mr.toLowerCase() !== 'null' && mr.toLowerCase() !== 'undefined') {
    return `rm:${mr.toLowerCase()}`;
  }
  
  // Jika No RM kosong/'-', kelompokkan berdasarkan Nama Pasien + Ruangan agar tidak tertumpuk menjadi 1 pasien
  const ward = (t.wardName || t.wardId || '').trim().toLowerCase();
  const room = (t.roomNumber && t.roomNumber !== '-' ? t.roomNumber.trim().toLowerCase() : '');
  return `name:${name}_w:${ward}_r:${room}`;
}

/**
 * Mengubah skala Comstock (0-5) ke persentase estimasi visual porsi piring:
 * Skala 0: 0% (Habis Total)
 * Skala 1: 25% (Sisa 1/4)
 * Skala 2: 50% (Sisa 1/2)
 * Skala 3: 75% (Sisa 3/4)
 * Skala 4: 95% (Hampir Utuh)
 * Skala 5: 100% (Utuh)
 */
export function getComstockPercentage(scale: number): number {
  switch (scale) {
    case 0: return 0;
    case 1: return 25;
    case 2: return 50;
    case 3: return 75;
    case 4: return 95;
    case 5: return 100;
    default: return Math.min(Math.max((scale / 5) * 100, 0), 100);
  }
}

/**
 * Menghitung persentase sisa makanan satu transaksi berdasarkan Rumus Skor Comstock:
 * Persentase = (Skor Comstock / 5) × 100%
 * Sehingga rata-rata dari N komponen menu selalu identik dengan (Σ Skor Comstock / (N × 5)) × 100%.
 * Jika transaksi berbasis timbangan (tanpa comstockScale), menggunakan (Berat Sisa / Berat Standar) × 100%.
 */
export function getTransactionWastePercentage(t: Transaction): number {
  if (t.comstockScale !== undefined && t.comstockScale !== null) {
    return Math.min(Math.max((Number(t.comstockScale) / 5) * 100, 0), 100);
  }
  const totalWeight = (t.wasteWeight || 0) + (t.consumptionWeight || 0);
  if (totalWeight > 0) {
    return ((t.wasteWeight || 0) / totalWeight) * 100;
  }
  return 0;
}

/**
 * Menghitung persentase sisa makanan sekumpulan transaksi menggunakan Rumus Skor Comstock:
 * Rumus: (Total Skor Comstock ÷ [Jumlah Komponen × 5]) × 100%
 */
export function calculateComstockOrWeightPercentage(items: Transaction[]): number {
  if (!items || items.length === 0) return 0;

  let comstockScoreSum = 0;
  let comstockCount = 0;
  let weightPctSum = 0;
  let weightCount = 0;

  items.forEach(t => {
    if (t.comstockScale !== undefined && t.comstockScale !== null) {
      comstockScoreSum += Number(t.comstockScale);
      comstockCount += 1;
    } else {
      const totalWeight = (t.wasteWeight || 0) + (t.consumptionWeight || 0);
      const pct = totalWeight > 0 ? ((t.wasteWeight || 0) / totalWeight) * 100 : 0;
      weightPctSum += pct;
      weightCount += 1;
    }
  });

  if (comstockCount > 0 && weightCount === 0) {
    return (comstockScoreSum / (comstockCount * 5)) * 100;
  }
  if (weightCount > 0 && comstockCount === 0) {
    return weightPctSum / weightCount;
  }

  const totalItems = comstockCount + weightCount;
  if (totalItems === 0) return 0;
  return (((comstockScoreSum / 5) * 100) + weightPctSum) / totalItems;
}

/**
 * Menentukan Hari Siklus Menu (1-10) untuk sebuah transaksi:
 * 1. Prioritas 1: t.cycleDay yang tersimpan langsung pada dokumen transaksi.
 * 2. Prioritas 2: cycleDay dari menu yang berelasi (t.menuId).
 * 3. Prioritas 3: Pemetaan kalender siklus 10 hari rumah sakit berdasarkan tanggal transaksi (tgl 1-10=H1-H10, 11-20=H1-H10, 21-30=H1-H10, 31=H1).
 */
export function getTransactionCycleDay(t: Transaction, menus?: any[]): number {
  if (t.cycleDay && typeof t.cycleDay === 'number' && t.cycleDay >= 1 && t.cycleDay <= 10) {
    return t.cycleDay;
  }
  if (t.cycleDay && typeof t.cycleDay === 'string') {
    const parsed = parseInt(t.cycleDay, 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 10) return parsed;
  }
  if (t.menuId && menus && menus.length > 0) {
    const matchedMenu = menus.find(m => m.id === t.menuId);
    if (matchedMenu && matchedMenu.cycleDay) {
      return Number(matchedMenu.cycleDay);
    }
  }
  if (t.timestamp) {
    try {
      const d = parseTimestampToDate(t.timestamp);
      if (d) {
        const dayOfMonth = d.getDate();
        if (dayOfMonth === 31) return 1;
        return ((dayOfMonth - 1) % 10) + 1;
      }
    } catch (e) {
      return 1;
    }
  }
  return 1;
}

export interface PatientAssessmentDetail {
  id: string;
  mealTime: string;
  foodType: string;
  percentage: number;
  comstockScale?: number | null;
  wasteWeight: number;
  servedWeight: number;
  dateStr: string;
  reason?: string | null;
}

export interface PatientWasteBreakdown {
  patientKey: string;
  patientName: string;
  medicalRecordNumber: string;
  avgWastePercentage: number;
  txCount: number;
  assessments: PatientAssessmentDetail[];
}

export interface PatientRecapItem {
  patientKey: string;
  medicalRecordNumber: string;
  patientName: string;
  patientGender: string;
  patientAge: number;
  wardName: string;
  roomNumber: string;
  dietType: string;
  totalAssessments: number;
  totalComstockScore: number;
  totalComstockMax: number;
  totalWasteWeight: number;
  totalServedWeight: number;
  wastePercentage: number;
  pagiPercent: number | null;
  siangPercent: number | null;
  malamPercent: number | null;
  sampleTx?: Transaction;
}

/**
 * Logika & Rumus Perhitungan Rekapitulasi Sisa Makanan Pasien:
 * 1. Setiap pasien dihitung rata-rata sisa makanannya (%).
 * 2. Total Kumulatif Sisa Makanan Pasien = Jumlah persentase sisa makanan seluruh pasien.
 * 3. Rekapitulasi Kumulatif (%) = (Total Kumulatif Sisa Makanan Pasien / Jumlah Pasien)
 * 4. Validasi jika Jumlah Pasien = 0 maka mengembalikan 0% (mencegah divide by zero).
 */
export function calculateCumulativeWasteFromRecaps(patientRecaps: { wastePercentage: number }[]): {
  overallWastePercentage: number;
  totalCumulativeWaste: number;
  totalPatients: number;
} {
  const totalPatients = patientRecaps.length;

  if (!patientRecaps || totalPatients === 0) {
    return {
      overallWastePercentage: 0,
      totalCumulativeWaste: 0,
      totalPatients: 0
    };
  }

  const totalCumulativeWaste = patientRecaps.reduce((acc, curr) => acc + (curr.wastePercentage || 0), 0);
  const overallWastePercentage = totalCumulativeWaste / totalPatients;

  return {
    overallWastePercentage,
    totalCumulativeWaste,
    totalPatients
  };
}

/**
 * Menghitung rekapitulasi kumulatif (%) langsung dari array transaksi.
 * Otomatis mengelompokkan per pasien terlebih dahulu lalu menghitung rata-rata kumulatifnya.
 */
export function calculateCumulativeWasteFromTransactions(txs: Transaction[]): {
  overallWastePercentage: number;
  totalCumulativeWaste: number;
  totalPatients: number;
  patientBreakdown: PatientWasteBreakdown[];
} {
  if (!txs || txs.length === 0) {
    return {
      overallWastePercentage: 0,
      totalCumulativeWaste: 0,
      totalPatients: 0,
      patientBreakdown: []
    };
  }

  const patientMap = new Map<string, {
    patientKey: string;
    patientName: string;
    medicalRecordNumber: string;
    totalWaste: number;
    totalServed: number;
    items: Transaction[];
    assessments: PatientAssessmentDetail[];
  }>();

  txs.forEach(t => {
    const key = getPatientKey(t);
    const existing = patientMap.get(key);
    const pct = getTransactionWastePercentage(t);
    const stdW = (t.wasteWeight + t.consumptionWeight) || 400;

    let dateStr = '-';
    const d = parseTimestampToDate(t.timestamp);
    if (d) {
      try {
        dateStr = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      } catch (e) {
        dateStr = '-';
      }
    }

    const assessmentItem: PatientAssessmentDetail = {
      id: t.id,
      mealTime: t.mealTime || 'makan_siang',
      foodType: t.foodType || 'Makanan Pokok',
      percentage: pct,
      comstockScale: t.comstockScale,
      wasteWeight: t.wasteWeight || 0,
      servedWeight: stdW,
      dateStr,
      reason: t.reason || null
    };

    if (!existing) {
      patientMap.set(key, {
        patientKey: key,
        patientName: t.patientName || 'Pasien Tanpa Nama',
        medicalRecordNumber: t.medicalRecordNumber || '-',
        totalWaste: t.wasteWeight || 0,
        totalServed: stdW,
        items: [t],
        assessments: [assessmentItem]
      });
    } else {
      existing.totalWaste += (t.wasteWeight || 0);
      existing.totalServed += stdW;
      existing.items.push(t);
      existing.assessments.push(assessmentItem);
    }
  });

  const patientBreakdown: PatientWasteBreakdown[] = Array.from(patientMap.values()).map(p => ({
    patientKey: p.patientKey,
    patientName: p.patientName,
    medicalRecordNumber: p.medicalRecordNumber,
    avgWastePercentage: calculateComstockOrWeightPercentage(p.items),
    txCount: p.items.length,
    assessments: p.assessments
  }));

  const totalPatients = patientBreakdown.length;

  if (totalPatients === 0) {
    return {
      overallWastePercentage: 0,
      totalCumulativeWaste: 0,
      totalPatients: 0,
      patientBreakdown: []
    };
  }

  const totalCumulativeWaste = patientBreakdown.reduce((acc, p) => acc + p.avgWastePercentage, 0);
  const overallWastePercentage = totalCumulativeWaste / totalPatients;

  return {
    overallWastePercentage,
    totalCumulativeWaste,
    totalPatients,
    patientBreakdown
  };
}

export interface GroupedPatient {
  key: string;
  patientName: string;
  medicalRecordNumber: string;
  patientGender: string;
  patientAge: number;
  wardId: string;
  wardName: string;
  roomNumber: string;
  dietType: string;
  latestTimestamp: Date | null;
  avgWastePercentage: number;
  isHighWaste: boolean;
  items: Transaction[];
}

export function groupTransactionsByPatient(txs: Transaction[]): GroupedPatient[] {
  if (!txs || txs.length === 0) return [];

  const map = new Map<string, {
    key: string;
    patientName: string;
    medicalRecordNumber: string;
    patientGender: string;
    patientAge: number;
    wardId: string;
    wardName: string;
    roomNumber: string;
    dietType: string;
    latestTimestamp: Date | null;
    items: Transaction[];
  }>();

  txs.forEach(t => {
    const rawKey = getPatientKey(t);
    const existing = map.get(rawKey);
    const tDate = parseTimestampToDate(t.timestamp);

    if (!existing) {
      map.set(rawKey, {
        key: rawKey,
        patientName: t.patientName || 'Pasien',
        medicalRecordNumber: t.medicalRecordNumber || '-',
        patientGender: t.patientGender || '-',
        patientAge: t.patientAge || 0,
        wardId: t.wardId || 'w1',
        wardName: t.wardName || 'Rawat Inap',
        roomNumber: t.roomNumber || '-',
        dietType: t.dietType || 'Biasa',
        latestTimestamp: tDate,
        items: [t]
      });
    } else {
      existing.items.push(t);
      if (tDate && (!existing.latestTimestamp || tDate > existing.latestTimestamp)) {
        existing.latestTimestamp = tDate;
      }
      if ((!existing.roomNumber || existing.roomNumber === '-') && t.roomNumber) {
        existing.roomNumber = t.roomNumber;
      }
    }
  });

  return Array.from(map.values()).map(g => {
    const avgWastePercentage = calculateComstockOrWeightPercentage(g.items);
    const isHighWaste = avgWastePercentage > 20;

    return {
      ...g,
      avgWastePercentage,
      isHighWaste
    };
  });
}
