import {Platform, PermissionsAndroid, Alert} from 'react-native';

export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    // iOS permissions handled via Info.plist; CoreBluetooth prompts automatically
    return true;
  }

  // Android permissions (included for completeness, though targeting iOS)
  if (Platform.OS === 'android' && Platform.Version >= 31) {
    const results = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    const allGranted = Object.values(results).every(
      r => r === PermissionsAndroid.RESULTS.GRANTED,
    );
    if (!allGranted) {
      Alert.alert(
        'Bluetooth Permission Required',
        'OpenDicta needs Bluetooth access to connect to your recording device.',
      );
    }
    return allGranted;
  }

  return true;
}
