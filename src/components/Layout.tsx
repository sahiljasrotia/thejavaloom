import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { categories } from '../content';
import { useProgress } from '../store';
import { SearchModal } from './SearchModal';
import { SearchIcon } from './ui';

type Theme = 'light' | 'dark';

function currentTheme(): Theme {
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
        </nav>
        <div className="topbar-actions">
          <button type="button" className="search-trigger" onClick={() => setSearchOpen(true)}>
            <SearchIcon />
            <span className="search-label">Search</span>
            <kbd>⌘K</kbd>
          </button>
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
          </nav>
          <Sidebar onNavigate={() => setMenuOpen(false)} />
        </aside>
        {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}
        <main className="main">
          <Outlet />
          <footer className="footer">
            <span>The Java Loom — senior Java &amp; Spring Boot interview prep.</span>
            <span>Progress is saved in this browser only.</span>
          </footer>
        </main>
      </div>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
