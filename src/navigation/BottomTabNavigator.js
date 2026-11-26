import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { COLORS } from '../styles/colors';
import AppIcon from '../components/AppIcon';

// Customer screens
import TransportersHomeScreen from '../screens/shared/TransportersHomeScreen';
import TransporterSearchScreen from '../screens/customer/TransporterSearchScreen';
import FavoritesScreen from '../screens/customer/FavoritesScreen';
import MyRequestsScreen from '../screens/customer/MyRequestsScreen';
import SettingsScreen from '../screens/shared/SettingsScreen';

const Tab = createBottomTabNavigator();

const TabIcon = ({ name, label, focused }) => (
  <View style={styles.tabIconContainer}>
    <AppIcon
      name={name}
      size={22}
      color={focused ? COLORS.primary : COLORS.gray400}
    />
    <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>{label}</Text>
  </View>
);

// Header look shared with the stack screens, so a screen opened from the
// footer tabs looks the same as the same screen opened from Home.
const tabHeaderOptions = {
  headerShown: true,
  headerStyle: {
    backgroundColor: '#2563EB',
    elevation: 0,
    shadowOpacity: 0,
  },
  headerTintColor: '#FFFFFF',
  headerTitleStyle: { fontWeight: '600', fontSize: 17 },
};

const CustomerTabNavigator = () => (
  <Tab.Navigator
    screenOptions={{
      headerShown: false,
      tabBarStyle: styles.tabBar,
      tabBarShowLabel: false,
      tabBarActiveTintColor: COLORS.primary,
      tabBarInactiveTintColor: COLORS.gray400,
    }}
  >
    <Tab.Screen
      name="HomeTab"
      component={TransportersHomeScreen}
      options={{
        tabBarIcon: ({ focused }) => <TabIcon name="home" label="Home" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="SearchTab"
      component={TransporterSearchScreen}
      options={{
        ...tabHeaderOptions,
        title: 'Search Transporters',
        tabBarIcon: ({ focused }) => <TabIcon name="search" label="Search" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="FavoritesTab"
      component={FavoritesScreen}
      options={{
        ...tabHeaderOptions,
        title: 'My Favorites',
        tabBarIcon: ({ focused }) => <TabIcon name="star" label="Favorites" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="RequestsTab"
      component={MyRequestsScreen}
      options={{
        ...tabHeaderOptions,
        title: 'My Requests',
        tabBarIcon: ({ focused }) => <TabIcon name="clipboard" label="Requests" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="SettingsTab"
      component={SettingsScreen}
      options={{
        tabBarIcon: ({ focused }) => <TabIcon name="settings" label="Settings" focused={focused} />,
      }}
    />
  </Tab.Navigator>
);

// Transporter tab navigator
import IncomingRequestsScreen from '../screens/transporter/IncomingRequestsScreen';
import MyFleetScreen from '../screens/transporter/MyFleetScreen';
import TransporterSettingsScreen from '../screens/transporter/TransporterSettingsScreen';

const TransporterTabNavigator = () => (
  <Tab.Navigator
    screenOptions={{
      headerShown: false,
      tabBarStyle: styles.tabBar,
      tabBarShowLabel: false,
      tabBarActiveTintColor: COLORS.primary,
      tabBarInactiveTintColor: COLORS.gray400,
    }}
  >
    <Tab.Screen
      name="HomeTab"
      component={TransportersHomeScreen}
      options={{
        tabBarIcon: ({ focused }) => <TabIcon name="home" label="Home" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="IncomingTab"
      component={IncomingRequestsScreen}
      options={{
        ...tabHeaderOptions,
        title: 'Incoming Requests',
        tabBarIcon: ({ focused }) => <TabIcon name="inbox" label="Requests" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="FleetTab"
      component={MyFleetScreen}
      options={{
        ...tabHeaderOptions,
        title: 'My Fleet Services',
        tabBarIcon: ({ focused }) => <TabIcon name="truck" label="Services" focused={focused} />,
      }}
    />
    <Tab.Screen
      name="TransporterSettingsTab"
      component={TransporterSettingsScreen}
      options={{
        tabBarIcon: ({ focused }) => <TabIcon name="settings" label="Settings" focused={focused} />,
      }}
    />
  </Tab.Navigator>
);

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: COLORS.white,
    borderTopWidth: 0,
    height: Platform.OS === 'ios' ? 88 : 65,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 28 : 8,
    elevation: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },
  tabIconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: COLORS.gray400,
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
});

export { CustomerTabNavigator, TransporterTabNavigator };
