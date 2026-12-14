import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StatusBar,
  FlatList,
  Modal,
  Platform,
  Image,
  KeyboardAvoidingView,
  Switch,
  BackHandler,
  Linking,
  RefreshControl,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView as SafeAreaContainer } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { Colors, LightColors, DarkColors } from './src/theme/colors';
import { MobileAPI, setAuthToken, setTokenCallbacks, setApiUrl, getApiUrl } from './src/services/api';
import {
  DEFAULT_LIVE_API_URL,
  LOCAL_WIFI_API_URL,
  IS_DEV_MODE,
  PRIVACY_POLICY_URL,
} from './src/config/env';
import { LangCode, SUPPORTED_LANGUAGES, mt } from './src/i18n/translations';
import { MobileStorage, OfflineTxnItem } from './src/services/storage';
import { PlanningMobileTab } from './src/screens/PlanningMobileTab';
import { WalletsLoansMobileTab } from './src/screens/WalletsLoansMobileTab';
import { AssistantMobileTab } from './src/screens/AssistantMobileTab';
import { MobileTour, TourStep } from './src/components/MobileTour';
import { MobileGuidanceModal } from './src/components/MobileGuidanceModal';

type MobileTabId =
  | 'dashboard'
  | 'transactions'
  | 'planning'
  | 'wallets'
  | 'family'
  | 'recurring'
  | 'reports'
  | 'assistant'
  | 'profile';

export default function App() {
  // Global App States
  const [user, setUser] = useState<any>(null);
  const [token, setToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<MobileTabId>('dashboard');

  // Theme, Language & Offline Queue
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>('light');
  const theme = themeMode === 'dark' ? DarkColors : LightColors;
  const [lang, setLang] = useState<LangCode>('en');
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineTxnItem[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  // Dashboard Timeframe & Loading Error
  const [dashTimeframe, setDashTimeframe] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [dashError, setDashError] = useState('');

  // Server URL Configuration Modal
  const [showServerModal, setShowServerModal] = useState(false);
  const [currentServerUrl, setCurrentServerUrl] = useState(getApiUrl());
  const [inputServerUrl, setInputServerUrl] = useState(getApiUrl());

  // Auth & Onboarding States
  const [authStep, setAuthStep] = useState<'phone' | 'otp'>('phone');
  const [phoneInput, setPhoneInput] = useState(IS_DEV_MODE ? '9876543210' : '');
  const [otpInput, setOtpInput] = useState('');
  const [demoOtp, setDemoOtp] = useState('');
  
  // Onboarding Form
  const [onboardName, setOnboardName] = useState('');
  const [onboardBank, setOnboardBank] = useState('');
  const [onboardAccount, setOnboardAccount] = useState('');

  // Dashboard Data
  const [dashboardData, setDashboardData] = useState<any>(null);

  // Transactions State
  const [transactions, setTransactions] = useState<any[]>([]);
  const [txnFilter, setTxnFilter] = useState<'all' | 'credit' | 'debit'>('all');
  const [showAddTxnModal, setShowAddTxnModal] = useState(false);
  const [txnType, setTxnType] = useState<'credit' | 'debit'>('debit');
  const [txnAmount, setTxnAmount] = useState('');
  const [txnCategory, setTxnCategory] = useState('General Expense');
  const [txnReason, setTxnReason] = useState('');

  // Recurring Payments State
  const [recurringList, setRecurringList] = useState<any[]>([]);
  const [showAddRecModal, setShowAddRecModal] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recCategory, setRecCategory] = useState('EMI');
  const [recRecurrence, setRecRecurrence] = useState('Monthly');
  const [recAmount, setRecAmount] = useState('');
  const [recDueDate, setRecDueDate] = useState(new Date().toISOString().split('T')[0]);

  // Reports State
  const [reportData, setReportData] = useState<any>(null);

  // Profile Edit Modal State
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBank, setEditBank] = useState('');
  const [editAccount, setEditAccount] = useState('');

  // Walkthrough & Guidance States
  const [tourVisible, setTourVisible] = useState(false);
  const [currentTourSteps, setCurrentTourSteps] = useState<TourStep[]>([]);
  const [guidanceVisible, setGuidanceVisible] = useState(false);

  // Notifications State
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [showMoreSheet, setShowMoreSheet] = useState(false);
  const [refreshingDash, setRefreshingDash] = useState(false);

  // Family & Invitations State
  const [familyWorkspace, setFamilyWorkspace] = useState<any>(null);
  const [myInvitations, setMyInvitations] = useState<any[]>([]);
  const [familyInvitations, setFamilyInvitations] = useState<any[]>([]);
  const [invitationCounts, setInvitationCounts] = useState<any>({ pending: 0, accepted: 0, rejected: 0, expired: 0, cancelled: 0 });
  const [familySummary, setFamilySummary] = useState<any>(null);
  const [familySubTab, setFamilySubTab] = useState<'dashboard' | 'members' | 'invitations'>('members');
  const [invStatusFilter, setInvStatusFilter] = useState<'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled'>('pending');
  const [showCreateFamilyModal, setShowCreateFamilyModal] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invName, setInvName] = useState('');
  const [invMobile, setInvMobile] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRelationship, setInvRelationship] = useState('Spouse');
  const [invMessage, setInvMessage] = useState('');
  const [invBusy, setInvBusy] = useState(false);
  const [selectedInvDetail, setSelectedInvDetail] = useState<any>(null);

  // Automated SMS Notification Preferences State
  const [smsVerified, setSmsVerified] = useState(true);
  const [smsPrefs, setSmsPrefs] = useState<any>({
    enabled: true,
    recurringEnabled: true,
    recurring3DaysBefore: true,
    recurringDueToday: true,
    budgetReached: true,
    budgetExceeded: true,
    consentAccepted: true,
    timezone: 'Asia/Kolkata',
  });
  const [savingSms, setSavingSms] = useState(false);

  const handleSignOut = async (revokeServer = true) => {
    try {
      if (revokeServer && token) {
        await MobileAPI.logoutSession(refreshToken).catch(() => {});
      }
    } finally {
      await MobileStorage.clearAuth();
      setAuthToken(null, null);
      setToken(null);
      setRefreshToken(null);
      setUser(null);
      setOfflineQueue([]);
      setAuthStep('phone');
      setOtpInput('');
    }
  };

  const syncOfflineQueueNow = async (queueToSync?: OfflineTxnItem[]) => {
    const items = queueToSync || offlineQueue;
    if (!items.length || syncingQueue || !token) return;
    setSyncingQueue(true);
    try {
      await MobileAPI.syncOfflineTransactions(items);
      await MobileStorage.saveOfflineQueue([]);
      setOfflineQueue([]);
      loadDashboardData(dashTimeframe);
      if (activeTab === 'transactions') loadTransactions();
      Alert.alert('Synced', `${items.length} offline transaction(s) synced cleanly.`);
    } catch (err: any) {
      Alert.alert('Sync Deferred', err?.message || 'Will retry automatically when connected.');
    } finally {
      setSyncingQueue(false);
    }
  };

  // Boot session from SecureStore + Preferences + NetInfo listener
  useEffect(() => {
    let netUnsub: any = null;
    setTokenCallbacks(
      async (newTok, newRef) => {
        setToken(newTok);
        if (newRef !== undefined) setRefreshToken(newRef);
        await MobileStorage.saveAuth(newTok, newRef, user);
      },
      () => {
        handleSignOut(false);
      }
    );

    (async () => {
      try {
        const [authData, prefs, queued, savedApiUrl] = await Promise.all([
          MobileStorage.getAuth(),
          MobileStorage.getPreferences(),
          MobileStorage.getOfflineQueue(),
          MobileStorage.getApiUrl(),
        ]);
        setLang(prefs.language);
        setThemeMode(prefs.theme);
        setOfflineQueue(queued);
        if (savedApiUrl) {
          setApiUrl(savedApiUrl);
          setCurrentServerUrl(savedApiUrl);
        }

        if (authData.token) {
          setAuthToken(authData.token, authData.refreshToken);
          setToken(authData.token);
          setRefreshToken(authData.refreshToken);
          if (authData.user) {
            setUser({ ...authData.user, isOnboarded: true });
          }
          try {
            const meRes = await MobileAPI.getMe();
            if (meRes?.user) {
              const verified = { ...meRes.user, isOnboarded: true };
              setUser(verified);
              await MobileStorage.saveUser(verified);
              if (meRes.user.language) setLang(meRes.user.language);
              if (meRes.user.themePreference === 'dark' || meRes.user.themePreference === 'light') {
                setThemeMode(meRes.user.themePreference);
              }
            }
          } catch {
            // Keep cached session if offline
          }
        }
      } finally {
        setBooting(false);
      }
    })();

    netUnsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
    });

    return () => {
      if (typeof netUnsub === 'function') netUnsub();
    };
  }, []);

  // Auto-sync offline queue when coming online
  useEffect(() => {
    if (isOnline && token && offlineQueue.length > 0 && !syncingQueue) {
      syncOfflineQueueNow(offlineQueue);
    }
  }, [isOnline, token, offlineQueue.length]);

  // Android Hardware Back Button handling
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tourVisible) {
        setTourVisible(false);
        return true;
      }
      if (guidanceVisible) {
        setGuidanceVisible(false);
        return true;
      }
      if (showNotifModal) {
        setShowNotifModal(false);
        return true;
      }
      if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab, tourVisible, guidanceVisible, showNotifModal]);

  // ----------------------------------------------------
  // AUTHENTICATION FLOW
  // ----------------------------------------------------
  const handleSendOtp = async () => {
    if (!phoneInput || phoneInput.length < 10) {
      Alert.alert('Error', 'Please enter a valid 10-digit mobile number.');
      return;
    }
    setLoading(true);
    try {
      const res = await MobileAPI.sendOtp(phoneInput);
      setDemoOtp(res.otp || '');
      setAuthStep('otp');
      Alert.alert(
        'OTP Sent',
        res.otp
          ? `Verification code sent to +91 ${phoneInput}. Test OTP: ${res.otp}`
          : `Verification code sent to +91 ${phoneInput}.`
      );
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpInput) {
      Alert.alert('Error', 'Please enter the 6-digit OTP code.');
      return;
    }
    setLoading(true);
    try {
      const res = await MobileAPI.verifyOtp(phoneInput, otpInput);
      setToken(res.token);
      setRefreshToken(res.refreshToken || null);
      setAuthToken(res.token, res.refreshToken || null);
      const authenticatedUser = { ...res.user, isOnboarded: true };
      setUser(authenticatedUser);
      await MobileStorage.saveAuth(res.token, res.refreshToken || null, authenticatedUser);
      loadDashboardData(dashTimeframe);
      checkModuleTutorial(authenticatedUser, 'dashboard');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Invalid OTP code.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteOnboarding = async () => {
    if (!onboardName.trim()) {
      Alert.alert('Error', 'Name is required to complete onboarding.');
      return;
    }
    setLoading(true);
    try {
      const res = await MobileAPI.completeOnboarding({
        name: onboardName.trim(),
        bankName: onboardBank.trim(),
        accountNumber: onboardAccount.trim(),
      });
      setUser(res.user);
      await MobileStorage.saveUser(res.user);
      loadDashboardData(dashTimeframe);
      checkModuleTutorial(res.user, 'dashboard');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to complete onboarding.');
    } finally {
      setLoading(false);
    }
  };

  // ----------------------------------------------------
  // DATA FETCHING
  // ----------------------------------------------------
  const loadDashboardData = async (tf: 'weekly' | 'monthly' | 'yearly' = dashTimeframe) => {
    try {
      setDashError('');
      const res = await MobileAPI.getDashboardSummary(tf);
      setDashboardData(res);
      const nRes = await MobileAPI.getNotifications().catch(() => null);
      if (nRes?.notifications) {
        setNotifications(nRes.notifications || []);
        setUnreadCount(nRes.unreadCount || 0);
      }
      const myInvRes = await MobileAPI.getMyInvitations().catch(() => null);
      if (myInvRes?.invitations) setMyInvitations(myInvRes.invitations);
    } catch (err: any) {
      console.warn('Dashboard fetch error:', err);
      setDashError(err?.message || 'Unable to refresh dashboard.');
    }
  };

  const loadFamilyData = async () => {
    try {
      const [wsRes, myInvRes, nRes] = await Promise.all([
        MobileAPI.getWorkspaces(),
        MobileAPI.getMyInvitations().catch(() => ({ invitations: [] })),
        MobileAPI.getNotifications().catch(() => ({ notifications: [], unreadCount: 0 })),
      ]);

      setMyInvitations(myInvRes?.invitations || []);
      setNotifications(nRes?.notifications || []);
      setUnreadCount(nRes?.unreadCount || 0);

      const fam = (wsRes?.workspaces || []).find((w: any) => w.type === 'family') || null;
      setFamilyWorkspace(fam);

      if (fam && fam.isHeadOfFamily) {
        const [sumRes, invRes] = await Promise.all([
          MobileAPI.getFamilySummary(fam._id, { timeframe: 'month' }).catch(() => null),
          MobileAPI.getFamilyInvitations(fam._id).catch(() => null),
        ]);
        if (sumRes?.success) setFamilySummary(sumRes);
        if (invRes?.success) {
          setFamilyInvitations(invRes.invitations || []);
          setInvitationCounts(invRes.counts || { pending: 0, accepted: 0, rejected: 0, expired: 0, cancelled: 0 });
        }
      } else {
        setFamilySummary(null);
        setFamilyInvitations([]);
      }
    } catch (err) {
      console.warn('Family fetch error:', err);
    }
  };

  const loadTransactions = async () => {
    try {
      const params: any = {};
      if (txnFilter !== 'all') params.type = txnFilter;
      const res = await MobileAPI.getTransactions(params);
      setTransactions(res.transactions || []);
    } catch (err) {
      console.warn('Txn fetch error:', err);
    }
  };

  const loadRecurring = async () => {
    try {
      const res = await MobileAPI.getRecurring();
      setRecurringList(res.recurringPayments || []);
    } catch (err) {
      console.warn('Recurring fetch error:', err);
    }
  };

  const loadReports = async () => {
    try {
      const res = await MobileAPI.getReports();
      setReportData(res);
    } catch (err) {
      console.warn('Report fetch error:', err);
    }
  };

  const loadSmsPreferences = async () => {
    try {
      const res = await MobileAPI.getSmsPreferences();
      if (res?.success) {
        setSmsVerified(res.isPhoneVerified !== false);
        if (res.smsPreferences) {
          setSmsPrefs((prev: any) => ({ ...prev, ...res.smsPreferences }));
        }
      }
    } catch (err) {
      console.warn('SMS prefs fetch error:', err);
    }
  };

  const handleToggleSmsPref = async (patch: Record<string, any>) => {
    const nextPrefs = { ...smsPrefs, ...patch };
    setSmsPrefs(nextPrefs);
    setSavingSms(true);
    try {
      const res = await MobileAPI.updateSmsPreferences(nextPrefs);
      if (res?.success && res.smsPreferences) {
        setSmsPrefs((prev: any) => ({ ...prev, ...res.smsPreferences }));
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to update SMS preferences.');
    } finally {
      setSavingSms(false);
    }
  };

  useEffect(() => {
    if (user?.isOnboarded) {
      if (activeTab === 'dashboard') loadDashboardData(dashTimeframe);
      if (activeTab === 'transactions') loadTransactions();
      if (activeTab === 'family') loadFamilyData();
      if (activeTab === 'recurring') loadRecurring();
      if (activeTab === 'reports') loadReports();
      if (activeTab === 'profile') loadSmsPreferences();
    }
  }, [activeTab, txnFilter, dashTimeframe, user?.isOnboarded]);

  // Register Expo Push Token & handle notification deep links
  useEffect(() => {
    if (!token || !user?.isOnboarded) return;
    let responseSub: any = null;
    (async () => {
      try {
        const Notifications = require('expo-notifications');
        if (Platform.OS === 'android' && Notifications?.setNotificationChannelAsync) {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'ERM Alerts & Reminders',
            importance: Notifications.AndroidImportance?.MAX || 5,
            vibrationPattern: [0, 250, 250, 250],
            sound: 'chime.wav',
          }).catch(() => {});
        }
        if (Notifications?.getPermissionsAsync) {
          const { status } = await Notifications.getPermissionsAsync();
          let finalStatus = status;
          if (status !== 'granted') {
            const req = await Notifications.requestPermissionsAsync();
            finalStatus = req.status;
          }
          if (finalStatus === 'granted' && Notifications.getExpoPushTokenAsync) {
            const pushData = await Notifications.getExpoPushTokenAsync().catch(() => null);
            if (pushData?.data) {
              await MobileAPI.registerPushToken(pushData.data).catch(() => {});
            }
          }
        }
        if (Notifications?.addNotificationResponseReceivedListener) {
          responseSub = Notifications.addNotificationResponseReceivedListener((resp: any) => {
            const dl = String(resp?.notification?.request?.content?.data?.deepLink || '');
            if (dl.includes('recurring')) setActiveTab('recurring');
            else if (dl.includes('planning') || dl.includes('budget')) setActiveTab('planning');
            else if (dl.includes('family')) setActiveTab('family');
            else if (dl.includes('transactions')) setActiveTab('transactions');
          });
        }
      } catch (e) {
        // Ignore in simulators/web where push permissions are unavailable
      }
    })();
    return () => {
      if (responseSub?.remove) responseSub.remove();
    };
  }, [token, user?.isOnboarded]);

  // ----------------------------------------------------
  // TUTORIAL & GUIDANCE HANDLERS
  // ----------------------------------------------------
  const checkModuleTutorial = (currentUser: any, moduleName: string) => {
    if (!currentUser?.tutorialStatus?.[moduleName]) {
      triggerTour(moduleName);
    }
  };

  const triggerTour = (moduleName: string) => {
    if (moduleName === 'dashboard') {
      setCurrentTourSteps([
        {
          targetName: 'Total Balance & Net Savings',
          title: 'Financial Health Cards',
          description: 'Tracks your net accumulated cashflow, income credits, and debit expenses in real-time.',
          direction: 'down',
        },
        {
          targetName: 'Urgent Payment Due Banner',
          title: 'Payments Due Today Alert',
          description: 'Any active EMI, home loan, or subscription due today alerts you instantly so you never incur late penalties.',
          direction: 'down',
        },
        {
          targetName: 'Recent Activity & Quick Action',
          title: 'Fast Entry Hub',
          description: 'Quickly access actions to log new income, track expenses, or view your loan schedules.',
          direction: 'up',
        },
      ]);
    } else if (moduleName === 'transactions') {
      setCurrentTourSteps([
        {
          targetName: 'Add Transaction Button',
          title: 'Log Credits and Debits',
          description: 'Record salary, client invoices, grocery purchases, or utility bills with custom notes and references.',
          direction: 'down',
        },
        {
          targetName: 'Credit / Debit Filter Pills',
          title: 'Smart Ledger Filter',
          description: 'Switch between Income (Credit) and Expense (Debit) views seamlessly.',
          direction: 'down',
        },
      ]);
    } else if (moduleName === 'recurring') {
      setCurrentTourSteps([
        {
          targetName: 'Add Recurring Payment',
          title: 'Automated Loan & EMI Tracking',
          description: 'Configure loan schedules across 6 categories: EMI, Bank Loan, Subscription, Gold Loan, Home Loan, and Car Loan.',
          direction: 'down',
        },
        {
          targetName: 'Mark as Paid Action',
          title: '1-Tap Settlement & Auto-Advance',
          description: 'When an installment is paid, tap Mark as Paid to log a Debit expense and calculate the next due date automatically!',
          direction: 'up',
        },
      ]);
    } else if (moduleName === 'reports') {
      setCurrentTourSteps([
        {
          targetName: 'Income vs Expense Breakdown',
          title: 'Financial Diagnostics',
          description: 'Inspect net savings, calculate your savings rate %, and see expenditure distribution.',
          direction: 'down',
        },
      ]);
    }
    setTourVisible(true);
  };

  const handleFinishTour = async () => {
    setTourVisible(false);
    try {
      await MobileAPI.updateTutorialStatus(activeTab);
      setUser((prev: any) => ({
        ...prev,
        tutorialStatus: { ...(prev?.tutorialStatus || {}), [activeTab]: true },
      }));
    } catch (e) {
      console.warn(e);
    }
  };

  const handleReplayTour = () => {
    triggerTour(activeTab);
  };

  // ----------------------------------------------------
  // ACTION HANDLERS
  // ----------------------------------------------------
  const handleCreateTxn = async () => {
    if (!txnAmount || isNaN(Number(txnAmount)) || Number(txnAmount) <= 0) {
      Alert.alert('Error', 'Please enter a valid positive amount.');
      return;
    }
    const clientTxnId = `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      type: txnType,
      amount: Number(txnAmount),
      date: new Date().toISOString(),
      category: txnCategory,
      reason: txnReason,
      clientTxnId,
    };

    if (!isOnline) {
      const nextQ = await MobileStorage.enqueueTxn(payload);
      setOfflineQueue(nextQ);
      setShowAddTxnModal(false);
      setTxnAmount('');
      setTxnReason('');
      Alert.alert('Saved Offline', 'Transaction queued locally and will sync automatically when online.');
      return;
    }

    try {
      await MobileAPI.createTransaction(payload);
      setShowAddTxnModal(false);
      setTxnAmount('');
      setTxnReason('');
      loadTransactions();
      loadDashboardData(dashTimeframe);
      Alert.alert('Success', `${txnType === 'credit' ? 'Income' : 'Expense'} recorded!`);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('timed out')) {
        const nextQ = await MobileStorage.enqueueTxn(payload);
        setOfflineQueue(nextQ);
        setShowAddTxnModal(false);
        setTxnAmount('');
        setTxnReason('');
        Alert.alert('Saved Offline', 'Connection lost. Queued locally for automatic sync.');
      } else {
        Alert.alert('Error', msg || 'Failed to create transaction.');
      }
    }
  };

  const handleCreateRecurring = async () => {
    if (!recTitle.trim() || !recAmount) {
      Alert.alert('Error', 'Please enter title and amount.');
      return;
    }
    try {
      await MobileAPI.createRecurring({
        title: recTitle.trim(),
        paymentType: recCategory,
        recurrenceType: recRecurrence,
        amount: Number(recAmount),
        dueDate: recDueDate,
      });
      setShowAddRecModal(false);
      setRecTitle('');
      setRecAmount('');
      loadRecurring();
      Alert.alert('Success', 'Recurring payment scheduled!');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to schedule recurring payment.');
    }
  };

  const handleMarkPaid = async (id: string) => {
    try {
      await MobileAPI.markAsPaid(id);
      Alert.alert('Settled', 'Payment recorded and next due date advanced!');
      loadRecurring();
      if (activeTab === 'dashboard') loadDashboardData();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to settle payment.');
    }
  };

  // Family & Invitation Handlers
  const handleCreateFamily = async () => {
    if (!newFamilyName.trim()) {
      Alert.alert('Error', 'Please enter a family group name.');
      return;
    }
    setInvBusy(true);
    try {
      await MobileAPI.createFamilyWorkspace(newFamilyName.trim());
      setShowCreateFamilyModal(false);
      setNewFamilyName('');
      await loadFamilyData();
      Alert.alert('Success', 'Family workspace created! You are the Head of Family.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create family.');
    } finally {
      setInvBusy(false);
    }
  };

  const handleSendFamilyInvitation = async () => {
    if (!familyWorkspace?._id) return;
    const cleanPhone = invMobile.replace(/[^0-9]/g, '').slice(-10);
    const cleanEmail = invEmail.trim();
    if (!cleanPhone && !cleanEmail) {
      Alert.alert('Validation Error', 'Please provide a registered email address or 10-digit mobile number.');
      return;
    }
    if (invMobile.trim() && cleanPhone.length !== 10) {
      Alert.alert('Validation Error', 'Please enter a valid 10-digit mobile number.');
      return;
    }
    setInvBusy(true);
    try {
      const res = await MobileAPI.sendFamilyInvitation(familyWorkspace._id, {
        fullName: invName.trim(),
        recipientMobile: cleanPhone,
        recipientEmail: cleanEmail,
        relationship: invRelationship,
        message: invMessage.trim(),
      });
      setShowInviteModal(false);
      setInvName('');
      setInvMobile('');
      setInvEmail('');
      setInvMessage('');
      await loadFamilyData();
      setFamilySubTab('invitations');
      setInvStatusFilter('pending');
      Alert.alert('Invitation Sent', res.message || 'The recipient will join after accepting the invitation.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to send invitation.');
    } finally {
      setInvBusy(false);
    }
  };

  const handleAcceptInvitation = async (invitationId: string) => {
    setInvBusy(true);
    try {
      const res = await MobileAPI.acceptFamilyInvitation(invitationId);
      await loadFamilyData();
      await loadDashboardData();
      setShowNotifModal(false);
      setActiveTab('family');
      Alert.alert('Welcome!', res.message || 'You have joined the family group!');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to accept invitation.');
    } finally {
      setInvBusy(false);
    }
  };

  const handleRejectInvitation = (invitationId: string, familyName: string) => {
    Alert.alert(
      'Reject Invitation',
      `Are you sure you want to reject the invitation to join "${familyName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            setInvBusy(true);
            try {
              await MobileAPI.rejectFamilyInvitation(invitationId);
              await loadFamilyData();
              await loadDashboardData();
              Alert.alert('Rejected', 'Invitation rejected.');
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to reject invitation.');
            } finally {
              setInvBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleResendInvitation = async (invitationId: string) => {
    if (!familyWorkspace?._id) return;
    try {
      await MobileAPI.resendFamilyInvitation(familyWorkspace._id, invitationId);
      await loadFamilyData();
      Alert.alert('Sent', 'Invitation resent successfully.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to resend invitation.');
    }
  };

  const handleCancelInvitation = (invitationId: string) => {
    if (!familyWorkspace?._id) return;
    Alert.alert('Cancel Invitation', 'Cancel this pending invitation?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, Cancel',
        style: 'destructive',
        onPress: async () => {
          try {
            await MobileAPI.cancelFamilyInvitation(familyWorkspace._id, invitationId);
            await loadFamilyData();
          } catch (err: any) {
            Alert.alert('Error', err.message || 'Failed to cancel invitation.');
          }
        },
      },
    ]);
  };

  const handleUpdateProfile = async () => {
    try {
      const res = await MobileAPI.updateProfile({
        name: editName,
        bankName: editBank,
        accountNumber: editAccount,
      });
      setUser(res.user);
      setShowEditProfileModal(false);
      Alert.alert('Success', 'Profile updated successfully!');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to update profile.');
    }
  };

  const handleResetWalkthroughs = async () => {
    Alert.alert(
      'Reset Tutorials',
      'Would you like to reset all module walkthroughs?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          onPress: async () => {
            await MobileAPI.resetTutorialStatus();
            setUser((prev: any) => ({
              ...prev,
              tutorialStatus: { dashboard: false, transactions: false, recurring: false, reports: false },
            }));
            Alert.alert('Done', 'Walkthroughs reset! They will display when visiting each screen.');
          },
        },
      ]
    );
  };

  const formatCurrency = (val: number) => '₹' + Number(val || 0).toLocaleString('en-IN');

  if (booting) {
    return (
      <SafeAreaProvider>
        <SafeAreaContainer style={[styles.authContainer, { justifyContent: 'center', alignItems: 'center' }]}>
          <ActivityIndicator size="large" color="#FFFFFF" />
          <Text style={{ color: '#EDE9FE', fontSize: 13, fontWeight: '700', marginTop: 12 }}>
            Loading My Money Notes...
          </Text>
        </SafeAreaContainer>
      </SafeAreaProvider>
    );
  }

  // ====================================================
  // SCREEN 1: LOGIN & OTP
  // ====================================================
  if (!user || !token) {
    return (
      <SafeAreaProvider>
      <SafeAreaContainer style={styles.authContainer}>
        <StatusBar barStyle="light-content" backgroundColor="#4C1D95" />
        <ScrollView contentContainerStyle={styles.authScroll}>
          {/* Logo Badge */}
          <View style={styles.authLogoBox}>
            <Image
              source={require('./assets/logo.png')}
              style={{ width: 84, height: 84, borderRadius: 20 }}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.authTitle}>{mt(lang, 'appName')}</Text>
          <Text style={styles.authSubtitle}>Secure Finance, Budgets, Wallets & Family Ledger</Text>

          {/* Server URL & Demo Helpers only shown in Development builds */}
          {IS_DEV_MODE && (
            <>
              <TouchableOpacity
                style={styles.serverPill}
                onPress={() => {
                  setInputServerUrl(currentServerUrl);
                  setShowServerModal(true);
                }}
              >
                <Text style={styles.serverPillText}>
                  Backend: <Text style={{ fontWeight: 'bold' }}>{currentServerUrl}</Text> (Tap to edit)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.demoPill}
                onPress={() => {
                  setPhoneInput('9876543210');
                  setOtpInput('123456');
                }}
              >
                <Text style={styles.demoPillText}>Fill Demo Account (9876543210 / 123456)</Text>
              </TouchableOpacity>
            </>
          )}

          <View style={styles.authCard}>
            {authStep === 'phone' ? (
              <View>
                <Text style={styles.fieldLabel}>Mobile Number</Text>
                <View style={styles.phoneInputRow}>
                  <Text style={styles.prefixText}>+91</Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="phone-pad"
                    maxLength={10}
                    value={phoneInput}
                    onChangeText={setPhoneInput}
                    placeholder="Enter 10-digit number"
                  />
                </View>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleSendOtp}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color={Colors.white} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Request OTP Code →</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.fieldLabel}>6-Digit OTP Code</Text>
                  <TouchableOpacity onPress={() => setAuthStep('phone')}>
                    <Text style={styles.linkText}>Change Number</Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[styles.textInput, styles.otpInput]}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={otpInput}
                  onChangeText={setOtpInput}
                  placeholder="• • • • • •"
                />
                {demoOtp ? (
                  <Text style={styles.demoOtpHint}>Received OTP: {demoOtp}</Text>
                ) : null}
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleVerifyOtp}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color={Colors.white} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Verify & Continue 🛡️</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>

        {/* Server Configuration Modal */}
        <Modal visible={showServerModal} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Configure Backend API Server</Text>
              <Text style={styles.cardSub}>
                Connect to your live cloud server or local Wi-Fi:
              </Text>

              <TextInput
                style={[styles.textInput, { marginTop: 12, fontSize: 13 }]}
                value={inputServerUrl}
                onChangeText={setInputServerUrl}
                placeholder="https://your-backend.onrender.com/api"
                autoCapitalize="none"
              />

              {/* Quick Presets */}
              <View style={{ marginTop: 12, gap: 8 }}>
                <TouchableOpacity
                  style={{ padding: 10, borderRadius: 10, backgroundColor: '#FAF5FF', borderWidth: 1, borderColor: '#E9D5FF' }}
                  onPress={() => setInputServerUrl(DEFAULT_LIVE_API_URL)}
                >
                  <Text style={{ fontSize: 11, fontWeight: 'bold', color: Colors.primary }}>
                    ☁️ Use Live Cloud: {DEFAULT_LIVE_API_URL}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ padding: 10, borderRadius: 10, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0' }}
                  onPress={() => setInputServerUrl(LOCAL_WIFI_API_URL)}
                >
                  <Text style={{ fontSize: 11, fontWeight: 'bold', color: Colors.textSecondary }}>
                    📡 Use Local Machine Wi-Fi: {LOCAL_WIFI_API_URL}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setShowServerModal(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={() => {
                    const trimmed = inputServerUrl.trim();
                    setApiUrl(trimmed);
                    setCurrentServerUrl(trimmed);
                    MobileStorage.saveApiUrl(trimmed).catch(() => {});
                    setShowServerModal(false);
                    Alert.alert('Server Updated', `Now connecting to: ${trimmed}`);
                  }}
                >
                  <Text style={styles.saveBtnText}>Save Server</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaContainer>
      </SafeAreaProvider>
    );
  }

  // ====================================================
  // MAIN APP NAVIGATION & HEADER
  // ====================================================
  return (
    <SafeAreaProvider>
    <SafeAreaContainer style={[styles.appContainer, { backgroundColor: theme.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.primaryDark} />

      {/* Interactive Tour Modal */}
      <MobileTour
        visible={tourVisible}
        steps={currentTourSteps}
        onFinish={handleFinishTour}
      />

      {/* Module Guidance "How to Use" Modal */}
      <MobileGuidanceModal
        visible={guidanceVisible}
        onClose={() => setGuidanceVisible(false)}
        moduleTitle={`How to Use ${activeTab.toUpperCase()}`}
        features={[
          { title: 'Overview', desc: 'Centralized financial management adhering to My Money Notes standards.' },
          { title: 'Smart Automation', desc: 'Auto-advancing due dates and seamless credit/debit tracking.' },
        ]}
        instructions={[
          { action: 'Adding Records', steps: ['Click the (+) Add button', 'Fill required details', 'Tap Save'] },
          { action: 'Reviewing Details', steps: ['Browse cards or lists', 'Tap row for breakdown'] },
        ]}
        fields={[
          { name: 'Credit (Income)', meaning: 'Positive inflow of funds.' },
          { name: 'Debit (Expense)', meaning: 'Outflow or installment payments.' },
          { name: 'Due Date', meaning: 'Settlement deadline for recurring loans.' },
        ]}
      />

      {/* Top Header Bar (Responsive, prevents overflow on narrow screens) */}
      <View style={styles.appHeader}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, marginRight: 8 }}>
          <Image
            source={require('./assets/logo.png')}
            style={{ width: 42, height: 42, borderRadius: 10 }}
            resizeMode="contain"
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.headerAppTitle} numberOfLines={1}>My Money Notes</Text>
            <Text style={styles.headerUserGreeting} numberOfLines={1} ellipsizeMode="tail">
              Hi, {user.name ? user.name.split(' ')[0] : 'Customer'}
            </Text>
          </View>
        </View>

        <View style={styles.headerRightActions}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => setGuidanceVisible(true)}
            accessibilityLabel="How to use guide"
          >
            <Text style={styles.headerIconText}>?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => {
              const next = themeMode === 'dark' ? 'light' : 'dark';
              setThemeMode(next);
              MobileStorage.savePreferences({ theme: next });
              MobileAPI.updatePreferences({ themePreference: next }).catch(() => {});
            }}
            accessibilityLabel="Toggle dark mode"
          >
            <Text style={styles.headerIconText}>{themeMode === 'dark' ? '☀️' : '🌙'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerBellBtn}
            onPress={async () => {
              setShowNotifModal(true);
              const nRes = await MobileAPI.getNotifications().catch(() => null);
              if (nRes?.notifications) {
                setNotifications(nRes.notifications);
                setUnreadCount(nRes.unreadCount || 0);
              }
            }}
            accessibilityLabel="Notifications"
          >
            <Text style={styles.headerBellText}>🔔</Text>
            {(unreadCount > 0 || notifications.filter((n) => !n.isRead).length > 0) && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {(unreadCount || notifications.filter((n) => !n.isRead).length) > 9
                    ? '9+'
                    : unreadCount || notifications.filter((n) => !n.isRead).length}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Offline / Pending Sync Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <View style={{ backgroundColor: isOnline ? '#DBEAFE' : '#FEF3C7', paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: isOnline ? '#1E3A8A' : '#92400E', flex: 1 }}>
            {!isOnline
              ? `${mt(lang, 'offlineBanner')} (${offlineQueue.length})`
              : `${offlineQueue.length} offline item(s) ready`}
          </Text>
          {isOnline && offlineQueue.length > 0 && (
            <TouchableOpacity onPress={() => syncOfflineQueueNow()} disabled={syncingQueue}>
              <Text style={{ fontSize: 11, fontWeight: '900', color: Colors.primaryDark }}>
                {syncingQueue ? 'Syncing...' : mt(lang, 'syncNow')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Module Content Body */}
      <View style={styles.contentArea}>
        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <ScrollView
            contentContainerStyle={[styles.tabScroll, { paddingBottom: 96 }]}
            refreshControl={
              <RefreshControl
                refreshing={refreshingDash}
                onRefresh={async () => {
                  setRefreshingDash(true);
                  await loadDashboardData(dashTimeframe).catch(() => {});
                  setRefreshingDash(false);
                }}
                tintColor={theme.primary}
                colors={[theme.primary]}
              />
            }
          >
            {dashError ? (
              <View style={{ backgroundColor: '#FFE4E6', padding: 12, borderRadius: 14, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#9F1239', fontSize: 12, fontWeight: '700', flex: 1 }}>{dashError}</Text>
                <TouchableOpacity onPress={() => loadDashboardData(dashTimeframe)}>
                  <Text style={{ color: '#9F1239', fontWeight: '900', fontSize: 12 }}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Weekly / Monthly / Yearly Timeframe Filter */}
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
              {(['weekly', 'monthly', 'yearly'] as const).map((tf) => (
                <TouchableOpacity
                  key={tf}
                  onPress={() => setDashTimeframe(tf)}
                  style={[
                    styles.filterPill,
                    { backgroundColor: dashTimeframe === tf ? theme.primary : theme.surface, borderColor: theme.border, borderWidth: 1 },
                  ]}
                >
                  <Text style={{ color: dashTimeframe === tf ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>
                    {tf}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Quick Actions Strip */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setShowAddTxnModal(true)} style={[styles.filterPill, { backgroundColor: theme.primary }]}>
                  <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}>+ {mt(lang, 'addTxn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setActiveTab('planning')} style={[styles.filterPill, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '800' }}>{mt(lang, 'planning')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setActiveTab('wallets')} style={[styles.filterPill, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '800' }}>{mt(lang, 'accounts')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setActiveTab('assistant')} style={[styles.filterPill, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '800' }}>{mt(lang, 'assistant')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setActiveTab('reports')} style={[styles.filterPill, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '800' }}>{mt(lang, 'reports')}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
            {/* Urgent Due Today Banner */}
            {dashboardData?.dueToday && dashboardData.dueToday.length > 0 && (
              <View style={styles.dueTodayBanner}>
                <Text style={styles.dueTodayTag}>🚨 PAYMENT DUE TODAY</Text>
                <Text style={styles.dueTodayTitle}>
                  {dashboardData.dueToday[0]?.title}
                </Text>
                <Text style={styles.dueTodayAmt}>
                  {formatCurrency(dashboardData.dueToday[0]?.amount)}
                </Text>
                <TouchableOpacity
                  style={styles.duePayBtn}
                  onPress={() => handleMarkPaid(dashboardData.dueToday[0]?._id)}
                >
                  <Text style={styles.duePayBtnText}>Mark as Paid Now ✓</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Metrics Row */}
            <View style={styles.metricsRow}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>NET BALANCE</Text>
                <Text style={styles.metricValue}>
                  {formatCurrency(dashboardData?.summary?.netBalance)}
                </Text>
              </View>

              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>TOTAL INCOME</Text>
                <Text style={[styles.metricValue, { color: Colors.income }]}>
                  {formatCurrency(dashboardData?.summary?.totalIncome)}
                </Text>
              </View>
            </View>

            <View style={styles.metricsRow}>
              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>TOTAL EXPENSES</Text>
                <Text style={[styles.metricValue, { color: Colors.expense }]}>
                  {formatCurrency(dashboardData?.summary?.totalExpenses)}
                </Text>
              </View>

              <View style={styles.metricCard}>
                <Text style={styles.metricLabel}>THIS MONTH SAVINGS</Text>
                <Text style={[styles.metricValue, { color: Colors.primaryDark }]}>
                  {formatCurrency(dashboardData?.summary?.thisMonthSavings)}
                </Text>
              </View>
            </View>

            {/* Monthly Budget & Savings Goals Summary */}
            {dashboardData?.budgetSummary?.totalBudget > 0 && (
              <TouchableOpacity
                onPress={() => setActiveTab('planning')}
                style={[styles.listCard, { backgroundColor: theme.surface, borderColor: theme.border, flexDirection: 'column', alignItems: 'stretch' }]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>Monthly Budget Utilization</Text>
                  <Text style={{ color: theme.primary, fontWeight: '900', fontSize: 12 }}>
                    {dashboardData.budgetSummary.utilizationPct || 0}%
                  </Text>
                </View>
                <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 2 }}>
                  Spent {formatCurrency(dashboardData.budgetSummary.totalSpent)} of {formatCurrency(dashboardData.budgetSummary.totalBudget)}
                </Text>
              </TouchableOpacity>
            )}

            {/* Upcoming Payments Header (Due in ≤ 3 Days) */}
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>Upcoming Dues (Next 3 Days)</Text>
                <Text style={{ fontSize: 11, color: '#94A3B8' }}>Only displaying commitments due within 3 days</Text>
              </View>
              <TouchableOpacity onPress={() => setActiveTab('recurring')}>
                <Text style={styles.sectionLink}>View All →</Text>
              </TouchableOpacity>
            </View>

            {(!dashboardData?.upcomingPayments || dashboardData.upcomingPayments.filter((item: any) => item.diffDays <= 3).length === 0) ? (
              <View style={[styles.listCard, { paddingVertical: 16, alignItems: 'center' }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.primaryDark }}>
                  ✨ No Commitments Due in Next 3 Days
                </Text>
                <Text style={{ fontSize: 11, color: '#94A3B8', marginTop: 4, textAlign: 'center' }}>
                  All active commitments remain hidden until 3 days before their due date.
                </Text>
              </View>
            ) : (
              dashboardData.upcomingPayments
                .filter((item: any) => item.diffDays <= 3)
                .slice(0, 3)
                .map((item: any) => (
                  <View key={item._id} style={styles.listCard}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.cardTitle}>{item.title}</Text>
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '700',
                            color: item.diffDays === 0 ? '#E11D48' : '#D97706',
                            backgroundColor: item.diffDays === 0 ? '#FFE4E6' : '#FEF3C7',
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 6,
                          }}
                        >
                          {item.diffDays === 0 ? 'Due Today' : `Due in ${item.diffDays}d`}
                        </Text>
                      </View>
                      <Text style={styles.cardSub}>
                        {item.paymentType} • Due {new Date(item.nextDueDate).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={styles.cardAmt}>{formatCurrency(item.amount)}</Text>
                      <TouchableOpacity
                        onPress={() => handleMarkPaid(item._id)}
                        style={{
                          backgroundColor: Colors.income,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6,
                        }}
                      >
                        <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>Mark Paid</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
            )}

            {/* Recent Transactions */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Transactions</Text>
              <TouchableOpacity onPress={() => setActiveTab('transactions')}>
                <Text style={styles.sectionLink}>View Ledger →</Text>
              </TouchableOpacity>
            </View>

            {dashboardData?.recentTransactions?.slice(0, 3).map((txn: any) => (
              <View key={txn._id} style={styles.listCard}>
                <View>
                  <Text style={styles.cardTitle}>{txn.reason || txn.category}</Text>
                  <Text style={styles.cardSub}>
                    {new Date(txn.date).toLocaleDateString()} • {txn.category}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.cardAmt,
                    { color: txn.type === 'credit' ? Colors.income : Colors.text },
                  ]}
                >
                  {txn.type === 'credit' ? '+' : '-'}
                  {formatCurrency(txn.amount)}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}

        {/* TAB 2: TRANSACTIONS */}
        {activeTab === 'transactions' && (
          <View style={{ flex: 1 }}>
            {/* Filter Pills */}
            <View style={styles.filterStrip}>
              {(['all', 'credit', 'debit'] as const).map((filter) => (
                <TouchableOpacity
                  key={filter}
                  style={[
                    styles.filterPill,
                    txnFilter === filter && styles.activeFilterPill,
                  ]}
                  onPress={() => setTxnFilter(filter)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      txnFilter === filter && styles.activeFilterPillText,
                    ]}
                  >
                    {filter === 'all' ? 'All' : filter === 'credit' ? 'Income (+)' : 'Expense (-)'}
                  </Text>
                </TouchableOpacity>
              ))}

              <TouchableOpacity
                style={styles.addBtnSmall}
                onPress={() => setShowAddTxnModal(true)}
              >
                <Text style={styles.addBtnSmallText}>+ Add</Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={transactions}
              keyExtractor={(item) => item._id}
              contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
              renderItem={({ item }) => (
                <View style={styles.listCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{item.reason || item.category}</Text>
                    <Text style={styles.cardSub}>
                      {new Date(item.date).toLocaleDateString()} • Ref: {item.referenceNumber || 'N/A'}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.cardAmt,
                      { color: item.type === 'credit' ? Colors.income : Colors.expense },
                    ]}
                  >
                    {item.type === 'credit' ? '+' : '-'}
                    {formatCurrency(item.amount)}
                  </Text>
                </View>
              )}
            />
          </View>
        )}

        {/* TAB 2B: FAMILY & INVITATIONS */}
        {activeTab === 'family' && (
          <ScrollView contentContainerStyle={styles.tabScroll}>
            {/* Pending Received Invitations */}
            {myInvitations.filter((i) => i.status === 'pending').length > 0 && (
              <View style={{ marginBottom: 16 }}>
                <Text style={[styles.sectionTitle, { marginBottom: 8 }]}>Pending Family Invitations</Text>
                {myInvitations
                  .filter((i) => i.status === 'pending')
                  .map((inv) => (
                    <View key={inv._id} style={[styles.recurringCard, { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
                      <Text style={styles.cardTitle}>Invitation to {inv.familyName}</Text>
                      <Text style={styles.cardSub}>
                        Invited by {inv.invitedByName || 'Head of Family'} • Relationship: {inv.relationship}
                      </Text>
                      <Text style={styles.cardSub}>
                        Sent: {new Date(inv.createdAt).toLocaleDateString()} • Status: Pending
                      </Text>
                      {inv.message ? <Text style={[styles.cardSub, { fontStyle: 'italic', marginTop: 4 }]}>"{inv.message}"</Text> : null}
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                        <TouchableOpacity
                          style={[styles.settleBtn, { flex: 1, alignItems: 'center', backgroundColor: Colors.primary }]}
                          onPress={() => handleAcceptInvitation(inv._id)}
                          disabled={invBusy}
                        >
                          <Text style={styles.settleBtnText}>Accept Invitation</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.settleBtn, { flex: 1, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FDA4AF' }]}
                          onPress={() => handleRejectInvitation(inv._id, inv.familyName)}
                          disabled={invBusy}
                        >
                          <Text style={[styles.settleBtnText, { color: Colors.expense }]}>Reject</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
              </View>
            )}

            {!familyWorkspace ? (
              <View style={[styles.profileHeaderCard, { padding: 24 }]}>
                <Text style={[styles.sectionTitle, { textAlign: 'center' }]}>Family Financial Management</Text>
                <Text style={[styles.cardSub, { textAlign: 'center', marginTop: 6, marginBottom: 14 }]}>
                  Create a family group to invite members and monitor household finances in read-only mode.
                </Text>
                <TouchableOpacity
                  style={[styles.primaryBtn, { width: '100%' }]}
                  onPress={() => setShowCreateFamilyModal(true)}
                >
                  <Text style={styles.primaryBtnText}>+ Create Family Group</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                {/* Family Header Banner */}
                <View style={[styles.dueTodayBanner, { backgroundColor: Colors.primaryDark }]}>
                  <Text style={styles.dueTodayTag}>
                    {familyWorkspace.isHeadOfFamily ? 'HEAD OF FAMILY (READ-ONLY OVERSIGHT)' : 'FAMILY MEMBER'}
                  </Text>
                  <Text style={styles.dueTodayTitle}>{familyWorkspace.name}</Text>
                  <Text style={{ color: '#E9D5FF', fontSize: 12, marginTop: 4 }}>
                    {(familyWorkspace.members || []).filter((m: any) => m.status === 'active').length} Active Members
                  </Text>
                  {familyWorkspace.isHeadOfFamily && (
                    <TouchableOpacity
                      style={[styles.duePayBtn, { marginTop: 12 }]}
                      onPress={() => setShowInviteModal(true)}
                    >
                      <Text style={[styles.duePayBtnText, { color: Colors.primaryDark }]}>+ Invite Family Member</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Sub-tabs for Head of Family */}
                {familyWorkspace.isHeadOfFamily && (
                  <View style={[styles.filterStrip, { borderRadius: 14, marginBottom: 12 }]}>
                    {(['dashboard', 'members', 'invitations'] as const).map((st) => (
                      <TouchableOpacity
                        key={st}
                        style={[styles.filterPill, familySubTab === st && styles.activeFilterPill]}
                        onPress={() => setFamilySubTab(st)}
                      >
                        <Text style={[styles.filterPillText, familySubTab === st && styles.activeFilterPillText]}>
                          {st === 'dashboard'
                            ? 'Overview'
                            : st === 'members'
                            ? `Members (${(familyWorkspace.members || []).filter((m: any) => m.status === 'active').length})`
                            : `Invites (${invitationCounts.pending || 0})`}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {/* Sub-tab 1: Head of Family Dashboard Summary */}
                {familyWorkspace.isHeadOfFamily && familySubTab === 'dashboard' && familySummary?.cards && (
                  <View>
                    <View style={styles.metricsRow}>
                      <View style={styles.metricCard}>
                        <Text style={styles.metricLabel}>FAMILY INCOME</Text>
                        <Text style={[styles.metricValue, { color: Colors.income }]}>
                          {formatCurrency(familySummary.cards.totalFamilyIncome)}
                        </Text>
                      </View>
                      <View style={styles.metricCard}>
                        <Text style={styles.metricLabel}>FAMILY EXPENSES</Text>
                        <Text style={[styles.metricValue, { color: Colors.expense }]}>
                          {formatCurrency(familySummary.cards.totalFamilyExpenses)}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.metricsRow}>
                      <View style={styles.metricCard}>
                        <Text style={styles.metricLabel}>RECURRING</Text>
                        <Text style={[styles.metricValue, { color: Colors.primaryDark }]}>
                          {formatCurrency(familySummary.cards.totalRecurringPayments)}
                        </Text>
                      </View>
                      <View style={styles.metricCard}>
                        <Text style={styles.metricLabel}>REMAINING BUDGET</Text>
                        <Text style={[styles.metricValue, { color: Colors.income }]}>
                          {formatCurrency(familySummary.cards.remainingBudget)}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.sectionTitle, { marginTop: 8, marginBottom: 8 }]}>
                      Member-Wise Summary (Read-Only)
                    </Text>
                    {(familySummary.memberBreakdown || []).map((mb: any) => (
                      <View key={String(mb.memberId || mb.name)} style={styles.recurringCard}>
                        <View style={styles.recurringTopRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.cardTitle}>{mb.name}</Text>
                            <Text style={styles.cardSub}>{mb.relationship} • {mb.status}</Text>
                          </View>
                          <Text style={[styles.cardAmt, { color: Colors.income }]}>+{formatCurrency(mb.income)}</Text>
                        </View>
                        <View style={styles.recurringBottomRow}>
                          <Text style={styles.cardSub}>Expenses: {formatCurrency(mb.expenses)}</Text>
                          <Text style={styles.cardSub}>Budget: {formatCurrency(mb.budget)}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {/* Sub-tab 2: Active Family Members */}
                {(!familyWorkspace.isHeadOfFamily || familySubTab === 'members') && (
                  <View>
                    <Text style={[styles.sectionTitle, { marginBottom: 8 }]}>
                      Active Members (Accepted Invitations)
                    </Text>
                    {(familyWorkspace.members || []).map((m: any) => (
                      <View key={String(m._id)} style={styles.listCard}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.cardTitle}>{m.fullName || m.name}</Text>
                          <Text style={styles.cardSub}>
                            {m.relationship} • +91 {(m.mobileNumber || m.phoneNumber || '').slice(-10)}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: Colors.primaryDark }}>
                            {m.role === 'head_of_family' ? 'HEAD' : 'MEMBER'}
                          </Text>
                          <Text style={{ fontSize: 10, color: m.status === 'active' ? Colors.income : Colors.textMuted }}>
                            {m.status}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {/* Sub-tab 3: Invitations Management (Pending, Accepted, Rejected, Expired, Cancelled) */}
                {familyWorkspace.isHeadOfFamily && familySubTab === 'invitations' && (
                  <View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {(['pending', 'accepted', 'rejected', 'expired', 'cancelled'] as const).map((st) => (
                          <TouchableOpacity
                            key={st}
                            style={[styles.filterPill, invStatusFilter === st && styles.activeFilterPill]}
                            onPress={() => setInvStatusFilter(st)}
                          >
                            <Text style={[styles.filterPillText, invStatusFilter === st && styles.activeFilterPillText]}>
                              {st.toUpperCase()} ({invitationCounts[st] || 0})
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </ScrollView>

                    {familyInvitations.filter((i) => i.status === invStatusFilter).length === 0 ? (
                      <View style={[styles.listCard, { justifyContent: 'center', paddingVertical: 24 }]}>
                        <Text style={styles.cardSub}>No {invStatusFilter} invitations.</Text>
                      </View>
                    ) : (
                      familyInvitations
                        .filter((i) => i.status === invStatusFilter)
                        .map((inv) => (
                          <View key={inv._id} style={styles.recurringCard}>
                            <View style={styles.recurringTopRow}>
                              <View style={{ flex: 1, marginRight: 8 }}>
                                <Text style={styles.cardTitle}>
                                  {inv.recipientName || inv.recipientMobile || inv.recipientEmail}
                                </Text>
                                <Text style={styles.cardSub}>
                                  {inv.recipientMobile ? `+91 ${inv.recipientMobile}` : inv.recipientEmail} • {inv.relationship}
                                </Text>
                              </View>
                              <Text style={{ fontSize: 10, fontWeight: '800', color: Colors.primary }}>
                                {inv.status.toUpperCase()}
                              </Text>
                            </View>
                            <View style={[styles.recurringBottomRow, { flexWrap: 'wrap', gap: 8 }]}>
                              <TouchableOpacity
                                onPress={() => setSelectedInvDetail(inv)}
                                style={[styles.filterPill, { backgroundColor: '#F3E8FF' }]}
                              >
                                <Text style={[styles.filterPillText, { color: Colors.primaryDark }]}>Details</Text>
                              </TouchableOpacity>
                              {(inv.status === 'pending' || inv.status === 'expired') && (
                                <TouchableOpacity
                                  onPress={() => handleResendInvitation(inv._id)}
                                  style={[styles.filterPill, { backgroundColor: '#EDE9FE' }]}
                                >
                                  <Text style={[styles.filterPillText, { color: Colors.primary }]}>Resend</Text>
                                </TouchableOpacity>
                              )}
                              {inv.status === 'pending' && (
                                <TouchableOpacity
                                  onPress={() => handleCancelInvitation(inv._id)}
                                  style={[styles.filterPill, { backgroundColor: '#FFE4E6' }]}
                                >
                                  <Text style={[styles.filterPillText, { color: Colors.expense }]}>Cancel</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        ))
                    )}
                  </View>
                )}
              </View>
            )}
          </ScrollView>
        )}

        {/* TAB: PLANNING (BUDGETS & SAVINGS GOALS) */}
        {activeTab === 'planning' && (
          <PlanningMobileTab colors={theme} formatCurrency={formatCurrency} />
        )}

        {/* TAB: WALLETS, TRANSFERS & BORROW/LEND LOANS */}
        {activeTab === 'wallets' && (
          <WalletsLoansMobileTab colors={theme} formatCurrency={formatCurrency} />
        )}

        {/* TAB: AI FINANCIAL ASSISTANT */}
        {activeTab === 'assistant' && (
          <AssistantMobileTab colors={theme} />
        )}

        {/* TAB 3: RECURRING PAYMENTS */}
        {activeTab === 'recurring' && (
          <View style={{ flex: 1 }}>
            <View style={styles.filterStrip}>
              <Text style={styles.sectionTitle}>Recurring Schedules</Text>
              <TouchableOpacity
                style={styles.addBtnSmall}
                onPress={() => setShowAddRecModal(true)}
              >
                <Text style={styles.addBtnSmallText}>+ Add Schedule</Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={recurringList}
              keyExtractor={(item) => item._id}
              contentContainerStyle={{ padding: 16 }}
              renderItem={({ item }) => (
                <View style={styles.recurringCard}>
                  <View style={styles.recurringTopRow}>
                    <View>
                      <Text style={styles.cardTitle}>{item.title}</Text>
                      <Text style={styles.cardSub}>
                        {item.paymentType} • {item.recurrenceType}
                      </Text>
                    </View>
                    <Text style={styles.cardAmt}>{formatCurrency(item.amount)}</Text>
                  </View>

                  <View style={styles.recurringBottomRow}>
                    <Text style={styles.cardSub}>
                      Next Due: {new Date(item.nextDueDate).toLocaleDateString()} {item.status === 'Paused' ? '(Paused)' : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {item.status !== 'Completed' && (
                        <TouchableOpacity
                          style={[styles.settleBtn, { backgroundColor: item.status === 'Paused' ? '#DCFCE7' : '#FEF3C7' }]}
                          onPress={() => {
                            const nextStatus = item.status === 'Paused' ? 'Active' : 'Paused';
                            MobileAPI.updateRecurringStatus(item._id, nextStatus)
                              .then(loadRecurring)
                              .catch((e) => Alert.alert('Error', e.message));
                          }}
                        >
                          <Text style={[styles.settleBtnText, { color: item.status === 'Paused' ? '#166534' : '#92400E' }]}>
                            {item.status === 'Paused' ? 'Resume' : 'Pause'}
                          </Text>
                        </TouchableOpacity>
                      )}
                      {item.status !== 'Paused' && item.status !== 'Completed' && (
                        <TouchableOpacity
                          style={styles.settleBtn}
                          onPress={() => handleMarkPaid(item._id)}
                        >
                          <Text style={styles.settleBtnText}>Mark Paid ✓</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </View>
              )}
            />
          </View>
        )}

        {/* TAB 4: REPORTS */}
        {activeTab === 'reports' && (
          <ScrollView contentContainerStyle={styles.tabScroll}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>FINANCIAL EFFICIENCY</Text>
              <Text style={[styles.metricValue, { color: Colors.primary }]}>
                {reportData?.summary?.savingsRate || 0}% Savings Rate
              </Text>
              <Text style={styles.cardSub}>Retained from total earned income</Text>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Category Expenditure</Text>
            </View>

            {reportData?.expenseCategories?.map((cat: any, i: number) => (
              <View key={i} style={styles.listCard}>
                <Text style={styles.cardTitle}>{cat._id}</Text>
                <Text style={styles.cardAmt}>{formatCurrency(cat.total)}</Text>
              </View>
            ))}
          </ScrollView>
        )}

        {/* TAB 5: PROFILE */}
        {activeTab === 'profile' && (
          <ScrollView contentContainerStyle={styles.tabScroll}>
            <View style={styles.profileHeaderCard}>
              <View style={styles.profileAvatar}>
                <Text style={styles.avatarLetter}>
                  {user.name ? user.name.charAt(0).toUpperCase() : 'U'}
                </Text>
              </View>
              <Text style={styles.profileName}>{user.name || 'Customer'}</Text>
              <Text style={styles.profilePhone}>+91 {user.phoneNumber}</Text>
            </View>

            <View style={styles.profileDetailCard}>
              <Text style={styles.fieldLabel}>Registered Bank</Text>
              <Text style={styles.cardTitle}>{user.bankName || 'Not configured'}</Text>

              <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Account Number</Text>
              <Text style={styles.cardTitle}>{user.accountNumber || 'Not configured'}</Text>

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 16 }]}
                onPress={() => {
                  setEditName(user.name || '');
                  setEditBank(user.bankName || '');
                  setEditAccount(user.accountNumber || '');
                  setShowEditProfileModal(true);
                }}
              >
                <Text style={styles.primaryBtnText}>Edit Profile Details</Text>
              </TouchableOpacity>
            </View>

            {/* Automated SMS Notification Preferences */}
            <View style={[styles.profileDetailCard, { marginTop: 14 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={styles.cardTitle}>Automated SMS Alerts</Text>
                <View style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 12,
                  backgroundColor: smsVerified ? '#DCFCE7' : '#FEF3C7',
                }}>
                  <Text style={{ fontSize: 10, fontWeight: 'bold', color: smsVerified ? '#166534' : '#92400E' }}>
                    {smsVerified ? '✓ Verified' : 'Unverified'}
                  </Text>
                </View>
              </View>
              <Text style={{ fontSize: 11, color: Colors.textSecondary, marginBottom: 10 }}>
                Mobile: +91 {user.phoneNumber} ({smsPrefs.timezone || 'Asia/Kolkata'})
              </Text>
              {!smsVerified && (
                <Text style={{ fontSize: 11, color: '#B45309', marginBottom: 10 }}>
                  Verify your mobile number via OTP to enable SMS alerts.
                </Text>
              )}

              {[
                { key: 'enabled', label: 'Enable All Automated SMS Alerts' },
                { key: 'recurringEnabled', label: 'Recurring Payment SMS Reminders', disabled: !smsPrefs.enabled },
                { key: 'recurring3DaysBefore', label: '3 Days Before Due Reminder', disabled: !smsPrefs.enabled || !smsPrefs.recurringEnabled },
                { key: 'recurringDueToday', label: 'Payment Due Today Reminder', disabled: !smsPrefs.enabled || !smsPrefs.recurringEnabled },
                { key: 'budgetReached', label: 'Budget Reached (100%) Alert', disabled: !smsPrefs.enabled },
                { key: 'budgetExceeded', label: 'Budget Exceeded (>100%) Alert', disabled: !smsPrefs.enabled },
                { key: 'consentAccepted', label: 'Transactional SMS & DND Consent' },
              ].map((item) => (
                <View
                  key={item.key}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 8,
                    borderTopWidth: 1,
                    borderTopColor: '#F3E8FF',
                    opacity: item.disabled ? 0.45 : 1,
                  }}
                >
                  <Text style={{ fontSize: 12, color: theme.text, flex: 1, paddingRight: 8 }}>
                    {item.label}
                  </Text>
                  <Switch
                    value={Boolean(smsPrefs[item.key])}
                    disabled={Boolean(item.disabled) || savingSms}
                    trackColor={{ false: '#CBD5E1', true: Colors.primary }}
                    onValueChange={(val) => handleToggleSmsPref({ [item.key]: val })}
                  />
                </View>
              ))}
            </View>

            {/* Appearance & Multi-Language Settings */}
            <View style={[styles.profileDetailCard, { marginTop: 14, backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>Dark Mode</Text>
                <Switch
                  value={themeMode === 'dark'}
                  trackColor={{ false: '#CBD5E1', true: Colors.primary }}
                  onValueChange={(val) => {
                    const next = val ? 'dark' : 'light';
                    setThemeMode(next);
                    MobileStorage.savePreferences({ theme: next });
                    MobileAPI.updatePreferences({ themePreference: next }).catch(() => {});
                  }}
                />
              </View>

              <Text style={[styles.fieldLabel, { marginTop: 4 }]}>Language / மொழி / भाषा</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {SUPPORTED_LANGUAGES.map((l) => (
                  <TouchableOpacity
                    key={l.code}
                    onPress={() => {
                      setLang(l.code);
                      MobileStorage.savePreferences({ language: l.code });
                      MobileAPI.updatePreferences({ language: l.code }).catch(() => {});
                    }}
                    style={[
                      styles.filterPill,
                      { backgroundColor: lang === l.code ? Colors.primary : theme.surfaceAlt, borderColor: theme.border, borderWidth: 1 },
                    ]}
                  >
                    <Text style={{ color: lang === l.code ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                      {l.nativeLabel}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Quick Navigation to Family / Reports / AI */}
            <View style={[styles.profileDetailCard, { marginTop: 14, backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.cardTitle, { color: theme.text, marginBottom: 8 }]}>More Modules & Legal</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <TouchableOpacity onPress={() => setActiveTab('family')} style={[styles.filterPill, { backgroundColor: theme.primarySubtle }]}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>{mt(lang, 'family')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setActiveTab('reports')} style={[styles.filterPill, { backgroundColor: theme.primarySubtle }]}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>{mt(lang, 'reports')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setActiveTab('assistant')} style={[styles.filterPill, { backgroundColor: theme.primarySubtle }]}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>{mt(lang, 'assistant')}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => Linking.openURL(PRIVACY_POLICY_URL)} style={[styles.filterPill, { backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: theme.border }]}>
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12 }}>{mt(lang, 'privacyPolicy')}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Reset Walkthroughs Button */}
            <TouchableOpacity
              style={styles.resetTourBtn}
              onPress={handleResetWalkthroughs}
            >
              <Text style={styles.resetTourText}>Reset All Walkthrough Tutorials</Text>
            </TouchableOpacity>

            {/* Logout Button */}
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={() => handleSignOut(true)}
            >
              <Text style={styles.logoutText}>{mt(lang, 'logout')}</Text>
            </TouchableOpacity>

            {/* Delete Account Button (Google Play Policy Mandatory) */}
            <TouchableOpacity
              style={[styles.logoutBtn, { backgroundColor: '#FFE4E6', borderColor: '#FDA4AF', marginTop: 10, marginBottom: 24 }]}
              onPress={() => {
                Alert.alert(
                  'Delete Account Permanently',
                  'This permanently erases your profile, transactions, budgets, goals, and sessions. This cannot be undone.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete Forever',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await MobileAPI.deleteAccount('DELETE');
                          await handleSignOut(false);
                          Alert.alert('Account Deleted', 'Your account and financial data have been erased.');
                        } catch (err: any) {
                          Alert.alert('Error', err?.message || 'Failed to delete account.');
                        }
                      },
                    },
                  ]
                );
              }}
            >
              <Text style={[styles.logoutText, { color: '#BE123C' }]}>{mt(lang, 'deleteAccount')}</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      {/* Quick-Add Floating Action Button on Home & Expenses */}
      {(activeTab === 'dashboard' || activeTab === 'transactions') && (
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.fabBtn}
          onPress={() => setShowAddTxnModal(true)}
          accessibilityLabel="Add income or expense"
        >
          <Text style={styles.fabBtnText}>+</Text>
        </TouchableOpacity>
      )}

      {/* Clean 5-Tab Mobile Bottom Navigation Bar */}
      <View style={[styles.bottomNav, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        {[
          { id: 'dashboard', label: mt(lang, 'dashboard'), icon: '🏠' },
          { id: 'transactions', label: mt(lang, 'transactions'), icon: '💳' },
          { id: 'family', label: mt(lang, 'family'), icon: '👨\u200d👩\u200d👧' },
          { id: 'planning', label: mt(lang, 'planning'), icon: '🎯' },
        ].map((item) => {
          const isActive = activeTab === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              activeOpacity={0.7}
              style={styles.navItem}
              onPress={() => {
                setShowMoreSheet(false);
                setActiveTab(item.id as MobileTabId);
                checkModuleTutorial(user, item.id);
              }}
            >
              <View style={[styles.navIconWrap, isActive && { backgroundColor: '#F3E8FF' }]}>
                <Text style={styles.navIcon}>{item.icon}</Text>
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.navLabel,
                  { color: theme.textSecondary },
                  isActive && { color: theme.primary, fontWeight: 'bold' },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          activeOpacity={0.7}
          style={styles.navItem}
          onPress={() => setShowMoreSheet(true)}
        >
          <View
            style={[
              styles.navIconWrap,
              ['wallets', 'recurring', 'reports', 'assistant', 'profile'].includes(activeTab) && {
                backgroundColor: '#F3E8FF',
              },
            ]}
          >
            <Text style={styles.navIcon}>☰</Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.navLabel,
              { color: theme.textSecondary },
              ['wallets', 'recurring', 'reports', 'assistant', 'profile'].includes(activeTab) && {
                color: theme.primary,
                fontWeight: 'bold',
              },
            ]}
          >
            More
          </Text>
        </TouchableOpacity>
      </View>

      {/* "More Modules" Mobile Bottom Sheet */}
      <Modal visible={showMoreSheet} transparent animationType="slide" onRequestClose={() => setShowMoreSheet(false)}>
        <View style={styles.sheetOverlay}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setShowMoreSheet(false)} />
          <View style={[styles.sheetContainer, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sheetHandle} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <View>
                <Text style={[styles.modalTitle, { marginBottom: 2, color: theme.text }]}>All Modules & Tools</Text>
                <Text style={{ fontSize: 11, color: theme.textSecondary }}>My Money Notes • Mobile Quick Menu</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowMoreSheet(false)}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: '#F3E8FF' }}
              >
                <Text style={{ fontSize: 12, fontWeight: 'bold', color: Colors.primaryDark }}>Close</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {[
                { id: 'wallets', icon: '🏦', title: mt(lang, 'accounts'), desc: 'Cash, Bank, UPI wallets & transfers' },
                { id: 'recurring', icon: '🔄', title: mt(lang, 'recurring'), desc: 'EMIs, loans, rent & automated alerts' },
                { id: 'reports', icon: '📈', title: mt(lang, 'reports'), desc: 'Monthly spending & financial summaries' },
                { id: 'assistant', icon: '🤖', title: mt(lang, 'assistant'), desc: 'Ask questions about your finances' },
                { id: 'profile', icon: '⚙️', title: mt(lang, 'profile'), desc: 'Language, alerts, privacy & account' },
              ].map((mod) => {
                const isModActive = activeTab === mod.id;
                return (
                  <TouchableOpacity
                    key={mod.id}
                    activeOpacity={0.75}
                    style={[
                      styles.sheetRowBtn,
                      {
                        backgroundColor: isModActive ? '#F3E8FF' : theme.background,
                        borderColor: isModActive ? Colors.primary : theme.border,
                      },
                    ]}
                    onPress={() => {
                      setShowMoreSheet(false);
                      setActiveTab(mod.id as MobileTabId);
                      checkModuleTutorial(user, mod.id);
                    }}
                  >
                    <Text style={{ fontSize: 22 }}>{mod.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, { color: isModActive ? Colors.primaryDark : theme.text }]}>
                        {mod.title}
                      </Text>
                      <Text style={[styles.cardSub, { color: theme.textSecondary }]}>{mod.desc}</Text>
                    </View>
                    <Text style={{ fontSize: 16, color: Colors.primary, fontWeight: 'bold' }}>›</Text>
                  </TouchableOpacity>
                );
              })}

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <TouchableOpacity
                  style={[styles.resetTourBtn, { flex: 1, marginBottom: 0 }]}
                  onPress={() => {
                    setShowMoreSheet(false);
                    setGuidanceVisible(true);
                  }}
                >
                  <Text style={styles.resetTourText}>📖 Guide</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.resetTourBtn, { flex: 1, marginBottom: 0 }]}
                  onPress={() => {
                    setShowMoreSheet(false);
                    handleReplayTour();
                  }}
                >
                  <Text style={styles.resetTourText}>✨ Tour</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Notifications & Family Invitations Modal */}
      <Modal visible={showNotifModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={[styles.modalTitle, { marginBottom: 0 }]}>Notifications & Invitations</Text>
              <TouchableOpacity onPress={() => setShowNotifModal(false)}>
                <Text style={{ fontSize: 18, color: Colors.textSecondary, fontWeight: 'bold' }}>✕</Text>
              </TouchableOpacity>
            </View>

            {notifications.length > 0 && (
              <TouchableOpacity
                onPress={async () => {
                  await MobileAPI.markAllNotificationsRead().catch(() => {});
                  const nRes = await MobileAPI.getNotifications().catch(() => null);
                  if (nRes?.notifications) {
                    setNotifications(nRes.notifications);
                    setUnreadCount(nRes.unreadCount || 0);
                  }
                }}
                style={{ alignSelf: 'flex-end', marginBottom: 8 }}
              >
                <Text style={styles.linkText}>Mark all as read</Text>
              </TouchableOpacity>
            )}

            <ScrollView style={{ maxHeight: 420 }}>
              {notifications.length === 0 ? (
                <Text style={[styles.cardSub, { textAlign: 'center', paddingVertical: 24 }]}>
                  No notifications yet.
                </Text>
              ) : (
                notifications.map((n) => {
                  const isFamInv = n.type === 'family_invitation';
                  const meta = n.metadata || {};
                  const invId = meta.invitationId || n.invitationId || n.relatedId;
                  const invStatus = (meta.status || 'pending').toLowerCase();

                  return (
                    <View
                      key={n._id}
                      style={[
                        styles.recurringCard,
                        !n.isRead && { backgroundColor: '#FAF5FF', borderColor: '#C084FC' },
                      ]}
                    >
                      <Text style={styles.cardTitle}>{n.title}</Text>
                      <Text style={[styles.cardSub, { marginTop: 4 }]}>{n.message}</Text>

                      {isFamInv && (
                        <View style={{ marginTop: 8, padding: 8, backgroundColor: '#FFFFFF', borderRadius: 10 }}>
                          <Text style={styles.cardSub}>Family: {meta.familyName || 'Family Group'}</Text>
                          <Text style={styles.cardSub}>Invited By: {meta.invitedByName || 'Head of Family'}</Text>
                          <Text style={styles.cardSub}>Relationship: {meta.relationship || 'Family Member'}</Text>
                          <Text style={styles.cardSub}>Status: {invStatus.toUpperCase()}</Text>

                          {invStatus === 'pending' && invId && (
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                              <TouchableOpacity
                                style={[styles.settleBtn, { flex: 1, alignItems: 'center', backgroundColor: Colors.primary }]}
                                onPress={() => handleAcceptInvitation(invId)}
                              >
                                <Text style={styles.settleBtnText}>Accept</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.settleBtn, { flex: 1, alignItems: 'center', backgroundColor: '#FFE4E6' }]}
                                onPress={() => handleRejectInvitation(invId, meta.familyName || 'Family')}
                              >
                                <Text style={[styles.settleBtnText, { color: Colors.expense }]}>Reject</Text>
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Create Family Group Modal */}
      <Modal visible={showCreateFamilyModal} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create Family Group</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Family Group Name (e.g. Sharma Family)"
              value={newFamilyName}
              onChangeText={setNewFamilyName}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowCreateFamilyModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleCreateFamily} disabled={invBusy}>
                <Text style={styles.saveBtnText}>{invBusy ? 'Creating...' : 'Create'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Invite Family Member Modal (Invitation-Based Only) */}
      <Modal visible={showInviteModal} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <ScrollView>
              <Text style={styles.modalTitle}>Invite Family Member</Text>
              <Text style={[styles.cardSub, { marginBottom: 12 }]}>
                Recipient will receive an invitation notification and join only after accepting.
              </Text>

              <Text style={styles.fieldLabel}>Full Name (Optional)</Text>
              <TextInput
                style={[styles.textInput, { marginBottom: 10 }]}
                placeholder="e.g. Priya Sharma"
                value={invName}
                onChangeText={setInvName}
              />

              <Text style={styles.fieldLabel}>Registered Mobile Number</Text>
              <TextInput
                style={[styles.textInput, { marginBottom: 10 }]}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="10-digit mobile number"
                value={invMobile}
                onChangeText={setInvMobile}
              />

              <Text style={styles.fieldLabel}>Registered Email Address</Text>
              <TextInput
                style={[styles.textInput, { marginBottom: 10 }]}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="name@example.com"
                value={invEmail}
                onChangeText={setInvEmail}
              />

              <Text style={styles.fieldLabel}>Relationship</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {['Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Spouse', 'Other'].map((rel) => (
                    <TouchableOpacity
                      key={rel}
                      style={[styles.filterPill, invRelationship === rel && styles.activeFilterPill]}
                      onPress={() => setInvRelationship(rel)}
                    >
                      <Text style={[styles.filterPillText, invRelationship === rel && styles.activeFilterPillText]}>
                        {rel}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={styles.fieldLabel}>Optional Message</Text>
              <TextInput
                style={[styles.textInput, { marginBottom: 10 }]}
                placeholder="Join our family financial workspace"
                value={invMessage}
                onChangeText={setInvMessage}
              />

              <View style={styles.modalBtnRow}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowInviteModal(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleSendFamilyInvitation} disabled={invBusy}>
                  <Text style={styles.saveBtnText}>{invBusy ? 'Sending...' : 'Send Invitation'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Invitation Details Modal */}
      <Modal visible={Boolean(selectedInvDetail)} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Invitation Details</Text>
            {selectedInvDetail && (
              <View style={{ gap: 6 }}>
                <Text style={styles.cardSub}>Recipient: {selectedInvDetail.recipientName || 'N/A'}</Text>
                <Text style={styles.cardSub}>Mobile: {selectedInvDetail.recipientMobile || 'N/A'}</Text>
                <Text style={styles.cardSub}>Email: {selectedInvDetail.recipientEmail || 'N/A'}</Text>
                <Text style={styles.cardSub}>Relationship: {selectedInvDetail.relationship}</Text>
                <Text style={styles.cardSub}>Status: {String(selectedInvDetail.status).toUpperCase()}</Text>
                <Text style={styles.cardSub}>Sent: {new Date(selectedInvDetail.createdAt).toLocaleString()}</Text>
                <Text style={styles.cardSub}>Expires: {new Date(selectedInvDetail.expiresAt).toLocaleString()}</Text>
                {selectedInvDetail.message ? <Text style={styles.cardSub}>Message: {selectedInvDetail.message}</Text> : null}
              </View>
            )}
            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.saveBtn} onPress={() => setSelectedInvDetail(null)}>
                <Text style={styles.saveBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Transaction Modal */}
      <Modal visible={showAddTxnModal} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Record Transaction</Text>
            <View style={styles.typeToggleRow}>
              <TouchableOpacity
                style={[
                  styles.typeBtn,
                  txnType === 'credit' && { backgroundColor: Colors.income },
                ]}
                onPress={() => setTxnType('credit')}
              >
                <Text style={styles.typeBtnText}>Credit (Income)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.typeBtn,
                  txnType === 'debit' && { backgroundColor: Colors.expense },
                ]}
                onPress={() => setTxnType('debit')}
              >
                <Text style={styles.typeBtnText}>Debit (Expense)</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.textInput}
              keyboardType="numeric"
              placeholder="Amount (₹)"
              value={txnAmount}
              onChangeText={setTxnAmount}
            />
            <TextInput
              style={[styles.textInput, { marginTop: 10 }]}
              placeholder="Category (e.g. Salary, EMI, Food)"
              value={txnCategory}
              onChangeText={setTxnCategory}
            />
            <TextInput
              style={[styles.textInput, { marginTop: 10 }]}
              placeholder="Reason / Notes"
              value={txnReason}
              onChangeText={setTxnReason}
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowAddTxnModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleCreateTxn}>
                <Text style={styles.saveBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add Recurring Modal */}
      <Modal visible={showAddRecModal} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Add Recurring Schedule</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Title (e.g. HDFC Home Loan)"
              value={recTitle}
              onChangeText={setRecTitle}
            />
            <TextInput
              style={[styles.textInput, { marginTop: 10 }]}
              placeholder="Category: EMI, Bank Loan, Sub, Gold, Home, Car"
              value={recCategory}
              onChangeText={setRecCategory}
            />
            <TextInput
              style={[styles.textInput, { marginTop: 10 }]}
              keyboardType="numeric"
              placeholder="Amount (₹)"
              value={recAmount}
              onChangeText={setRecAmount}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowAddRecModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleCreateRecurring}
              >
                <Text style={styles.saveBtnText}>Save Schedule</Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal visible={showEditProfileModal} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Edit Customer Profile</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Customer Name"
              value={editName}
              onChangeText={setEditName}
            />
            <TextInput
              style={[styles.textInput, { marginTop: 10 }]}
              placeholder="Bank Name"
              value={editBank}
              onChangeText={setEditBank}
            />
            <TextInput
              style={[styles.textInput, { marginTop: 10 }]}
              placeholder="Account Number"
              value={editAccount}
              onChangeText={setEditAccount}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowEditProfileModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleUpdateProfile}
              >
                <Text style={styles.saveBtnText}>Save Changes</Text>
              </TouchableOpacity>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  authContainer: {
    flex: 1,
    backgroundColor: '#3B0764',
  },
  authScroll: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100%',
  },
  authLogoBox: {
    width: 96,
    height: 96,
    borderRadius: 26,
    backgroundColor: Colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  authLogoIcon: {
    fontSize: 32,
  },
  authTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: Colors.white,
    textAlign: 'center',
  },
  authSubtitle: {
    fontSize: 13,
    color: '#D8B4FE',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 20,
  },
  onboardBadge: {
    color: '#F472B6',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 1,
    marginBottom: 6,
  },
  serverPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 8,
  },
  serverPillText: {
    color: '#EDE9FE',
    fontSize: 11,
  },
  demoPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 16,
  },
  demoPillText: {
    color: '#F3E8FF',
    fontSize: 12,
    fontWeight: '600',
  },
  authCard: {
    width: '100%',
    backgroundColor: Colors.white,
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  prefixText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: Colors.textSecondary,
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: Colors.text,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  otpInput: {
    textAlign: 'center',
    letterSpacing: 8,
    fontSize: 20,
    fontWeight: 'bold',
  },
  disabledInput: {
    backgroundColor: '#F8FAFC',
    color: Colors.textMuted,
  },
  demoOtpHint: {
    fontSize: 12,
    color: Colors.primaryDark,
    fontWeight: 'bold',
    marginTop: 6,
    textAlign: 'center',
  },
  linkText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 16,
  },
  primaryBtnText: {
    color: Colors.white,
    fontSize: 14,
    fontWeight: 'bold',
  },
  appContainer: {
    flex: 1,
    backgroundColor: '#FAF5FF',
  },
  appHeader: {
    backgroundColor: Colors.primaryDark,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerAppTitle: {
    color: '#D8B4FE',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  headerUserGreeting: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: 'bold',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerGuideBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
  },
  headerGuideText: {
    color: Colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
  headerTourBtn: {
    backgroundColor: '#9333EA',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
  },
  headerTourText: {
    color: Colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
  headerIconBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerIconText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  headerBellBtn: {
    position: 'relative',
    padding: 6,
  },
  headerBellText: {
    fontSize: 18,
  },
  bellBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: Colors.dueAlert,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bellBadgeText: {
    color: Colors.white,
    fontSize: 9,
    fontWeight: 'bold',
  },
  contentArea: {
    flex: 1,
  },
  tabScroll: {
    padding: 16,
    paddingBottom: 32,
  },
  dueTodayBanner: {
    backgroundColor: Colors.dueAlert,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  dueTodayTag: {
    color: '#FFE4E6',
    fontSize: 10,
    fontWeight: '900',
  },
  dueTodayTitle: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 4,
  },
  dueTodayAmt: {
    color: Colors.white,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  duePayBtn: {
    backgroundColor: Colors.white,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  duePayBtnText: {
    color: Colors.dueAlert,
    fontSize: 13,
    fontWeight: 'bold',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textSecondary,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '900',
    color: Colors.text,
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.text,
  },
  sectionLink: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  listCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  recurringCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  recurringTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recurringBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: Colors.text,
  },
  cardSub: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  cardAmt: {
    fontSize: 15,
    fontWeight: '900',
    color: Colors.text,
  },
  settleBtn: {
    backgroundColor: Colors.income,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  settleBtnText: {
    color: Colors.white,
    fontSize: 11,
    fontWeight: 'bold',
  },
  filterStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: '#E9D5FF',
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#FAF5FF',
  },
  activeFilterPill: {
    backgroundColor: Colors.primary,
  },
  filterPillText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  activeFilterPillText: {
    color: Colors.white,
    fontWeight: 'bold',
  },
  addBtnSmall: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
  },
  addBtnSmallText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: 'bold',
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: '#E9D5FF',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  navIconWrap: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 2,
  },
  navIcon: {
    fontSize: 19,
  },
  navLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  fabBtn: {
    position: 'absolute',
    right: 18,
    bottom: 76,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#4C1D95',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  fabBtnText: {
    color: Colors.white,
    fontSize: 28,
    fontWeight: '600',
    lineHeight: 32,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
    minHeight: 60,
  },
  profileHeaderCard: {
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E9D5FF',
    marginBottom: 16,
  },
  profileAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarLetter: {
    fontSize: 26,
    color: Colors.white,
    fontWeight: 'bold',
  },
  profileName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: Colors.text,
  },
  profilePhone: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  profileDetailCard: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E9D5FF',
    marginBottom: 16,
  },
  resetTourBtn: {
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#D8B4FE',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  resetTourText: {
    color: Colors.primaryDark,
    fontSize: 13,
    fontWeight: 'bold',
  },
  logoutBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  logoutText: {
    color: Colors.expense,
    fontSize: 13,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: Colors.text,
    marginBottom: 14,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  typeBtn: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  typeBtnText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: 'bold',
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  cancelBtnText: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  saveBtn: {
    backgroundColor: Colors.primary,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  saveBtnText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: 'bold',
  },
});

