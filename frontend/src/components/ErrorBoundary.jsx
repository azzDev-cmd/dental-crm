import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

/**
 * Global React ErrorBoundary so any unexpected runtime error shows a clean
 * Apple Liquid Glass recovery screen with a one-tap Reload button instead of a blank screen.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled application error:', error, info);
  }

  handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false });
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#F3F8F9] p-5 text-slate-900 dark:bg-[#061116] dark:text-slate-100">
        <div className="glass-card w-full max-w-sm rounded-3xl p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 dark:bg-rose-400/20 dark:text-rose-300">
            <AlertCircle className="h-6 w-6" />
          </span>
          <h2 className="mt-3.5 text-base font-bold text-slate-900 dark:text-white">
            Kutilmagan xatolik yuz berdi
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Ilovani qayta yuklash orqali ishlashni davom ettirishingiz mumkin.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/25 transition hover:bg-sky-500 active:scale-[0.98]"
          >
            <RefreshCw className="h-4 w-4" />
            Qayta yuklash
          </button>
        </div>
      </div>
    );
  }
}
