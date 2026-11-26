import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { COLORS } from '../../styles/colors';
import AppIcon from '../../components/AppIcon';
import { transporterSubscriptionAPI } from '../../api';
import { getApiBaseUrl, getApiHost } from '../../config/api';
import { getExternalBrowserHost } from '../../config/apiHost';
import { useAuth } from '../../context/AuthContext';
import { LoadingSpinner } from '../../components/SharedComponents';

/**
 * Transporter subscription screen.
 *
 * Transporters buy coverage + search visibility:
 *   Silver   → 10 cities / 25 KM / 5 vehicle types / Top 3
 *   Gold     → 20 cities / 35 KM / 10 vehicle types / Top 2
 *   Platinum → 35 cities / 75 KM / 25 vehicle types / Top 1
 *
 * Plans are priced per Monthly / Quarterly / Yearly cycle by the admin.
 */

const TIER_STYLES = {
  silver: { colors: ['#94A3B8', '#64748B'], icon: 'medal' },
  gold: { colors: ['#F59E0B', '#D97706'], icon: 'trophy' },
  platinum: { colors: ['#6366F1', '#4338CA'], icon: 'gem' },
};
const DEFAULT_TIER_STYLE = { colors: ['#2563EB', '#7C3AED'], icon: 'medal' };

const CYCLE_TABS = [
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'yearly', label: 'Yearly' },
];

const tierStyle = (tier) => TIER_STYLES[String(tier || '').toLowerCase()] || DEFAULT_TIER_STYLE;

const fmtDate = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';

const coverageRows = (coverage = {}) => [
  {
    icon: 'city',
    label: 'Service cities',
    value: coverage.max_service_cities ? `Up to ${coverage.max_service_cities}` : 'Unlimited',
  },
  {
    icon: 'location',
    label: 'Service radius',
    value: coverage.max_radius_km ? `Up to ${coverage.max_radius_km} KM` : 'Unlimited',
  },
  {
    icon: 'truck',
    label: 'Vehicle types',
    value: coverage.max_vehicle_types ? `Up to ${coverage.max_vehicle_types}` : 'Unlimited',
  },
];

const TransporterSubscriptionScreen = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState(null);
  const [plansByCycle, setPlansByCycle] = useState({});
  const [enabled, setEnabled] = useState(true);
  const [testMode, setTestMode] = useState(false);
  const [cycle, setCycle] = useState('monthly');
  const [payments, setPayments] = useState([]);
  const [busyPlanId, setBusyPlanId] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const load = useCallback(async () => {
    try {
      const [statusRes, plansRes, paymentsRes] = await Promise.all([
        transporterSubscriptionAPI.getStatus(),
        transporterSubscriptionAPI.getPlans(),
        transporterSubscriptionAPI.getPayments(),
      ]);

      setStatus(statusRes.data?.data || null);

      const plansData = plansRes.data?.data || {};
      setPlansByCycle(plansData.plans_by_cycle || {});
      setEnabled(plansData.enabled !== false);
      setTestMode(plansData.payment_test_mode === true);

      // Default the tab to the cycle the transporter is currently on.
      const activeCycle = statusRes.data?.data?.subscription?.billing_cycle;
      if (activeCycle && CYCLE_TABS.some((c) => c.key === activeCycle)) {
        setCycle((prev) => (prev === 'monthly' ? activeCycle : prev));
      }

      setPayments(paymentsRes.data?.data || []);
      setLoadError(null);
    } catch (e) {
      // Never show an empty catalogue when the request itself failed — it
      // reads as "no plans", which is wrong and misleading.
      setLoadError(
        e.response?.status === 401
          ? 'Your session has expired. Please sign in again to load your plans.'
          : 'Could not load plans. Pull down to try again.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Refetch every time the screen gains focus so admin price/limit changes
  // are picked up without needing to kill the app (a mounted screen would
  // otherwise keep the payload it loaded the first time).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  /**
   * Opens the server-rendered GST invoice in the browser, where the user can
   * print or save it as PDF. The browser can't reach the app-only localhost
   * tunnel, so swap in the LAN IP (same approach as the customer screens).
   */
  const openInvoice = async (payment) => {
    if (!(Number(payment.amount) > 0)) {
      return;
    }

    try {
      const token = await AsyncStorage.getItem('auth_token');
      const appHost = getApiHost();
      const browserHost = appHost === 'localhost' ? await getExternalBrowserHost() : appHost;
      const browserBase = getApiBaseUrl().replace(`://${appHost}:`, `://${browserHost}:`);

      await Linking.openURL(
        `${browserBase}/api/transporter/subscription/payments/${payment.id}/invoice?token=${token}`,
      );
    } catch (e) {
      Alert.alert('Could not open invoice', 'Please try again in a moment.');
    }
  };

  const handlePurchase = async (plan) => {
    setBusyPlanId(plan.id);
    try {
      // 1) Create the Razorpay order on our server
      const orderRes = await transporterSubscriptionAPI.createOrder(plan.id);
      const order = orderRes.data?.data;
      if (!order?.order_id) {
        throw new Error(orderRes.data?.message || 'Could not create the payment order.');
      }

      // 2) TEST MODE: the server simulates the payment — no gateway/SDK needed
      if (order.test_mode) {
        const res = await transporterSubscriptionAPI.verifyPayment({
          razorpay_order_id: order.order_id,
          razorpay_payment_id: `test_pay_${Date.now()}`,
          razorpay_signature: 'test_signature',
          plan_id: plan.id,
        });
        Alert.alert(
          '🧪 Test Mode — Plan Activated',
          res.data?.message || `${plan.name} activated. No real payment was charged.`,
        );
        await load();
        return;
      }

      // 3) Open Razorpay checkout through the native SDK when available
      let RazorpayCheckout;
      try {
        RazorpayCheckout = require('react-native-razorpay').default;
      } catch (e) {
        RazorpayCheckout = null;
      }

      if (!RazorpayCheckout) {
        Alert.alert(
          'Payment Unavailable',
          `The payment module is not installed in this build.\n\nPlan: ${plan.name} — ${plan.billing_cycle_label} — ${plan.price_display}\nOrder ID: ${order.order_id}\n\nPlease update the app or contact support.`,
        );
        return;
      }

      const options = {
        key: order.razorpay_key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'iDOT Transport',
        description: `${plan.name} transporter plan (${plan.billing_cycle_label})`,
        order_id: order.order_id,
        prefill: { contact: user?.mobile || '', name: user?.name || '' },
        theme: { color: '#2563EB' },
      };

      RazorpayCheckout.open(options)
        .then(async (payment) => {
          // 3) Verify on the server → activates the transporter plan
          try {
            const verifyRes = await transporterSubscriptionAPI.verifyPayment({
              razorpay_order_id: payment.razorpay_order_id,
              razorpay_payment_id: payment.razorpay_payment_id,
              razorpay_signature: payment.razorpay_signature,
              plan_id: plan.id,
            });
            Alert.alert(
              '✅ Plan Activated',
              verifyRes.data?.message || `${plan.name} transporter plan is now active!`,
            );
            await load();
          } catch (e) {
            Alert.alert(
              'Payment Received',
              'We received your payment but activation needs a moment. Please pull to refresh in a minute.',
            );
          }
        })
        .catch((err) => {
          if (err?.code !== 'PAYMENT_CANCELLED') {
            Alert.alert(
              'Payment Failed',
              err?.description || 'Something went wrong. Please try again.',
            );
          }
        });
    } catch (e) {
      Alert.alert('Error', e.response?.data?.message || e.message || 'Could not start payment.');
    } finally {
      setBusyPlanId(null);
    }
  };

  const confirmPurchase = (plan) => {
    Alert.alert(
      `${plan.name} Plan — ${plan.billing_cycle_label}`,
      `${plan.price_display} for ${plan.validity_days} days\n\n${plan.search_visibility} · ${plan.search_limit_label}\n${plan.coverage.max_service_cities ?? 'Unlimited'} cities · ${plan.coverage.max_radius_km ?? 'Unlimited'} KM radius · ${plan.coverage.max_vehicle_types ?? 'Unlimited'} vehicle types\n\nBuying this replaces your current plan immediately.${testMode ? '\n\n🧪 Test mode: no real payment will be charged.' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: `${testMode ? 'Activate' : 'Pay'} ${plan.price_display}`, onPress: () => handlePurchase(plan) },
      ],
    );
  };

  if (loading) {
    return <LoadingSpinner />;
  }

  const sub = status?.subscription;
  const currentTier = sub?.tier;
  const activePlans = plansByCycle[cycle] || [];


  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Current plan */}
      {sub ? (
        <LinearGradient
          colors={tierStyle(sub.tier).colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.currentCard}
        >
          <View style={styles.currentTopRow}>
            <View>
              <Text style={styles.currentLabel}>CURRENT PLAN</Text>
              <Text style={styles.currentPlan}>
                {tierStyle(sub.tier).icon} {sub.plan_name}
              </Text>
              <Text style={styles.currentCycle}>{sub.billing_cycle_label} cycle</Text>
            </View>
            <View style={styles.visibilityPill}>
              <Text style={styles.visibilityPillText}>{sub.search_visibility}</Text>
            </View>
          </View>

          <View style={styles.currentCoverageRow}>
            {[
              { label: 'Cities', value: sub.coverage?.max_service_cities ?? '∞' },
              { label: 'Radius', value: sub.coverage?.max_radius_km ? `${sub.coverage.max_radius_km} KM` : '∞' },
              { label: 'Vehicles', value: sub.coverage?.max_vehicle_types ?? '∞' },
            ].map((item) => (
              <View key={item.label} style={styles.currentCoverageItem}>
                <Text style={styles.currentCoverageValue}>{item.value}</Text>
                <Text style={styles.currentCoverageLabel}>{item.label}</Text>
              </View>
            ))}
          </View>

          <View style={[styles.searchesRow, styles.iconRow]}>
            <AppIcon
              name={sub.is_unlimited ? 'infinity' : 'search'}
              size={13}
              color="rgba(255,255,255,0.92)"
            />
            <Text style={styles.searchesText}>
              {sub.is_unlimited
                ? 'Unlimited searches'
                : `${sub.remaining_searches} of ${sub.searches_limit} searches left`}
            </Text>
          </View>

          <Text style={styles.currentExpiry}>
            {sub.days_remaining > 0
              ? `Valid for ${sub.days_remaining} more day${sub.days_remaining === 1 ? '' : 's'}`
              : 'Expires today'}{' '}
            · {fmtDate(sub.ends_at)}
          </Text>
        </LinearGradient>
      ) : (
        <View style={styles.noPlanCard}>
          <AppIcon name="medal" size={34} color={COLORS.primary} style={styles.noPlanEmoji} />
          <Text style={styles.noPlanTitle}>No active transporter plan</Text>
          <Text style={styles.noPlanText}>
            Choose a plan below to unlock service coverage and priority placement in customer
            searches.
          </Text>
        </View>
      )}

      {/* Billing cycle tabs */}
      <Text style={styles.sectionTitle}>{sub ? 'Upgrade / Renew' : 'Choose a Plan'}</Text>

      <View style={styles.tabs}>
        {CYCLE_TABS.map((tab) => {
          const active = cycle === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tab, active && styles.tabActive]}
              activeOpacity={0.8}
              onPress={() => setCycle(tab.key)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {testMode && (
        <View style={[styles.banner, styles.iconRow]}>
          <AppIcon name="flask" size={14} color={COLORS.textSecondary} />
          <Text style={styles.bannerText}>
            Test mode: payments are simulated — no money is charged, and these plans are
            flagged as test purchases.
          </Text>
        </View>
      )}

      {!enabled && (
        <View style={[styles.banner, styles.iconRow]}>
          <AppIcon name="info" size={14} color={COLORS.textSecondary} />
          <Text style={styles.bannerText}>
            Plan purchases are temporarily paused. Please check back soon.
          </Text>
        </View>
      )}

      {loadError ? (
        <View style={styles.emptyCard}>
          <AppIcon name="warning" size={30} color={COLORS.danger} style={styles.emptyEmoji} />
          <Text style={styles.emptyText}>{loadError}</Text>
        </View>
      ) : activePlans.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            No {CYCLE_TABS.find((c) => c.key === cycle)?.label.toLowerCase()} plans are available
            right now.
          </Text>
        </View>
      ) : (
        activePlans.map((plan) => {
          const style = tierStyle(plan.tier);
          const isCurrentTier = currentTier === plan.tier;
          const buyDisabled = !enabled || busyPlanId === plan.id;

          return (
            <View key={plan.id} style={[styles.planCard, isCurrentTier && styles.planCardCurrent]}>
              <View style={styles.planHead}>
                <View style={styles.planNameRow}>
                  <AppIcon name={style.icon} size={22} color={style.colors[1]} />
                  <View>
                    <Text style={styles.planName}>{plan.name}</Text>
                    <Text style={styles.planValidity}>
                      {plan.billing_cycle_label} · {plan.validity_days} days
                    </Text>
                  </View>
                </View>
                <Text style={styles.planPrice}>{plan.price_display}</Text>
              </View>

              <View style={styles.badgeRow}>
                <View style={[styles.searchBadge, { backgroundColor: style.colors[0] + '22' }]}>
                  <View style={styles.iconRow}>
                    <AppIcon name="star" size={11} color={style.colors[1]} />
                    <Text style={[styles.searchBadgeText, { color: style.colors[1] }]}>
                      {plan.search_visibility}
                    </Text>
                  </View>
                </View>
                <View style={[styles.searchBadge, styles.searchLimitBadge]}>
                  <View style={styles.iconRow}>
                    <AppIcon name="search" size={11} color={COLORS.textSecondary} />
                    <Text style={styles.searchLimitBadgeText}>{plan.search_limit_label}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.coverageBlock}>
                {coverageRows(plan.coverage).map((row) => (
                  <View key={row.label} style={styles.coverageRow}>
                    <AppIcon name={row.icon} size={13} color={COLORS.textSecondary} />
                    <Text style={styles.coverageLabel}>{row.label}</Text>
                    <Text style={styles.coverageValue}>{row.value}</Text>
                  </View>
                ))}
              </View>

              {isCurrentTier ? (
                <View style={[styles.planBtn, styles.planBtnCurrent]}>
                  <View style={styles.iconRow}>
                    <AppIcon name="check" size={14} color={COLORS.success} />
                    <Text style={[styles.planBtnText, { color: COLORS.success }]}>
                      Current Plan
                    </Text>
                  </View>
                </View>
              ) : buyDisabled ? (
                <View style={[styles.planBtn, styles.planBtnDisabled]}>
                  <Text style={[styles.planBtnText, { color: COLORS.textSecondary }]}>
                    {busyPlanId === plan.id ? 'Please wait…' : 'Currently Unavailable'}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity activeOpacity={0.85} onPress={() => confirmPurchase(plan)}>
                  <LinearGradient
                    colors={style.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.planBtn}
                  >
                    <Text style={styles.planBtnText}>
                      Buy {plan.name} · {plan.price_display}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </View>
          );
        })
      )}

      {/* History */}
      {payments.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Plan History</Text>
          {payments.map((p) => (
            <View key={p.id} style={styles.historyCard}>
              <View style={styles.historyHead}>
                <View style={{ flex: 1 }}>
                  <View style={styles.iconRow}>
                    <AppIcon
                      name={tierStyle(p.tier).icon}
                      size={14}
                      color={tierStyle(p.tier).colors[1]}
                    />
                    <Text style={styles.historyPlan}>
                      {p.plan_name} · {p.billing_cycle_label}
                    </Text>
                  </View>
                  {p.invoice_no ? (
                    <Text style={styles.historyInvoice}>{p.invoice_no}</Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.historyAmount}>₹{Number(p.amount).toFixed(0)}</Text>
                  <Text
                    style={[
                      styles.historyStatus,
                      {
                        color:
                          p.status === 'active'
                            ? COLORS.success
                            : p.status === 'cancelled'
                            ? '#DC2626'
                            : COLORS.textSecondary,
                      },
                    ]}
                  >
                    {p.status}
                  </Text>
                </View>
              </View>
              <Text style={styles.historyMeta}>
                {fmtDate(p.starts_at)} → {fmtDate(p.ends_at)} · {p.search_visibility}
              </Text>
              {p.searches_limit !== undefined && (
                <View style={[styles.historyMeta, styles.iconRow]}> 
                  <AppIcon
                    name={p.is_unlimited ? 'infinity' : 'search'}
                    size={11}
                    color={COLORS.textSecondary}
                  />
                  <Text style={styles.historyMeta}>
                    {p.is_unlimited
                      ? 'Unlimited searches'
                      : `${p.searches_used} of ${p.searches_limit} searches used`}
                  </Text>
                </View>
              )}

              {Number(p.amount) > 0 && (
                <TouchableOpacity
                  style={styles.invoiceBtn}
                  activeOpacity={0.85}
                  onPress={() => openInvoice(p)}
                >
                  <View style={styles.iconRow}>
                    <AppIcon name="receipt" size={13} color={COLORS.primary} />
                    <Text style={styles.invoiceBtnText}>View / Download Invoice</Text>
                  </View>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </>
      )}

      <View style={[styles.iconRow, styles.footerRow]}>
        <AppIcon name="shield" size={12} color={COLORS.textSecondary} />
        <Text style={styles.footerNote}>
          Payments secured by Razorpay · UPI, Cards, NetBanking &amp; Wallets accepted
        </Text>
      </View>
      <View style={{ height: 24 }} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0F4F8' },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerRow: {
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  content: { padding: 16, paddingBottom: 24 },

  // Current plan
  currentCard: { borderRadius: 20, padding: 20, marginBottom: 22 },
  currentTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  currentLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  currentPlan: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 2 },
  currentCycle: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5, marginTop: 2 },
  visibilityPill: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  visibilityPillText: { color: '#fff', fontSize: 11.5, fontWeight: '800' },
  currentCoverageRow: {
    flexDirection: 'row',
    marginTop: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 14,
    paddingVertical: 10,
  },
  currentCoverageItem: { flex: 1, alignItems: 'center' },
  currentCoverageValue: { color: '#fff', fontSize: 16, fontWeight: '800' },
  currentCoverageLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 1 },
  currentExpiry: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 8 },
  searchesRow: {
    marginTop: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: 'center',
  },
  searchesText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },

  // No plan
  noPlanCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 22,
    borderWidth: 1.5,
    borderColor: '#FDE68A',
  },
  noPlanEmoji: { fontSize: 34, marginBottom: 8 },
  noPlanTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  noPlanText: {
    fontSize: 13.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 19,
  },

  sectionTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: 12 },

  // Cycle tabs
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 14,
  },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center' },
  tabActive: {
    backgroundColor: COLORS.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  tabText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  tabTextActive: { color: COLORS.primary },

  banner: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  bannerText: { fontSize: 12.5, color: '#92400E', textAlign: 'center' },

  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
  },
  emptyText: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 19 },
  emptyEmoji: { fontSize: 26, marginBottom: 6 },

  // Plan cards
  planCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  planCardCurrent: { borderWidth: 2, borderColor: COLORS.success },
  planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planNameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  planEmoji: { fontSize: 26 },
  planName: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  planValidity: { fontSize: 12, color: COLORS.textSecondary, marginTop: 1 },
  planPrice: { fontSize: 20, fontWeight: '800', color: COLORS.primary },

  badgeRow: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  searchBadge: {
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  searchBadgeText: { fontSize: 12, fontWeight: '800' },
  searchLimitBadge: { backgroundColor: '#F1F5F9' },
  searchLimitBadgeText: { fontSize: 12, fontWeight: '800', color: '#334155' },

  coverageBlock: {
    marginTop: 12,
    marginBottom: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  coverageRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  coverageIcon: { fontSize: 13, width: 22 },
  coverageLabel: { flex: 1, fontSize: 13, color: COLORS.textSecondary },
  coverageValue: { fontSize: 13, fontWeight: '700', color: COLORS.text },

  planBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  planBtnCurrent: { backgroundColor: '#ECFDF5' },
  planBtnDisabled: { backgroundColor: '#F3F4F6' },
  planBtnText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },

  // History
  invoiceBtn: {
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  invoiceBtnText: { color: COLORS.primary, fontSize: 12.5, fontWeight: '800' },

  historyCard: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  historyHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  historyPlan: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  historyInvoice: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontFamily: 'monospace',
  },
  historyAmount: { fontSize: 15.5, fontWeight: '800', color: COLORS.primary },
  historyStatus: { fontSize: 11, fontWeight: '700', marginTop: 2, textTransform: 'capitalize' },
  historyMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 8 },

  footerNote: {
    textAlign: 'center',
    fontSize: 11.5,
    color: COLORS.placeholder,
    marginTop: 14,
  },
});

export default TransporterSubscriptionScreen;
