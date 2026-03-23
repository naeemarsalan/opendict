import React from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {HomeScreen} from '../screens/HomeScreen';
import {ScannerScreen} from '../screens/ScannerScreen';
import {SyncingScreen} from '../screens/SyncingScreen';
import {ProcessingScreen} from '../screens/ProcessingScreen';
import {SummaryScreen} from '../screens/SummaryScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {theme} from '../theme/theme';

export type RootStackParamList = {
  Home: undefined;
  Scanner: undefined;
  Syncing: {recordingId: string};
  Processing: {recordingId: string};
  Summary: {recordingId: string; transcript?: string; summary?: string};
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: {backgroundColor: theme.colors.background},
        animation: 'slide_from_right',
      }}>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen
        name="Scanner"
        component={ScannerScreen}
        options={{
          presentation: 'modal',
          animation: 'slide_from_bottom',
        }}
      />
      <Stack.Screen name="Syncing" component={SyncingScreen} />
      <Stack.Screen name="Processing" component={ProcessingScreen} />
      <Stack.Screen name="Summary" component={SummaryScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
    </Stack.Navigator>
  );
}
