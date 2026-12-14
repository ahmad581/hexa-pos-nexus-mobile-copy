import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import MaterialIcon from '../lib/Icon';
import { COLORS, SPACING, TYPOGRAPHY } from '../theme';
import { useWorkSession } from '../hooks/useWorkSession';

type ProfileNavigation = {
  Profile: undefined;
};

type AppHeaderProps = {
  title?: string;
  subtitle?: string;
  rightAction?: React.ReactNode;
};

export function CheckInOutButton() {
  const { employeeId, branchId, isCheckedIn, isLoading, isUpdating, loadError, toggle } =
    useWorkSession();

  const handleCheckInOut = async () => {
    if (loadError) {
      Alert.alert('Check-in/out unavailable', loadError);
      return;
    }
    if (!employeeId || !branchId) {
      Alert.alert('Missing information', 'Employee or branch information is not available.');
      return;
    }

    try {
      await toggle();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Could not update your work session.';
      console.error('Check-in/out failed:', error);
      Alert.alert('Check-in/out failed', message);
    }
  };

  return (
    <TouchableOpacity
      style={styles.attendanceButton}
      accessibilityRole="button"
      accessibilityLabel={isCheckedIn ? 'Check out' : 'Check in'}
      onPress={handleCheckInOut}
      disabled={isLoading || isUpdating}
    >
      {isUpdating ? (
        <ActivityIndicator size="small" color={COLORS.surface.primary} />
      ) : (
        <>
          <MaterialIcon
            name={isCheckedIn ? 'logout' : 'login'}
            size={16}
            color={COLORS.surface.primary}
          />
          <Text style={styles.attendanceLabel}>{isCheckedIn ? 'Check out' : 'Check in'}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

export default function AppHeader({ title, subtitle, rightAction }: AppHeaderProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const { width } = useWindowDimensions();
  const navigation = useNavigation<NavigationProp<ProfileNavigation>>();

  const openProfile = () => {
    setIsDrawerOpen(false);
    navigation.navigate('Profile');
  };

  return (
    <>
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <TouchableOpacity
            style={styles.menuButton}
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
            onPress={() => setIsDrawerOpen(true)}
          >
            <MaterialIcon name="menu" size={24} color={COLORS.text.primary} />
          </TouchableOpacity>
          {title || subtitle ? (
            <View style={styles.titleContainer}>
              {!!title && <Text style={styles.title}>{title}</Text>}
              {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            </View>
          ) : (
            <View style={styles.titleSpacer} />
          )}
          <CheckInOutButton />
          {rightAction}
        </View>
      </View>

      <Modal
        visible={isDrawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDrawerOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="Close navigation menu"
            onPress={() => setIsDrawerOpen(false)}
          />
          <View style={[styles.drawer, { width: Math.min(320, Math.max(260, width * 0.82)) }]}>
            <View style={styles.drawerHeading}>
              <Text style={styles.drawerTitle}>Navigation</Text>
              <TouchableOpacity
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close navigation menu"
                onPress={() => setIsDrawerOpen(false)}
              >
                <MaterialIcon name="close" size={20} color={COLORS.text.secondary} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.profileItem}
              accessibilityRole="button"
              onPress={openProfile}
            >
              <MaterialIcon name="person" size={20} color={COLORS.primary.main} />
              <Text style={styles.profileLabel}>Profile</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.surface.primary,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.light,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  headerContent: {
    width: '100%',
    maxWidth: 1100,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: COLORS.background.primary,
  },
  attendanceButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: 8,
    backgroundColor: COLORS.primary.main,
  },
  attendanceLabel: {
    color: COLORS.surface.primary,
    fontSize: TYPOGRAPHY.fontSize.xs,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  titleContainer: {
    flex: 1,
    marginLeft: SPACING.md,
  },
  titleSpacer: {
    flex: 1,
  },
  title: {
    color: COLORS.text.primary,
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  subtitle: {
    color: COLORS.text.secondary,
    fontSize: TYPOGRAPHY.fontSize.xs,
    marginTop: 2,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.overlay,
  },
  drawer: {
    height: '100%',
    backgroundColor: COLORS.surface.primary,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    shadowColor: '#000000',
    shadowOffset: { width: 2, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 8,
  },
  drawerHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.light,
  },
  drawerTitle: {
    color: COLORS.text.primary,
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
  },
  closeButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.light,
  },
  profileLabel: {
    color: COLORS.text.primary,
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.medium as any,
    marginLeft: SPACING.md,
  },
});
