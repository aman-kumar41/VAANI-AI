import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Lock,
  Mail,
  User,
  Sparkles,
  AlertCircle,
  Check,
  Loader2,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import { loginUser, registerUser } from '../services/api';
import '../styles/Pages.css';

export default function AuthView({ onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    // Basic client validation
    if (!email.trim() || !password) {
      setError('Please provide both email and password.');
      return;
    }

    if (mode === 'register' && (!name.trim() || name.trim().length < 2)) {
      setError('Please provide your full name (at least 2 characters).');
      return;
    }

    if (mode === 'register' && password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setIsLoading(true);

    try {
      if (mode === 'login') {
        const res = await loginUser({ email: email.trim(), password });
        if (res && res.success && res.data?.user) {
          setSuccessMsg('Authentication successful! Loading your dashboard...');
          setTimeout(() => {
            onAuthSuccess(res.data.user);
          }, 400);
        } else {
          setError(res?.error?.message || 'Invalid email or password.');
        }
      } else {
        const res = await registerUser({ name: name.trim(), email: email.trim(), password });
        if (res && res.success && res.data?.user) {
          setSuccessMsg('Account created successfully! Loading your dashboard...');
          setTimeout(() => {
            onAuthSuccess(res.data.user);
          }, 400);
        } else {
          setError(res?.error?.message || 'Registration failed.');
        }
      }
    } catch (err) {
      setError(err.message || 'Network error occurred during authentication.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUseDemoAccount = () => {
    if (!import.meta.env.DEV) return;
    setMode('login');
    setEmail('demo@vaani.ai');
    setPassword('Demo@1234');
    setError(null);
  };

  return (
    <div className="auth-page-container">
      <motion.div
        className="auth-card-wrap"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      >
        {/* Brand Header */}
        <div className="auth-brand-header">
          <div className="auth-brand-badge">
            <div className="auth-brand-dot" />
            <Sparkles size={13} color="#C4B5FD" />
            <span>Vaani AI • Secure Enterprise Voice</span>
          </div>

          <h1 className="auth-main-title">
            {mode === 'login' ? 'Sign in to Vaani AI' : 'Create your account'}
          </h1>
          <p className="auth-subtitle">
            {mode === 'login'
              ? 'Access your private voice conversations, multilingual archives, and neural assistant.'
              : 'Start conversing with India’s leading Indic voice intelligence platform.'}
          </p>
        </div>

        {/* Mode Switch Tabs */}
        <div className="auth-tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => { setMode('login'); setError(null); }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => { setMode('register'); setError(null); }}
          >
            Create Account
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="auth-form">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                className="ai-error-banner"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                <div className="ai-error-header">
                  <AlertCircle size={15} color="#EF4444" />
                  <span style={{ color: '#FCA5A5', fontSize: '12px' }}>{error}</span>
                </div>
              </motion.div>
            )}

            {successMsg && (
              <motion.div
                className="submission-receipt"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Check size={14} color="#10B981" />
                  <span className="receipt-title">{successMsg}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {mode === 'register' && (
            <div className="auth-field-group">
              <label className="auth-label">Full Name</label>
              <div className="auth-input-wrapper">
                <User size={16} className="auth-input-icon" />
                <input
                  type="text"
                  className="auth-input"
                  placeholder="e.g. Priya Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </div>
            </div>
          )}

          <div className="auth-field-group">
            <label className="auth-label">Email Address</label>
            <div className="auth-input-wrapper">
              <Mail size={16} className="auth-input-icon" />
              <input
                type="email"
                className="auth-input"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div className="auth-field-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="auth-label">Password</label>
              {mode === 'register' && (
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Min. 8 characters</span>
              )}
            </div>
            <div className="auth-input-wrapper">
              <Lock size={16} className="auth-input-icon" />
              <input
                type="password"
                className="auth-input"
                placeholder={mode === 'register' ? '••••••••' : 'Enter password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn-auth-submit"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 size={16} className="spin-icon" />
                <span>{mode === 'login' ? 'Authenticating...' : 'Creating Account...'}</span>
              </>
            ) : (
              <>
                <span>{mode === 'login' ? 'Sign In to Dashboard' : 'Complete Registration'}</span>
                <ArrowRight size={15} />
              </>
            )}
          </button>

          {/* Quick Demo Login Option (Local Development Only - Completely Removed in Production) */}
          {import.meta.env.DEV && (
            <>
              <div className="auth-demo-divider">
                <span>OR QUICK START</span>
              </div>

              <button
                type="button"
                className="btn-demo-fill"
                onClick={handleUseDemoAccount}
              >
                <ShieldCheck size={15} color="#8B5CF6" />
                <span>Use Pre-configured Demo Account (demo@vaani.ai)</span>
              </button>
            </>
          )}
        </form>
      </motion.div>
    </div>
  );
}
