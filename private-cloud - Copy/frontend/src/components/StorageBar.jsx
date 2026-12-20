export default function StorageBar({ used, max, showLabel = true }) {
  const percent = Math.min(100, (used / max) * 100);
  const usedGB = (used / (1024 * 1024 * 1024)).toFixed(2);
  const maxGB = (max / (1024 * 1024 * 1024)).toFixed(0);

  let barColor = 'bg-blue-500';
  if (percent > 85) barColor = 'bg-red-500';
  else if (percent > 70) barColor = 'bg-amber-500';

  return (
    <div>
      {showLabel && (
        <div className="flex justify-between text-sm mb-1.5">
          <span className="text-[var(--text-secondary)]">
            {usedGB} GB used of {maxGB} GB
          </span>
          <span className="font-medium text-[var(--text-primary)]">{percent.toFixed(1)}%</span>
        </div>
      )}
      <div className="h-2.5 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
        <div
          className={`h-full ${barColor} rounded-full transition-all duration-500`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}