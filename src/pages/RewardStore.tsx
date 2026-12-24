import { useState } from 'react';
import { Keyboard, Package, Cloud, BookOpen, Award, Monitor, X, Gift } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canRedeemReward } from '../utils/garudaLogic';
import type { RewardItem } from '../types/domain';

const ICONS = {
  keyboard: Keyboard,
  package: Package,
  cloud: Cloud,
  book: BookOpen,
  award: Award,
  monitor: Monitor,
};

export function RewardStore() {
  const { rewards, user, redeemReward } = useApp();
  const [confirmItem, setConfirmItem] = useState<RewardItem | null>(null);
  const [busy, setBusy] = useState(false);

  const handleConfirmRedeem = async () => {
    if (!confirmItem) return;
    setBusy(true);
    try {
      await redeemReward(confirmItem.itemId);
    } finally {
      setBusy(false);
      setConfirmItem(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gd-text tracking-tight">Reward store</h1>
          <p className="text-sm text-gd-text-muted mt-1">
            Redeem verified contributor points. Every transaction is recorded atomically in your
            ledger.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gd-text-muted">Your balance</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-gd-positive">
            {user.rewardBalance.toLocaleString()} pts
          </p>
        </div>
      </div>

      {rewards.length === 0 ? (
        <div className="p-10 rounded-xl bg-gd-surface border border-gd-border text-center space-y-3">
          <Gift className="w-8 h-8 text-gd-text-subtle mx-auto" />
          <p className="text-base font-medium text-gd-text">No rewards listed yet</p>
          <p className="text-sm text-gd-text-muted max-w-md mx-auto">
            Reward items configured in your Google Sheets Reward_Store catalog will appear here for
            redemption.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {rewards.map((item) => {
            const check = canRedeemReward(item, user.rewardBalance);
            const Icon = ICONS[item.iconKey] || Package;
            return (
              <article
                key={item.itemId}
                className="rounded-xl bg-gd-surface border border-gd-border overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="h-44 w-full object-cover border-b border-gd-border"
                    />
                  ) : (
                    <div className="h-44 w-full bg-gd-bg border-b border-gd-border flex items-center justify-center">
                      <Icon className="w-10 h-10 text-gd-accent-text" />
                    </div>
                  )}

                  <div className="p-5 space-y-2">
                    <p className="text-xs text-gd-text-muted">
                      {item.category} <span aria-hidden="true">·</span>{' '}
                      <span className="font-mono tabular-nums">{item.stock} in stock</span>
                    </p>
                    <h2 className="text-base font-semibold text-gd-text">{item.name}</h2>
                    <p className="text-sm text-gd-text-muted leading-relaxed">{item.description}</p>
                  </div>
                </div>

                <div className="px-5 py-4 border-t border-gd-border flex items-center justify-between gap-3">
                  <span className="font-mono text-sm font-bold tabular-nums text-gd-text">
                    {item.pointCost.toLocaleString()} pts
                  </span>
                  <button
                    type="button"
                    disabled={!check.allowed}
                    onClick={() => setConfirmItem(item)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      check.allowed
                        ? 'bg-gd-accent text-gd-accent-contrast hover:bg-gd-accent-hover'
                        : 'bg-gd-bg border border-gd-border text-gd-text-subtle cursor-not-allowed'
                    }`}
                  >
                    {check.allowed ? 'Redeem' : check.reason}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gd-overlay backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="redeem-confirm-title"
        >
          <div className="w-full max-w-md bg-gd-surface border border-gd-border rounded-xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gd-border">
              <h2 id="redeem-confirm-title" className="text-base font-semibold text-gd-text">
                Confirm reward redemption
              </h2>
              <button
                type="button"
                onClick={() => setConfirmItem(null)}
                aria-label="Close modal"
                className="p-1 text-gd-text-muted hover:text-gd-text"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-sm text-gd-text-secondary">
              <p>
                Redeem <span className="text-gd-text font-medium">{confirmItem.name}</span> for{' '}
                <span className="font-mono text-gd-positive font-semibold">
                  {confirmItem.pointCost.toLocaleString()} pts
                </span>
                ?
              </p>
              <p className="text-xs text-gd-text-muted font-mono tabular-nums">
                Balance after redemption:{' '}
                {(user.rewardBalance - confirmItem.pointCost).toLocaleString()} pts
              </p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gd-border bg-gd-bg/60">
              <button
                type="button"
                onClick={() => setConfirmItem(null)}
                className="px-4 py-2 text-sm text-gd-text-secondary hover:text-gd-text"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmRedeem()}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-gd-positive-solid text-gd-positive-contrast hover:bg-gd-positive-hover disabled:opacity-50 transition-colors"
              >
                {busy ? 'Processing...' : 'Confirm redemption'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
