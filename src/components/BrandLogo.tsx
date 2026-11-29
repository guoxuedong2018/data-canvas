'use client';

import { BRAND_MARK_LEFT_PATH, BRAND_MARK_RIGHT_PATH, BRAND_NAME } from '@/lib/brand';

interface BrandLogoProps {
  width?: number;
  height?: number;
  className?: string;
}

/**
 * DataCanvas 极简单色几何标志（C2 均衡温润切面 DC，默认继承 currentColor 以无缝适配明/暗界面）
 */
export function BrandLogo({ width = 24, height = 24, className = '' }: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox="0 0 32 32"
      fill="none"
      role="img"
      aria-label={BRAND_NAME}
      className={`flex-shrink-0 ${className || 'text-slate-950'}`.trim()}
    >
      <path fill="currentColor" d={BRAND_MARK_LEFT_PATH} />
      <path fill="currentColor" d={BRAND_MARK_RIGHT_PATH} />
    </svg>
  );
}

export default BrandLogo;
