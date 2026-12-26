import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  KeyRound,
  Plus,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  DepartmentAuth,
  MAX_USERS_PER_DEPARTMENT,
  PermissionKey,
  ProtectedDepartment,
} from '../../types/system';
import { hashPassword } from '../../lib/crypto';
import { usePreferences } from '../../lib/i18n';
import {
  clearAllDatabaseData,
  createBackupBlob,
  DatabaseSnapshot,
  DEFAULT_DEPT_PERMISSIONS,
  getBackupFilename,
  getStorageCapacityInfo,
  requestPersistentStorage,
  StorageCapacityInfo,
  THREE_YEAR_TARGET_PALLETS,
  verifyAndRestoreBackup,
  YEARLY_TARGET_PALLETS,
} from '../../lib/db';
import { ConfirmDialog } from '../ConfirmDialog';

interface SettingsViewProps {
  snapshot: DatabaseSnapshot;
  onUpdateAuth: (updated: DepartmentAuth) => Promise<void>;
  onDatabaseRestored: (restored: DatabaseSnapshot) => void;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    description?: string
  ) => void;
}

const PROTECTED_DEPTS: ProtectedDepartment[] = [
  'planning',
  'warehouse',
  'production',
  'quality',
  'settings',
];

const ALL_PERMISSIONS: PermissionKey[] = [
  'create_order',
  'approve_warehouse',
  'receive_pallets',
  'issue_card',
  'move_quarantine',
  'qc_inspect',
  'print_card',
  'manage_settings',
];

export function SettingsView({
  snapshot,
  onUpdateAuth,
  onDatabaseRestored,
  onNotify,
}: SettingsViewProps) {
  const { t, deptLabel, permLabel, formatDateTime } = usePreferences();
  const [activeTab, setActiveTab] = useState<'users' | 'backup'>('users');

  // Users registry & per-department state (up to 6 users per department)
  const [selectedDept, setSelectedDept] =
    useState<ProtectedDepartment>('planning');
  const [slotPasswords, setSlotPasswords] = useState<Record<string, string>>({});
  const [slotLabels, setSlotLabels] = useState<Record<string, string>>({});
  const [savingSlot, setSavingSlot] = useState<string | null>(null);

  // New user creation form
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserPermissions, setNewUserPermissions] = useState<PermissionKey[]>(
    DEFAULT_DEPT_PERMISSIONS.planning
  );
  const [addingUser, setAddingUser] = useState(false);

  // Confirm user deletion
  const [pendingDeleteSlot, setPendingDeleteSlot] = useState<{
    department: ProtectedDepartment;
    slotNumber: number;
    label: string;
  } | null>(null);

  // Backup / Restore & Storage Capacity
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestoreJson, setPendingRestoreJson] = useState<string | null>(
    null
  );
  const [pendingRestoreFile, setPendingRestoreFile] = useState<string>('');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearingDb, setClearingDb] = useState(false);
  const [storageInfo, setStorageInfo] = useState<StorageCapacityInfo | null>(
    null
  );

  const loadStorageInfo = async () => {
    const info = await getStorageCapacityInfo();
    setStorageInfo(info);
  };

  useEffect(() => {
    loadStorageInfo();
  }, [snapshot.cards.length, snapshot.orders.length]);

  const deptAuth = snapshot.auth.find((a) => a.department === selectedDept);
  const deptSlots = deptAuth?.slots || [];
  const canAddMoreUsers = deptSlots.length < MAX_USERS_PER_DEPARTMENT;

  const allRegisteredUsers = snapshot.auth.flatMap((entry) =>
    entry.slots.map((slot) => ({
      department: entry.department,
      slot,
    }))
  );

  const handleSelectDept = (dept: ProtectedDepartment) => {
    setSelectedDept(dept);
    setNewUserPermissions([...DEFAULT_DEPT_PERMISSIONS[dept]]);
    setShowAddUser(false);
    setNewUserName('');
    setNewUserPassword('');
  };

  const handleSaveSlot = async (slotNumber: number) => {
    if (!deptAuth) return;
    const key = `${selectedDept}-${slotNumber}`;
    const existingSlot = deptAuth.slots.find((s) => s.slotNumber === slotNumber);
    if (!existingSlot) return;

    const newLabel = (slotLabels[key] ?? existingSlot.label).trim();
    const rawNewPwd = (slotPasswords[key] ?? '').trim();

    if (!newLabel) {
      onNotify(
        'warning',
        t('الاسم مطلوب', 'Name required'),
        t('أدخل اسم المستخدم قبل الحفظ.', 'Enter the user name before saving.')
      );
      return;
    }

    if (rawNewPwd && rawNewPwd.length < 4) {
      onNotify(
        'warning',
        t('كلمة مرور قصيرة', 'Password too short'),
        t(
          'يجب أن تتكون كلمة المرور من 4 أحرف أو أرقام على الأقل.',
          'Password must be at least 4 characters long.'
        )
      );
      return;
    }

    setSavingSlot(key);
    try {
      const nextHash = rawNewPwd
        ? await hashPassword(rawNewPwd)
        : existingSlot.passwordHash;
      const updatedSlots = deptAuth.slots.map((slot) =>
        slot.slotNumber === slotNumber
          ? {
              ...slot,
              label: newLabel,
              passwordHash: nextHash,
              isDefault: rawNewPwd ? false : slot.isDefault,
              updatedAt: new Date().toISOString(),
            }
          : slot
      );

      await onUpdateAuth({ ...deptAuth, slots: updatedSlots });
      setSlotPasswords((prev) => ({ ...prev, [key]: '' }));
      onNotify(
        'success',
        t(
          `تم تحديث بيانات المستخدم (${newLabel})`,
          `Updated user (${newLabel})`
        ),
        t(
          `قسم ${deptLabel(selectedDept)} — تم حفظ الاسم وكلمة المرور والصلاحيات بأمان.`,
          `${deptLabel(selectedDept)} — name, password & permissions saved.`
        )
      );
    } finally {
      setSavingSlot(null);
    }
  };

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!deptAuth) return;

    if (deptAuth.slots.length >= MAX_USERS_PER_DEPARTMENT) {
      onNotify(
        'error',
        t('تم الوصول للحد الأقصى', 'Maximum users reached'),
        t(
          `لا يمكن إضافة أكثر من ${MAX_USERS_PER_DEPARTMENT} مستخدمين لقسم ${deptLabel(selectedDept)}.`,
          `Cannot add more than ${MAX_USERS_PER_DEPARTMENT} users to ${deptLabel(selectedDept)}.`
        )
      );
      return;
    }

    const name = newUserName.trim();
    const pwd = newUserPassword.trim();

    if (!name) {
      onNotify(
        'warning',
        t('اسم المستخدم مطلوب', 'User name required'),
        t('أدخل اسم المستخدم الجديد.', 'Enter the new user name.')
      );
      return;
    }
    if (pwd.length < 4) {
      onNotify(
        'warning',
        t('كلمة المرور قصيرة', 'Password too short'),
        t(
          'أدخل كلمة مرور مكونة من 4 أحرف أو أرقام على الأقل.',
          'Enter a password of at least 4 characters.'
        )
      );
      return;
    }

    setAddingUser(true);
    try {
      const usedNumbers = new Set(deptAuth.slots.map((s) => s.slotNumber));
      let nextSlotNumber = 1;
      while (usedNumbers.has(nextSlotNumber)) nextSlotNumber++;

      const newHash = await hashPassword(pwd);
      const updatedSlots = [
        ...deptAuth.slots,
        {
          slotNumber: nextSlotNumber,
          label: name,
          passwordHash: newHash,
          isDefault: false,
          active: true,
          permissions: [...newUserPermissions],
          updatedAt: new Date().toISOString(),
        },
      ];

      await onUpdateAuth({ ...deptAuth, slots: updatedSlots });
      setNewUserName('');
      setNewUserPassword('');
      setShowAddUser(false);
      onNotify(
        'success',
        t(`تمت إضافة المستخدم (${name})`, `Added user (${name})`),
        t(
          `قسم ${deptLabel(selectedDept)} — إجمالي المستخدمين الآن ${updatedSlots.length} من ${MAX_USERS_PER_DEPARTMENT}.`,
          `${deptLabel(selectedDept)} — ${updatedSlots.length} of ${MAX_USERS_PER_DEPARTMENT} users.`
        )
      );
    } finally {
      setAddingUser(false);
    }
  };

  const handleToggleSlotActive = async (slotNumber: number) => {
    if (!deptAuth) return;
    const target = deptAuth.slots.find((s) => s.slotNumber === slotNumber);
    if (!target) return;
    const activeCount = deptAuth.slots.filter((s) => s.active).length;
    if (target.active && activeCount <= 1) {
      onNotify(
        'error',
        t(
          'لا يمكن تعطيل آخر مستخدم مفعّل',
          'Cannot disable the last active user'
        ),
        t(
          'يجب إبقاء مستخدم واحد مفعّل على الأقل لكل قسم.',
          'At least one active user must remain in each department.'
        )
      );
      return;
    }
    const updatedSlots = deptAuth.slots.map((slot) =>
      slot.slotNumber === slotNumber
        ? { ...slot, active: !slot.active, updatedAt: new Date().toISOString() }
        : slot
    );
    await onUpdateAuth({ ...deptAuth, slots: updatedSlots });
  };

  const handleTogglePermission = async (
    slotNumber: number,
    perm: PermissionKey
  ) => {
    if (!deptAuth) return;
    const updatedSlots = deptAuth.slots.map((slot) => {
      if (slot.slotNumber !== slotNumber) return slot;
      const has = slot.permissions.includes(perm);
      return {
        ...slot,
        permissions: has
          ? slot.permissions.filter((p) => p !== perm)
          : [...slot.permissions, perm],
        updatedAt: new Date().toISOString(),
      };
    });
    await onUpdateAuth({ ...deptAuth, slots: updatedSlots });
  };

  const handleRequestDeleteUser = (
    department: ProtectedDepartment,
    slotNumber: number,
    label: string
  ) => {
    const authEntry = snapshot.auth.find((a) => a.department === department);
    if (!authEntry) return;
    const activeRemaining = authEntry.slots.filter(
      (s) => s.slotNumber !== slotNumber && s.active
    ).length;
    if (authEntry.slots.length <= 1 || activeRemaining === 0) {
      onNotify(
        'error',
        t('لا يمكن حذف هذا المستخدم', 'Cannot delete this user'),
        t(
          'يجب إبقاء مستخدم واحد مفعّل على الأقل في كل قسم.',
          'At least one active user must remain in each department.'
        )
      );
      return;
    }
    setPendingDeleteSlot({ department, slotNumber, label });
  };

  const confirmDeleteUser = async () => {
    if (!pendingDeleteSlot) return;
    const authEntry = snapshot.auth.find(
      (a) => a.department === pendingDeleteSlot.department
    );
    if (!authEntry) {
      setPendingDeleteSlot(null);
      return;
    }
    const updatedSlots = authEntry.slots.filter(
      (s) => s.slotNumber !== pendingDeleteSlot.slotNumber
    );
    await onUpdateAuth({ ...authEntry, slots: updatedSlots });
    onNotify(
      'info',
      t(
        `تم حذف المستخدم (${pendingDeleteSlot.label})`,
        `Deleted user (${pendingDeleteSlot.label})`
      ),
      t(
        `من قسم ${deptLabel(pendingDeleteSlot.department)}.`,
        `From ${deptLabel(pendingDeleteSlot.department)}.`
      )
    );
    setPendingDeleteSlot(null);
  };

  const handleRequestPersistent = async () => {
    const granted = await requestPersistentStorage();
    await loadStorageInfo();
    if (granted) {
      onNotify(
        'success',
        t(
          'تم تفعيل الحفظ الدائم لقاعدة البيانات',
          'Persistent storage enabled'
        ),
        t(
          'المتصفح لن يحذف بيانات النظام تلقائياً عند انخفاض مساحة القرص.',
          'The browser will not automatically evict system data on low disk space.'
        )
      );
    } else {
      onNotify(
        'info',
        t('تم فحص سياسة التخزين', 'Storage policy checked'),
        t(
          'يدير المتصفح مساحة التخزين حالياً؛ يُنصح بالاحتفاظ بنسخة احتياطية دورية.',
          'Storage is currently browser-managed; regular backups are recommended.'
        )
      );
    }
  };

  const handleDownloadBackup = async () => {
    setCreatingBackup(true);
    try {
      const { blob, filename, ordersCount, cardsCount } =
        await createBackupBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(
        'success',
        t(
          'تم تنزيل النسخة الاحتياطية بنجاح',
          'Backup downloaded successfully'
        ),
        t(
          `الملف: ${filename} (${ordersCount} أمر · ${cardsCount} كارت).`,
          `File: ${filename} (${ordersCount} orders · ${cardsCount} cards).`
        )
      );
    } catch {
      onNotify(
        'error',
        t('فشل إنشاء النسخة الاحتياطية', 'Failed to create backup')
      );
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleBackupFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setPendingRestoreJson(text);
      setPendingRestoreFile(file.name);
    } catch {
      onNotify(
        'error',
        t('تعذر قراءة الملف المختار', 'Could not read selected file')
      );
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestoreJson) return;
    setRestoringBackup(true);
    try {
      const restored = await verifyAndRestoreBackup(pendingRestoreJson);
      onDatabaseRestored(restored);
      onNotify(
        'success',
        t(
          'تم استرجاع النسخة الاحتياطية بنجاح',
          'Backup restored successfully'
        ),
        t(
          `تم التحقق من سلامة البيانات واسترجاع ${restored.orders.length} أمر تشغيل و ${restored.cards.length} كارت منتج.`,
          `Integrity verified: restored ${restored.orders.length} orders and ${restored.cards.length} product cards.`
        )
      );
    } catch (err) {
      onNotify(
        'error',
        t('فشل استرجاع النسخة الاحتياطية', 'Backup restore failed'),
        err instanceof Error
          ? err.message
          : t('ملف النسخة الاحتياطية غير صالح.', 'Invalid backup file.')
      );
    } finally {
      setRestoringBackup(false);
      setPendingRestoreJson(null);
      setPendingRestoreFile('');
    }
  };

  const handleConfirmClearDatabase = async () => {
    setClearingDb(true);
    try {
      const freshSnapshot = await clearAllDatabaseData();
      onDatabaseRestored(freshSnapshot);
      onNotify(
        'warning',
        t(
          'تم مسح قاعدة البيانات بالكامل',
          'Database cleared completely'
        ),
        t(
          'تم حذف جميع أوامر التشغيل والكروت ومستلزمات الإنتاج وسجل الحركات، وتمت إعادة كلمات المرور الافتراضية (1111 / 2222).',
          'All orders, cards, catalog items, and logs were deleted. Default passwords were reset to (1111 / 2222).'
        )
      );
    } catch {
      onNotify(
        'error',
        t('فشل مسح قاعدة البيانات', 'Failed to clear database')
      );
    } finally {
      setClearingDb(false);
      setConfirmClearOpen(false);
    }
  };

  const currentBackupFilename = getBackupFilename();
  const usagePercentOfTarget = Math.min(
    100,
    Math.round((snapshot.cards.length / THREE_YEAR_TARGET_PALLETS) * 100)
  );

  return (
    <div className="space-y-6 animate-surface-enter">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {t('الضبط والإعدادات', 'Settings & Access Control')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t(
              `سجل المستخدمين والصلاحيات (حتى ${MAX_USERS_PER_DEPARTMENT} مستخدمين لكل قسم) وإدارة سعة قاعدة البيانات والنسخ الاحتياطي.`,
              `Manage users & permissions (up to ${MAX_USERS_PER_DEPARTMENT} per department), storage capacity, and backups.`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'users'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            {t(
              `سجل المستخدمين (${allRegisteredUsers.length})`,
              `Users Registry (${allRegisteredUsers.length})`
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'backup'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            {t(
              'قاعدة البيانات والنسخ الاحتياطي',
              'Database & Backup'
            )}
          </button>
        </div>
      </div>

      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              {PROTECTED_DEPTS.map((dept) => {
                const count =
                  snapshot.auth.find((a) => a.department === dept)?.slots
                    .length || 0;
                return (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => handleSelectDept(dept)}
                    className={`rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      selectedDept === dept
                        ? 'border-[#9B2226] bg-[#9B2226] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {deptLabel(dept)}{' '}
                    <span className="font-mono text-xs opacity-80">
                      ({count}/{MAX_USERS_PER_DEPARTMENT})
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!canAddMoreUsers}
              onClick={() => setShowAddUser((prev) => !prev)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9B2226] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#7F1B1E] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              {canAddMoreUsers
                ? t(
                    `إضافة مستخدم لقسم ${deptLabel(selectedDept)}`,
                    `Add user to ${deptLabel(selectedDept)}`
                  )
                : t(
                    `تم الوصول للحد الأقصى (${MAX_USERS_PER_DEPARTMENT}/${MAX_USERS_PER_DEPARTMENT})`,
                    `Limit reached (${MAX_USERS_PER_DEPARTMENT}/${MAX_USERS_PER_DEPARTMENT})`
                  )}
            </button>
          </div>

          {showAddUser && canAddMoreUsers && (
            <form
              onSubmit={handleAddUser}
              className="rounded-xl border border-slate-300 bg-white p-6"
            >
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  {t(
                    `تسجيل مستخدم جديد في قسم ${deptLabel(selectedDept)}`,
                    `Register New User — ${deptLabel(selectedDept)}`
                  )}
                </h2>
                <span className="font-mono text-xs text-slate-500">
                  {deptSlots.length} / {MAX_USERS_PER_DEPARTMENT}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t('اسم المستخدم *', 'Username *')}
                  </label>
                  <input
                    type="text"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder={t('مثال: أحمد علي — وردية A', 'e.g. Ahmed Ali — Shift A')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#9B2226]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {t(
                      'كلمة المرور * (4 أحرف أو أرقام على الأقل)',
                      'Password * (min 4 characters)'
                    )}
                  </label>
                  <input
                    type="password"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder={t('أدخل كلمة المرور...', 'Enter password...')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#9B2226]"
                  />
                </div>
              </div>

              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold text-slate-700">
                  {t('صلاحيات المستخدم:', 'Permissions:')}
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                  {ALL_PERMISSIONS.map((perm) => {
                    const checked = newUserPermissions.includes(perm);
                    return (
                      <label
                        key={perm}
                        className="flex items-center gap-2 rounded-md border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-xs text-slate-700 cursor-pointer hover:bg-slate-100"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewUserPermissions((prev) =>
                              checked
                                ? prev.filter((p) => p !== perm)
                                : [...prev, perm]
                            )
                          }
                          className="h-3.5 w-3.5 accent-[#9B2226]"
                        />
                        <span>{permLabel(perm)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={addingUser}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9B2226] px-5 py-2 text-sm font-semibold text-white hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {addingUser
                    ? t('جارٍ الإضافة...', 'Adding...')
                    : t('حفظ وإضافة المستخدم', 'Save User')}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {deptSlots.map((slot) => {
              const key = `${selectedDept}-${slot.slotNumber}`;
              const labelValue = slotLabels[key] ?? slot.label;
              const pwdValue = slotPasswords[key] ?? '';
              return (
                <div
                  key={key}
                  className="rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <KeyRound className="h-4 w-4 shrink-0 text-[#9B2226]" />
                      <h2 className="font-display text-base font-bold text-slate-900 truncate">
                        {t(
                          `مستخدم ${slot.slotNumber} — ${deptLabel(selectedDept)}`,
                          `User ${slot.slotNumber} — ${deptLabel(selectedDept)}`
                        )}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleSlotActive(slot.slotNumber)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                          slot.active
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-300 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {slot.active ? t('مفعّل', 'Active') : t('معطّل', 'Disabled')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleRequestDeleteUser(
                            selectedDept,
                            slot.slotNumber,
                            slot.label
                          )
                        }
                        className="rounded-md border border-slate-200 p-1.5 text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        aria-label={t(`حذف ${slot.label}`, `Delete ${slot.label}`)}
                        title={t('حذف المستخدم', 'Delete user')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        {t('اسم المستخدم', 'Username')}
                      </label>
                      <input
                        type="text"
                        value={labelValue}
                        onChange={(e) =>
                          setSlotLabels((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#9B2226]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        {t(
                          'كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)',
                          'New Password (leave blank to keep current)'
                        )}
                      </label>
                      <input
                        type="password"
                        value={pwdValue}
                        onChange={(e) =>
                          setSlotPasswords((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        placeholder={
                          slot.isDefault
                            ? t(
                                'تستخدم كلمة مرور افتراضية — يُنصح بتغييرها',
                                'Using default password — change recommended'
                              )
                            : t('أدخل كلمة مرور جديدة...', 'Enter new password...')
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#9B2226]"
                      />
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold text-slate-700">
                        {t('الصلاحيات الممنوحة:', 'Granted permissions:')}
                      </p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {ALL_PERMISSIONS.map((perm) => {
                          const checked = slot.permissions.includes(perm);
                          return (
                            <label
                              key={perm}
                              className="flex items-center gap-2 rounded-md border border-slate-100 bg-slate-50/60 px-2.5 py-1.5 text-xs text-slate-700 cursor-pointer hover:bg-slate-100"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  handleTogglePermission(slot.slotNumber, perm)
                                }
                                className="h-3.5 w-3.5 accent-[#9B2226]"
                              />
                              <span>{permLabel(perm)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                      <span className="text-[11px] text-slate-400">
                        {t('آخر تحديث:', 'Updated:')}{' '}
                        {formatDateTime(slot.updatedAt)}
                      </span>
                      <button
                        type="button"
                        disabled={savingSlot === key}
                        onClick={() => handleSaveSlot(slot.slotNumber)}
                        className="rounded-lg bg-[#9B2226] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
                      >
                        {savingSlot === key
                          ? t('جارٍ الحفظ...', 'Saving...')
                          : t('حفظ الاسم وكلمة المرور', 'Save Changes')}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                {t(
                  `سجل المستخدمين الكامل (${allRegisteredUsers.length})`,
                  `All Registered Users (${allRegisteredUsers.length})`
                )}
              </h2>
              <span className="text-xs text-slate-500">
                {t(
                  `الحد الأقصى ${MAX_USERS_PER_DEPARTMENT} مستخدمين لكل قسم · كلمات المرور مشفرة بـ SHA-256`,
                  `Max ${MAX_USERS_PER_DEPARTMENT} users/dept · SHA-256 hashed passwords`
                )}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-start text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{t('القسم', 'Department')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('رقم المستخدم', 'Slot')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('اسم المستخدم', 'Username')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('كلمة المرور', 'Password')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('الصلاحيات', 'Permissions')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('الحالة', 'Status')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('آخر تحديث', 'Updated')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t('تعديل', 'Edit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allRegisteredUsers.map(({ department, slot }) => (
                    <tr
                      key={`${department}-${slot.slotNumber}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                        {deptLabel(department)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">
                        #{slot.slotNumber}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {slot.label}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={
                            slot.isDefault
                              ? 'font-medium text-amber-700'
                              : 'font-medium text-emerald-700'
                          }
                        >
                          {slot.isDefault
                            ? t('افتراضية (يُنصح بتغييرها)', 'Default (change advised)')
                            : t('مخصصة ومشفرة', 'Custom & hashed')}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {slot.permissions.length} / {ALL_PERMISSIONS.length}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={
                            slot.active
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-slate-500'
                          }
                        >
                          {slot.active ? t('مفعّل', 'Active') : t('معطّل', 'Disabled')}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatDateTime(slot.updatedAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSelectDept(department)}
                          className="font-semibold text-[#9B2226] hover:underline cursor-pointer"
                        >
                          {t('إدارة', 'Manage')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'backup' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label={t('أوامر التشغيل', 'Production Orders')} value={snapshot.orders.length} />
            <StatTile label={t('كروت تعريف المنتج', 'Product Cards')} value={snapshot.cards.length} />
            <StatTile label={t('أصناف مستلزمات الإنتاج', 'Catalog Items')} value={snapshot.catalog.length} />
            <StatTile label={t('السعة المستهدفة (3 سنوات)', '3-Year Target Capacity')} value={THREE_YEAR_TARGET_PALLETS} />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-[#9B2226]" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {t(
                      `سعة قاعدة البيانات المحلية لـ 3 سنوات (${THREE_YEAR_TARGET_PALLETS.toLocaleString('en-US')} بالتة)`,
                      `3-Year Local Database Capacity (${THREE_YEAR_TARGET_PALLETS.toLocaleString('en-US')} pallets)`
                    )}
                  </h2>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {t(
                    `مصممة بفهارس سريعة واسترجاع على دفعات لتستوعب حتى ${YEARLY_TARGET_PALLETS.toLocaleString('en-US')} بالتة سنوياً (إجمالي ${THREE_YEAR_TARGET_PALLETS.toLocaleString('en-US')} كارت خلال 3 سنوات — بحجم تقديري حوالي ${storageInfo?.estimatedTargetMB ?? 320} MB).`,
                    `Indexed and batched to hold ${YEARLY_TARGET_PALLETS.toLocaleString('en-US')} pallets/year (${THREE_YEAR_TARGET_PALLETS.toLocaleString('en-US')} over 3 years, ~${storageInfo?.estimatedTargetMB ?? 320} MB estimated).`
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRequestPersistent}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                {storageInfo?.persisted
                  ? t('الحفظ الدائم مفعّل', 'Persistent Storage Active')
                  : t('تفعيل الحفظ الدائم', 'Enable Persistent Storage')}
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500">{t('المساحة المستخدمة حالياً', 'Used Space')}</span>
                <p className="font-mono mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                  {storageInfo?.usageMB !== null && storageInfo?.usageMB !== undefined
                    ? `${storageInfo.usageMB} MB`
                    : t('غير متاح', 'N/A')}
                </p>
              </div>
              <div>
                <span className="text-slate-500">{t('المساحة المتاحة من المتصفح', 'Browser Quota')}</span>
                <p className="font-mono mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                  {storageInfo?.quotaMB !== null && storageInfo?.quotaMB !== undefined
                    ? `${storageInfo.quotaMB.toLocaleString('en-US')} MB`
                    : t('غير محدد', 'Unknown')}
                </p>
              </div>
              <div>
                <span className="text-slate-500">{t('جاهزية 3 سنوات', '3-Year Readiness')}</span>
                <p
                  className={`mt-0.5 text-sm font-bold ${
                    storageInfo?.sufficientForThreeYears === false
                      ? 'text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {storageInfo?.sufficientForThreeYears === false
                    ? t('مساحة المتصفح محدودة — احتفظ بنسخ دورية', 'Limited quota — back up regularly')
                    : t('جاهزة لاستيعاب 450,000 بالتة', 'Ready for 450,000 pallets')}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  {t('المسجل حالياً:', 'Stored:')}{' '}
                  {snapshot.cards.length.toLocaleString('en-US')} /{' '}
                  {THREE_YEAR_TARGET_PALLETS.toLocaleString('en-US')}{' '}
                  {t('بالتة', 'pallets')}
                </span>
                <span className="font-mono tabular-nums">
                  {usagePercentOfTarget}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#9B2226] transition-all"
                  style={{ width: `${Math.max(1, usagePercentOfTarget)}%` }}
                />
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2.5 text-slate-900">
                <Database className="h-5 w-5 text-[#9B2226]" />
                <h2 className="font-display text-base font-bold">
                  {t('الاحتفاظ بنسخة احتياطية من قاعدة البيانات', 'Export Database Backup')}
                </h2>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {t(
                  'تُحفظ النسخة الاحتياطية بنفس اسم البرنامج الحالي تلقائياً وتشمل جميع أوامر التشغيل، الكروت، الباركودات، مستلزمات الإنتاج، وسجل المستخدمين المشفر.',
                  'Backup is automatically named after the app and includes orders, cards, barcodes, catalog, and encrypted users.'
                )}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                {t('اسم الملف عند التنزيل:', 'Filename:')}{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {currentBackupFilename}
                </span>
              </p>
              <button
                type="button"
                disabled={creatingBackup}
                onClick={handleDownloadBackup}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#9B2226] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#7F1B1E] disabled:opacity-60 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {creatingBackup
                  ? t('جارٍ تجهيز النسخة...', 'Preparing backup...')
                  : t('الاحتفاظ بنسخة من قاعدة البيانات', 'Download Backup')}
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2.5 text-slate-900">
                <Upload className="h-5 w-5 text-slate-700" />
                <h2 className="font-display text-base font-bold">
                  {t('استرجاع نسخة احتياطية سابقة', 'Restore Previous Backup')}
                </h2>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {t(
                  'اختر ملف نسخة احتياطية بصيغة JSON. يتحقق النظام من سلامة البيانات ثم يسترجعها على دفعات آمنة دون تجميد المتصفح حتى في الأرشيفات الكبيرة.',
                  'Choose a JSON backup file. Data integrity is verified before safe batched restoration.'
                )}
              </p>
              <button
                type="button"
                disabled={restoringBackup}
                onClick={() => backupInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                {restoringBackup
                  ? t('جارٍ الاسترجاع...', 'Restoring...')
                  : t('اختيار ملف لاسترجاع النظام', 'Choose Backup File')}
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupFileSelected}
                className="hidden"
              />
            </div>
          </div>

          <section className="rounded-xl border border-red-200 bg-red-50/70 p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2 text-red-900">
                  <Trash2 className="h-5 w-5 text-red-700" />
                  <h2 className="font-display text-base font-bold">
                    {t(
                      'مسح قاعدة البيانات بالكامل',
                      'Clear Entire Database'
                    )}
                  </h2>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-red-800">
                  {t(
                    'يؤدي هذا الإجراء إلى حذف جميع أوامر التشغيل، كروت المنتج، الباركودات، مستلزمات الإنتاج، وسجل الحركات نهائياً وإعادة كلمات المرور الافتراضية (1111 / 2222). يُنصح بالاحتفاظ بنسخة احتياطية قبل المسح.',
                    'Permanently deletes all orders, product cards, barcodes, catalog items, and audit logs, and resets department passwords to default (1111 / 2222). Download a backup first.'
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={clearingDb}
                onClick={() => setConfirmClearOpen(true)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-red-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                {clearingDb
                  ? t('جارٍ المسح...', 'Clearing...')
                  : t('مسح قاعدة البيانات بالكامل', 'Clear Entire Database')}
              </button>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingRestoreJson)}
        title={t('تأكيد استرجاع النسخة الاحتياطية', 'Confirm Backup Restore')}
        description={t(
          `هل أنت متأكد من استرجاع الملف (${pendingRestoreFile})؟ سيتم استبدال البيانات الحالية في قاعدة البيانات المحلية بمحتويات هذه النسخة بعد التحقق من سلامتها.`,
          `Restore (${pendingRestoreFile})? Current local data will be replaced after integrity verification.`
        )}
        confirmLabel={t('استرجاع البيانات الآن', 'Restore Data')}
        danger
        onConfirm={confirmRestore}
        onCancel={() => {
          setPendingRestoreJson(null);
          setPendingRestoreFile('');
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteSlot)}
        title={t('تأكيد حذف المستخدم', 'Confirm User Deletion')}
        description={
          pendingDeleteSlot
            ? t(
                `هل أنت متأكد من حذف المستخدم (${pendingDeleteSlot.label}) من قسم ${deptLabel(pendingDeleteSlot.department)}؟ لن يتمكن من الدخول بعد الحذف.`,
                `Delete user (${pendingDeleteSlot.label}) from ${deptLabel(pendingDeleteSlot.department)}?`
              )
            : ''
        }
        confirmLabel={t('حذف المستخدم', 'Delete User')}
        danger
        onConfirm={confirmDeleteUser}
        onCancel={() => setPendingDeleteSlot(null)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title={t(
          'تأكيد مسح قاعدة البيانات بالكامل',
          'Confirm Complete Database Wipe'
        )}
        description={t(
          'هل أنت متأكد تماماً من مسح جميع البيانات نهائياً؟ لا يمكن التراجع عن هذا الإجراء بعد التنفيذ إلا إذا كنت قد احتفظت بنسخة احتياطية سابقة.',
          'Are you sure you want to permanently wipe all data? This cannot be undone unless you have a backup file.'
        )}
        confirmLabel={t('نعم، امسح جميع البيانات', 'Yes, Wipe Everything')}
        danger
        onConfirm={handleConfirmClearDatabase}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="font-mono mt-1 text-2xl font-bold tabular-nums text-slate-900">
        {value.toLocaleString('en-US')}
      </p>
    </div>
  );
}
