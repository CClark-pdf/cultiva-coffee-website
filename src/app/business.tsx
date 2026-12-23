'use client';
import { useEffect, useState } from 'react';
import { defaults, permissions, offsetDay, type Content, type Offer, type Choice } from '@/lib/shop';
import { todayManila, peso } from '@/lib/rules';
import type { reports, ledger } from '@/lib/operations';
import {
  ArrowRight, LayoutGrid, BadgeCheck, Bell, Boxes, CalendarClock, CalendarDays, ChartColumn, ChartPie,
  ChevronDown, ClipboardCheck, ClipboardList, Clock3, ContactRound, CookingPot,
  FilePenLine, FolderKanban, History, Images, LayoutDashboard, LogOut, Megaphone,
  Menu, Monitor, Moon, PackageCheck, QrCode, ReceiptText, Search, Settings,
  Settings2, ShieldCheck, SlidersHorizontal, Star, Store, Sun, Tags, Timer,
  UserRoundCog, UsersRound, UtensilsCrossed, Wallet, type LucideIcon,
} from 'lucide-react';

type Item = { name: string; id: string; available: boolean; options: Choice[] };
type Toast = (s: string) => void;
type Config = { live: Content; draft: Content | null; previous: Content | null; offers: Offer[]; access: string[] };
export async function request<T = unknown>(path: string, body?: unknown): Promise<T> {
  const r = await fetch('/api/' + path, {
    cache: 'no-store',
    ...(body !== undefined
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Please try again.');
  return d;
}
function useLoad<T>(path: string) {
  const [data, setData] = useState<T>(),
    [error, setError] = useState(''),
    [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    setData(undefined);
    request<T>(path)
      .then((r) => {
        if (active) setData(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [path, version]);
  const reload = () => refresh((n) => n + 1);
  return {
    data,
    reload,
    wait: error ? (
      <p role="alert" className="notice error">
        {error} <button onClick={reload}>Retry</button>
      </p>
    ) : (
      <div className="shimmer" aria-label="Loading" />
    ),
  };
}
const pageTitles = {
  overview: 'Overview',
  pos: 'Point of sale',
  orders: 'Orders',
  prep: 'Preparation board',
  verify: 'Verify payments',
  bookings: 'Reservations',
  inventory: 'Reusable items',
  stock: 'Item availability',
  menu: 'Menu & packages',
  variants: 'Product options',
  calendar: 'Availability calendar',
  pickup: 'Pickup hours',
  orderSettings: 'Order settings',
  users: 'User access',
  customers: 'Customers',
  reports: 'Business reports',
  expenses: 'Expenses',
  closing: 'Daily closing',
  shift: 'My shift',
  cms: 'Website content',
  photos: 'Website photos',
  offers: 'Promotions',
  payments: 'Payment settings',
  workspace: 'Workspace settings',
  access: 'Staff permissions',
  logs: 'Activity & health',
  profile: 'Account & security',
  updates: 'Updates',
  feedback: 'Reviews',
};
export const titles: Record<string, string> = { ...pageTitles, tools: 'More tools' };
type PageKey = keyof typeof pageTitles;
const pageIcons: Record<PageKey, LucideIcon> = {
  overview: LayoutDashboard,
  reports: ChartColumn,
  updates: Bell,
  pos: Monitor,
  orders: ClipboardList,
  prep: CookingPot,
  verify: BadgeCheck,
  bookings: CalendarClock,
  stock: PackageCheck,
  inventory: Boxes,
  menu: UtensilsCrossed,
  variants: SlidersHorizontal,
  calendar: CalendarDays,
  pickup: Clock3,
  orderSettings: Settings,
  customers: UsersRound,
  users: UserRoundCog,
  shift: Timer,
  expenses: ReceiptText,
  closing: ClipboardCheck,
  payments: QrCode,
  cms: FilePenLine,
  photos: Images,
  offers: Tags,
  feedback: Star,
  workspace: Settings2,
  access: ShieldCheck,
  logs: History,
  profile: ContactRound,
};
const groupIcons = {
  Overview: ChartPie,
  Operations: Store,
  Management: FolderKanban,
  Finance: Wallet,
  Marketing: Megaphone,
  Administration: Settings,
};
type Group = keyof typeof groupIcons;
const groups: Record<Group, PageKey[]> = {
  Overview: ['overview', 'reports', 'updates'],
  Operations: ['pos', 'orders', 'prep', 'verify', 'bookings', 'stock', 'inventory'],
  Management: ['menu', 'variants', 'calendar', 'pickup', 'orderSettings', 'customers', 'users'],
  Finance: ['shift', 'expenses', 'closing', 'payments'],
  Marketing: ['cms', 'photos', 'offers', 'feedback'],
  Administration: ['workspace', 'access', 'logs', 'profile'],
};
const caps: Record<string, string> = {
  pos: 'POS',
  orders: 'Orders',
  prep: 'Orders',
  verify: 'Payments',
  bookings: 'Reservations',
  stock: 'Availability',
  inventory: 'Equipment',
  closing: 'Closing',
};
export function isWebsiteEditor(tab: string) {
  return tab === 'cms' || tab === 'photos';
}

const primary: PageKey[] = ['overview', 'pos', 'orders', 'bookings', 'menu', 'reports'];
const shortLabels: Partial<Record<PageKey, string>> = {
  overview: 'Dashboard', menu: 'Menu', reports: 'Reports',
};
export const adminTitle = (key: string) => shortLabels[key as PageKey] || titles[key];

const keywords: Partial<Record<PageKey, string>> = {
  orderSettings: 'guest checkout otp sms payment limits',
  pos: 'pos new sale checkout', verify: 'gcash transfers', payments: 'gcash qr code',
  bookings: 'rental requests events', inventory: 'inventory equipment', stock: 'stock sold out',
  reports: 'analytics sales trends', updates: 'notifications', prep: 'kitchen',
  offers: 'discounts vouchers', cms: 'homepage', photos: 'homepage images',
};

export function MoreTools({ websiteEditing, go }: { websiteEditing: boolean; go: (key: string) => void }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = (Object.keys(groups) as Group[]).map(group => ({
    group,
    links: groups[group].filter(key => {
      if (isWebsiteEditor(key) && !websiteEditing) return false;
      if (!term) return !primary.includes(key) && key !== 'updates';
      return [group, titles[key], adminTitle(key), keywords[key] || ''].some(label => label.toLowerCase().includes(term));
    }),
  })).filter(section => section.links.length);
  return (
    <div className="owner-tools">
      <label className="search">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Find a page" placeholder="Find a page" value={query}
          onChange={e => setQuery(e.target.value)} />
      </label>
      {!matches.length && <p role="status">No matching tools. Try another name.</p>}
      <div className="tools-grid">
        {matches.map(({group,links}) => (
          <section key={group}>
            <h2>{group}</h2>
            {links.map(key => {
              const Icon = pageIcons[key];
              return <button key={key} onClick={() => go(key)}>
                <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                {key === 'menu' ? titles.menu : adminTitle(key)}
                <ArrowRight size={14} aria-hidden="true" />
              </button>;
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

export function WorkspaceSettings({
  enabled, refresh, notify,
}: {
  enabled: boolean;
  refresh: () => void;
  notify: Toast;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change() {
    if (enabled && !confirm('Hide both website editors for all Admin accounts? Published pages and saved drafts will stay in place.')) return;
    setBusy(true);
    setError('');
    try {
      await request('shop/website-editing', { enabled: !enabled });
      refresh();
      notify(enabled ? 'Website editors hidden.' : 'Website editors available under Marketing.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="record stack" aria-labelledby="editor-setting">
      <h3 id="editor-setting">Website editing</h3>
      <p role="status">
        {enabled
          ? 'Website content and Website photos are visible under Marketing. Publish your changes before hiding them.'
          : 'Website content and Website photos are hidden. Show them again whenever the owner needs to make changes.'}
      </p>
      <p className="muted">
        This setting applies to all Admin accounts. Published content, photos and saved drafts are kept.
        Promotions and Reviews stay available.
      </p>
      {error && <p role="alert" className="notice error">{error}</p>}
      <button className="btn primary" disabled={busy} onClick={change}>
        {busy ? 'Saving…' : enabled ? 'Hide website editors' : 'Show website editors'}
      </button>
    </section>
  );
}

export function Navigation({
  admin,
  websiteEditing,
  access,
  tab,
  go,
  logout,
  unread,
}: {
  admin: boolean;
  websiteEditing: boolean;
  access: string[];
  tab: string;
  go: (k: string) => void;
  logout: () => void;
  unread: number;
}) {
  const [q, search] = useState(''),
    [hidden, hide] = useState(false),
    [dark, toggle] = useState(false);
  useEffect(() => {
    hide(innerWidth <= 760);
    toggle(localStorage.getItem('cultiva-night') === 'yes');
  }, []);
  useEffect(() => {
    document.body.classList.toggle('night', dark);
    return () => document.body.classList.remove('night');
  }, [dark]);
  function openPage(key: string) {
    go(key);
    if (innerWidth <= 760) hide(true);
  }
  return (
    <aside className={'sidebar shop-nav ' + (admin ? 'owner-nav ' : '') + (hidden ? 'compact-nav' : '')}>
      <div className="nav-tools">
        <button aria-label="Toggle navigation" aria-expanded={!hidden} onClick={() => hide(!hidden)}>
          <Menu size={19} />
        </button>
        <button
          aria-label="Toggle dark mode"
          onClick={() => {
            toggle(!dark);
            localStorage.setItem('cultiva-night', dark ? 'no' : 'yes');
          }}
        >
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
      {!hidden && admin && (
        <nav aria-label="Admin pages">
          {primary.map(key => {
            const Icon = pageIcons[key];
            return (
              <button key={key} aria-current={tab === key ? 'page' : undefined}
                className={tab === key ? 'selected' : ''} onClick={() => openPage(key)}>
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                {adminTitle(key)}
              </button>
            );
          })}
          <button className={!primary.some(key => key === tab) && tab !== 'updates' ? 'selected' : ''}
            aria-current={tab === 'tools' ? 'page' : undefined} onClick={() => openPage('tools')}>
            <LayoutGrid size={18} aria-hidden="true" />More tools
          </button>
        </nav>
      )}
      {!hidden && !admin && (
        <>
          <label className="search">
            <Search size={15} />
            <input
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="Find a page"
              aria-label="Find a page"
            />
          </label>
          {(Object.keys(groups) as Group[]).map((group) => {
            const GroupIcon = groupIcons[group];
            const keys = groups[group];
            const links = keys.filter(
              (k) =>
                (!isWebsiteEditor(k) || websiteEditing) &&
                (admin ||
                  ['overview', 'updates', 'profile', 'shift'].includes(k) ||
                  (access.includes(caps[k]) && (k !== 'verify' || access.includes('Orders')))) &&
                titles[k].toLowerCase().includes(q.toLowerCase()),
            );
            return links.length ? (
              <details key={group} open={!!q || links.some((key) => key === tab) || group === 'Operations' || group === 'Overview'}>
                <summary>
                  <GroupIcon size={15} strokeWidth={1.8} aria-hidden="true" />
                  {group}
                  <ChevronDown className="nav-chevron" size={14} aria-hidden="true" />
                </summary>
                {links.map((k) => {
                  const Icon = pageIcons[k];
                  return (
                    <button
                      aria-current={k === tab ? 'page' : undefined}
                      key={k}
                      className={k === tab ? 'selected' : ''}
                      onClick={() => {
                        search('');
                        go(k);
                        if (innerWidth <= 760) hide(true);
                      }}
                    >
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      <span>{titles[k]}</span>
                      {k === 'updates' && unread > 0 && <span className="nav-count" aria-label={unread + ' unread'}>{unread}</span>}
                    </button>
                  );
                })}
              </details>
            ) : null;
          })}
        </>
      )}
      {!hidden && <button onClick={logout}>
        <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
        Sign out
      </button>}
    </aside>
  );
}
const sections: Record<string, (keyof Content)[]> = {
  'Brand & homepage': [
    'brand',
    'tagline',
    'announcement',
    'headline',
    'accent',
    'description',
    'promoBanner',
    'featuredTitle',
    'footer',
  ],
  'Cart & story': ['cartTitle', 'cartText', 'storyTitle', 'story', 'storyMore', 'faq', 'policy'],
  'Contact & location': ['address', 'hours', 'phone', 'email', 'maps', 'facebook', 'instagram'],
  'Business rules': ['paymentInfo', 'prepMinutes', 'extraRate', 'earnEvery'],
};
const labels: Record<string, string> = {
  faq: 'FAQs · one question | answer per line',
  maps: 'Google Maps link',
  policy: 'Reservation agreement',
  extraRate: 'Price per extra hour (₱, 0 turns off)',
  earnEvery: 'Pesos spent per point (0 turns off earning)',
  prepMinutes: 'Estimated preparation time (minutes)',
  hours: 'Public opening hours · pickup slots are separate',
  paymentInfo: 'Payment instructions',
  accent: 'Last line of headline',
  promoBanner: 'Promotional banner',
};
function Editor({ config, notify, reload }: { config: Config; notify: Toast; reload: () => void }) {
  const [values, set] = useState(config.draft || config.live),
    [dirty, edit] = useState(false),
    [preview, show] = useState(false),
    [busy, save] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const guard = (e: MouseEvent) => {
      if (
        (e.target as Element).closest('.shop-nav details button, .shop-nav nav button, .shop-nav > button, .owner-bell, .back-tools') &&
        !confirm('Discard your unsaved website changes?')
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
  }, [dirty]);
  async function submit(action: string) {
    if (action === 'publish' && !confirm('Publish these changes to the customer website?')) return;
    save(true);
    try {
      await request('shop/' + action, values);
      edit(false);
      notify(action === 'draft' ? 'Draft saved privately.' : 'Website published.');
      reload();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      save(false);
    }
  }
  return (
    <div className="stack">
      <div className="notice">
        {dirty ? 'Unsaved changes' : config.draft ? 'Editing a saved draft' : 'Editing the published version'} · Changes
        go live only when you publish.
      </div>
      <div className="actions">
        <button className="btn outline small" disabled={busy} onClick={() => submit('draft')}>
          Save draft
        </button>
        <button className="btn outline small" onClick={() => show(!preview)}>
          {preview ? 'Back to editing' : 'Preview'}
        </button>
        <button className="btn primary small" disabled={busy} onClick={() => submit('publish')}>
          Publish changes
        </button>
        {config.previous && (
          <button
            className="under-link"
            onClick={() => {
              if (confirm('Load the previous version into the editor?')) {
                set(config.previous!);
                edit(true);
              }
            }}
          >
            Restore previous version
          </button>
        )}
      </div>
      {preview ? (
        <article className="record copy-preview">
          <small>
            {values.brand} · {values.tagline}
          </small>
          <p>{values.announcement}</p>
          <h2>
            {values.headline}
            <br />
            <em>{values.accent}</em>
          </h2>
          <p>{values.description}</p>
          <b>{values.promoBanner}</b>
          <h3>{values.featuredTitle}</h3>
          <h3>{values.cartTitle}</h3>
          <p>{values.cartText}</p>
          <h3>{values.storyTitle}</h3>
          <p>{values.story}</p>
          <p>{values.storyMore}</p>
          <p>
            {values.address} · {values.hours} · {values.phone} · {values.email}
          </p>
          <p>{values.faq}</p>
          <p>{values.policy}</p>
          <p>{values.paymentInfo}</p>
          <p>{values.footer}</p>
        </article>
      ) : (
        Object.entries(sections).map(([section, keys], i) => (
          <details className="record" key={section} open={i === 0}>
            <summary>{section}</summary>
            <div className="form-grid">
              {keys.map((k) => {
                const numeric = typeof defaults[k] === 'number',
                  factor = k === 'extraRate' ? 100 : 1;
                return (
                  <label className="field" key={k}>
                    {labels[k] ||
                      k.replace(/[A-Z]/g, (x) => ' ' + x.toLowerCase()).replace(/^./, (x) => x.toUpperCase())}
                    {numeric ? (
                      <input
                        type="number"
                        min="0"
                        step={1 / factor}
                        value={Number(values[k]) / factor}
                        onChange={(e) => {
                          set({ ...values, [k]: Math.round(Number(e.target.value) * factor) });
                          edit(true);
                        }}
                      />
                    ) : (
                      <textarea
                        rows={['faq', 'story', 'policy'].includes(k) ? 4 : 2}
                        maxLength={2400}
                        value={values[k]}
                        onChange={(e) => {
                          set({ ...values, [k]: e.target.value });
                          edit(true);
                        }}
                      />
                    )}
                  </label>
                );
              })}
            </div>
          </details>
        ))
      )}
    </div>
  );
}
export function AdminTools({
  tab,
  products,
  notify,
  refresh,
}: {
  tab: string;
  products: Item[];
  notify: Toast;
  refresh: () => void;
}) {
  const { data, reload, wait } = useLoad<Config>('shop/cms');
  const [id, select] = useState(''),
    [list, change] = useState<Choice[]>([]),
    [busy, setBusy] = useState(false);
  async function save(path: string, body: unknown) {
    setBusy(true);
    try {
      await request('shop/' + path, body);
      notify('Changes saved.');
      refresh();
      reload();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!data) return wait;
  if (tab === 'cms')
    return (
      <Editor
        config={data}
        notify={notify}
        reload={() => {
          refresh();
          reload();
        }}
      />
    );
  if (tab === 'access')
    return (
      <form
        className="record stack"
        onSubmit={(e) => {
          e.preventDefault();
          const a = new FormData(e.currentTarget).getAll('cap');
          if (a.includes('Payments') && !a.includes('Orders'))
            return notify('Enable Orders to let Staff verify payments.');
          save('access', a);
        }}
      >
        <h3>Staff access across the shop</h3>
        <p>Admins retain all controls. Changes apply to all staff accounts.</p>
        {permissions.map((x) => (
          <label className="checkbox" key={x}>
            <input type="checkbox" name="cap" value={x} defaultChecked={data.access.includes(x)} />
            {x}
          </label>
        ))}
        <button className="btn primary" disabled={busy}>
          Save permissions
        </button>
      </form>
    );
  if (tab === 'variants')
    return (
      <div className="record stack">
        <label className="field">
          Menu item
          <select
            value={id}
            onChange={(e) => {
              select(e.target.value);
              change(products.find((x) => x.id === e.target.value)?.options || []);
            }}
          >
            <option value="">Choose an item</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {id && (
          <>
            <p>
              Offer one selection per group. Use groups like Size, Milk, Ice, Sugar or Extra shot. Prices are added to
              the base price.
            </p>
            {list.map((o, i) => (
              <div className="actions" key={i}>
                {(['group', 'label', 'price'] as const).map((k) => (
                  <label className="field" key={k}>
                    {k === 'price' ? 'Extra ₱' : k}
                    <input
                      type={k === 'price' ? 'number' : 'text'}
                      min="0"
                      step=".01"
                      value={k === 'price' ? o.price / 100 : o[k]}
                      onChange={(e) =>
                        change(
                          list.map((row, j) =>
                            j === i
                              ? { ...row, [k]: k === 'price' ? Math.round(+e.target.value * 100) : e.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
                <button className="under-link" onClick={() => change(list.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            ))}
            <div className="actions">
              <button
                className="btn outline small"
                onClick={() => change([...list, { group: 'Size', label: '', price: 0 }])}
              >
                Add choice
              </button>
              <button
                className="btn primary small"
                disabled={busy}
                onClick={() => save('options', { id, options: list })}
              >
                Save options
              </button>
            </div>
          </>
        )}
      </div>
    );
  return (
    <div className="stack">
      <form
        className="record stack"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save('offers', [
            ...data.offers,
            {
              code: f.get('code'),
              percent: Number(f.get('percent')),
              end: f.get('end'),
              minimum: Math.round(Number(f.get('minimum')) * 100),
              requires: f.getAll('requires'),
            },
          ]);
        }}
      >
        <h3>Create a voucher</h3>
        <div className="form-grid">
          <label className="field">
            Code
            <input name="code" required minLength={2} />
          </label>
          <label className="field">
            Discount (%)
            <input name="percent" type="number" min={1} max={99} required />
          </label>
          <label className="field">
            Valid through
            <input type="date" min={todayManila()} name="end" required />
          </label>
          <label className="field">
            Minimum order (₱)
            <input name="minimum" type="number" min="0" step=".01" defaultValue="0" />
          </label>
        </div>
        <details>
          <summary>Require a bundle of products (optional)</summary>
          {products.map((p) => (
            <label key={p.id} className="checkbox">
              <input type="checkbox" name="requires" value={p.id} />
              {p.name}
            </label>
          ))}
        </details>
        <button disabled={busy} className="btn primary">
          Publish promotion
        </button>
      </form>
      {data.offers.map((o) => (
        <div className="record" key={o.code}>
          <b>
            {o.code} · {o.percent}% off
          </b>{' '}
          · {peso(o.minimum)} minimum · through {o.end}{' '}
          <button
            className="under-link"
            onClick={() =>
              confirm('Remove this code?') &&
              save(
                'offers',
                data.offers.filter((x) => x.code !== o.code),
              )
            }
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}

import { excel, printRows } from './exports';
type Report = Awaited<ReturnType<typeof reports>>;
type Money = Awaited<ReturnType<typeof ledger>> & {
  closing?: {
    actor: string;
    cash: number;
    gcash: number;
    note: string;
    expectedCash: number;
    expectedGcash: number;
  } | null;
};
function List({ rows }: { rows: (string | number)[][] }) {
  const [page, setPage] = useState(0),
    [q, filter] = useState('');
  const matched = rows.filter((r) => r.join(' ').toLowerCase().includes(q.toLowerCase())),
    last = Math.max(0, Math.ceil(matched.length / 15) - 1),
    i = Math.min(page, last);
  return (
    <div className="stack">
      {rows.length > 8 && (
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search records"
            placeholder="Search records"
            value={q}
            onChange={(e) => {
              filter(e.target.value);
              setPage(0);
            }}
          />
        </label>
      )}
      {!matched.length ? (
        <p className="muted">No matching records for this selection.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <tbody>
              {matched.slice(i * 15, i * 15 + 15).map((r, j) => (
                <tr key={j}>
                  {r.map((v, k) => (
                    <td key={k}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {last > 0 && (
        <div className="actions">
          <button disabled={!i} onClick={() => setPage(i - 1)}>
            Previous
          </button>
          {i + 1} / {last + 1}
          <button disabled={i >= last} onClick={() => setPage(i + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
const stamp = (d: Date | string) => new Date(d).toLocaleString('en-PH', { timeZone: 'Asia/Manila' });
export function Directory({ tab }: { tab: string }) {
  const { data, wait } = useLoad<{
    rows: {
      actor: string;
      action: string;
      target: string;
      createdAt: string;
      name: string;
      email: string;
      points: number;
      active: boolean;
      orders: { status: string; id: string; total: number; createdAt: string }[];
    }[];
    database: string;
    email: boolean;
    recovery: boolean;
  }>('shop/' + tab);
  if (!data) return wait;
  if (tab === 'logs')
    return (
      <section className="record stack">
        <p>
          Database {data.database} · Email updates {data.email ? 'configured' : 'off'} · Password recovery email{' '}
          {data.recovery ? 'configured' : 'off'}
        </p>
        <h3>Latest 500 actions and sign-ins</h3>
        <List rows={data.rows.map((r) => [stamp(r.createdAt), r.actor, r.action, r.target])} />
      </section>
    );
  return (
    <section className="record stack">
      <h3>Customer accounts</h3>
      <List
        rows={data.rows.map((r) => [
          r.name,
          r.email,
          r.active ? 'Active' : 'Disabled',
          r.points + ' pts',
          r.orders.length + ' orders',
          peso(r.orders.reduce((n, o) => n + (o.status === 'COMPLETED' ? o.total : 0), 0)),
        ])}
      />
      <h3>Purchase history</h3>
      <List
        rows={data.rows.flatMap((r) =>
          r.orders.map((o) => [r.email, stamp(o.createdAt), o.id.slice(-6), o.status, peso(o.total)]),
        )}
      />
    </section>
  );
}
function Stats({ values }: { values: Record<string, string | number> }) {
  return (
    <div className="metrics">
      {Object.entries(values).map(([k, v]) => (
        <article key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </article>
      ))}
    </div>
  );
}
function cashStats(d: Money) {
  return {
    'Cash (net)': peso(d.cash),
    'GCash (net)': peso(d.gcash),
    'Bank transfer': peso(d.bank),
    Refunds: peso(d.refunds),
    'Net collections': peso(d.collected),
  };
}
const paymentRows = (d: Money) =>
  d.entries.map(({ entry: e, id, kind }) => [
    stamp(e.at),
    kind + ' ' + id.slice(-6),
    e.method,
    e.reference,
    e.by,
    peso(e.amount),
  ]);
export function Financials({ tab, notify, admin }: { tab: string; notify: Toast; admin: boolean }) {
  const today = todayManila(),
    single = ['shift', 'closing'].includes(tab);
  const [period, choose] = useState('This month');
  const [from, start] = useState(single ? today : today.slice(0, 8) + '01'),
    [to, end] = useState(today),
    [busy, mark] = useState(false);
  const { data, reload, wait } = useLoad<Report & Money>(
    'shop/' + (single ? tab : 'reports') + '?from=' + from + '&to=' + to,
  );
  async function save(path: string, body: unknown) {
    mark(true);
    try {
      await request('shop/' + path, body);
      notify('Saved successfully.');
      reload();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      mark(false);
    }
  }
  const d = data;
  const range = (
    <div className="actions">
      {!single && (
        <select
          className="range-select"
          aria-label="Reporting period"
          value={period}
          onChange={(e) => {
            const t = e.target.value;
            choose(t);
            if (t === 'Custom') return;
            end(t === 'Yesterday' ? offsetDay(today, -1) : today);
            start(
              t === 'Today'
                ? today
                : t === 'Yesterday'
                  ? offsetDay(today, -1)
                  : t === 'This week'
                    ? offsetDay(today, -((new Date(today).getUTCDay() + 6) % 7))
                    : t === 'This month'
                      ? today.slice(0, 8) + '01'
                      : today.slice(0, 4) + '-01-01',
            );
          }}
        >
          {['Today', 'Yesterday', 'This week', 'This month', 'This year', 'Custom'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      )}
      <label className="field">
        {single ? 'Day' : 'From'}
        <input
          type="date"
          max={today}
          value={from}
          onChange={(e) => {
            if (e.target.value) {
              choose('Custom');
              start(e.target.value);
              if (single) end(e.target.value);
            }
          }}
        />
      </label>
      {!single && (
        <label className="field">
          Through
          <input
            type="date"
            max={today}
            value={to}
            onChange={(e) => {
              if (e.target.value) {
                choose('Custom');
                end(e.target.value);
              }
            }}
          />
        </label>
      )}
      <button className="under-link" onClick={reload}>
        Refresh
      </button>
    </div>
  );
  if (!d)
    return (
      <>
        {range}
        {wait}
      </>
    );
  if (single)
    return (
      <div className="stack">
        {range}
        <p>
          {tab === 'shift'
            ? 'Payments and refunds you recorded on this Philippine business day.'
            : 'Reconcile all café and rental payments by transaction date. Closing stops further payment entries for that day.'}
        </p>
        <Stats values={cashStats(d)} />
        {tab === 'closing' &&
          (d.closing ? (
            <div className="record stack">
              <h3>Closed by {d.closing.actor}</h3>
              <p>
                Counted {peso(d.closing.cash)} cash and {peso(d.closing.gcash)} GCash. Differences of{' '}
                {peso(d.closing.cash - d.closing.expectedCash)} and {peso(d.closing.gcash - d.closing.expectedGcash)}{' '}
                respectively. {d.closing.note}
              </p>
              {admin && (
                <button
                  className="btn outline small"
                  disabled={busy}
                  onClick={() =>
                    confirm('Reopen this day and retain a copy in the audit log?') && save('reopen', { date: from })
                  }
                >
                  Reopen day
                </button>
              )}
            </div>
          ) : (
            <form
              className="record stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                if (confirm('Close ' + from + ' for the whole shop?'))
                  save('close', {
                    date: from,
                    cash: Math.round(Number(f.get('cash')) * 100),
                    gcash: Math.round(Number(f.get('gcash')) * 100),
                    note: f.get('note'),
                  });
              }}
              key={from}
            >
              <h3>Actual collections</h3>
              <div className="form-grid">
                {['cash', 'gcash'].map((k) => (
                  <label className="field" key={k}>
                    {k === 'cash' ? 'Cash' : 'GCash'} (₱)
                    <input name={k} type="number" min="0" step=".01" required />
                  </label>
                ))}
              </div>
              <label className="field">
                Explain any difference
                <input name="note" maxLength={300} />
              </label>
              <button disabled={busy} className="btn primary">
                Close day
              </button>
            </form>
          ))}
        <section className="record stack">
          <h3>Payment history</h3>
          <List rows={paymentRows(d)} />
        </section>
      </div>
    );
  if (tab === 'expenses')
    return (
      <div className="stack">
        {range}
        <form
          className="record stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save('expense', {
              date: f.get('date'),
              amount: Math.round(Number(f.get('amount')) * 100),
              category: f.get('category'),
              note: f.get('note'),
            });
          }}
        >
          <h3>Record an expense</h3>
          <div className="form-grid">
            <label className="field">
              Date
              <input name="date" type="date" required defaultValue={today} max={today} />
            </label>
            <label className="field">
              Category
              <input required name="category" placeholder="Utilities, transport, rent…" />
            </label>
            <label className="field">
              Amount (₱)
              <input name="amount" type="number" min=".01" step=".01" required />
            </label>
            <label className="field">
              Description or receipt
              <input required name="note" />
            </label>
          </div>
          <button className="btn primary" disabled={busy}>
            Record expense
          </button>
        </form>
        <section className="record stack">
          <h3>{peso(d.cost)} in expenses</h3>
          <List rows={d.expenses.map((e) => [e.date, e.category, e.note, e.actor, peso(e.amount)])} />
        </section>
      </div>
    );
  const pct = (n: number, total: number) => (total ? ((n / total) * 100).toFixed(1) + '%' : '—'),
    people = d.returning + d.newCustomers;
  const stats = {
    ...cashStats(d),
    'Completed café sales': peso(d.sales),
    'Sales change vs prior period': d.previousSales ? pct(d.sales - d.previousSales, d.previousSales) : '—',
    'Completed rentals': peso(d.rental),
    'Estimated net earnings': peso(d.net),
    'Recorded expenses': peso(d.cost),
    'Estimated cash surplus': peso(d.collected - d.cost),
    'New buyers': d.newCustomers,
    'Returning buyers': d.returning,
    'Repeat purchase rate': pct(d.repeat, people),
    'Prior buyers returning': pct(d.returning, d.previousCustomers),
    'Booking conversion': pct(d.confirmed, d.bookingCount),
    Cancellations: pct(d.cancelled, d.bookingCount),
    'Cart days booked': pct(d.confirmed, 1 + (Date.parse(to) - Date.parse(from)) / 86400000),
    'Average rating': d.reviews.length
      ? (d.reviews.reduce((n, r) => n + r.stars, 0) / d.reviews.length).toFixed(1) + ' / 5'
      : '—',
  };
  const rows = [
    ['CULTIVA', from, to],
    ...Object.entries(stats),
    ['Daily café sales', 'PHP'],
    ...Object.entries(d.series)
      .sort()
      .map(([day, n]) => [day, n / 100]),
    ['Item', 'Units'],
    ...d.ranking.map((r) => [r.name, r.units]),
    ['Package', 'Booked'],
    ...d.packages,
    ['Pair', 'Orders'],
    ...d.pairs,
    ['Forecast', 'PHP'],
    ...(d.prediction?.week || []).map((w) => [w.day, w.amount / 100]),
    ['Date', 'Expense', 'Notes', 'PHP'],
    ...d.expenses.map((e) => [e.date, e.category, e.note, e.amount / 100]),
    ['Time', 'Record', 'Method', 'Reference', 'Actor', 'Amount'],
    ...paymentRows(d),
  ];
  const feedback = (
    <section className="record stack">
      <h3>Verified buyer feedback</h3>
      <p>
        Rating sentiment · {d.reviews.filter((x) => x.stars >= 4).length} positive ·{' '}
        {d.reviews.filter((x) => x.stars === 3).length} neutral · {d.reviews.filter((x) => x.stars < 3).length} negative
      </p>
      <small>
        {d.textModel
          ? 'Text estimates use earlier verified reviews. Treat them as a guide, especially when they disagree with the rating.'
          : 'Text estimates start with at least ten positive and ten negative written reviews before the selected period.'}
      </small>
      <List
        rows={d.reviews.map((r) => [
          stamp(r.createdAt),
          r.product,
          r.stars + ' / 5',
          r.comment,
          ...(r.sentiment ? ['Text estimate · ' + r.sentiment] : []),
        ])}
      />
    </section>
  );
  if (tab === 'feedback')
    return (
      <div className="stack">
        {range}
        {feedback}
      </div>
    );
  const slow = d.ranking.filter((p) => p.units).at(-1);
  return (
    <div className="stack">
      {range}
      <div className="actions">
        <button className="btn small outline" onClick={() => excel(rows)}>
          Excel
        </button>
        <button className="btn small outline" onClick={() => printRows('CULTIVA business report', rows)}>
          Print / PDF
        </button>
      </div>
      <Stats values={stats} />
      <small>
        Sales use order and event dates. Collections use actual payment dates, including deposits. Estimated net
        earnings use the paid balances of completed orders and rentals less recorded expenses, excluding unrecorded
        costs. Cash surplus excludes unrecorded costs and can include advance payments. Returning buyers purchased
        before this period. Repeat buyers ordered at least twice within it.
      </small>
      <section className="record stack">
        <h3>Next seven days · café sales estimate</h3>
        {d.prediction ? (
          <>
            <div className="metrics">
              {d.prediction.week.map((x) => (
                <article key={x.day}>
                  <small>{x.day}</small>
                  <strong>{peso(x.amount)}</strong>
                </article>
              ))}
            </div>
            <p>
              Average of up to eight matching weekdays, including days without sales. Last week’s mean absolute error
              was {peso(d.prediction.mae)} per day.
            </p>
          </>
        ) : (
          <p>Forecasting starts after four weeks of history with sales on at least 14 days.</p>
        )}
        {d.pairs.length > 0 && (
          <p>
            Try a bundle with {d.pairs[0][0]}. Customers ordered them together {d.pairs[0][1]} times.
          </p>
        )}
        {slow && d.ranking[0].units > slow.units && (
          <p>
            Test a small promotion for {slow.name} ({slow.units} sold) and compare next period before extending it.
          </p>
        )}
      </section>
      <section className="record stack">
        <h3>Product performance · most to least ordered</h3>
        <List rows={d.ranking.map((p) => [p.name, p.units + ' units'])} />
        <h3>Frequently bought together</h3>
        <List rows={d.pairs} />
        <h3>Booked packages</h3>
        <List rows={d.packages} />
      </section>
      {feedback}
    </div>
  );
}
