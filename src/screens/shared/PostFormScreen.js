import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { COLORS } from '../../styles/colors';
import AppIcon from '../../components/AppIcon';
import { mastersAPI, postAPI, settingsAPI } from '../../api';
import LocationAutocomplete from '../../components/LocationAutocomplete';
import CalendarPicker from '../../components/CalendarPicker';
import { LoadingSpinner } from '../../components/SharedComponents';
import { useAuth } from '../../context/AuthContext';
import { getLogoUrl } from '../../utils/helpers';

const formatDisplayDate = (dateString) => {
  if (!dateString) return '';
  const [y, m, d] = dateString.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

let destinationSeq = 0;
const newDestination = (location = null) => ({
  key: `dest-${++destinationSeq}`,
  location,
});

const PostFormScreen = ({ route, navigation }) => {
  const { postId, type: initialType = 'goods' } = route.params || {};
  const { user } = useAuth();
  const isTransporter = user?.role === 'transporter';
  const isEdit = !!postId;

  const [postType, setPostType] = useState(initialType);
  const [fromLocation, setFromLocation] = useState(null);
  const [destinations, setDestinations] = useState([newDestination()]);
  const [goodsName, setGoodsName] = useState('');
  const [vehicleTypeId, setVehicleTypeId] = useState(null);
  const [postDate, setPostDate] = useState('');
  const [description, setDescription] = useState('');

  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [mapPickerEnabled, setMapPickerEnabled] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  // Admin-controlled map picker, same switch as the search screen.
  useEffect(() => {
    (async () => {
      try {
        const res = await settingsAPI.getPublicSettings();
        const value = res.data?.data?.search_map_picker_enabled;
        setMapPickerEnabled(value === '1' || value === 1 || value === true);
      } catch {
        // Keep the safe default (hidden)
      }
    })();
  }, []);

  // Vehicle type master list for the picture grid.
  useEffect(() => {
    (async () => {
      if (postType !== 'vehicle') return;
      try {
        const res = await mastersAPI.getVehicleTypes();
        setVehicleTypes(res.data?.data || []);
      } catch {
        setVehicleTypes([]);
      }
    })();
  }, [postType]);

  // Load the existing post when editing.
  useEffect(() => {
    if (!isEdit) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await postAPI.getDetails(postId);
        if (cancelled) return;
        const post = res.data?.data;
        if (!post) return;

        setPostType(post.post_type);
        setFromLocation(
          post.from_location_address
            ? {
                description: post.from_location_address,
                latitude: post.from_latitude,
                longitude: post.from_longitude,
              }
            : null,
        );

        const stops =
          Array.isArray(post.to_locations) && post.to_locations.length > 0
            ? post.to_locations
            : post.to_location_address
            ? [
                {
                  address: post.to_location_address,
                  latitude: post.to_latitude,
                  longitude: post.to_longitude,
                },
              ]
            : [];

        setDestinations(
          stops.length
            ? stops.map((stop) =>
                newDestination({
                  description: stop.address,
                  latitude: stop.latitude,
                  longitude: stop.longitude,
                }),
              )
            : [newDestination()],
        );
        setGoodsName(post.goods_name || '');
        setVehicleTypeId(post.vehicle_type_id || null);
        setPostDate(post.post_date || '');
        setDescription(post.description || '');
      } catch {
        Alert.alert('Error', 'Could not load this post.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isEdit, postId]);

  // Switching between goods and vehicle clears fields that do not apply.
  const changeType = (next) => {
    if (isEdit || next === postType) return;
    setPostType(next);
    setGoodsName('');
    setVehicleTypeId(null);
    if (next === 'goods' && destinations.length > 1) {
      setDestinations([destinations[0]]);
    }
  };

  const updateDestination = useCallback((key, location) => {
    setDestinations((prev) =>
      prev.map((item) => (item.key === key ? { ...item, location } : item)),
    );
  }, []);

  const addDestination = () => {
    setDestinations((prev) => (prev.length >= 10 ? prev : [...prev, newDestination()]));
  };

  const removeDestination = (key) => {
    setDestinations((prev) =>
      prev.length === 1 ? prev : prev.filter((item) => item.key !== key),
    );
  };

  const handleSubmit = async () => {
    if (!fromLocation?.description) {
      Alert.alert('Required', 'Please select the from location.');
      return;
    }

    const validDestinations = destinations
      .map((item) => item.location)
      .filter((location) => location?.description);

    if (validDestinations.length === 0) {
      Alert.alert('Required', 'Please select at least one to location.');
      return;
    }

    if (!postDate) {
      Alert.alert('Required', 'Please select a date.');
      return;
    }

    if (postType === 'goods' && !goodsName.trim()) {
      Alert.alert('Required', 'Please enter the goods name.');
      return;
    }

    if (postType === 'vehicle' && !vehicleTypeId) {
      Alert.alert('Required', 'Please select a vehicle type.');
      return;
    }

    const payload = {
      post_type: postType,
      from_location_address: fromLocation.description,
      from_latitude: fromLocation.latitude,
      from_longitude: fromLocation.longitude,
      post_date: postDate,
      description: description.trim() || undefined,
      ...(postType === 'vehicle'
        ? {
            vehicle_type_id: vehicleTypeId,
            to_locations: validDestinations.map((location) => ({
              address: location.description,
              latitude: location.latitude,
              longitude: location.longitude,
            })),
          }
        : {
            goods_name: goodsName.trim(),
            to_location_address: validDestinations[0].description,
            to_latitude: validDestinations[0].latitude,
            to_longitude: validDestinations[0].longitude,
          }),
    };

    setSaving(true);
    try {
      if (isEdit) {
        await postAPI.update(postId, payload);
      } else {
        await postAPI.create(payload);
      }
      Alert.alert('Success', isEdit ? 'Post updated successfully.' : 'Post created successfully.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error) {
      const errors = error.response?.data?.errors;
      const firstError = errors ? Object.values(errors)[0]?.[0] : null;
      Alert.alert(
        'Error',
        firstError || error.response?.data?.message || 'Failed to save the post.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  const isVehicle = postType === 'vehicle';

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={['#2563EB', '#1E40AF']} style={styles.hero}>
          <View style={styles.heroRow}>
            <View style={styles.heroIconBadge}>
              <AppIcon
                name={isVehicle ? 'truck' : 'package'}
                size={20}
                color={COLORS.white}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>
                {isEdit ? 'Edit' : 'Post'} {isVehicle ? 'Vehicle' : 'Goods'}
              </Text>
              <Text style={styles.heroSub}>
                {isVehicle
                  ? 'Share a vehicle you have available for a route.'
                  : 'Tell transporters what you need moved and where.'}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.formCard}>
          {/* Type — transporters can post both, customers only goods */}
          {!isEdit && isTransporter && (
            <View style={styles.typeRow}>
              <TouchableOpacity
                style={[styles.typeTile, !isVehicle && styles.typeTileActive]}
                onPress={() => changeType('goods')}
                activeOpacity={0.85}
              >
                <AppIcon
                  name="package"
                  size={22}
                  color={!isVehicle ? COLORS.primary : COLORS.textSecondary}
                />
                <Text
                  style={[styles.typeTileText, !isVehicle && styles.typeTileTextActive]}
                >
                  Goods
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeTile, isVehicle && styles.typeTileActive]}
                onPress={() => changeType('vehicle')}
                activeOpacity={0.85}
              >
                <AppIcon
                  name="truck"
                  size={22}
                  color={isVehicle ? COLORS.primary : COLORS.textSecondary}
                />
                <Text
                  style={[styles.typeTileText, isVehicle && styles.typeTileTextActive]}
                >
                  Vehicle
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <LocationAutocomplete
            label="From Location (Origin)"
            labelIcon="location"
            placeholder="Search origin location..."
            onSelect={setFromLocation}
            value={fromLocation?.description}
            showMapPicker={mapPickerEnabled}
          />

          {/* Destinations — multiple for vehicle, single for goods */}
          {destinations.map((item, index) => (
            <View key={item.key}>
              <View style={styles.destinationLabelRow}>
                <View style={styles.labelRow}>
                  <AppIcon name="flag" size={14} color={COLORS.primary} />
                  <Text style={styles.label}>
                    {isVehicle ? `To Location ${index + 1}` : 'To Location (Destination)'}
                  </Text>
                </View>
                {isVehicle && destinations.length > 1 && (
                  <TouchableOpacity
                    onPress={() => removeDestination(item.key)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="close" size={15} color={COLORS.danger} />
                  </TouchableOpacity>
                )}
              </View>

              <LocationAutocomplete
                placeholder={
                  isVehicle
                    ? `Search destination ${index + 1}...`
                    : 'Search destination location...'
                }
                onSelect={(location) => updateDestination(item.key, location)}
                value={item.location?.description}
                showMapPicker={mapPickerEnabled}
              />
            </View>
          ))}

          {isVehicle && destinations.length < 10 && (
            <TouchableOpacity style={styles.addStopBtn} onPress={addDestination} activeOpacity={0.8}>
              <AppIcon name="plus" size={14} color={COLORS.primary} />
              <Text style={styles.addStopText}>Add another destination</Text>
            </TouchableOpacity>
          )}

          {/* Goods name */}
          {!isVehicle && (
            <View style={styles.inputGroup}>
              <View style={styles.labelRow}>
                <AppIcon name="package" size={15} color={COLORS.primary} />
                <Text style={styles.label}>Goods Name</Text>
              </View>
              <TextInput
                style={styles.input}
                placeholder="e.g. Furniture, 20 cartons of tiles..."
                placeholderTextColor={COLORS.placeholder}
                value={goodsName}
                onChangeText={setGoodsName}
                maxLength={255}
              />
            </View>
          )}

          {/* Vehicle type picture grid */}
          {isVehicle && (
            <View style={styles.inputGroup}>
              <View style={styles.sectionHeadRow}>
                <View style={styles.labelRow}>
                  <AppIcon name="truck" size={15} color={COLORS.primary} />
                  <Text style={styles.label}>Vehicle Type</Text>
                </View>
                {vehicleTypeId ? (
                  <TouchableOpacity
                    onPress={() => setVehicleTypeId(null)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.sectionClear}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {vehicleTypes.length === 0 ? (
                <View style={styles.vtEmpty}>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                  <Text style={styles.vtEmptyText}>Loading vehicle types…</Text>
                </View>
              ) : (
                <View style={styles.vtGrid}>
                  {vehicleTypes.map((vt) => {
                    const active = vehicleTypeId === vt.id;
                    const imageUri = vt.image_url || getLogoUrl(vt.image);
                    return (
                      <TouchableOpacity
                        key={vt.id}
                        style={styles.vtTile}
                        onPress={() => setVehicleTypeId(active ? null : vt.id)}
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
                              <AppIcon
                                name="truckFast"
                                size={26}
                                color={COLORS.primaryDark}
                              />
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
              )}
            </View>
          )}

          {/* Date / Delivery date */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <AppIcon name="calendar" size={15} color={COLORS.primary} />
              <Text style={styles.label}>{isVehicle ? 'Date' : 'Delivery Date'}</Text>
            </View>
            <TouchableOpacity
              style={[styles.dateInput, postDate && styles.dateInputActive]}
              onPress={() => setShowCalendar(true)}
              activeOpacity={0.7}
            >
              <Text
                style={[styles.dateText, !postDate && styles.datePlaceholder]}
                numberOfLines={1}
              >
                {postDate ? formatDisplayDate(postDate) : 'Pick a date'}
              </Text>
              {postDate ? (
                <TouchableOpacity
                  onPress={() => setPostDate('')}
                  style={styles.dateClear}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <AppIcon name="close" size={14} color={COLORS.textSecondary} />
                </TouchableOpacity>
              ) : (
                <AppIcon name="calendar" size={16} color={COLORS.textSecondary} />
              )}
            </TouchableOpacity>
          </View>

          {/* Description */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <AppIcon name="documentText" size={15} color={COLORS.primary} />
              <Text style={styles.label}>Description</Text>
            </View>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Add any details, capacity, timing or handling notes..."
              placeholderTextColor={COLORS.placeholder}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              maxLength={2000}
            />
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, saving && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={saving}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={['#2563EB', '#7C3AED']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitGradient}
            >
              <View style={styles.submitRow}>
                {!saving && <AppIcon name="check" size={16} color={COLORS.white} />}
                <Text style={styles.submitText}>
                  {saving ? 'Saving…' : isEdit ? 'Update Post' : 'Publish Post'}
                </Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <CalendarPicker
        visible={showCalendar}
        onClose={() => setShowCalendar(false)}
        onConfirm={setPostDate}
        value={postDate}
        title={isVehicle ? 'Select Date' : 'Delivery Date'}
        minDate={isEdit && postDate ? postDate : undefined}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },

  hero: { borderRadius: 20, padding: 18, marginBottom: 16 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 20, fontWeight: '800', color: COLORS.white },
  heroSub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.82)',
    marginTop: 3,
  },

  formCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 4,
  },

  typeRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  typeTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.gray50,
  },
  typeTileActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  typeTileText: { fontSize: 13.5, fontWeight: '700', color: COLORS.textSecondary },
  typeTileTextActive: { color: COLORS.primary },

  destinationLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  addStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    paddingVertical: 11,
    marginTop: -6,
    marginBottom: 16,
  },
  addStopText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },

  inputGroup: { marginBottom: 18 },
  input: {
    backgroundColor: COLORS.gray50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 15,
    color: COLORS.text,
  },
  textArea: { height: 100, paddingTop: 12 },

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

  vtGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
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
  vtCardActive: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  vtMedia: {
    width: '100%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vtImage: { width: 50, height: 38 },
  vtLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  vtLabelActive: { color: COLORS.primary },
  vtEmpty: { alignItems: 'center', paddingVertical: 16, gap: 8 },
  vtEmptyText: { fontSize: 12, color: COLORS.textSecondary },

  dateInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.gray50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
  },
  dateInputActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primaryLight },
  dateText: { flex: 1, fontSize: 14.5, fontWeight: '600', color: COLORS.text },
  datePlaceholder: { color: COLORS.placeholder, fontWeight: '400' },
  dateClear: { padding: 4 },

  submitBtn: { borderRadius: 14, overflow: 'hidden', marginTop: 2 },
  submitBtnDisabled: { opacity: 0.7 },
  submitGradient: { paddingVertical: 15, alignItems: 'center', borderRadius: 14 },
  submitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  submitText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
});

export default PostFormScreen;
