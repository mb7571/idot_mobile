import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  StyleSheet,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { COLORS } from '../../styles/colors';
import AppIcon from '../../components/AppIcon';
import { serviceRequestAPI, settingsAPI } from '../../api';
import LocationAutocomplete from '../../components/LocationAutocomplete';
import CalendarPicker from '../../components/CalendarPicker';
import { getLogoUrl } from '../../utils/helpers';

const formatDisplayDate = (dateString) => {
  if (!dateString) return '';
  const [y, m, d] = dateString.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const ServiceRequestScreen = ({ route, navigation }) => {
  const { transporterId, transporter } = route.params;

  const [fromLocation, setFromLocation] = useState(null);
  const [toLocation, setToLocation] = useState(null);
  const [selectedVehicleType, setSelectedVehicleType] = useState(null);
  const [preferredDate, setPreferredDate] = useState('');
  const [showCalendar, setShowCalendar] = useState(false);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // "Pick on Map" is an admin-controlled feature switch, hidden by default
  // (same switch as the Search Transporters screen).
  const [mapPickerEnabled, setMapPickerEnabled] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await settingsAPI.getPublicSettings();
        const value = res.data?.data?.search_map_picker_enabled;
        setMapPickerEnabled(value === '1' || value === 1 || value === true);
      } catch {
        // Keep the safe default (map picker hidden)
      }
    })();
  }, []);

  // Switch origin and destination in one tap
  const swapLocations = () => {
    setFromLocation(toLocation);
    setToLocation(fromLocation);
  };

  // Vehicle types offered by THIS transporter only (from their fleet).
  // Falls back to an empty list if the fleet has no types — in that case
  // the vehicle selector is hidden and the backend leaves the field null.
  const transporterVehicleTypes = useMemo(() => {
    const fleet = transporter?.fleet || [];
    const seen = new Map();
    fleet.forEach((f) => {
      if (Array.isArray(f.vehicle_types)) {
        f.vehicle_types.forEach((vt) => {
          if (vt?.id && !seen.has(vt.id)) seen.set(vt.id, vt);
        });
      }
      if (f.vehicle_type?.id && !seen.has(f.vehicle_type.id)) {
        seen.set(f.vehicle_type.id, f.vehicle_type);
      }
    });
    return Array.from(seen.values());
  }, [transporter]);

  const handleSubmit = async () => {
    if (!fromLocation?.description) {
      Alert.alert('Required', 'Please select a pickup (from) location.');
      return;
    }
    if (!toLocation?.description) {
      Alert.alert('Required', 'Please select a delivery (to) location.');
      return;
    }

    setLoading(true);
    try {
      // Backend expects these exact field names:
      await serviceRequestAPI.submit({
        transporter_profile_id: transporterId,
        vehicle_type_id: selectedVehicleType?.id,
        from_location_address: fromLocation.description,
        from_latitude: fromLocation.latitude,
        from_longitude: fromLocation.longitude,
        to_location_address: toLocation.description,
        to_latitude: toLocation.latitude,
        to_longitude: toLocation.longitude,
        message: message.trim() || undefined,
        preferred_date: preferredDate || undefined,
      });
      Alert.alert('Success', 'Service request submitted successfully!', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error) {
      const msg = error.response?.data?.message || 'Failed to submit request.';
      const errors = error.response?.data?.errors;
      if (errors) {
        const firstError = Object.values(errors)[0]?.[0];
        Alert.alert('Validation Error', firstError || msg);
      } else {
        Alert.alert('Error', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Transporter hero card */}
        <LinearGradient
          colors={['#2563EB', '#1E40AF']}
          style={styles.hero}
        >
          <Text style={styles.heroLabel}>Sending request to</Text>
          <Text style={styles.heroName} numberOfLines={2}>
            {transporter?.business_name || 'Transporter'}
          </Text>
          {transporter?.business_type?.name && (
            <View style={styles.heroTypeBadge}>
              <Text style={styles.heroTypeText}>
                {transporter.business_type.name}
              </Text>
            </View>
          )}
        </LinearGradient>

        {/* Form card */}
        <View style={styles.formCard}>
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
              <Text style={styles.swapIcon}>⇅</Text>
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

          {/* Vehicle Type - grid of picture cards (this transporter's fleet only) */}
          {transporterVehicleTypes.length > 0 && (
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

                {transporterVehicleTypes.map((vt) => {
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
            </View>
          )}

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

          <View style={styles.divider} />

          {/* Preferred date — calendar with presets */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <AppIcon name="calendar" size={15} color={COLORS.text} />
              <Text style={styles.label}>Preferred Date</Text>
            </View>
            <TouchableOpacity
              style={[styles.dateInput, preferredDate && styles.dateInputActive]}
              onPress={() => setShowCalendar(true)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.dateText,
                  !preferredDate && styles.datePlaceholder,
                ]}
                numberOfLines={1}
              >
                {preferredDate
                  ? formatDisplayDate(preferredDate)
                  : 'Pick a date (optional)'}
              </Text>
              {preferredDate ? (
                <TouchableOpacity
                  onPress={() => setPreferredDate('')}
                  style={styles.dateClear}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <AppIcon name="close" size={14} color={COLORS.textSecondary} />
                </TouchableOpacity>
              ) : (
                <Text style={styles.dateChevron}>▾</Text>
              )}
            </TouchableOpacity>
            <Text style={styles.hint}>Tap to open the calendar</Text>
          </View>

          {/* Message */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <AppIcon name="message" size={15} color={COLORS.text} />
              <Text style={styles.label}>Message / Details</Text>
            </View>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Enter any additional details..."
              placeholderTextColor={COLORS.placeholder}
              value={message}
              onChangeText={setMessage}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
            />
          </View>

          {/* Submit */}
          <TouchableOpacity
            style={[styles.submitBtn, loading && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={['#2563EB', '#7C3AED']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitGradient}
            >
              <View style={styles.submitRow}>
                {!loading && <AppIcon name="send" size={16} color={COLORS.white} />}
                <Text style={styles.submitText}>
                  {loading ? 'Submitting…' : 'Submit Service Request'}
                </Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Calendar modal */}
      <CalendarPicker
        visible={showCalendar}
        onClose={() => setShowCalendar(false)}
        onConfirm={setPreferredDate}
        value={preferredDate}
        title="Preferred Date"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flex: 1 },
  content: {
    padding: 16,
    paddingBottom: 32,
  },

  // Hero
  hero: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.75)',
    marginBottom: 4,
  },
  heroName: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.white,
    marginBottom: 10,
  },
  heroTypeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  heroTypeText: { color: COLORS.white, fontSize: 12, fontWeight: '600' },

  // Form card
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
  swapIcon: { fontSize: 13, fontWeight: '800', color: COLORS.primaryDark },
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

  divider: {
    height: 1,
    backgroundColor: COLORS.gray100,
    marginVertical: 16,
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
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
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
  hint: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 5,
    fontStyle: 'italic',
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

  // Date input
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
  dateInputActive: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  dateText: { flex: 1, fontSize: 15, color: COLORS.text, fontWeight: '600' },
  datePlaceholder: {
    color: COLORS.placeholder,
    fontWeight: '400',
  },
  dateChevron: { fontSize: 14, color: COLORS.textSecondary },
  dateClear: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.gray200,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dateClearText: { fontSize: 11, color: COLORS.gray600, fontWeight: '700' },

  // Submit
  submitBtn: { borderRadius: 14, overflow: 'hidden', marginTop: 4 },
  submitBtnDisabled: { opacity: 0.7 },
  submitGradient: {
    paddingVertical: 16,
    alignItems: 'center',
    borderRadius: 14,
  },
  submitText: { color: COLORS.white, fontSize: 16, fontWeight: '700' },
});

export default ServiceRequestScreen;
