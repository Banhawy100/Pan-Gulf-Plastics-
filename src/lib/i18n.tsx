import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DepartmentId,
  OrderStatus,
  PalletQcStatus,
  PermissionKey,
  ShiftCode,
} from '../types/system';

export type ThemeMode = 'light' | 'dark';
export type Language = 'ar' | 'en';

const THEME_STORAGE_KEY = 'pg_theme';
const LANG_STORAGE_KEY = 'pg_lang';

const DEPT_EN: Record<DepartmentId, string> = {
  dashboard: 'Dashboard',
  planning: 'Planning',
  warehouse: 'Warehouse',
  production: 'Production',
  quality: 'Quality',
  quarantine: 'Quarantine Area',
  recall: 'Recall & Search',
  settings: 'Settings',
};

const DEPT_AR: Record<DepartmentId, string> = {
  dashboard: 'الرئيسية',
  planning: 'التخطيط',
  warehouse: 'المخازن',
  production: 'الانتاج',
  quality: 'الجودة',
  quarantine: 'منطقة المحجوزات',
  recall: 'استدعاء',
  settings: 'الضبط',
};

const SHIFT_EN: Record<ShiftCode, string> = {
  A: 'Shift A (Morning)',
  B: 'Shift B (Evening)',
  C: 'Shift C (Night)',
};

const SHIFT_AR: Record<ShiftCode, string> = {
  A: 'الوردية A (الصباحية)',
  B: 'الوردية B (المسائية)',
  C: 'الوردية C (الليلية)',
};

const QC_EN: Record<PalletQcStatus, string> = {
  PENDING: 'Pending QC',
  APPROVED: 'Approved',
  SORT: 'Sort',
  SCRAP: 'Scrap',
  REJECTED: 'Rejected',
};

const QC_AR: Record<PalletQcStatus, string> = {
  PENDING: 'بانتظار فحص الجودة',
  APPROVED: 'موافقة',
  SORT: 'فرز',
  SCRAP: 'تكسير',
  REJECTED: 'مرفوض (إعادة للإنتاج)',
};

const ORDER_EN: Record<OrderStatus, { full: string; short: string }> = {
  PENDING_WAREHOUSE: { full: 'Pending Warehouse Approval', short: 'Pending WH' },
  WAREHOUSE_APPROVED: { full: 'Warehouse Approved — Ready', short: 'Approved' },
  WAREHOUSE_REJECTED: { full: 'Rejected by Warehouse', short: 'Rejected' },
  IN_PRODUCTION: { full: 'In Production', short: 'In Production' },
};

const ORDER_AR: Record<OrderStatus, { full: string; short: string }> = {
  PENDING_WAREHOUSE: { full: 'بانتظار موافقة المخازن', short: 'انتظار المخازن' },
  WAREHOUSE_APPROVED: { full: 'معتمد من المخازن — جاهز للإنتاج', short: 'معتمد' },
  WAREHOUSE_REJECTED: { full: 'مرفوض من المخازن', short: 'مرفوض' },
  IN_PRODUCTION: { full: 'قيد التشغيل وإصدار الكروت', short: 'قيد الإنتاج' },
};

const PERM_EN: Record<PermissionKey, string> = {
  create_order: 'Create production order',
  approve_warehouse: 'Approve / reject orders',
  receive_pallets: 'Receive approved pallets',
  issue_card: 'Issue product card',
  move_quarantine: 'Move quarantine pallets',
  qc_inspect: 'QC inspect & approve',
  print_card: 'Print product card',
  manage_settings: 'Manage settings & backup',
};

const PERM_AR: Record<PermissionKey, string> = {
  create_order: 'إصدار طلب تشغيل منتج',
  approve_warehouse: 'موافقة / رفض أوامر الشغل',
  receive_pallets: 'استلام البالتات المقبولة',
  issue_card: 'إصدار كارت تعريف المنتج',
  move_quarantine: 'نقل المحجوزات (فرز / تكسير)',
  qc_inspect: 'فحص واعتماد الجودة',
  print_card: 'طباعة كارت المنتج',
  manage_settings: 'إدارة الضبط والصلاحيات والنسخ الاحتياطي',
};

interface PreferencesContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  lang: Language;
  isAr: boolean;
  dir: 'rtl' | 'ltr';
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (ar: string, en: string) => string;
  deptLabel: (dept: DepartmentId) => string;
  shiftLabel: (shift: ShiftCode) => string;
  qcStatusLabel: (status: PalletQcStatus) => string;
  orderStatusLabel: (status: OrderStatus, short?: boolean) => string;
  permLabel: (perm: PermissionKey) => string;
  formatDateTime: (iso?: string) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

function readInitialLang(): Language {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'ar';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [lang, setLangState] = useState<Language>(readInitialLang);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'en' : 'ar');
  }, [lang, setLang]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title =
      lang === 'ar'
        ? 'Pan Gulf Plastics — نظام إصدار كروت تعريف المنتج'
        : 'Pan Gulf Plastics — Product Identification Card System';
  }, [lang]);

  const value = useMemo<PreferencesContextValue>(() => {
    const isAr = lang === 'ar';
    return {
      theme,
      setTheme,
      toggleTheme,
      lang,
      isAr,
      dir: isAr ? 'rtl' : 'ltr',
      setLang,
      toggleLang,
      t: (ar, en) => (isAr ? ar : en),
      deptLabel: (dept) => (isAr ? DEPT_AR[dept] : DEPT_EN[dept]),
      shiftLabel: (shift) => (isAr ? SHIFT_AR[shift] : SHIFT_EN[shift]),
      qcStatusLabel: (status) => (isAr ? QC_AR[status] : QC_EN[status]),
      orderStatusLabel: (status, short = false) =>
        isAr
          ? short
            ? ORDER_AR[status].short
            : ORDER_AR[status].full
          : short
            ? ORDER_EN[status].short
            : ORDER_EN[status].full,
      permLabel: (perm) => (isAr ? PERM_AR[perm] : PERM_EN[perm]),
      formatDateTime: (iso) => {
        if (!iso) return '—';
        try {
          return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-GB', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(iso));
        } catch {
          return iso;
        }
      },
    };
  }, [theme, setTheme, toggleTheme, lang, setLang, toggleLang]);

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
