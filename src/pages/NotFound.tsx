import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="page not-found">
      <h1>404 — NoSuchBeanDefinitionException</h1>
      <p className="lede">No page is registered under this name.</p>
      <Link to="/" className="btn primary">
        Back to topics
      </Link>
    </div>
  );
}
