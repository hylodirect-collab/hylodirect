'use client';

import React, { Component, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, Store } from 'lucide-react';

interface AdminSectionErrorBoundaryProps {
  sectionName: string;
  onResetDefaults?: () => void;
  resetDefaultsLabel?: string;
  onOpenFallbackTab?: () => void;
  fallbackTabLabel?: string;
  children: ReactNode;
}

interface AdminSectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  retryKey: number;
}

export class AdminSectionErrorBoundary extends Component<
  AdminSectionErrorBoundaryProps,
  AdminSectionErrorBoundaryState
> {
  state: AdminSectionErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    retryKey: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<AdminSectionErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[AdminSectionErrorBoundary]', {
      section: this.props.sectionName,
      message: error?.message,
      componentStack: info?.componentStack?.split('\n').slice(0, 4).join(' | '),
    });
  }

  handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryKey: prev.retryKey + 1,
    }));
  };

  handleResetDefaults = () => {
    this.props.onResetDefaults?.();
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      retryKey: prev.retryKey + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-900 p-5 shadow-2xs sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-slate-50 sm:text-base">
                {this.props.sectionName} hit a temporary display issue
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Your Admin navigation and live storefront data are safe. Retry loading or reset the local editor view to defaults.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                {this.props.onResetDefaults && (
                  <button
                    type="button"
                    onClick={this.handleResetDefaults}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3.5 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{this.props.resetDefaultsLabel || 'Reset to Default Config'}</span>
                  </button>
                )}
                {this.props.onOpenFallbackTab && (
                  <button
                    type="button"
                    onClick={() => {
                      this.props.onOpenFallbackTab?.();
                      this.handleRetry();
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Store className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{this.props.fallbackTabLabel || 'Open Store Card'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.retryKey}>{this.props.children}</React.Fragment>;
  }
}
