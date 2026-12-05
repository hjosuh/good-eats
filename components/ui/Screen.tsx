import { type ReactElement, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '@/contexts/ThemeContext';
import { gutter } from '@/constants/theme';

type Props = {
  children: ReactNode;
  scroll?: boolean;
  /** Leaves room for the floating / native tab bar. */
  tabbed?: boolean;
  /** Drop the horizontal gutter, for edge-to-edge content. */
  flush?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: ReactElement<any>;
};

export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, 14) + 88;
}

export function Screen({ children, scroll, tabbed, flush, contentStyle, refreshControl }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const bottomPad = tabbed ? tabSpace : Math.max(insets.bottom, 16) + 20;
  const pad = [styles.content, !flush && styles.gutter, contentStyle, { paddingBottom: bottomPad }];

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {scroll ? (
            <ScrollView
              contentContainerStyle={pad}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              refreshControl={refreshControl}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={pad}>{children}</View>
          )}
        </KeyboardAvoidingView>
      </View>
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
  },
  gutter: {
    paddingHorizontal: gutter,
  },
}));
