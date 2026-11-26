import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Platform,
} from 'react-native';
import { COLORS } from '../styles/colors';
import AppIcon from './AppIcon';

/**
 * City picker for the Home feed.
 *
 * Only lists cities that actually have subscribed transporters (they come
 * from the /transporters/home facets), so a pick never lands on an empty
 * city unless the user insists.
 */
const CityPickerModal = ({
  visible,
  cities = [],
  selectedCity = null,
  onClose,
  onSelect,
  onUseLocation,
  locating = false,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities;
    return cities.filter((c) => (c.name || '').toLowerCase().includes(q));
  }, [cities, query]);

  const isSelected = (city) =>
    selectedCity &&
    ((city.id && selectedCity.id && city.id === selectedCity.id) ||
      (city.name || '').toLowerCase() === (selectedCity.name || '').toLowerCase());

  const renderCity = ({ item }) => (
    <TouchableOpacity
      style={[styles.row, isSelected(item) && styles.rowSelected]}
      onPress={() => onSelect(item)}
      activeOpacity={0.7}
    >
      <AppIcon name="locationPin" size={16} color={COLORS.primary} style={styles.pin} />
      <Text style={[styles.rowName, isSelected(item) && styles.rowNameSelected]}>
        {item.name}
      </Text>
      <View style={styles.countPill}>
        <Text style={styles.countText}>{item.count}</Text>
      </View>
      {isSelected(item) && (
        <AppIcon name="check" size={16} color={COLORS.primary} style={styles.check} />
      )}
    </TouchableOpacity>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.backdropFill} activeOpacity={1} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>Select City</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <AppIcon name="close" size={18} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.locationRow}
            onPress={onUseLocation}
            activeOpacity={0.7}
            disabled={locating}
          >
            <AppIcon
              name={locating ? 'clock' : 'target'}
              size={18}
              color={COLORS.primary}
              style={styles.locationIcon}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.locationTitle}>
                {locating ? 'Finding your location…' : 'Use my current location'}
              </Text>
              <Text style={styles.locationSub}>Show transporters in the city you are in</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.row, styles.allRow, !selectedCity && styles.rowSelected]}
            onPress={() => onSelect(null)}
            activeOpacity={0.7}
          >
            <AppIcon name="globe" size={16} color={COLORS.textSecondary} style={styles.pin} />
            <Text style={[styles.rowName, !selectedCity && styles.rowNameSelected]}>
              All cities
            </Text>
            {!selectedCity && (
              <AppIcon name="check" size={16} color={COLORS.primary} style={styles.check} />
            )}
          </TouchableOpacity>

          <TextInput
            style={styles.search}
            placeholder="Search city…"
            placeholderTextColor={COLORS.placeholder}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />

          <FlatList
            data={filtered}
            keyExtractor={(item) => `${item.id ?? 'name'}-${item.name}`}
            renderItem={renderCity}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.empty}>
                No subscribed transporters in this city yet.
              </Text>
            }
            contentContainerStyle={{ paddingBottom: Platform.OS === 'ios' ? 24 : 12 }}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  backdropFill: {
    flex: 1,
  },
  sheet: {
    maxHeight: '78%',
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.gray200,
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  close: {
    fontSize: 18,
    color: COLORS.textSecondary,
    fontWeight: '700',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  locationIcon: { fontSize: 20 },
  locationTitle: { fontSize: 14, fontWeight: '700', color: COLORS.primaryDark },
  locationSub: { fontSize: 12, color: COLORS.primaryDark, opacity: 0.75, marginTop: 1 },
  search: {
    backgroundColor: COLORS.inputBackground,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 15,
    color: COLORS.text,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  allRow: { marginBottom: 8 },
  rowSelected: { backgroundColor: '#EFF6FF' },
  pin: { fontSize: 15 },
  rowName: { flex: 1, fontSize: 15, color: COLORS.text, fontWeight: '500' },
  rowNameSelected: { color: COLORS.primary, fontWeight: '700' },
  countPill: {
    backgroundColor: COLORS.gray100,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countText: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary },
  check: { fontSize: 15, color: COLORS.primary, fontWeight: '800' },
  empty: {
    textAlign: 'center',
    color: COLORS.textSecondary,
    fontSize: 13,
    paddingVertical: 24,
  },
});

export default CityPickerModal;
