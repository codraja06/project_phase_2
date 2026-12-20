import React from 'react';
import { TouchableOpacity, StyleSheet, Platform, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { COLORS } from '../theme/colors';

interface Props {
  activeRoute: string;
  onPress: () => void;
}

/** Persistent floating launcher giving citizens instant access to CivicTrack Assistant from any tab. */
export const FloatingAssistantLauncher: React.FC<Props> = ({ activeRoute, onPress }) => {
  const { isWide } = useBreakpoint();
  if (activeRoute === 'CivicAssistant' || activeRoute === 'ReportIssue') return null;

  return (
    <TouchableOpacity
      testID="floating-assistant-launcher"
      accessibilityRole="button"
      accessibilityLabel="Open CivicTrack Assistant"
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        styles.fab,
        !isWide && styles.fabMobile,
      ]}
    >
      <Ionicons name="chatbubbles-outline" size={20} color="#FFFFFF" />
      {isWide && (
        <View>
          <Text style={styles.label}>Assistant</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: COLORS.primary,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
    zIndex: 90,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 4px 12px rgba(24,24,27,0.18)' } as any)
      : { elevation: 6 }),
  },
  fabMobile: {
    right: 16,
    bottom: 78,
    width: 48,
    paddingHorizontal: 0,
    justifyContent: 'center',
  },
  label: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
