import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import MaterialIcon from '../lib/Icon';
import { supabase } from '../lib/supabase';
import { COLORS, TYPOGRAPHY, SPACING } from '../theme';

type Props = { orderId: string | null; visible: boolean; onClose: () => void };

type OrderRow = {
  id: string;
  order_number: string | null;
  order_seq: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  customer_address?: string | null;
  delivery_city: string | null;
  delivery_notes: string | null;
  status: string | null;
  total_amount: number | null;
  delivery_fee: number | null;
  payment_status: string | null;
  payment_method: string | null;
  created_at: string | null;
  delivered_at: string | null;
  driver_id: string | null;
  branch_id: string | null;
  table_id: string | null;
  order_type?: string | null;
};
type OrderItem = {
  id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  special_instructions: string | null;
};

const OrderDetailsModal = ({ orderId, visible, onClose }: Props) => {
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [driverName, setDriverName] = useState<string | null>(null);
  const [branchName, setBranchName] = useState<string | null>(null);
  const [tableNumber, setTableNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !orderId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      setOrder(null);
      setItems([]);
      setDriverName(null);
      setBranchName(null);
      setTableNumber(null);
      try {
        const { data: o, error: oErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle();
        if (oErr) throw oErr;
        if (cancelled) return;
        setOrder(o as OrderRow);

        const { data: it, error: iErr } = await supabase
          .from('order_items')
          .select('*')
          .eq('order_id', orderId)
          .order('created_at', { ascending: true });
        if (iErr) throw iErr;
        if (cancelled) return;
        setItems((it ?? []) as OrderItem[]);

        if (o?.driver_id) {
          const { data: emp, error: empError } = await supabase
            .from('employees')
            .select('first_name, last_name')
            .eq('id', o.driver_id)
            .maybeSingle();
          if (empError) throw empError;
          if (!cancelled && emp)
            setDriverName(`${emp.first_name ?? ''} ${emp.last_name ?? ''}`.trim() || 'Driver');
        }
        if (o?.branch_id) {
          const { data: branch, error: branchError } = await supabase
            .from('branches')
            .select('name')
            .eq('id', o.branch_id)
            .maybeSingle();
          if (branchError) throw branchError;
          if (!cancelled && branch?.name) setBranchName(branch.name);
        }
        if (o?.table_id) {
          const { data: table, error: tableError } = await supabase
            .from('tables')
            .select('table_number')
            .eq('id', o.table_id)
            .maybeSingle();
          if (tableError) throw tableError;
          if (!cancelled && table?.table_number != null) setTableNumber(String(table.table_number));
        }
      } catch (e: any) {
        if (!cancelled) setError(e.message || 'Failed to load order');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId, visible]);

  const number = order?.order_seq
    ? `#${order.order_seq}`
    : order?.order_number || order?.id?.slice(0, 8);
  const subtotal = items.reduce((s, i) => s + Number(i.total_price ?? 0), 0);
  const deliveryFee = Number(order?.delivery_fee ?? 0);
  const address = order?.delivery_address || order?.customer_address;
  const orderType =
    order?.order_type || (order?.table_id ? 'Dine in' : address ? 'Delivery' : 'Takeout');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          {loading ? (
            <ActivityIndicator
              color={COLORS.primary.main}
              style={{ paddingVertical: SPACING.xl }}
            />
          ) : error ? (
            <Text style={styles.error}>{error}</Text>
          ) : !order ? (
            <Text style={styles.muted}>No data</Text>
          ) : (
            <ScrollView style={styles.detailsScroll} contentContainerStyle={styles.detailsContent}>
              <Text style={styles.orderNumber}>Order {number}</Text>
              <View style={styles.orderMeta}>
                <Text style={styles.metaText}>{order.customer_name || 'Customer'}</Text>
                {!!branchName && <Text style={styles.metaText}>{branchName}</Text>}
                <Text style={styles.metaText}>
                  {order.delivered_at || order.created_at
                    ? new Date(order.delivered_at || order.created_at!).toLocaleString()
                    : '—'}
                </Text>
              </View>
              <View style={styles.infoRows}>
                <Row k="Type" v={tableNumber ? `Dine in · Table ${tableNumber}` : orderType} />
                <Row k="Customer" v={order.customer_name || '—'} />
                <Row k="Phone" v={order.customer_phone || '—'} />
                {!!address && (
                  <Row
                    k="Address"
                    v={[address, order.delivery_city, order.delivery_notes]
                      .filter(Boolean)
                      .join(', ')}
                  />
                )}
                <Row k="Driver" v={driverName || (order.driver_id ? 'Assigned' : 'Unassigned')} />
              </View>

              <View style={styles.itemTable}>
                <View style={[styles.itemTableRow, styles.itemTableHeader]}>
                  <Text style={[styles.itemCell, styles.itemNameCell, styles.tableHeaderText]}>
                    Item
                  </Text>
                  <Text style={[styles.itemCell, styles.qtyCell, styles.tableHeaderText]}>Qty</Text>
                  <Text style={[styles.itemCell, styles.priceCell, styles.tableHeaderText]}>
                    Price
                  </Text>
                  <Text style={[styles.itemCell, styles.priceCell, styles.tableHeaderText]}>
                    Total
                  </Text>
                </View>
                {items.map((item) => (
                  <View key={item.id} style={styles.itemTableRow}>
                    <Text style={[styles.itemCell, styles.itemNameCell]}>{item.product_name}</Text>
                    <Text style={[styles.itemCell, styles.qtyCell]}>{item.quantity}</Text>
                    <Text style={[styles.itemCell, styles.priceCell]}>
                      ${Number(item.unit_price ?? 0).toFixed(2)}
                    </Text>
                    <Text style={[styles.itemCell, styles.priceCell]}>
                      ${Number(item.total_price ?? 0).toFixed(2)}
                    </Text>
                  </View>
                ))}
                {items.length === 0 && <Text style={styles.muted}>No items</Text>}
              </View>

              <View style={styles.totalsBlock}>
                <Row k="Order price" v={`$${subtotal.toFixed(2)}`} />
                <Row k="Delivery price" v={`$${deliveryFee.toFixed(2)}`} />
                <Row
                  k="TOTAL"
                  v={`$${Number(order.total_amount ?? subtotal + deliveryFee).toFixed(2)}`}
                  bold
                />
              </View>
            </ScrollView>
          )}
          <TouchableOpacity style={styles.closeButton} onPress={onClose} accessibilityRole="button">
            <Text style={styles.closeButtonText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const Row = ({ k, v, bold }: { k: string; v: string; bold?: boolean }) => (
  <View style={styles.kv}>
    <Text style={styles.kvKey}>{k}</Text>
    <Text style={[styles.kvVal, bold && styles.kvTotal, bold && styles.kvTotalValue]}>{v}</Text>
  </View>
);

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.surface.primary,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
    maxHeight: '90%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border.medium,
    marginBottom: SPACING.md,
  },
  detailsScroll: { flexShrink: 1 },
  detailsContent: { paddingBottom: SPACING.md },
  orderNumber: {
    textAlign: 'center',
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.bold as any,
    color: COLORS.text.primary,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: COLORS.border.medium,
  },
  orderMeta: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: COLORS.border.medium,
  },
  metaText: { color: COLORS.text.primary, fontSize: TYPOGRAPHY.fontSize.xs, lineHeight: 20 },
  infoRows: { paddingVertical: SPACING.sm },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingVertical: 5,
  },
  kvKey: { color: COLORS.text.primary, fontSize: TYPOGRAPHY.fontSize.xs },
  kvVal: {
    color: COLORS.text.primary,
    fontSize: TYPOGRAPHY.fontSize.xs,
    flexShrink: 1,
    textAlign: 'right',
  },
  kvTotal: { fontSize: TYPOGRAPHY.fontSize.lg },
  kvTotalValue: { fontWeight: TYPOGRAPHY.fontWeight.bold as any },
  itemTable: { borderWidth: 1, borderColor: COLORS.text.primary, marginTop: SPACING.xs },
  itemTableRow: {
    flexDirection: 'row',
    minHeight: 34,
    borderBottomWidth: 1,
    borderColor: COLORS.border.medium,
  },
  itemTableHeader: { backgroundColor: COLORS.background.primary },
  itemCell: {
    color: COLORS.text.primary,
    fontSize: 10,
    paddingHorizontal: 4,
    paddingVertical: 7,
    borderRightWidth: 1,
    borderColor: COLORS.border.medium,
  },
  itemNameCell: { flex: 1, minWidth: 80 },
  qtyCell: { width: 34, textAlign: 'center' },
  priceCell: { width: 54, textAlign: 'right' },
  tableHeaderText: { fontWeight: TYPOGRAPHY.fontWeight.bold as any, textAlign: 'center' },
  totalsBlock: { marginTop: SPACING.md, paddingTop: SPACING.xs },
  closeButton: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: COLORS.primary.main,
    marginTop: SPACING.sm,
  },
  closeButtonText: {
    color: COLORS.surface.primary,
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  error: { color: COLORS.error, textAlign: 'center', paddingVertical: SPACING.xl },
  muted: {
    color: COLORS.text.secondary,
    fontSize: TYPOGRAPHY.fontSize.sm,
    paddingVertical: SPACING.md,
  },
});

export default OrderDetailsModal;
