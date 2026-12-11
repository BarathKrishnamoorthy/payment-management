import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft } from 'lucide-react';

export const PrivacyPolicyPage = () => {
  return (
    <div className="min-h-screen bg-[#FAF7FF] py-10 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-purple-100 shadow-purple-sm p-6 sm:p-10 space-y-6">
        <div className="flex items-center justify-between border-b border-purple-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-600 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">Privacy Policy</h1>
              <p className="text-xs text-slate-500">ERM – Every Rupee Matters &bull; Effective December 2026</p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
        </div>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-base font-bold text-slate-900">1. Information We Collect</h2>
          <p>
            ERM – Every Rupee Matters collects only the data necessary to operate personal and family financial management features:
            your mobile number (for OTP authentication), profile name, optional bank/account labels, transactions, recurring bills,
            budgets, savings goals, optional receipt files uploaded by you, and device push notification tokens when permitted.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-base font-bold text-slate-900">2. How We Use Information</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Authenticate your session and isolate your financial ledger from all other users.</li>
            <li>Calculate balances, budgets, savings progress, recurring schedules, and reports accurately.</li>
            <li>Send payment due alerts, budget threshold alerts, and family invitations with your consent.</li>
            <li>Synchronize offline entries cleanly once internet connectivity resumes.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-base font-bold text-slate-900">3. Data Security & Sharing</h2>
          <p>
            All API traffic uses HTTPS encryption. We never sell or share your personal financial data with third-party advertisers.
            Family sharing occurs strictly through explicit invitation acceptance and respects per-member privacy settings.
          </p>
        </section>

        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-base font-bold text-slate-900">4. Account & Data Deletion</h2>
          <p>
            You may delete your account and personal financial records at any time from{' '}
            <strong>Profile &rarr; Delete Account</strong> inside the app, or review deletion steps at{' '}
            <Link to="/delete-account" className="text-brand-700 font-bold underline">
              Account Deletion
            </Link>.
          </p>
        </section>

        <div className="pt-4 border-t border-purple-100 text-xs text-slate-500">
          Support Contact: <strong>support@rbnextwave.com</strong> &bull; RB NextWave
        </div>
      </div>
    </div>
  );
};
