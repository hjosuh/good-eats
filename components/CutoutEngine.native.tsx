import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { CutoutEngineProps } from '@/components/CutoutEngine.types';
import { cutoutPage, POP_RATIO, readCutoutReply } from '@/lib/cutoutPage';

const SOURCE = { html: cutoutPage(), baseUrl: 'https://good-eats.app/' };

/** Runs the cutout page out of sight. Mount it early: the first load downloads the models. */
export function CutoutEngine({ job, live, width, shots, onReply }: CutoutEngineProps) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready && job) web.current?.injectJavaScript(`window.__cut(${JSON.stringify(job)});true;`);
  }, [ready, job]);

  const started = useRef(false);
  useEffect(() => {
    if (!ready || (!live && !started.current)) return;
    started.current = true;
    web.current?.injectJavaScript(`window.__live(${JSON.stringify(live)});true;`);
  }, [ready, live]);

  const taken = useRef(shots);
  useEffect(() => {
    if (shots === taken.current) return;
    taken.current = shots;
    web.current?.injectJavaScript('window.__snap();true;');
  }, [shots]);

  const failed = () => onReply({ type: 'problem', id: null, why: 'failed' });

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={live ? { width, height: width * POP_RATIO } : styles.hidden}
    >
      <WebView<object>
        ref={web}
        source={SOURCE}
        originWhitelist={['*']}
        javaScriptEnabled
        style={styles.page}
        scrollEnabled={false}
        // The app has already asked for the camera by now.
        mediaCapturePermissionGrantType="grant"
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        setSupportMultipleWindows={false}
        onMessage={(event) => {
          const reply = readCutoutReply(event.nativeEvent.data);
          if (reply?.type === 'ready') setReady(true);
          if (reply) onReply(reply);
        }}
        onError={failed}
        onContentProcessDidTerminate={failed}
        onRenderProcessGone={failed}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: 'transparent',
  },
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
});
