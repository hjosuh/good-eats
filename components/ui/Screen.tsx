import { type ComponentRef, type ReactElement, type ReactNode, type Ref } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '@/contexts/ThemeContext';
import { gutter, maxContentWidth } from '@/constants/theme';

type Props = {
  children: ReactNode;
  scroll?: boolean;
  /** Leaves room for the floating / native tab bar. */
  tabbed?: boolean;
  /** Drop the horizontal gutter, for edge-to-edge content. */
  flush?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: ReactElement<any>;
  /** Scroll and viewport size of the scrolling area (only with `scroll`). */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  /** The scroll view (only with `scroll`), e.g. to jump to a section. */
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
};

export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, 14) + 88;
}

/** Width of the centered content column (the window width on phones). */
export function useContentWidth() {
  return Math.min(useWindowDimensions().width, maxContentWidth);
}

export function Screen({
  children,
  scroll,
  tabbed,
  flush,
  contentStyle,
  refreshControl,
  onScroll,
  onLayout,
  scrollRef,
}: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const bottomPad = tabbed ? tabSpace : Math.max(insets.bottom, 16) + 20;
  const pad = [styles.content, !flush && styles.gutter, contentStyle, { paddingBottom: bottomPad }];

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={pad}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
            onScroll={onScroll}
            scrollEventThrottle={onScroll ? 32 : undefined}
            onLayout={onLayout}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={pad}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: {
    flex: 1,
    backgroundColor: c.bg,
  },
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
  },
  gutter: {
    paddingHorizontal: gutter,
  },
}));
