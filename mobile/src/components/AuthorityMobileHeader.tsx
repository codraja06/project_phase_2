import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMobileMenu } from '../contexts/MobileMenuContext';
import { TYPOGRAPHY } from '../theme/typography';
import { COLORS } from '../theme/colors';
import Animated, { FadeInDown } from 'react-native-reanimated';

interface Props {
  title: string;
  subtitle?: string;
  rightNode?: React.ReactNode;
}

export const AuthorityMobileHeader: React.FC<Props> = ({ title, subtitle, rightNode }) => {
  const { toggleMenu } = useMobileMenu();
  const insets = useSafeAreaInsets();

  return (
    <Animated.View
      entering={FadeInDown.duration(400)}
      style={[
        styles.header,
        {
          paddingTop: insets.top + 12,
          paddingLeft: Math.max(insets.left, 16),
          paddingRight: Math.max(insets.right, 16),
        }
      ]}
    >
      <TouchableOpacity onPress={toggleMenu} style={styles.menuBtn} accessibilityRole="button" accessibilityLabel="Open Menu">
        <Ionicons name="menu" size={22} color={COLORS.textPrimary} />
      </TouchableOpacity>

      <View style={styles.textContainer}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>

      <View style={styles.rightSection}>
        {rightNode}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    zIndex: 100,
  },
  menuBtn: {
    width: 40, height: 40, borderRadius: 8,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center', justifyContent: 'center',
    marginRight: 12,
  },
  textContainer: {
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  title: {
    ...TYPOGRAPHY.h3,
    color: COLORS.textPrimary,
    fontSize: 17,
    lineHeight: 22,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  rightSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    flexShrink: 0,
  }
});
