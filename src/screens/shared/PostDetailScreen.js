import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { COLORS } from '../../styles/colors';
import AppIcon, { IconLabel } from '../../components/AppIcon';
import { postAPI } from '../../api';
import { LoadingSpinner } from '../../components/SharedComponents';
import { useAuth } from '../../context/AuthContext';
import { formatDate, formatDateTime, confirmAlert } from '../../utils/helpers';

const PostDetailScreen = ({ route, navigation }) => {
  const { postId } = route.params;
  const { user } = useAuth();

  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadPost = useCallback(async () => {
    try {
      const res = await postAPI.getDetails(postId);
      setPost(res.data?.data || null);
    } catch (error) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to load the post.');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPost();
    setRefreshing(false);
  };

  const handleUnlock = async () => {
    setUnlocking(true);
    try {
      await postAPI.unlockContact(postId);
      await loadPost();
    } catch (error) {
      const message =
        error.response?.data?.message ||
        'Could not unlock the contact details. Please try again.';
      Alert.alert('Unlock failed', message);
    } finally {
      setUnlocking(false);
    }
  };

  const handleToggle = async () => {
    setBusy(true);
    try {
      await postAPI.toggleStatus(postId);
      await loadPost();
    } catch (error) {
      Alert.alert('Error', error.response?.data?.message || 'Could not update the post.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirmAlert(
      'Delete post?',
      'This post will be removed permanently from the listings.',
    );
    if (!ok) return;

    setBusy(true);
    try {
      await postAPI.remove(postId);
      navigation.goBack();
    } catch (error) {
      Alert.alert('Error', error.response?.data?.message || 'Could not delete the post.');
    } finally {
      setBusy(false);
    }
  };

  const openDialer = (mobile) => {
    if (!mobile) return;
    Linking.openURL(`tel:${mobile}`).catch(() =>
      Alert.alert('Error', 'Could not open the dialer.'),
    );
  };

  const openEmail = (email) => {
    if (!email) return;
    Linking.openURL(`mailto:${email}`).catch(() =>
      Alert.alert('Error', 'Could not open the mail app.'),
    );
  };

  if (loading) return <LoadingSpinner />;
  if (!post) return null;

  const isVehicle = post.post_type === 'vehicle';
  const contact = post.contact;
  const destinations =
    Array.isArray(post.to_locations) && post.to_locations.length > 0
      ? post.to_locations
          .map((stop) => stop.address)
          .filter(Boolean)
      : post.to_location_address
      ? [post.to_location_address]
      : [];

  const detailRows = [
    { label: 'Vehicle Type', value: post.vehicle_type?.name, icon: 'truck' },
    { label: 'Goods', value: post.goods_name, icon: 'package' },
    {
      label: isVehicle ? 'Date' : 'Delivery Date',
      value: post.post_date ? formatDate(post.post_date) : null,
      icon: 'calendar',
    },
    { label: 'Posted On', value: formatDate(post.created_at), icon: 'clock' },
    { label: 'Views', value: `${post.views_count || 0}`, icon: 'target' },
  ].filter((row) => row.value);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* Hero */}
      <LinearGradient colors={['#2563EB', '#1E40AF']} style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroPill}>
            <AppIcon
              name={isVehicle ? 'truck' : 'package'}
              size={13}
              color={COLORS.white}
            />
            <Text style={styles.heroPillText}>{isVehicle ? 'Vehicle' : 'Goods'}</Text>
          </View>
          <View
            style={[
              styles.heroStatus,
              post.is_active ? styles.heroStatusActive : styles.heroStatusInactive,
            ]}
          >
            <Text
              style={[
                styles.heroStatusText,
                !post.is_active && styles.heroStatusTextInactive,
              ]}
            >
              {post.is_active ? 'Active' : 'Inactive'}
            </Text>
          </View>
        </View>

        <Text style={styles.heroTitle}>
          {isVehicle ? post.vehicle_type?.name || 'Vehicle Post' : post.goods_name || 'Goods Post'}
        </Text>
        <Text style={styles.heroMeta}>
          Post #{post.id} · by {post.user?.name || 'User'}
        </Text>
      </LinearGradient>

      {/* Route */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <AppIcon name="compass" size={16} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Route</Text>
        </View>

        <View style={styles.routeBlock}>
          <View style={styles.routeSideLabelRow}>
            <AppIcon name="online" size={8} color="#10B981" />
            <Text style={styles.routeSideLabel}>FROM</Text>
          </View>
          <Text style={styles.routeValue}>{post.from_location_address || '—'}</Text>
        </View>

        <View style={styles.stopsWrap}>
          <View style={styles.routeSideLabelRow}>
            <AppIcon name="offline" size={8} color="#EF4444" />
            <Text style={styles.routeSideLabelTo}>TO</Text>
          </View>

          {destinations.length === 0 ? (
            <Text style={styles.routeValue}>—</Text>
          ) : (
            destinations.map((address, index) => (
              <View key={`${address}-${index}`} style={styles.stopRow}>
                <View style={styles.stopBadge}>
                  <Text style={styles.stopBadgeText}>{index + 1}</Text>
                </View>
                <Text style={styles.routeValue}>{address}</Text>
              </View>
            ))
          )}
        </View>
      </View>

      {/* Details */}
      {detailRows.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <AppIcon name="clipboard" size={16} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Post Details</Text>
          </View>
          {detailRows.map((row, index) => (
            <View
              key={row.label}
              style={[styles.infoRow, index === detailRows.length - 1 && styles.infoRowLast]}
            >
              <IconLabel icon={row.icon} size={12} textStyle={styles.infoLabel}>
                {row.label}
              </IconLabel>
              <Text style={styles.infoValue}>{row.value}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Description */}
      {post.description ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <AppIcon name="message" size={16} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Description</Text>
          </View>
          <Text style={styles.description}>{post.description}</Text>
        </View>
      ) : null}

      {/* Contact — locked until unlocked */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <AppIcon name="person" size={16} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Contact Person</Text>
          <View style={styles.lockChip}>
            <AppIcon
              name={post.is_contact_unlocked ? 'unlock' : 'lock'}
              size={11}
              color={post.is_contact_unlocked ? COLORS.secondary : COLORS.warning}
            />
          </View>
        </View>

        {post.is_contact_unlocked && contact ? (
          <>
            {contact.name ? (
              <View style={styles.infoRow}>
                <IconLabel icon="person" size={12} textStyle={styles.infoLabel}>
                  Name
                </IconLabel>
                <Text style={styles.infoValue}>{contact.name}</Text>
              </View>
            ) : null}

            {contact.mobile ? (
              <TouchableOpacity
                style={styles.infoRowAction}
                onPress={() => openDialer(contact.mobile)}
                activeOpacity={0.6}
              >
                <IconLabel icon="mobile" size={12} textStyle={styles.infoLabel}>
                  Mobile
                </IconLabel>
                <View style={styles.infoValueAction}>
                  <Text style={[styles.infoValue, styles.linkValue]}>{contact.mobile}</Text>
                  <AppIcon name="phone" size={14} color={COLORS.primary} />
                </View>
              </TouchableOpacity>
            ) : null}

            {contact.email ? (
              <TouchableOpacity
                style={styles.infoRowLast}
                onPress={() => openEmail(contact.email)}
                activeOpacity={0.6}
              >
                <IconLabel icon="email" size={12} textStyle={styles.infoLabel}>
                  Email
                </IconLabel>
                <Text style={[styles.infoValue, styles.linkValue]} numberOfLines={1}>
                  {contact.email}
                </Text>
              </TouchableOpacity>
            ) : null}

            {!contact.name && !contact.mobile && !contact.email && (
              <Text style={styles.emptyText}>No contact details available.</Text>
            )}
          </>
        ) : (
          <View style={styles.lockedBox}>
            <View style={styles.lockedIconWrap}>
              <AppIcon name="lock" size={22} color={COLORS.warning} />
            </View>
            <Text style={styles.lockedTitle}>Contact details are locked</Text>
            <Text style={styles.lockedText}>
              Unlock once to see the contact person, mobile number and email. The unlock
              stays available to you for this post.
            </Text>

            <TouchableOpacity
              style={[styles.unlockBtn, unlocking && styles.unlockBtnDisabled]}
              onPress={handleUnlock}
              disabled={unlocking}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['#F59E0B', '#D97706']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.unlockGradient}
              >
                {unlocking ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <>
                    <AppIcon name="unlock" size={15} color={COLORS.white} />
                    <Text style={styles.unlockText}>Unlock Contact Details</Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
            <Text style={styles.unlockNote}>Uses 1 search credit · Unlocked permanently</Text>
          </View>
        )}
      </View>

      {/* Owner actions */}
      {post.is_owner && (
        <View style={styles.ownerActions}>
          <TouchableOpacity
            style={styles.ownerBtn}
            onPress={() =>
              navigation.navigate('PostForm', { postId: post.id, type: post.post_type })
            }
            disabled={busy}
            activeOpacity={0.8}
          >
            <AppIcon name="pencil" size={15} color={COLORS.primary} />
            <Text style={[styles.ownerBtnText, { color: COLORS.primary }]}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.ownerBtn}
            onPress={handleToggle}
            disabled={busy}
            activeOpacity={0.8}
          >
            <AppIcon
              name="power"
              size={15}
              color={post.is_active ? COLORS.warning : COLORS.secondary}
            />
            <Text
              style={[
                styles.ownerBtnText,
                { color: post.is_active ? COLORS.warning : COLORS.secondary },
              ]}
            >
              {post.is_active ? 'Deactivate' : 'Activate'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.ownerBtn}
            onPress={handleDelete}
            disabled={busy}
            activeOpacity={0.8}
          >
            <AppIcon name="trash" size={15} color={COLORS.danger} />
            <Text style={[styles.ownerBtnText, { color: COLORS.danger }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0F4F8' },
  content: { padding: 16, paddingBottom: 32 },

  hero: { borderRadius: 18, padding: 18, marginBottom: 14 },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  heroPillText: { fontSize: 11.5, fontWeight: '800', color: COLORS.white },
  heroStatus: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  heroStatusActive: { backgroundColor: '#D1FAE5' },
  heroStatusInactive: { backgroundColor: 'rgba(0,0,0,0.22)' },
  heroStatusText: { fontSize: 10.5, fontWeight: '800', color: '#065F46' },
  heroStatusTextInactive: { color: COLORS.white },
  heroTitle: { fontSize: 21, fontWeight: '800', color: COLORS.white },
  heroMeta: {
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.78)',
    marginTop: 4,
    fontWeight: '500',
  },

  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray100,
  },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: COLORS.text },
  lockChip: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.gray50,
    alignItems: 'center',
    justifyContent: 'center',
  },

  routeBlock: { backgroundColor: '#F8FAFC', borderRadius: 12, padding: 10 },
  routeSideLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  routeSideLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#16A34A',
    letterSpacing: 0.5,
  },
  routeSideLabelTo: {
    fontSize: 10,
    fontWeight: '800',
    color: '#DC2626',
    letterSpacing: 0.5,
  },
  routeValue: { flex: 1, fontSize: 13, fontWeight: '600', color: COLORS.text, lineHeight: 18 },

  stopsWrap: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
    gap: 6,
  },
  stopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  stopBadge: {
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stopBadgeText: { fontSize: 9.5, fontWeight: '800', color: COLORS.primary },

  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray50,
  },
  infoRowAction: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.gray50,
  },
  infoRowLast: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
  },
  infoLabel: { fontSize: 13, color: COLORS.textSecondary, fontWeight: '500' },
  infoValue: {
    flex: 1,
    fontSize: 14,
    color: COLORS.text,
    fontWeight: '600',
    textAlign: 'right',
  },
  infoValueAction: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  linkValue: { color: COLORS.primary },

  description: {
    fontSize: 14,
    color: COLORS.text,
    lineHeight: 21,
    backgroundColor: COLORS.gray50,
    borderRadius: 10,
    padding: 12,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 8,
  },

  lockedBox: { alignItems: 'center', paddingVertical: 8 },
  lockedIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  lockedTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  lockedText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 5,
    paddingHorizontal: 6,
  },
  unlockBtn: { borderRadius: 12, overflow: 'hidden', marginTop: 14, alignSelf: 'stretch' },
  unlockBtnDisabled: { opacity: 0.7 },
  unlockGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
  },
  unlockText: { color: COLORS.white, fontSize: 14.5, fontWeight: '800' },
  unlockNote: {
    fontSize: 11,
    color: COLORS.textLight,
    marginTop: 7,
    fontStyle: 'italic',
  },

  ownerActions: { flexDirection: 'row', gap: 10 },
  ownerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ownerBtnText: { fontSize: 12.5, fontWeight: '700' },
});

export default PostDetailScreen;
