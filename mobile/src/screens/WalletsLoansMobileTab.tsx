import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Alert, StyleSheet, ActivityIndicator } from 'react-native';
import { ThemePalette } from '../theme/colors';
import { MobileAPI } from '../services/api';

interface Props {
  colors: ThemePalette;
  formatCurrency: (val: number) => string;
}

export const WalletsLoansMobileTab: React.FC<Props> = ({ colors, formatCurrency }) => {
  const [subTab, setSubTab] = useState<'accounts' | 'loans'>('accounts');
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [loanSummary, setLoanSummary] = useState<any>({ outstandingLent: 0, outstandingBorrowed: 0, netPosition: 0 });

  // Account Form
  const [showAccForm, setShowAccForm] = useState(false);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'savings' | 'cash' | 'upi' | 'wallet'>('savings');
  const [openingBal, setOpeningBal] = useState('');

  // Transfer Form
  const [showTransfer, setShowTransfer] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [trAmount, setTrAmount] = useState('');

  // Loan Form
  const [showLoanForm, setShowLoanForm] = useState(false);
  const [loanPerson, setLoanPerson] = useState('');
  const [loanType, setLoanType] = useState<'lent' | 'borrowed'>('lent');
  const [loanPrincipal, setLoanPrincipal] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [aRes, lRes] = await Promise.all([
        MobileAPI.getAccounts().catch(() => null),
        MobileAPI.getLoans().catch(() => null),
      ]);
      if (aRes?.accounts) setAccounts(aRes.accounts);
      if (lRes?.loans) setLoans(lRes.loans);
      if (lRes?.summary) setLoanSummary(lRes.summary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateAccount = async () => {
    if (!accName.trim()) {
      Alert.alert('Validation', 'Account name is required.');
      return;
    }
    try {
      await MobileAPI.createAccount({
        accountName: accName.trim(),
        accountType: accType,
        openingBalance: Number(openingBal) || 0,
      });
      setAccName('');
      setOpeningBal('');
      setShowAccForm(false);
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to add account');
    }
  };

  const handleTransfer = async () => {
    const amt = Number(trAmount);
    if (!fromId || !toId || fromId === toId || !amt || amt <= 0) {
      Alert.alert('Validation', 'Select different source/destination accounts and enter a positive amount.');
      return;
    }
    try {
      await MobileAPI.transferBetweenAccounts({ fromAccountId: fromId, toAccountId: toId, amount: amt });
      setTrAmount('');
      setShowTransfer(false);
      loadAll();
      Alert.alert('Transfer Complete', 'Funds transferred between accounts.');
    } catch (err: any) {
      Alert.alert('Transfer Failed', err.message || 'Could not transfer funds');
    }
  };

  const handleCreateLoan = async () => {
    const amt = Number(loanPrincipal);
    if (!loanPerson.trim() || !amt || amt <= 0) {
      Alert.alert('Validation', 'Person name and positive amount are required.');
      return;
    }
    try {
      await MobileAPI.createLoan({
        personName: loanPerson.trim(),
        type: loanType,
        principal: amt,
      });
      setLoanPerson('');
      setLoanPrincipal('');
      setShowLoanForm(false);
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to save loan record');
    }
  };

  const totalBalance = accounts.reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <TouchableOpacity
          onPress={() => setSubTab('accounts')}
          style={[styles.pill, { backgroundColor: subTab === 'accounts' ? colors.primary : colors.surface, borderColor: colors.border }]}
        >
          <Text style={{ color: subTab === 'accounts' ? '#FFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
            Wallets & Banks ({accounts.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setSubTab('loans')}
          style={[styles.pill, { backgroundColor: subTab === 'loans' ? colors.primary : colors.surface, borderColor: colors.border }]}
        >
          <Text style={{ color: subTab === 'loans' ? '#FFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
            Borrow / Lend ({loans.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
      ) : subTab === 'accounts' ? (
        <View>
          <View style={[styles.banner, { backgroundColor: colors.primaryDark }]}>
            <Text style={{ color: '#DDD6FE', fontSize: 11, fontWeight: '700' }}>TOTAL LIQUID BALANCE</Text>
            <Text style={{ color: '#FFF', fontSize: 24, fontWeight: '900', marginTop: 4 }}>{formatCurrency(totalBalance)}</Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <TouchableOpacity onPress={() => setShowAccForm(!showAccForm)} style={[styles.addBtn, { flex: 1, backgroundColor: colors.primary, marginBottom: 0 }]}>
              <Text style={styles.addBtnText}>+ Add Wallet</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowTransfer(!showTransfer)} style={[styles.addBtn, { flex: 1, backgroundColor: colors.primaryLight, marginBottom: 0 }]}>
              <Text style={styles.addBtnText}>Transfer Funds</Text>
            </TouchableOpacity>
          </View>

          {showAccForm && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                {(['savings', 'cash', 'upi', 'wallet'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setAccType(t)}
                    style={[styles.chip, { backgroundColor: accType === t ? colors.primary : colors.surfaceAlt, borderColor: colors.border }]}
                  >
                    <Text style={{ color: accType === t ? '#FFF' : colors.text, fontSize: 11, textTransform: 'uppercase' }}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                placeholder="Account Name (e.g. SBI Savings, Cash Wallet)"
                placeholderTextColor={colors.textMuted}
                value={accName}
                onChangeText={setAccName}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt, marginBottom: 8 }]}
              />
              <TextInput
                placeholder="Opening Balance (₹)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={openingBal}
                onChangeText={setOpeningBal}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
              />
              <TouchableOpacity onPress={handleCreateAccount} style={[styles.addBtn, { backgroundColor: colors.income, marginTop: 10 }]}>
                <Text style={styles.addBtnText}>Save Account</Text>
              </TouchableOpacity>
            </View>
          )}

          {showTransfer && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12, marginBottom: 6 }}>FROM ACCOUNT</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {accounts.map((a) => (
                    <TouchableOpacity key={a._id} onPress={() => setFromId(a._id)} style={[styles.chip, { backgroundColor: fromId === a._id ? colors.primary : colors.surfaceAlt, borderColor: colors.border }]}>
                      <Text style={{ color: fromId === a._id ? '#FFF' : colors.text, fontSize: 11 }}>{a.accountName}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12, marginBottom: 6 }}>TO ACCOUNT</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {accounts.map((a) => (
                    <TouchableOpacity key={a._id} onPress={() => setToId(a._id)} style={[styles.chip, { backgroundColor: toId === a._id ? colors.primary : colors.surfaceAlt, borderColor: colors.border }]}>
                      <Text style={{ color: toId === a._id ? '#FFF' : colors.text, fontSize: 11 }}>{a.accountName}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
              <TextInput
                placeholder="Transfer Amount (₹)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={trAmount}
                onChangeText={setTrAmount}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
              />
              <TouchableOpacity onPress={handleTransfer} style={[styles.addBtn, { backgroundColor: colors.primary, marginTop: 10 }]}>
                <Text style={styles.addBtnText}>Confirm Transfer</Text>
              </TouchableOpacity>
            </View>
          )}

          {accounts.map((a) => (
            <View key={a._id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
              <View>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>{a.accountName}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 11, textTransform: 'capitalize' }}>
                  {a.bankName || a.accountType} {a.isDefault ? '• Default' : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: colors.primary, fontWeight: '900', fontSize: 15 }}>{formatCurrency(a.currentBalance)}</Text>
                <TouchableOpacity
                  onPress={() =>
                    MobileAPI.archiveAccount(a._id)
                      .then(loadAll)
                      .catch((e) => Alert.alert('Cannot Archive', e.message || 'Failed'))
                  }
                >
                  <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 4 }}>Archive</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View>
          <View style={[styles.banner, { backgroundColor: colors.primaryDark }]}>
            <Text style={{ color: '#DDD6FE', fontSize: 11, fontWeight: '700' }}>
              TO COLLECT: {formatCurrency(loanSummary.outstandingLent)}  |  TO REPAY: {formatCurrency(loanSummary.outstandingBorrowed)}
            </Text>
            <Text style={{ color: '#FFF', fontSize: 20, fontWeight: '900', marginTop: 4 }}>
              Net Position: {formatCurrency(loanSummary.netPosition)}
            </Text>
          </View>

          <TouchableOpacity onPress={() => setShowLoanForm(!showLoanForm)} style={[styles.addBtn, { backgroundColor: colors.primary }]}>
            <Text style={styles.addBtnText}>{showLoanForm ? 'Close' : '+ Record Lent / Borrowed Entry'}</Text>
          </TouchableOpacity>

          {showLoanForm && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <TouchableOpacity onPress={() => setLoanType('lent')} style={[styles.pill, { backgroundColor: loanType === 'lent' ? colors.income : colors.surfaceAlt, borderColor: colors.border }]}>
                  <Text style={{ color: loanType === 'lent' ? '#FFF' : colors.text, fontWeight: '700', fontSize: 12 }}>I Lent Money</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setLoanType('borrowed')} style={[styles.pill, { backgroundColor: loanType === 'borrowed' ? colors.warning : colors.surfaceAlt, borderColor: colors.border }]}>
                  <Text style={{ color: loanType === 'borrowed' ? '#FFF' : colors.text, fontWeight: '700', fontSize: 12 }}>I Borrowed</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                placeholder="Person Name"
                placeholderTextColor={colors.textMuted}
                value={loanPerson}
                onChangeText={setLoanPerson}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt, marginBottom: 8 }]}
              />
              <TextInput
                placeholder="Principal Amount (₹)"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={loanPrincipal}
                onChangeText={setLoanPrincipal}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
              />
              <TouchableOpacity onPress={handleCreateLoan} style={[styles.addBtn, { backgroundColor: colors.primary, marginTop: 10 }]}>
                <Text style={styles.addBtnText}>Save Entry</Text>
              </TouchableOpacity>
            </View>
          )}

          {loans.map((l) => (
            <View key={l._id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>{l.personName}</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 11, textTransform: 'uppercase' }}>
                    {l.type} • {l.status}
                  </Text>
                </View>
                <Text style={{ color: l.type === 'lent' ? colors.income : colors.expense, fontWeight: '900', fontSize: 15 }}>
                  {formatCurrency(l.remainingAmount ?? l.principal)}
                </Text>
              </View>
              {l.status !== 'settled' && (
                <TouchableOpacity
                  onPress={() => {
                    MobileAPI.addLoanRepayment(l._id, { amount: Number(l.remainingAmount ?? l.principal), notes: 'Full settlement' })
                      .then(loadAll)
                      .catch((e) => Alert.alert('Error', e.message));
                  }}
                  style={[styles.chip, { alignSelf: 'flex-end', marginTop: 8, backgroundColor: colors.incomeBg, borderColor: colors.income }]}
                >
                  <Text style={{ color: colors.income, fontWeight: '800', fontSize: 11 }}>Mark Settled ✓</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  pill: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  banner: { padding: 16, borderRadius: 18, marginBottom: 12 },
  addBtn: { paddingVertical: 12, borderRadius: 14, alignItems: 'center', marginBottom: 12 },
  addBtnText: { color: '#FFF', fontWeight: '800', fontSize: 12 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
});
