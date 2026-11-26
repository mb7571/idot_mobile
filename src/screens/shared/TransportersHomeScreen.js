import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Platform,
  PermissionsAndroid,
  Image,
  Animated,
  Easing,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import LinearGradient from 'react-native-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MapView from 'react-native-maps';
import { COLORS } from '../../styles/colors';
import AppIcon from '../../components/AppIcon';
import { transporterAPI, postAPI, settingsAPI } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { getLogoUrl, formatDate } from '../../utils/helpers';
import { DEFAULT_REGION } from '../../config/maps';
import CityPickerModal from '../../components/CityPickerModal';

const CITY_STORAGE_KEY = 'idot_home_city';
const LOCATION_TIMEOUT_MS = 6000;
// Fallback for the Latest Posts spotlight; the admin setting overrides it.
const DEFAULT_SPOTLIGHT_INTERVAL_MS = 8000;
const MIN_SPOTLIGHT_INTERVAL_MS = 2000;
const MAX_SPOTLIGHT_INTERVAL_MS = 60000;

/**
 * Invisible 1x1 MapView used only to obtain the device's GPS fix.
 * The app already ships react-native-maps, so this avoids adding a native
 * geolocation dependency (which would need a new dev-client build).
 */
const LocationProbe = ({ onLocation }) => {
  const [granted, setGranted] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (Platform.OS !== 'android') {
        if (!cancelled) setGranted(true);
        return;
      }
      try {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: 'Location Permission',
            message: 'iDOT uses your location to show transporters in your city.',
            buttonNegative: 'Not now',
            buttonPositive: 'Allow',
          },
        );
        if (!cancelled) setGranted(result === PermissionsAndroid.RESULTS.GRANTED);
      } catch {
        if (!cancelled) setGranted(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!granted) return null;

  return (
    <MapView
      style={styles.probe}
      pointerEvents="none"
      initialRegion={DEFAULT_REGION}
      showsUserLocation
      showsMyLocationButton={false}
      toolbarEnabled={false}
      onUserLocationChange={(e) => {
        const coordinate = e?.nativeEvent?.coordinate;
        if (coordinate?.latitude && coordinate?.longitude) {
          onLocation(coordinate.latitude, coordinate.longitude);
        }
      }}
    />
  );
};

const TransportersHomeScreen = ({ navigation }) => {
  const { user } = useAuth();

  const [city, setCity] = useState(null);
  const [cities, setCities] = useState([]);
  const [items, setItems] = useState([]);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [probeEnabled, setProbeEnabled] = useState(false);
  const [latestPosts, setLatestPosts] = useState([]);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [spotlightIntervalMs, setSpotlightIntervalMs] = useState(
    DEFAULT_SPOTLIGHT_INTERVAL_MS,
  );

  const pageRef = useRef(1);
  const requestIdRef = useRef(0);
  const locationHandledRef = useRef(false);
  const locationTimerRef = useRef(null);
  const bootedRef = useRef(false);
  const firstFocusRef = useRef(true);
  const spotlightFade = useRef(new Animated.Value(0)).current;
  const spotlightShift = useRef(new Animated.Value(0)).current;

  const isTransporter = user?.role === 'transporter';

  const fetchHome = useCallback(
    async ({ cityArg, pageNum = 1, append = false, coords = null, silent = false } = {}) => {
      const requestId = ++requestIdRef.current;
      if (append) {
        setLoadingMore(true);
      } else if (!silent) {
        setLoading(true);
      }

      try {
        const params = { per_page: 20, page: pageNum };
        if (cityArg?.id) params.city_id = cityArg.id;
        else if (cityArg?.name) params.city = cityArg.name;
        if (coords) {
          params.latitude = coords.latitude;
          params.longitude = coords.longitude;
        }

        const response = await transporterAPI.home(params);
        if (requestId !== requestIdRef.current) return; // a newer request won

        const body = response.data || {};
        const list = body.data?.data || [];

        pageRef.current = pageNum;
        setItems((prev) => (append ? [...prev, ...list] : list));
        setCities(body.cities || []);
        setLastPage(body.data?.last_page || 1);

        if (body.city) {
          setCity(body.city);

          // Remember the city we resolved from GPS so the next launch opens
          // straight into it (the user can change it any time).
          if (body.city.source === 'location') {
            AsyncStorage.setItem(CITY_STORAGE_KEY, JSON.stringify(body.city)).catch(() => {});
          }
        }
      } catch {
        if (requestId !== requestIdRef.current) return;
        if (!append) setItems([]);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  // Newest 24 posts for the Home spotlight (one post at a time).
  const fetchLatestPosts = useCallback(async () => {
    try {
      const response = await postAPI.list({ per_page: 24 });
      setLatestPosts(response.data?.data?.data || []);
      setSpotlightIndex(0);
    } catch {
      // The spotlight is optional — keep whatever is already on screen.
    }
  }, []);

  useEffect(() => {
    fetchLatestPosts();
  }, [fetchLatestPosts]);

  // Rotation timing comes from Admin → System Settings → App Features.
  useEffect(() => {
    let active = true;

    settingsAPI
      .getPublicSettings()
      .then((res) => {
        const seconds = Number(res.data?.data?.latest_posts_interval);
        if (!active || !Number.isFinite(seconds) || seconds <= 0) return;
        const ms = Math.round(seconds * 1000);
        setSpotlightIntervalMs(
          Math.min(MAX_SPOTLIGHT_INTERVAL_MS, Math.max(MIN_SPOTLIGHT_INTERVAL_MS, ms)),
        );
      })
      .catch(() => {
        // Keep the default interval if settings are unavailable.
      });

    return () => {
      active = false;
    };
  }, []);

  // Fade the card in the first time posts arrive.
  useEffect(() => {
    if (latestPosts.length === 0) return;
    spotlightShift.setValue(10);
    Animated.parallel([
      Animated.timing(spotlightFade, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(spotlightShift, {
        toValue: 0,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [latestPosts.length, spotlightFade, spotlightShift]);

  // Rotate the spotlight on the admin-configured interval with a smooth cross-fade.
  useEffect(() => {
    if (latestPosts.length < 2) return undefined;

    const timer = setInterval(() => {
      Animated.parallel([
        Animated.timing(spotlightFade, {
          toValue: 0,
          duration: 420,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(spotlightShift, {
          toValue: -8,
          duration: 420,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (!finished) return;
        setSpotlightIndex((index) => (index + 1) % latestPosts.length);
        spotlightShift.setValue(10);
        Animated.parallel([
          Animated.timing(spotlightFade, {
            toValue: 1,
            duration: 560,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(spotlightShift, {
            toValue: 0,
            duration: 560,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]).start();
      });
    }, spotlightIntervalMs);

    return () => {
      clearInterval(timer);
      spotlightFade.stopAnimation();
      spotlightShift.stopAnimation();
    };
  }, [latestPosts.length, spotlightFade, spotlightShift, spotlightIntervalMs]);

  const spotlightPost =
    latestPosts.length > 0 ? latestPosts[spotlightIndex % latestPosts.length] : null;

  const applyLocation = useCallback(
    (latitude, longitude) => {
      if (locationHandledRef.current) return;
      locationHandledRef.current = true;
      clearTimeout(locationTimerRef.current);
      setProbeEnabled(false);
      setLocating(false);
      fetchHome({ coords: { latitude, longitude } });
    },
    [fetchHome],
  );

  // First mount: open on the saved city, otherwise ask GPS for the current city.
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    let cancelled = false;

    (async () => {
      let saved = null;
      try {
        const raw = await AsyncStorage.getItem(CITY_STORAGE_KEY);
        if (raw) saved = JSON.parse(raw);
      } catch {}

      if (cancelled) return;

      if (saved?.name) {
        locationHandledRef.current = true;
        setCity(saved);
        fetchHome({ cityArg: saved });
        return;
      }

      setLocating(true);
      setProbeEnabled(true);
      fetchHome({});

      locationTimerRef.current = setTimeout(() => {
        if (locationHandledRef.current) return;
        locationHandledRef.current = true;
        setProbeEnabled(false);
        setLocating(false);
      }, LOCATION_TIMEOUT_MS);
    })();

    return () => {
      cancelled = true;
      clearTimeout(locationTimerRef.current);
    };
  }, [fetchHome]);

  // Refresh quietly when the user comes back to Home.
  // The city is read from a ref so this focus callback never changes identity —
  // depending on `city` directly would re-trigger the effect every time a
  // response replaced the city object and loop forever.
  const cityRef = useRef(null);
  useEffect(() => {
    cityRef.current = city;
  }, [city]);

  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      fetchHome({ cityArg: cityRef.current, silent: true });
      fetchLatestPosts();
    }, [fetchHome, fetchLatestPosts]),
  );

  const handleSelectCity = (selected) => {
    setPickerOpen(false);
    locationHandledRef.current = true;
    clearTimeout(locationTimerRef.current);
    setProbeEnabled(false);
    setLocating(false);
    setCity(selected);

    if (selected) {
      AsyncStorage.setItem(CITY_STORAGE_KEY, JSON.stringify(selected)).catch(() => {});
    } else {
      AsyncStorage.removeItem(CITY_STORAGE_KEY).catch(() => {});
    }

    fetchHome({ cityArg: selected });
  };

  const handleUseLocation = () => {
    setPickerOpen(false);
    locationHandledRef.current = false;
    setLocating(true);
    setProbeEnabled(true);

    clearTimeout(locationTimerRef.current);
    locationTimerRef.current = setTimeout(() => {
      if (locationHandledRef.current) return;
      locationHandledRef.current = true;
      setProbeEnabled(false);
      setLocating(false);
    }, LOCATION_TIMEOUT_MS);
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchHome({ cityArg: city });
    fetchLatestPosts();
  };

  const onEndReached = () => {
    if (loading || loadingMore || refreshing) return;
    if (pageRef.current >= lastPage) return;
    fetchHome({ cityArg: city, pageNum: pageRef.current + 1, append: true });
  };

  const renderHeader = () => (
    <>
      <LinearGradient colors={['#2563EB', '#1E40AF', '#1E3A8A']} style={styles.header}>
        <View style={styles.headerContent}>
          <View style={styles.headerTop}>
            <View style={styles.headerLeft}>
              <Text style={styles.greeting}>
                Hello, {user?.name?.split(' ')[0] || 'there'}
              </Text>
              {/* Compact city line — tapping the text or the pencil opens the
                  change-city popup */}
              <TouchableOpacity
                style={styles.locationRow}
                onPress={() => setPickerOpen(true)}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Change city"
              >
                <Ionicons name="location-sharp" size={13} color="#FFFFFF" />
                <Text style={styles.locationText} numberOfLines={1}>
                  {locating
                    ? 'Detecting your location…'
                    : city?.name
                    ? `You are in ${city.name}`
                    : 'Select your city'}
                </Text>
                <View style={styles.editIconBadge}>
                  <Ionicons name="pencil" size={11} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.avatarBtn}
              onPress={() =>
                navigation.navigate(isTransporter ? 'TransporterSettingsTab' : 'SettingsTab')
              }
              activeOpacity={0.7}
            >
              <Text style={styles.avatarText}>
                {(user?.name || 'U').charAt(0).toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Search */}
          <TouchableOpacity
            style={styles.searchBar}
            onPress={() => navigation.navigate('TransporterSearch')}
            activeOpacity={0.7}
          >
            <AppIcon name="search" size={18} color={COLORS.primary} />
            <Text style={styles.searchPlaceholder}>Search transporters...</Text>
            <View style={styles.searchBadge}>
              <Text style={styles.searchBadgeText}>GO</Text>
            </View>
          </TouchableOpacity>

          {/* Both shortcuts share one line */}
          <View style={styles.quickRow}>
            <TouchableOpacity
              style={[styles.quickCard, styles.quickCardGlass]}
              onPress={() => navigation.navigate('TransporterList')}
              activeOpacity={0.85}
            >
              <View style={[styles.quickIcon, styles.quickIconGlass]}>
                <AppIcon name="people" size={17} color={COLORS.white} />
              </View>
              <Text style={[styles.quickTitle, styles.quickTitleLight]} numberOfLines={2}>
                See All Transporters
              </Text>
              <Text style={styles.quickSubLight} numberOfLines={1}>
                Full directory
              </Text>
              <Text style={[styles.quickArrow, styles.quickArrowLight]}>Browse →</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.quickCard, styles.quickCardSolid]}
              onPress={() => navigation.navigate('VehicleGoodsPosts')}
              activeOpacity={0.85}
            >
              <View style={[styles.quickIcon, styles.quickIconSolid]}>
                <AppIcon name="package" size={17} color={COLORS.primaryDark} />
              </View>
              <Text style={styles.quickTitle} numberOfLines={2}>
                Vehicle &amp; Goods Posts
              </Text>
              <Text style={styles.quickSub} numberOfLines={1}>
                {isTransporter ? 'Post & browse' : 'Post your goods'}
              </Text>
              <Text style={styles.quickArrow}>View posts →</Text>
            </TouchableOpacity>
          </View>
        </View>
      </LinearGradient>

      {/* Latest posts spotlight — one post at a time, interval set in admin */}
      {spotlightPost ? (
        <View style={styles.spotlight}>
          <View style={styles.spotlightHead}>
            <View style={styles.spotlightTitleRow}>
              <View style={styles.liveDot} />
              <Text style={styles.sectionTitle}>Latest Posts</Text>
            </View>
            <View
              style={[
                styles.spotlightPill,
                spotlightPost.post_type === 'vehicle'
                  ? styles.spotlightPillVehicle
                  : styles.spotlightPillGoods,
              ]}
            >
              <AppIcon
                name={spotlightPost.post_type === 'vehicle' ? 'truck' : 'package'}
                size={11}
                color={
                  spotlightPost.post_type === 'vehicle'
                    ? COLORS.primaryDark
                    : '#047857'
                }
              />
              <Text
                style={[
                  styles.spotlightPillText,
                  {
                    color:
                      spotlightPost.post_type === 'vehicle'
                        ? COLORS.primaryDark
                        : '#047857',
                  },
                ]}
              >
                {spotlightPost.post_type === 'vehicle' ? 'Vehicle' : 'Goods'}
              </Text>
            </View>
          </View>
          <Animated.View
            style={{ opacity: spotlightFade, transform: [{ translateY: spotlightShift }] }}
          >
            <TouchableOpacity
              style={styles.spotlightCard}
              activeOpacity={0.85}
              onPress={() =>
                navigation.navigate('PostDetail', { postId: spotlightPost.id })
              }
            >
              <Text style={styles.spotlightCardTitle} numberOfLines={1}>
                {spotlightPost.post_type === 'vehicle'
                  ? spotlightPost.vehicle_type?.name || 'Vehicle available'
                  : spotlightPost.goods_name || 'Goods'}
              </Text>

              <View style={styles.spotlightRoute}>
                <View style={styles.spotlightLeg}>
                  <Text style={styles.legLabelFrom}>FROM</Text>
                  <Text style={styles.legValue} numberOfLines={1}>
                    {spotlightPost.from_location_address || '—'}
                  </Text>
                </View>
                <AppIcon name="arrowRight" size={14} color={COLORS.primary} />
                <View style={styles.spotlightLeg}>
                  <Text style={styles.legLabelTo}>TO</Text>
                  <Text style={styles.legValue} numberOfLines={1}>
                    {spotlightPost.to_location_address || '—'}
                  </Text>
                </View>
              </View>

              <View style={styles.spotlightFooter}>
                {spotlightPost.post_date ? (
                  <View style={styles.spotlightMeta}>
                    <AppIcon name="calendar" size={12} color={COLORS.textSecondary} />
                    <Text style={styles.spotlightMetaText}>
                      {formatDate(spotlightPost.post_date)}
                    </Text>
                  </View>
                ) : null}
              </View>
            </TouchableOpacity>
          </Animated.View>
        </View>
      ) : null}

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>
          {city?.name ? `Top Transporters in ${city.name}` : 'Top Transporters'}
        </Text>
      </View>

      {loading && (
        <View style={styles.loadingBlock}>
          <ActivityIndicator color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading transporters…</Text>
        </View>
      )}
    </>
  );

  const renderTransporters = ({ item }) => {
    const logoUrl = getLogoUrl(item.logo);
    const initials = (item.business_name || 'N/A')
      .split(' ')
      .map((word) => word[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();

    const vehicleTypes = (() => {
      const names = new Set();
      (item.fleet || []).forEach((fleet) => {
        (fleet.vehicle_types || []).forEach((vt) => names.add(vt.name));
        if (fleet.vehicle_type?.name) names.add(fleet.vehicle_type.name);
      });
      return Array.from(names);
    })();

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => navigation.navigate('TransporterProfile', { transporterId: item.id })}
        activeOpacity={0.7}
      >
        <View style={styles.cardTop}>
          {logoUrl ? (
            <Image source={{ uri: logoUrl }} style={styles.logo} resizeMode="cover" />
          ) : (
            <LinearGradient colors={['#2563EB', '#7C3AED']} style={styles.logoPlaceholder}>
              <Text style={styles.logoInitials}>{initials}</Text>
            </LinearGradient>
          )}
          <View style={styles.cardInfo}>
            <Text style={styles.businessName} numberOfLines={1}>
              {item.business_name || 'N/A'}
            </Text>
            <Text style={styles.businessMeta} numberOfLines={1}>
              {[item.business_type?.name, item.business_city].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Text style={styles.cardArrow}>›</Text>
        </View>

        {vehicleTypes.length > 0 && (
          <View style={styles.metaRow}>
            <AppIcon name="truck" size={12} color={COLORS.textSecondary} />
            <Text style={styles.vehicleTypes} numberOfLines={1}>
              {vehicleTypes.slice(0, 3).join(' · ')}
            </Text>
          </View>
        )}
        {item.business_location_address && (
          <View style={styles.metaRow}>
            <AppIcon name="location" size={12} color={COLORS.textSecondary} />
            <Text style={styles.address} numberOfLines={1}>
              {item.business_location_address}
            </Text>
          </View>
        )}

        <View style={styles.cardFooter}>
          <View style={styles.verifiedRow}>
            <AppIcon name="verified" size={12} color={COLORS.secondary} />
            <Text style={styles.cardFooterText}>Verified transporter</Text>
          </View>
          <Text style={styles.viewProfile}>View profile →</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (loading) return null;
    return (
      <View style={styles.emptyBox}>
        <AppIcon name="truck" size={44} color={COLORS.gray300} style={styles.emptyIcon} />
        <Text style={styles.emptyTitle}>
          {city?.name
            ? `No subscribed transporters in ${city.name} yet`
            : 'No subscribed transporters yet'}
        </Text>
        <Text style={styles.emptyText}>
          Try another city or browse the full directory.
        </Text>
        <View style={styles.emptyActions}>
          <TouchableOpacity style={styles.emptyBtn} onPress={() => setPickerOpen(true)}>
            <Text style={styles.emptyBtnText}>Change city</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.emptyBtn, styles.emptyBtnGhost]}
            onPress={() => navigation.navigate('TransporterList')}
          >
            <Text style={[styles.emptyBtnText, styles.emptyBtnGhostText]}>
              See all transporters
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderTransporters}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={{ marginVertical: 16 }} color={COLORS.primary} />
          ) : (
            <View style={{ height: 24 }} />
          )
        }
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />

      {probeEnabled && <LocationProbe onLocation={applyLocation} />}

      <CityPickerModal
        visible={pickerOpen}
        cities={cities}
        selectedCity={city}
        onClose={() => setPickerOpen(false)}
        onSelect={handleSelectCity}
        onUseLocation={handleUseLocation}
        locating={locating}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0F4F8',
  },
  listContent: {
    paddingBottom: 8,
  },
  probe: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0,
  },

  // Header
  header: {
    paddingTop: 20,
    paddingBottom: 26,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerContent: { paddingHorizontal: 20 },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerLeft: { flex: 1, marginRight: 12 },
  greeting: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.white,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 5,
    marginTop: 5,
  },
  locationText: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
  },
  editIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  avatarText: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.white,
  },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 15,
    color: '#9CA3AF',
  },
  searchBadge: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  searchBadgeText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  // Quick action cards (one line)
  quickRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  quickCard: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  quickCardGlass: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  quickCardSolid: {
    backgroundColor: COLORS.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  quickIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIconGlass: { backgroundColor: 'rgba(255,255,255,0.22)' },
  quickIconSolid: { backgroundColor: COLORS.primaryLight },
  quickTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginTop: 6,
    lineHeight: 15.5,
  },
  quickTitleLight: { color: COLORS.white },
  quickSub: { fontSize: 10, color: COLORS.textSecondary, marginTop: 2 },
  quickSubLight: { fontSize: 10, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  quickArrow: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
    marginTop: 5,
  },
  quickArrowLight: { color: COLORS.white },

  // Latest posts spotlight
  spotlight: {
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginTop: 20,
    borderRadius: 18,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  spotlightHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  spotlightTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22C55E' },
  spotlightCard: {
    marginTop: 11,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.gray100,
  },
  spotlightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  spotlightPillVehicle: { backgroundColor: COLORS.primaryLight },
  spotlightPillGoods: { backgroundColor: '#ECFDF5' },
  spotlightPillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.2 },
  spotlightCardTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
  spotlightRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 9,
  },
  spotlightLeg: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  legLabelFrom: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: '#16A34A',
    marginBottom: 1,
  },
  legLabelTo: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: '#DC2626',
    marginBottom: 1,
  },
  legValue: { fontSize: 11.5, fontWeight: '600', color: COLORS.text },
  spotlightFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
  },
  spotlightMeta: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  spotlightMetaText: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    flexShrink: 1,
  },

  // Section
  sectionHead: {
    paddingHorizontal: 16,
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.text,
  },

  loadingBlock: {
    alignItems: 'center',
    paddingVertical: 26,
    gap: 8,
  },
  loadingText: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },

  // Card
  card: {
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 18,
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
    gap: 12,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 14,
  },
  logoPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoInitials: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: '800',
  },
  cardInfo: { flex: 1 },
  businessName: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  businessMeta: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  cardArrow: {
    fontSize: 22,
    color: COLORS.gray300,
    fontWeight: '300',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  vehicleTypes: {
    flexShrink: 1,
    fontSize: 12.5,
    color: COLORS.text,
  },
  address: {
    flexShrink: 1,
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: COLORS.gray100,
    marginTop: 11,
    paddingTop: 10,
  },
  cardFooterText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.secondary,
  },
  viewProfile: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },

  // Empty
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingVertical: 34,
  },
  emptyIcon: { marginBottom: 10 },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  emptyBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  emptyBtnGhost: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  emptyBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyBtnGhostText: { color: COLORS.primary },
});

export default TransportersHomeScreen;
