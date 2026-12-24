import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { CutoutEngineProps } from '@/components/CutoutEngine.types';
import { cutoutPage, readCutoutReply } from '@/lib/cutoutPage';

const SOURCE = { html: cutoutPage(), baseUrl: 'https://good-eats.app/' };

/** Runs the cutout page out of sight. Mount it early: the first load downloads the models. */
export function CutoutEngine({ job, onReply }: CutoutEngineProps) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready && job) web.current?.injectJavaScript(`window.__cut(${JSON.stringify(job)});true;`);
  }, [ready, job]);

  const failed = () => onReply({ type: 'problem', id: null, why: 'failed' });

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.hidden}>
      <WebView<object>
        ref={web}
        source={SOURCE}
        originWhitelist={['*']}
        javaScriptEnabled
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
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
});
