import { type ComponentRef, type ReactElement, type ReactNode, type Ref } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '@/contexts/ThemeContext';
import { gutter, maxContentWidth, space } from '@/constants/theme';

type Props = {
  children: ReactNode;
  scroll?: boolean;
  /** Leaves room for the floating / native tab bar. */
  tabbed?: boolean;
  /** For routes presented as a card (`presentation: 'modal'`): on iPhone the card already clears the status bar. */
  sheet?: boolean;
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
  sheet,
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
  const topPad = sheet && Platform.OS === 'ios' ? space.md : insets.top;
  const pad = [styles.content, !flush && styles.gutter, contentStyle, { paddingBottom: bottomPad }];

  return (
    <View style={[styles.root, { paddingTop: topPad, paddingLeft: insets.left, paddingRight: insets.right }]}>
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

/**
 * A scrolling screen for long lists: only the rows near the screen are drawn. `header` and `footer` scroll with the
 * rows, `gap` spaces their sections, and children (sheets, viewers) sit outside the list.
 */
export function ScreenList<T>({
  data,
  renderItem,
  keyExtractor,
  header,
  footer,
  gap,
  tabbed,
  contentStyle,
  refreshControl,
  listRef,
  initialNumToRender = 6,
  children,
}: {
  data: readonly T[];
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T, index: number) => string;
  header?: ReactNode;
  footer?: ReactNode;
  gap?: number;
  tabbed?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: ReactElement<any>;
  listRef?: Ref<FlatList<T>>;
  initialNumToRender?: number;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const bottomPad = tabbed ? tabSpace : Math.max(insets.bottom, 16) + 20;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={listRef}
          data={data}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          initialNumToRender={initialNumToRender}
          maxToRenderPerBatch={6}
          windowSize={7}
          ListHeaderComponent={header ? <View style={{ gap }}>{header}</View> : undefined}
          ListFooterComponent={footer ? <View style={{ gap }}>{footer}</View> : undefined}
          contentContainerStyle={[styles.content, styles.gutter, contentStyle, { paddingBottom: bottomPad }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
        />
      </KeyboardAvoidingView>
      {children}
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
