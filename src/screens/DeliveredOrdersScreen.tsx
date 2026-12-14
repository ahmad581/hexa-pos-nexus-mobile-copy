import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Alert,
  ScrollView,
  Platform,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import MaterialIcon from '../lib/Icon';
import { COLORS, TYPOGRAPHY, SPACING, THEME } from '../theme';
import AppHeader from '../components/AppHeader';
import { supabase } from '../lib/supabase';
import {
  fetchDeliveryOrders,
  fetchCurrentBranchId,
  updateDeliveryOrderStatus,
  fetchCurrentUserRole,
  canManageDeliveries,
  isManager,
  type DeliveryStatus,
  type AppRole,
  subscribeDeliveryOrders,
} from '../services/orderService';
import OrderDetailsModal from '../components/OrderDetailsModal';
import { useWorkSession } from '../hooks/useWorkSession';

type DeliveredOrder = {
  id: string;
  orderId: string;
  customer: string;
  driver: string;
  total: number;
  deliveredAt: string;
  address: string;
  order_seq: string;
  createdAt: string;
};

type CalcOrder = {
  id: string;
  order_seq: number | null;
  customer_name: string | null;
  created_at: string | null;
  total_amount: number;
  driver_id: string | null;
  delivered_at: string | null;
  delivery_price: number;
};

type DriverOption = { id: string; name: string };

type DateFieldProps = {
  label: string;
  value: Date | null;
  onChange: (d: Date | null) => void;
};

const toYMD = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const DateField: React.FC<DateFieldProps> = ({ label, value, onChange }) => {
  const [showNative, setShowNative] = useState(false);

  if (Platform.OS === 'web') {
    // Render a styled button that wraps a real <input type="date"> for full browser support.
    return (
      <View style={styles.dateFieldWrap}>
        <Text style={styles.dateFieldLabel}>{label}</Text>
        {/* @ts-ignore - raw DOM input on web */}
        <input
          type="date"
          value={value ? toYMD(value) : ''}
          onChange={(e: any) => {
            const v = e.target.value;
            if (!v) return onChange(null);
            const [y, m, d] = v.split('-').map(Number);
            onChange(
              new Date(
                y,
                m - 1,
                d,
                label.toLowerCase() === 'to' ? 23 : 0,
                label.toLowerCase() === 'to' ? 59 : 0,
                0
              )
            );
          }}
          style={{
            padding: 10,
            borderRadius: 8,
            border: `1px solid ${COLORS.border.medium}`,
            background: COLORS.background.secondary,
            color: COLORS.text.primary,
            fontSize: 14,
            minWidth: 140,
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.dateFieldWrap}>
      <Text style={styles.dateFieldLabel}>{label}</Text>
      <TouchableOpacity style={styles.dateFieldBtn} onPress={() => setShowNative(true)}>
        <Text style={styles.dateFieldBtnText}>
          {value ? value.toLocaleDateString() : 'Select…'}
        </Text>
      </TouchableOpacity>
      {showNative && (
        <DateTimePicker
          value={value ?? new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(_event, selected) => {
            setShowNative(false);
            if (selected) {
              const d = new Date(selected);
              if (label.toLowerCase() === 'to') d.setHours(23, 59, 59, 999);
              else d.setHours(0, 0, 0, 0);
              onChange(d);
            }
          }}
        />
      )}
    </View>
  );
};

const formatAddress = (row: any) => {
  const parts = [row.delivery_address, row.delivery_city].filter(Boolean);
  const base = parts.join(', ');
  return row.delivery_notes ? `${base}${base ? ' — ' : ''}${row.delivery_notes}` : base;
};

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const endOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};
const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString() : 'Any');

const DeliveredOrdersScreen = () => {
  const [orders, setOrders] = useState<DeliveredOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionOrderId, setActionOrderId] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [detailsOrderId, setDetailsOrderId] = useState<string | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const { employeeId, isLoading: isSessionLoading, loadError: sessionError } = useWorkSession();
  const isDriver = role === 'Driver';
  const canManage = canManageDeliveries(role) && !isDriver;

  // Calculator state
  const [calcVisible, setCalcVisible] = useState(false);
  const [calcLoading, setCalcLoading] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [calcOrders, setCalcOrders] = useState<CalcOrder[]>([]);
  const [calcDrivers, setCalcDrivers] = useState<DriverOption[]>([]);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('all');
  const [isDriverPickerOpen, setIsDriverPickerOpen] = useState(false);
  const [selectedRange, setSelectedRange] = useState<'today' | 'week' | 'month' | 'all' | 'custom'>(
    'today'
  );

  // Date range
  const [startDate, setStartDate] = useState<Date | null>(startOfDay(new Date()));
  const [endDate, setEndDate] = useState<Date | null>(endOfDay(new Date()));
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [branchId, currentRole] = await Promise.all([
        fetchCurrentBranchId(),
        fetchCurrentUserRole(),
      ]);
      setRole(currentRole);
      if (!branchId) throw new Error('Branch context is missing. Cannot load delivered orders.');
      let driverId: string | undefined;
      if (currentRole === 'Driver') {
        if (!employeeId) {
          throw new Error(sessionError || 'Your driver account is not linked to an employee record.');
        }
        driverId = employeeId;
      }
      const rows = await fetchDeliveryOrders('delivered', branchId, driverId);

      const ids = Array.from(new Set(rows.map((r: any) => r.driver_id).filter(Boolean)));
      let nameById: Record<string, string> = {};
      if (ids.length) {
        const { data: emps } = await supabase
          .from('employees')
          .select('id, first_name, last_name')
          .in('id', ids as string[]);
        nameById = Object.fromEntries(
          (emps ?? []).map((e: any) => [
            e.id,
            `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim() || 'Driver',
          ])
        );
      }

      setOrders(
        rows.map((row: any) => ({
          id: row.id,
          orderId: row.order_seq ? `#${row.order_seq}` : row.order_number || row.id.slice(0, 8),
          customer: row.customer_name || 'Customer',
          driver: row.driver_id ? (nameById[row.driver_id] ?? 'Assigned') : 'Unassigned',
          total: Number(row.total_amount ?? 0),
          deliveredAt: row.delivered_at
            ? new Date(row.delivered_at).toLocaleString()
            : row.completed_at
              ? new Date(row.completed_at).toLocaleString()
              : '',
          address: formatAddress(row),
          order_seq: row.order_seq || '',
          createdAt: row.created_at ? new Date(row.created_at).toLocaleString() : '',
        }))
      );
    } catch (err: any) {
      setError(err.message || 'Unable to load delivered orders');
    } finally {
      setIsLoading(false);
    }
  }, [employeeId, sessionError]);

  useEffect(() => {
    if (isSessionLoading) return;
    loadOrders();
    const unsubscribe = subscribeDeliveryOrders(loadOrders, 'delivered');
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [loadOrders, isSessionLoading]);

  const loadCalcData = useCallback(async () => {
    setCalcLoading(true);
    setCalcError(null);
    try {
      const branchId = await fetchCurrentBranchId();
      if (!branchId) throw new Error('Branch context is missing.');
      if (isDriver && !employeeId) {
        throw new Error(sessionError || 'Your driver account is not linked to an employee record.');
      }

      let ordersQuery = supabase
        .from('orders')
        .select(
          'id, order_seq, customer_name, created_at, total_amount, delivery_fee, driver_id, delivered_at, status'
        )
        .eq('branch_id', branchId)
        .eq('status', 'completed')
        .not('delivery_place_id', 'is', null)
        .not('delivered_at', 'is', null);
      if (isDriver && employeeId) {
        ordersQuery = ordersQuery.eq('driver_id', employeeId);
      }
      const { data: ordersData, error: ordersErr } = await ordersQuery;
      if (ordersErr) throw ordersErr;

      const normalized: CalcOrder[] = (ordersData || []).map((o: any) => ({
        id: o.id,
        order_seq: o.order_seq ?? null,
        customer_name: o.customer_name ?? null,
        created_at: o.created_at ?? null,
        total_amount: Number(o.total_amount) || 0,
        driver_id: o.driver_id,
        delivered_at: o.delivered_at,
        delivery_price: Number(o.delivery_fee) || 0,
      }));
      setCalcOrders(normalized);

      if (isDriver && employeeId) {
        const { data: employee, error: employeeError } = await supabase
          .from('employees')
          .select('id, first_name, last_name')
          .eq('id', employeeId)
          .eq('branch_id', branchId)
          .maybeSingle();
        if (employeeError) throw employeeError;
        setCalcDrivers(
          employee
            ? [{
                id: employee.id,
                name: `${employee.first_name ?? ''} ${employee.last_name ?? ''}`.trim() || 'Driver',
              }]
            : []
        );
      } else {
        const { data: empRows, error: empErr } = await supabase
          .from('employees')
          .select('id, first_name, last_name, position, role, is_active, branch_id')
          .eq('branch_id', branchId)
          .eq('is_active', true)
          .order('first_name', { ascending: true });
        if (empErr) throw empErr;

        const drivers: DriverOption[] = (empRows || [])
          .filter((e: any) => {
            const p = (e.position || '').toLowerCase().trim();
            const r = (e.role || '').toLowerCase().trim();
            return p === 'driver' || r === 'driver';
          })
          .map((e: any) => ({
            id: e.id,
            name: `${e.first_name ?? ''} ${e.last_name ?? ''}`.trim() || 'Driver',
          }));
        setCalcDrivers(drivers);
      }
    } catch (e: any) {
      setCalcError(e.message ?? 'Failed to load calculator data');
    } finally {
      setCalcLoading(false);
    }
  }, [employeeId, isDriver, sessionError]);

  const openCalculator = () => {
    setCalcVisible(true);
    setSelectedDriverId(isDriver ? employeeId ?? '' : 'all');
    setSelectedRange('today');
    setIsDriverPickerOpen(false);
    setStartDate(startOfDay(new Date()));
    setEndDate(endOfDay(new Date()));
    loadCalcData();
  };

  const scopedCalcOrders = useMemo(
    () =>
      calcOrders.filter((o) => {
        const d = o.delivered_at ? new Date(o.delivered_at) : null;
        if (startDate || endDate) {
          if (!d) return false;
          if (startDate && d < startDate) return false;
          if (endDate && d > endDate) return false;
        }
        if (isDriver && (!employeeId || o.driver_id !== employeeId)) return false;
        if (selectedDriverId === 'all') return true;
        if (selectedDriverId === 'unassigned') return !o.driver_id;
        return o.driver_id === selectedDriverId;
      }),
    [calcOrders, startDate, endDate, selectedDriverId, employeeId, isDriver]
  );

  const totals = useMemo(() => {
    const fees = scopedCalcOrders.reduce((s, o) => s + o.delivery_price, 0);
    const grand = scopedCalcOrders.reduce((s, o) => s + o.total_amount, 0);
    const subtotal = grand - fees;
    return { subtotal, fees, grand, count: scopedCalcOrders.length };
  }, [scopedCalcOrders]);

  const handleStatusChange = async (next: DeliveryStatus) => {
    if (!actionOrderId) return;
    const id = actionOrderId;
    setIsUpdating(true);
    try {
      await updateDeliveryOrderStatus(id, next);
      setOrders((prev) => prev.filter((o) => o.id !== id));
      setActionOrderId(null);
    } catch (err: any) {
      Alert.alert('Update failed', err.message || 'Could not update the order');
    } finally {
      setIsUpdating(false);
    }
  };

  const renderOrderItem = ({ item }: { item: DeliveredOrder }) => (
    <View style={styles.orderCard}>
      <View style={styles.orderHeader}>
        <View style={styles.orderIdentity}>
          <Text style={styles.orderId}>{item.customer}</Text>
          <Text style={styles.orderNumber}>
            {item.orderId} · {item.deliveredAt || item.createdAt}
          </Text>
        </View>
        <Text style={styles.total}>${item.total.toFixed(2)}</Text>
      </View>
      <View style={styles.deliveryInfo}>
        <View style={styles.deliveredBadge}>
          <Text style={styles.deliveredBadgeText}>Delivered</Text>
        </View>
        <View style={styles.driverBadge}>
          <Text style={styles.driverBadgeText}>{item.driver}</Text>
        </View>
        {canManage && (
          <TouchableOpacity
            style={styles.moreAction}
            onPress={() => setActionOrderId(item.id)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="More order actions"
          >
            <MaterialIcon name="more-vert" size={18} color={COLORS.text.secondary} />
          </TouchableOpacity>
        )}
      </View>
      <TouchableOpacity
        style={styles.detailsBar}
        onPress={() => setDetailsOrderId(item.id)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel="View order details"
      >
        <MaterialIcon name="eye-outline" size={18} color={COLORS.text.primary} />
      </TouchableOpacity>
    </View>
  );

  const renderHeader = (subtitle: string) => (
    <>
      <AppHeader title="" subtitle="" />
      <View style={styles.pageHeading}>
        <View style={styles.pageHeadingText}>
          <Text style={styles.pageTitle}>Delivered</Text>
          <Text style={styles.pageSubtitle}>{subtitle}</Text>
        </View>
        <TouchableOpacity
          style={styles.earningsButton}
          onPress={openCalculator}
          accessibilityRole="button"
          accessibilityLabel="Open driver earnings"
        >
          <Text style={styles.earningsButtonText}>Earnings</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  if (isLoading) {
    return (
      <View style={styles.container}>
        {renderHeader('Loading orders…')}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary.main} />
        </View>
      </View>
    );
  }

  const driverPickerOptions: DriverOption[] = [
    { id: 'all', name: 'All drivers' },
    { id: 'unassigned', name: 'Unassigned' },
    ...calcDrivers,
  ];
  const selectedDriverName =
    driverPickerOptions.find((option) => option.id === selectedDriverId)?.name ?? 'All drivers';

  const setQuickRange = (kind: 'today' | 'week' | 'month' | 'all') => {
    const now = new Date();
    setSelectedRange(kind);
    setIsDriverPickerOpen(false);
    if (kind === 'today') {
      setStartDate(startOfDay(now));
      setEndDate(endOfDay(now));
    } else if (kind === 'week') {
      const s = new Date(now);
      s.setDate(now.getDate() - 6);
      setStartDate(startOfDay(s));
      setEndDate(endOfDay(now));
    } else if (kind === 'month') {
      const s = new Date(now);
      s.setDate(now.getDate() - 29);
      setStartDate(startOfDay(s));
      setEndDate(endOfDay(now));
    } else {
      setStartDate(null);
      setEndDate(null);
    }
  };

  return (
    <View style={styles.container}>
      {renderHeader(`${orders.length} orders completed`)}

      {error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={orders}
          renderItem={renderOrderItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No delivered delivery orders found.</Text>
          }
          refreshing={isLoading}
          onRefresh={loadOrders}
        />
      )}

      {isManager(role) && (
        <Modal
          visible={!!actionOrderId && !isUpdating && canManage}
          transparent
          animationType="slide"
          onRequestClose={() => setActionOrderId(null)}
        >
          <TouchableOpacity
            style={styles.backdrop}
            activeOpacity={1}
            onPress={() => setActionOrderId(null)}
          >
            <View style={styles.sheet}>
              <Text style={styles.sheetTitle}>Change status</Text>
              <TouchableOpacity
                style={styles.sheetItem}
                onPress={() => handleStatusChange('in_delivery')}
              >
                <MaterialIcon name="local-shipping" size={20} color={COLORS.info} />
                <Text style={styles.sheetItemText}>Move back to In Delivery</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sheetItem, styles.cancelItem]}
                onPress={() => setActionOrderId(null)}
              >
                <Text style={[styles.sheetItemText, { color: COLORS.text.secondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}

      <Modal
        visible={calcVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCalcVisible(false)}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={() => setCalcVisible(false)}
        >
          <TouchableOpacity activeOpacity={1} style={styles.calcSheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <View style={styles.calcHeading}>
              <Text style={styles.calcTitle}>Driver earnings</Text>
              <TouchableOpacity
                onPress={() => setCalcVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close driver earnings"
                hitSlop={8}
              >
                <MaterialIcon name="close" size={20} color={COLORS.text.secondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.calcContent} contentContainerStyle={styles.calcContentInner}>
              <View style={styles.toggleRow}>
                {(
                  [
                    ['today', 'Today'],
                    ['week', '7d'],
                    ['month', '30d'],
                    ['all', 'All'],
                  ] as const
                ).map(([range, label]) => (
                  <TouchableOpacity
                    key={range}
                    style={[styles.toggleBtn, selectedRange === range && styles.toggleBtnActive]}
                    onPress={() => setQuickRange(range)}
                  >
                    <Text
                      style={[
                        styles.toggleText,
                        selectedRange === range && styles.toggleTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.dateFieldsRow}>
                <DateField
                  label="From"
                  value={startDate}
                  onChange={(date) => {
                    setStartDate(date);
                    setSelectedRange('custom');
                  }}
                />
                <DateField
                  label="To"
                  value={endDate}
                  onChange={(date) => {
                    setEndDate(date);
                    setSelectedRange('custom');
                  }}
                />
              </View>

              {showStartPicker && (
                <DateTimePicker
                  value={startDate ?? new Date()}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  onChange={(_, d) => {
                    setShowStartPicker(Platform.OS === 'ios');
                    if (d) setStartDate(startOfDay(d));
                  }}
                />
              )}
              {showEndPicker && (
                <DateTimePicker
                  value={endDate ?? new Date()}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  onChange={(_, d) => {
                    setShowEndPicker(Platform.OS === 'ios');
                    if (d) setEndDate(endOfDay(d));
                  }}
                />
              )}

              {!isDriver && (
                <>
                  <Text style={styles.calcLabel}>Driver</Text>
                  <TouchableOpacity
                    style={styles.driverSelect}
                    onPress={() => setIsDriverPickerOpen((open) => !open)}
                    accessibilityRole="button"
                    accessibilityLabel={`Select driver, currently ${selectedDriverName}`}
                  >
                    <Text
                      style={[
                        styles.driverItemText,
                        selectedDriverId !== 'all' && styles.driverItemTextActive,
                      ]}
                    >
                      {selectedDriverName}
                    </Text>
                    <MaterialIcon
                      name={isDriverPickerOpen ? 'expand-less' : 'expand-more'}
                      size={20}
                      color={COLORS.primary.main}
                    />
                  </TouchableOpacity>
                  {isDriverPickerOpen && (
                    <View style={styles.driverOptions}>
                      {driverPickerOptions.map((option) => (
                        <TouchableOpacity
                          key={option.id}
                          style={styles.driverOption}
                          onPress={() => {
                            setSelectedDriverId(option.id);
                            setIsDriverPickerOpen(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.driverItemText,
                              selectedDriverId === option.id && styles.driverItemTextActive,
                            ]}
                          >
                            {option.name}
                          </Text>
                          {selectedDriverId === option.id && (
                            <MaterialIcon name="check" size={18} color={COLORS.primary.main} />
                          )}
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </>
              )}

              {calcLoading ? (
                <ActivityIndicator
                  size="small"
                  color={COLORS.primary.main}
                  style={{ marginTop: SPACING.md }}
                />
              ) : calcError ? (
                <Text style={styles.errorText}>{calcError}</Text>
              ) : (
                <>
                  <View style={styles.totalsBlock}>
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Orders ({totals.count})</Text>
                      <Text style={styles.totalValue}>${totals.subtotal.toFixed(2)}</Text>
                    </View>
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Delivery fees</Text>
                      <Text style={styles.totalValue}>${totals.fees.toFixed(2)}</Text>
                    </View>
                    <View style={[styles.totalRow, styles.grandRow]}>
                      <Text style={styles.grandLabel}>Total</Text>
                      <Text style={styles.grandValue}>${totals.grand.toFixed(2)}</Text>
                    </View>
                  </View>

                  <Text style={styles.ordersHeading}>
                    {selectedRange === 'today' ? 'ORDERS THIS DAY' : 'ORDERS IN THIS PERIOD'}
                  </Text>
                  {scopedCalcOrders.length === 0 ? (
                    <Text style={styles.emptyText}>No delivered orders in this period.</Text>
                  ) : (
                    scopedCalcOrders.map((order) => {
                      const driver =
                        calcDrivers.find((item) => item.id === order.driver_id)?.name ??
                        'Unassigned';
                      const orderLabel = order.order_seq
                        ? `#${order.order_seq}`
                        : `#${order.id.slice(0, 8)}`;
                      const orderDate = order.delivered_at || order.created_at;
                      return (
                        <View key={order.id} style={styles.calcOrderCard}>
                          <View style={styles.orderHeader}>
                            <View style={styles.orderIdentity}>
                              <Text style={styles.orderId}>
                                {order.customer_name || 'Customer'}
                              </Text>
                              <Text style={styles.orderNumber}>
                                {orderLabel}
                                {orderDate ? ` · ${new Date(orderDate).toLocaleString()}` : ''}
                              </Text>
                            </View>
                            <Text style={styles.total}>${order.total_amount.toFixed(2)}</Text>
                          </View>
                          <View style={styles.deliveryInfo}>
                            <View style={styles.deliveredBadge}>
                              <Text style={styles.deliveredBadgeText}>Delivered</Text>
                            </View>
                            <View style={styles.driverBadge}>
                              <Text style={styles.driverBadgeText}>{driver}</Text>
                            </View>
                          </View>
                          <TouchableOpacity
                            style={styles.detailsBar}
                            onPress={() => setDetailsOrderId(order.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`View order ${orderLabel} details`}
                          >
                            <MaterialIcon name="eye-outline" size={18} color={COLORS.text.primary} />
                          </TouchableOpacity>
                        </View>
                      );
                    })
                  )}
                </>
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <OrderDetailsModal
        orderId={detailsOrderId}
        visible={!!detailsOrderId}
        onClose={() => setDetailsOrderId(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background.primary },
  pageHeading: {
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  pageHeadingText: { flex: 1 },
  pageTitle: {
    fontSize: TYPOGRAPHY.fontSize.xxl,
    fontWeight: TYPOGRAPHY.fontWeight.bold as any,
    color: COLORS.text.primary,
  },
  pageSubtitle: { fontSize: TYPOGRAPHY.fontSize.xs, color: COLORS.text.secondary, marginTop: 2 },
  earningsButton: {
    backgroundColor: COLORS.primary.dark,
    borderRadius: 10,
    minHeight: 40,
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  earningsButtonText: {
    color: COLORS.surface.primary,
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  listContent: {
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
  },
  orderCard: {
    backgroundColor: COLORS.surface.primary,
    borderRadius: 16,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border.light,
    ...THEME.shadows.shadowSm,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  orderIdentity: { flex: 1, marginRight: SPACING.md },
  orderId: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
    color: COLORS.text.primary,
  },
  orderNumber: { fontSize: 10, color: COLORS.text.tertiary, marginTop: 4 },
  deliveryInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  deliveredBadge: {
    borderRadius: 10,
    backgroundColor: '#DDF7E7',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  deliveredBadgeText: {
    color: '#137A3D',
    fontSize: 10,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  driverBadge: {
    borderRadius: 10,
    backgroundColor: COLORS.background.primary,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  driverBadgeText: {
    color: COLORS.text.secondary,
    fontSize: 10,
    fontWeight: TYPOGRAPHY.fontWeight.medium as any,
  },
  total: {
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.bold as any,
    color: COLORS.primary.main,
  },
  detailsBar: {
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: COLORS.background.primary,
  },
  moreAction: {
    marginLeft: 'auto',
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calcOrderCard: {
    backgroundColor: COLORS.surface.primary,
    borderWidth: 1,
    borderColor: COLORS.border.light,
    borderRadius: 14,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    ...THEME.shadows.shadowSm,
  },
  dateFieldWrap: { flex: 1 },
  dateFieldLabel: { fontSize: 10, color: COLORS.text.secondary, marginBottom: 4 },
  dateFieldBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border.medium,
    backgroundColor: COLORS.background.secondary,
  },
  dateFieldBtnText: { color: COLORS.text.primary, fontSize: TYPOGRAPHY.fontSize.md },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.lg },
  errorText: { color: COLORS.error, fontSize: TYPOGRAPHY.fontSize.sm, textAlign: 'center' },
  emptyText: {
    color: COLORS.text.secondary,
    fontSize: TYPOGRAPHY.fontSize.sm,
    textAlign: 'center',
    marginTop: SPACING.lg,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    backgroundColor: COLORS.surface.primary,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: SPACING.lg,
  },
  calcSheet: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: COLORS.surface.primary,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    maxHeight: '92%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border.medium,
    marginBottom: SPACING.md,
  },
  calcHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  calcTitle: {
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.bold as any,
    color: COLORS.text.primary,
  },
  sheetTitle: {
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
    color: COLORS.text.primary,
    marginBottom: SPACING.md,
  },
  calcContent: { flexShrink: 1 },
  calcContentInner: { paddingBottom: SPACING.sm },
  sheetItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  sheetItemText: { fontSize: TYPOGRAPHY.fontSize.md, color: COLORS.text.primary, marginLeft: 12 },
  cancelItem: {
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.border.medium,
    marginTop: SPACING.sm,
  },
  toggleRow: { flexDirection: 'row', gap: 6, marginBottom: SPACING.md },
  toggleBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 9,
    backgroundColor: COLORS.background.primary,
  },
  toggleBtnActive: { backgroundColor: COLORS.primary.dark },
  toggleText: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.medium as any,
    color: COLORS.text.secondary,
  },
  toggleTextActive: {
    color: COLORS.surface.primary,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  dateFieldsRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  dateRow: { flexDirection: 'row', gap: 8, marginBottom: SPACING.md },
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border.medium,
  },
  dateBtnText: { fontSize: TYPOGRAPHY.fontSize.sm, color: COLORS.text.primary },
  calcLabel: { fontSize: 10, color: COLORS.text.secondary, marginBottom: SPACING.xs },
  driverSelect: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border.medium,
    borderRadius: 9,
    backgroundColor: COLORS.surface.primary,
  },
  driverOptions: {
    borderWidth: 1,
    borderColor: COLORS.border.medium,
    borderRadius: 9,
    marginTop: SPACING.xs,
    overflow: 'hidden',
  },
  driverOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.light,
  },
  driverItemText: { fontSize: TYPOGRAPHY.fontSize.sm, color: COLORS.text.primary },
  driverItemTextActive: {
    color: COLORS.primary.main,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  totalsBlock: { marginTop: SPACING.md, paddingTop: SPACING.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  totalLabel: { fontSize: TYPOGRAPHY.fontSize.xs, color: COLORS.text.secondary },
  totalValue: {
    fontSize: TYPOGRAPHY.fontSize.xs,
    color: COLORS.text.primary,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  grandRow: {
    marginTop: 4,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border.light,
  },
  grandLabel: { fontSize: TYPOGRAPHY.fontSize.md, color: COLORS.text.primary },
  grandValue: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    color: COLORS.primary.main,
    fontWeight: TYPOGRAPHY.fontWeight.bold as any,
  },
  ordersHeading: {
    fontSize: 9,
    letterSpacing: 0.6,
    color: COLORS.text.secondary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
});

export default DeliveredOrdersScreen;
