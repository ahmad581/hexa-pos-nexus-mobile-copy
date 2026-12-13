import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import LoginScreen from '../screens/LoginScreen';
import MainTabNavigator from './MainTabNavigator';
import MenuScreen from '../screens/MenuScreen';
import { WorkSessionProvider } from '../hooks/useWorkSession';

export type RootStackParamList = {
  Login: undefined;
  App: undefined;
  Menu: {
    tableId?: string;
    tableNumber?: string | number;
    editingOrderId?: string | null;
    origin?: string;
  } | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <NavigationContainer>
      <WorkSessionProvider>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="App" component={MainTabNavigator} />
          <Stack.Screen name="Menu" component={MenuScreen} />
        </Stack.Navigator>
      </WorkSessionProvider>
    </NavigationContainer>
  );
}
