import * as ImagePicker from 'expo-image-picker';

export type PhotoSource = 'camera' | 'library';

const PICKER: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true,
  aspect: [1, 1],
  quality: 1,
};

export async function askForCamera() {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('camera access is off. turn it on in settings to take a profile photo.');
}

/** Takes or chooses a square photo. Null when they back out. */
export async function pickProfilePhoto(source: PhotoSource) {
  if (source === 'camera') await askForCamera();
  const result = await (source === 'camera'
    ? ImagePicker.launchCameraAsync({ ...PICKER, cameraType: ImagePicker.CameraType.front })
    : ImagePicker.launchImageLibraryAsync(PICKER));
  return result.canceled ? null : result.assets?.[0]?.uri ?? null;
}
