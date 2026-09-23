import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingSpinner, PageLoading } from './LoadingSpinner';

describe('LoadingSpinner', () => {
  it('shows nothing but the spinner when no text is given', () => {
    const { container } = render(<LoadingSpinner />);
    expect(container.textContent).toBe('');
  });

  it('shows the text it is given', () => {
    render(<LoadingSpinner text="数据加载中" />);
    expect(screen.getByText('数据加载中')).toBeInTheDocument();
  });
});

describe('PageLoading', () => {
  it('carries a default message', () => {
    render(<PageLoading />);
    expect(screen.getByText('疯狂加载中...')).toBeInTheDocument();
  });

  it('lets the caller replace it', () => {
    render(<PageLoading text="正在打开项目" />);
    expect(screen.getByText('正在打开项目')).toBeInTheDocument();
  });
});
