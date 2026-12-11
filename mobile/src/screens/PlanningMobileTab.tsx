import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Alert, StyleSheet, ActivityIndicator } from 'react-native';
import { ThemePalette } from '../theme/colors';
import { MobileAPI } from '../services/api';

interface Props {
  colors: ThemePalette;
  formatCurrency: (val: number) => string;
}

export const PlanningMobileTab: React.FC<Props> = ({ colors, formatCurrency }) => {
  const [subTab, setSubTab] = useState<'budgets' | 'goals'>('budgets');
  const [loading, setLoading] = useState(true);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);

  // Budget form
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [bCat, setBCat] = useState('Food & Dining');
  const [bAmount, setBAmount] = useState('');
  const [bPeriod, setBPeriod] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');

  // Goal form
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gInitial, setGInitial] = useState('');
  const [depositGoal, setDepositGoal] = useState<any>(null);
  const [depositAmt, setDepositAmt] = useState('');
  const [depositAccId, setDepositAccId] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [bRes, gRes, aRes] = await Promise.all([
        MobileAPI.getBudgets().catch(() => null),
        MobileAPI.getSavingsGoals().catch(() => null),
        MobileAPI.getAccounts().catch(() => null),
      ]);
      if (bRes?.budgets) setBudgets(bRes.budgets);
      if (gRes?.savingsGoals) setGoals(gRes.savingsGoals);
      if (aRes?.accounts) setAccounts(aRes.accounts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveBudget = async () => {
    const amt = Number(bAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a positive budget limit.');
      return;
    }
    try {
      await MobileAPI.createBudget({ category: bCat, amount: amt, period: bPeriod });
      setBAmount('');
      setShowBudgetForm(false);
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create budget');
    }
  };

  const handleSaveGoal = async () => {
    const tgt = Number(gTarget);
    if (!gName.trim() || !tgt || tgt <= 0) {
      Alert.alert('Validation', 'Goal name and target amount are required.');
      return;
    }
    try {
      await MobileAPI.createSavingsGoal({
        goalName: gName.trim(),
        targetAmount: tgt,
        initialDeposit: Number(gInitial) || 0,
      });
      setGName('');
      setGTarget('');
      setGInitial('');
      setShowGoalForm(false);
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create goal');
    }
  };

  const handleDeposit = async () => {
    if (!depositGoal) return;
    const amt = Number(depositAmt);
    if (!amt || amt <= 0) {
      Alert.alert('Validation', 'Please enter a valid deposit amount.');
      return;
    }
    try {
      await MobileAPI.addGoalContribution(depositGoal._id, amt, 'Mobile deposit', depositAccId || undefined);
      setDepositGoal(null);
      setDepositAmt('');
      setDepositAccId('');
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Deposit failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <TouchableOpacity
          onPress={() => setSubTab('budgets')}
          style={[styles.pill, { backgroundColor: subTab === 'budgets' ? colors.primary : colors.surface, borderColor: colors.border }]}
        >
          <Text style={{ color: subTab === 'budgets' ? '#FFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
            Budgets ({budgets.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setSubTab('goals')}
          style={[styles.pill, { backgroundColor: subTab === 'goals' ? colors.primary : colors.surface, borderColor: colors.border }]}
        >
          <Text style={{ color: subTab === 'goals' ? '#FFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
            Savings Goals ({goals.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
      ) : subTab === 'budgets' ? (
        <View>
          <TouchableOpacity
            onPress={() => setShowBudgetForm(!showBudgetForm)}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.addBtnText}>{showBudgetForm ? 'Close Form' : '+ Set Category / Monthly Budget'}</Text>
          </TouchableOpacity>

          {showBudgetForm && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>CATEGORY</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {['Overall', 'Food & Dining', 'Shopping', 'Utilities', 'Fuel & Travel', 'Health & Medical', 'General Expense'].map((c) => (
                    <TouchableOpacity
                      key={c}
                      onPress={() => setBCat(c)}
                      style={[styles.chip, { backgroundColor: bCat === c ? colors.primary : colors.surfaceAlt, borderColor: colors.border }]}
                    >
                      <Text style={{ color: bCat === c ? '#FFF' : colors.text, fontSize: 11, fontWeight: '700' }}>{c}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={[styles.label, { color: colors.textSecondary }]}>PERIOD</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                {(['weekly', 'monthly', 'yearly'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setBPeriod(p)}
                    style={[styles.chip, { backgroundColor: bPeriod === p ? colors.primary : colors.surfaceAlt, borderColor: colors.border }]}
                  >
                    <Text style={{ color: bPeriod === p ? '#FFF' : colors.text, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                placeholder="Limit Amount (₹)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={bAmount}
                onChangeText={setBAmount}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
              />
              <TouchableOpacity onPress={handleSaveBudget} style={[styles.addBtn, { backgroundColor: colors.income, marginTop: 10 }]}>
                <Text style={styles.addBtnText}>Save Budget</Text>
              </TouchableOpacity>
            </View>
          )}

          {budgets.length === 0 ? (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center' }]}>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>No budgets configured yet.</Text>
            </View>
          ) : (
            budgets.map((b) => {
              const pct = Number(b.percentage || 0);
              const barColor = pct > 100 ? colors.expense : pct >= 80 ? colors.warning : colors.primary;
              return (
                <View key={b._id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View>
                      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>{b.name || b.category}</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 11, textTransform: 'capitalize' }}>
                        {b.category} • {b.period}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() =>
                        Alert.alert('Delete Budget', `Delete ${b.category} budget?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () => MobileAPI.deleteBudget(b._id).then(loadAll).catch(() => {}),
                          },
                        ])
                      }
                    >
                      <Text style={{ color: colors.expense, fontSize: 11, fontWeight: '700' }}>Delete</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Spent: {formatCurrency(b.spent)}</Text>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>
                      Limit: {formatCurrency(b.amount)} ({pct}%)
                    </Text>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: colors.borderLight }]}>
                    <View style={[styles.progressFill, { width: `${Math.min(100, pct)}%`, backgroundColor: barColor }]} />
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : (
        <View>
          <TouchableOpacity
            onPress={() => setShowGoalForm(!showGoalForm)}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.addBtnText}>{showGoalForm ? 'Close Form' : '+ New Savings Goal'}</Text>
          </TouchableOpacity>

          {showGoalForm && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TextInput
                placeholder="Goal Name (e.g. Emergency Fund, Bike)"
                placeholderTextColor={colors.textMuted}
                value={gName}
                onChangeText={setGName}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt, marginBottom: 8 }]}
              />
              <TextInput
                placeholder="Target Amount (₹)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={gTarget}
                onChangeText={setGTarget}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt, marginBottom: 8 }]}
              />
              <TextInput
                placeholder="Initial Saved Amount (₹, optional)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={gInitial}
                onChangeText={setGInitial}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
              />
              <TouchableOpacity onPress={handleSaveGoal} style={[styles.addBtn, { backgroundColor: colors.income, marginTop: 10 }]}>
                <Text style={styles.addBtnText}>Create Goal</Text>
              </TouchableOpacity>
            </View>
          )}

          {depositGoal && (
            <View style={[styles.card, { backgroundColor: colors.primarySubtle, borderColor: colors.primary }]}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13, marginBottom: 8 }}>
                Add Funds to {depositGoal.goalName}
              </Text>
              <TextInput
                placeholder="Deposit Amount (₹)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={depositAmt}
                onChangeText={setDepositAmt}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 8 }]}
              />
              {accounts.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <TouchableOpacity
                      onPress={() => setDepositAccId('')}
                      style={[styles.chip, { backgroundColor: !depositAccId ? colors.primary : colors.surface, borderColor: colors.border }]}
                    >
                      <Text style={{ color: !depositAccId ? '#FFF' : colors.text, fontSize: 11 }}>No Account Deduction</Text>
                    </TouchableOpacity>
                    {accounts.map((a) => (
                      <TouchableOpacity
                        key={a._id}
                        onPress={() => setDepositAccId(a._id)}
                        style={[styles.chip, { backgroundColor: depositAccId === a._id ? colors.primary : colors.surface, borderColor: colors.border }]}
                      >
                        <Text style={{ color: depositAccId === a._id ? '#FFF' : colors.text, fontSize: 11 }}>{a.accountName}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              )}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setDepositGoal(null)} style={[styles.chip, { flex: 1, alignItems: 'center', paddingVertical: 10, backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleDeposit} style={[styles.chip, { flex: 1, alignItems: 'center', paddingVertical: 10, backgroundColor: colors.primary, borderColor: colors.primary }]}>
                  <Text style={{ color: '#FFF', fontWeight: '700' }}>Confirm Deposit</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {goals.length === 0 ? (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center' }]}>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>No savings goals yet.</Text>
            </View>
          ) : (
            goals.map((g) => (
              <View key={g._id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>{g.goalName}</Text>
                    <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>
                      {g.status === 'completed' ? 'Goal Achieved!' : `${g.percentage}% Completed`}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setDepositGoal(g);
                      setDepositAmt('');
                    }}
                    style={[styles.chip, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  >
                    <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '700' }}>+ Add Funds</Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                  <Text style={{ color: colors.income, fontWeight: '800', fontSize: 13 }}>{formatCurrency(g.currentAmount)}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Target: {formatCurrency(g.targetAmount)}</Text>
                </View>
                <View style={[styles.progressTrack, { backgroundColor: colors.borderLight }]}>
                  <View style={[styles.progressFill, { width: `${Math.min(100, Number(g.percentage || 0))}%`, backgroundColor: colors.income }]} />
                </View>
              </View>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  pill: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  addBtn: { paddingVertical: 12, borderRadius: 14, alignItems: 'center', marginBottom: 12 },
  addBtnText: { color: '#FFF', fontWeight: '800', fontSize: 13 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', marginBottom: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  progressTrack: { height: 7, borderRadius: 6, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: '100%', borderRadius: 6 },
});
