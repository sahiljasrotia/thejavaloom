import { Link, useParams } from 'react-router-dom';
import { formatDate, postBySlug, posts } from '../blog';
import { Markdown } from '../components/rich';
import { usePageTitle } from '../usePageTitle';
import { NotFound } from './NotFound';

export function Blog() {
  usePageTitle('Blog · The Java Loom');
  return (
    <div className="page blog">
      <p className="eyebrow">Blog</p>
      <h1>Notes on senior Java interviews</h1>
      <p className="lede">What comes up in senior Java &amp; Spring Boot interviews, and how this site was built.</p>
      <div className="blog-list">
        {posts.map((p) => (
          <article key={p.slug} className="blog-card">
            <Link to={`/blog/${p.slug}`} className="blog-card-link">
              <img src={p.poster ?? p.image} alt="" width={1200} height={630} loading="lazy" />
              <div>
                <p className="muted small">
                  <time dateTime={p.date}>{formatDate(p.date)}</time> · {p.minutes} min read
                </p>
                <h2>{p.title}</h2>
                <p className="muted">{p.description}</p>
              </div>
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}

export function BlogPost() {
  const { slug = '' } = useParams();
  const post = postBySlug.get(slug);
  usePageTitle(post ? `${post.title} · The Java Loom` : 'Blog · The Java Loom');
  if (!post) return <NotFound />;
  return (
    <article className="page post">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/blog">Blog</Link>
      </nav>
      <h1>{post.title}</h1>
      <p className="muted small">
        <time dateTime={post.date}>{formatDate(post.date)}</time> · {post.minutes} min read · Sahil Jasrotia
      </p>
      {post.video && (
        <video className="post-video" src={post.video} poster={post.poster} controls muted playsInline preload="none" width={1920} height={1080}>
          <a href={post.video}>Watch the demo video</a>
        </video>
      )}
      <Markdown src={post.body} />
      <div className="post-cta">
        <b>Practise it, don't just read it.</b> 41 lessons with break-it playgrounds, 41 animated videos and 211 questions with model answers.
        Free, no sign-up.
        <div className="post-cta-actions">
          <Link className="btn primary" to="/">
            Browse the lessons
          </Link>
          <Link className="btn" to="/day-before">
            🗓 Interview tomorrow?
          </Link>
        </div>
      </div>
    </article>
  );
}
