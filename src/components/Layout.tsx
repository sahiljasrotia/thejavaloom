import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { categories } from '../content';
import { useProgress } from '../store';
import { SearchModal } from './SearchModal';
import { InstallButton, PwaToasts } from './PwaPrompts';
import { SearchIcon } from './ui';
import { EXPLAINERS } from '../explainers/registry';
import { PRERENDER } from '../ssr';

type Theme = 'light' | 'dark';

function currentTheme(): Theme {
  if (PRERENDER) return 'light';
  const set = document.documentElement.dataset.theme as Theme | undefined;
  if (set) return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const flip = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('jl-theme', next);
    } catch {
      /* ignore */
    }
    setTheme(next);
  };
  return (
    <button type="button" className="icon-btn" onClick={flip} title="Toggle theme" aria-label="Toggle theme">
      {theme === 'dark' ? '☀' : '☾'}
    </button>
  );
}

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { done } = useProgress();
  return (
    <nav className="sidebar-inner" aria-label="Topics">
      {categories.map((c) => {
        const completed = c.topics.filter((t) => done.includes(t.slug)).length;
        return (
          <div key={c.id} className="side-group">
            <div className="side-group-title">
              <span>
                <span aria-hidden>{c.icon}</span> {c.title}
              </span>
              <span className="side-count">
                {completed}/{c.topics.length}
              </span>
            </div>
            <ul>
              {c.topics.map((t) => (
                <li key={t.slug}>
                  <NavLink to={`/topic/${t.slug}`} onClick={onNavigate} className="side-link">
                    <span className={`side-dot ${done.includes(t.slug) ? 'done' : ''}`} aria-hidden>
                      {done.includes(t.slug) ? '✓' : ''}
                    </span>
                    <span>{t.title}</span>
                    {EXPLAINERS[t.slug] && (
                      <span className="side-video" title="Has an animated video" aria-label="Has a video">
                        🎬
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

const SOCIAL = [
  {
    href: 'https://www.youtube.com/@thejavaloom',
    label: 'YouTube',
    sub: '@thejavaloom',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z" />
      </svg>
    ),
  },
  {
    href: 'https://www.linkedin.com/in/jasrotiasahil/',
    label: 'LinkedIn',
    sub: 'jasrotiasahil',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
      </svg>
    ),
  },
  {
    href: 'https://systemdesignmadeeasy.vercel.app/',
    label: 'SysDesign Atlas',
    sub: 'system design, learned by doing',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2l10 10-10 10L2 12z" />
      </svg>
    ),
  },
  {
    href: 'https://sahiljasrotia.vercel.app/',
    label: 'Portfolio',
    sub: 'sahiljasrotia.vercel.app',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="10" />
        <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
    ),
  },
];

function SiteFooter() {
  return (
    <footer className="footer">
      <div className="footer-brand">
        <Link to="/" className="brand">
          <img src="/favicon.svg" alt="" width={24} height={24} />
          <span>
            The Java <b>Loom</b>
          </span>
        </Link>
        <p>Senior Java &amp; Spring Boot interview prep — learn it by breaking it.</p>
        <p>
          Built by <b>Sahil Jasrotia</b> · <Link className="u" to="/blog">Blog</Link>
        </p>
        <p className="footer-fine">
          Free, no sign-up and no cookies: your progress, bookmarks and ticks stay in this browser. Anonymous page-view counts only.
        </p>
        <p className="footer-fine">
          An independent study resource, not affiliated with Oracle, Broadcom, Amazon Web Services, Docker, the CNCF or any employer. Java is a
          trademark of Oracle; other names belong to their owners. Answers are a guide, not a guarantee — check the official docs for your
          versions.
        </p>
      </div>
      <nav className="footer-links" aria-label="Elsewhere">
        {SOCIAL.map((s) => (
          <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer" className="footer-link">
            <span className="footer-icon">{s.icon}</span>
            <span>
              <b>{s.label}</b>
              <small>{s.sub}</small>
            </span>
          </a>
        ))}
      </nav>
    </footer>
  );
}

export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((o) => !o);
      } else if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <div className="app">
      <header className="topbar">
        <button
          type="button"
          className="icon-btn menu-btn"
          aria-label="Open menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          ☰
        </button>
        <Link to="/" className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>
            The Java <b>Loom</b>
          </span>
        </Link>
        <nav className="topnav" aria-label="Main">
          <NavLink to="/" end>
            Topics
          </NavLink>
          <NavLink to="/questions">Questions</NavLink>
          <NavLink to="/practice">Practice</NavLink>
          <NavLink to="/roadmap">Roadmap</NavLink>
          <NavLink to="/videos">Videos</NavLink>
          <NavLink to="/day-before">Day before</NavLink>
        </nav>
        <div className="topbar-actions">
          <button type="button" className="search-trigger" aria-label="Search" onClick={() => setSearchOpen(true)}>
            <SearchIcon />
            <span className="search-label">Search</span>
            <kbd>⌘K</kbd>
          </button>
          <InstallButton />
          <ThemeToggle />
        </div>
      </header>

      <div className="shell">
        <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
          <nav className="mobile-nav" aria-label="Main mobile">
            <NavLink to="/" end>Topics</NavLink>
            <NavLink to="/questions">Questions</NavLink>
            <NavLink to="/practice">Practice</NavLink>
            <NavLink to="/roadmap">Roadmap</NavLink>
            <NavLink to="/videos">Videos</NavLink>
            <NavLink to="/day-before">Day before</NavLink>
            <NavLink to="/blog">Blog</NavLink>
          </nav>
          <Sidebar onNavigate={() => setMenuOpen(false)} />
        </aside>
        {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
        <main className="main">
          <Suspense fallback={<div className="page-loading" aria-busy="true" aria-label="Loading page" />}>
            <Outlet />
          </Suspense>
          <SiteFooter />
        </main>
      </div>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      {!PRERENDER && <PwaToasts />}
    </div>
  );
}
