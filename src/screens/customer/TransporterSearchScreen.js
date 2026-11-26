import React, {
  useState,
  useEffect,
  useCallback,
  useLayoutEffect,
  useRef,
} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Animated,
  Alert,
  StyleSheet,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../styles/colors';
import AppIcon from '../../components/AppIcon';
import { mastersAPI, transporterAPI, settingsAPI } from '../../api';
import { LoadingSpinner } from '../../components/SharedComponents';
import LocationAutocomplete from '../../components/LocationAutocomplete';
import { getLogoUrl } from '../../utils/helpers';
import { useAuth } from '../../context/AuthContext';

const TransporterSearchScreen = ({ navigation }) => {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  // Transporters search like customers, but their allowance and plans come
  // from the transporter plan catalogue instead.
  const isTransporter = user?.role === 'transporter';
  const plansScreen = isTransporter ? 'TransporterSubscription' : 'Subscription';
  const [loading, setLoading] = useState(false);
  const [loadingMasters, setLoadingMasters] = useState(true);

  // Search filters
  const [query, setQuery] = useState('');
  const [selectedVehicleType, setSelectedVehicleType] = useState(null);
  const [fromLocation, setFromLocation] = useState(null);
  const [toLocation, setToLocation] = useState(null);

  // Master data
  const [vehicleTypes, setVehicleTypes] = useState([]);

  // "Pick on Map" is an admin-controlled feature switch, hidden by default.
  const [mapPickerEnabled, setMapPickerEnabled] = useState(false);

  // The vehicle-type grid shows the first two rows and expands on demand
  const [showAllVehicleTypes, setShowAllVehicleTypes] = useState(false);

  useEffect(() => {
    loadMasters();
    loadAppSettings();
  }, []);

  const loadAppSettings = async () => {
    try {
      const res = await settingsAPI.getPublicSettings();
      const value = res.data?.data?.search_map_picker_enabled;
      setMapPickerEnabled(value === '1' || value === 1 || value === true);
    } catch {
      // Keep the safe default (map picker hidden)
    }
  };

  const loadMasters = async () => {
    try {
      const vtRes = await mastersAPI.getVehicleTypes();
      setVehicleTypes(vtRes.data.data || vtRes.data || []);
    } catch {
      // ignore
    } finally {
      setLoadingMasters(false);
    }
  };

  const resetFilters = useCallback(() => {
    setQuery('');
    setSelectedVehicleType(null);
    setFromLocation(null);
    setToLocation(null);
  }, []);

  // Switch origin and destination in one tap
  const swapLocations = () => {
    setFromLocation(toLocation);
    setToLocation(fromLocation);
  };

  const handleSearch = async () => {
    // Build params matching backend API
    const params = {};

    // Backend uses 'query' for text search (matches business_name, contact_person_name, mobile, etc.)
    if (query.trim()) params.query = query.trim();

    if (selectedVehicleType) params.vehicle_type_id = selectedVehicleType.id;

    // From location - backend resolves master city from text, or uses coordinates
    if (fromLocation?.description) params.from_location = fromLocation.description;

    // To location - backend resolves master city from text, or uses coordinates
    if (toLocation?.description) params.to_location = toLocation.description;

    // Per-side coordinates from autocomplete so backend can apply the
    // admin-configured service radius around FROM / TO service cities
    if (fromLocation?.latitude && fromLocation?.longitude) {
      params.from_latitude = fromLocation.latitude;
      params.from_longitude = fromLocation.longitude;
    }
    if (toLocation?.latitude && toLocation?.longitude) {
      params.to_latitude = toLocation.latitude;
      params.to_longitude = toLocation.longitude;
    }      setLoading(true);
    try {
      const response = await transporterAPI.search(params);

      // Backend returns paginated data: { success: true, data: { current_page, data: [...], total, ... } }
      const responseData = response.data;
      let results = [];

      if (responseData?.data?.data) {
        // Paginated response: response.data.data is the paginator, .data is the items array
        results = responseData.data.data;
      } else if (Array.isArray(responseData?.data)) {
        // Direct array response
        results = responseData.data;
      } else if (Array.isArray(responseData)) {
        // Response is directly an array
        results = responseData;
      }

      // isSearch flag tells the list screen this came from an actual search,
      // so even an EMPTY result must show "not found" instead of all transporters
      navigation.navigate('TransporterList', { results, isSearch: true });
    } catch (error) {
      // Subscription gating: free plan used up / expired / never activated
      if (error.response?.data?.error_code === 'SUBSCRIPTION_REQUIRED') {
        showSubscriptionPopup();
        return;
      }
      const msg = error.response?.data?.message || 'Search failed. Please try again.';
      Alert.alert('Error', msg);
    } finally {
      setLoading(false);
    }
  };

  const showSubscriptionPopup = () => {
    Alert.alert(
      '🔒 Subscription Required',
      isTransporter
        ? 'Your plan searches are used up or your plan has expired.\n\nRenew your transporter plan to keep finding transporters across India.'
        : 'Your searches are used up or your plan has expired.\n\nSubscribe to keep finding transporters across India.',
      [
        { text: 'Maybe Later', style: 'cancel' },
        { text: 'View Plans ⭐', onPress: () => navigation.navigate(plansScreen) },
      ],
    );
  };

  // Keep the hero of the form (Reset) in the navigation header, top-right.
  // Declared before the loading early-return so hook order never changes.
  const hasFilters = Boolean(query || selectedVehicleType || fromLocation || toLocation);
  const resetDisabled = !hasFilters || loading;

  // ── Floating search button: slide-up on form changes ────────────────────
  const buttonY = useRef(new Animated.Value(0)).current;
  const buttonOpacity = useRef(new Animated.Value(1)).current;

  const playSlideIn = useCallback(() => {
    buttonY.setValue(60);
    buttonOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(buttonY, {
        toValue: 0,
        useNativeDriver: true,
        tension: 70,
        friction: 9,
      }),
      Animated.timing(buttonOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [buttonY, buttonOpacity]);

  // Debounced snapshot of the filters so typing doesn't retrigger constantly
  const [filterSignature, setFilterSignature] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilterSignature(
        [
          selectedVehicleType?.id ?? '',
          fromLocation?.description ?? '',
          toLocation?.description ?? '',
          query.trim(),
        ].join('|'),
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [query, selectedVehicleType, fromLocation, toLocation]);

  // Same origin and destination = nothing to search (invalid form)
  const routeInvalid = Boolean(
    fromLocation?.description &&
      toLocation?.description &&
      fromLocation.description.trim().toLowerCase() ===
        toLocation.description.trim().toLowerCase(),
  );

  const filtersMountedRef = useRef(false);
  useEffect(() => {
    if (!filtersMountedRef.current) {
      filtersMountedRef.current = true;
      return;
    }
    playSlideIn();
  }, [filterSignature, routeInvalid, playSlideIn]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={resetFilters}
          disabled={resetDisabled}
          activeOpacity={0.7}
          accessibilityLabel="Reset search filters"
          style={[styles.headerReset, resetDisabled && styles.headerResetOff]}
        >
          <Text
            style={[
              styles.headerResetIcon,
              resetDisabled && styles.headerResetIconOff,
            ]}
          >
            ↺
          </Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, resetFilters, resetDisabled]);

  if (loadingMasters) {
    return <LoadingSpinner />;
  }

  // Grid shows the "All Types" tile + the first five types (two rows); the rest
  // is revealed with the expand toggle so the form stays compact.
  const VISIBLE_VEHICLE_TYPES = 5;
  const visibleVehicleTypes = showAllVehicleTypes
    ? vehicleTypes
    : vehicleTypes.slice(0, VISIBLE_VEHICLE_TYPES);
  const canExpandVehicleTypes = vehicleTypes.length > VISIBLE_VEHICLE_TYPES;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Form card overlapping the header */}
        <View style={styles.formCard}>
          {/* General search query - matches business name, contact, mobile, city, etc. */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <AppIcon name="search" size={14} color={COLORS.text} />
              <Text style={styles.label}>Keyword</Text>
            </View>
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.input}
                placeholder="Name, mobile, business, or city..."
                placeholderTextColor={COLORS.placeholder}
                value={query}
                onChangeText={setQuery}
                returnKeyType="next"
              />
              {query.length > 0 && (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={() => setQuery('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <AppIcon name="close" size={13} color={COLORS.gray600} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* From Location with Google Places Autocomplete */}
          <LocationAutocomplete
            label="From Location (Origin)"
            labelIcon="location"
            placeholder="Search origin location..."
            onSelect={setFromLocation}
            value={fromLocation?.description}
            showMapPicker={mapPickerEnabled}
          />

          {/* Swap origin and destination */}
          <View style={styles.swapRow}>
            <View style={styles.swapLine} />
            <TouchableOpacity
              style={styles.swapBtn}
              onPress={swapLocations}
              activeOpacity={0.8}
            >
              <AppIcon name="swap" size={13} color={COLORS.primaryDark} />
              <Text style={styles.swapText}>Swap</Text>
            </TouchableOpacity>
            <View style={styles.swapLine} />
          </View>

          {/* To Location with Google Places Autocomplete */}
          <LocationAutocomplete
            label="To Location (Destination)"
            labelIcon="flag"
            placeholder="Search destination location..."
            onSelect={setToLocation}
            value={toLocation?.description}
            showMapPicker={mapPickerEnabled}
          />

          {/* Vehicle Type - grid of picture cards */}
          <View style={styles.inputGroup}>
            <View style={styles.sectionHeadRow}>
              <View style={styles.labelRow}>
                <AppIcon name="truck" size={15} color={COLORS.text} />
                <Text style={styles.label}>Vehicle Type</Text>
              </View>
              {selectedVehicleType ? (
                <TouchableOpacity
                  onPress={() => setSelectedVehicleType(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.sectionClear}>Clear</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.vtGrid}>
              {/* All Types tile */}
              <TouchableOpacity
                style={styles.vtTile}
                onPress={() => setSelectedVehicleType(null)}
                activeOpacity={0.8}
              >
                <View style={[styles.vtCard, !selectedVehicleType && styles.vtCardActive]}>
                  <View style={styles.vtMedia}>
                    <AppIcon name="truck" size={26} color={COLORS.primaryDark} />
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.vtLabel,
                      !selectedVehicleType && styles.vtLabelActive,
                    ]}
                  >
                    All Types
                  </Text>
                </View>
              </TouchableOpacity>

              {visibleVehicleTypes.map((vt) => {
                const active = selectedVehicleType?.id === vt.id;
                // Prefer the server-built URL, fall back to the API host + path
                const imageUri = vt.image_url || getLogoUrl(vt.image);
                return (
                  <TouchableOpacity
                    key={vt.id}
                    style={styles.vtTile}
                    onPress={() => setSelectedVehicleType(active ? null : vt)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.vtCard, active && styles.vtCardActive]}>
                      <View style={styles.vtMedia}>
                        {imageUri ? (
                          <Image
                            source={{ uri: imageUri }}
                            style={styles.vtImage}
                            resizeMode="contain"
                          />
                        ) : (
                          <AppIcon name="truckFast" size={26} color={COLORS.primaryDark} />
                        )}
                      </View>
                      <Text
                        numberOfLines={2}
                        style={[styles.vtLabel, active && styles.vtLabelActive]}
                      >
                        {vt.name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {canExpandVehicleTypes && (
              <TouchableOpacity
                style={styles.vtExpandBtn}
                onPress={() => setShowAllVehicleTypes((v) => !v)}
                activeOpacity={0.8}
              >
                <Text style={styles.vtExpandText}>
                  {showAllVehicleTypes
                    ? 'Show less ▴'
                    : `Show all ${vehicleTypes.length} types ▾`}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Route preview */}
          {(fromLocation?.description || toLocation?.description) && (
            <View style={styles.routePreview}>
              <View style={styles.routeLeg}>
                <Text style={styles.routeLegLabel}>FROM</Text>
                <Text style={styles.routeLegValue} numberOfLines={1}>
                  {fromLocation?.description || 'Anywhere'}
                </Text>
              </View>
              <Text style={styles.routeArrow}>→</Text>
              <View style={styles.routeLeg}>
                <Text style={styles.routeLegLabel}>TO</Text>
                <Text style={styles.routeLegValue} numberOfLines={1}>
                  {toLocation?.description || 'Anywhere'}
                </Text>
              </View>
            </View>
          )}

        </View>
      </ScrollView>

      {/* Floating search CTA over a soft fade, so the form scrolling
          underneath stays readable */}
      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom, 12) },
        ]}
        pointerEvents="box-none"
      >
        <LinearGradient
          colors={['rgba(249,250,251,0)', 'rgba(249,250,251,0.9)', '#F9FAFB']}
          locations={[0, 0.55, 1]}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          style={[
            styles.searchBtnWrap,
            { transform: [{ translateY: buttonY }], opacity: buttonOpacity },
          ]}
        >
        <TouchableOpacity
          style={[styles.searchBtn, loading && styles.searchBtnDisabled]}
          onPress={handleSearch}
          disabled={loading}
          activeOpacity={0.9}
        >
          <LinearGradient
            colors={['#2563EB', '#7C3AED']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.searchBtnGradient}
          >
            <View style={styles.searchBtnLeft}>
              {loading ? (
                <AppIcon name="clock" size={15} color={COLORS.white} />
              ) : (
                <AppIcon name="search" size={15} color={COLORS.white} />
              )}
              <Text style={styles.searchBtnText}>
                {loading ? 'Searching…' : 'Search Transporters'}
              </Text>
            </View>
            {!loading && (
              <View style={styles.searchBtnArrowCircle}>
                <Text style={styles.searchBtnArrow}>→</Text>
              </View>
            )}
          </LinearGradient>
        </TouchableOpacity>
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  // Scroll + form card
  scroll: { flex: 1 },
  content: {
    padding: 16,
    // Room for the floating footer so the last control can scroll above it
    paddingBottom: 130,
  },

  formCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 5,
  },

  // Inputs
  inputGroup: { marginBottom: 18 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  inputWrapper: { position: 'relative' },
  input: {
    backgroundColor: COLORS.gray50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingRight: 38,
    height: 48,
    fontSize: 15,
    color: COLORS.text,
  },
  clearBtn: {
    position: 'absolute',
    right: 12,
    top: 14,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.gray200,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Section header row (label + clear action)
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionClear: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: 8,
  },

  // Vehicle type grid
  vtGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  vtTile: { width: '33.33%', padding: 4 },
  vtCard: {
    backgroundColor: COLORS.gray50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 86,
  },
  vtCardActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  vtMedia: {
    width: '100%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vtImage: { width: 50, height: 38 },
  vtLabel: {
    marginTop: 6,
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 14,
    textAlign: 'center',
    color: COLORS.textSecondary,
  },
  vtLabelActive: { color: COLORS.primaryDark },
  vtExpandBtn: {
    marginTop: 8,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: COLORS.gray50,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  vtExpandText: { fontSize: 12, fontWeight: '700', color: COLORS.primaryDark },

  // Swap row between From / To
  swapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: -6,
    marginBottom: 12,
  },
  swapLine: { flex: 1, height: 1, backgroundColor: COLORS.gray100 },
  swapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.gray50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  swapText: { fontSize: 11.5, fontWeight: '700', color: COLORS.textSecondary },

  // Route preview
  routePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0F4FF',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
  },
  routeLeg: { flex: 1 },
  routeLegLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: COLORS.primary,
    marginBottom: 2,
  },
  routeLegValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  routeArrow: { fontSize: 14, color: COLORS.primary },

  // Reset icon in the navigation header (top-right)
  headerReset: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.gray50,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerResetOff: { opacity: 0.45 },
  headerResetIcon: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primaryDark,
    lineHeight: 22,
  },
  headerResetIconOff: { color: COLORS.gray400 },

  // Floating search button + fade behind it (content scrolls underneath)
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 26,
    alignItems: 'center',
  },
  searchBtnWrap: {
    width: '84%',
    alignItems: 'stretch',
  },
  searchBtn: {
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 7,
  },
  searchBtnDisabled: { opacity: 0.7 },
  searchBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 24,
  },
  searchBtnLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchBtnText: {
    color: COLORS.white,
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  searchBtnArrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnArrow: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 17,
  },
});

export default TransporterSearchScreen;
