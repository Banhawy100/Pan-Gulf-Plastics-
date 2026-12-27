import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Factory,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  ActiveSession,
  CatalogItem,
  DEPARTMENT_LABELS,
  DepartmentAuth,
  DepartmentId,
  getEffectiveQcStatus,
  isQuarantineQcStatus,
  ProductCard,
  ProductionOrder,
  ProtectedDepartment,
  ToastMessage,
} from './types/system';
import {
  addAuditLog,
  DatabaseSnapshot,
  deleteCatalogItem,
  initializeAndLoadAll,
  requestPersistentStorage,
  saveCard,
  saveCatalogItem,
  saveDepartmentAuth,
  saveOrder,
  replaceCatalog,
} from './lib/db';
import { generateId } from './lib/crypto';
import { usePreferences } from './lib/i18n';
import { DepartmentGate } from './components/DepartmentGate';
import { ProductCardPrintModal } from './components/ProductCardSheet';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { ToastContainer } from './components/ToastContainer';
import { DashboardView } from './components/views/DashboardView';
import { PlanningView } from './components/views/PlanningView';
import { WarehouseView } from './components/views/WarehouseView';
import { ProductionView } from './components/views/ProductionView';
import { QualityView } from './components/views/QualityView';
import { QuarantineView } from './components/views/QuarantineView';
import { RecallView } from './components/views/RecallView';
import { SettingsView } from './components/views/SettingsView';

const EMPTY_SNAPSHOT: DatabaseSnapshot = {
  orders: [],
  cards: [],
  catalog: [],
  operators: [],
  auth: [],
  auditLog: [],
};

function isProtectedDept(dept: DepartmentId): dept is ProtectedDepartment {
  return (
    dept !== 'dashboard' && dept !== 'recall' && dept !== 'quarantine'
  );
}

export default function App() {
  const { theme, toggleTheme, lang, isAr, toggleLang, t, deptLabel } =
    usePreferences();
  const [snapshot, setSnapshot] = useState<DatabaseSnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeDept, setActiveDept] = useState<DepartmentId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Per-department unlocked sessions
  const [sessions, setSessions] = useState<
    Partial<Record<ProtectedDepartment, ActiveSession>>
  >({});

  // Global printable card preview modal
  const [previewCard, setPreviewCard] = useState<ProductCard | null>(null);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (
      type: ToastMessage['type'],
      title: string,
      description?: string
    ) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, type === 'error' ? 6500 : 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reloadAll = useCallback(async () => {
    try {
      const data = await initializeAndLoadAll();
      // Build latest disposition per barcode from audit log (newest first) to fix any legacy records
      const latestScrapBarcodes = new Set<string>();
      const seenDispositionBarcodes = new Set<string>();
      for (const entry of data.auditLog) {
        if (!entry.entityRef || seenDispositionBarcodes.has(entry.entityRef)) {
          continue;
        }
        if (entry.action.includes('إعادة تشغيل بالتة من المحجوزات')) {
          seenDispositionBarcodes.add(entry.entityRef);
        } else if (
          entry.action.includes('تحويل بالتة للتكسير') ||
          entry.action.includes('استلام بالتة من المحجوزات للتكسير')
        ) {
          seenDispositionBarcodes.add(entry.entityRef);
          latestScrapBarcodes.add(entry.entityRef);
        }
      }
      const normalizedCards = await Promise.all(
        data.cards.map(async (c) => {
          const isScrapByLog =
            latestScrapBarcodes.has(c.barcode) &&
            c.quarantineDisposition !== 'REWORK';
          const effective = getEffectiveQcStatus(c);
          const shouldBeScrap = effective === 'SCRAP' || isScrapByLog;
          if (
            shouldBeScrap &&
            (c.qcStatus !== 'SCRAP' ||
              c.quarantineDisposition !== 'SCRAP_SENT')
          ) {
            const fixed: ProductCard = {
              ...c,
              qcStatus: 'SCRAP',
              quarantineDisposition: 'SCRAP_SENT',
            };
            await saveCard(fixed);
            return fixed;
          }
          return c;
        })
      );
      setSnapshot({ ...data, cards: normalizedCards });
      setLoadError('');
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'تعذر تحميل قاعدة البيانات المحلية IndexedDB.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    requestPersistentStorage();
    reloadAll();
  }, [reloadAll]);

  // Real pending notification counts for sidebar
  const counts = useMemo(() => {
    const pendingWhOrders = snapshot.orders.filter(
      (o) => o.status === 'PENDING_WAREHOUSE'
    ).length;
    const approvedAwaitingWh = snapshot.cards.filter(
      (c) => c.qcStatus === 'APPROVED' && !c.warehouseReceived
    ).length;
    const pendingQc = snapshot.cards.filter(
      (c) => c.qcStatus === 'PENDING'
    ).length;
    const quarantinePending = snapshot.cards.filter(
      (c) => isQuarantineQcStatus(c.qcStatus) && !c.quarantineMoved
    ).length;

    const quarantineAwaitingReceipt = snapshot.cards.filter(
      (c) =>
        isQuarantineQcStatus(c.qcStatus) &&
        c.quarantineMoved &&
        !c.quarantineReceived
    ).length;

    const scrapPickupPending = snapshot.cards.filter(
      (c) =>
        c.quarantineDisposition === 'SCRAP_SENT' &&
        !c.scrapReceivedByProduction
    ).length;

    return {
      warehouse: pendingWhOrders + approvedAwaitingWh,
      production: quarantinePending + scrapPickupPending,
      quality: pendingQc + quarantineAwaitingReceipt,
      quarantine: quarantineAwaitingReceipt,
    };
  }, [snapshot.orders, snapshot.cards]);

  const activeSessionsList = useMemo(
    () =>
      Object.values(sessions).filter((s): s is ActiveSession => Boolean(s)),
    [sessions]
  );

  const actorName = (dept: ProtectedDepartment) =>
    sessions[dept]?.label || DEPARTMENT_LABELS[dept];

  // Navigation handler
  const navigateTo = (dept: DepartmentId) => {
    setActiveDept(dept);
    setMobileMenuOpen(false);
  };

  // Sign out of a specific protected department
  const logoutDepartment = (dept: ProtectedDepartment) => {
    if (!sessions[dept]) return;
    setSessions((prev) => {
      const next = { ...prev };
      delete next[dept];
      return next;
    });
    notify(
      'info',
      t(
        `تم تسجيل الخروج من قسم ${deptLabel(dept)}`,
        `Signed out of ${deptLabel(dept)}`
      )
    );
  };

  // Sign out of all unlocked departments at once
  const logoutAllDepartments = () => {
    if (activeSessionsList.length === 0) return;
    setSessions({});
    notify(
      'info',
      t(
        'تم تسجيل الخروج من جميع الأقسام',
        'Signed out of all departments'
      )
    );
  };

  const headerLogoutConfig = (() => {
    if (isProtectedDept(activeDept) && sessions[activeDept]) {
      return {
        label: t('تسجيل الخروج', 'Log Out'),
        title: t(
          `تسجيل الخروج من ${deptLabel(activeDept)}`,
          `Sign out of ${deptLabel(activeDept)}`
        ),
        onClick: () => logoutDepartment(activeDept),
      };
    }
    if (activeDept === 'quarantine' && sessions.quality) {
      return {
        label: t('تسجيل الخروج', 'Log Out'),
        title: t(
          'تسجيل الخروج من صلاحية الجودة',
          'Sign out of Quality access'
        ),
        onClick: () => logoutDepartment('quality'),
      };
    }
    if (activeSessionsList.length > 0) {
      const single = activeSessionsList.length === 1;
      const singleDept = single ? activeSessionsList[0].department : null;
      return {
        label: single
          ? t('تسجيل الخروج', 'Log Out')
          : t('خروج الكل', 'Log Out All'),
        title: singleDept
          ? t(
              `تسجيل الخروج من ${deptLabel(singleDept)}`,
              `Sign out of ${deptLabel(singleDept)}`
            )
          : t(
              'تسجيل الخروج من جميع الأقسام',
              'Sign out of all departments'
            ),
        onClick: () =>
          singleDept
            ? logoutDepartment(singleDept)
            : logoutAllDepartments(),
      };
    }
    return null;
  })();

  // --- Workflow Mutations (persisted atomically in IndexedDB) ---
  const handleCreateOrder = async (order: ProductionOrder) => {
    await saveOrder(order);
    const log = await addAuditLog({
      department: 'planning',
      actor: actorName('planning'),
      action: 'إنشاء طلب تشغيل منتج وإرساله للمخازن',
      entityRef: order.productionOrder,
      details: `${order.productName} — كمية ${order.requiredQty}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      orders: [order, ...prev.orders],
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleApproveOrder = async (order: ProductionOrder) => {
    const now = new Date().toISOString();
    const updated: ProductionOrder = {
      ...order,
      status: 'WAREHOUSE_APPROVED',
      warehouseReviewedBy: actorName('warehouse'),
      warehouseReviewedAt: now,
      warehouseRejectReason: undefined,
      updatedAt: now,
    };
    await saveOrder(updated);
    const log = await addAuditLog({
      department: 'warehouse',
      actor: actorName('warehouse'),
      action: 'الموافقة على توفر الخامات وتحويل للإنتاج',
      entityRef: order.productionOrder,
      details: order.productName,
    });
    setSnapshot((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleRejectOrder = async (order: ProductionOrder, reason: string) => {
    const now = new Date().toISOString();
    const updated: ProductionOrder = {
      ...order,
      status: 'WAREHOUSE_REJECTED',
      warehouseReviewedBy: actorName('warehouse'),
      warehouseReviewedAt: now,
      warehouseRejectReason: reason,
      updatedAt: now,
    };
    await saveOrder(updated);
    const log = await addAuditLog({
      department: 'warehouse',
      actor: actorName('warehouse'),
      action: 'رفض طلب التشغيل',
      entityRef: order.productionOrder,
      details: reason,
    });
    setSnapshot((prev) => ({
      ...prev,
      orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleConfirmReceiveCard = async (card: ProductCard) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      warehouseReceived: true,
      warehouseReceivedBy: actorName('warehouse'),
      warehouseReceivedAt: now,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'warehouse',
      actor: actorName('warehouse'),
      action: 'سحب واستلام بالتة مقبولة للمخزن',
      entityRef: card.barcode,
      details: `بالتة ${card.palletNumber} — كمية ${card.palletQty}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleTransferToCustomer = async (card: ProductCard) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      deliveredToCustomer: true,
      deliveredToCustomerBy: actorName('warehouse'),
      deliveredToCustomerAt: now,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'warehouse',
      actor: actorName('warehouse'),
      action: 'تحويل بالتة للعميل (لدى العميل)',
      entityRef: card.barcode,
      details: `بالتة ${card.palletNumber} — كمية ${card.palletQty}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleIssueCard = async (card: ProductCard, order: ProductionOrder) => {
    await saveCard(card);
    let updatedOrder = order;
    if (order.status === 'WAREHOUSE_APPROVED') {
      updatedOrder = {
        ...order,
        status: 'IN_PRODUCTION',
        updatedAt: new Date().toISOString(),
      };
      await saveOrder(updatedOrder);
    }
    const log = await addAuditLog({
      department: 'production',
      actor: actorName('production'),
      action: 'إصدار طلب طباعة كارت منتج وإرساله للجودة',
      entityRef: card.barcode,
      details: `أمر ${card.productionOrder} — بالتة ${card.palletNumber}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === updatedOrder.id ? updatedOrder : o
      ),
      cards: [card, ...prev.cards],
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleMoveQuarantine = async (card: ProductCard) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      quarantineMoved: true,
      quarantineMovedBy: actorName('production'),
      quarantineMovedAt: now,
      quarantineRejectReason: undefined,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'production',
      actor: actorName('production'),
      action: 'طلب استلام بالتة (Sort/Scrap) في منطقة المحجوزات',
      entityRef: card.barcode,
      details: `${card.qcStatus} — بالتة ${card.palletNumber}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleDecideQc = async (
    card: ProductCard,
    decision: 'APPROVED' | 'SORT' | 'SCRAP',
    stamp: string,
    notes: string,
    controllerName = ''
  ) => {
    const now = new Date().toISOString();
    const trimmedController = controllerName.trim();
    const updated: ProductCard = {
      ...card,
      qcStatus: decision,
      qcStamp: stamp.trim(),
      qcInspector: actorName('quality'),
      qcControllerName: trimmedController || undefined,
      qcNotes: notes,
      qcCheckedAt: now,
      updatedAt: now,
    };
    await saveCard(updated);
    const detailParts = [
      trimmedController ? `مراقب الجودة: ${trimmedController}` : '',
      notes || `بالتة ${card.palletNumber}`,
    ].filter(Boolean);
    const log = await addAuditLog({
      department: 'quality',
      actor: actorName('quality'),
      action: `اعتماد قرار الجودة: ${decision}`,
      entityRef: card.barcode,
      details: detailParts.join(' — '),
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleRejectQc = async (
    card: ProductCard,
    reason: string,
    controllerName = '',
    status: 'SORT' | 'SCRAP' | 'REJECTED' = 'REJECTED'
  ) => {
    const now = new Date().toISOString();
    const trimmedController = controllerName.trim();
    const updated: ProductCard = {
      ...card,
      qcStatus: status,
      qcInspector: actorName('quality'),
      qcControllerName: trimmedController || undefined,
      qcRejectReason: reason,
      qcNotes: reason,
      qcCheckedAt: now,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'quality',
      actor: actorName('quality'),
      action:
        status === 'SORT'
          ? 'رفض كارت المنتج للفرز (Sort)'
          : status === 'SCRAP'
            ? 'رفض كارت المنتج للتكسير (Scrap)'
            : 'رفض كارت المنتج من الجودة',
      entityRef: card.barcode,
      details: trimmedController
        ? `مراقب الجودة: ${trimmedController} — ${reason}`
        : reason,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleApproveQuarantineReceipt = async (
    card: ProductCard,
    notes: string
  ) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      quarantineReceived: true,
      quarantineReceivedBy: actorName('quality'),
      quarantineReceivedAt: now,
      quarantineNotes: notes || card.quarantineNotes,
      quarantineRejectReason: undefined,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'quality',
      actor: actorName('quality'),
      action: 'الموافقة واستلام بالتة في منطقة المحجوزات',
      entityRef: card.barcode,
      details: notes || `${card.qcStatus} — بالتة ${card.palletNumber}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleRejectQuarantineReceipt = async (
    card: ProductCard,
    reason: string
  ) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      quarantineMoved: false,
      quarantineReceived: false,
      quarantineRejectReason: reason,
      quarantineNotes: reason,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'quality',
      actor: actorName('quality'),
      action: 'رفض استلام بالتة في منطقة المحجوزات وإرجاعها للإنتاج',
      entityRef: card.barcode,
      details: reason,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleQuarantineRework = async (card: ProductCard) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      qcStatus: 'APPROVED',
      qcStamp: 'Approved',
      qcInspector: actorName('quality'),
      qcCheckedAt: now,
      warehouseReceived: false,
      warehouseReceivedBy: undefined,
      warehouseReceivedAt: undefined,
      deliveredToCustomer: undefined,
      deliveredToCustomerBy: undefined,
      deliveredToCustomerAt: undefined,
      quarantineDisposition: 'REWORK',
      quarantineDispositionBy: actorName('quality'),
      quarantineDispositionAt: now,
      scrapReceivedByProduction: undefined,
      scrapReceivedByProductionBy: undefined,
      scrapReceivedByProductionAt: undefined,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'quality',
      actor: actorName('quality'),
      action: 'إعادة تشغيل بالتة من المحجوزات وإرسال إشعار للمخازن',
      entityRef: card.barcode,
      details: `بالتة ${card.palletNumber} — جاهزة للاستلام بالمخازن`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleQuarantineSendToScrap = async (card: ProductCard) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      qcStatus: 'SCRAP',
      qcInspector: actorName('quality'),
      qcCheckedAt: now,
      quarantineDisposition: 'SCRAP_SENT',
      quarantineDispositionBy: actorName('quality'),
      quarantineDispositionAt: now,
      scrapReceivedByProduction: false,
      scrapReceivedByProductionBy: undefined,
      scrapReceivedByProductionAt: undefined,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'quality',
      actor: actorName('quality'),
      action: 'تحويل بالتة للتكسير وإرسال إشعار للإنتاج للاستلام',
      entityRef: card.barcode,
      details: `بالتة ${card.palletNumber} — بانتظار استلام الإنتاج للتكسير`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleProductionReceiveScrap = async (card: ProductCard) => {
    const now = new Date().toISOString();
    const updated: ProductCard = {
      ...card,
      qcStatus: 'SCRAP',
      quarantineDisposition: 'SCRAP_SENT',
      scrapReceivedByProduction: true,
      scrapReceivedByProductionBy: actorName('production'),
      scrapReceivedByProductionAt: now,
      updatedAt: now,
    };
    await saveCard(updated);
    const log = await addAuditLog({
      department: 'production',
      actor: actorName('production'),
      action: 'استلام بالتة من المحجوزات للتكسير',
      entityRef: card.barcode,
      details: `بالتة ${card.palletNumber}`,
    });
    setSnapshot((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  // --- Settings Mutations ---
  const handleUpdateAuth = async (updated: DepartmentAuth) => {
    await saveDepartmentAuth(updated);
    const log = await addAuditLog({
      department: 'settings',
      actor: actorName('settings'),
      action: `تحديث كلمات مرور وصلاحيات قسم ${DEPARTMENT_LABELS[updated.department]}`,
      entityRef: updated.department,
      details: 'تم التشفير بـ SHA-256',
    });
    setSnapshot((prev) => ({
      ...prev,
      auth: prev.auth.map((a) =>
        a.department === updated.department ? updated : a
      ),
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleAddCatalogItem = async (item: CatalogItem) => {
    await saveCatalogItem(item);
    setSnapshot((prev) => ({ ...prev, catalog: [item, ...prev.catalog] }));
  };

  const handleUpdateCatalogItem = async (item: CatalogItem) => {
    await saveCatalogItem(item);
    setSnapshot((prev) => ({
      ...prev,
      catalog: prev.catalog.map((c) => (c.id === item.id ? item : c)),
    }));
  };

  const handleDeleteCatalogItem = async (id: string) => {
    await deleteCatalogItem(id);
    setSnapshot((prev) => ({
      ...prev,
      catalog: prev.catalog.filter((c) => c.id !== id),
    }));
  };

  const handleReplaceCatalog = async (items: CatalogItem[]) => {
    await replaceCatalog(items);
    const log = await addAuditLog({
      department: 'planning',
      actor: actorName('planning'),
      action: 'استيراد ملف إكسيل مستلزمات الإنتاج',
      entityRef: `${items.length} صنف`,
      details: 'تحديث كامل للقوائم المنسدلة',
    });
    setSnapshot((prev) => ({
      ...prev,
      catalog: items,
      auditLog: [log, ...prev.auditLog],
    }));
  };

  const handleDatabaseRestored = (restored: DatabaseSnapshot) => {
    setSnapshot(restored);
    setSessions({});
  };

  const navItems: Array<{
    id: DepartmentId;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: deptLabel('dashboard'), icon: LayoutDashboard },
    { id: 'planning', label: deptLabel('planning'), icon: ClipboardList },
    {
      id: 'warehouse',
      label: deptLabel('warehouse'),
      icon: PackageCheck,
      badge: counts.warehouse,
    },
    {
      id: 'production',
      label: deptLabel('production'),
      icon: Factory,
      badge: counts.production,
    },
    {
      id: 'quality',
      label: deptLabel('quality'),
      icon: ShieldCheck,
      badge: counts.quality,
    },
    {
      id: 'quarantine',
      label: deptLabel('quarantine'),
      icon: ShieldAlert,
      badge: counts.quarantine,
    },
    { id: 'recall', label: deptLabel('recall'), icon: Search },
    { id: 'settings', label: deptLabel('settings'), icon: Settings },
  ];

  const renderContent = () => {
    if (loading) {
      return (
        <div className="space-y-4 py-8">
          <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h2 className="font-display text-lg font-bold text-red-900">
            {t(
              'تعذر تشغيل قاعدة البيانات المحلية',
              'Failed to open local database'
            )}
          </h2>
          <p className="mt-2 text-sm text-red-800">{loadError}</p>
          <button
            type="button"
            onClick={reloadAll}
            className="mt-4 rounded-lg bg-red-800 px-4 py-2 text-sm font-semibold text-white hover:bg-red-900 cursor-pointer"
          >
            {t('إعادة المحاولة', 'Retry')}
          </button>
        </div>
      );
    }

    if (activeDept === 'dashboard') {
      return (
        <DashboardView
          orders={snapshot.orders}
          cards={snapshot.cards}
          onNavigate={navigateTo}
          onPreviewCard={setPreviewCard}
        />
      );
    }

    if (activeDept === 'recall') {
      return (
        <RecallView
          cards={snapshot.cards}
          onPreviewCard={setPreviewCard}
          onNotify={notify}
        />
      );
    }

    if (activeDept === 'quarantine') {
      return (
        <QuarantineView
          cards={snapshot.cards}
          canEdit={Boolean(sessions.quality)}
          qualityAuthConfig={snapshot.auth.find(
            (a) => a.department === 'quality'
          )}
          onUnlockQuality={(session) => {
            setSessions((prev) => ({ ...prev, quality: session }));
            notify(
              'success',
              t(
                'تم تفعيل صلاحية الجودة في منطقة المحجوزات',
                'Quality edit access unlocked for Quarantine Area'
              ),
              t(
                `تم الدخول بحساب: ${session.label}`,
                `Signed in as: ${session.label}`
              )
            );
          }}
          onApproveQuarantineReceipt={handleApproveQuarantineReceipt}
          onRejectQuarantineReceipt={handleRejectQuarantineReceipt}
          onRework={handleQuarantineRework}
          onSendToScrap={handleQuarantineSendToScrap}
          onLogoutQuality={() => logoutDepartment('quality')}
          onPreviewCard={setPreviewCard}
          onNotify={notify}
        />
      );
    }

    // Protected department gate check
    if (isProtectedDept(activeDept) && !sessions[activeDept]) {
      const authConfig = snapshot.auth.find((a) => a.department === activeDept);
      return (
        <DepartmentGate
          department={activeDept}
          authConfig={authConfig}
          onUnlock={(session) => {
            setSessions((prev) => ({ ...prev, [activeDept]: session }));
            notify(
              'success',
              t(
                `مرحباً بك في قسم ${deptLabel(activeDept)}`,
                `Welcome to ${deptLabel(activeDept)}`
              ),
              t(
                `تم الدخول بحساب: ${session.label}`,
                `Signed in as: ${session.label}`
              )
            );
          }}
        />
      );
    }

    switch (activeDept) {
      case 'planning':
        return (
          <PlanningView
            orders={snapshot.orders}
            catalog={snapshot.catalog}
            actorLabel={actorName('planning')}
            onCreateOrder={handleCreateOrder}
            onAddCatalogItem={handleAddCatalogItem}
            onUpdateCatalogItem={handleUpdateCatalogItem}
            onDeleteCatalogItem={handleDeleteCatalogItem}
            onReplaceCatalog={handleReplaceCatalog}
            onNotify={notify}
          />
        );
      case 'warehouse':
        return (
          <WarehouseView
            orders={snapshot.orders}
            cards={snapshot.cards}
            actorLabel={actorName('warehouse')}
            onApproveOrder={handleApproveOrder}
            onRejectOrder={handleRejectOrder}
            onConfirmReceiveCard={handleConfirmReceiveCard}
            onTransferToCustomer={handleTransferToCustomer}
            onPreviewCard={setPreviewCard}
            onNotify={notify}
          />
        );
      case 'production':
        return (
          <ProductionView
            orders={snapshot.orders}
            cards={snapshot.cards}
            operators={snapshot.operators}
            actorLabel={actorName('production')}
            onIssueCard={handleIssueCard}
            onMoveQuarantine={handleMoveQuarantine}
            onReceiveScrap={handleProductionReceiveScrap}
            onPreviewCard={setPreviewCard}
            onNotify={notify}
          />
        );
      case 'quality':
        return (
          <QualityView
            cards={snapshot.cards}
            actorLabel={actorName('quality')}
            onDecideQc={handleDecideQc}
            onRejectQc={handleRejectQc}
            onApproveQuarantineReceipt={handleApproveQuarantineReceipt}
            onOpenQuarantine={() => navigateTo('quarantine')}
            onPreviewCard={setPreviewCard}
            onNotify={notify}
          />
        );
      case 'settings':
        return (
          <SettingsView
            snapshot={snapshot}
            onUpdateAuth={handleUpdateAuth}
            onDatabaseRestored={handleDatabaseRestored}
            onNotify={notify}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Adaptive RTL/LTR Fixed Sidebar */}
      <aside
        className={`fixed inset-y-0 z-40 flex w-64 flex-col border-slate-200 bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          isAr
            ? `right-0 border-l ${mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'}`
            : `left-0 border-r ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`
        }`}
      >
        {/* Brand Logo Area */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="flex items-center gap-3 text-start cursor-pointer"
          >
            <img
              src="/icons/icon-192x192.png"
              alt="Pan Gulf Plastics S.A.E"
              referrerPolicy="no-referrer"
              className="h-10 w-10 shrink-0 rounded-xl object-contain"
            />
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold leading-tight text-slate-900 whitespace-nowrap">
                Pan Gulf Plastics
              </p>
              <p className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                {t('عبر الخليج للبلاستيك', 'Product Card System')}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden cursor-pointer"
            aria-label={t('إغلاق القائمة', 'Close menu')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeDept === item.id;
            const hasBadge = typeof item.badge === 'number' && item.badge > 0;
            const isUnlocked =
              isProtectedDept(item.id) && Boolean(sessions[item.id]);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#FDF2F2] text-[#9B2226]'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#9B2226]' : 'text-slate-500'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {isUnlocked && (
                    <span className="text-[10px] font-medium text-emerald-700">
                      {t('مفتوح', 'Open')}
                    </span>
                  )}
                  {hasBadge && (
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        isActive ? 'text-[#9B2226]' : 'text-slate-900'
                      }`}
                    >
                      ({item.badge})
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Session Footer — lists all unlocked departments with logout controls */}
        <div className="border-t border-slate-200 px-3.5 py-3 text-xs">
          {activeSessionsList.length > 0 ? (
            <div className="space-y-2">
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {activeSessionsList.map((session) => (
                  <div
                    key={session.department}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {session.label}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {deptLabel(session.department)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => logoutDepartment(session.department)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#9B2226] transition-colors hover:bg-red-50 cursor-pointer"
                      title={t(
                        `تسجيل الخروج من ${deptLabel(session.department)}`,
                        `Sign out of ${deptLabel(session.department)}`
                      )}
                      aria-label={t(
                        `تسجيل الخروج من ${deptLabel(session.department)}`,
                        `Sign out of ${deptLabel(session.department)}`
                      )}
                    >
                      <LogOut
                        className={`h-3 w-3 ${isAr ? 'scale-x-[-1]' : ''}`}
                      />
                      <span>{t('خروج', 'Out')}</span>
                    </button>
                  </div>
                ))}
              </div>
              {activeSessionsList.length > 1 && (
                <button
                  type="button"
                  onClick={logoutAllDepartments}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-[#9B2226] transition-colors hover:bg-red-100 cursor-pointer"
                >
                  <LogOut
                    className={`h-3.5 w-3.5 ${isAr ? 'scale-x-[-1]' : ''}`}
                  />
                  <span>
                    {t(
                      'تسجيل الخروج من جميع الأقسام',
                      'Sign Out of All Departments'
                    )}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <p className="px-0.5 text-[11px] text-slate-500">
              {t(
                'كروت تعريف المنتج · قاعدة محلية IndexedDB',
                'Product Cards · Local IndexedDB'
              )}
            </p>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden cursor-pointer"
              aria-label={t('فتح القائمة الجانبية', 'Open sidebar')}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm whitespace-nowrap">
              <span className="font-display font-bold text-slate-900 truncate">
                {deptLabel(activeDept)}
              </span>
              {activeDept !== 'dashboard' && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateTo('dashboard')}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                  >
                    {t('العودة للرئيسية', 'Back to Dashboard')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            {/* Language Switch Button (AR <-> EN) */}
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={t(
                'تغيير اللغة إلى الإنجليزية',
                'Switch language to Arabic'
              )}
              title={t('التبديل إلى English', 'التبديل إلى العربية')}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            {/* Dark / Light Theme Toggle Button */}
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={
                theme === 'dark'
                  ? t('تفعيل الوضع النهاري', 'Switch to light mode')
                  : t('تفعيل الوضع الليلي', 'Switch to dark mode')
              }
              title={
                theme === 'dark'
                  ? t('الوضع النهاري', 'Light mode')
                  : t('الوضع الليلي', 'Dark mode')
              }
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {theme === 'dark'
                  ? t('نهاري', 'Light')
                  : t('ليلي', 'Dark')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('recall')}
              className="hidden sm:inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              {t('استدعاء سريع', 'Quick Recall')}
            </button>

            {headerLogoutConfig && (
              <button
                type="button"
                onClick={headerLogoutConfig.onClick}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-semibold text-[#9B2226] transition-colors hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                title={headerLogoutConfig.title}
                aria-label={headerLogoutConfig.title}
              >
                <LogOut
                  className={`h-3.5 w-3.5 ${isAr ? 'scale-x-[-1]' : ''}`}
                />
                <span>{headerLogoutConfig.label}</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Department Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{renderContent()}</main>
      </div>

      {/* Printable Product Identification Card Modal */}
      <ProductCardPrintModal
        card={previewCard}
        onClose={() => setPreviewCard(null)}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator />
    </div>
  );
}
