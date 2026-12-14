import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { THEME } from '../theme';

import ProfileScreen from '../screens/ProfileScreen';
import PendingOrdersScreen from '../screens/PendingOrdersScreen';
import OrdersInDeliveryScreen from '../screens/OrdersInDeliveryScreen';
import DeliveredOrdersScreen from '../screens/DeliveredOrdersScreen';
import TablesScreen from '../screens/TablesScreen';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export type TabParamList = {
  Profile: undefined;
  Pending: undefined;
  InDelivery: undefined;
  Delivered: undefined;
  Tables: undefined;
};

const Tab = createBottomTabNavigator<TabParamList>();

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

const iconMap: Record<string, MaterialIconName> = {
  Pending: 'schedule',
  InDelivery: 'local-shipping',
  Delivered: 'check-circle',
  Tables: 'table-restaurant',
};

function TabBarIcon({ color, route }: { color: string; route: { name: string } }) {
  return <MaterialIcons name={iconMap[route.name] ?? 'circle'} size={18} color={color} />;
}

export default function MainTabNavigator() {
  const { data: profile } = useQuery(['profile'], async () => {
    const { data: userData } = await supabase.auth.getUser();
    const user = (userData as any)?.user;
    if (!user) return null;
    const { data, error } = await supabase.from('profiles').select('primary_role').eq('user_id', user.id).single();
    if (error) return null;
    return data;
  });

  const role = (profile?.primary_role || '')?.toLowerCase();

  const isManager = useMemo(() => role === 'manager' || role === 'supermanager' || role === 'systemmaster', [role]);
  const isSuperManager = useMemo(() => role === 'supermanager', [role]);
  const isHallManager = useMemo(() => role.includes('hall'), [role]);
  const isDriverManager = useMemo(() => role === 'drivermanager', [role]);
  const isDriver = useMemo(() => role === 'driver', [role]);

  // Decide which tabs to show based on role
  const tabs = useMemo(() => {
    if (isSuperManager || isManager) return ['Pending', 'InDelivery', 'Delivered', 'Tables', 'Profile'];
    if (isHallManager) return ['Tables', 'Profile'];
    if (isDriverManager) return ['Pending', 'InDelivery', 'Delivered', 'Profile'];
    if (isDriver) return ['InDelivery', 'Delivered', 'Profile'];
    return ['Profile'];
  }, [isManager, isSuperManager, isHallManager, isDriverManager, isDriver]);

  return (
    <Tab.Navigator
      screenOptions={({ route }: { route: any }) => ({
        headerShown: false,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIconStyle: styles.tabIcon,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: THEME.colors.primary.main,
        tabBarInactiveTintColor: THEME.colors.text.tertiary,
        tabBarIcon: ({ color }: { color: string }) => (
          <TabBarIcon color={color} route={route} />
        ),
      })}
    >
      {tabs.includes('Pending') && <Tab.Screen name="Pending" component={PendingOrdersScreen} options={{ tabBarLabel: 'Pending' }} />}
      {tabs.includes('InDelivery') && <Tab.Screen name="InDelivery" component={OrdersInDeliveryScreen} options={{ tabBarLabel: 'In delivery' }} />}
      {tabs.includes('Delivered') && <Tab.Screen name="Delivered" component={DeliveredOrdersScreen} options={{ tabBarLabel: 'Delivered' }} />}
      {tabs.includes('Tables') && <Tab.Screen name="Tables" component={TablesScreen} options={{ tabBarLabel: 'Tables' }} />}
      {tabs.includes('Profile') && <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarItemStyle: { display: 'none' } }} />}
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    height: 64,
    paddingBottom: 6,
    paddingTop: 6,
    backgroundColor: THEME.colors.surface.primary,
    borderTopColor: THEME.colors.border.dark,
  },
  tabLabel: {
    fontSize: 10,
    marginTop: 2,
  },
  tabIcon: { marginTop: 1 },
});
