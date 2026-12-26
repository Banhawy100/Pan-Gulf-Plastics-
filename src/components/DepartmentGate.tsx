import { FormEvent, useState } from 'react';
import { Lock, KeyRound, AlertCircle } from 'lucide-react';
import {
  ActiveSession,
  DepartmentAuth,
  ProtectedDepartment,
} from '../types/system';
import { hashPassword } from '../lib/crypto';
import { usePreferences } from '../lib/i18n';

interface DepartmentGateProps {
  department: ProtectedDepartment;
  authConfig?: DepartmentAuth;
  onUnlock: (session: ActiveSession) => void;
}

export function DepartmentGate({
  department,
  authConfig,
  onUnlock,
}: DepartmentGateProps) {
  const { t, isAr, deptLabel } = usePreferences();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const defaultSlots =
    authConfig?.slots.filter((s) => s.active && s.isDefault) ?? [];
  const hasDefaultPasswords = defaultSlots.length > 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!authConfig) return;
    if (!password.trim()) {
      setError(
        t(
          'يرجى إدخال كلمة المرور الخاصة بالقسم.',
          'Please enter the department password.'
        )
      );
      return;
    }

    setChecking(true);
    setError('');
    try {
      const candidateHash = await hashPassword(password);
      const matchedSlot = authConfig.slots.find(
        (slot) => slot.active && slot.passwordHash === candidateHash
      );

      if (!matchedSlot) {
        setError(
          t(
            'كلمة المرور غير صحيحة أو الحساب غير مفعل لهذا القسم.',
            'Invalid password or account is disabled for this department.'
          )
        );
        return;
      }

      onUnlock({
        department,
        slotNumber: matchedSlot.slotNumber,
        label: matchedSlot.label,
        permissions: matchedSlot.permissions,
        unlockedAt: new Date().toISOString(),
      });
      setPassword('');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#9B2226]">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {t(
              `الدخول إلى قسم ${deptLabel(department)}`,
              `Sign in to ${deptLabel(department)}`
            )}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            {t(
              'هذا القسم محمي بصلاحيات الدخول. أدخل كلمة المرور الخاصة بحسابك في هذا القسم للمتابعة.',
              'This department is protected. Enter your account password to continue.'
            )}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor={`pwd-${department}`}
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              {t('كلمة المرور', 'Password')}
            </label>
            <div className="relative">
              <KeyRound
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ${
                  isAr ? 'right-3' : 'left-3'
                }`}
              />
              <input
                id={`pwd-${department}`}
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
                placeholder={t('أدخل كلمة المرور...', 'Enter password...')}
                className={`w-full rounded-lg border bg-white py-2.5 text-sm text-slate-900 outline-none transition-colors ${
                  isAr ? 'pl-4 pr-10' : 'pl-10 pr-4'
                } ${
                  error
                    ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-100'
                    : 'border-slate-300 focus:border-[#9B2226] focus:ring-2 focus:ring-[#9B2226]/15'
                }`}
              />
            </div>
            {error && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={checking}
            className="w-full rounded-lg bg-[#9B2226] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
          >
            {checking
              ? t('جارٍ التحقق...', 'Verifying...')
              : t(
                  `دخول إلى ${deptLabel(department)}`,
                  `Open ${deptLabel(department)}`
                )}
          </button>
        </form>

        {hasDefaultPasswords && (
          <div className="mt-5 border-t border-slate-100 pt-4 text-center text-xs leading-relaxed text-slate-500">
            {t('كلمات المرور الافتراضية للإعداد الأولي:', 'Default initial passwords:')}{' '}
            <span className="font-mono font-semibold text-slate-800">1111</span>{' '}
            ({t('مستخدم 1', 'User 1')}) {t('أو', 'or')}{' '}
            <span className="font-mono font-semibold text-slate-800">2222</span>{' '}
            ({t('مستخدم 2', 'User 2')}) —{' '}
            {t(
              'يمكنك تعديلها وإضافة حتى 6 مستخدمين لكل قسم من سجل المستخدمين بالضبط.',
              'you can change them and add up to 6 users per department in Settings.'
            )}
          </div>
        )}
      </div>
    </div>
  );
}
