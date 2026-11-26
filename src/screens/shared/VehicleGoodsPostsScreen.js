import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { COLORS } from '../../styles/colors';
import AppIcon from '../../components/AppIcon';
import { postAPI } from '../../api';
import { EmptyState, LoadingSpinner } from '../../components/SharedComponents';
import { useAuth } from '../../context/AuthContext';
import { formatDate, confirmAlert } from '../../utils/helpers';

const PER_PAGE = 20;

const VehicleGoodsPostsScreen = ({ navigation }) => {
  const { user } = useAuth();
  const isTransporter = user?.role === 'transporter';

  // Customers can only post goods, so the Vehicle tab is theirs to read only.
  const [type, setType] = useState('goods');
  const [scope, setScope] = useState('all');
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [busyId, setBusyId] = useState(null);

  // Per tab results ({ list, page, lastPage }), so switching is instant.
  const cacheRef = useRef({});
  const requestIdRef = useRef(0);
  const postsRef = useRef([]);

  const setList = useCallback((list) => {
    postsRef.current = list;
    setPosts(list);
  }, []);

  const fetchPage = useCallback(async (postType, postScope, pageNum = 1) => {
    const response = await postAPI.list({
      post_type: postType,
      scope: postScope,
      per_page: PER_PAGE,
      page: pageNum,
    });
    const data = response.data?.data || {};
    return {
      list: data.data || [],
      page: data.current_page || pageNum,
      lastPage: data.last_page || 1,
    };
  }, []);

  const loadPosts = useCallback(
    async ({ silent = false, pageNum = 1, append = false } = {}) => {
      const key = `${type}:${scope}`;
      const cached = cacheRef.current[key];
      const requestId = ++requestIdRef.current;

      if (append) {
        setLoadingMore(true);
      } else if (cached) {
        // Show what we already have, then refresh in the background.
        setList(cached.list);
        setPage(cached.page);
        setLastPage(cached.lastPage);
        setLoading(false);
      } else if (!silent) {
        setLoading(true);
      }

      try {
        const result = await fetchPage(type, scope, pageNum);
        if (requestId !== requestIdRef.current) return;

        const list = append ? [...postsRef.current, ...result.list] : result.list;

        cacheRef.current[key] = { list, page: result.page, lastPage: result.lastPage };
        setList(list);
        setPage(result.page);
        setLastPage(result.lastPage);

        // Warm the other tab so its first tap has no wait.
        const otherType = type === 'vehicle' ? 'goods' : 'vehicle';
        const otherKey = `${otherType}:${scope}`;
        if (!append && !cacheRef.current[otherKey]) {
          fetchPage(otherType, scope, 1)
            .then((other) => {
              if (requestId === requestIdRef.current) {
                cacheRef.current[otherKey] = other;
              }
            })
            .catch(() => {});
        }
      } catch {
        if (requestId !== requestIdRef.current) return;
        if (!append && !cached) setList([]);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [type, scope, fetchPage, setList],
  );

  // Swap tabs without ever showing the previous tab's cards.
  const changeType = useCallback(
    (nextType) => {
      if (nextType === type) return;
      const cached = cacheRef.current[`${nextType}:${scope}`];
      setList(cached?.list || []);
      setPage(cached?.page || 1);
      setLastPage(cached?.lastPage || 1);
      if (!cached) setLoading(true);
      setType(nextType);
    },
    [type, scope, setList],
  );

  // "My Posts" lives in the navigation header, right of the screen title.
  const changeScope = useCallback(() => {
    const nextScope = scope === 'mine' ? 'all' : 'mine';
    const cached = cacheRef.current[`${type}:${nextScope}`];
    setList(cached?.list || []);
    setPage(cached?.page || 1);
    setLastPage(cached?.lastPage || 1);
    if (!cached) setLoading(true);
    setScope(nextScope);
  }, [type, scope, setList]);

  // Next page when the list nears the end.
  const loadMore = useCallback(() => {
    if (loading || loadingMore || refreshing) return;
    if (postsRef.current.length === 0 || page >= lastPage) return;
    loadPosts({ append: true, pageNum: page + 1, silent: true });
  }, [loading, loadingMore, refreshing, page, lastPage, loadPosts]);

  useFocusEffect(
    useCallback(() => {
      loadPosts();
    }, [loadPosts]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          style={[styles.headerBtn, scope === 'mine' && styles.headerBtnActive]}
          onPress={changeScope}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <AppIcon
            name="person"
            size={12}
            color={scope === 'mine' ? COLORS.primary : COLORS.white}
          />
          <Text
            style={[styles.headerBtnText, scope === 'mine' && styles.headerBtnTextActive]}
          >
            My Posts
          </Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, scope, changeScope]);

  const onRefresh = () => {
    setRefreshing(true);
    loadPosts({ silent: true });
  };

  const destinationsOf = (post) => {
    if (Array.isArray(post.to_locations) && post.to_locations.length > 0) {
      return post.to_locations.map((stop) => stop.address).filter(Boolean);
    }
    return post.to_location_address ? [post.to_location_address] : [];
  };

  // Owner actions patch the loaded list in place, so pagination and the
  // scroll position are not thrown away by a full reload.
  const replaceLoaded = useCallback(
    (updater) => {
      const next = updater(postsRef.current);
      setList(next);
      const key = `${type}:${scope}`;
      if (cacheRef.current[key]) {
        cacheRef.current[key] = { ...cacheRef.current[key], list: next };
      }
    },
    [type, scope, setList],
  );

  const handleToggle = async (post) => {
    setBusyId(post.id);
    try {
      const response = await postAPI.toggleStatus(post.id);
      const isActive = response.data?.data?.is_active;
      replaceLoaded((list) =>
        list.map((item) =>
          item.id === post.id
            ? { ...item, is_active: typeof isActive === 'boolean' ? isActive : !item.is_active }
            : item,
        ),
      );
    } catch (error) {
      Alert.alert('Error', error.response?.data?.message || 'Could not update the post.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (post) => {
    const ok = await confirmAlert(
      'Delete post?',
      'This post will be removed permanently from the listings.',
    );
    if (!ok) return;

    setBusyId(post.id);
    try {
      await postAPI.remove(post.id);
      replaceLoaded((list) => list.filter((item) => item.id !== post.id));
    } catch (error) {
      Alert.alert('Error', error.response?.data?.message || 'Could not delete the post.');
    } finally {
      setBusyId(null);
    }
  };

  const renderPost = ({ item }) => {
    const isVehicle = item.post_type === 'vehicle';
    const destinations = destinationsOf(item);
    const title = isVehicle
      ? item.vehicle_type?.name || 'Vehicle available'
      : item.goods_name || 'Goods';

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => navigation.navigate('PostDetail', { postId: item.id })}
        activeOpacity={0.75}
      >
        <View style={styles.cardTop}>
          <View
            style={[
              styles.typePill,
              isVehicle ? styles.typePillVehicle : styles.typePillGoods,
            ]}
          >
            <AppIcon
              name={isVehicle ? 'truck' : 'package'}
              size={12}
              color={isVehicle ? COLORS.primaryDark : '#047857'}
            />
            <Text
              style={[
                styles.typePillText,
                { color: isVehicle ? COLORS.primaryDark : '#047857' },
              ]}
            >
              {isVehicle ? 'Vehicle' : 'Goods'}
            </Text>
          </View>

          {item.is_owner && (
            <View style={styles.cardTopRight}>
              <View style={styles.mineChip}>
                <Text style={styles.mineChipText}>Mine</Text>
              </View>
            </View>
          )}
        </View>

        <Text style={styles.cardTitle} numberOfLines={1}>
          {title}
        </Text>

        <View style={styles.routeRow}>
          <View style={styles.routeLeg}>
            <Text style={styles.routeLabel}>FROM</Text>
            <Text style={styles.routeValue} numberOfLines={1}>
              {item.from_location_address || '—'}
            </Text>
          </View>
          <AppIcon name="arrowRight" size={14} color={COLORS.primary} />
          <View style={styles.routeLeg}>
            <Text style={styles.routeLabelTo}>TO</Text>
            <Text style={styles.routeValue} numberOfLines={1}>
              {destinations[0] || '—'}
              {destinations.length > 1 ? `  +${destinations.length - 1}` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.footerMeta}>
            {item.post_date ? (
              <View style={styles.footerItem}>
                <AppIcon name="calendar" size={12} color={COLORS.textSecondary} />
                <Text style={styles.footerText}>{formatDate(item.post_date)}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.viewLink}>
            <Text style={styles.viewLinkText}>View</Text>
            <AppIcon name="chevronRight" size={13} color={COLORS.primary} />
          </View>
        </View>

        {item.is_owner && (
          <View style={styles.ownerActions}>
            <TouchableOpacity
              style={styles.ownerAction}
              onPress={() =>
                navigation.navigate('PostForm', { postId: item.id, type: item.post_type })
              }
              activeOpacity={0.7}
            >
              <AppIcon name="pencil" size={13} color={COLORS.primary} />
              <Text style={styles.ownerActionText}>Edit</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.ownerAction}
              onPress={() => handleToggle(item)}
              activeOpacity={0.7}
              disabled={busyId === item.id}
            >
              <AppIcon
                name="power"
                size={13}
                color={item.is_active ? COLORS.warning : COLORS.secondary}
              />
              <Text
                style={[
                  styles.ownerActionText,
                  { color: item.is_active ? COLORS.warning : COLORS.secondary },
                ]}
              >
                {item.is_active ? 'Deactivate' : 'Activate'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.ownerAction}
              onPress={() => handleDelete(item)}
              activeOpacity={0.7}
              disabled={busyId === item.id}
            >
              <AppIcon name="trash" size={13} color={COLORS.danger} />
              <Text style={[styles.ownerActionText, { color: COLORS.danger }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const listHeader = (
    <View>
      <LinearGradient colors={['#2563EB', '#1E40AF']} style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.tabs}>
            <TouchableOpacity
              style={[styles.tab, type === 'goods' && styles.tabActive]}
              onPress={() => changeType('goods')}
              activeOpacity={0.85}
            >
              <AppIcon
                name="package"
                size={14}
                color={type === 'goods' ? COLORS.primary : 'rgba(255,255,255,0.85)'}
              />
              <Text style={[styles.tabText, type === 'goods' && styles.tabTextActive]}>
                Goods
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, type === 'vehicle' && styles.tabActive]}
              onPress={() => changeType('vehicle')}
              activeOpacity={0.85}
            >
              <AppIcon
                name="truck"
                size={14}
                color={type === 'vehicle' ? COLORS.primary : 'rgba(255,255,255,0.85)'}
              />
              <Text style={[styles.tabText, type === 'vehicle' && styles.tabTextActive]}>
                Vehicle
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </LinearGradient>

      {loading && posts.length > 0 ? (
        <View style={styles.loadingBar}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.loadingBarText}>Loading {type} posts…</Text>
        </View>
      ) : null}
    </View>
  );

  if (loading && posts.length === 0) return <LoadingSpinner />;

  return (
    <View style={styles.container}>
      <FlatList
        data={posts}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderPost}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.loadingMore}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={styles.loadingBarText}>Loading more posts…</Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <EmptyState
            icon={type === 'vehicle' ? 'truck' : 'package'}
            title={scope === 'mine' ? `No ${type} posts yet` : `No ${type} posts found`}
            message={
              scope === 'mine'
                ? 'Create your first post using the button below.'
                : 'Check back later or switch the tab.'
            }
            actionLabel={scope === 'mine' ? 'Create a post' : undefined}
            onAction={
              scope === 'mine'
                ? () =>
                    navigation.navigate('PostForm', {
                      type: isTransporter ? type : 'goods',
                    })
                : undefined
            }
          />
        }
      />

      <TouchableOpacity
        style={styles.fab}
        onPress={() =>
          navigation.navigate('PostForm', { type: isTransporter ? type : 'goods' })
        }
        activeOpacity={0.85}
      >
        <LinearGradient
          colors={['#2563EB', '#7C3AED']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.fabGradient}
        >
          <AppIcon name="plus" size={18} color={COLORS.white} />
          <Text style={styles.fabText}>Post</Text>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F0F4F8' },
  listContent: { paddingBottom: 90, flexGrow: 1 },

  hero: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  headerBtnActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.white,
  },
  headerBtnText: { fontSize: 11.5, fontWeight: '700', color: COLORS.white },
  headerBtnTextActive: { color: COLORS.primary },

  loadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  loadingBarText: { fontSize: 12, fontWeight: '600', color: COLORS.textSecondary },
  loadingMore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
  },

  tabs: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 11,
  },
  tabActive: { backgroundColor: COLORS.white },
  tabText: { fontSize: 13.5, fontWeight: '700', color: 'rgba(255,255,255,0.9)' },
  tabTextActive: { color: COLORS.primary },


  card: {
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 16,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  cardTopRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  typePillGoods: { backgroundColor: '#ECFDF5' },
  typePillVehicle: { backgroundColor: COLORS.primaryLight },
  typePillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  mineChip: {
    backgroundColor: COLORS.gray100,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  mineChipText: { fontSize: 10.5, fontWeight: '700', color: COLORS.gray600 },

  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },

  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 9,
  },
  routeLeg: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  routeLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#16A34A',
    marginBottom: 1,
  },
  routeLabelTo: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#DC2626',
    marginBottom: 1,
  },
  routeValue: { fontSize: 12, fontWeight: '600', color: COLORS.text },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: COLORS.gray100,
    marginTop: 10,
    paddingTop: 9,
    gap: 8,
  },
  footerMeta: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 11.5, color: COLORS.textSecondary, fontWeight: '500' },
  viewLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  viewLinkText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },

  ownerActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: COLORS.gray50,
    borderRadius: 10,
    marginTop: 10,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  ownerAction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  ownerActionText: { fontSize: 11.5, fontWeight: '700', color: COLORS.primary },

  fab: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    borderRadius: 26,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  fabGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  fabText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
});

export default VehicleGoodsPostsScreen;
