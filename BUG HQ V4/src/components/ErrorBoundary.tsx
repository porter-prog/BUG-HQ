import { Component, type ErrorInfo, type ReactNode } from "react";

const LS_KEYS = ["sonic-qa-packs", "sonic-qa-dev"];

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-paper p-8">
        <div className="max-w-md rounded-2xl border border-line bg-white/80 p-6 text-center shadow-lg">
          <div className="text-xl font-extrabold">Отчёт не удалось отобразить</div>
          <p className="mt-2 text-sm text-ink-2">Произошла ошибка интерфейса. Файлы проекта не затронуты.</p>
          <p className="mt-2 break-words rounded-lg bg-paper-2 p-2 text-left font-mono text-xs text-ink-2">{String(this.state.error.message)}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-blue px-5 py-2 font-bold text-white hover:bg-blue-deep"
            >
              Перезагрузить
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  LS_KEYS.forEach((k) => localStorage.removeItem(k));
                } catch {
                  /* storage unavailable */
                }
                window.location.reload();
              }}
              className="rounded-xl border border-line bg-white px-5 py-2 font-bold hover:bg-paper-2"
            >
              Сбросить локальные данные
            </button>
          </div>
        </div>
      </div>
    );
  }
}
