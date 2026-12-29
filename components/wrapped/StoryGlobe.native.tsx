import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { globePage } from '@/components/wrapped/globePage';
import type { StoryGlobeHandle, StoryGlobeProps } from './StoryGlobe.types';

/** The story's globe. Touches go through it: the slide handles them, so a tap still turns the page. */
export const StoryGlobe = forwardRef<StoryGlobeHandle, StoryGlobeProps>(function StoryGlobe({ config, onEvent }, ref) {
  const web = useRef<WebView<object>>(null);
  const [html] = useState(() => globePage(config));
  useImperativeHandle(
    ref,
    () => ({ tell: (command) => web.current?.injectJavaScript(`window.__globe&&window.__globe(${JSON.stringify(command)});true;`) }),
    []
  );
  const failed = (message: string) => onEvent({ type: 'error', message });
  const background = { backgroundColor: config.colors.sky };
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <WebView<object>
        ref={web}
        source={{ html, baseUrl: 'https://good-eats.app/' }}
        originWhitelist={['*']}
        onMessage={(event) => {
          try {
            onEvent(JSON.parse(event.nativeEvent.data));
          } catch {
            // Not one of ours.
          }
        }}
        onError={() => failed('the globe did not load')}
        onContentProcessDidTerminate={() => failed('the globe stopped')}
        onRenderProcessGone={() => failed('the globe stopped')}
        javaScriptEnabled
        scrollEnabled={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        style={[StyleSheet.absoluteFill, background]}
        containerStyle={StyleSheet.absoluteFill}
      />
    </View>
  );
});
