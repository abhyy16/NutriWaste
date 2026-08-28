export const DEFAULT_DIET_OPTIONS: string[] = [
  'Diet Biasa (Nasi)',
  'Diet Lunak (Bubur / Tim)',
  'RG (Rendah Garam)',
  'DM (Diabetes Melitus)',
  'RP (Rendah Protein)',
  'DJ (Diet Jantung)',
  'DH (Diet Hati)',
  'DL (Diet Lambung)',
  'TKTP (Tinggi Kalori Tinggi Protein)',
  'Rendah Lemak / Kolesterol',
  'Rendah Purin / Asam Urat',
];

const LOCAL_STORAGE_CUSTOM_DIETS_KEY = 'nutriwaste_custom_diet_options';

/**
 * Mendapatkan daftar jenis diet kustom yang disimpan di localStorage
 */
export function getSavedCustomDiets(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_CUSTOM_DIETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(d => typeof d === 'string' && d.trim() !== '');
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Menyimpan jenis diet baru ke localStorage agar langsung menjadi opsi berikutnya
 */
export function saveCustomDiet(diet: string): string[] {
  if (!diet || typeof diet !== 'string') return getSavedCustomDiets();
  const trimmed = diet.trim();
  if (!trimmed || trimmed.toLowerCase() === 'lainnya') return getSavedCustomDiets();

  const existing = getSavedCustomDiets();
  // Check if already in defaults or custom list (case-insensitive)
  const isDefault = DEFAULT_DIET_OPTIONS.some(d => d.toLowerCase() === trimmed.toLowerCase());
  const isCustom = existing.some(d => d.toLowerCase() === trimmed.toLowerCase());

  if (!isDefault && !isCustom) {
    const updated = [...existing, trimmed];
    try {
      localStorage.setItem(LOCAL_STORAGE_CUSTOM_DIETS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to save custom diet to localStorage:', e);
    }
    return updated;
  }

  return existing;
}

/**
 * Menggabungkan opsi default, custom dari localStorage, dan diet yang ada pada transaksi
 * serta menghapus opsi usang seperti Diet Cair dan Diet Saring
 */
export function getAllDietOptions(transactionDiets: string[] = []): string[] {
  const customSaved = getSavedCustomDiets();
  const txDietsCleaned = transactionDiets
    .filter(d => Boolean(d && typeof d === 'string' && d.trim() !== '' && d.trim() !== '-'))
    .map(d => d.trim());

  const combined = Array.from(new Set([
    ...DEFAULT_DIET_OPTIONS,
    ...customSaved,
    ...txDietsCleaned
  ]));

  // Hapus opsi terlarang/usang seperti Diet Saring dan Diet Cair
  const filtered = combined.filter(d => {
    const lower = d.toLowerCase();
    return !lower.includes('cair') && !lower.includes('saring');
  });

  return filtered;
}
