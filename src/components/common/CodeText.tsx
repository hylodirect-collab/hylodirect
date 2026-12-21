import type { HTMLAttributes, ReactNode } from 'react';

export function CodeText({
  children,
  className = '',
  ...props
}: {
  children: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLElement>, 'children' | 'className'>) {
  return (
    <code className={`font-code-id hd-wrap-anywhere ${className}`} {...props}>
      {children}
    </code>
  );
}
