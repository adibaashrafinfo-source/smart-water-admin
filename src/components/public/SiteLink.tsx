import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export function SiteLink({ href, children, className, onClick, 'aria-label': ariaLabel, 'aria-current': ariaCurrent, tabIndex }: { href: string; children: ReactNode; className?: string | undefined; onClick?: (() => void) | undefined; 'aria-label'?: string | undefined; 'aria-current'?: 'page' | undefined; tabIndex?: number | undefined }) {
  const props = { className, onClick, children, 'aria-label': ariaLabel, 'aria-current': ariaCurrent, tabIndex };
  if (/^(https?:|tel:|mailto:|#)/.test(href)) return <a href={href} {...props} />;
  const parts = href.split('/').filter(Boolean);
  if (parts[0] === 'products' && parts[1] && parts[2]) return <Link to="/products/$category/$item" params={{ category: parts[1], item: parts[2] }} {...props} />;
  if (parts[0] === 'products' && parts[1]) return <Link to="/products/$category" params={{ category: parts[1] }} {...props} />;
  if (parts[0] === 'projects' && parts[1]) return <Link to="/projects/$slug" params={{ slug: parts[1] }} {...props} />;
  switch (href) {
    case '/about': return <Link to="/about" {...props} />;
    case '/products': return <Link to="/products" {...props} />;
    case '/industries': return <Link to="/industries" {...props} />;
    case '/brands': return <Link to="/brands" {...props} />;
    case '/projects': return <Link to="/projects" {...props} />;
    case '/contact': return <Link to="/contact" {...props} />;
    case '/request-quote': return <Link to="/request-quote" {...props} />;
    default: return href === "/" ? <Link to="/" {...props} /> : <Link to="/$" params={{ _splat: href.replace(/^\//, "") }} {...props} />;
  }
}