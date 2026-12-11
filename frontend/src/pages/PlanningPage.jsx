import React, { useState, useEffect } from 'react';
import {
  Target,
  PiggyBank,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Percent,
  Coins,
  AlertCircle,
  Lock,
  Users,
  Edit3,
  Trash2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

export const PlanningPage = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('budgets'); // 'budgets' | 'savings'
  const [budgets, setBudgets] = useState([]);
  const [budgetOverview, setBudgetOverview] = useState(null);
  const [memberComparison, setMemberComparison] = useState([]);
  const [categoryAnalysis, setCategoryAnalysis] = useState([]);
  const [savingsGoals, setSavingsGoals] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Family Scope (Head of Family)
  const [scope, setScope] = useState('personal');
  const [familyContext, setFamilyContext] = useState(null);
  const [memberFilter, setMemberFilter] = useState('all');

  // New / Edit Budget Modal
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [budgetName, setBudgetName] = useState('');
  const [budgetCategory, setBudgetCategory] = useState('Food & Dining');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetPeriod, setBudgetPeriod] = useState('monthly');
  const [savingBudget, setSavingBudget] = useState(false);

  // New / Edit Goal Modal
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [goalName, setGoalName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [initialDeposit, setInitialDeposit] = useState('');
  const [goalCategory, setGoalCategory] = useState('Emergency Fund');
  const [targetDate, setTargetDate] = useState('');
  const [goalNotes, setGoalNotes] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  // Deposit Contribution Modal
  const [selectedGoal, setSelectedGoal] = useState(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositAccountId, setDepositAccountId] = useState('');
  const [depositNotes, setDepositNotes] = useState('');
  const [depositing, setDepositing] = useState(false);

  const categoriesList = [
    'Overall',
    'Food & Dining',
    'Shopping',
    'Utilities',
    'Fuel & Travel',
    'Health & Medical',
    'Entertainment',
    'Subscription',
    'General Expense',
    'Other',
  ];

  useEffect(() => {
    api.getWorkspaces()
      .then((res) => {
        if (res && res.success) {
          const fam = (res.workspaces || []).find((w) => w.type === 'family' && w.isHeadOfFamily);
          if (fam) {
            setFamilyContext({
              familyId: fam._id,
              familyName: fam.name,
              isHead: true,
              members: fam.members || [],
            });
          }
        }
      })
      .catch(() => {});
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      setFetchError('');
      const bgtParams = {};
      if (scope === 'family' && familyContext?.isHead) {
        bgtParams.scope = 'family';
        bgtParams.familyId = familyContext.familyId;
        if (memberFilter && memberFilter !== 'all') bgtParams.memberId = memberFilter;
      }

      const [bgtRes, savRes, accRes] = await Promise.all([
        api.getBudgets(bgtParams),
        api.getSavingsGoals(),
        api.getAccounts().catch(() => null),
      ]);

      if (bgtRes && bgtRes.success) {
        setBudgets(bgtRes.budgets || []);
        setBudgetOverview(bgtRes.overview || null);
        setMemberComparison(bgtRes.memberComparison || []);
        setCategoryAnalysis(bgtRes.categoryAnalysis || []);
      }
      if (savRes && savRes.success) setSavingsGoals(savRes.savingsGoals || []);
      if (accRes && accRes.success) setAccounts(accRes.accounts || []);
    } catch (err) {
      console.error('Error fetching planning data:', err);
      setFetchError(err.message || 'Unable to load budgets and savings goals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [scope, memberFilter]);

  const handleOpenAddBudget = () => {
    setEditingBudget(null);
    setBudgetName('');
    setBudgetCategory('Food & Dining');
    setBudgetAmount('');
    setBudgetPeriod('monthly');
    setShowBudgetModal(true);
  };

  const handleOpenEditBudget = (b) => {
    if (b.isReadOnly) return;
    setEditingBudget(b);
    setBudgetName(b.name || `${b.category} Budget`);
    setBudgetCategory(b.category);
    setBudgetAmount(String(b.amount));
    setBudgetPeriod(b.period || 'monthly');
    setShowBudgetModal(true);
  };

  const handleCreateBudget = async (e) => {
    e.preventDefault();
    const amt = Number(budgetAmount);
    if (!amt || amt <= 0) return;

    try {
      setSavingBudget(true);
      if (editingBudget) {
        await api.updateBudget(editingBudget._id, {
          name: budgetName.trim() || `${budgetCategory} Budget`,
          category: budgetCategory,
          amount: amt,
          period: budgetPeriod,
        });
      } else {
        await api.createBudget({
          name: budgetName.trim() || `${budgetCategory} Budget`,
          category: budgetCategory,
          amount: amt,
          period: budgetPeriod,
        });
      }
      setShowBudgetModal(false);
      setEditingBudget(null);
      setBudgetName('');
      setBudgetAmount('');
      fetchData();
      try { confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } }); } catch (e) {}
    } catch (err) {
      alert(err.message || 'Failed to save budget.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (b) => {
    if (b.isReadOnly) return;
    if (!window.confirm(`Delete budget "${b.name || b.category}"?`)) return;
    try {
      await api.deleteBudget(b._id);
      fetchData();
    } catch (err) {
      alert(err.message || 'Failed to delete budget.');
    }
  };

  const handleOpenAddGoal = () => {
    setEditingGoal(null);
    setGoalName('');
    setTargetAmount('');
    setInitialDeposit('');
    setGoalCategory('Emergency Fund');
    setTargetDate('');
    setGoalNotes('');
    setShowGoalModal(true);
  };

  const handleOpenEditGoal = (g) => {
    setEditingGoal(g);
    setGoalName(g.goalName || '');
    setTargetAmount(String(g.targetAmount || ''));
    setInitialDeposit(String(g.currentAmount || 0));
    setGoalCategory(g.category || 'Emergency Fund');
    setTargetDate(g.targetDate ? new Date(g.targetDate).toISOString().split('T')[0] : '');
    setGoalNotes(g.notes || '');
    setShowGoalModal(true);
  };

  const handleDeleteGoal = async (g) => {
    if (!window.confirm(`Delete savings goal "${g.goalName}"?`)) return;
    try {
      await api.deleteSavingsGoal(g._id);
      fetchData();
    } catch (err) {
      setFetchError(err.message || 'Failed to delete savings goal.');
    }
  };

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    const tgt = Number(targetAmount);
    if (!goalName.trim() || !tgt || tgt <= 0) return;

    try {
      setSavingGoal(true);
      if (editingGoal) {
        await api.updateSavingsGoal(editingGoal._id, {
          goalName: goalName.trim(),
          targetAmount: tgt,
          category: goalCategory,
          targetDate: targetDate || null,
          notes: goalNotes.trim(),
        });
      } else {
        await api.createSavingsGoal({
          goalName: goalName.trim(),
          targetAmount: tgt,
          initialDeposit: Number(initialDeposit) || 0,
          category: goalCategory,
          targetDate: targetDate || undefined,
          notes: goalNotes.trim(),
        });
      }
      setShowGoalModal(false);
      setEditingGoal(null);
      setGoalName('');
      setTargetAmount('');
      setInitialDeposit('');
      setTargetDate('');
      setGoalNotes('');
      fetchData();
      try { confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } }); } catch (e) {}
    } catch (err) {
      setFetchError(err.message || 'Failed to save savings goal.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeposit = async (e) => {
    e.preventDefault();
    const amt = Number(depositAmount);
    if (!amt || amt <= 0 || !selectedGoal) return;

    try {
      setDepositing(true);
      await api.addGoalContribution(selectedGoal._id, {
        amount: amt,
        accountId: depositAccountId || undefined,
        notes: depositNotes.trim(),
      });
      setSelectedGoal(null);
      setDepositAmount('');
      setDepositAccountId('');
      setDepositNotes('');
      fetchData();
      try { confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } }); } catch (e) {}
    } catch (err) {
      setFetchError(err.message || 'Failed to record deposit.');
    } finally {
      setDepositing(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-1.5 h-8 bg-brand-600 rounded-full mt-1 shrink-0" />
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Financial Planning
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
              Category expense limits, budget warning alerts & milestone savings goals
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'budgets' ? (
            <button
              onClick={handleOpenAddBudget}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs transition-all shadow-purple-md"
            >
              <Plus className="w-4 h-4" />
              <span>Set Budget</span>
            </button>
          ) : (
            <button
              onClick={handleOpenAddGoal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs transition-all shadow-purple-md"
            >
              <Plus className="w-4 h-4" />
              <span>New Savings Goal</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs Switcher */}
      <div className="flex items-center gap-2 border-b border-purple-100 pb-2">
        <button
          onClick={() => setActiveTab('budgets')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-bold transition-all ${
            activeTab === 'budgets'
              ? 'bg-brand-600 text-white shadow-purple-sm'
              : 'text-slate-600 hover:text-brand-700 hover:bg-purple-50'
          }`}
        >
          <Target className="w-4 h-4" />
          <span>Category Budgets ({budgets.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('savings')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-bold transition-all ${
            activeTab === 'savings'
              ? 'bg-brand-600 text-white shadow-purple-sm'
              : 'text-slate-600 hover:text-brand-700 hover:bg-purple-50'
          }`}
        >
          <PiggyBank className="w-4 h-4" />
          <span>Savings Goals ({savingsGoals.length})</span>
        </button>
      </div>

      {fetchError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-xs text-rose-700">
          <span className="flex items-center gap-2 font-semibold"><AlertCircle className="w-4 h-4 shrink-0" /> {fetchError}</span>
          <button onClick={fetchData} className="px-3 py-1 rounded-lg bg-white border border-rose-200 font-bold">Retry</button>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((k) => <div key={k} className="h-36 rounded-3xl bg-purple-100/60" />)}
        </div>
      )}

      {/* TAB 1: CATEGORY BUDGETS */}
      {!loading && activeTab === 'budgets' && (
        <div className="space-y-4">
          {/* Head of Family Budget Scope Switcher */}
          {familyContext?.isHead && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-50 to-white border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-900">
                    Family Budgets Oversight ({familyContext.familyName})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    View individual member budgets without merging limits (read-only for other members).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => { setScope('personal'); setMemberFilter('all'); }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    scope === 'personal' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  My Budgets
                </button>
                <button
                  onClick={() => setScope('family')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    scope === 'family' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  All Family Budgets
                </button>
                {scope === 'family' && (
                  <select
                    value={memberFilter}
                    onChange={(e) => setMemberFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-purple-200 text-xs font-semibold text-brand-700 bg-white"
                  >
                    <option value="all">All Members</option>
                    {(familyContext.members || []).map((m) => (
                      <option key={m._id} value={m._id}>{m.fullName || m.name}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Family-wide Budget Overview + Member & Category Comparison */}
          {scope === 'family' && budgetOverview && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-white border border-purple-100">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Total Family Budgets</span>
                  <p className="text-lg font-black text-slate-900 mt-1">₹{Number(budgetOverview.totalBudget || 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="p-4 rounded-2xl bg-white border border-rose-100">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Total Spent</span>
                  <p className="text-lg font-black text-rose-600 mt-1">₹{Number(budgetOverview.totalSpent || 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="p-4 rounded-2xl bg-white border border-emerald-100">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Total Remaining</span>
                  <p className="text-lg font-black text-emerald-700 mt-1">₹{Number(budgetOverview.remaining || 0).toLocaleString('en-IN')}</p>
                </div>
                <div className="p-4 rounded-2xl bg-white border border-purple-100">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Overall Utilization</span>
                  <p className="text-lg font-black text-brand-700 mt-1">{budgetOverview.percentage || 0}%</p>
                </div>
              </div>

              {(memberComparison.length > 0 || categoryAnalysis.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-white border border-purple-100">
                    <h4 className="text-xs font-extrabold text-slate-900 mb-2">Member-Wise Budget Comparison</h4>
                    <div className="space-y-2">
                      {memberComparison.map((mc) => (
                        <div key={mc.userId} className="text-xs">
                          <div className="flex justify-between font-bold mb-1">
                            <span>{mc.memberName}</span>
                            <span>₹{mc.totalSpent.toLocaleString('en-IN')} / ₹{mc.totalBudget.toLocaleString('en-IN')} ({mc.percentage}%)</span>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div className="bg-brand-600 h-full rounded-full" style={{ width: `${mc.percentage}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-white border border-purple-100">
                    <h4 className="text-xs font-extrabold text-slate-900 mb-2">Category-Wise Budget Analysis</h4>
                    <div className="space-y-2">
                      {categoryAnalysis.map((ca) => (
                        <div key={ca.category} className="text-xs">
                          <div className="flex justify-between font-bold mb-1">
                            <span>{ca.category}</span>
                            <span>₹{ca.totalSpent.toLocaleString('en-IN')} / ₹{ca.totalBudget.toLocaleString('en-IN')} ({ca.percentage}%)</span>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${ca.percentage}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {budgets.length === 0 ? (
            <div className="bg-white rounded-3xl border border-purple-100 p-12 text-center shadow-2xs">
              <Target className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">No monthly budgets configured</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-5">
                Set monthly limits on high-spend categories like Food, Shopping, or Travel to prevent overspending.
              </p>
              <button
                onClick={handleOpenAddBudget}
                className="px-5 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm"
              >
                Set Your First Budget
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {budgets.map((b) => (
                <div
                  key={b._id}
                  className={`bg-white rounded-3xl border p-5 shadow-2xs flex flex-col justify-between transition-all ${
                    b.isOverBudget
                      ? 'border-rose-300 bg-rose-50/20'
                      : b.isNearLimit
                      ? 'border-amber-300 bg-amber-50/20'
                      : 'border-purple-100/80 hover:shadow-purple-sm'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">{b.name || b.category}</h3>
                        <span className="text-[11px] text-slate-500 font-semibold">{b.category}</span>
                        <span className="text-[11px] text-slate-400 capitalize"> • {b.period}</span>
                        {scope === 'family' && b.memberName && (
                          <span className="block text-[10px] font-bold text-brand-700 mt-0.5">
                            Member: {b.memberName}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        {b.isOverBudget ? (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Exceeded
                          </span>
                        ) : b.isNearLimit ? (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            80% Alert
                          </span>
                        ) : b.percentage >= 50 ? (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                            50% Reached
                          </span>
                        ) : (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            On Track
                          </span>
                        )}
                        {b.isReadOnly && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                            <Lock className="w-2.5 h-2.5" /> Read-Only
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="my-3">
                      <div className="flex items-baseline justify-between text-xs mb-1">
                        <span className="text-slate-500 font-medium">Spent: ₹{b.spent.toLocaleString('en-IN')}</span>
                        <span className="font-extrabold text-slate-900">Limit: ₹{b.amount.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            b.isOverBudget
                              ? 'bg-rose-600'
                              : b.isNearLimit
                              ? 'bg-amber-500'
                              : 'bg-brand-600'
                          }`}
                          style={{ width: `${Math.min(100, b.percentage)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <div>
                      <span>Remaining: ₹{b.remaining.toLocaleString('en-IN')}</span>
                      <span className="font-bold text-slate-800 ml-2">({b.percentage}%)</span>
                      {typeof b.previousSpent === 'number' && (
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Prev {b.period}: ₹{b.previousSpent.toLocaleString('en-IN')}
                          {b.deltaPct !== null && b.deltaPct !== undefined && ` (${b.deltaPct >= 0 ? '+' : ''}${b.deltaPct}%)`}
                        </p>
                      )}
                    </div>
                    {!b.isReadOnly && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleOpenEditBudget(b)}
                          className="p-1 rounded-lg text-slate-400 hover:text-brand-700 hover:bg-purple-50"
                          title="Edit Budget"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteBudget(b)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete Budget"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SAVINGS GOALS */}
      {!loading && activeTab === 'savings' && (
        <div className="space-y-4">
          {savingsGoals.length === 0 ? (
            <div className="bg-white rounded-3xl border border-purple-100 p-12 text-center shadow-2xs">
              <PiggyBank className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">No savings goals created</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-5">
                Build an emergency fund, save for a new car, wedding, or home deposit with milestone tracking.
              </p>
              <button
                onClick={handleOpenAddGoal}
                className="px-5 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm"
              >
                Create Your First Goal
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {savingsGoals.map((g) => (
                <div
                  key={g._id}
                  className="bg-white rounded-3xl border border-purple-100/80 p-5 shadow-2xs hover:shadow-purple-sm transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">{g.goalName}</h3>
                        <span className="text-[11px] text-brand-600 font-semibold">{g.category}</span>
                      </div>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                          g.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-purple-100 text-brand-700'
                        }`}
                      >
                        {g.status === 'completed' ? 'Achieved!' : `${g.percentage}%`}
                      </span>
                    </div>

                    <div className="my-4 p-3.5 rounded-2xl bg-purple-50/50 border border-purple-100">
                      <div className="flex items-baseline justify-between mb-1">
                        <span className="text-xs text-slate-500 font-medium">Saved</span>
                        <span className="text-xs text-slate-400 font-medium">Target</span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-2xl font-black text-brand-700">
                          ₹{Number(g.currentAmount || 0).toLocaleString('en-IN')}
                        </span>
                        <span className="text-sm font-bold text-slate-800">
                          ₹{Number(g.targetAmount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="w-full bg-purple-200/50 h-2 rounded-full overflow-hidden mt-2.5">
                        <div
                          className="bg-brand-600 h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, g.percentage)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Remaining: ₹{g.remainingAmount.toLocaleString('en-IN')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleOpenEditGoal(g)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-brand-700 hover:bg-purple-50"
                        title="Edit Goal"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteGoal(g)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Delete Goal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setSelectedGoal(g)}
                        className="px-3 py-1.5 rounded-xl bg-purple-100 text-brand-700 hover:bg-brand-600 hover:text-white font-bold text-xs transition-colors"
                      >
                        + Add Funds
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: SET BUDGET */}
      {showBudgetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-7 shadow-2xl border border-purple-100 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-brand-700 flex items-center justify-center font-bold">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingBudget ? 'Edit Category Budget' : 'Set Category Budget'}
                  </h3>
                  <p className="text-xs text-slate-500">Configure daily, weekly, monthly or yearly spending limits</p>
                </div>
              </div>
              <button onClick={() => setShowBudgetModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button>
            </div>

            <form onSubmit={handleCreateBudget} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Budget Name (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Monthly Groceries Limit"
                  value={budgetName}
                  onChange={(e) => setBudgetName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Category *</label>
                  <select
                    value={budgetCategory}
                    onChange={(e) => setBudgetCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  >
                    {categoriesList.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Period</label>
                  <select
                    value={budgetPeriod}
                    onChange={(e) => setBudgetPeriod(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Monthly Budget Limit (₹) *</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  placeholder="e.g. 15000"
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 font-bold"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowBudgetModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBudget}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50"
                >
                  {savingBudget ? 'Saving...' : 'Set Budget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE SAVINGS GOAL */}
      {showGoalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-7 shadow-2xl border border-purple-100 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-purple-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-brand-700 flex items-center justify-center font-bold">
                  <PiggyBank className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{editingGoal ? 'Edit Savings Goal' : 'Create Savings Goal'}</h3>
                  <p className="text-xs text-slate-500">Track milestones for future goals</p>
                </div>
              </div>
              <button onClick={() => setShowGoalModal(false)} className="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button>
            </div>

            <form onSubmit={handleCreateGoal} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Goal Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Emergency Fund (6 Months), Electric Car"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Amount (₹) *</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    placeholder="e.g. 100000"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 font-bold"
                    required
                  />
                </div>

                {!editingGoal && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Initial Deposit (₹)</label>
                  <input
                    type="number"
                    step="1"
                    placeholder="0"
                    value={initialDeposit}
                    onChange={(e) => setInitialDeposit(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                  />
                </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={goalCategory}
                    onChange={(e) => setGoalCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  >
                    <option value="Emergency Fund">Emergency Fund</option>
                    <option value="Vehicle">Vehicle</option>
                    <option value="Home">Home</option>
                    <option value="Education">Education</option>
                    <option value="Vacation">Vacation</option>
                    <option value="Wedding">Wedding</option>
                    <option value="Investment">Investment</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Target Date</label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Goal Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Monthly SIP allocation for bike purchase"
                  value={goalNotes}
                  onChange={(e) => setGoalNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowGoalModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGoal}
                  className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50"
                >
                  {savingGoal ? 'Saving...' : editingGoal ? 'Update Goal' : 'Create Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD CONTRIBUTION / DEPOSIT */}
      {selectedGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-purple-100 relative">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="text-sm font-bold text-slate-900">Deposit into {selectedGoal.goalName}</h3>
              <button onClick={() => setSelectedGoal(null)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>

            <form onSubmit={handleDeposit} className="space-y-4 mt-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Deposit Amount (₹) *</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  placeholder="e.g. 5000"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 font-bold"
                  required
                  autoFocus
                />
              </div>

              {accounts.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Transfer From Account (Optional)</label>
                  <select
                    value={depositAccountId}
                    onChange={(e) => setDepositAccountId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800 bg-white"
                  >
                    <option value="">Track contribution only (no account deduction)</option>
                    {accounts.map((acc) => (
                      <option key={acc._id} value={acc._id}>
                        {acc.name} ({acc.type}) — ₹{Number(acc.currentBalance || 0).toLocaleString('en-IN')}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Bonus savings, monthly transfer"
                  value={depositNotes}
                  onChange={(e) => setDepositNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500 text-xs text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedGoal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={depositing}
                  className="px-5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-purple-sm disabled:opacity-50"
                >
                  {depositing ? 'Depositing...' : 'Confirm Deposit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

