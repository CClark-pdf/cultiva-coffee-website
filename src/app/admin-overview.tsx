'use client';

import { ArrowUpRight, BadgeCheck, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, Coffee, HandCoins, ShoppingBag } from 'lucide-react';
import type { dashboardSummary } from '@/lib/operations';
import { peso } from '@/lib/rules';

export type Summary = Awaited<ReturnType<typeof dashboardSummary>>;
type Go = (page: string, filter?: string) => void;

const dateLabel = (date: string, style: Intl.DateTimeFormatOptions) =>
  new Date(date + 'T12:00:00+08:00').toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', ...style });

const shortPeso = new Intl.NumberFormat('en-PH', {
  style: 'currency', currency: 'PHP', notation: 'compact', maximumFractionDigits: 1,
});

export function AdminOverview({ data, go }: { data: Summary; go: Go }) {
  const today = data.week[data.week.length - 1];
  const max = Math.max(...data.week.map(item => item.amount));
  const total = data.week.reduce((sum, item) => sum + item.amount, 0);
  const tasks = [
    { label: 'Orders to accept', count: data.pending, icon: ShoppingBag, page: 'orders', filter: 'Pending' },
    { label: 'GCash to verify', count: data.transfers, icon: BadgeCheck, page: 'verify' },
    { label: 'Rental requests', count: data.requests, icon: CalendarDays, page: 'bookings', filter: 'Pending' },
    { label: 'Ready for pickup', count: data.ready, icon: Coffee, page: 'orders', filter: 'Ready' },
  ].filter(task => task.count > 0);
  const next = data.next;
  return (
    <div className="owner-overview">
      <div className="owner-stats">
        <button onClick={() => go('reports')}>
          <span><HandCoins size={19} />Café sales today<ArrowUpRight size={16} /></span>
          <strong>{peso(today.amount)}</strong>
          <small>{today.orders} completed {today.orders === 1 ? 'order' : 'orders'}</small>
        </button>
        <button onClick={() => go('orders','Active')}>
          <span><ClipboardList size={19} />Active orders<ArrowUpRight size={16} /></span>
          <strong>{data.active}</strong>
          <small>{data.ready} ready for pickup</small>
        </button>
        <button onClick={() => go('bookings','Upcoming')}>
          <span><CalendarDays size={19} />Upcoming events<ArrowUpRight size={16} /></span>
          <strong>{data.events}</strong>
          <small>{next ? 'Next · ' + dateLabel(next.eventDate, {month:'short',day:'numeric'}) + ' at ' + next.eventTime : 'No confirmed events'}</small>
        </button>
      </div>
      <div className="owner-panels">
        <section className="owner-queue">
          <h2>Needs attention</h2>
          {tasks.length ? tasks.map(({label,count,icon:Icon,page,filter}) => (
            <button key={label} onClick={() => go(page,filter)}>
              <Icon size={17} aria-hidden="true" />{label}<b>{count}</b><ChevronRight size={15} aria-hidden="true" />
            </button>
          )) : <p className="caught-up"><CheckCircle2 size={21} />You’re all caught up.</p>}
        </section>
        <section className="owner-week">
          <div><h2>Café sales</h2><button className="under-link" onClick={() => go('reports')}>View reports <ArrowUpRight size={14}/></button></div>
          <p>{peso(total)} · Last 7 days</p>
          {max ? <div className="owner-bars">
            {data.week.map(day => (
              <div key={day.date} className={day === today ? 'is-today' : ''}>
                <div><span style={{height: day.amount ? Math.max(3, day.amount / max * 100) + '%' : '0%'}} /></div>
                <small>{dateLabel(day.date, {weekday:'short'})}</small>
                <b title={peso(day.amount)} aria-label={peso(day.amount)}>
                  {peso(day.amount).length > 6 && day.amount >= 100000 ? shortPeso.format(day.amount / 100) : peso(day.amount)}
                </b>
              </div>
            ))}
          </div> : <p className="caught-up">No completed café orders in the last 7 days.</p>}
        </section>
      </div>
    </div>
  );
}
