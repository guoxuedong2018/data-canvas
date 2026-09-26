import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';

describe('Badge', () => {
  it('renders its children and defaults to the primary variant', () => {
    render(<Badge>草稿</Badge>);
    const badge = screen.getByText('草稿');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('bg-primary');
  });

  it('switches classes with the variant', () => {
    render(<Badge variant="destructive">已删除</Badge>);
    expect(screen.getByText('已删除').className).toContain('bg-destructive');
  });

  it('keeps caller classes and passes DOM props through', () => {
    render(
      <Badge className="custom" title="tooltip">
        标签
      </Badge>,
    );
    const badge = screen.getByText('标签');
    expect(badge.className).toContain('custom');
    expect(badge).toHaveAttribute('title', 'tooltip');
  });
});
