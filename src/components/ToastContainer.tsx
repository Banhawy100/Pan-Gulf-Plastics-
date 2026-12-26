import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { ToastMessage } from '../types/system';
import { usePreferences } from '../lib/i18n';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  const { isAr, t } = usePreferences();
  if (toasts.length === 0) return null;

  return (
    <div
      className={`fixed bottom-5 z-50 flex w-full max-w-md flex-col gap-2.5 px-4 sm:px-0 ${
        isAr ? 'left-5' : 'right-5'
      }`}
      aria-live="assertive"
    >
      {toasts.map((toast) => {
        const style =
          toast.type === 'error'
            ? 'border-red-300 bg-red-50 text-red-950 dark:border-red-500/40 dark:bg-[#2a1215] dark:text-red-100'
            : toast.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-[#0d241c] dark:text-emerald-100'
              : toast.type === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-[#291d0b] dark:text-amber-100'
                : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100';

        const iconColor =
          toast.type === 'error'
            ? 'text-red-700 dark:text-red-400'
            : toast.type === 'success'
              ? 'text-emerald-700 dark:text-emerald-400'
              : toast.type === 'warning'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-600 dark:text-slate-400';

        const Icon =
          toast.type === 'error'
            ? AlertCircle
            : toast.type === 'success'
              ? CheckCircle2
              : toast.type === 'warning'
                ? TriangleAlert
                : Info;

        return (
          <div
            key={toast.id}
            className={`animate-surface-enter flex items-start gap-3 rounded-lg border p-4 shadow-lg ${style}`}
            role={toast.type === 'error' ? 'alert' : 'status'}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold leading-snug">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-1 text-xs leading-relaxed opacity-90">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="shrink-0 rounded p-1 opacity-70 transition-opacity hover:opacity-100 cursor-pointer"
              aria-label={t('إغلاق الإشعار', 'Dismiss notification')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
