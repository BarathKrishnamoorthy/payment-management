import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  Download,
  Printer,
  Calendar,
  PiggyBank,
  PieChart,
  FileSpreadsheet,
  RotateCcw,
  Sparkles,
  ArrowRight,
  Users,
  Lock,
  AlertCircle
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  PieChart as RechartsPie,
  Pie
} from 'recharts';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { ModuleTour } from '../components/walkthrough/ModuleTour';

export const ReportsPage = () => {
  const { user, setModuleTutorialDone } = useAuth();

  const [timeframe, setTimeframe] = useState('all'); // 'all' | 'today' | 'week' | 'month' | 'last_month' | 'quarter' | 'year' | 'custom'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [scope, setScope] = useState('personal');
  const [familyContext, setFamilyContext] = useState(null);
  const [memberFilter, setMemberFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Tour state
  const [showTour, setShowTour] = useState(false);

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

  const fetchAnalytics = async () => {
    try {
      setLoading(true);
      setFetchError('');
      const params = { timeframe };
      if (timeframe === 'custom') {
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
      }
      if (categoryFilter && categoryFilter !== 'All') {
        params.category = categoryFilter;
      }
      if (scope === 'family' && familyContext?.isHead) {
        params.scope = 'family';
        params.familyId = familyContext.familyId;
        if (memberFilter && memberFilter !== 'all') params.memberId = memberFilter;
      }

      const res = await api.getReportAnalytics(params);
      if (res.success) {
        setAnalytics(res);
      }
    } catch (err) {
      console.error('Fetch analytics error:', err);
      setFetchError(err.message || 'Unable to load analytics report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [timeframe, startDate, endDate, scope, memberFilter, categoryFilter]);

  // First-time walkthrough
  useEffect(() => {
    const rawId = user?._id || user?.id || '';
    const isDoneLocally = rawId && localStorage.getItem(`rb_tut_reports_${rawId}`) === 'done';
    const isDoneServer = Boolean(user?.tutorialStatus?.reports);

    if (user && !isDoneLocally && !isDoneServer && !loading) {
      const t = setTimeout(() => setShowTour(true), 400);
      return () => clearTimeout(t);
    }
  }, [user?.tutorialStatus?.reports, loading]);

  const handleFinishTour = () => {
    setShowTour(false);
    const rawId = user?._id || user?.id || '';
    if (rawId) localStorage.setItem(`rb_tut_reports_${rawId}`, 'done');
    setModuleTutorialDone('reports');
  };

  const formatCurrency = (num) => '₹' + Number(num || 0).toLocaleString('en-IN');

  const handleExportCSV = async () => {
    try {
      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (scope === 'family' && familyContext?.isHead) {
        params.scope = 'family';
        params.familyId = familyContext.familyId;
        if (memberFilter && memberFilter !== 'all') params.memberId = memberFilter;
      }
      const res = await api.exportTransactions(params);

      if (!res.transactions || res.transactions.length === 0) {
        alert('No transactions found to export.');
        return;
      }

      const headers = ['Date', 'Member', 'Type', 'Category', 'Title/Reason', 'Method', 'Reference Number', 'Amount'];
      const rows = res.transactions.map((t) => [
        new Date(t.date).toISOString().split('T')[0],
        `"${(t.memberName || user?.name || 'Member').replace(/"/g, '""')}"`,
        t.type,
        `"${t.category || ''}"`,
        `"${(t.title || t.reason || '').replace(/"/g, '""')}"`,
        `"${t.paymentMethod || 'UPI'}"`,
        t.referenceNumber || '',
        t.amount,
      ]);

      const csvContent =
        'data:text/csv;charset=utf-8,' +
        [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `ERM_${scope === 'family' ? 'Family_' : ''}Report_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      alert('Failed to export CSV: ' + err.message);
    }
  };

  const handleExportExcel = async () => {
    try {
      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (scope === 'family' && familyContext?.isHead) {
        params.scope = 'family';
        params.familyId = familyContext.familyId;
        if (memberFilter && memberFilter !== 'all') params.memberId = memberFilter;
      }
      const res = await api.exportTransactions(params);
      const wb = XLSX.utils.book_new();

      const txRows = (res.transactions || []).map((t) => ({
        Date: new Date(t.date).toISOString().split('T')[0],
        Member: t.memberName || user?.name || 'Member',
        Type: t.type === 'credit' ? 'Income' : 'Expense',
        Category: t.category || '',
        Title: t.title || t.reason || '',
        Method: t.paymentMethod || 'UPI',
        Amount: Number(t.amount) || 0,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Transactions');

      if (scope === 'family' && analytics) {
        if (analytics.memberIncomeReport?.length) {
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(analytics.memberIncomeReport.map((m) => ({
            Member: m.name,
            Relationship: m.relationship,
            TotalIncome: m.totalIncome,
            SharePct: m.percentage,
          }))), 'Member Income');
        }
        if (analytics.memberExpenseReport?.length) {
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(analytics.memberExpenseReport.map((m) => ({
            Member: m.name,
            Relationship: m.relationship,
            TotalExpense: m.totalExpense,
            SharePct: m.percentage,
          }))), 'Member Expenses');
        }
        if (analytics.budgetReport?.items?.length) {
          XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(analytics.budgetReport.items.map((b) => ({
            Member: b.memberName,
            Category: b.category,
            Budget: b.amount,
            Spent: b.spent,
            Remaining: b.remaining,
            UtilizationPct: b.percentage,
          }))), 'Budgets');
        }
      }

      XLSX.writeFile(wb, `ERM_${scope === 'family' ? 'Family_' : ''}Report_${new Date().toISOString().split('T')[0]}.xlsx`);
    } catch (err) {
      alert('Failed to export Excel: ' + err.message);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const PIE_COLORS = ['#7C3AED', '#A855F7', '#C084FC', '#E879F9', '#38BDF8', '#34D399'];

  const tourSteps = [
    {
      targetId: 'rep-filters',
      targetName: 'Date Range & Timeframe Selector',
      title: 'Targeted Analytics Periods',
      description: 'Filter your reports by This Month, This Quarter, This Year, or choose custom calendar dates.',
      placement: 'bottom',
    },
    {
      targetId: 'rep-summary',
      targetName: 'Financial Analytics Summary',
      title: 'Net Savings & Savings Rate',
      description: 'Analyze net surplus cashflow and your savings rate % (the proportion of income retained).',
      placement: 'bottom',
    },
    {
      targetId: 'rep-charts',
      targetName: 'Expense Breakdown Charts',
      title: 'Visual Financial Diagnostics',
      description: 'Identify spending drivers and recurring loan liabilities across your financial ledger.',
      placement: 'top',
    },
    {
      targetId: 'rep-export-btn',
      targetName: 'Export & Print Center',
      title: '1-Click Reports Export',
      description: 'Download raw CSV data for spreadsheet accounting or generate a print-friendly statement.',
      placement: 'left',
    },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Interactive Tour */}
      <ModuleTour
        isOpen={showTour}
        onClose={handleFinishTour}
        onFinish={handleFinishTour}
        steps={tourSteps}
        moduleName="reports"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Financial Reports & Analytics
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Analyze income vs expense trends, breakdown categories, and export audit-ready records.
          </p>
        </div>

        {/* Export & Print Buttons */}
        <div id="rep-export-btn" className="flex flex-wrap items-center gap-2">
          {/* Replay Tutorial Button */}
          <button
            onClick={() => setShowTour(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-brand-200 bg-white hover:bg-brand-50 text-slate-700 text-xs font-bold shadow-sm transition-all"
            title="Replay Interactive Tour"
          >
            <Sparkles className="w-3.5 h-3.5 text-brand-600" />
            <span>Tour</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand-200 bg-white hover:bg-brand-50 text-brand-700 text-xs font-bold shadow-sm transition-all"
          >
            <Download className="w-3.5 h-3.5 text-brand-600" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-bold shadow-sm transition-all"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-purple-sm transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Head of Family Reports Switcher */}
      {familyContext?.isHead && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-50 to-white border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                Consolidated Family Reports ({familyContext.familyName})
              </p>
              <p className="text-[11px] text-slate-500">
                Includes member-wise income, member-wise expenses, recurring, budgets, monthly & yearly reports.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { setScope('personal'); setMemberFilter('all'); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                scope === 'personal' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              My Personal Reports
            </button>
            <button
              onClick={() => setScope('family')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                scope === 'family' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Family Reports
            </button>
          </div>
        </div>
      )}

      {/* Timeframe, Member & Category Selector Pill Bar */}
      <div id="rep-filters" className="p-4 rounded-3xl bg-white border border-brand-100 shadow-purple-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-2">
            Timeframe:
          </span>
          {[
            { id: 'all', label: 'All Time' },
            { id: 'today', label: 'Today' },
            { id: 'week', label: 'This Week' },
            { id: 'month', label: 'This Month' },
            { id: 'last_month', label: 'Last Month' },
            { id: 'quarter', label: 'This Quarter' },
            { id: 'year', label: 'This Year' },
            { id: 'custom', label: 'Custom Range' },
          ].map((tf) => (
            <button
              key={tf.id}
              onClick={() => setTimeframe(tf.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                timeframe === tf.id
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-brand-50 text-slate-600 hover:bg-brand-100'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
          {scope === 'family' && familyContext?.members && (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-semibold">Member:</span>
              <select
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-purple-200 text-brand-700 font-semibold"
              >
                <option value="all">All Family Members</option>
                {familyContext.members.map((m) => (
                  <option key={m._id} value={m._id}>{m.fullName || m.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Category:</span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700"
            >
              <option value="All">All Categories</option>
              {['Salary', 'Consulting', 'Investment', 'Rental Income', 'Home Loan', 'Car Loan', 'EMI', 'Food & Dining', 'Shopping', 'Utilities', 'Rent', 'Health & Medical', 'Education', 'Other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Date Pickers */}
        {timeframe === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="flex items-center gap-1.5 text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-brand-600" />
              <span>Start Date:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700"
              />
            </div>
            <div className="flex items-center gap-1.5 text-slate-600">
              <span>End Date:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700"
              />
            </div>
          </div>
        )}
      </div>

      {fetchError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs text-rose-700">
          <span className="flex items-center gap-2 font-semibold"><AlertCircle className="w-4 h-4 shrink-0" /> {fetchError}</span>
          <button onClick={fetchAnalytics} className="px-3 py-1 rounded-lg bg-white border border-rose-200 font-bold">Retry</button>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((k) => <div key={k} className="h-28 rounded-3xl bg-purple-100/60" />)}
        </div>
      )}

      {/* Summary Analytics Cards */}
      <div id="rep-summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Income */}
        <div className="p-5 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Total Income (Credit)
          </span>
          <h2 className="text-2xl font-black text-emerald-600 mt-2">
            {formatCurrency(analytics?.summary?.totalIncome)}
          </h2>
          <p className="text-[11px] text-slate-400 mt-1">
            {analytics?.summary?.incomeCount || 0} deposit credits
          </p>
        </div>

        {/* Total Expense */}
        <div className="p-5 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Total Expenses (Debit)
          </span>
          <h2 className="text-2xl font-black text-rose-600 mt-2">
            {formatCurrency(analytics?.summary?.totalExpense)}
          </h2>
          <p className="text-[11px] text-slate-400 mt-1">
            {analytics?.summary?.expenseCount || 0} debit payouts
          </p>
        </div>

        {/* Net Savings */}
        <div className="p-5 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Net Surplus / Savings
          </span>
          <h2 className="text-2xl font-black text-brand-700 mt-2">
            {formatCurrency(analytics?.summary?.netSavings)}
          </h2>
          <p className="text-[11px] text-slate-400 mt-1">
            Retained funds for period
          </p>
        </div>

        {/* Savings Rate */}
        <div className="p-5 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            Savings Rate %
          </span>
          <h2 className="text-2xl font-black text-brand-600 mt-2">
            {analytics?.summary?.savingsRate || 0}%
          </h2>
          <p className="text-[11px] text-slate-400 mt-1">
            Of total earned income
          </p>
        </div>
      </div>

      {/* Graphical Breakdown Charts */}
      <div id="rep-charts" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Expense Bar Chart */}
        <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900">Expenses by Category</h3>
            <p className="text-xs text-slate-500">Distribution of expenditures</p>
          </div>

          <div className="h-64 w-full">
            {analytics?.expenseCategories && analytics.expenseCategories.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.expenseCategories} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                  <XAxis
                    dataKey={(d) => d.category || d._id}
                    stroke="#94A3B8"
                    fontSize={10}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                  />
                  <YAxis
                    stroke="#94A3B8"
                    fontSize={11}
                    tickFormatter={(val) => `₹${val >= 1000 ? (val / 1000).toFixed(0) + 'k' : val}`}
                  />
                  <Tooltip
                    formatter={(val) => [formatCurrency(val), 'Spent']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '12px',
                      borderColor: '#E9D5FF',
                      fontSize: '11px',
                    }}
                  />
                  <Bar dataKey="total" fill="#7C3AED" radius={[6, 6, 0, 0]}>
                    {analytics.expenseCategories.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                No expense data available for this timeframe.
              </div>
            )}
          </div>
        </div>

        {/* Recurring Financial Commitments Impact */}
        <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Recurring Commitments Burden</h3>
            <p className="text-xs text-slate-500">Monthly normalized liabilities across loan types</p>
          </div>

          <div className="space-y-3 my-auto py-4">
            {(!analytics?.recurringCommitments || (Array.isArray(analytics.recurringCommitments) && analytics.recurringCommitments.length === 0) || analytics.recurringCommitments === 0) ? (
              <div className="text-center text-slate-400 text-xs py-8">
                No active recurring loans or subscriptions configured.
              </div>
            ) : Array.isArray(analytics.recurringCommitments) ? (
              analytics.recurringCommitments.map((item, idx) => (
                <div key={idx} className="p-3 rounded-2xl bg-brand-50/50 border border-brand-100 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-brand-100 text-brand-800 flex items-center justify-center font-bold text-xs">
                      {idx + 1}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-800">{item.title || item.paymentType || item._id}</h4>
                      <p className="text-[10px] text-slate-400">{item.count || 1} active schedule(s)</p>
                    </div>
                  </div>
                  <span className="text-xs font-black text-slate-900">
                    {formatCurrency(item.totalMonthlyEquivalent || item.amount || item.total)}/mo
                  </span>
                </div>
              ))
            ) : (
              <div className="p-4 rounded-2xl bg-brand-50/60 border border-brand-100 flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Total Monthly Commitments</h4>
                  <p className="text-[10px] text-slate-400">Sum of all active recurring obligations</p>
                </div>
                <span className="text-lg font-black text-brand-700">
                  {formatCurrency(analytics.recurringCommitments)}/mo
                </span>
              </div>
            )}
          </div>

          <div className="p-3 rounded-2xl bg-purple-50 border border-purple-200 text-purple-900 text-xs flex items-center justify-between">
            <span className="font-semibold">Healthy Financial Practice:</span>
            <span className="text-[11px] text-brand-700">Maintain EMIs &lt; 40% of monthly income</span>
          </div>
        </div>
      </div>

      {/* Personal Budget & Savings Goal Reports */}
      {scope !== 'family' && analytics && (analytics.budgetReport?.count > 0 || analytics.savingsReport?.count > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {analytics.budgetReport?.count > 0 && (
            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Budget Utilization Report</h3>
                  <p className="text-xs text-slate-500">Current spending vs configured budget limits</p>
                </div>
                <span className="text-xs font-black text-brand-700">
                  {formatCurrency(analytics.budgetReport.totalSpent)} / {formatCurrency(analytics.budgetReport.totalBudget)}
                </span>
              </div>
              <div className="space-y-2.5 max-h-60 overflow-y-auto">
                {(analytics.budgetReport.items || []).map((b) => (
                  <div key={b._id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <div className="flex justify-between font-bold mb-1">
                      <span>{b.category} ({b.period})</span>
                      <span className={b.isOverBudget ? 'text-rose-600' : 'text-slate-800'}>
                        {formatCurrency(b.spent)} / {formatCurrency(b.amount)} ({b.percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div className={`h-full rounded-full ${b.isOverBudget ? 'bg-rose-500' : b.percentage >= 80 ? 'bg-amber-500' : 'bg-brand-600'}`} style={{ width: `${Math.min(100, b.percentage)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analytics.savingsReport?.count > 0 && (
            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Savings Goals Progress Report</h3>
                  <p className="text-xs text-slate-500">{analytics.savingsReport.completedCount} completed out of {analytics.savingsReport.count}</p>
                </div>
                <span className="text-xs font-black text-emerald-600">
                  {formatCurrency(analytics.savingsReport.totalSaved)} / {formatCurrency(analytics.savingsReport.totalTarget)}
                </span>
              </div>
              <div className="space-y-2.5 max-h-60 overflow-y-auto">
                {(analytics.savingsReport.items || []).map((g) => (
                  <div key={g._id} className="p-3 rounded-xl bg-purple-50/40 border border-purple-100 text-xs">
                    <div className="flex justify-between font-bold mb-1">
                      <span>{g.goalName}</span>
                      <span className="text-brand-700">{formatCurrency(g.currentAmount)} / {formatCurrency(g.targetAmount)} ({g.percentage}%)</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-purple-100 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, g.percentage)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Consolidated Family Reports Breakdown (Member-Wise Income, Expenses, Budgets, Monthly & Yearly) */}
      {scope === 'family' && analytics && (
        <div className="space-y-6">
          {/* Member-Wise Income & Expense Reports */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <h3 className="text-base font-bold text-slate-900 mb-1">Member-Wise Income Report</h3>
              <p className="text-xs text-slate-500 mb-4">Total income earned per family member</p>
              <div className="space-y-2.5">
                {(analytics.memberIncomeReport || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No income records in this period.</p>
                ) : (
                  analytics.memberIncomeReport.map((m) => (
                    <div key={String(m.memberId)} className="p-3 rounded-2xl bg-emerald-50/40 border border-emerald-100 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-900">{m.name}</span>
                        <span className="text-[10px] text-slate-500 ml-2">({m.count} credits • {m.percentage}%)</span>
                      </div>
                      <span className="font-black text-emerald-700">{formatCurrency(m.totalIncome)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <h3 className="text-base font-bold text-slate-900 mb-1">Member-Wise Expense Report</h3>
              <p className="text-xs text-slate-500 mb-4">Total expenses spent per family member</p>
              <div className="space-y-2.5">
                {(analytics.memberExpenseReport || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No expense records in this period.</p>
                ) : (
                  analytics.memberExpenseReport.map((m) => (
                    <div key={String(m.memberId)} className="p-3 rounded-2xl bg-rose-50/40 border border-rose-100 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-900">{m.name}</span>
                        <span className="text-[10px] text-slate-500 ml-2">({m.count} debits • {m.percentage}%)</span>
                      </div>
                      <span className="font-black text-rose-700">{formatCurrency(m.totalExpense)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Budget Utilization Report & Recurring Payment Report */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Budget Utilization Report</h3>
                  <p className="text-xs text-slate-500">Overall utilization: {analytics.budgetReport?.utilizationPercentage || 0}%</p>
                </div>
                <span className="text-xs font-black text-brand-700">
                  {formatCurrency(analytics.budgetReport?.totalSpent)} / {formatCurrency(analytics.budgetReport?.totalBudget)}
                </span>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(analytics.budgetReport?.items || []).map((b) => (
                  <div key={b._id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-800">{b.category}</span>
                      <span className="text-[10px] text-slate-500 ml-1.5">• {b.memberName}</span>
                    </div>
                    <span className={`font-bold ${b.isOverBudget ? 'text-rose-600' : 'text-slate-800'}`}>
                      {formatCurrency(b.spent)} / {formatCurrency(b.amount)} ({b.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Recurring Payment Report</h3>
                  <p className="text-xs text-slate-500">{analytics.recurringReport?.count || 0} active commitments</p>
                </div>
                <span className="text-xs font-black text-brand-700">
                  {formatCurrency(analytics.recurringReport?.totalAmount)}
                </span>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {(analytics.recurringReport?.items || []).map((r) => (
                  <div key={r._id} className="p-2.5 rounded-xl bg-purple-50/40 border border-purple-100 text-xs flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-800">{r.title}</span>
                      <span className="text-[10px] text-brand-700 ml-1.5">• {r.memberName} ({r.recurrenceType})</span>
                    </div>
                    <span className="font-bold text-slate-900">{formatCurrency(r.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Monthly & Yearly Family Financial Reports */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <h3 className="text-base font-bold text-slate-900 mb-3">Monthly Family Financial Report</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 uppercase text-[10px]">
                      <th className="py-2">Month</th>
                      <th className="py-2 text-right">Income</th>
                      <th className="py-2 text-right">Expenses</th>
                      <th className="py-2 text-right">Net Savings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {(analytics.monthlyReport || []).map((mr) => (
                      <tr key={mr._id}>
                        <td className="py-2 font-bold text-slate-800">{mr._id}</td>
                        <td className="py-2 text-right text-emerald-600 font-semibold">{formatCurrency(mr.income)}</td>
                        <td className="py-2 text-right text-rose-600 font-semibold">{formatCurrency(mr.expense)}</td>
                        <td className="py-2 text-right text-brand-700 font-bold">{formatCurrency(mr.savings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-brand-100 shadow-purple-sm">
              <h3 className="text-base font-bold text-slate-900 mb-3">Yearly Family Financial Report</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 uppercase text-[10px]">
                      <th className="py-2">Year</th>
                      <th className="py-2 text-right">Income</th>
                      <th className="py-2 text-right">Expenses</th>
                      <th className="py-2 text-right">Net Savings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {(analytics.yearlyReport || []).map((yr) => (
                      <tr key={yr.year}>
                        <td className="py-2 font-bold text-slate-800">{yr.year}</td>
                        <td className="py-2 text-right text-emerald-600 font-semibold">{formatCurrency(yr.income)}</td>
                        <td className="py-2 text-right text-rose-600 font-semibold">{formatCurrency(yr.expense)}</td>
                        <td className="py-2 text-right text-brand-700 font-bold">{formatCurrency(yr.savings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

