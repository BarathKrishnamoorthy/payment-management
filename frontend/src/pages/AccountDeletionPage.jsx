import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, ArrowLeft, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export const AccountDeletionPage = () => {
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleDelete = async (e) => {
    e.preventDefault();
    setError('');
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setError('Please type DELETE in capital letters to confirm permanent account deletion.');
      return;
    }
    try {
      setLoading(true);
      await api.deleteAccount('DELETE');
      setDone(true);
      logout();
    } catch (err) {
      setError(err.message || 'Account deletion failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7FF] py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-purple-100 shadow-purple-sm p-6 sm:p-10 space-y-6">
        <div className="flex items-center justify-between border-b border-purple-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-600 text-white flex items-center justify-center">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">Account & Data Deletion</h1>
              <p className="text-xs text-slate-500">ERM – Every Rupee Matters</p>
            </div>
          </div>
          <Link
            to={isAuthenticated ? '/profile' : '/login'}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
        </div>

        {done ? (
          <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Your ERM account and personal financial records have been deleted.
            </div>
            <button
              onClick={() => navigate('/login')}
              className="mt-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold"
            >
              Return to Login
            </button>
          </div>
        ) : (
          <>
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                What gets permanently deleted:
              </p>
              <p>
                Your profile, transactions, budgets, recurring schedules, loans, savings goals, accounts,
                notifications, SMS logs, and active device sessions are permanently purged.
              </p>
            </div>

            {isAuthenticated ? (
              <form onSubmit={handleDelete} className="space-y-4">
                {error && (
                  <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {error}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Type <span className="text-rose-600 font-black">DELETE</span> to permanently erase your account
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="DELETE"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {loading ? 'Deleting Account...' : 'Permanently Delete My Account'}
                </button>
              </form>
            ) : (
              <div className="space-y-3 text-sm text-slate-700">
                <p>To delete your account directly, please sign in first or email support from your registered contact:</p>
                <Link
                  to="/login"
                  className="inline-block px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold"
                >
                  Sign In to Delete Account
                </Link>
                <p className="text-xs text-slate-500 pt-2">
                  Support Email: <strong>support@rbnextwave.com</strong>
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
