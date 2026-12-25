import { AnalyticsResponse } from '../../api/types';

export function ParentAnalyticsCard(props: { analytics: AnalyticsResponse | null }) {
  const { analytics } = props;
  if (!analytics) {
    return (
      <div className="rounded-3xl bg-white p-6 shadow-sm text-sm text-slate-500">
        Analitik verileri yükleniyor...
      </div>
    );
  }

  const { summary, categoryStats, developmentCurve } = analytics;
  const setupOk = summary.avgCallSetupMs === null || summary.avgCallSetupMs < 2000;

  return (
    <div data-testid="parent-analytics-card" className="rounded-3xl bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          📊 14 Günlük Gelişim Eğrisi & TÜBİTAK Performans Özeti
        </h2>
        <span
          className={`rounded-full px-3 py-1 text-xs font-extrabold ${
            setupOk ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
          }`}
        >
          WebRTC Kurulum Ort: {summary.avgCallSetupMs !== null ? `${summary.avgCallSetupMs} ms` : 'Veri Yok'} (Hedef {'<'} 2000 ms)
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">Tamamlanan Görev</div>
          <div data-testid="analytics-total-tasks" className="mt-1 text-2xl font-extrabold text-slate-900">
            {summary.totalTasksLast14Days}
          </div>
        </div>
        <div className="rounded-2xl bg-teal-50 p-3">
          <div className="text-xs font-semibold text-teal-700">Doğruluk Oranı</div>
          <div data-testid="analytics-accuracy" className="mt-1 text-2xl font-extrabold text-teal-900">
            %{summary.accuracyRate}
          </div>
        </div>
        <div className="rounded-2xl bg-indigo-50 p-3">
          <div className="text-xs font-semibold text-indigo-700">Ort. Tepki Süresi</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-900">
            {summary.avgReactionTimeMs} ms
          </div>
        </div>
        <div className="rounded-2xl bg-amber-50 p-3">
          <div className="text-xs font-semibold text-amber-800">Güncel Zorluk</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-950">
            Seviye {analytics.child.currentDifficultyLevel} / 5
          </div>
        </div>
      </div>

      {Object.keys(categoryStats).length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(categoryStats).map(([cat, stat]) => (
            <div key={cat} className="rounded-2xl border border-slate-200 p-3 text-xs">
              <div className="font-extrabold text-slate-800">{cat}</div>
              <div className="mt-1 text-slate-600">
                Başarı: <strong>%{stat.accuracyRate}</strong> ({stat.correct}/{stat.total})
              </div>
              <div className="text-slate-500">Tepki: {stat.avgReactionTimeMs} ms</div>
            </div>
          ))}
        </div>
      )}

      <div>
        <h3 className="text-sm font-bold text-slate-700 mb-2">Günlük Doğruluk ve Zorluk İlerlemesi</h3>
        {developmentCurve.length === 0 ? (
          <p className="text-xs text-slate-500">Henüz oyun oturumu kaydı bulunmuyor.</p>
        ) : (
          <div className="flex items-end gap-3 h-32 rounded-2xl bg-slate-50 p-4 border border-slate-100">
            {developmentCurve.map((point) => (
              <div key={point.date} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[11px] font-bold text-teal-800">%{point.accuracyRate}</span>
                <div
                  style={{ height: `${Math.max(14, Math.round(point.accuracyRate * 0.75))}px` }}
                  className="w-full max-w-[44px] rounded-t-xl bg-teal-600 transition-all"
                  title={`${point.date}: Ort. Seviye ${point.avgDifficultyLevel}`}
                />
                <span className="text-[10px] text-slate-500">{point.date.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
