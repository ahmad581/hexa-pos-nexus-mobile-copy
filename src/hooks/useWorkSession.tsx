import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';
import { toggleCheckInOut } from '../lib/session';

type WorkSession = {
  id: string;
  check_in_time: string;
  check_out_time?: string | null;
  break_duration?: number | null;
};

type WorkSessionContextValue = {
  employeeId: string | null;
  branchId: string | null;
  todaySession: WorkSession | null;
  isCheckedIn: boolean;
  isLoading: boolean;
  isUpdating: boolean;
  loadError: string | null;
  toggle: () => Promise<void>;
};

const WorkSessionContext = createContext<WorkSessionContextValue | null>(null);

async function fetchTodaySession(employeeId: string): Promise<WorkSession | null> {
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('employee_work_sessions')
    .select('id, check_in_time, check_out_time, break_duration')
    .eq('employee_id', employeeId)
    .gte('check_in_time', `${today}T00:00:00`)
    .order('check_in_time', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export function WorkSessionProvider({ children }: PropsWithChildren) {
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [todaySession, setTodaySession] = useState<WorkSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkSession = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) {
        setEmployeeId(null);
        setBranchId(null);
        setTodaySession(null);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('email, branch_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (profileError) throw profileError;

      const email = profile?.email || user.email;
      let employee: { id: string; branch_id: string | null } | null = null;
      if (email) {
        const { data, error } = await supabase
          .from('employees')
          .select('id, branch_id')
          .eq('email', email)
          .eq('is_active', true)
          .maybeSingle();
        if (error) throw error;
        employee = data;
      }

      const nextEmployeeId = employee?.id ?? null;
      setEmployeeId(nextEmployeeId);
      setBranchId(employee?.branch_id ?? profile?.branch_id ?? null);
      setTodaySession(nextEmployeeId ? await fetchTodaySession(nextEmployeeId) : null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load work session';
      setLoadError(message);
      throw error;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkSession().catch((error) => {
      console.error('Unable to load current work session:', error);
    });
  }, [loadWorkSession]);

  const clearWorkSession = useCallback(() => {
    setEmployeeId(null);
    setBranchId(null);
    setTodaySession(null);
    setLoadError(null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (typeof supabase.auth.onAuthStateChange !== 'function') return;

    const { data } = supabase.auth.onAuthStateChange(
      (event: string, session: { user?: unknown } | null) => {
        if (event === 'SIGNED_OUT') {
          clearWorkSession();
        } else if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
          setTimeout(() => {
            loadWorkSession().catch((error) => {
              console.error('Unable to load current work session:', error);
            });
          }, 0);
        }
      }
    );

    return () => data.subscription.unsubscribe();
  }, [clearWorkSession, loadWorkSession]);

  const toggle = useCallback(async () => {
    if (!employeeId || !branchId) {
      throw new Error('Employee or branch information is not available.');
    }

    setIsUpdating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        throw new Error('Please enable location access to check in or out.');
      }

      const servicesOn = await Location.hasServicesEnabledAsync();
      if (!servicesOn) {
        throw new Error('Please turn on location services and try again.');
      }

      await toggleCheckInOut(employeeId, branchId, 'manual');
      setTodaySession(await fetchTodaySession(employeeId));
    } finally {
      setIsUpdating(false);
    }
  }, [branchId, employeeId]);

  const value = useMemo<WorkSessionContextValue>(
    () => ({
      employeeId,
      branchId,
      todaySession,
      isCheckedIn: !!(todaySession && !todaySession.check_out_time),
      isLoading,
      isUpdating,
      loadError,
      toggle,
    }),
    [employeeId, branchId, todaySession, isLoading, isUpdating, loadError, toggle]
  );

  return <WorkSessionContext.Provider value={value}>{children}</WorkSessionContext.Provider>;
}

export function useWorkSession() {
  const context = useContext(WorkSessionContext);
  if (!context) {
    throw new Error('useWorkSession must be used within a WorkSessionProvider');
  }
  return context;
}
