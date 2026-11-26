import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../styles/colors';

/**
 * Single icon component for the whole app.
 *
 * Usage: <AppIcon name="search" size={18} color={COLORS.primary} />
 * Use one of the semantic names below, or any MaterialCommunityIcons name.
 */
export const ICONS = {
  // Navigation
  home: 'home-variant-outline',
  homeFilled: 'home-variant',
  search: 'magnify',
  star: 'star',
  starOutline: 'star-outline',
  clipboard: 'clipboard-text-outline',
  settings: 'cog-outline',
  inbox: 'tray-arrow-down',

  // Logistics
  truck: 'truck-outline',
  truckFast: 'truck-fast-outline',
  package: 'package-variant-closed',
  weight: 'scale-balance',
  compass: 'compass-outline',
  routes: 'map-marker-path',
  swap: 'swap-vertical',
  arrowRight: 'arrow-right',
  chevronRight: 'chevron-right',

  // Places
  location: 'map-marker',
  locationPin: 'map-marker-outline',
  map: 'map-outline',
  flag: 'flag-checkered',
  city: 'city-variant-outline',
  globe: 'web',
  target: 'crosshairs-gps',
  pin: 'pin-outline',
  building: 'office-building-outline',

  // People & contact
  person: 'account-outline',
  people: 'account-group-outline',
  phone: 'phone-outline',
  mobile: 'cellphone',
  email: 'email-outline',
  message: 'message-text-outline',
  send: 'send-outline',
  wave: 'hand-wave-outline',

  // Actions & states
  pencil: 'pencil-outline',
  trash: 'trash-can-outline',
  close: 'close',
  plus: 'plus',
  power: 'power',
  check: 'check',
  checkCircle: 'check-circle',
  verified: 'check-decagram',
  lock: 'lock-outline',
  unlock: 'lock-open-variant-outline',
  shield: 'shield-check-outline',
  warning: 'alert-outline',
  alertCircle: 'alert-circle-outline',
  siren: 'alarm-light-outline',
  refresh: 'refresh',
  online: 'circle',
  offline: 'circle-outline',
  neutral: 'circle-slice-8',
  tool: 'wrench-outline',

  // Money & plans
  gift: 'gift-outline',
  crown: 'crown-outline',
  rocket: 'rocket-launch-outline',
  sparkles: 'star-four-points-outline',
  gem: 'diamond-stone',
  medal: 'medal-outline',
  trophy: 'trophy-outline',
  infinity: 'infinity',
  flask: 'flask-outline',
  receipt: 'receipt',
  document: 'file-document-outline',
  card: 'credit-card-outline',
  chart: 'chart-box-outline',
  tag: 'tag-outline',
  calendar: 'calendar-blank-outline',
  clock: 'clock-outline',
  bell: 'bell-outline',
  help: 'help-circle-outline',
  info: 'information-outline',
  logout: 'logout',
  documentText: 'file-document-edit-outline',
};

const AppIcon = ({ name, size = 18, color = COLORS.text, style }) => (
  <MaterialCommunityIcons
    name={ICONS[name] || name}
    size={size}
    color={color}
    style={style}
  />
);

// Small icon followed by a line of text, e.g. "📱 98765 43210" rows.
export const IconLabel = ({
  icon,
  children,
  size = 13,
  color = COLORS.textSecondary,
  style,
  textStyle,
  numberOfLines,
}) => (
  <View style={[styles.row, style]}>
    <AppIcon name={icon} size={size} color={color} />
    <Text style={textStyle} numberOfLines={numberOfLines}>
      {children}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
});

export default AppIcon;
