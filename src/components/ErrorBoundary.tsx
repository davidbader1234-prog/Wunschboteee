import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F7F6F3] dark:bg-[#0B0F17]">
          <div className="max-w-md w-full liquid-glass rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Etwas ist schiefgelaufen
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 break-words">
              {this.state.message || 'Ein unerwarteter Fehler ist aufgetreten.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 rounded-xl bg-rose-800 text-white text-sm font-medium hover:bg-rose-900 transition-colors"
            >
              Seite neu laden
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
