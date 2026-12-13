import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import MaterialIcon from '../lib/Icon';
import { supabase } from '../services/supabase';
import { COLORS, TYPOGRAPHY, SPACING } from '../theme';
import AppHeader from '../components/AppHeader';
import { useWorkSession } from '../hooks/useWorkSession';

type UserData = {
  profile_id: string;
  employee_id: string | null;
  email: string;
  full_name?: string;
  primary_role?: string;
  branch_id?: string | null;
  hourly_rate?: number | null;
};

type WorkSession = {
  id: string;
  check_in_time: string;
  check_out_time?: string | null;
  break_duration?: number | null;
};

const ProfileScreen = () => {
  const [userData, setUserData] = useState<UserData | null>(null);
  const [workSessions, setWorkSessions] = useState<WorkSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const navigation = useNavigation();
  const { todaySession, isCheckedIn } = useWorkSession();

  const loadRecentSessions = useCallback(async (employeeId: string) => {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('employee_work_sessions')
      .select('*')
      .eq('employee_id', employeeId)
      .gte('check_in_time', since)
      .order('check_in_time', { ascending: false });
    if (error) {
      console.warn('loadRecentSessions error:', error.message);
      return;
    }
    if (data) setWorkSessions(data);
  }, []);

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        Alert.alert('Logout Error', error.message || 'Failed to logout');
        return;
      }
      setUserData(null);
      setWorkSessions([]);
      (navigation as any).reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (err: any) {
      Alert.alert('Logout Error', err?.message || 'An unexpected error occurred');
    }
  };

  useEffect(() => {
    const loadUserData = async () => {
      try {
        setIsLoading(true);

        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) {
          Alert.alert('Error', 'Could not fetch user data');
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('id, email, first_name, last_name, primary_role, branch_id')
          .eq('user_id', user.id)
          .maybeSingle();
        if (profileError) console.warn('Profile fetch error:', profileError.message);

        const email = profile?.email || user.email || '';
        const profileBranchId = profile?.branch_id ?? null;

        let employeeId: string | null = null;
        let employeeBranchId: string | null = null;
        if (email) {
          const { data: employee, error: empError } = await supabase
            .from('employees')
            .select('id, branch_id, is_active, hourly_rate')
            .eq('email', email)
            .eq('is_active', true)
            .maybeSingle();
          if (empError) console.warn('Employee fetch error:', empError.message);
          if (employee) {
            employeeId = employee.id;
            employeeBranchId = employee.branch_id ?? null;
          }
        }

        const resolved: UserData = {
          profile_id: profile?.id ?? user.id,
          employee_id: employeeId,
          email,
          full_name: profile
            ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || 'User'
            : user.user_metadata?.full_name || 'User',
          primary_role: profile?.primary_role,
          branch_id: employeeBranchId || profileBranchId,
          hourly_rate: profile?.hourly_rate ?? null,
        };
        setUserData(resolved);

      } catch (error: any) {
        console.error('Error loading user data:', error);
        Alert.alert('Error', 'Failed to load user profile');
      } finally {
        setIsLoading(false);
      }
    };

    loadUserData();
    }, []);

    useFocusEffect(useCallback(() => {
      if (userData?.employee_id) {
        void loadRecentSessions(userData.employee_id);
      }
    }, [loadRecentSessions, userData?.employee_id]));

    const groupedSessions = React.useMemo(() => {
      const groups: Record<string, WorkSession[]> = {};
      for (const s of workSessions) {
        const day = new Date(s.check_in_time).toISOString().slice(0, 10);
        (groups[day] ||= []).push(s);
      }
      return Object.entries(groups).sort((a, b) => (a[0] < b[0] ? 1 : -1));
    }, [workSessions]);

    if (isLoading) {
      return (
        <View style={styles.container}>
          <AppHeader title="Profile" subtitle="Loading profile…" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      );
    }

    if (!userData) {
      return (
        <View style={styles.container}>
          <AppHeader title="Profile" subtitle="Profile unavailable" />
          <Text style={styles.loadingText}>No user data available</Text>
        </View>
      );
    }

    const getSessionHours = (s: WorkSession): number => {
      if (!s.check_out_time) return 0;
      const ms = new Date(s.check_out_time).getTime() - new Date(s.check_in_time).getTime();
      const hours = ms / (1000 * 60 * 60) - (s.break_duration || 0) / 60;
      return Math.max(0, Math.round(hours * 100) / 100);
    };

    const getSessionEarnings = (s: WorkSession): number => {
      const rate = userData?.hourly_rate ?? 0;
      return Math.round(getSessionHours(s) * rate * 100) / 100;
    };

    const formatMoney = (n: number) => `$${n.toFixed(2)}`;

  return (
    <View style={styles.container}>
      <AppHeader title="Profile" subtitle={userData.full_name || userData.email} />
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <View style={styles.content}>
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              <MaterialIcon name="person" size={30} color={COLORS.primary.main} />
            </View>
            <View style={styles.profileIdentity}>
              <Text style={styles.profileName}>{userData.full_name || 'User'}</Text>
              <Text style={styles.profileRole}>{userData.primary_role || 'Team member'}</Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Personal information</Text>
            <View style={styles.infoCard}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Email</Text>
                <Text style={styles.infoValue}>{userData.email}</Text>
              </View>
              {!!userData.branch_id && (
                <View style={[styles.infoRow, styles.lastInfoRow]}>
                  <Text style={styles.infoLabel}>Branch</Text>
                  <Text style={styles.infoValue}>{userData.branch_id}</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Check in / out</Text>
            <View style={styles.shiftCard}>
              <View style={styles.shiftHeading}>
                <View style={[styles.statusDot, isCheckedIn && styles.statusDotActive]} />
                <Text style={styles.shiftStatus}>{isCheckedIn ? 'Checked in' : 'Checked out'}</Text>
              </View>
              <TouchableOpacity
                style={styles.logoutButton}
                onPress={handleLogout}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Log out"
              >
                <MaterialIcon name="logout" size={18} color={COLORS.error} />
                <Text style={styles.logoutButtonText}>Log out</Text>
              </TouchableOpacity>
              {!userData.employee_id && (
                <Text style={styles.lastEvent}>No employee record found for {userData.email}</Text>
              )}
              {todaySession && (
                <View style={styles.sessionSummary}>
                  <Text style={styles.lastEvent}>
                    Checked in at {new Date(todaySession.check_in_time).toLocaleTimeString()}
                  </Text>
                  {todaySession.check_out_time && (
                    <>
                      <Text style={styles.lastEvent}>
                        Checked out at {new Date(todaySession.check_out_time).toLocaleTimeString()}
                      </Text>
                      <Text style={styles.lastEvent}>
                        {getSessionHours(todaySession)} h · {formatMoney(getSessionEarnings(todaySession))}
                      </Text>
                    </>
                  )}
                </View>
              )}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionHeader}>Recent work sessions</Text>
            {groupedSessions.length > 0 ? (
              groupedSessions.map(([day, sessions]) => (
                <View key={day} style={styles.sessionGroup}>
                  <Text style={styles.sessionDay}>{new Date(`${day}T00:00:00`).toLocaleDateString()}</Text>
                  {sessions.map((session) => (
                    <View key={session.id} style={styles.workHistoryItem}>
                      <Text style={styles.workTitle}>
                        {new Date(session.check_in_time).toLocaleTimeString()} – {session.check_out_time
                          ? new Date(session.check_out_time).toLocaleTimeString()
                          : 'In progress'}
                      </Text>
                      {session.check_out_time && (
                        <Text style={styles.workDate}>
                          {getSessionHours(session).toFixed(2)} h · {formatMoney(getSessionEarnings(session))}
                        </Text>
                      )}
                    </View>
                  ))}
                </View>
              ))
            ) : (
              <View style={styles.infoCard}>
                <Text style={styles.text}>No work sessions available</Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background.primary },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl,
    backgroundColor: COLORS.background.primary,
  },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  logoutButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border.light,
    backgroundColor: COLORS.background.primary,
    marginBottom: SPACING.md,
  },
  logoutButtonText: { color: COLORS.error, fontSize: TYPOGRAPHY.fontSize.sm, fontWeight: TYPOGRAPHY.fontWeight.semibold as any },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface.primary,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border.light,
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary.light,
  },
  profileIdentity: { marginLeft: SPACING.md, flex: 1 },
  profileName: { color: COLORS.text.primary, fontSize: TYPOGRAPHY.fontSize.lg, fontWeight: TYPOGRAPHY.fontWeight.semibold as any },
  profileRole: { color: COLORS.text.tertiary, fontSize: TYPOGRAPHY.fontSize.sm, marginTop: SPACING.xs },
  section: { marginBottom: SPACING.xl },
  infoCard: { backgroundColor: COLORS.surface.primary, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border.light, paddingHorizontal: SPACING.lg },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border.light },
  lastInfoRow: { borderBottomWidth: 0 },
  infoLabel: { color: COLORS.text.tertiary, fontSize: TYPOGRAPHY.fontSize.sm },
  infoValue: { flex: 1, textAlign: 'right', color: COLORS.text.primary, fontSize: TYPOGRAPHY.fontSize.sm },
  shiftCard: {
    backgroundColor: COLORS.surface.primary,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border.light,
    padding: SPACING.lg,
  },
  shiftHeading: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.md },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.text.disabled, marginRight: SPACING.sm },
  statusDotActive: { backgroundColor: COLORS.primary.main },
  shiftStatus: {
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
    color: COLORS.text.primary,
  },
  lastEvent: { fontSize: TYPOGRAPHY.fontSize.sm, color: COLORS.text.tertiary, fontStyle: 'italic' },
  sessionSummary: { borderTopWidth: 1, borderTopColor: COLORS.border.light, paddingTop: SPACING.md, gap: SPACING.xs },
  sectionHeader: {
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.semibold as any,
    color: COLORS.text.primary,
    marginBottom: SPACING.md,
  },
  text: {
    fontSize: TYPOGRAPHY.fontSize.md,
    fontWeight: TYPOGRAPHY.fontWeight.regular as any,
    color: COLORS.text.primary,
    marginBottom: SPACING.md,
    lineHeight: 22,
  },
  workHistoryItem: {
    backgroundColor: COLORS.surface.primary,
    borderRadius: 10,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border.light,
  },
  sessionGroup: { marginBottom: SPACING.md },
  sessionDay: { color: COLORS.text.tertiary, fontSize: TYPOGRAPHY.fontSize.xs, fontWeight: TYPOGRAPHY.fontWeight.semibold as any, marginBottom: SPACING.sm },
  workTitle: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.medium as any,
    color: COLORS.text.primary,
    marginBottom: SPACING.xs,
  },
  workDate: { fontSize: TYPOGRAPHY.fontSize.sm, color: COLORS.text.tertiary },
  loadingText: { fontSize: TYPOGRAPHY.fontSize.md, color: COLORS.text.tertiary },
});

export default ProfileScreen;
