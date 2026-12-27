import { useState, type ComponentType } from 'react';
import { BookOpen, Landmark, LayoutDashboard, ReceiptText, Users } from 'lucide-react';
import { cx } from '@foodcourt/ui';
import { RangePicker } from '../components/RangePicker';
import { compareLabel, presetRange, rangeLabel, type Range } from '../lib/range';
import { useReport } from '../lib/useReport';
import { useBooks } from '../books/useBooks';
import { RevenueExpenses } from '../books/RevenueExpenses';
import { Founders } from '../books/Founders';
import type { PageProps } from '../types';
import { Overview } from './Overview';
import { Payouts } from './Payouts';
import { Transactions } from './Transactions';

type Tab = PageProps['go'] extends (t: infer T) => void ? T : never;

const TABS: Array<{ key: Tab; label: string; icon: typeof LayoutDashboard; component: ComponentType<PageProps> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard, component: Overview },
  { key: 'transactions', label: 'Payments', icon: ReceiptText, component: Transactions },
  { key: 'payouts', label: 'Payouts to shops', icon: Landmark, component: Payouts },
  { key: 'books', label: 'Revenue & expenses', icon: BookOpen, component: RevenueExpenses },
  { key: 'founders', label: 'Founders', icon: Users, component: Founders },
];

/** The court's own money: commission income, what every shop is owed, payouts and the payment ledger. */
export function CourtFinance({ founders = true, canAct = true }: { /** Shows the founders' own books. */ founders?: boolean; canAct?: boolean }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [range, setRange] = useState<Range>(() => presetRange('today'));
  const report = useReport(range);
  // Both tabs read the founders' ledger, which the rules open to founders only.
  const tabs = founders ? TABS : TABS.filter((t) => t.key !== 'books' && t.key !== 'founders');
  const books = useBooks(tab === 'books' || tab === 'founders');
  const Page = TABS.find((t) => t.key === tab)!.component;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3" data-print="hide">
        <div role="tablist" aria-label="Finance" className="no-scrollbar scroll-fade flex max-w-full gap-1 overflow-x-auto pr-6 md:pr-0 md:[mask-image:none]">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cx(
                'pressable inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium transition-colors duration-150',
                tab === key ? 'bg-accent-tint text-accent-ink ring-1 ring-inset ring-accent-line' : 'text-ink-2 hover:bg-surface-2'
              )}
            >
              <Icon className="h-4 w-4" strokeWidth={2} />
              {label}
            </button>
          ))}
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>
      <p className="mt-3 text-sm text-ink-3">
        {rangeLabel(range)} · all shops · compared {compareLabel(range).replace(/^vs /, 'with ')}
      </p>
      <div key={tab} className="enter-up mt-5">
        <Page range={range} report={report} books={books} canAct={canAct} go={setTab} />
      </div>
    </>
  );
}
